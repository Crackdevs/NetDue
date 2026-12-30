// All requests terminate in a fixture. Nothing reads environment variables or contacts a provider.
import test from 'node:test';
import assert from 'node:assert/strict';
import { allowedOrigin, handle, parseTarget, quotePlan } from './preview.mjs';

const start = Date.UTC(2026, 11, 30);
const iso = ms => new Date(start + ms).toISOString();
const marker = 'offline-test-only';
const nominal = '250000000000000000000', revised = '252200000000000000000';
const healthy = { name:'USDC (USDC) - Base', status:'operational' };
const statusPage = () => ({ page:{ name:'Kraken' }, components:[{ ...healthy }] });
const origin = 'https://crackdevs.github.io';

function fixture({ status = statusPage(), age = '12', edit, intercept } = {}) {
  const calls = [], verified = [];
  let time = start;
  async function request(url, options) {
    const i = calls.length;
    calls.push({ url, ...options });
    time += 100;
    const response = intercept?.(i);
    if (response) return response;
    if (!i) return Response.json(status, { headers:{ age } });
    const echo = JSON.parse(options.body);
    const quote = {
      amountIn:echo.amount, minAmountIn:echo.amount, amountOut:i === 1 ? '249075603' : '251200000',
      minAmountOut:['','247830224','250100000','249999999'][i], withdrawFee:'1300'
    };
    const data = { quoteRequest:echo, quote, timestamp:new Date(time).toISOString(),
      correlationId:'provider-trace', signature:'ed25519:' + '1'.repeat(64) };
    edit?.({ i, data, echo, quote, tick:ms => { time += ms; } });
    return Response.json(data);
  }
  function verify(data) {
    verified.push(data);
    return true;
  }
  return { request, verify, now:() => time, calls, verified };
}

function incoming({ method = 'POST', from = origin, body = '{"goal":"250"}', headers, query = '' } = {}) {
  return new Request('https://netdue.invalid/preview' + query, {
    method, headers:{ ...(from === null ? {} : { Origin:from }), 'Content-Type':'application/json', ...headers },
    body:method === 'POST' ? body : undefined
  });
}
function serve(f) {
  return handle(incoming(), () => marker, (goal, key) => quotePlan(goal, key, f));
}
async function errorIs(response, status, code = 'INVALID_REQUEST') {
  assert.equal(response.status, status);
  assert.deepEqual(await response.json(), { error:code });
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(response.headers.get('netlify-cdn-cache-control'), 'no-store');
}

test('USDC target range and precision are enforced before status or quote requests', async () => {
  assert.equal(parseTarget('2.50'), 2500000n);
  assert.equal(parseTarget('99999.999999'), 99999999999n);
  const f = fixture();
  for (const value of [null, 250, '', '0', '2.499999', '250.', '250.0000001', '0250', '-3', ' 3', '1e3', '100000']) {
    await assert.rejects(quotePlan(value, marker, f), { message:'INVALID_REQUEST' });
  }
  await assert.rejects(quotePlan('250', '', f), { message:'CONFIDENTIAL_UNAVAILABLE' });
  assert.equal(f.calls.length, 0);
});

test('only three signed confidential dry estimates leave the service as sanitized rows', async () => {
  const f = fixture();
  const res = await serve(f);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), origin);
  assert.equal(res.headers.get('cache-control'), 'private, no-store');
  assert.equal(res.headers.get('netlify-cdn-cache-control'), 'no-store');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  const row = (amountIn, amountOut, minAmountOut, at) => ({ amountIn, amountOut, minAmountOut, at:iso(at) });
  assert.deepEqual(await res.json(), { kind:'confidential', goal:'250', expires:start + 60000, rows:[
    row(nominal,'249075603','247830224',200),
    row(revised,'251200000','250100000',300),
    row(revised,'251200000','249999999',400)
  ] });
  assert.equal(f.calls.length, 4);
  assert.equal(f.verified.length, 3);
  const [status, ...quotes] = f.calls;
  assert.equal(status.url, 'https://status.kraken.com/api/v2/components.json');
  assert.equal(status.method ?? 'GET', 'GET');
  assert.equal(status.body, undefined);
  assert.ok(!JSON.stringify(status).includes(marker));
  for (const call of f.calls) {
    assert.equal(call.cache, 'no-store');
    assert.equal(call.redirect, 'error');
    assert.equal(call.credentials, 'omit');
    assert.ok(call.signal instanceof AbortSignal);
  }
  const { recipient, refundTo, confidentiality } = JSON.parse(quotes[0].body);
  assert.match(recipient, /^0x[0-9a-f]{40}$/);
  assert.match(refundTo, /^0x[0-9a-f]{40}$/);
  assert.notEqual(recipient, refundTo);
  assert.ok(['basic','advanced'].includes(confidentiality));
  for (const [i, call] of quotes.entries()) {
    assert.equal(call.url, 'https://1click.chaindefuser.com/v0/quote');
    assert.equal(call.method, 'POST');
    const headers = new Headers(call.headers);
    assert.equal(headers.get('x-api-key'), marker);
    assert.equal(headers.get('content-type'), 'application/json');
    assert.equal(headers.has('cookie'), false);
    const body = JSON.parse(call.body);
    assert.deepEqual(body, {
      dry:true, swapType:'EXACT_INPUT', slippageTolerance:50, confidentiality,
      originAsset:'nep141:bnb-0x55d398326f99059ff775485246999027b3197955.omdep.near',
      destinationAsset:'nep141:base-0x833589fcd6edb6e08f4c7c32d4f71b54bda02913.omft.near',
      amount:i ? revised : nominal, depositType:'ORIGIN_CHAIN', recipientType:'DESTINATION_CHAIN',
      refundType:'ORIGIN_CHAIN', recipient, refundTo, deadline:iso(300000 + 100 * (i+1))
    });
    assert.deepEqual(f.verified[i].quoteRequest, body);
    assert.ok(f.verified[i].signature && f.verified[i].quote && f.verified[i].timestamp);
  }
  const next = fixture();
  await serve(next);
  const other = JSON.parse(next.calls[1].body);
  assert.notEqual(other.recipient, recipient);
  assert.notEqual(other.refundTo, refundTo);
});

test('an exact-cent result adds one cent once and the recheck uses the same amount', async () => {
  const f = fixture({ edit:({ quote }) => { quote.amountOut = quote.minAmountOut = '250000000'; } });
  const { rows } = await quotePlan('250', marker, f);
  assert.deepEqual(rows.map(r => r.amountIn), [nominal,'250010000000000000000','250010000000000000000']);
});

test('the installed SDK rejects an invalid signature without a verifier stub', async () => {
  const f = fixture();
  delete f.verify;
  await errorIs(await serve(f), 503, 'UNVERIFIED_QUOTE');
  assert.equal(f.calls.length, 2);
});

test('bad signatures on any leg stop the sequence and return no partial prices', async () => {
  for (const leg of [1,2,3]) {
    const f = fixture();
    let n = 0;
    f.verify = () => ++n !== leg;
    await errorIs(await serve(f), 503, 'UNVERIFIED_QUOTE');
    assert.equal(n, leg);
    assert.equal(f.calls.length, leg + 1);
  }
});

test('a signature cannot substitute for matching request terms, confidentiality or dry mode', async () => {
  for (const field of ['dry','swapType','slippageTolerance','confidentiality','originAsset','destinationAsset',
    'amount','depositType','recipientType','refundType','recipient','refundTo','deadline']) {
    const f = fixture({ edit:({ echo, i }) => { if (i === 2) delete echo[field]; } });
    await errorIs(await serve(f), 503, 'UNVERIFIED_QUOTE');
    assert.equal(f.calls.length, 3, field);
  }
  for (const change of [
    ({ echo }) => { echo.confidentiality = 'public'; }, ({ echo }) => { echo.dry = false; },
    ({ echo }) => { echo.recipient = echo.refundTo; }, ({ echo }) => { echo.appFees = [{ fee:1 }]; },
    ({ echo }) => { echo.appFees = {}; }, ({ data }) => { data.txHash = 'unexpected'; },
    ({ quote }) => { quote.depositAddress = 'unexpected'; }, ({ quote }) => { quote.deadline = iso(300000); },
    ({ data }) => { delete data.quote; }, ({ data }) => { delete data.quoteRequest; }
  ]) {
    await errorIs(await serve(fixture({ edit:change })), 503, 'UNVERIFIED_QUOTE');
  }
});

test('invalid base-unit strings and missing or inconsistent output bounds fail closed', async () => {
  for (const field of ['amountOut','minAmountOut']) {
    for (const value of ['0','00','01','1.25','-1','1e6',123,'','1'.repeat(46)]) {
      const f = fixture({ edit:({ quote }) => { quote[field] = value; } });
      await errorIs(await serve(f), 503, 'UNVERIFIED_QUOTE');
    }
  }
  for (const patch of [{ amountIn:revised },{ amountOut:null },{ minAmountOut:'249075604' }]) {
    const f = fixture({ edit:({ quote }) => Object.assign(quote, patch) });
    await errorIs(await serve(f), 503, 'UNVERIFIED_QUOTE');
  }
  const f = fixture({ edit:({ i, quote }) => { if (i === 3) delete quote.minAmountOut; } });
  await errorIs(await serve(f), 503, 'MISSING_TERMS');
});

test('quotes must be fresh, sequential and still usable after the last response', async () => {
  for (const stamp of ['yesterday',iso(-10001),iso(5201)]) {
    const f = fixture({ edit:({ data }) => { data.timestamp = stamp; } });
    await errorIs(await serve(f), 503, 'STALE_QUOTE');
  }
  for (const stamp of [iso(300),iso(299)]) {
    const f = fixture({ edit:({ i, data }) => { if (i === 3) data.timestamp = stamp; } });
    await errorIs(await serve(f), 503, 'STALE_QUOTE');
  }
  const late = fixture({ edit:({ i, tick }) => { if (i === 3) tick(59600); } });
  await errorIs(await serve(late), 503, 'STALE_QUOTE');
  const older = fixture({ edit:({ i, data }) => { if (i === 1) data.timestamp = iso(-10000); } });
  assert.equal((await quotePlan('250',marker,older)).expires, start + 50000);
});

test('an unavailable, ambiguous or stale Kraken status stops before any 1Click call', async () => {
  for (const options of [
    { status:null }, { status:{ ...statusPage(), page:{ name:'other' } } },
    ...[[],[healthy,healthy],[{ ...healthy,status:'maintenance' }],[{ ...healthy,name:'USDC' }],null]
      .map(components => ({ status:{ ...statusPage(), components } })),
    { age:'241' }, { age:'-1' }, { age:'bad' },
    { intercept:() => new Response(null,{ status:503 }) }, { intercept:() => new Response('bad JSON') },
    { intercept:() => { throw Error('status error'); } }
  ]) {
    const f = fixture(options);
    await errorIs(await serve(f), 503, 'STATUS_UNAVAILABLE');
    assert.equal(f.calls.length, 1);
  }
  assert.equal((await serve(fixture({ age:'240' }))).status, 200);
});

test('provider failures and unexpected exceptions expose only a stable public code', async () => {
  for (const status of [401,403,429,500,503]) {
    const f = fixture({ intercept:i => i === 2 && new Response('provider diagnostic',{ status }) });
    await errorIs(await serve(f), status === 429 ? 429 : 503,
      status === 429 ? 'RATE_LIMIT' : 'CONFIDENTIAL_UNAVAILABLE');
    assert.equal(f.calls.length, 3);
  }
  for (const intercept of [() => new Response('invalid JSON'), () => { throw Error(marker); },
    () => { throw new DOMException('timeout','TimeoutError'); }]) {
    const f = fixture({ intercept:i => i && intercept() });
    await errorIs(await serve(f), 503, 'CONFIDENTIAL_UNAVAILABLE');
  }
  await errorIs(await handle(incoming(), () => { throw Error(marker); }), 503, 'CONFIDENTIAL_UNAVAILABLE');
});

test('CORS accepts only the NetDue origin and never retrieves credentials for preflight', async () => {
  assert.equal(allowedOrigin, origin);
  let calls = 0;
  const denied = req => handle(req, () => ++calls, () => ++calls);
  for (const from of [null,'null','http://crackdevs.github.io',origin + '.invalid',origin + '/NetDue']) {
    for (const method of ['OPTIONS','POST']) {
      const res = await denied(incoming({ from, method }));
      await errorIs(res, 403);
      assert.equal(res.headers.has('access-control-allow-origin'), false);
    }
  }
  const res = await denied(incoming({ method:'OPTIONS' }));
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('vary'), 'Origin');
  assert.equal(res.headers.get('access-control-allow-origin'), origin);
  assert.equal(res.headers.get('access-control-allow-methods'), 'POST');
  assert.equal(res.headers.get('access-control-allow-headers'), 'Content-Type');
  assert.equal(res.headers.has('access-control-allow-credentials'), false);
  assert.equal(calls, 0);
});

test('request shape, byte limits and goal boundaries exclude private budget fields and overrides', async () => {
  let calls = 0;
  const check = options => handle(incoming(options), () => ++calls, () => ++calls);
  for (const options of [
    { method:'GET' },{ method:'PUT' },{ query:'?goal=250' },{ headers:{ 'Content-Type':'text/plain' } },
    ...['', '{}','{"goal":250}','{"goal":"250","goal":"2.5"}','{"goal":"250","cap":"256"}',
      '{"goal":"250","floor":"3"}','{"goal":"250","dry":false}','{"goal":"250","recipient":"0x1"}',
      '{"goal":"250"}'.padEnd(65)].map(body => ({ body }))
  ]) await errorIs(await check(options), 400);
  await errorIs(await check({ headers:{ 'Content-Length':'65' } }), 413);
  for (const goal of ['2.499999','100000','1.2.3','3.1234567']) {
    await errorIs(await check({ body:JSON.stringify({ goal }) }), 422);
  }
  assert.equal(calls, 0);
});
