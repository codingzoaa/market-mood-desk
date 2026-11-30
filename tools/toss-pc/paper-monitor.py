"""Local read-only Toss position monitor and paper exits. Python 3.11+."""
import asyncio
import getpass
import json
import os
import sqlite3
import time
from decimal import Decimal, ROUND_DOWN
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

BASE = "https://openapi.tossinvest.com"
WS = "wss://openapi-ws.tossinvest.com/ws/v1"
D = Decimal


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def request(path, token=None, account=None, form=None):
    headers = {"Accept": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if account:
        headers["X-Tossinvest-Account"] = account
    body = urlencode(form).encode() if form else None
    if body:
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    with build_opener(NoRedirect).open(Request(BASE + path, body, headers), timeout=8) as response:
        result = json.load(response)
    if isinstance(result, dict):
        return result.get("data", result.get("result", result))
    return result


def positions(token, account):
    holdings = request("/api/v1/holdings", token, account)["items"]
    orders = request("/api/v1/orders?status=OPEN", token, account)["orders"]
    if not isinstance(holdings, list) or not isinstance(orders, list):
        raise ValueError("Invalid position response")
    return holdings, {order["symbol"] for order in orders}


def quote_exit(row, book, rule, available):
    """Use executable bid for trigger and paper price; limit to visible size."""
    if book["currency"] != row["currency"] or not book["bids"]:
        return None
    bid = book["bids"][0]
    price, size, basis = (D(str(x)) for x in (bid["price"], bid["volume"], row["averagePurchasePrice"]))
    if not all(x.is_finite() and x > 0 for x in (price, size, basis, available)):
        return None
    stop = basis * (1 - rule["stop_pct"] / 100)
    take = basis * (1 + rule["take_pct"] / 100)
    if price <= stop:
        reason, trigger = "stop", stop
    elif price >= take:
        reason, trigger = "take", take
    else:
        return None
    quantity = min(available * rule["sell_pct"] / 100, size).quantize(rule["quantity_step"], rounding=ROUND_DOWN)
    if quantity <= 0:
        return None
    fill = price * (1 - rule["slippage_bps"] / 10000)
    return reason, trigger, price, fill, quantity, fill * quantity * rule["fee_bps"] / 10000


def rules_from(path):
    rules = json.loads(path.read_text(encoding="utf-8-sig"), parse_float=D)
    for rule in rules.values():
        for name in ("stop_pct", "take_pct", "sell_pct", "slippage_bps", "fee_bps", "quantity_step"):
            rule[name] = D(str(rule[name]))
            if not rule[name].is_finite():
                raise ValueError(name)
        if not (0 < rule["stop_pct"] < 100 and rule["take_pct"] > 0
                and 0 < rule["sell_pct"] <= 100 and 0 <= rule["slippage_bps"] < 10000
                and 0 <= rule["fee_bps"] < 10000 and rule["quantity_step"] in (D("1"), D("0.000001"))):
            raise ValueError("Invalid rule")
    return rules


def database(path):
    db = sqlite3.connect(path)
    db.execute("CREATE TABLE IF NOT EXISTS done (account TEXT, symbol TEXT, PRIMARY KEY(account,symbol))")
    db.execute("""CREATE TABLE IF NOT EXISTS fills (account TEXT,symbol TEXT,at INTEGER,
               reason TEXT,trigger TEXT,bid TEXT,fill TEXT,quantity TEXT,fee TEXT,currency TEXT)""")
    return db


async def reconcile(db, token, account, rules, dirty, disconnected):
    holdings, blocked = await asyncio.to_thread(positions, token, account)
    held = {row["symbol"]: row for row in holdings if D(str(row["quantity"])) > 0}
    with db:
        for (symbol,) in db.execute("SELECT symbol FROM done WHERE account=?", (account,)).fetchall():
            if symbol not in held:
                db.execute("DELETE FROM done WHERE account=? AND symbol=?", (account, symbol))
    print("Watching:", ", ".join(f"{code} x{row['quantity']}" for code, row in held.items()) or "none", flush=True)
    for code in sorted(held.keys() & rules.keys() - blocked):
        if dirty.is_set() or disconnected.is_set():
            break
        if db.execute("SELECT 1 FROM done WHERE account=? AND symbol=?", (account, code)).fetchone():
            continue
        row = held[code]
        book = await asyncio.to_thread(request, "/api/v1/orderbook?" + urlencode({"symbol": code}), token)
        if dirty.is_set() or disconnected.is_set():
            break
        if not book.get("timestamp"):
            continue
        age = time.time() - datetime.fromisoformat(book["timestamp"].replace("Z", "+00:00")).timestamp()
        if not 0 <= age <= 15:
            continue
        outcome = quote_exit(row, book, rules[code], D(str(row["quantity"])))
        if outcome:
            reason, trigger, bid, fill, qty, fee = outcome
            with db:
                reserved = db.execute("INSERT OR IGNORE INTO done VALUES(?,?)", (account, code))
                if not reserved.rowcount:
                    continue
                db.execute("INSERT INTO fills VALUES(?,?,?,?,?,?,?,?,?,?)", (
                    account, code, int(time.time()), reason, *(format(value, "f") for value in (trigger, bid, fill, qty, fee)), row["currency"]))
            print(f"PAPER {code} {reason} qty={qty} trigger={trigger} bid={bid} fill={fill} fee={fee}", flush=True)

    return holdings, blocked


def publish(token, account, holdings, blocked, paper, upload_key):
    history = request("/api/v1/orders?status=CLOSED&limit=30", token, account)
    fills = []
    for order in history["orders"]:
        execution = order.get("execution") or {}
        if D(str(execution.get("filledQuantity") or 0)) > 0:
            fills.append({
                "symbol": order["symbol"], "side": order["side"], "currency": order["currency"],
                "quantity": str(execution["filledQuantity"]), "price": str(execution["averageFilledPrice"]),
                "at": execution.get("filledAt"),
            })
    payload = {
        "asOf": datetime.now(timezone.utc).isoformat(),
        "holdings": [{
            "symbol": row["symbol"], "name": row.get("name"), "currency": row["currency"],
            "quantity": str(row["quantity"]), "averagePurchasePrice":
                str(row["averagePurchasePrice"]) if row.get("averagePurchasePrice") is not None else None,
        } for row in holdings],
        "fills": fills, "hasMore": history.get("hasNext", False),
        "monitor": {"blocked": sorted(blocked & {row["symbol"] for row in holdings}), "paper": paper},
    }
    url = "https://market-note-account.kby0991.workers.dev/api/toss-pc-sync"
    headers = {"Content-Type": "application/json", "Authorization": "Bearer " + upload_key}
    with build_opener(NoRedirect).open(Request(url, json.dumps(payload).encode(), headers), timeout=10) as response:
        if json.load(response).get("saved") is not True:
            raise ValueError("Upload not confirmed")
    print("Marketnote synced", flush=True)


async def session(db, token, account, rules, seconds, upload_key):
    from websockets.asyncio.client import connect
    dirty = asyncio.Event()
    disconnected = asyncio.Event()
    ready = asyncio.Event()
    topic = "personal:order:" + account
    await asyncio.to_thread(positions, token, account)
    async with connect(WS, additional_headers={"Authorization": f"Bearer {token}"}, open_timeout=10) as ws:
        await ws.send(json.dumps([{"type": "personal:order", "codes": [account]}]))

        async def receive():
            try:
                async for raw in ws:
                    event = json.loads(raw)
                    if event.get("type") == "message" and event.get("topic") == topic:
                        dirty.set()
                    if event.get("type") == "ack":
                        if topic in event.get("subscribed", []):
                            ready.set()
                        else:
                            raise RuntimeError("Order subscription rejected")
            finally:
                disconnected.set()
                dirty.set()

        async def heartbeat():
            while True:
                await asyncio.sleep(60)
                await ws.send("PING")

        reader = asyncio.create_task(receive())
        pinger = asyncio.create_task(heartbeat())
        try:
            await asyncio.wait_for(ready.wait(), timeout=10)
            until = time.monotonic() + seconds
            next_upload = 0
            while not disconnected.is_set() and time.monotonic() < until:
                dirty.clear()
                holdings, blocked = await reconcile(db, token, account, rules, dirty, disconnected)
                if not disconnected.is_set() and not dirty.is_set() and time.monotonic() >= next_upload:
                    columns = ("symbol", "at", "reason", "trigger", "bid", "fill", "quantity", "fee", "currency")
                    paper = [dict(zip(columns, row)) for row in db.execute(
                        "SELECT symbol,at,reason,trigger,bid,fill,quantity,fee,currency "
                        "FROM fills WHERE account=? ORDER BY rowid DESC LIMIT 30", (account,))]
                    try:
                        await asyncio.to_thread(publish, token, account, holdings, blocked, paper, upload_key)
                    except Exception as error:
                        print(f"Marketnote upload failed ({type(error).__name__})", flush=True)
                        next_upload = time.monotonic() + 30
                    else:
                        next_upload = time.monotonic() + 300
                try:
                    await asyncio.wait_for(dirty.wait(), timeout=15)
                    await asyncio.sleep(1)
                except TimeoutError:
                    pass
        finally:
            reader.cancel()
            pinger.cancel()
            await asyncio.gather(reader, pinger, return_exceptions=True)


async def main():
    unattended = os.environ.get("TOSS_MONITOR_UNATTENDED") == "1"
    credentials = Path(os.environ["CREDENTIALS_DIRECTORY"]) if unattended else None

    def setting(name, prompt, hide=False):
        if credentials is not None:
            value = (credentials / name).read_text(encoding="utf-8").strip()
        else:
            value = (getpass.getpass if hide else input)(prompt).strip()
        if not value:
            raise ValueError(f"Missing {name}")
        return value

    config = Path(os.environ["TOSS_MONITOR_RULES"] if unattended else input("Rules JSON path: ").strip().strip('"'))
    rules = rules_from(config)
    client_id = setting("toss-client-id", "Toss Client ID: ")
    client_secret = setting("toss-client-secret", "Toss Client Secret: ", hide=True)
    upload_key = setting("marketnote-upload-key", "Marketnote upload key: ", hide=True)
    if len(upload_key) != 64 or any(c not in "0123456789abcdef" for c in upload_key):
        raise ValueError("Invalid Marketnote upload key")
    directory = Path(os.environ["STATE_DIRECTORY"]) if unattended else Path(
        os.environ.get("LOCALAPPDATA", str(Path.home()))) / "Marketnote"
    directory.mkdir(mode=0o700, exist_ok=True)
    db = database(directory / "toss-paper.sqlite3")
    token = account = None
    expires = 0
    try:
        while True:
            try:
                if time.monotonic() >= expires:
                    auth = await asyncio.to_thread(request, "/oauth2/token", form={
                        "grant_type": "client_credentials", "client_id": client_id, "client_secret": client_secret})
                    token = auth["access_token"]
                    expires = time.monotonic() + int(auth["expires_in"]) - 60
                if account is None:
                    accounts = await asyncio.to_thread(request, "/api/v1/accounts", token)
                    if isinstance(accounts, dict):
                        accounts = accounts["accounts"]
                    seqs = [str(account_row["accountSeq"]) for account_row in accounts]
                    configured_account = os.environ.get("TOSS_ACCOUNT_SEQ")
                    if configured_account:
                        account = configured_account
                    elif len(seqs) == 1:
                        account = seqs[0]
                    elif unattended:
                        raise SystemExit("Set TOSS_ACCOUNT_SEQ in the service configuration")
                    else:
                        account = input(f"Choose account sequence {seqs}: ").strip()
                    if account not in seqs:
                        account = None
                        raise ValueError("Invalid account sequence")
                await session(db, token, account, rules, max(1, expires - time.monotonic()), upload_key)
            except HTTPError as error:
                if error.code == 401:
                    expires = 0
                print(f"Monitoring suspended. HTTP {error.code}. Retrying in 15s.", flush=True)
            except Exception as error:
                print(f"Monitoring suspended ({type(error).__name__}). Retrying in 15s.", flush=True)
            await asyncio.sleep(15)
    finally:
        db.close()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
