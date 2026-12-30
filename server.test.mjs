// These tests use localhost, an in-memory status response and recorded CLI fields.
// No provider is contacted and no signing profile is created.
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createDemoServer } from './server.mjs';
import { errorCode, preview, targetUnits } from './live.mjs';

const capture = JSON.parse(readFileSync(new URL('evidence/repeat.json', import.meta.url)));
const packageInfo = { name: '@defuse-protocol/nearcom-cli', version: '0.6.0' };
const address = '0x' + 'a'.repeat(40);
const other = '0x' + 'b'.repeat(40);
const healthy = { name: 'USDC (USDC) - Base', status: 'operational' };
const failure = expected => error => errorCode(error) === expected;

function fixture({ change = () => {}, components = [healthy], age = 0 } = {}) {
  let clock = Date.parse(capture.selection.readAt);
  const verbs = [], roots = new Set(), destinations = new Set();
  let i = 0;
  async function request(url, options) {
    assert.equal(url, 'https://status.kraken.com/api/v2/components.json');
    assert.equal(options.redirect, 'error');
    return Response.json({ page: { name: 'Kraken' }, components }, { headers: { age: String(age) } });
  }
  async function run(executable, [bin, verb, ...args], { cwd, env, windowsHide, timeout }) {
    verbs.push(verb);
    roots.add(cwd);
    assert.equal(executable, process.execPath);
    assert.ok(bin.endsWith('nearcom.mjs'));
    assert.equal(windowsHide, true);
    assert.equal(timeout, 65000);
    assert.equal(env.NODE_COMPILE_CACHE, join(cwd, 'compile-cache'));
    assert.equal(env.HOME, cwd);
    const password = join(cwd, 'password');
    assert.deepEqual(args.splice(-5), ['--data-dir', join(cwd, 'isolated'), '--password-file', password, '--json']);
    assert.ok(existsSync(password));
    let data = { address };
    if (verb === 'init') data.apiUrl = 'https://near.com';
    if (verb === 'balances') data.balances = [];
    if (verb === 'logout') data.loggedOut = true;
    if (verb === 'withdraw' || verb === 'swap') {
      const recorded = capture.previews[i++];
      clock = Date.parse(recorded.at);
      data = { ...recorded, address, privateProviderField: 'never return this' };
      assert.equal(verb, recorded.kind);
      if (verb === 'withdraw') {
        const recipient = args.at(-1);
        assert.match(recipient, /^0x[0-9a-f]{40}$/);
        destinations.add(recipient);
        assert.deepEqual(args, ['--asset', 'USDC@base', '--amount', recorded.amount, '--to', recipient]);
        data.recipient = recipient;
      } else {
        assert.deepEqual(args, ['--from', 'USDT@bsc', '--to', 'USDC@base', '--amount-out', recorded.amount]);
      }
    } else {
      assert.deepEqual(args, []);
    }
    change(data, verb, i, ms => { clock += ms; });
    return { stdout: JSON.stringify({ ok: true, data }) };
  }
  const deps = { request, run, now: () => clock, readManifest: async () => packageInfo, platform: 'linux' };
  function cleaned() {
    assert.equal(roots.size, 1);
    assert.equal(existsSync([...roots][0]), false);
    assert.equal(verbs.at(-1), 'logout');
  }
  return { deps, verbs, cleaned, destinations };
}

test('live target accepts six decimals, bounded in integer USDC units', () => {
  assert.equal(targetUnits('2.50'), 2500000n);
  assert.equal(targetUnits('99999.999999'), 99999999999n);
  assert.equal(targetUnits('249.999999'), 249999999n);
  for (const bad of ['2.499999', '1', '0250', '100000', '250.', ' 250', '250.0000000', '2e3', null, 250]) {
    assert.throws(() => targetUnits(bad), failure('INVALID_REQUEST'));
  }
});

test('the disposable CLI flow sends only preview arguments and returns selected terms', async () => {
  const f = fixture();
  const result = await preview('250', f.deps);
  assert.deepEqual(f.verbs, ['init', 'login', 'balances', 'withdraw', 'withdraw', 'swap', 'withdraw', 'balances', 'logout']);
  assert.equal(f.destinations.size, 1);
  assert.deepEqual(result.rows, capture.previews);
  assert.deepEqual(result.selection, {
    goalUSDC: '250', availability: 'operational', readAt: capture.selection.readAt
  });
  f.cleaned();
});

for (const [name, change, code = 'UNVERIFIED_QUOTE'] of [
  ['different login profile', (q, v) => { if (v === 'login') q.address = other; }],
  ['nonempty initial profile', (q, v, i) => { if (v === 'balances' && !i) q.balances = [{}]; }],
  ['nonempty final profile', (q, v, i) => { if (v === 'balances' && i) q.balances = [{}]; }],
  ['profile changed on conversion', (q, v) => { if (v === 'swap') q.address = other; }],
  ['wrong withdrawal chain', q => { if (q.label === 'nominal') q.destinationChain = 'bsc'; }],
  ['wrong withdrawal contract', q => { if (q.label === 'revised') q.verifyingContract = 'intents.near'; }],
  ['different withdrawal recipient', q => { if (q.label === 'repeat') q.recipient = other; }],
  ['wrong swap input', (q, v) => { if (v === 'swap') q.from = 'USDT@eth'; }],
  ['mismatched cost', (q, v) => { if (v === 'swap') q.maxAmountIn = '1'; }],
  ['missing conversion maximum', (q, v) => { if (v === 'swap') delete q.maxAmountIn; }, 'MISSING_TERMS'],
  ['missing withdrawal minimum', q => { if (q.label === 'nominal') delete q.minAmountOut; }, 'MISSING_TERMS'],
  ['quote already expired', q => { if (q.label === 'repeat') q.deadline = q.at; }, 'STALE_QUOTE'],
  ['quote expires during cleanup', (q, v, i, tick) => { if (v === 'logout') tick(120000); }, 'STALE_QUOTE'],
  ['provider unavailable', (q, v) => { if (v === 'swap') throw Error('unavailable'); }, 'PREVIEW_UNAVAILABLE'],
  ['logout unconfirmed', (q, v) => { if (v === 'logout') q.loggedOut = false; }]
]) {
  test(name + ' with profile cleanup', async () => {
    const f = fixture({ change });
    await assert.rejects(preview('250', f.deps), failure(code));
    f.cleaned();
  });
}

test('unknown, ambiguous, suspended and stale status all stop before CLI initialization', async () => {
  for (const options of [
    { components: [] }, { components: [healthy, healthy] },
    { components: [{ ...healthy, status: 'partial_outage' }] }, { age: 300 }
  ]) {
    const f = fixture(options);
    await assert.rejects(preview('250', f.deps), failure('STATUS_UNAVAILABLE'));
    assert.deepEqual(f.verbs, []);
  }
});

test('unsupported platform and wrong CLI version stop before any provider request', async () => {
  const { deps } = fixture();
  let requests = 0;
  deps.request = () => { requests++; };
  await assert.rejects(preview('250', { ...deps, platform: 'win32' }), failure('POSIX_REQUIRED'));
  deps.readManifest = async () => ({ ...packageInfo, version: '0.7.0' });
  await assert.rejects(preview('250', deps), failure('PREVIEW_UNAVAILABLE'));
  assert.equal(requests, 0);
});

async function local(t, run) {
  const server = createDemoServer(run);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); server.closeAllConnections(); });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const post = (body, headers = {}) => fetch(origin + '/check', {
    method: 'POST', body, headers: { 'content-type': 'application/json', origin, ...headers }
  });
  return { origin, post };
}

test('loopback serves the page and accepts only a same-origin target string', async t => {
  const seen = [];
  const { origin, post } = await local(t, async goal => { seen.push(goal); return { rows: [], selection: { goalUSDC: goal } }; });
  const page = await fetch(origin);
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('cache-control'), 'no-store');
  assert.match(await page.text(), /NetDue/);
  const body = '{"goal":"250"}';
  assert.equal((await post(body, { origin: 'http://localhost' })).status, 400);
  assert.equal((await post(body, { 'content-type': 'text/plain' })).status, 400);
  for (const bad of ['{}', 'null', 'broken', '{"goal":250}', '{"goal":"2.499999"}',
    '{"goal":"250","cap":"255"}', '{"goal":"250","floor":"2.50"}', '{"goal":"250","goal":"251"}']) {
    assert.equal((await post(bad)).status, 422);
  }
  assert.equal((await post('{ "goal" : "250.000001" }')).status, 200);
  assert.deepEqual(seen, ['250.000001']);
});

test('one check at a time, unavailable provider returns no private diagnostic and permits retry', async t => {
  const entered = Promise.withResolvers(), finish = Promise.withResolvers();
  let first = true;
  const { post } = await local(t, async () => {
    if (!first) return { rows: [], selection: {} };
    first = false;
    entered.resolve();
    await finish.promise;
    throw Error('provider diagnostic');
  });
  const body = '{"goal":"250"}';
  const pending = post(body);
  await entered.promise;
  const busy = await post(body);
  finish.resolve();
  assert.equal(busy.status, 429);
  const unavailable = await pending;
  assert.equal(unavailable.status, 503);
  assert.deepEqual(await unavailable.json(), { error: 'PREVIEW_UNAVAILABLE' });
  assert.equal((await post(body)).status, 200);
});

test('native Windows explains the POSIX requirement over the live endpoint', {
  skip: process.platform !== 'win32'
}, async t => {
  const { post } = await local(t);
  const response = await post('{"goal":"250"}');
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: 'POSIX_REQUIRED' });
});
