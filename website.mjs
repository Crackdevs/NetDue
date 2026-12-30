// This file is inlined only in the public website. No wallet, profile or API key.
function setupWebsite() {
  // A Codespace runs the same personal CLI checker and forwards a private port.
  // The public website never receives its session, credentials or quote.
  const privateButton = document.createElement('button');
  privateButton.id = 'privatePreview';
  privateButton.setAttribute('aria-haspopup','dialog');
  privateButton.innerHTML = icon('shield') + '<span>Confidential</span>';
  const panel = document.createElement('div');
  panel.id = 'confidential';
  panel.hidden = true;
  panel.innerHTML = `
    <p>Check a confidential NEAR Intents conversion and a withdrawal to Base in your own private GitHub Codespace. No local installation or wallet needed.</p>
    <ol>
      <li>Sign in to GitHub and choose <b>Create codespace</b>. Setup runs automatically.</li>
      <li>If NetDue doesn’t open, go to <b>Ports</b> and open <b>4197</b> in a browser. Keep it private.</li>
      <li>Choose <b>Request fresh preview</b>. Open the breakdown to see the three <code>intents.far</code> withdrawal quotes. Try changing the spending limit.</li>
    </ol>
    <p class="hint">GitHub hosts the checker and may charge for usage beyond your allowance. Stop the Codespace when you finish.</p>
    <a class="primary privateLaunch" href="https://codespaces.new/Crackdevs/NetDue?quickstart=1" target="_blank" rel="noopener noreferrer">Open GitHub Codespaces ${icon('arrow')}</a>
    <button class="dialogLink" id="viewRecorded">Try a recorded example instead</button>
    <p class="hint">Your budget stays in the browser. The provider sees trial amounts. A later payout on Base would be public.</p>`;
  $('guide').append(panel);
  helpTitles.confidential = 'Confidential preview';
  privateButton.onclick = () => openGuide('confidential');
  $('viewRecorded').onclick = () => {
    $('guide').close();
    $('routeTrial')?.remove();
    switchTo('demo');
    choose(2);
    expand(true);
    $('routeTrial').open = true;
    $('routeTrial').querySelector('summary').focus({ preventScroll:true });
    $('routeTrial').scrollIntoView({ block:'center', behavior:'instant' });
  };
  $('howSetup').onclick = privateButton.onclick;
  Object.assign(errors, {
    NO_ROUTE:['No live quote','No route for this amount','NEAR Intents didn’t return a route. Try a different target, or check again later.'],
    RATE_LIMIT:['Request limit reached','Please try again later','The provider limits repeated quotes from the same network. You can still use the recorded examples.'],
    STATUS_UNAVAILABLE:['Status unavailable','Base status unconfirmed','We couldn’t confirm Kraken’s USDC service on Base. Try again later.'],
    PREVIEW_UNAVAILABLE:['Live check unavailable','Couldn’t get a quote','Check your connection and try again. Your browser needs access to LI.FI and Kraken.'],
    MISSING_TERMS:['Cannot verify','Missing quote limits','The provider did not return the amounts needed to verify this route.'],
    STALE_QUOTE:['Refresh needed','This quote has expired','Get a new quote to check the current rate.']
  });
  $('mode').prepend($('new'));
  $('mode').addEventListener('click', () => {
    if (mode !== 'demo') $('routeTrial')?.remove();
  });
  $('new').after(privateButton);
  $('mode').classList.add('webModes');
  $('new').setAttribute('aria-label','Live quote');
  $('new').querySelectorAll('span').forEach(span => span.textContent = 'Live quote');
  $('request').querySelector('.hint').textContent = 'Public route via LI.FI · No wallet needed';
  const notes = $('privacyCopy').querySelectorAll('p');
  notes[1].textContent = 'Your budget and deposit minimum stay in this tab. LI.FI sees trial amounts that reveal your target. LI.FI and Kraken receive network information such as your IP address.';
  notes[2].textContent = 'This live route is public. Open Confidential to check a separate conversion and withdrawal in a private Codespace.';
  $('how').querySelector('p').textContent = 'NetDue checks how much USDT on BNB Smart Chain could cover the USDC you need on Base. No money moves.';
  const steps = $('how').querySelectorAll('li');
  steps[1].textContent = 'Your browser checks Kraken’s USDC service on Base and asks LI.FI for a NEAR Intents route. It adjusts the USDT input, then compares two fresh estimates at that input.';
  steps[2].textContent = 'The lower minimum must cover your target and the quoted input must fit your USDT limit. Network fees in BNB are separate.';
  $('how').querySelectorAll('p')[1].textContent = 'Live quotes are public estimates. Recorded quotes show an earlier confidential route. Neither guarantees settlement or exchange credit.';
  $('howSetup').textContent = 'Open confidential preview';
  $('safety').querySelectorAll('p')[2].textContent = 'Your browser sends trial USDT amounts directly to LI.FI. The first equals your target in numbers. LI.FI and Kraken can see your network information. No wallet address is sent.';
  $('safety').querySelectorAll('p')[3].textContent = 'Live quote uses a public route. Confidential runs the separate checker in GitHub Codespaces. It checks that each withdrawal names intents.far. The internal route keeps activity off public NEAR, while operators can still see details. Any Base payout would be public.';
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
function webReceiptLabels(isPublic) {
  if (isPublic) $('routeTrial')?.remove();
  else recordedRouteTrial(activeRecord);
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
