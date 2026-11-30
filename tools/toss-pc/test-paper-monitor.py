import asyncio
import importlib.util
import time
import unittest
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path

spec = importlib.util.spec_from_file_location("monitor", Path(__file__).with_name("paper-monitor.py"))
monitor = importlib.util.module_from_spec(spec)
spec.loader.exec_module(monitor)


class PaperTest(unittest.TestCase):
    def test_reconcile_partial_sale_gap_and_no_duplicate(self):
        db = monitor.database(":memory:")
        held = [{"symbol": "005930", "quantity": "10", "currency": "KRW", "averagePurchasePrice": "100"}]
        blocked = {"005930"}
        monitor.positions = lambda *_: (held[:], blocked.copy())
        monitor.request = lambda *_: {
            "currency": "KRW", "timestamp": datetime.now(timezone.utc).isoformat(),
            "bids": [{"price": "90", "volume": "5"}],
        }
        rules = {"005930": {key: Decimal(value) for key, value in {
            "stop_pct": 3, "take_pct": 5, "sell_pct": 50,
            "slippage_bps": 10, "fee_bps": 2, "quantity_step": 1,
        }.items()}}

        async def tick():
            await monitor.reconcile(db, "", "1", rules, asyncio.Event(), asyncio.Event())

        asyncio.run(tick())
        self.assertEqual(db.execute("SELECT count(*) FROM fills").fetchone()[0], 0)
        blocked.clear()
        held[0]["quantity"] = "6"
        asyncio.run(tick())
        asyncio.run(tick())
        fill = db.execute("SELECT reason,trigger,bid,fill,quantity FROM fills").fetchall()
        self.assertEqual(fill, [("stop", "97.00", "90", "89.910", "3")])
        held.clear()
        asyncio.run(tick())
        self.assertEqual(db.execute("SELECT count(*) FROM done").fetchone()[0], 0)


if __name__ == "__main__":
    unittest.main()
