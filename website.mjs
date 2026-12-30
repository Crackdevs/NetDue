// This file is inlined only in the public website. No wallet, profile or API key.
function setupWebsite() {
  Object.assign(errors, {
    NO_ROUTE:['No live quote','No route for this amount','NEAR Intents didn’t return a route. Try a different target, or check again later.'],
    RATE_LIMIT:['Request limit reached','Please try again later','The provider limits repeated quotes from the same network. You can still use the recorded examples.'],
    STATUS_UNAVAILABLE:['Status unavailable','Base status unconfirmed','We couldn’t confirm Kraken’s USDC service on Base. Try again later.'],
    PREVIEW_UNAVAILABLE:['Live check unavailable','Couldn’t get a quote','Check your connection and try again. Your browser needs access to LI.FI and Kraken.'],
    MISSING_TERMS:['Cannot verify','Missing quote limits','The provider did not return the amounts needed to verify this route.'],
    STALE_QUOTE:['Refresh needed','This quote has expired','Get a new quote to check the current rate.']
  });
  $('mode').prepend($('new'));
  $('new').setAttribute('aria-label','Live quote');
  $('new').querySelectorAll('span').forEach(span => span.textContent = 'Live quote');
  $('request').querySelector('.hint').textContent = 'Public route via LI.FI · No wallet needed';
  const notes = $('privacyCopy').querySelectorAll('p');
  notes[1].textContent = 'Your budget and deposit minimum stay in this tab. LI.FI sees trial amounts that reveal your target. LI.FI and Kraken receive network information such as your IP address.';
  notes[2].textContent = 'The live route is public. Recorded examples show the separate confidential preview available with local setup.';
  $('how').querySelector('p').textContent = 'NetDue checks how much USDT on BNB Smart Chain could cover the USDC you need on Base. No money moves.';
  const steps = $('how').querySelectorAll('li');
  steps[1].textContent = 'Your browser checks Kraken’s USDC service on Base and asks LI.FI for a NEAR Intents route. It adjusts the USDT input, then compares two fresh estimates at that input.';
  steps[2].textContent = 'The lower minimum must cover your target and the quoted input must fit your USDT limit. Network fees in BNB are separate.';
  $('how').querySelectorAll('p')[1].textContent = 'Live quotes are public estimates. Recorded quotes show an earlier confidential route. Neither guarantees settlement or exchange credit.';
  $('howSetup').textContent = 'How to run the confidential preview';
  $('safety').querySelectorAll('p')[2].textContent = 'Your browser sends trial USDT amounts directly to LI.FI. The first equals your target in numbers. LI.FI and Kraken can see your network information. No wallet address is sent.';
  $('safety').querySelectorAll('p')[3].textContent = 'The live quote uses a public route. Only the separate local checker and its recorded examples check the confidential withdrawal contract, intents.far. A withdrawal on Base would still be public.';
  $('install').querySelector('p').textContent = 'Live quotes work here without setup. To compare a confidential conversion and a separate withdrawal, run the local NEAR Intents checker from the source code.';
  helpTitles.install = 'Confidential preview';
  $('localHelp').textContent = 'Local setup';
}
function webPrompt(waiting) {
  if (waiting) return noResult('Checking the route','Checking live quotes…','We’ll compare two minimums for the same USDT amount.',true);
  noResult('Ready to check','How much USDT will it take?','Enter what you need on Base and your spending limit. We’ll check the lowest quoted amount against your target.',true);
}
function webAmounts(record) {
  const [,revised,repeat] = record.rows;
  const lower = lowerPreview(revised,repeat);
  return {record, low:BigInt(lower.minAmountOut), expected:BigInt(lower.amountOut),cost:BigInt(lower.amountIn)};
}
function webGas(record) {
  const gas = record.rows[2].gasBNB;
  return 'NEAR Intents via LI.FI · ' + (gas == null ? 'BNB gas is separate.' : 'Gas extra, about ' + trimAmount(money(gas,18)) + ' BNB.');
}
function webPriceHelp(isPublic,label) {
  helpTitles.costInfo = label;
  $('costInfo').querySelector('p').textContent = isPublic
    ? 'This is the USDT input we checked twice. The route may change. Gas is paid separately in BNB and is outside your USDT limit.'
    : 'This is the maximum USDT required for the conversion. The final spend may be lower. Both prices can change before settlement.';
}
function webReceiptLabels(isPublic) {
  $('compTitle').textContent = isPublic ? 'Live route estimates' : 'Withdrawal quotes';
  $('comparison').querySelector('table').setAttribute('aria-label', isPublic ? 'USDT inputs and USDC outputs' : 'Withdrawal previews in USDC');
  const headers = $('comparison').querySelectorAll('th');
  headers[1].textContent = isPublic ? 'Input · USDT' : 'Requested';
  headers[2].textContent = isPublic ? 'Expected · USDC' : 'Expected';
  headers[3].textContent = isPublic ? 'Minimum · USDC' : 'Minimum';
  $('comparison').querySelector('.fullPrice span').textContent = isPublic ? 'Rechecked input' : 'Maximum up front';
}
function webReceipt(record, threshold) {
  $('when').textContent = 'Public route · ' + utc(record.rows[2].at);
  $('against').textContent = 'Against ' + money(threshold);
  $('routeRows').innerHTML = record.rows.map((q,i) => {
    const pass = BigInt(q.minAmountOut) >= threshold;
    return evidenceRow(['Quote','Input · USDT','Expected · USDC','Minimum · USDC','Result'],
      [['Initial','Revised','Rechecked'][i], trimAmount(money(q.amountIn,18)), money(q.amountOut), money(q.minAmountOut)],
      pass,pass ? 'Meets minimum' : 'Falls short');
  }).join('');
  $('fullPrice').textContent = trimAmount(money(record.rows[2].amountIn,18)) + ' USDT';
  $('repeatNote').textContent = 'We use the lower of the revised and rechecked minimums. The route allows 0.5% slippage. NetDue clears estimates after 60 seconds. ' + webGas(record);
}
function webQuoteText(record) {
  const {low,cost} = webAmounts(record);
  return ['NetDue · Public estimate from ' + record.rows[2].at,
    'USDT on BNB Smart Chain → USDC on Base',
    'Quoted input ' + trimAmount(money(cost,18)) + ' USDT',
    'Revised minimum ' + money(record.rows[1].minAmountOut) + ' USDC',
    'Rechecked minimum ' + money(record.rows[2].minAmountOut) + ' USDC',
    'Lower minimum ' + money(low) + ' USDC', webGas(record),
    'Preview only. Prices and exchange terms can change.'].join('\n');
}
