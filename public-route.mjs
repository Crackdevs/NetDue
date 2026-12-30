// Public, address-free route estimates. These are distinct from the local
// confidential withdrawal checks. Never submit an instruction or request calldata.
export async function publicPreview(goalText, { request = fetch, now = Date.now, signal } = {}) {
  const fail = code => { throw new Error(code); };
  if (typeof goalText !== 'string' || !/^[1-9]\d{0,4}(?:\.\d{1,6})?$/.test(goalText)) fail('INVALID_REQUEST');
  const [whole, fraction = ''] = goalText.split('.');
  const target = BigInt(whole + fraction.padEnd(6, '0'));
  if (target < 2500000n) fail('INVALID_REQUEST');

  const from = { chainId: 56, address: '0x55d398326f99059ff775485246999027b3197955', symbol: 'USDT', decimals: 18 };
  const to = { chainId: 8453, address: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', symbol: 'USDC', decimals: 6 };
  const start = now();
  let previous = start, expires = start + 60000;
  const controller = new AbortController();
  const cancel = () => controller.abort();
  function checkTime() {
    const current = now();
    if (!Number.isSafeInteger(current) || current < previous || current >= expires) fail('STALE_QUOTE');
    if (signal?.aborted || controller.signal.aborted) fail('PREVIEW_UNAVAILABLE');
    return previous = current;
  }
  async function read(url, body) {
    const unavailable = body ? 'PREVIEW_UNAVAILABLE' : 'STATUS_UNAVAILABLE';
    const options = {
      method: body ? 'POST' : 'GET', cache: 'no-store', credentials: 'omit',
      redirect: 'error', referrerPolicy: 'no-referrer', signal: controller.signal
    };
    if (body) {
      options.headers = { 'Content-Type': 'application/json' };
      options.body = JSON.stringify(body);
    }
    checkTime();
    let response, data;
    try {
      response = await request(url, options);
      if (response.ok) data = await response.json();
    } catch {
      checkTime();
      fail(unavailable);
    }
    const at = checkTime();
    if (response.status === 429) fail('RATE_LIMIT');
    if (!response.ok) fail(unavailable);
    const age = response.headers?.get('age') ?? '0';
    if (!/^\d+$/.test(age)) fail(unavailable);
    if (body && Number(age) > 0) fail('STALE_QUOTE');
    if (!body) {
      const statusUntil = start + 300000 - Number(age) * 1000;
      if (at >= statusUntil) fail('STATUS_UNAVAILABLE');
      expires = Math.min(expires, statusUntil);
    }
    return { data, at };
  }

  function matchesToken(token, expected) {
    return token?.chainId === expected.chainId && token.decimals === expected.decimals &&
      token.symbol === expected.symbol && typeof token.address === 'string' &&
      token.address.toLowerCase() === expected.address;
  }
  function matchesPair(item, amount) {
    return item?.fromChainId === from.chainId && item.toChainId === to.chainId &&
      item.fromAmount === amount && matchesToken(item.fromToken, from) && matchesToken(item.toToken, to);
  }
  function gasEstimate(costs) {
    if (!Array.isArray(costs) || !costs.length) return null;
    let total = 0n;
    for (const cost of costs) {
      const token = cost?.token;
      if (token?.chainId !== 56 || token.decimals !== 18 || token.symbol !== 'BNB' ||
          typeof cost.amount !== 'string' || !/^(?:0|[1-9]\d{0,44})$/.test(cost.amount)) return null;
      total += BigInt(cost.amount);
    }
    return String(total);
  }
  async function quote(input) {
    const amountIn = String(input);
    const { data, at } = await read('https://li.quest/v1/advanced/routes', {
      fromChainId: from.chainId, toChainId: to.chainId,
      fromTokenAddress: from.address, toTokenAddress: to.address,
      options: { bridges: { allow: ['near'] }, slippage: 0.005 }, fromAmount: amountIn
    });
    if (!Array.isArray(data?.routes)) fail('UNVERIFIED_QUOTE');
    if (!data.routes.length) fail('NO_ROUTE');
    const route = data.routes[0];
    if (!matchesPair(route, amountIn) || route.containsSwitchChain !== false ||
        !Array.isArray(route.steps) || route.steps.length !== 1) fail('UNVERIFIED_QUOTE');
    const step = route.steps[0], estimate = step?.estimate;
    if (step?.tool !== 'near' || !matchesPair(step.action, amountIn) ||
        step.action.slippage !== 0.005 || estimate?.tool !== 'near' ||
        estimate.fromAmount !== amountIn) fail('UNVERIFIED_QUOTE');
    if (step.type === 'lifi') {
      const parts = step.includedSteps;
      if (!Array.isArray(parts) || !parts.length ||
          parts.at(-1)?.type !== 'cross' || parts.at(-1).tool !== 'near' ||
          !parts.slice(0, -1).every(s => s?.type === 'protocol' && s.tool === 'feeCollection')) {
        fail('UNVERIFIED_QUOTE');
      }
    } else if (step.type !== 'cross') fail('UNVERIFIED_QUOTE');
    if (estimate.feeCosts != null && (!Array.isArray(estimate.feeCosts) ||
        estimate.feeCosts.some(f => f?.included !== true))) fail('UNVERIFIED_QUOTE');
    const amountOut = route.toAmount, minAmountOut = route.toAmountMin;
    for (const amount of [amountOut, minAmountOut, estimate.toAmount, estimate.toAmountMin]) {
      if (amount == null || amount === '') fail('MISSING_TERMS');
      if (typeof amount !== 'string' || !/^[1-9]\d{0,44}$/.test(amount)) fail('UNVERIFIED_QUOTE');
    }
    if (amountOut !== estimate.toAmount || minAmountOut !== estimate.toAmountMin ||
        BigInt(minAmountOut) > BigInt(amountOut)) fail('UNVERIFIED_QUOTE');
    return { amountIn, amountOut, minAmountOut, at: new Date(at).toISOString(), gasBNB: gasEstimate(estimate.gasCosts) };
  }

  const timer = setTimeout(cancel, 60000);
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    const { data } = await read('https://status.kraken.com/api/v2/components.json');
    if (data?.page?.name !== 'Kraken' || !Array.isArray(data.components)) fail('STATUS_UNAVAILABLE');
    const statuses = data.components.filter(c => c?.name === 'USDC (USDC) - Base');
    if (statuses.length !== 1 || statuses[0].status !== 'operational') fail('STATUS_UNAVAILABLE');
    const nominal = target * 10n ** 12n;
    const first = await quote(nominal);
    // Round up in integer cents of USDT, then add one cent for the two fresh checks.
    const cent = 10n ** 16n, divisor = BigInt(first.minAmountOut) * cent;
    const revised = ((target * nominal + divisor - 1n) / divisor + 1n) * cent;
    const rows = [first, await quote(revised), await quote(revised)];
    checkTime();
    return { kind: 'public', goal: goalText, expires, rows };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}
