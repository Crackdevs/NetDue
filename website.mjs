// Inlined only on the public website. The 1Click credential stays on the server.
function webInitialMode() {
  return location.hash === '#confidential' ? 'privatePreview' : location.hash === '#recorded' ? 'demo' : 'new';
}
function setupWebsite() {
  const privateButton = document.createElement('button');
  privateButton.id = 'privatePreview';
  privateButton.innerHTML = icon('shield') + '<span>Confidential</span>';
  privateButton.onclick = () => {
    if (!confidentialMode()) switchTo('privatePreview');
  };
  $('mode').prepend($('new'));
  $('new').after(privateButton);
  $('mode').classList.add('webModes');
  $('new').setAttribute('aria-label','Live quote');
  $('new').querySelectorAll('span').forEach(span => span.textContent = 'Live quote');
  window.addEventListener('hashchange', () => {
    if (!['#confidential','#recorded',''].includes(location.hash)) return;
    const next = webInitialMode();
    if (mode !== next) switchTo(next);
  });
  $('howSetup').onclick = () => {
    $('guide').close();
    privateButton.click();
    privateButton.focus();
  };
  $('localHelp').textContent = 'Test a recorded route';
  $('localHelp').onclick = () => {
    $('routeTrial')?.remove();
    switchTo('demo');
    choose(2);
    expand(true);
    $('routeTrial').open = true;
    $('routeTrial').querySelector('summary').focus({ preventScroll:true });
    $('routeTrial').scrollIntoView({ block:'center', behavior:'instant' });
  };
  Object.assign(errors, {
    NO_ROUTE:['No live quote','No route for this amount','NEAR Intents didn’t return a route. Try a different target, or check again later.'],
    RATE_LIMIT:['Request limit reached','Please try again later','The provider limits repeated quotes. You can still use the recorded examples.'],
    STATUS_UNAVAILABLE:['Status unavailable','Base status unconfirmed','We couldn’t confirm Kraken’s USDC service on Base. Try again later.'],
    PREVIEW_UNAVAILABLE:['Live check unavailable','Couldn’t get a quote','Check your connection and try again. Your browser needs access to LI.FI and Kraken.'],
    CONFIDENTIAL_UNAVAILABLE:['Confidential quote unavailable','Couldn’t get a confidential quote','Try again later or open a recorded example. No public quote was requested.'],
    MISSING_TERMS:['Cannot verify','Missing quote limits','The provider did not return the amounts needed to verify this route.'],
    STALE_QUOTE:['Refresh needed','This quote has expired','Get a new quote to check the current rate.']
  });
  $('how').querySelector('p').textContent = 'NetDue checks how much USDT on BNB Smart Chain could cover the USDC you need on Base. No money moves.';
  const steps = $('how').querySelectorAll('li');
  steps[1].textContent = 'Live quote uses LI.FI’s public route. Confidential asks NEAR 1Click for private settlement. We check Kraken’s USDC service on Base and compare two estimates for the same adjusted USDT input.';
  steps[2].textContent = 'The lower minimum must cover your target and the quoted input must fit your USDT limit. Network fees in BNB are separate.';
  $('how').querySelectorAll('p')[1].textContent = 'Recorded quotes show earlier, expired withdrawal previews. No estimate guarantees settlement or exchange credit.';
  $('howSetup').textContent = 'Open confidential preview';
  $('safety').querySelectorAll('p')[2].textContent = 'Live quote shares trial amounts with LI.FI and network details with LI.FI and Kraken. Confidential sends your target to NetDue’s server. NEAR 1Click sees trial amounts and can infer your target.';
  $('safety').querySelectorAll('p')[3].textContent = 'Confidential requests a swap on NEAR’s private shard. Operators can see the details. A BNB Smart Chain deposit and a Base payout would be public and could be linked by amount and timing.';
}
function webModeChanged() {
  const confidential = confidentialMode();
  $('privatePreview').setAttribute('aria-pressed', String(confidential));
  $('howSetup').hidden = confidential;
  if (mode !== 'demo') $('routeTrial')?.remove();
  $('request').querySelector('.hint').textContent = confidential
    ? 'Only your target goes to NetDue · No wallet needed'
    : 'Public route via LI.FI · No wallet needed';
  const notes = $('privacyCopy').querySelectorAll('p');
  notes[1].textContent = confidential
    ? 'Your budget and deposit minimum stay in this tab. NetDue’s server sees your target and network details. NEAR 1Click sees trial amounts and can infer your target.'
    : mode === 'new' ? 'Your budget and deposit minimum stay in this tab. LI.FI sees trial amounts that reveal your target. LI.FI and Kraken receive network information such as your IP address.'
    : 'Your entries stay in this tab. NetDue does not save them.';
  notes[2].textContent = confidential
    ? 'The swap would settle privately on NEAR. The deposit on BNB Smart Chain and payout on Base would be public.'
    : mode === 'new' ? 'This route is public. Select Confidential to preview a swap with private settlement on NEAR.'
    : '';
  notes[2].hidden = !requestMode();
}
function webPrompt(waiting) {
  if (confidentialMode()) {
    if (waiting) return noResult('Checking 1Click','Checking confidential quotes…','We’ll compare two minimums for the same USDT amount.',true);
    return noResult('Ready to check','Will the private route cover it?','Preview a swap with private settlement on NEAR. The deposit and payout would be public.',true);
  }
  if (waiting) return noResult('Checking the route','Checking live quotes…','We’ll compare two minimums for the same USDT amount.',true);
  noResult('Ready to check','How much USDT will it take?','Enter what you need on Base and your spending limit. We’ll check the lowest quoted amount against your target.',true);
}
function webAmounts(record) {
  const [,revised,repeat] = record.rows;
  const lower = lowerPreview(revised,repeat);
  return {record, low:BigInt(lower.minAmountOut), expected:BigInt(lower.amountOut),cost:BigInt(lower.amountIn)};
}
function webGas(record) {
  if (record.kind === 'confidential') return 'NEAR 1Click · Confidential · BNB gas is separate.';
  const gas = record.rows[2].gasBNB;
  return 'NEAR Intents via LI.FI · ' + (gas == null ? 'BNB gas is separate.' : 'Gas extra, about ' + trimAmount(money(gas,18)) + ' BNB.');
}
function webPriceHelp(quoted,label) {
  helpTitles.costInfo = label;
  $('costInfo').querySelector('p').textContent = quoted
    ? 'This is the USDT input we checked twice. The route may change. Gas is paid separately in BNB and is outside your USDT limit.'
    : 'This is the maximum USDT required for the conversion. The final spend may be lower. Both prices can change before settlement.';
}
function recordedRouteTrial(record) {
  let trial = $('routeTrial');
  if (trial?.dataset.sample !== String(selected)) {
    trial?.remove();
    trial = document.createElement('details');
    trial.id = 'routeTrial';
    trial.dataset.sample = selected;
    trial.innerHTML = `
      <summary>Test the confidential route ${icon('down')}</summary>
      <p>Change one contract on a copy of these quotes. Prices stay fixed and no money moves.</p>
      <div class="contracts">
        <span>Initial <code></code></span>
        <span>Revised <code></code></span>
        <span>Rechecked <code></code></span>
      </div>
      <label><input type="checkbox" id="changeContract">Use intents.near for the recheck</label>
      <div role="status" id="trialResult"></div>`;
    $('repeatNote').after(trial);
  }
  function update() {
    const rows = record.rows.map(row => ({ ...row }));
    if ($('changeContract').checked) rows[3].verifyingContract = 'intents.near';
    trial.querySelectorAll('code').forEach((cell,i) => {
      cell.textContent = rows[[0,1,3][i]].verifyingContract;
    });
    const goal = valueOf('target'), cap = valueOf('cap',18), floor = valueOf('floor');
    const code = goal > 0n && cap > 0n && floor !== null && floor >= 0n
      ? checkPlan({ ...record, rows, goal, cap, floor, t:Date.parse(rows[3].at) }) : null;
    const pass = ['PREVIEW_CANDIDATE_ONLY','MINIMUM_SHORT','EXPECTED_SHORT','OVER_CAP'].includes(code);
    $('trialResult').classList.toggle('pass', pass);
    $('trialResult').textContent = pass ? 'Contract check passed · All three match'
      : code === 'CHECK_DESTINATION' ? 'Contract mismatch · CHECK_DESTINATION'
      : 'Cannot verify the contracts';
  }
  $('changeContract').onchange = update;
  update();
}
function webReceiptLabels(record) {
  const quoted = webEstimate(record);
  if (quoted) $('routeTrial')?.remove();
  else recordedRouteTrial(activeRecord);
  $('compTitle').textContent = record.kind === 'confidential' ? 'Confidential quotes' : quoted ? 'Live route estimates' : 'Withdrawal quotes';
  $('comparison').querySelector('table').setAttribute('aria-label', quoted ? 'USDT inputs and USDC outputs' : 'Withdrawal previews in USDC');
  const headers = $('comparison').querySelectorAll('th');
  headers[1].textContent = quoted ? 'Input · USDT' : 'Requested';
  headers[2].textContent = quoted ? 'Expected · USDC' : 'Expected';
  headers[3].textContent = quoted ? 'Minimum · USDC' : 'Minimum';
  $('comparison').querySelector('.fullPrice span').textContent = quoted ? 'Rechecked input' : 'Maximum up front';
}
function webReceipt(record, threshold) {
  const confidential = record.kind === 'confidential';
  $('when').textContent = (confidential ? 'NEAR 1Click · ' : 'Public route · ') + utc(record.rows[2].at);
  $('against').textContent = 'Against ' + money(threshold);
  $('routeRows').innerHTML = record.rows.map((q,i) => {
    const pass = BigInt(q.minAmountOut) >= threshold;
    return evidenceRow(['Quote','Input · USDT','Expected · USDC','Minimum · USDC','Result'],
      [['Initial','Revised','Rechecked'][i], trimAmount(money(q.amountIn,18)), money(q.amountOut), money(q.minAmountOut)],
      pass,pass ? 'Meets minimum' : 'Falls short');
  }).join('');
  $('fullPrice').textContent = trimAmount(money(record.rows[2].amountIn,18)) + ' USDT';
  $('repeatNote').textContent = 'We use the lower of the revised and rechecked minimums. ' + (confidential
    ? 'This preview requests confidential settlement on NEAR. A deposit on BNB Smart Chain and payout on Base would be public. BNB gas is separate.'
    : 'The route allows 0.5% slippage. NetDue clears estimates after 60 seconds. ' + webGas(record));
}
function webQuoteText(record) {
  const {low,cost} = webAmounts(record);
  return ['NetDue · ' + (record.kind === 'confidential' ? 'Confidential estimate' : 'Public estimate') + ' from ' + record.rows[2].at,
    'USDT on BNB Smart Chain → USDC on Base',
    'Quoted input ' + trimAmount(money(cost,18)) + ' USDT',
    'Revised minimum ' + money(record.rows[1].minAmountOut) + ' USDC',
    'Rechecked minimum ' + money(record.rows[2].minAmountOut) + ' USDC',
    'Lower minimum ' + money(low) + ' USDC', webGas(record),
    'Preview only. Prices and exchange terms can change.'].join('\n');
}
