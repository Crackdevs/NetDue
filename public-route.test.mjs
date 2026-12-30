// Synthetic responses only. No credentials, requests to third parties or payments.
import test from 'node:test';
import assert from 'node:assert/strict';
import { publicPreview } from './public-route.mjs';

const start = Date.UTC(2026, 11, 30);
const fromToken = { chainId: 56, symbol: 'USDT', decimals: 18, address: '0x55d398326f99059ff775485246999027b3197955' };
const toToken = { chainId: 8453, symbol: 'USDC', decimals: 6, address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bda02913' };
const healthy = { name: 'USDC (USDC) - Base', status: 'operational' };
const gas = { token: { symbol: 'BNB', decimals: 18, chainId: 56 }, amount: '19000000000000' };

function fixture({ edit, status = [healthy], age = 18, reject, http = 200 } = {}) {
  let time = start;
  const calls = [];
  const request = async (url, options) => {
    const i = calls.length;
    calls.push({ url, ...options });
    time += 100;
    if (!i) return Response.json({ page: { name: 'Kraken' }, components: status }, { headers: { age: String(age) } });
    if (reject) throw Error('private provider diagnostic');
    const { fromAmount } = JSON.parse(options.body);
    const action = { fromToken: { ...fromToken }, toToken: { ...toToken }, fromChainId: 56, toChainId: 8453,
      fromAmount, slippage: 0.005 };
    const toAmount = i === 1 ? '249075603' : '251200000';
    const toAmountMin = i === 1 ? '247830224' : i === 2 ? '250100000' : '249999999';
    const estimate = { tool: 'near', fromAmount, toAmount, toAmountMin,
      feeCosts: [{ included: true }], gasCosts: [structuredClone(gas)] };
    const step = { type: 'lifi', tool: 'near', action, estimate,
      includedSteps: [{ type: 'protocol', tool: 'feeCollection' }, { type: 'cross', tool: 'near' }] };
    const route = { ...structuredClone(action), toAmount, toAmountMin, containsSwitchChain: false,
      steps: [step], id: 'irrelevant provider tracking ID' };
    const data = { routes: [route] };
    edit?.({ route, data, step, estimate, i, tick: elapsed => { time += elapsed; } });
    return Response.json(data, { status: http });
  };
  return { request, now: () => time, calls };
}

test('only the requested pair, quantities and route settings leave the browser', async () => {
  const f = fixture();
  const result = await publicPreview('250.0000', f);
  assert.equal(f.calls.length, 4);
  assert.equal(f.calls[0].url, 'https://status.kraken.com/api/v2/components.json');
  assert.equal(f.calls[0].method, 'GET');
  assert.equal(f.calls[0].body, undefined);
  const nominal = '250000000000000000000', revised = '252200000000000000000';
  for (const [i, call] of f.calls.entries()) {
    assert.equal(call.cache, 'no-store');
    assert.equal(call.credentials, 'omit');
    assert.equal(call.redirect, 'error');
    assert.equal(call.referrerPolicy, 'no-referrer');
    if (i === 0) continue;
    assert.equal(call.url, 'https://li.quest/v1/advanced/routes');
    assert.equal(call.method, 'POST');
    assert.deepEqual(JSON.parse(call.body), {
      fromChainId: 56, toChainId: 8453, fromTokenAddress: fromToken.address, toTokenAddress: toToken.address.toLowerCase(),
      options: { bridges: { allow: ['near'] }, slippage: 0.005 }, fromAmount: i === 1 ? nominal : revised
    });
  }
  const row = (i, amountIn, amountOut, minAmountOut) => ({
    amountIn, amountOut, minAmountOut, at: new Date(start + 100 * i).toISOString(), gasBNB: gas.amount
  });
  assert.deepEqual(result, { kind: 'public', goal: '250.0000', expires: start + 60000, rows: [
    row(2, nominal, '249075603', '247830224'), row(3, revised, '251200000', '250100000'),
    row(4, revised, '251200000', '249999999')
  ] });
});

test('invalid targets make no requests', async () => {
  const f = fixture();
  for (const value of [null, 250, '2.499999', '100000', '3.0000001', '3e2', '0250', ' 250']) {
    await assert.rejects(publicPreview(value, f), { message: 'INVALID_REQUEST' });
  }
  assert.equal(f.calls.length, 0);
});

test('the revised amount rounds exact cents once and missing gas stays unknown', async () => {
  const f = fixture({ edit: ({ route, estimate, i }) => {
    if (i === 1) route.toAmountMin = estimate.toAmountMin = '125000000';
    if (i === 1) delete estimate.gasCosts;
    if (i === 2) estimate.gasCosts[0].token.chainId = 1;
    if (i === 3) estimate.gasCosts.push(gas);
  } });
  const { rows } = await publicPreview('250', f);
  assert.equal(rows[1].amountIn, '500010000000000000000');
  assert.deepEqual(rows.map(r => r.gasBNB), [null, null, '38000000000000']);
});

test('missing, duplicated, suspended or stale status stops before any quotes', async () => {
  for (const options of [{ status: [] }, { status: [healthy, healthy] }, { age: 300 },
    { status: [{ ...healthy, status: 'degraded_performance' }] }]) {
    const f = fixture(options);
    await assert.rejects(publicPreview('250', f), { message: 'STATUS_UNAVAILABLE' });
    assert.equal(f.calls.length, 1);
  }
  const recent = await publicPreview('250', fixture({ age: 270 }));
  assert.equal(recent.expires, start + 30000);
  const delayed = fixture({ age: 270, edit: ({ i, tick }) => { if (i === 3) tick(30000); } });
  await assert.rejects(publicPreview('250', delayed), { message: 'STALE_QUOTE' });
});

for (const [name, edit, message = 'UNVERIFIED_QUOTE'] of [
  ['empty routes', ({ data }) => { data.routes = []; }, 'NO_ROUTE'],
  ['missing minimum', ({ route }) => { delete route.toAmountMin; }, 'MISSING_TERMS'],
  ['wrong input asset', ({ route }) => { route.fromToken.address = toToken.address; }],
  ['wrong output chain', ({ step }) => { step.action.toToken.chainId = 56; }],
  ['wrong decimals', ({ route }) => { route.toToken.decimals = 18; }],
  ['wrong provider', ({ step }) => { step.includedSteps[1].tool = 'other'; }],
  ['wrong quantity', ({ estimate }) => { estimate.fromAmount = '1'; }],
  ['invalid output', ({ route, estimate }) => { route.toAmountMin = estimate.toAmountMin = '999999999'; }],
  ['malformed integer', ({ route, estimate }) => { route.toAmountMin = estimate.toAmountMin = '2e7'; }],
  ['inconsistent estimate', ({ estimate }) => { estimate.toAmountMin = '1'; }],
  ['additional steps', ({ route }) => { route.steps.push({}); }],
  ['additional fee', ({ estimate }) => { estimate.feeCosts[0].included = false; }],
  ['recheck at expiry', ({ tick }) => tick(59600), 'STALE_QUOTE']
]) test(name + ' on final observation invalidates the whole preview', async () => {
  const f = fixture({ edit: value => { if (value.i === 3) edit(value); } });
  await assert.rejects(publicPreview('250', f), { message });
  assert.equal(f.calls.length, 4);
});

test('provider errors, rate limits and cancellation are sanitized', async () => {
  for (const [options, message] of [[{ reject: true }, 'PREVIEW_UNAVAILABLE'], [{ http: 429 }, 'RATE_LIMIT'],
    [{ http: 503 }, 'PREVIEW_UNAVAILABLE']]) {
    const f = fixture(options);
    await assert.rejects(publicPreview('250', f), { message });
    assert.equal(f.calls.length, 2);
  }
  const f = fixture();
  await assert.rejects(publicPreview('250', { ...f, signal: AbortSignal.abort() }), { message: 'PREVIEW_UNAVAILABLE' });
  assert.equal(f.calls.length, 0);
});
