// Inlined by build.py so a file: page needs no server or imported scripts.
const $ = id => document.getElementById(id);
const codespaceBuild = LOCAL_BUILD && location.protocol === 'https:' &&
  document.querySelector('meta[name="netdue-codespace"]')?.content === location.origin;
const localBuild = LOCAL_BUILD && (codespaceBuild || location.origin === 'http://127.0.0.1:4197');
const webBuild = WEB_BUILD && (location.protocol === 'https:' || location.hostname === '127.0.0.1');
const canPreview = localBuild || webBuild;
const webEstimate = record => record?.kind === 'public' || record?.kind === 'confidential';
const expiryTime = record => webEstimate(record) ? record.expires : planExpiresAt(record);
let currentRequest;
const valueOf = (id, places = 6) => {
  try { return parseUnits($(id).value.trim(), places); }
  catch { return null; }
};
const money = (value, digits = 6) => decimal(BigInt(value), digits);
const utc = iso => new Date(iso).toISOString().slice(11, 19) + ' UTC';
const icon = type => '<svg class="i" aria-hidden="true"><use href="#' + type + '"/></svg>';
let mode = null, selected = 2, requestId = 0, busy = false;
let live = null, failure = '', expiry, lastTarget = '', requests = 0;
const confidentialMode = () => webBuild && mode === 'privatePreview';
const requestMode = () => mode === 'new' || confidentialMode();

const root = document.documentElement;
const each = (q, fn) => document.querySelectorAll(q).forEach(fn);
const defaults = () => ({ target:'250', cap:'256', floor:'2.50' });
const edits = { own:{ target:'',cap:'',floor:'' }, new:defaults() };
if (webBuild) edits.privatePreview = defaults();
let demoDraft, showing = false, lastStatus = '', activeRecord;
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const trimAmount = n => n.replace(/(\.\d*?[1-9])0+$|\.0+$/, '$1');
// Round only the compact display. Keep exact numbers when a cap is close
// or a user enters a more precise spending limit.
const milli = 10n ** 15n;
const compactUSDT = n => money((n + milli / 2n) / milli, 3);

function trace() {
  $('trace').textContent = !requestMode()
    ? 'No amounts are sent in this mode.'
    : webBuild ? (requests ? 'Last target checked in this tab: ' + lastTarget + ' USDC.' : 'No live quote requested yet.')
    : requests ? 'Requests in this tab: ' + requests + '. The last request contained only your target of ' + lastTarget + ' USDC.'
    : codespaceBuild ? 'Only your target will go to your private GitHub Codespace.'
    : 'No preview requested yet. Only your target will go to the local server.';
  $('privateLabel').textContent = mode === 'own' ? 'Your entries stay in this browser' : 'Your limits stay in this browser';
  $('modalTrace').textContent = $('trace').textContent;
}
function expand(open) {
  showing = open && Boolean(activeRecord);
  if (!showing) clearCopy();
  $('comparison').hidden = !showing;
  $('breakdown').setAttribute('aria-expanded', String(showing));
  $('breakdown').querySelector('span').textContent = showing ? 'Hide breakdown' : 'View quote breakdown';
}
function reveal(el) {
  el.scrollIntoView({ behavior:motion.matches ? 'instant' : 'smooth', block:'nearest' });
}
$('breakdown').onclick = () => {
  expand(!showing);
  if(showing) reveal($('comparison'));
};
$('hideBreakdown').onclick = () => { expand(false); $('breakdown').focus(); };
$('cases').ontoggle = () => { if ($('cases').open) reveal($('cases')); };
let copyVersion = 0, copyTimer;
function clearCopy() {
  copyVersion++;
  clearTimeout(copyTimer);
  $('quoteText').hidden = true;
  $('quoteText').value = '';
  $('copy').querySelector('span').textContent = 'Copy quote';
}
function lowerPreview(revised, repeat) {
  return BigInt(revised.minAmountOut) < BigInt(repeat.minAmountOut) ? revised : repeat;
}
function quoteText(record) {
  if (webEstimate(record)) return webQuoteText(record);
  const [initial,revised,conversion,repeat] = record.rows;
  const title = mode === 'demo' ? 'NetDue · Recorded example, 28 Dec 2026' : 'NetDue · Preview from ' + repeat.at;
  return [title, 'USDT on BNB Smart Chain → USDC on Base',
    'Initial minimum ' + money(initial.minAmountOut) + ' USDC',
    'Revised withdrawal ' + money(revised.amountIn) + ' USDC',
    'Revised minimum ' + money(revised.minAmountOut) + ' USDC',
    'Rechecked minimum ' + money(repeat.minAmountOut) + ' USDC',
    'Lower minimum ' + money(lowerPreview(revised,repeat).minAmountOut) + ' USDC',
    'Maximum up front ' + money(conversion.maxAmountIn,18) + ' USDT',
    'Preview only. Prices and exchange terms can change.'].join('\n');
}
$('copy').onclick = async () => {
  if (requestMode()) expire();
  if (!showing || !activeRecord) return;
  clearCopy();
  const version = copyVersion, quote = quoteText(activeRecord);
  try {
    await navigator.clipboard.writeText(quote);
    if (version !== copyVersion) return;
    $('copy').querySelector('span').textContent = 'Quote copied';
  } catch {
    if (version !== copyVersion) return;
    const field = $('quoteText');
    field.value = quote;
    field.hidden = false;
    field.focus();
    field.select();
    $('copy').querySelector('span').textContent = 'Use your browser’s Copy command';
  }
  $('announcement').textContent = $('copy').textContent;
  copyTimer = setTimeout(() => { $('copy').querySelector('span').textContent = 'Copy quote'; }, 3000);
};
// Table content is generated from validated integer amounts and fixed labels.
function evidenceRow(labels, values, pass, label, cls = '') {
  const cells = [...values, '<span class="mark' + (pass ? '' : ' bad') + '">' +
    icon(pass ? 'ok' : 'warn') + label + '</span>'];
  return '<tr class="' + cls + '">' +
    cells.map((v, i) => '<td data-label="' + labels[i] + '">' + v + '</td>').join('') + '</tr>';
}
function showCases(all) {
  $('more').setAttribute('aria-expanded', String(all));
  $('more').textContent = all ? 'Show 2 key quotes' : 'Show all 7 quotes';
  Array.from($('historyRows').children).forEach((tr, i) => {
    tr.hidden = !all && i !== 4 && i !== 5;
  });
}
$('historyRows').innerHTML = observations.map(obs => evidenceRow(
  ['Requested', 'Expected', 'Quoted minimum', 'Against 2.50'],
  [money(parseUnits(obs.amount, 6)), money(obs.expected), money(obs.minimum)],
  obs.minimumOK, obs.minimumOK ? 'Minimum fits' : 'Minimum short',
  obs.estimateOK && !obs.minimumOK ? 'warn' : ''
)).join('');
showCases(false);
$('more').onclick = () => showCases($('more').getAttribute('aria-expanded') !== 'true');

function showEvidence(record, threshold) {
  if (record !== activeRecord) clearCopy();
  activeRecord = record;
  expand(showing);
  $('breakdown').hidden = !record;
  $('routeRows').replaceChildren();
  $('repeatNote').textContent = $('when').textContent = $('fullPrice').textContent = '';
  if (!record) return;
  if (webBuild) webReceiptLabels(record);
  if (webEstimate(record)) return webReceipt(record, threshold);
  const [initial, revised, conversion, repeat] = record.rows;
  $('fullPrice').textContent = money(conversion.maxAmountIn,18) + ' USDT';
  $('when').textContent = (mode === 'demo' ? 'Recorded 28 Dec 2026' : 'Fresh preview · ' + utc(repeat.at)) + ' · USDC';
  $('against').textContent = 'Against ' + money(threshold);
  const items = [['Initial', initial], ['Revised', revised], ['Rechecked', repeat]];
  $('routeRows').innerHTML = items.map(([name, q]) => {
    const pass = BigInt(q.minAmountOut) >= threshold;
    return evidenceRow(['Withdrawal', 'Requested', 'Expected', 'Minimum', 'Result'],
      [name, money(q.amountIn), money(q.amountOut), money(q.minAmountOut)],
      pass, pass ? 'Meets minimum' : 'Falls short');
  }).join('');
  $('repeatNote').textContent = 'All three withdrawal previews named ' + repeat.verifyingContract +
    '. We use the lower of the two revised minimums, checked before and after the conversion quote.';
}
function announce(label, reason, state) {
  const changed = lastStatus !== label + $('headline').textContent;
  lastStatus = label + $('headline').textContent;
  $('result').className = state;
  if (changed && !motion.matches) {
    void $('result').offsetWidth;
    $('result').classList.add('pulse');
  }
  $('badge').querySelector('use').setAttribute('href',state.includes('warning')?'#warn':state.includes('neutral')?'#info':'#tick');
  $('verdict').textContent = label;
  $('nearby').classList.toggle('warning',state.includes('warning'));
  $('nearby').classList.toggle('neutral',state.includes('neutral'));
  const near = state.includes('empty') ? 'View result' : $('headline').textContent;
  $('nearby').innerHTML = '<span>' + label + '</span><span>' + near + '</span>' + icon('down');
  $('explain').textContent = reason;
  const summary = [label, $('headline').textContent, reason, $('higher').hidden ? '' : $('higher').textContent]
    .filter(Boolean).map(s => /[.!?…]$/.test(s) ? s : s + '.').join(' ');
  if ($('announcement').textContent !== summary) $('announcement').textContent = summary;
}
function noResult(status, head, message, neutral=false) {
  $('kicker').textContent = '';
  $('headline').textContent = head;
  $('figures').replaceChildren();
  $('precise').textContent = $('caption').textContent = '';
  if ($('guide').open && !$('costInfo').hidden) $('guide').close();
  $('fallback').hidden = !requestMode() || busy || neutral;
  showEvidence(null);
  announce(status, message, (neutral ? 'neutral' : 'warning') + ' empty');
}
const errors = {
  POSIX_REQUIRED:['Live check unavailable', 'Use the Windows launcher', 'The quote tool needs Linux or macOS. On Windows, stop this server and run Start-NetDue.cmd from the separate Windows package.'],
  BUSY:['Live check unavailable', 'One check at a time', 'Wait for the previous check to finish, then try again.'],
  STATUS_UNAVAILABLE:['No usable route', 'Network status unconfirmed', 'We couldn’t confirm that Kraken accepts USDC on Base right now. Try again later.'],
  STALE_QUOTE:['Refresh needed','This preview expired', 'Request new quotes to see the latest minimum and maximum input.'],
  UNVERIFIED_QUOTE:['No usable route','Quote details don’t match','We couldn’t confirm the route, amounts or quote order. Request a new preview.'],
  MISSING_TERMS:['Cannot verify', 'Missing quote limits', 'We need both the minimum withdrawal and the maximum input. The expected amount can’t replace either one.'],
  INVALID_REQUEST:['Cannot verify','Check the target', 'Enter 2.50 to 99,999.999999 USDC without commas.'],
  PREVIEW_UNAVAILABLE:['Live check unavailable', 'No fresh quote', 'Check the local service and internet connection, then try again.']
};
function errorResult(code) {
  noResult(...(Object.hasOwn(errors, code) ? errors[code] : errors.PREVIEW_UNAVAILABLE));
}
function clearLive() {
  currentRequest?.abort();
  currentRequest = null;
  clearTimeout(expiry);
  live = null;
  failure = '';
}
function expire() {
  if (!requestMode() || !live) return;
  const left = expiryTime(live) - Date.now();
  clearTimeout(expiry);
  if (left > 0) {
    expiry = setTimeout(expire, Math.min(left, 120000));
    return;
  }
  clearLive();
  failure = 'STALE_QUOTE';
  render();
}
document.addEventListener('visibilitychange', expire);
window.addEventListener('pageshow', expire);

function comparison(goal, cap, floor) {
  if (mode === 'own') {
    const expected = valueOf('est'), low = valueOf('minOut'), cost = valueOf('maxIn',18);
    if (!$('verified').checked || $('asset').value !== 'base') {
      return noResult('Cannot verify','Confirm your quotes','Check the receiving pair and confirm the quotes are current for this route.');
    }
    if (!expected || !low || !cost || low > expected) {
      return noResult('Cannot verify','Check your amounts','Use the expected amount, quoted minimum and maximum input from the same route.');
    }
    return { low, cost, expected };
  }
  const record = mode === 'demo' ? samples[selected] : live;
  if (!record) {
    if (failure) return errorResult(failure);
    if (webBuild) return webPrompt(busy);
    if (busy) return noResult('Checking', 'Getting quotes…', 'This can take a minute. We’re checking public network status and requesting quotes with an empty test profile.', true);
    return noResult('Ready to check', 'Get a fresh quote', 'Choose your target, then request a preview. The service uses a temporary, empty profile and a random address.', true);
  }
  if (webEstimate(record)) {
    if (Date.now() >= record.expires || record.goal !== $('target').value) {
      clearLive();
      failure = 'STALE_QUOTE';
      return errorResult(failure);
    }
    return webAmounts(record);
  }
  const [ , revised, conversion, repeat] = record.rows;
  const t = mode === 'demo' ? Date.parse(repeat.at) : Date.now();
  const code = checkPlan({ ...record, goal, cap, floor, t });
  if (!['PREVIEW_CANDIDATE_ONLY', 'MINIMUM_SHORT', 'EXPECTED_SHORT', 'OVER_CAP'].includes(code)) {
    let error = 'UNVERIFIED_QUOTE';
    if (code === 'MISSING_TERMS') error = 'MISSING_TERMS';
    if (code === 'CHECK_VENUE') error = 'STATUS_UNAVAILABLE';
    if (code === 'STALE_OR_UNVERIFIED' && record.rows.some(q =>
        Date.parse(q?.deadline) <= t + 15000 || Date.parse(q?.at) + 120000 <= t)) error = 'STALE_QUOTE';
    if (mode === 'new') { clearLive(); failure = error; }
    return errorResult(error);
  }
  const lower = lowerPreview(revised, repeat);
  return { low: BigInt(lower.minAmountOut), expected: BigInt(lower.amountOut),
    cost: BigInt(conversion.maxAmountIn), record };
}

function invalid(id, message) {
  const input = $(id), feedback = $(id + 'Error');
  feedback.textContent = message;
  feedback.hidden = !message;
  if (message) input.setAttribute('aria-invalid','true');
  else input.removeAttribute('aria-invalid');
}
function fieldsValid() {
  const own = mode === 'own';
  const ids = ['target','cap','floor'];
  if (own) ids.push('est','minOut','maxIn');
  let complete = true, bad = false;
  for (const id of ids) {
    const places = id==='cap' || id==='maxIn' ? 18 : 6;
    const text = $(id).value.trim(), parsed = valueOf(id, places);
    let msg = '';
    $(id).classList.toggle('long', text.length > (id === 'floor' ? 6 : 9));
    if (!text && (!own || $('verified').checked)) msg = 'Enter an amount.';
    else if (text && parsed === null) msg = 'Use digits and up to ' + places + ' decimal places.';
    else if (parsed === 0n && id !== 'floor') msg = 'Enter an amount above zero.';
    else if (text && requestMode() && id === 'target' && !validTarget()) msg = 'Enter 2.50 to 99999.999999 USDC.';
    else if (id === 'minOut' && text && valueOf('est') && parsed > valueOf('est')) msg = 'The minimum can’t exceed the expected amount.';
    invalid(id, msg);
    showFullInput($(id));
    if (!text || msg) complete = false;
    if (msg) bad = true;
  }
  if (own) {
    const pair = $('asset').value;
    invalid('asset', pair === 'other' ? 'Choose native USDC on Base.' : !pair && $('verified').checked ? 'Select your receiving pair.' : '');
    if (pair !== 'base') complete = false;
  }
  return { complete, bad };
}
function render() {
  const goal = valueOf('target'), cap = valueOf('cap',18), floor = valueOf('floor');
  const demo = mode === 'demo', own = mode === 'own';
  $('floorHint').textContent = own ? 'Your exchange’s terms' : floor === 2500000n ? 'Kraken · Dec 2026' : 'Your minimum';
  $('scope').textContent = demo ? 'Recorded 28 Dec 2026' : own ? 'Offline comparison' : busy ? 'Checking quotes…'
    : confidentialMode() ? 'NEAR 1Click · Confidential' : webBuild ? 'NEAR Intents via LI.FI'
    : codespaceBuild ? 'Confidential preview' : 'Local preview';
  document.querySelector('.stamp use').setAttribute('href',demo ? '#calendar' : own ? '#lock' : confidentialMode() ? '#shield' : '#bolt');
  $('higher').hidden = !(goal && floor > goal);
  $('higher').textContent = $('higher').hidden ? '' : 'Your deposit minimum is higher. ' +
    (floor > 99999999999n ? 'This exceeds the fresh preview limit. Check your own quotes instead.'
      : floor < 2500000n ? 'Fresh previews start at 2.50 USDC. Requesting one shares the new target.'
      : 'For a new quote, enter ' + trimAmount(money(floor)) + ' USDC as your target in ' + (confidentialMode() ? 'Confidential' : webBuild ? 'Live quote' : 'Fresh preview') + '. This shares the new target.');
  $('tryCap').hidden = !demo;
  if (demo) {
    const example = samples[selected];
    const trial = cap >= BigInt(example.rows[2].maxAmountIn) ? ['2.56','102','255'][selected] : example.cap;
    $('tryCap').innerHTML = 'Try ' + trial + ' USDT ' + icon('arrow');
    $('tryCap').onclick = () => { $('cap').value = trial; render(); };
  }
  $('go').querySelector('span').textContent = busy ? 'Checking quotes…' : confidentialMode() ? 'Get confidential quote' : webBuild ? 'Get live quote' : 'Request fresh preview';
  $('go').querySelector('use').setAttribute('href', busy ? '#refresh' : confidentialMode() ? '#shield' : '#bolt');
  $('reset').disabled = busy;
  const { complete, bad } = fieldsValid();
  if (own && $('asset').value === 'other') return noResult('Network mismatch','Use native USDC on Base','The receiving asset and network both need to match.');
  if (requestMode() && !validTarget()) return errorResult('INVALID_REQUEST');
  if (!complete) {
    if (own && !bad && !$('verified').checked) return noResult('Enter your quote','What’s the minimum?','Use the minimum USDC from your withdrawal quote and the maximum USDT from your conversion quote. We’ll compare them here.',true);
    return noResult('Cannot verify','Check the highlighted fields','We need all the amounts. An estimate can’t replace a missing minimum or maximum.');
  }
  const terms = comparison(goal,cap,floor);
  if (!terms) return;
  const {low, cost, expected, record} = terms;
  const threshold = goal > floor ? goal : floor;
  const short = low < threshold, over = cost > cap;
  const term = floor > goal ? 'deposit minimum' : 'target';
  let reason = short ? money(threshold-low) + ' USDC below your ' + term + '.'
    : low === threshold ? 'Exactly meets your ' + term + '.'
    : money(low-threshold) + ' USDC above your ' + term + '.';
  if (short && expected >= threshold && !over) reason += ' Only the estimate passes.';
  if (over) {
    const difference = cost - cap;
    const delta = difference >= milli && difference % milli !== 0n
      ? 'About ' + compactUSDT(difference) : trimAmount(money(difference,18));
    reason = (short ? reason : 'Minimum met.') + ' ' + delta + ' USDT over budget.';
  }
  if (requestMode()) $('scope').textContent = 'Recheck by ' + utc(expiryTime(live));
  $('kicker').textContent = own ? 'Your quoted minimum' : 'Quoted minimum';
  $('headline').innerHTML = money(low) + ' <small>USDC</small>';
  const line = (label, n, unit) => '<div class="fig"><span>' + label + '</span><b>' + n + '<small> ' + unit + '</small></b></div>';
  const exact = money(cost,18);
  const compact = cost >= milli && (over ? cost-cap : cap-cost) >= milli && cap % milli === 0n;
  const rounded = compact && cost % milli !== 0n;
  const displayCost = rounded ? '<span aria-hidden="true">≈ ' + compactUSDT(cost) + '</span><span class="sr">' + exact + '</span>'
    : compact ? compactUSDT(cost) : trimAmount(exact);
  const quoted = webEstimate(record);
  const priceLabel = quoted ? 'Quoted input' : 'Maximum up front';
  const explainMax = '<button id="costHelp" aria-haspopup="dialog" title="See exact amount">' + priceLabel + ' ' + icon('info') + '</button>';
  $('figures').innerHTML = (own ? line('Expected amount',money(expected),'USDC') : '') +
    line(explainMax,displayCost,'USDT') +
    line('Your spending limit',compact ? compactUSDT(cap) : trimAmount(money(cap,18)),'USDT');
  $('precise').textContent = (quoted ? 'The quoted input is ' : 'This quote requires up to ') + exact + ' USDT.';
  if (webBuild) webPriceHelp(quoted, priceLabel);
  $('costHelp').onclick = () => openGuide('costInfo');
  $('costHelp').closest('.fig').onclick = e => {
    if (!e.target.closest('button') && !getSelection().toString()) $('costHelp').click();
  };
  $('caption').textContent = own ? 'Based on your entries. The quote source is unverified.' :
    demo ? 'Past quote. Final spend can differ.' : quoted ? webGas(record) : 'The two prices can change before settlement.';
  $('fallback').hidden = true;
  showEvidence(record,threshold);
  announce(short && over ? 'Both limits missed' : short ? 'Minimum too low' : over ? 'Budget exceeded' :
    'Target and budget met', reason, short || over ? 'warning' : '');
}
function fill(values) {
  for (const [id,text] of Object.entries(values)) $(id).value = text;
}
function choose(n,restore=false) {
  selected = n;
  const {goal,cap} = samples[n];
  fill(restore && demoDraft ? demoDraft : {target:goal,cap,floor:'2.50'});
  each('[data-n]', b => b.setAttribute('aria-pressed',String(Number(b.dataset.n)===n)));
  render();
}
function switchTo(next) {
  if (next === 'new' && !canPreview) return openGuide('install');
  const previous = {target:$('target').value,cap:$('cap').value,floor:$('floor').value};
  if (mode === 'demo') demoDraft = previous;
  else if (mode) edits[mode] = previous;
  mode = next;
  requestId++;
  clearLive();
  busy = false;
  $('privacy').open = false;
  expand(false);
  $('target').readOnly = $('go').disabled = false;
  if (webBuild) webModeChanged();
  ['demo','own','new'].forEach(k => $(k).setAttribute('aria-pressed',String(k===mode)));
  $('examples').hidden = mode !== 'demo';
  $('editable').hidden = mode === 'demo';
  $('request').hidden = !requestMode();
  $('extra').hidden = $('pair').hidden = mode !== 'own';
  $('inputs').classList.toggle('manualMode',mode === 'own');
  $('verified').checked = false;
  trace();
  if (mode === 'demo') return choose(selected,true);
  fill(edits[mode]);
  render();
}
$('reset').onclick = () => {
  clearLive();
  expand(false);
  if (mode === 'demo') return choose(selected);
  if (mode === 'own') {
    fill({target:'',cap:'',floor:'',asset:'',est:'',minOut:'',maxIn:''});
    $('verified').checked = false;
  } else fill(defaults());
  render();
};
function validTarget() {
  return /^[1-9]\d{0,4}(?:\.\d{1,6})?$/.test($('target').value) && valueOf('target') >= 2500000n;
}
$('go').onclick = async () => {
  if (!requestMode() || !canPreview || busy) return;
  if (!validTarget() || !valueOf('cap', 18) || valueOf('floor') === null) return render();
  const id = ++requestId, goal = $('target').value;
  clearLive();
  busy = $('go').disabled = $('target').readOnly = true;
  requests++;
  lastTarget = goal;
  trace();
  render();
  try {
    if (webBuild) {
      const controller = currentRequest = new AbortController();
      const timer = setTimeout(() => controller.abort(), 35000);
      try {
        const useConfidential = confidentialMode();
        const preview = useConfidential ? confidentialPreview : publicPreview;
        const result = await preview(goal, {signal:controller.signal});
        if (result?.kind !== (useConfidential ? 'confidential' : 'public')) throw new Error('UNVERIFIED_QUOTE');
        if (id === requestId) live = result;
      } finally {
        clearTimeout(timer);
        if (currentRequest === controller) currentRequest = null;
      }
      return;
    }
    const response = await fetch('/check', { method: 'POST', cache: 'no-store', credentials: codespaceBuild ? 'same-origin' : 'omit', redirect: 'error',
      headers: { 'Content-Type': 'application/json', ...(codespaceBuild ? {'X-NetDue-Origin': location.origin} : {}) },
      body: JSON.stringify({ goal }), signal: AbortSignal.timeout(660000) });
    const data = await response.json();
    if (id !== requestId) return;
    if (!response.ok) failure = typeof data?.error === 'string' ? data.error : 'PREVIEW_UNAVAILABLE';
    else if (data?.selection?.goalUSDC !== goal || !Array.isArray(data.rows) || data.rows.length !== 4) failure = 'UNVERIFIED_QUOTE';
    else live = { rows: data.rows, selection: data.selection };
  } catch (err) {
    if (id === requestId) {
      failure = webBuild && Object.hasOwn(errors,err?.message) ? err.message : 'PREVIEW_UNAVAILABLE';
      if (confidentialMode() && failure === 'PREVIEW_UNAVAILABLE') failure = 'CONFIDENTIAL_UNAVAILABLE';
    }
  } finally {
    if (id === requestId) {
      busy = $('go').disabled = $('target').readOnly = false;
      render();
      if (live) expire();
      if (webBuild && matchMedia('(max-width: 880px)').matches) reveal($('result'));
    }
  }
};

const helpTitles = {
  how:'How NetDue works',install:'Run a fresh preview',safety:'What stays private?',
  minimumInfo:'Deposit minimum',costInfo:'Maximum up front'
};
function openGuide(id) {
  for (const key of Object.keys(helpTitles)) $(key).hidden = id !== key;
  $('guideTitle').textContent = helpTitles[id];
  if (!$('guide').open) $('guide').showModal();
  $('closeGuide').focus();
  $('guide').scrollTop = 0;
}
$('setup').onclick = $('localHelp').onclick = $('howSetup').onclick = () => openGuide('install');
$('privacyOpen').onclick = () => openGuide('safety');
$('helpOpen').onclick = () => openGuide('how');
$('floorInfo').onclick = () => openGuide('minimumInfo');
$('closeGuide').onclick = () => $('guide').close();
$('guide').onclick = e => {
  if (e.target !== $('guide')) return;
  const b = $('guide').getBoundingClientRect();
  if (e.clientX<b.left || e.clientX>b.right || e.clientY<b.top || e.clientY>b.bottom) $('guide').close();
};
root.dataset.theme='light';
$('theme').onclick = () => {
  const dark = root.dataset.theme !== 'dark';
  root.dataset.theme = dark ? 'dark':'light';
  $('theme').setAttribute('aria-label', dark ? 'Switch to light mode':'Switch to dark mode');
  $('theme').setAttribute('aria-pressed', String(dark));
  $('theme').querySelector('use').setAttribute('href', dark ? '#sun':'#moon');
};
$('target').oninput = () => { clearLive(); render(); };
['cap','floor','asset','est','minOut','maxIn','verified'].forEach(id => $(id).oninput = render);
$('new').hidden = !canPreview;
$('setup').hidden = canPreview;
['demo','own','new'].forEach(k => $(k).onclick = () => { if (mode !== k) switchTo(k); });
$('fallback').onclick = () => { switchTo('demo'); choose(2); $('demo').focus(); };
each('[data-n]',b => b.onclick = () => { if (selected !== Number(b.dataset.n)) choose(Number(b.dataset.n)); });
document.querySelector('.print').innerHTML = '<svg viewBox="0 0 280 280">' +
  Array.from({length:22},(_,i) => '<ellipse cx="140" cy="138" rx="133" ry="75" transform="rotate(' + (i*8.18) + ' 140 138)"/>').join('') + '</svg>';
each('.fieldBody .box', box => {
  box.insertAdjacentHTML('beforeend',icon('pencil'));
  box.onclick = () => box.querySelector('input').focus();
});
// If a valid amount outgrows even the expanded input, show the complete
// string below it so the final units remain readable without scrolling.
function showFullInput(input) {
  const echo = $(input.id + 'Error').nextElementSibling;
  const show = input.clientWidth && input.scrollWidth > input.clientWidth + 1 &&
    input.value.length <= 46 && !input.hasAttribute('aria-invalid');
  echo.hidden = !show;
  echo.textContent = show ? input.value : '';
}
each('input[inputmode=decimal]', input => {
  const echo = document.createElement('span');
  echo.className = 'fullInput';
  echo.setAttribute('aria-hidden','true');
  echo.hidden = true;
  $(input.id + 'Error').after(echo);
  new ResizeObserver(() => showFullInput(input)).observe(input);
});
// Use the visible viewport above a phone keyboard. Keep the summary out of
// the form's layout so showing it can't move the actual verdict.
function nearby() {
  const bar = $('nearby'), v = window.visualViewport;
  const bottom = v ? v.offsetTop + v.height : innerHeight;
  const active = document.activeElement;
  const editing = active && $('inputs').contains(active) && active.matches('input,select,#nearby,#tryCap,[data-n]');
  const show = innerWidth <= 880 && editing && $('result').getBoundingClientRect().top > bottom - 56 &&
    $('inputs').getBoundingClientRect().top < bottom - 60 &&
    (active === bar || active.getBoundingClientRect().bottom < bottom - 55);
  bar.classList.toggle('show',Boolean(show));
  if (show) bar.style.bottom = Math.max(0,innerHeight-bottom) + 9 + 'px';
}
new ResizeObserver(nearby).observe($('inputs'));
for (const target of [window,window.visualViewport]) {
  target?.addEventListener('resize',nearby);
  target?.addEventListener('scroll',nearby,{passive:true});
}
document.addEventListener('focusin',nearby);
document.addEventListener('focusout',() => requestAnimationFrame(nearby));
// A launcher link can select the tab. Only the request button submits a target.
if (webBuild) setupWebsite();
if (codespaceBuild) {
  $('request').querySelector('.hint').textContent = 'Only your target goes to your private GitHub Codespace.';
  $('new').querySelector('.full').textContent = 'Confidential preview';
  $('new').querySelector('.short').textContent = 'Confidential';
  $('new').setAttribute('aria-label','Confidential preview');
  $('safety').querySelectorAll('p')[2].textContent = 'Your GitHub Codespace processes the target. The provider sees trial amounts, a disposable profile and a random destination. It may infer your target. Keep the forwarded port private.';
  $('how').querySelectorAll('p')[1].textContent = 'Your confidential preview runs in your GitHub Codespace. Recorded examples are expired. Stop the Codespace when you finish.';
  errors.PREVIEW_UNAVAILABLE[2] = 'Check that your Codespace is running and the forwarded port is still open, then try again.';
}
switchTo(webBuild ? webInitialMode() : codespaceBuild || (localBuild && location.hash === '#fresh') ? 'new' : 'demo');
nearby();
