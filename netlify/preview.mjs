import { randomBytes } from 'node:crypto';
import { verifyQuoteSignature } from '@defuse-protocol/one-click-sdk-typescript';
import { USDT, USDC } from '../policy.mjs';

const statusUrl = 'https://status.kraken.com/api/v2/components.json';
const provider = 'https://1click.chaindefuser.com/v0/quote';
const unit = 10n ** 12n;
const cent = 10n ** 16n;
const fail = code => { throw new Error(code); };
const address = () => '0x' + randomBytes(20).toString('hex');
const positive = n => typeof n === 'string' && /^[1-9]\d{0,44}$/.test(n);
const fresh = 60000;

export function parseTarget(text) {
  if (typeof text !== 'string' || !/^[1-9]\d{0,4}(?:\.\d{1,6})?$/.test(text)) fail('INVALID_REQUEST');
  const [whole, part = ''] = text.split('.');
  const value = BigInt(whole + part.padEnd(6,'0'));
  if (value < 2500000n) fail('INVALID_REQUEST');
  return value;
}

// Only a signed 1Click dry quote for the requested confidential path is eligible.
// It is distinct from the local four-quote plan. No transaction is prepared.
export async function quotePlan(goal, key, { request = fetch, now = Date.now,
  verify = verifyQuoteSignature, signal = AbortSignal.timeout(26000) } = {}) {
  const target = parseTarget(goal);
  if (!key) fail('CONFIDENTIAL_UNAVAILABLE');
  const started = now();
  const options = { cache: 'no-store', redirect: 'error', credentials: 'omit', signal };
  let status;
  try {
    const res = await request(statusUrl, options);
    const age = res.headers.get('age') ?? '0';
    if (!res.ok || !/^\d+$/.test(age) || Number(age) > 240) fail('STATUS_UNAVAILABLE');
    status = await res.json();
  } catch { fail('STATUS_UNAVAILABLE'); }
  const entries = Array.isArray(status?.components) ? status.components.filter(c => c?.name === 'USDC (USDC) - Base') : [];
  if (status?.page?.name !== 'Kraken' || entries.length !== 1 || entries[0].status !== 'operational') fail('STATUS_UNAVAILABLE');
  const recipient = address(), refundTo = address();
  let expires = started + fresh, previous = 0;
  async function preview(amount) {
    const body = {
      dry: true, swapType: 'EXACT_INPUT', slippageTolerance: 50, confidentiality: 'basic',
      originAsset: USDT, destinationAsset: USDC, amount: String(amount),
      depositType: 'ORIGIN_CHAIN', recipientType: 'DESTINATION_CHAIN', refundType: 'ORIGIN_CHAIN',
      recipient, refundTo, deadline: new Date(now() + 300000).toISOString()
    };
    const res = await request(provider, { ...options, method: 'POST', body: JSON.stringify(body),
      headers: { 'Content-Type':'application/json', 'X-API-Key': key } });
    if (res.status === 429) fail('RATE_LIMIT');
    if (!res.ok) fail('CONFIDENTIAL_UNAVAILABLE');
    const data = await res.json();
    const echo = data?.quoteRequest, quote = data?.quote;
    if (!echo || !quote || !verify(data) || !Object.entries(body).every(([k,v]) => echo[k] === v)
        || quote.depositAddress != null || quote.deadline != null || data.txHash != null
        || (echo.appFees != null && (!Array.isArray(echo.appFees) || echo.appFees.length))) fail('UNVERIFIED_QUOTE');
    const { amountIn, amountOut, minAmountOut } = quote;
    if (minAmountOut == null) fail('MISSING_TERMS');
    if (amountIn !== body.amount || !positive(amountOut) || !positive(minAmountOut)
        || BigInt(minAmountOut) > BigInt(amountOut)) fail('UNVERIFIED_QUOTE');
    const stamp = Date.parse(data.timestamp);
    if (!Number.isFinite(stamp) || stamp < started - 10000 || stamp > now() + 5000
        || stamp <= previous || now() >= expires) fail('STALE_QUOTE');
    previous = stamp;
    expires = Math.min(expires, stamp + fresh);
    return { amountIn, amountOut, minAmountOut, at: new Date(stamp).toISOString() };
  }
  const nominal = target * unit;
  const first = await preview(nominal);
  const divisor = BigInt(first.minAmountOut) * cent;
  const revised = ((target * nominal + divisor - 1n) / divisor + 1n) * cent;
  const rows = [first, await preview(revised), await preview(revised)];
  if (now() >= expires) fail('STALE_QUOTE');
  return { kind:'confidential', goal, expires, rows };
}

export const allowedOrigin = 'https://crackdevs.github.io';
export async function handle(req, getKey, run = quotePlan) {
  const headers = {
    'Cache-Control':'private, no-store', 'Netlify-CDN-Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff', Vary:'Origin'
  };
  const err = (status, error = 'INVALID_REQUEST') => Response.json({error},{status, headers});
  if (req.headers.get('origin') !== allowedOrigin) return err(403);
  headers['Access-Control-Allow-Origin'] = allowedOrigin;
  if (req.method === 'OPTIONS') {
    return new Response(null, {status:204, headers:{...headers,'Access-Control-Allow-Methods':'POST',
      'Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600'}});
  }
  if (req.method !== 'POST' || new URL(req.url).search || req.headers.get('content-type') !== 'application/json') return err(400);
  const len = Number(req.headers.get('content-length'));
  if (len > 64) return err(413);
  let goal;
  try {
    const text = await req.text();
    if (text.length > 64 || !/^\s*\{\s*"goal"\s*:\s*"[0-9.]+"\s*\}\s*$/.test(text)) return err(400);
    goal = JSON.parse(text).goal;
    parseTarget(goal);
  } catch { return err(422); }
  try {
    const result = await run(goal, getKey());
    return Response.json(result, {headers});
  } catch (error) {
    const code = error?.message;
    if (code === 'RATE_LIMIT') return err(429,code);
    return err(503,['STATUS_UNAVAILABLE','UNVERIFIED_QUOTE','MISSING_TERMS','STALE_QUOTE'].includes(code)
      ? code : 'CONFIDENTIAL_UNAVAILABLE');
  }
}
