// The web page receives only the signed quote service's minimal comparison data.
// Browser storage, credentials and destination addresses are never used here.
export async function confidentialPreview(goal, {request = fetch, now = Date.now, signal} = {}) {
  const fail = code => { throw new Error(code); };
  if (typeof goal !== 'string' || !/^[1-9]\d{0,4}(?:\.\d{1,6})?$/.test(goal)) fail('INVALID_REQUEST');
  const [whole, part = ''] = goal.split('.');
  const target = BigInt(whole + part.padEnd(6,'0'));
  if (target < 2500000n) fail('INVALID_REQUEST');
  const start = now();
  let response, data;
  try {
    response = await request('NETDUE_PREVIEW_ORIGIN/api/preview', {
      method:'POST', body:JSON.stringify({goal}), headers:{'Content-Type':'application/json'},
      cache:'no-store', credentials:'omit', redirect:'error', referrerPolicy:'no-referrer', signal
    });
    if (response.status !== 429) data = await response.json();
  } catch { fail('CONFIDENTIAL_UNAVAILABLE'); }
  if (response.status === 429) fail('RATE_LIMIT');
  if (!response.ok) {
    const allowed = ['UNVERIFIED_QUOTE','MISSING_TERMS','INVALID_REQUEST','STATUS_UNAVAILABLE','STALE_QUOTE'];
    fail(allowed.includes(data?.error) ? data.error : 'CONFIDENTIAL_UNAVAILABLE');
  }
  const end = now();
  if (data?.kind !== 'confidential' || data.goal !== goal || !Number.isSafeInteger(data.expires) ||
      !Array.isArray(data.rows) || data.rows.length !== 3) fail('UNVERIFIED_QUOTE');
  if (end < start || end >= data.expires || data.expires > end + 65000) fail('STALE_QUOTE');
  const unit = 10n ** 12n, cent = 10n ** 16n;
  const nominal = target * unit;
  let amount = nominal, previous = 0;
  const rows = data.rows.map((row,index) => {
    if (!row || row.amountIn !== String(amount) ||
        ![row.amountOut, row.minAmountOut].every(n => typeof n === 'string' && /^[1-9]\d{0,44}$/.test(n)) ||
        BigInt(row.minAmountOut) > BigInt(row.amountOut) || typeof row.at !== 'string') fail('UNVERIFIED_QUOTE');
    const stamp = Date.parse(row.at);
    if (!Number.isFinite(stamp) || stamp <= previous || stamp > end + 5000 || stamp < start - 15000 ||
        stamp + 60000 < data.expires) fail('STALE_QUOTE');
    previous = stamp;
    if (index === 0) {
      const divisor = BigInt(row.minAmountOut) * cent;
      amount = ((target * nominal + divisor - 1n) / divisor + 1n) * cent;
    }
    return {amountIn:row.amountIn, amountOut:row.amountOut, minAmountOut:row.minAmountOut, at:row.at};
  });
  return {kind:'confidential', goal, rows, expires: Math.min(start + 60000,data.expires)};
}
