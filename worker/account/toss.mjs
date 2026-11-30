const origin = 'https://openapi.tossinvest.com';
const requests = new WeakMap();

async function fetchJson(fetcher, path, options) {
  const response = await fetcher(origin + path, {
    ...options, redirect: 'error', signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw Error('TOSS_HTTP_' + response.status);
  return response.json();
}

async function snapshot(env, state, fetcher) {
  if (!state.token || state.expiresAt <= Date.now()) {
    const auth = await fetchJson(fetcher, '/oauth2/token', {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: env.TOSS_CLIENT_ID,
        client_secret: env.TOSS_CLIENT_SECRET
      })
    });
    if (!auth.access_token) throw Error('TOSS_INVALID_RESPONSE');
    state.token = auth.access_token;
    state.expiresAt = Date.now() + Math.max(0, Number(auth.expires_in || 0) - 60) * 1000;
  }

  const get = async (path, account) => {
    const headers = { Authorization: 'Bearer ' + state.token };
    if (account) headers['X-Tossinvest-Account'] = account;
    const response = await fetchJson(fetcher, path, { headers });
    return response.data ?? response.result ?? response;
  };
  const accountData = await get('/api/v1/accounts');
  const accounts = Array.isArray(accountData) ? accountData : accountData.accounts;
  if (!Array.isArray(accounts)) throw Error('TOSS_INVALID_RESPONSE');
  const account = env.TOSS_ACCOUNT_SEQ ? String(env.TOSS_ACCOUNT_SEQ)
    : accounts.length === 1 ? String(accounts[0].accountSeq) : null;
  if (!account || !accounts.some(row => String(row.accountSeq) === account)) {
    return { status: accounts.length ? 'account-selection-required' : 'no-account' };
  }

  const [holdings, history] = await Promise.all([
    get('/api/v1/holdings', account),
    get('/api/v1/orders?status=CLOSED&limit=30', account)
  ]);
  if (!Array.isArray(holdings.items) || !Array.isArray(history.orders)) {
    throw Error('TOSS_INVALID_RESPONSE');
  }
  return {
    status: 'connected',
    asOf: new Date().toISOString(),
    holdings: holdings.items.map(({ symbol, name, quantity, currency, averagePurchasePrice }) =>
      ({ symbol, name, quantity, currency, averagePurchasePrice })),
    fills: history.orders.filter(row => Number(row.execution?.filledQuantity) > 0).map(row => ({
      symbol: row.symbol, side: row.side, currency: row.currency,
      quantity: row.execution.filledQuantity, price: row.execution.averageFilledPrice,
      at: row.execution.filledAt
    })),
    hasMore: history.hasNext === true
  };
}

export async function readTossAccount(env, fetcher = fetch) {
  if (!env.TOSS_CLIENT_ID || !env.TOSS_CLIENT_SECRET) return { status: 'setup-required' };
  let state = requests.get(env);
  if (!state) {
    state = {};
    requests.set(env, state);
  }
  if (!state.pending) {
    state.pending = snapshot(env, state, fetcher).catch(error => {
      if (error.message === 'TOSS_HTTP_401') {
        state.token = undefined;
        return { status: 'credentials-rejected' };
      }
      return { status: error.message === 'TOSS_HTTP_403' ? 'ip-not-allowed' : 'unavailable' };
    }).finally(() => { state.pending = undefined; });
  }
  return state.pending;
}
