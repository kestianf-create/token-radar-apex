/* Token launch radar — ops console. data.js ships window.RADAR (rows, 758-row ledger, peer
   evidence) + window.RADAR_EVIDENCE (fitted terms, validation, honesty, accounting, and the
   full fitted coefficients). The page re-derives every implied value from the printed
   parameters, re-scores live scenario economics and re-checks integrity locally. Offline. */
(() => {
'use strict';
const DATA = window.RADAR, EV = window.RADAR_EVIDENCE || null, root = document.getElementById('board');
if (!DATA || !root) return;
const state = {
  q: '', category: 'all', chain: 'all', verdict: 'all', view: 'board', sort: 'rank',
  dir: 1, selected: null, cap: 10000, share: 8, weeks: 12, focus: false,
  lq: '', lb: 'all', lsort: 'ord', ldir: 1,
};
const money = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const fmtUsd = (n) => {
  if (n === null || n === undefined || !isFinite(n)) return 'n/a';
  const s = n < 0 ? '-' : '', a = Math.abs(n);
  if (a >= 1e9) return s + '$' + (a / 1e9).toFixed(a >= 1e10 ? 0 : 2) + 'B';
  if (a >= 1e6) return s + '$' + (a / 1e6).toFixed(a >= 1e8 ? 0 : 1) + 'M';
  if (a >= 1e3) return s + '$' + (a / 1e3).toFixed(a >= 1e5 ? 0 : 1) + 'K';
  return a < 100 ? s + '$' + a.toFixed(2) : s + '$' + money.format(a);
};
const fmtPct = (n) => n === null || n === undefined || !isFinite(n) ? 'n/a' : (n > 0 ? '+' : '') + n.toFixed(1) + '%';
const fmtAge = (d) => d === null || d === undefined ? '—' : d >= 365 ? (d / 365).toFixed(1) + 'y' : Math.round(d) + 'd';
const fmtOdds = (p) => (p * 100).toFixed(0) + '%';
const fmtX = (n) => n === null || n === undefined ? '—' : n.toFixed(2) + '×';
const clampN = (n, lo, hi) => Math.min(Math.max(n, lo), hi);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const el = (tag, attrs, ...kids) => {
  const node = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([k, v]) => {
    if (v === null || v === undefined) return;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  });
  kids.forEach(function f(c) {
    if (c === null || c === undefined) return;
    if (Array.isArray(c)) c.forEach(f);
    else if (typeof c === 'string' || typeof c === 'number') node.appendChild(document.createTextNode(String(c)));
    else node.appendChild(c);
  });
  return node;
};
const frag = (html) => {
  const t = document.createElement('template');
  t.innerHTML = html;
  return t.content;
};
const svgEl = (tag, attrs) => {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.entries(attrs || {}).forEach(([k, v]) => node.setAttribute(k, v));
  return node;
};
const t = (txt) => el('span', { text: txt });
const td = (v, cls) => '<td' + (cls ? ' class="' + cls + '"' : '') + '>' + v + '</td>';
const tdn = (v, cls) => td(v, 'num' + (cls ? ' ' + cls : ''));
const field = (forId, label, ctrl) => el('div', { class: 'field' }, el('label', { for: forId, text: label }), ctrl);
const categoryOf = (r) => r.category || 'Other';
const chainLabel = (r) => r.chains && r.chains.length ? r.chains.join(', ') : 'unlisted chain';
const unique = (v) => [...new Set(v)].sort();

// Scenario economics — identical formulas to the pipeline: cap=min(plan,0.02%·TVL); gross=implied·share·cap/(TVL+cap);
// fees=(weeks+2)·tx; bench=cap·4%·weeks/52. FARM = beats benchmark AND ≥$25/h; MARGINAL = net>0 only.
const econOf = (r, capUsd = state.cap, sharePct = state.share, weeks = state.weeks) => {
  const cap = Math.min(capUsd, r.tvl_usd * 0.0002);
  const gross = r.implied_value_usd * (sharePct / 100) * (cap / (r.tvl_usd + cap));
  const fees = (weeks + 2) * (r.tx_fee_usd ?? 1);
  const hours = 0.75 + (weeks * 10) / 60;
  const bench = cap * 0.04 * (weeks / 52);
  const netF = gross - fees, netB = netF - bench, nph = netF / hours;
  const v = netB > 0 && nph >= 25 ? 'FARM' : netF > 0 ? 'MARGINAL' : 'SKIP';
  return { cap, gross, fees, bench, netF, netB, hours, nph, v };
};
const boardChecksum = (rows) => {
  let h = 0x811c9dc5;
  const s = rows.map((r) => r.slug + ':' + r.implied_value_usd).join('|');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
};

// The same evidence-group mapping the pipeline fits offsets on — mirrored for the re-derivation.
const evGroup = (category) => {
  const c = (category || '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return 'Credit';
  if (c.includes('dex') || c.includes('derivative') || c.includes('basis trading') || c.includes('perpetual')) return 'Trading markets';
  if (c.includes('yield') || c.includes('curator') || c.includes('allocator') || c.includes('farm') || c.includes('liquidity manager')) return 'Yield & allocation';
  if (c.includes('staking') || c.includes('restak')) return 'Staking infrastructure';
  if (c.includes('rwa') || c.includes('stable') || c.includes('index') || c.includes('anchor btc') || c.includes('decentralized btc') || c.includes('wrapper')) return 'Asset-backed';
  if (c.includes('chain') || c.includes('payment') || c.includes('bridge')) return 'Infrastructure';
  if (c.includes('prediction') || c.includes('insurance') || c.includes('privacy') || c.includes('ai') || c.includes('nft') || c.includes('otc') || c.includes('governance') || c.includes('card')) return 'Specialized markets';
  return 'Other protocols';
};

// Re-derive every row's implied value from the emitted fitted parameters — value formula then
// odds logit then implied — and compare against the printed value. The integrity chip reports it.
const rederive = (() => {
  if (!EV || !EV.value_model || !EV.odds_model || !EV.odds_model.beta) return null;
  const vm = EV.value_model, om = EV.odds_model;
  const gc = om.growth_clamp, ua = om.unknown_age_days, md = om.mature_days;
  const rootOf = (slug) => (slug.split('-')[0] || slug).toLowerCase();
  return () => {
    let ok = 0, maxDev = 0;
    for (const r of DATA.rows) {
      const g = r.change_7d ?? 0;
      const f = [1, Math.log10(Math.max(r.tvl_usd, 1))];
      if (vm.spec.growth) f.push(clampN(g, -gc, gc) / gc);
      if (vm.spec.age) f.push(Math.log1p(r.age_days ?? ua) / Math.log1p(md));
      if (vm.spec.chains) f.push(Math.log1p(r.chains.length));
      const pred = f.reduce((s, v, j) => s + v * (vm.beta[j] || 0), 0)
        + (vm.family_offsets[evGroup(r.category)] || 0)
        + (vm.category_offsets[r.category || '(none)'] || 0) - vm.recentre;
      const launch = Math.max(1, Math.round(Math.pow(10, pred)));
      const a = Math.log1p(r.age_days ?? ua) / Math.log1p(md);
      const feat = [];
      if (om.spec.age) feat.push(a);
      if (om.spec.age2) feat.push(a * a);
      if (om.spec.size) feat.push(Math.log10(Math.max(r.tvl_usd, 1)));
      if (om.spec.growth) feat.push(clampN(g, -gc, gc) / gc);
      if (om.spec.chains) feat.push(Math.log1p(r.chains.length));
      if (om.spec.famtok) feat.push((om.fam_pos[rootOf(r.slug)] || 0) > 0 ? 1 : 0);
      if (om.spec.family) for (const grp of om.groups.slice(1)) feat.push(evGroup(r.category) === grp ? 1 : 0);
      const x = [1, ...feat.map((v, j) => (j < om.means.length ? (v - om.means[j]) / om.stds[j] : v))];
      const eta = clampN(x.reduce((s, v, j) => s + v * (om.beta[j] || 0), 0), -25, 25);
      const o = clampN(1 / (1 + Math.exp(-eta)), om.clamp[0], om.clamp[1]);
      const implied = Math.max(1, Math.round(launch * o));
      const dev = Math.abs(implied - r.implied_value_usd);
      if (dev === 0) ok++;
      if (dev > maxDev) maxDev = dev;
    }
    return { ok, n: DATA.rows.length, maxDev };
  };
})();

const NUMKEY = ',cap,share,weeks,dir,ldir,';
const readHash = () => {
  const params = new URLSearchParams(location.hash.replace(/^#/, ''));
  'q,category,chain,verdict,view,cap,share,weeks,sort,dir,lq,lb,lsort,ldir'.split(',').forEach((k) => {
    const v = params.get(k);
    if (v !== null) state[k] = NUMKEY.includes(',' + k + ',') ? (Number(v) || state[k]) : v;
  });
  const sel = params.get('p');
  if (sel !== null) state.selected = sel;
  state.focus = params.get('focus') === '1';
  if (state.verdict === 'FARM' && params.get('sort') === null) { state.sort = 'netph'; state.dir = -1; }
};
const writeHash = () => {
  const params = new URLSearchParams();
  if (state.q) params.set('q', state.q);
  if (state.selected) params.set('p', state.selected);
  if (state.focus) params.set('focus', '1');
  if (state.lq) params.set('lq', state.lq);
  [['view', 'board'], ['category', 'all'], ['chain', 'all'], ['verdict', 'all'], ['cap', 10000],
   ['share', 8], ['weeks', 12], ['sort', 'rank'], ['dir', 1], ['lb', 'all'], ['lsort', 'ord'], ['ldir', 1]]
    .forEach(([k, d]) => { if (state[k] !== d) params.set(k, String(state[k])); });
  const enc = params.toString();
  history.replaceState(null, '', enc ? '#' + enc : location.pathname + location.search);
};

const filteredRows = (verdict = state.verdict) => {
  const q = state.q.trim().toLowerCase();
  return DATA.rows.filter((row) => {
    if (state.category !== 'all' && categoryOf(row) !== state.category) return false;
    if (state.chain !== 'all' && (row.chains || []).indexOf(state.chain) < 0) return false;
    if (verdict !== 'all' && econOf(row).v !== verdict) return false;
    if (!q) return true;
    return [row.name, row.slug, categoryOf(row), chainLabel(row), row.evidence_group, econOf(row).v,
      row.on_watchlist ? 'watchlist' : 'off-list'].join(' ').toLowerCase().indexOf(q) >= 0;
  });
};
const SORTKEY = { tvl: 'tvl_usd', odds: 'token_odds', launch: 'launch_value_usd', implied: 'implied_value_usd', rank: 'rank' };
const sorted = (list) => list.slice().sort((a, b) => {
  let av, bv;
  const k = SORTKEY[state.sort];
  if (k) { av = a[k]; bv = b[k]; }
  else if (state.sort === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
  else if (state.sort === 'growth') { av = a.change_7d ?? -Infinity; bv = b.change_7d ?? -Infinity; }
  else if (state.sort === 'age') { av = a.age_days ?? Infinity; bv = b.age_days ?? Infinity; }
  else if (state.sort === 'netph') { av = econOf(a).nph; bv = econOf(b).nph; }
  else { av = a.rank; bv = b.rank; }
  return av < bv ? -state.dir : av > bv ? state.dir : a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
});
const reSort = (key) => {
  if (state.sort === key) state.dir = -state.dir;
  else { state.sort = key; state.dir = key === 'name' || key === 'rank' ? 1 : -1; }
  writeHash();
  renderMain();
};
const rowClick = (tbody) => tbody.addEventListener('click', (e) => {
  const tr = e.target.closest('tr[data-slug]');
  if (tr) openDetail(tr.dataset.slug);
});

// Ledger buckets: labels + colors, reconciled to evidence.accounting counts in the integrity strip.
const BUCKETS = {
  ranked_watchlist: ['ranked · watchlist', 's-wl'], ranked_off_floor: ['ranked · off-list ≥ floor', 's-off'],
  ranked_below_floor: ['ranked · below floor', 's-early'], comp: ['priced comp', 's-comp'],
  recorded_no_cap: ['token · no cap', 's-rec'], recorded_form: ['token · non-indep.', 's-rec'],
  recorded_extreme: ['token · extreme cap/TVL', 's-rec'], aside_liquid_staking: ['aside · liquid staking', 's-lst'],
  aside_bridge: ['aside · bridge', 's-bridge'], aside_exchange: ['aside · exchange', 's-cex'],
  aside_versioned_wrapped: ['aside · vers./wrapped', 's-ver'],
};
const ACCT_KEYS = { ranked_watchlist: 'ranked_watchlist', ranked_off_floor: 'ranked_off_floor',
  ranked_below_floor: 'ranked_below_floor', comp: 'comps_used', recorded_no_cap: 'recorded_no_positive_cap',
  recorded_form: 'comps_excluded_form', recorded_extreme: 'comps_extreme_ratio',
  aside_liquid_staking: 'aside_liquid_staking', aside_bridge: 'aside_bridge',
  aside_exchange: 'aside_exchange', aside_versioned_wrapped: 'aside_versioned_wrapped' };
const LEDGER_ORD = new Map((DATA.ledger || []).map((r, i) => [r.slug, i]));
const ledgerFiltered = () => {
  const q = state.lq.trim().toLowerCase();
  return (DATA.ledger || []).filter((r) => (state.lb === 'all' || r.bucket === state.lb)
    && (!q || [r.name, r.slug, r.category || '', (r.chains || []).join(' '), r.bucket, r.reason].join(' ').toLowerCase().indexOf(q) >= 0));
};
const ledgerSorted = (list) => list.slice().sort((a, b) => {
  const k = state.lsort;
  const [av, bv] = k === 'name' ? [a.name.toLowerCase(), b.name.toLowerCase()]
    : k === 'tvl' ? [a.tvl_usd, b.tvl_usd]
    : k === 'mcap' ? [a.mcap_usd ?? -1, b.mcap_usd ?? -1]
    : k === 'rank' ? [a.rank ?? 1e9, b.rank ?? 1e9]
    : k === 'age' ? [a.age_days ?? -1, b.age_days ?? -1]
    : [LEDGER_ORD.get(a.slug) ?? 0, LEDGER_ORD.get(b.slug) ?? 0];
  return av < bv ? -state.ldir : av > bv ? state.ldir : a.slug < b.slug ? -1 : 1;
});
const ledgerCounts = () => {
  const c = {};
  (DATA.ledger || []).forEach((r) => { c[r.bucket] = (c[r.bucket] || 0) + 1; });
  return c;
};

// ---- header, KPIs, integrity strip
const topbar = () => {
  const vm = EV && EV.value_model;
  const txt = vm ? 'launch = 10^(' + vm.intercept.toFixed(3) + ' + ' + vm.tvl_slope.toFixed(3) + '·log₁₀TVL + offsets)' : 'launch = 10^(β₀ + β₁·log₁₀TVL + offsets)';
  return el('div', null,
    el('div', { class: 'topbar' },
      el('div', { class: 'brand' }, el('span', { class: 'signal' }),
        el('div', null, el('b', { text: 'Token Radar' }), el('small', { text: 'pre-token launch board' }))),
      el('div', { class: 'meta formula' }, el('span', { text: txt + ' · implied = launch × odds' })),
      el('div', { class: 'meta' }, t('snapshot ' + DATA.as_of), t(DATA.model_version), t(DATA.ledger_size + ' rows · local-only'))),
    el('p', { class: 'method' }, 'Implied value = fitted if-launch value × token-record odds. ',
      el('b', { text: 'Every term is fit on this snapshot and kept only if it improves held-out results' }), '.'));
};
const kpi = (label, value, sub) => el('div', { class: 'kpi' },
  el('span', { class: 'kpi-label', text: label }), el('b', { class: 'kpi-value', text: value }),
  sub ? el('small', { class: 'kpi-sub', text: sub }) : null);
const kpiRow = () => {
  if (!EV) return null;
  const fv = EV.value_terms.filter((x) => x.term === 'category')[0];
  const flat = EV.value_terms[0], kept = EV.odds_terms.filter((x) => x.kept);
  const odds = kept.length ? kept[kept.length - 1] : null, v = EV.verdicts;
  return el('div', { class: 'kpis' },
    kpi('walk-forward miss', fv ? fmtX(fv.wf_miss) : '—', 'vs ' + (flat ? fmtX(flat.wf_miss) : '—') + ' flat 0.25× TVL'),
    kpi('range honesty', Math.round(EV.honesty.cov25_75 * 100) + '%/' + Math.round(EV.honesty.cov10_90 * 100) + '%',
      '50%/80% band coverage · ' + EV.honesty.rolling_points + ' origins'),
    kpi('token-record odds', odds ? 'AUC ' + odds.fold_auc.map((a) => a.toFixed(2)).join('/') : '—',
      odds ? 'rolling Brier ' + odds.wf_brier.toFixed(3) + ' · AUC ' + odds.wf_auc.toFixed(3) : ''),
    kpi('terms survived', EV.value_terms.filter((x) => x.kept).length + '/' + EV.value_terms.length + 'v · ' + (kept.length - 1) + '/' + (EV.odds_terms.length - 1) + 'o', 'held-out'),
    kpi('farm verdicts', v.farm + '/' + v.marginal + '/' + v.skip, 'beats 4% cash & ≥$25/h · default'),
    kpi('watchlist', EV.integrity.watchlist_covered + '/' + EV.integrity.watchlist_size, 'every flagged row ranked'));
};
const ACCT_SEGS = (a) => [
  [a.ranked_watchlist, 's-wl', 'watchlist'], [a.ranked_off_floor, 's-off', 'off-list ≥ floor'],
  [a.ranked_below_floor, 's-early', 'below floor'], [a.comps_used, 's-comp', 'usable comps'],
  [a.recorded_no_positive_cap, 's-rec', 'token, no cap'], [a.comps_excluded_form, 's-rec2', 'token, non-independent'],
  [a.comps_extreme_ratio, 's-rec3', 'token, extreme ratio'], [a.aside_liquid_staking, 's-lst', 'liquid staking'],
  [a.aside_bridge, 's-bridge', 'bridges'], [a.aside_exchange, 's-cex', 'exchange'], [a.aside_versioned_wrapped, 's-ver', 'versioned/wrapped'],
];
const integrityStrip = () => {
  const rows = DATA.rows, slugs = new Set();
  let monotonic = true, nonIncreasing = true, wl = 0;
  rows.forEach((r, i) => {
    slugs.add(r.slug);
    if (r.rank !== i + 1) monotonic = false;
    if (i > 0 && r.implied_value_usd > rows[i - 1].implied_value_usd) nonIncreasing = false;
    if (r.on_watchlist) wl++;
  });
  const cs = boardChecksum(rows), it = EV && EV.integrity;
  const impliedSum = rows.reduce((n, r) => n + r.implied_value_usd, 0);
  const L = DATA.ledger || [], lc = ledgerCounts(), lslug = new Set(L.map((r) => r.slug));
  const a = EV ? EV.accounting : null;
  const ledgerOk = !a ? L.length === DATA.ledger_size
    : L.length === a.total_rows && lslug.size === L.length
    && Object.keys(ACCT_KEYS).every((b) => (lc[b] || 0) === a[ACCT_KEYS[b]]);
  const re = rederive ? rederive() : null;
  const ok = (c, l) => '<span class="check ' + (c ? 'ok">✓ ' : 'bad">✗ ') + esc(l) + '</span>';
  const strip = el('div', { class: 'integrity' }, frag([
    [monotonic, 'ranks 1…' + rows.length], [slugs.size === rows.length, slugs.size + ' unique slugs'],
    [nonIncreasing, 'implied non-increasing'], [wl === DATA.watchlist_size, 'watchlist ' + wl + '/' + DATA.watchlist_size],
    [ledgerOk, 'ledger ' + L.length + '/' + (a ? a.total_rows : DATA.ledger_size)],
    [re === null || re.ok === re.n, re ? 'values re-derived ' + re.ok + '/' + re.n + (re.maxDev ? ' · max Δ$' + money.format(re.maxDev) : '') : 're-derivation n/a'],
    [!it || it.implied_sum_usd === impliedSum, 'Σ $' + money.format(impliedSum)],
    [!it || it.checksum === cs, 'checksum ' + cs],
  ].map(([c, l]) => ok(c, l)).join('')));
  if (a) {
    strip.appendChild(el('div', { class: 'accts-bar slim', title: 'Every snapshot row lands in exactly one bucket' },
      ACCT_SEGS(a).map(([n, cls, name]) => el('i', { class: 'seg ' + cls, style: 'width:' + (n / a.total_rows * 100).toFixed(2) + '%', title: name + ' ' + n }))));
    strip.appendChild(el('span', { class: 'check plain', text: a.total_rows + ' = ' + a.ranked_independent + ' ranked + ' + a.token_recorded + ' token-recorded + ' + a.set_aside + ' set aside · inline, offline' }));
  }
  return strip;
};

// ---- evidence view (formula + coefficients, universe accounting, validation, honesty)
const accountingPanel = () => {
  if (!EV) return null;
  const a = EV.accounting, total = a.total_rows;
  const group = (title, tot, parts) => '<div class="acct-group"><div class="acct-head"><b>' + tot + '</b><span>' + title + '</span></div><ul>'
    + parts.map((p) => '<li><i class="dot ' + p[2] + '"></i><span class="acct-name">' + p[0] + '</span><b>' + p[1] + '</b></li>').join('') + '</ul></div>';
  return el('section', { class: 'panel acct-panel' },
    el('div', { class: 'panel-head tight' },
      el('h2', { text: 'Universe accounting · ' + total + ' snapshot rows' }),
      el('span', { class: 'dim', text: 'every row lands in exactly one bucket' })),
    el('div', { class: 'accts-bar' }, ACCT_SEGS(a).map(([n, cls, name]) =>
      el('i', { class: 'seg ' + cls, style: 'width:' + (n / total * 100).toFixed(2) + '%', title: name + ' ' + n }))),
    frag('<div class="acct-grid">'
      + group('ranked independent pre-token', a.ranked_independent, [
        ['watchlist', a.ranked_watchlist, 's-wl'], ['off-list ≥ $' + Math.round(DATA.floor_usd / 1e6) + 'M floor', a.ranked_off_floor, 's-off'],
        ['below floor', a.ranked_below_floor, 's-early']])
      + group('token-recorded', a.token_recorded, [
        ['usable value comps', a.comps_used, 's-comp'], ['no positive cap recorded', a.recorded_no_positive_cap, 's-rec'],
        ['positive cap, non-independent form', a.comps_excluded_form, 's-rec2'], ['extreme cap/TVL ratio', a.comps_extreme_ratio, 's-rec3']])
      + group('set aside (tokenless, not independent)', a.set_aside, [
        ['liquid staking / restaking', a.aside_liquid_staking, 's-lst'], ['bridges', a.aside_bridge, 's-bridge'],
        ['exchange products', a.aside_exchange, 's-cex'], ['versioned / wrapped', a.aside_versioned_wrapped, 's-ver']])
      + '</div><p class="never-line">never ranked — highest-TVL set aside: '
      + esc((a.never_ranked || []).map((x) => x.name + ' ' + fmtUsd(x.tvl_usd) + ' (' + x.bucket + ')').join(', ')) + '</p>'));
};
const chip = (cls, txt) => '<span class="chip ' + cls + '">' + esc(txt) + '</span>';
const statusChip = (kept, improved) => kept ? chip('kept', 'retained') : chip('tested', improved ? 'helped' : 'not kept');
const oddsChip = (x) => x.term === 'base' ? chip('tested', 'reference') : x.kept ? chip('kept', 'retained') : chip('tested', x.improved ? 'under gate' : 'not kept');
const vPanel = (title, dim, head, rows, note) => el('section', { class: 'panel vpanel' },
  el('div', { class: 'panel-head tight' }, el('h2', { text: title }), el('span', { class: 'dim', text: dim })),
  frag('<div class="table-wrap"><table class="mini"><thead><tr><th>' + head.join('</th><th>') + '</th></tr></thead><tbody>' + rows + '</tbody></table></div>'),
  el('p', { class: 'vp-note', text: note }));
const secPanel = (title, sub, body, cls) => el('section', { class: 'panel' + (cls ? ' ' + cls : '') },
  el('div', { class: 'panel-head' }, el('div', null, el('h2', { text: title }), sub ? el('p', { text: sub }) : null)), body);

const valueTermsPanel = () => vPanel('If-launch value terms',
  EV.value_model.comps + ' comps · slug-parity folds · LOO · rolling origin',
  ['value term', 'fold RMSE ×2', 'LOO', 'WF', 'status'],
  EV.value_terms.map((x) => '<tr' + (x.kept ? ' class="kept-row"' : '') + '>' + td(esc(x.label))
    + tdn(x.fold_rmse[0].toFixed(2) + '/' + x.fold_rmse[1].toFixed(2)) + tdn(fmtX(x.loo_miss)) + tdn(fmtX(x.wf_miss))
    + td(statusChip(x.kept, x.improved)) + '</tr>').join(''),
  'β₀=' + EV.value_model.intercept.toFixed(3) + ' β₁=' + EV.value_model.tvl_slope.toFixed(3) + ' · Huber ' + EV.value_model.huber_cutoff.toFixed(2)
  + ' · priors fam n+' + EV.value_model.family_prior + ' / cat n+' + EV.value_model.category_prior + ' · growth & age → odds');
const oddsTermsPanel = () => {
  const g = EV.odds_model.keep_gate, om = EV.odds_model;
  return vPanel('Token-record odds terms',
    om.population + ' rows · ' + om.positives + ' positives · base ' + om.base_rate.toFixed(2),
    ['odds term', 'fold Brier ×2', 'fold AUC ×2', 'WF Brier·AUC', 'status'],
    EV.odds_terms.map((x) => '<tr' + (x.kept ? ' class="kept-row"' : '') + '>' + td(esc(x.label))
      + tdn(x.fold_brier[0].toFixed(3) + '/' + x.fold_brier[1].toFixed(3)) + tdn(x.fold_auc[0].toFixed(2) + '/' + x.fold_auc[1].toFixed(2))
      + tdn(x.wf_brier.toFixed(3) + '·' + x.wf_auc.toFixed(3)) + td(oddsChip(x)) + '</tr>').join(''),
    'ridge λ=' + om.lambda + ' · walk-forward ' + om.wf_origins + ' origins · keep gate ΔBrier≤−' + g.brier + ' / ΔAUC≥+' + g.auc
    + ' — see the formula panel');
};
const honestyPanel = () => {
  const q = EV.value_model.residual_quantiles;
  return vPanel('Range honesty', 'one-step-ahead · ' + EV.honesty.rolling_points + ' origins',
    ['band', 'target', 'measured', 'gap'],
    [['q25–q75 band', '50%', EV.honesty.cov25_75, 0.5], ['q10–q90 band', '80%', EV.honesty.cov10_90, 0.8]].map((r) => {
      const gap = r[2] - r[3];
      return '<tr>' + td(r[0]) + tdn(r[1]) + tdn(Math.round(r[2] * 100) + '%')
        + tdn((gap >= 0 ? '+' : '') + Math.round(gap * 100) + 'pt', gap >= -0.05 ? 'pos' : 'neg') + '</tr>';
    }).join(''),
    'residuals widened ×' + EV.honesty.widen + ': q10 ' + q.q10.toFixed(2) + ' · q50 ' + q.q50.toFixed(2) + ' · q90 ' + q.q90.toFixed(2)
    + ' · ranks bootstrapped ×' + EV.bootstrap.iterations + ' (seed ' + EV.bootstrap.seed.toString(16) + ')');
};
const formulaPanel = () => {
  if (!EV) return null;
  const vm = EV.value_model, om = EV.odds_model;
  const fams = Object.entries(vm.family_offsets).sort().map(([g, o]) => g + ' ' + (o >= 0 ? '+' : '') + o.toFixed(3)).join(' · ');
  const coefs = (om.names || []).map((n, i) => n + ' ' + (om.beta[i] >= 0 ? '+' : '') + Number(om.beta[i]).toFixed(3)).join(' · ');
  const box = (title, lines) => '<div class="formula-box"><h3>' + esc(title) + '</h3>'
    + lines.map((l) => '<p class="mono-line">' + esc(l) + '</p>').join('') + '</div>';
  return el('section', { class: 'panel formula-panel' },
    el('div', { class: 'panel-head tight' }, el('h2', { text: 'Model formula & fitted coefficients' }),
      el('span', { class: 'dim', text: 'fitted on this snapshot · full precision in data.js · browser re-derives every row' })),
    frag('<div class="formula-grid">'
      + box('if-launch value — Huber ridge λ=' + vm.ridge_lambda + ', ' + vm.comps + ' priced comps', [
        'log₁₀ cap = ' + vm.intercept.toFixed(4) + ' + ' + vm.tvl_slope.toFixed(4) + '·log₁₀TVL + family + category − ' + vm.recentre.toFixed(4),
        'family offsets (shrunk n+' + vm.family_prior + '): ' + fams,
        'category offsets: empirical-Bayes shrunk (n+' + vm.category_prior + ') per exact category — shown in each row’s cascade',
        'residual band widened ×' + EV.honesty.widen + ': q10 ' + vm.residual_quantiles.q10.toFixed(3) + ' · q25 ' + vm.residual_quantiles.q25.toFixed(3) + ' · q75 ' + vm.residual_quantiles.q75.toFixed(3) + ' · q90 ' + vm.residual_quantiles.q90.toFixed(3)])
      + box('token-record odds — ridge logistic λ=' + om.lambda + ', ' + om.population + ' rows', [
        'logit p = β·x, β = ' + coefs,
        'features standardised by fitted means/stds · ' + om.positives + ' of ' + om.population + ' listed rows recorded a token · base ' + om.base_rate.toFixed(3),
        'implied EV = launch value × odds · odds clamped to [' + om.clamp.join(', ') + '] · rank orders EV',
        'walk-forward ' + om.wf_origins + ' origins · famtok = 1 if a slug root already trades'])
      + '</div>'));
};
const evidenceView = () => el('div', { class: 'evidence-view' },
  formulaPanel(), accountingPanel(),
  EV ? el('div', { class: 'vgrid' }, valueTermsPanel(), oddsTermsPanel(), honestyPanel()) : null);

// ---- controls
const selectControl = (id, allLabel, values, current) => {
  const select = el('select', { id, 'aria-label': allLabel },
    el('option', { value: 'all', text: allLabel, selected: current === 'all' ? 'selected' : null }),
    values.map((v) => el('option', { value: v, text: v, selected: v === current ? 'selected' : null })));
  select.addEventListener('change', () => {
    state[id] = select.value;
    if (id === 'verdict' && select.value === 'FARM') { state.sort = 'netph'; state.dir = -1; }
    writeHash();
    renderMain();
  });
  return select;
};
const viewButton = (id, label) => el('button', { type: 'button', text: label, 'aria-pressed': state.view === id ? 'true' : 'false',
  onclick: () => { state.view = id; writeHash(); renderMain(); } });
const sortHeader = (key, label) => {
  const mark = state.sort === key ? (state.dir > 0 ? ' ↑' : ' ↓') : '';
  return '<button type="button" data-sort="' + key + '">' + esc(label + mark) + '</button>';
};
const assumptionLine = () => 'cap ≤0.02% TVL · weekly actions + entry/exit · vs 4% cash · ≥$25/h';
const scenarioControls = () => {
  const capSel = el('select', { id: 'cap', 'aria-label': 'Plan capital' }, [1000, 3000, 10000, 30000].map((c) =>
    el('option', { value: c, text: '$' + (c / 1000) + 'K', selected: state.cap === c ? 'selected' : null })));
  capSel.addEventListener('change', () => { state.cap = Number(capSel.value); writeHash(); renderMain(); });
  const slider = (key, min, max, fmt, label) => {
    const s = el('input', { type: 'range', id: key, min, max, step: 1, value: state[key], 'aria-label': label });
    s.addEventListener('input', () => { state[key] = Number(s.value); writeHash(); renderMain(); });
    return el('div', { class: 'slider' }, s, el('b', { class: 'num', text: fmt(state[key]) }));
  };
  const download = (name, body, type) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([body], { type }));
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const fields = 'rank,slug,name,category,chains,tvl_usd,change_7d,age_days,token_odds,launch_value_usd,implied_value_usd,capital_usd,gross_reward_usd,fees_usd,benchmark_carry_usd,net_after_fees_usd,net_after_benchmark_usd,hours,net_per_hour_usd,verdict'.split(',');
  const ek = { capital_usd: 'cap', gross_reward_usd: 'gross', fees_usd: 'fees', benchmark_carry_usd: 'bench',
    net_after_fees_usd: 'netF', net_after_benchmark_usd: 'netB', hours: 'hours', net_per_hour_usd: 'nph', verdict: 'v' };
  const exportRows = () => sorted(filteredRows()).map((r) => Object.fromEntries(fields.map((f) => [f, ek[f] ? econOf(r)[ek[f]] : r[f]])));
  const csvCell = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  return el('div', { class: 'scenario' },
    field('cap', 'Cap', capSel),
    field('share', 'Drop', slider('share', 3, 15, (v) => v + '%', 'Drop share')),
    field('weeks', 'Weeks', slider('weeks', 6, 16, (v) => v + 'w', 'Horizon weeks')),
    el('button', { class: 'button sm', type: 'button', text: 'CSV', onclick: () => download('token-radar-board.csv',
      [fields.join(',')].concat(exportRows().map((j) => fields.map((f) => f === 'chains' ? csvCell((j.chains || []).join(';')) : csvCell(j[f])).join(','))).join('\n') + '\n', 'text/csv') }),
    el('button', { class: 'button sm', type: 'button', text: 'JSON', onclick: () => download('token-radar-board.json',
      JSON.stringify({ scenario: { cap_usd: state.cap, drop_share_pct: state.share, horizon_weeks: state.weeks }, assumptions: assumptionLine(), rows: exportRows() }, null, 1), 'application/json') }));
};
const viewTabs = () => el('div', { class: 'tabs view-tabs' },
  viewButton('board', 'Board'), viewButton('ledger', 'Ledger · ' + DATA.ledger_size),
  viewButton('live', 'Live evidence'), viewButton('evidence', 'Evidence & tests'));
const controls = () => {
  if (state.view !== 'board') {
    return el('div', { class: 'controls' }, viewTabs(), el('span', { class: 'result-count',
      text: state.view === 'ledger' ? DATA.ledger_size + ' ledger rows' : state.view === 'live' ? DATA.live.length + ' live rows' : 'validation & accounting' }));
  }
  const search = el('input', { type: 'search', id: 'q', value: state.q, placeholder: 'Search…', 'aria-label': 'Search protocols' });
  search.addEventListener('input', () => {
    state.q = search.value;
    writeHash();
    const caret = search.value.length;
    renderMain();
    const next = document.getElementById('q');
    if (next) { next.focus(); next.setSelectionRange(caret, caret); }
  });
  return el('div', { class: 'controls' }, viewTabs(),
    field('q', 'Search', search),
    field('category', 'Category', selectControl('category', 'All categories', unique(DATA.rows.map(categoryOf)), state.category)),
    field('chain', 'Chain', selectControl('chain', 'All chains', unique(DATA.rows.reduce((all, r) => all.concat(r.chains || []), [])), state.chain)),
    field('verdict', 'Verdict', selectControl('verdict', 'All verdicts', ['FARM', 'MARGINAL', 'SKIP'], state.verdict)),
    scenarioControls(),
    el('button', { class: 'button sm', type: 'button', 'aria-pressed': state.focus ? 'true' : 'false', text: 'Focus',
      onclick: () => { state.focus = !state.focus; writeHash(); renderMain(); } }),
    el('span', { class: 'result-count', text: filteredRows().length + '/' + DATA.rows.length }));
};

// ---- board: ranked rows with live drop→fees→net economics per row; fits a 1024px viewport
const boardPanel = () => {
  const rows = sorted(filteredRows());
  if (!rows.length) return emptyPanel();
  const maxImplied = rows.reduce((m, r) => Math.max(m, r.implied_value_usd), 1);
  const body = rows.map((row) => {
    const lo = Math.max(row.value_p25_usd * row.token_odds, 1), hi = Math.max(row.value_p75_usd * row.token_odds, lo + 1);
    const rangeText = row.rank_p10 === row.rank_p90 ? '' : '<small>' + row.rank_p10 + '–' + row.rank_p90 + '</small>';
    const e = econOf(row);
    const why = e.netF > 0 && e.netB <= 0 ? '<small class="below-bench">fails 4%</small>'
      : e.netB > 0 && e.nph < 25 ? '<small class="below-bench">fails $25/h</small>' : '';
    return '<tr data-slug="' + esc(row.slug) + '"' + (state.selected === row.slug ? ' data-selected="true"' : '') + ' tabindex="0">'
      + td('<b>#' + row.rank + '</b>' + rangeText, 'rank' + (row.rank <= 10 ? ' top' : ''))
      + td('<div class="proto-head"><b>' + esc(row.name) + '</b>'
        + (row.on_watchlist ? '<span class="watch-tag">watchlist</span>' : '<span class="off-tag">off-list</span>') + '</div>'
        + '<span>' + esc(categoryOf(row) + ' · ' + chainLabel(row)) + '</span>', 'proto')
      + td('<b>' + fmtUsd(row.tvl_usd) + '</b><span class="ch7 ' + (row.change_7d === null ? 'nullish' : row.change_7d >= 0 ? 'pos' : 'neg') + '">' + fmtPct(row.change_7d) + '</span>', 'num tvl-cell')
      + tdn(fmtAge(row.age_days))
      + td('<b>' + fmtOdds(row.token_odds) + '</b><div class="mini-bar"><i style="width:' + Math.max(3, Math.round(row.token_odds * 100)) + '%"></i></div>', 'num odds-cell')
      + tdn(fmtUsd(row.launch_value_usd))
      + td('<b>' + fmtUsd(row.implied_value_usd) + '</b><div class="value-bar"><i style="width:' + Math.max(3, Math.round(row.implied_value_usd / maxImplied * 100)) + '%"></i></div>'
        + '<small class="range">' + fmtUsd(lo) + '–' + fmtUsd(hi) + '</small>', 'value-cell')
      + td('<div class="e-line">drop <b>' + fmtUsd(e.gross) + '</b> <i>fees</i> <b>' + fmtUsd(e.fees) + '</b></div>'
        + '<div class="e-line">net <b class="' + (e.netF > 0 ? 'pos' : 'neg') + '">' + fmtUsd(e.netF) + '</b> <i class="dim">vs4%</i><b class="dim">' + fmtUsd(e.netB) + '</b></div>', 'econ-cell')
      + td('<span class="verdict ' + 'v-' + e.v.toLowerCase() + '">' + e.v + '</span><small>' + fmtUsd(e.nph) + '/h</small>' + why, 'verdict-cell')
      + '</tr>';
  }).join('');
  // Worst at the active scenario — the most negative nets, named with exact losses.
  const worst3 = DATA.rows.map((r) => ({ r, e: econOf(r) })).sort((a, b) => a.e.netF - b.e.netF || a.r.rank - b.r.rank).slice(0, 3);
  const worst = worst3.map(({ r, e }) => r.name + ' ' + fmtUsd(e.netF)).join(' · ');
  const worstNote = worst3.every((x) => x.e.netF < 0) ? 'drop cannot cover fees' : 'smallest nets at this scenario';
  const wrap = secPanel('Ranked pre-token board — ' + DATA.rows.length + ' independent rows',
    'Live economics: drop ' + state.share + '% of implied · cap ' + fmtUsd(state.cap) + ' · ' + state.weeks + 'w · fees=(weeks+2)·tx · net/h ≥$25, above 4% cash ⇒ FARM. Open a row for evidence.',
    frag('<div class="table-wrap board-wrap"><table><thead><tr>'
      + '<th>' + sortHeader('rank', '# ±boot') + '</th><th>' + sortHeader('name', 'Protocol') + '</th>'
      + '<th class="num">' + sortHeader('tvl', 'TVL') + ' · ' + sortHeader('growth', '7d') + '</th>'
      + '<th class="num">' + sortHeader('age', 'Age') + '</th><th class="num">' + sortHeader('odds', 'Odds') + '</th>'
      + '<th class="num">' + sortHeader('launch', 'If launch') + '</th><th class="num">' + sortHeader('implied', 'Implied EV') + '</th>'
      + '<th class="num">drop−fees→net</th><th class="num">' + sortHeader('netph', 'Verdict · /h') + '</th></tr></thead><tbody>' + body + '</tbody></table></div>'
      + '<p class="worst-line">never farm at this scenario: ' + esc(worst) + ' (' + worstNote + ')</p>'),
    'board-panel');
  wrap.addEventListener('click', (e) => {
    const s = e.target.closest('button[data-sort]');
    if (s) { reSort(s.dataset.sort); return; }
    const tr = e.target.closest('tr[data-slug]');
    if (tr) openDetail(tr.dataset.slug);
  });
  wrap.addEventListener('keydown', (e) => {
    const tr = e.target.closest && e.target.closest('tr[data-slug]');
    if (tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openDetail(tr.dataset.slug); }
  });
  return wrap;
};

// Closest marginals: in focus + net/hour sort, the nearest misses with the exact hurdle each fails.
const hurdleGap = (e) => {
  if (e.netF <= 0) return 'drop does not cover fees — short ' + fmtUsd(-e.netF);
  const parts = [];
  if (e.netB <= 0) parts.push('misses 4% cash carry by ' + fmtUsd(-e.netB));
  if (e.nph < 25) parts.push('misses $25/h by ' + fmtUsd(25 - e.nph) + '/h');
  return parts.join(' · ');
};
const marginalsPanel = () => {
  if (!state.focus || state.view !== 'board' || state.sort !== 'netph') return null;
  const pool = filteredRows('all').map((r) => ({ r, e: econOf(r) })).filter((x) => x.e.v !== 'FARM')
    .sort((a, b) => b.e.nph - a.e.nph || a.r.rank - b.r.rank).slice(0, 6);
  if (!pool.length) return null;
  const wrap = el('section', { class: 'panel marg-panel' },
    el('div', { class: 'panel-head tight' }, el('div', null, el('h2', { text: 'Closest marginals — next behind the ' + filteredRows('FARM').length + ' FARM rows' }),
      el('p', { text: 'Highest net/hour among the misses; the last column names the hurdle each fails.' }))),
    frag('<div class="table-wrap"><table><thead><tr><th>rank</th><th>protocol</th><th class="num">implied EV</th><th class="num">drop</th>'
      + '<th class="num">fees</th><th class="num">net</th><th class="num">net/h</th><th>hurdle failed</th></tr></thead><tbody>'
      + pool.map(({ r, e }) => '<tr data-slug="' + esc(r.slug) + '" tabindex="0">' + tdn('#' + r.rank)
        + td('<b>' + esc(r.name) + '</b> <span class="dim">' + esc(categoryOf(r)) + '</span>', 'proto')
        + tdn(fmtUsd(r.implied_value_usd)) + tdn(fmtUsd(e.gross)) + tdn(fmtUsd(e.fees)) + tdn(fmtUsd(e.netF))
        + tdn(fmtUsd(e.nph) + '/h') + td(esc(hurdleGap(e)), 'hurdle') + '</tr>').join('')
      + '</tbody></table></div>'));
  rowClick(wrap);
  return wrap;
};

// Ledger view: all snapshot rows once — searchable / filterable / sortable, bucket + reason per row.
const ledgerPanel = () => {
  const list = ledgerSorted(ledgerFiltered());
  const a = EV ? EV.accounting : null;
  const lsearch = el('input', { type: 'search', id: 'lq', value: state.lq, placeholder: 'Search ledger…', 'aria-label': 'Search ledger' });
  lsearch.addEventListener('input', () => {
    state.lq = lsearch.value;
    writeHash();
    const caret = lsearch.value.length;
    renderMain();
    const next = document.getElementById('lq');
    if (next) { next.focus(); next.setSelectionRange(caret, caret); }
  });
  const lsortSel = el('select', { id: 'lsort', 'aria-label': 'Sort ledger' },
    [['ord', 'bucket'], ['rank', 'rank'], ['tvl', 'TVL'], ['mcap', 'mcap'], ['name', 'name'], ['age', 'age']]
      .map(([v, l]) => el('option', { value: v, text: 'sort: ' + l, selected: state.lsort === v ? 'selected' : null })));
  lsortSel.addEventListener('change', () => { state.lsort = lsortSel.value; writeHash(); renderMain(); });
  const counts = ledgerCounts();
  const bucketSel = el('select', { id: 'lb', 'aria-label': 'Ledger bucket' },
    el('option', { value: 'all', text: 'all buckets · ' + (DATA.ledger || []).length, selected: state.lb === 'all' ? 'selected' : null }),
    Object.keys(BUCKETS).map((b) => el('option', { value: b, text: BUCKETS[b][0] + ' · ' + (counts[b] || 0), selected: state.lb === b ? 'selected' : null })));
  bucketSel.addEventListener('change', () => { state.lb = bucketSel.value; writeHash(); renderMain(); });
  const body = list.map((r) => {
    const b = BUCKETS[r.bucket] || [r.bucket, 's-rec'];
    return '<tr class="' + (r.rank !== null ? 'ledger-ranked' : 'ledger-other') + '"'
      + (r.rank !== null ? ' data-slug="' + esc(r.slug) + '" tabindex="0"' : '') + '>'
      + td(r.rank !== null ? '<b>#' + r.rank + '</b>' : '—', 'rank')
      + td('<b>' + esc(r.name) + '</b><span>' + esc(' ' + categoryOf(r) + (r.bucket === 'ranked_watchlist' ? ' · watchlist' : '')) + '</span>', 'proto')
      + td(esc(chainLabel(r)), 'dim chains-col')
      + tdn(fmtUsd(r.tvl_usd))
      + tdn(fmtPct(r.change_7d), r.change_7d === null ? 'nullish' : r.change_7d >= 0 ? 'pos' : 'neg')
      + tdn(fmtUsd(r.mcap_usd)) + tdn(fmtAge(r.age_days))
      + td('<span class="ledger-chip ' + b[1] + '">' + esc(b[0]) + '</span>')
      + td(esc(r.reason), 'dim reason-col') + '</tr>';
  }).join('');
  const wrap = el('section', { class: 'panel board-panel' },
    el('div', { class: 'panel-head' },
      el('div', null, el('h2', { text: 'Full ledger — every snapshot row, once' }),
        el('p', { text: list.length + ' shown' + (a ? ' · ' + a.total_rows + ' = ' + a.ranked_independent + ' ranked + ' + a.token_recorded + ' token-recorded + ' + a.set_aside + ' set aside' : '') + ' · ranked rows open their detail' })),
      el('div', { class: 'ledger-tools' }, lsearch, bucketSel, lsortSel,
        el('button', { class: 'button sm', type: 'button', text: state.ldir > 0 ? 'asc' : 'desc',
          onclick: () => { state.ldir = -state.ldir; writeHash(); renderMain(); } }))),
    frag('<div class="table-wrap ledger-wrap"><table class="ledger-table"><thead><tr><th>rank</th><th>protocol</th><th>chains</th>'
      + '<th class="num">TVL</th><th class="num">7d</th><th class="num">mcap</th><th class="num">age</th><th>bucket</th><th>reason</th></tr></thead><tbody>'
      + body + '</tbody></table></div>'));
  rowClick(wrap);
  return wrap;
};

const livePanel = () => {
  const body = DATA.live.map((row) => '<tr>' + td('<b>' + esc(row.name) + '</b><span>' + esc(categoryOf(row) + ' · ' + chainLabel(row)) + '</span>', 'proto')
    + tdn(fmtUsd(row.tvl_usd)) + tdn(fmtPct(row.change_7d), row.change_7d >= 0 ? 'pos' : 'neg') + tdn(fmtUsd(row.mcap_usd))
    + tdn(row.ratio === null ? 'n/a' : row.ratio.toFixed(2) + '×') + td('<span class="badge">' + esc(row.evidence_group) + '</span>')
    + td(chip('tested', 'already trades')) + '</tr>').join('');
  return secPanel('Live-token evidence set',
    'Recorded-token rows fit the size curve and odds; never ranked. The full split is in the ledger.',
    frag('<div class="table-wrap"><table><thead><tr><th>Protocol</th><th class="num">TVL</th><th class="num">7d TVL</th>'
      + '<th class="num">Market cap</th><th class="num">Cap/TVL</th><th>Peer group</th><th>Status</th></tr></thead><tbody>' + body + '</tbody></table></div>'));
};
const emptyPanel = () => el('section', { class: 'panel empty' },
  el('h2', { text: 'No protocol matches this filter' }), el('p', { text: 'Clear the search or filters.' }),
  el('button', { class: 'button primary', type: 'button', text: 'Clear filters',
    onclick: () => { state.q = ''; state.category = 'all'; state.chain = 'all'; state.verdict = 'all'; writeHash(); renderMain(); } }));

// ---- detail dialog
const openDetail = (slug) => {
  const row = DATA.rows.filter((r) => r.slug === slug)[0];
  if (!row) return;
  state.selected = slug;
  writeHash();
  let dialog = document.getElementById('detail-dialog');
  if (!dialog) {
    dialog = el('dialog', { class: 'detail', id: 'detail-dialog' });
    document.body.appendChild(dialog);
    dialog.addEventListener('close', () => { state.selected = null; writeHash(); renderMain(); });
  }
  dialog.textContent = '';
  dialog.appendChild(detailContent(row));
  if (!dialog.open) dialog.showModal();
};
const detailStat = (label, value) => '<div class="detail-stat"><span>' + esc(label) + '</span><b>' + esc(value) + '</b></div>';
// Cascade: actual fitted intercept/slope/offsets, each multiplier with its running value.
const cascade = (row) => {
  const vm = EV.value_model;
  const lt = Math.log10(Math.max(row.tvl_usd, 1));
  let cur = vm.intercept + vm.tvl_slope * lt;
  const fam = vm.family_offsets[row.evidence_group] || 0;
  const cat = vm.category_offsets[row.category || '(none)'] || 0;
  const rows = [
    ['TVL', '', fmtUsd(row.tvl_usd)],
    ['size curve', '10^(' + vm.intercept.toFixed(3) + ' + ' + vm.tvl_slope.toFixed(3) + '·' + lt.toFixed(3) + ')', fmtUsd(Math.pow(10, cur))],
    ['family offset · ' + row.evidence_group, '×10^' + (fam >= 0 ? '+' : '') + fam.toFixed(4), fmtUsd(Math.pow(10, cur += fam))],
    ['category offset · ' + categoryOf(row), '×10^' + (cat >= 0 ? '+' : '') + cat.toFixed(4), fmtUsd(Math.pow(10, cur += cat))],
    ['recentring', '×10^' + (-vm.recentre >= 0 ? '+' : '') + (-vm.recentre).toFixed(4), fmtUsd(Math.pow(10, cur -= vm.recentre))],
    ['if-launch value', '', fmtUsd(row.launch_value_usd)],
    ['token-record odds', '×' + row.token_odds.toFixed(4), fmtUsd(row.implied_value_usd)],
  ];
  return '<div class="cascade">' + rows.map((r) =>
    '<div class="casc-row"><span>' + esc(r[0]) + '</span><span class="casc-mid">' + esc(r[1]) + '</span><b class="num">' + esc(r[2]) + '</b></div>').join('') + '</div>';
};
// Counterfactuals: the fitted models reprice this row with one input moved at a time.
const cfTable = (row) => {
  const cf = row.counterfactuals;
  if (!cf) return '';
  const base = row.implied_value_usd;
  const line = (label, v) => {
    const d = v / base;
    return '<tr>' + td(esc(label)) + tdn(fmtUsd(v)) + tdn('×' + d.toFixed(2), d < 1 ? 'neg' : 'pos')
      + tdn((d >= 1 ? '+' : '−') + Math.abs(Math.round((d - 1) * 100)) + '%', d < 1 ? 'neg' : 'pos') + '</tr>';
  };
  return '<div class="table-wrap"><table class="mini cf-table"><thead><tr><th>input moved</th><th class="num">implied</th><th class="num">ratio</th><th class="num">Δ</th></tr></thead><tbody>'
    + '<tr class="kept-row">' + td('as recorded — baseline') + tdn(fmtUsd(base)) + tdn('×1.00') + tdn('—') + '</tr>'
    + line('TVL halves → ' + fmtUsd(row.tvl_usd / 2), cf.tvl_half_usd)
    + line('TVL doubles → ' + fmtUsd(row.tvl_usd * 2), cf.tvl_double_usd)
    + line('7d growth −20pp → ' + fmtPct((row.change_7d ?? 0) - 20), cf.growth_down_usd)
    + line('7d growth +20pp → ' + fmtPct((row.change_7d ?? 0) + 20), cf.growth_up_usd)
    + line('one year older → ' + fmtAge((row.age_days ?? 365) + 365), cf.age_plus_usd)
    + '</tbody></table></div>';
};
// Size curve: log TVL vs log cap for every priced comp, fitted line, widened p10–p90 band, this row.
const sizeCurveChart = (row) => {
  const vm = EV && EV.value_model;
  if (!vm) return null;
  const pts = [];
  (DATA.groups || []).forEach((g) => g.examples.forEach((c) => {
    if (c.tvl_usd > 0 && c.mcap_usd > 0) pts.push({ x: Math.log10(c.tvl_usd), y: Math.log10(c.mcap_usd), same: g.group === row.evidence_group });
  }));
  if (!pts.length) return null;
  const W = 380, H = 190, L = 40, R = 8, T = 8, B = 24;
  const lx = Math.log10(row.tvl_usd), ly = Math.log10(row.launch_value_usd);
  const lineY = (x) => vm.intercept + vm.tvl_slope * x;
  const x0 = Math.min(lx, ...pts.map((p) => p.x)) - 0.12, x1 = Math.max(lx, ...pts.map((p) => p.x)) + 0.12;
  const q = vm.residual_quantiles;
  const y0 = Math.min(ly, lineY(x0) + q.q10, ...pts.map((p) => p.y)) - 0.08;
  const y1 = Math.max(ly, lineY(x1) + q.q90, ...pts.map((p) => p.y)) + 0.08;
  const X = (x) => L + (x - x0) / (x1 - x0) * (W - L - R);
  const Y = (y) => T + (1 - (y - y0) / (y1 - y0)) * (H - T - B);
  const f1 = (n) => n.toFixed(1);
  const pt = (x, y) => f1(X(x)) + ',' + f1(Y(y));
  const svg = svgEl('svg', { class: 'chart', viewBox: '0 0 ' + W + ' ' + H, role: 'img',
    'aria-label': 'log TVL vs log market cap for the priced comparables, the fitted size curve and this protocol' });
  svg.appendChild(svgEl('polygon', { fill: 'rgba(14,122,91,.12)',
    points: pt(x0, lineY(x0) + q.q10) + ' ' + pt(x1, lineY(x1) + q.q10) + ' ' + pt(x1, lineY(x1) + q.q90) + ' ' + pt(x0, lineY(x0) + q.q90) }));
  pts.forEach((p) => svg.appendChild(svgEl('circle', {
    cx: f1(X(p.x)), cy: f1(Y(p.y)), r: p.same ? 3 : 2.2, fill: p.same ? '#2b5f96' : 'rgba(29,42,58,.35)' })));
  svg.appendChild(svgEl('line', { x1: f1(X(x0)), y1: f1(Y(lineY(x0))), x2: f1(X(x1)), y2: f1(Y(lineY(x1))), stroke: '#0e7a5b', 'stroke-width': 2 }));
  svg.appendChild(svgEl('line', { x1: f1(X(lx)), y1: f1(Y(y0)), x2: f1(X(lx)), y2: f1(Y(ly)), stroke: '#a06207', 'stroke-dasharray': '3 3' }));
  svg.appendChild(svgEl('circle', { cx: f1(X(lx)), cy: f1(Y(ly)), r: 5.5, fill: 'none', stroke: '#a06207', 'stroke-width': 2 }));
  svg.appendChild(svgEl('circle', { cx: f1(X(lx)), cy: f1(Y(ly)), r: 1.8, fill: '#a06207' }));
  const label = (x, y, txt, anchor) => {
    const n = svgEl('text', { x: f1(x), y: f1(y), 'text-anchor': anchor || 'start' });
    n.textContent = txt;
    svg.appendChild(n);
  };
  label(X(lx) + 8, Y(ly) + 3, 'if it launches ' + fmtUsd(row.launch_value_usd), X(lx) > W * 0.6 ? 'end' : 'start');
  label(L, H - 8, 'TVL ' + fmtUsd(Math.pow(10, x0)));
  label(W - R, H - 8, fmtUsd(Math.pow(10, x1)), 'end');
  return el('div', null, svg, el('p', { class: 'note',
    text: 'log–log · ' + pts.length + ' comps (blue=same group) · line/band=fitted curve/p10–p90 · ring=' + row.name }));
};
// Nearest priced peers: same exact category first, then closest by log TVL — computed comps only.
const peersTable = (row) => {
  const g = (DATA.groups || []).filter((x) => x.group === row.evidence_group)[0];
  if (!g || !g.examples.length) return '<p class="note">No same-group comps in the clean set; this row rides the global curve plus recentred offsets.</p>';
  const peers = g.examples.slice().sort((a, b) =>
    ((a.category === row.category ? 0 : 1) - (b.category === row.category ? 0 : 1))
    || Math.abs(Math.log10(a.tvl_usd / row.tvl_usd)) - Math.abs(Math.log10(b.tvl_usd / row.tvl_usd))
    || (a.slug < b.slug ? -1 : 1)).slice(0, 5);
  return '<div class="table-wrap"><table class="mini peers"><thead><tr><th>token</th><th class="num">cap/TVL</th><th class="num">held-out</th><th class="num">miss</th></tr></thead><tbody>'
    + peers.map((c) => '<tr>' + td('<b>' + esc(c.name) + '</b><div class="dim">' + esc((c.category || '(none)') + ' · ' + fmtUsd(c.tvl_usd) + '→' + fmtUsd(c.mcap_usd)) + '</div>')
      + tdn(c.ratio.toFixed(2) + '×') + tdn(fmtUsd(c.loo_cap_usd)) + tdn(c.loo_miss.toFixed(2) + '×') + '</tr>').join('')
    + '</tbody></table></div>';
};
const econGrid = (row) => {
  const e = econOf(row);
  const txs = state.weeks + 2;
  return '<div class="econ-grid">'
    + detailStat('Scenario capital', fmtUsd(e.cap)) + detailStat('Drop ' + state.share + '%', fmtUsd(e.gross))
    + detailStat('Fees ' + txs + ' tx', fmtUsd(e.fees)) + detailStat('Net after fees', fmtUsd(e.netF))
    + detailStat('4% cash bench', fmtUsd(e.bench)) + detailStat('Net vs 4% bench', fmtUsd(e.netB))
    + detailStat('Hands-on hours', e.hours.toFixed(2) + 'h') + detailStat('Net / hour', fmtUsd(e.nph))
    + '<div class="detail-stat"><span>Verdict</span><b class="verdict ' + 'v-' + e.v.toLowerCase() + '">' + e.v + '</b></div></div>'
    + '<p class="note">Capital = min(plan cap, 0.02% TVL) · fees = ' + txs + ' tx × ' + fmtUsd(row.tx_fee_usd) + ' = ' + fmtUsd(e.fees)
    + ' · ~' + e.hours.toFixed(1) + 'h hands-on. FARM: net>4% cash and ≥$25/h; MARGINAL clears fees only.</p>';
};
// Sensitivity: net after the 4% benchmark at the active horizon — drop shares × deposits. Active cell outlined.
const sensitivity = (row) => {
  const shares = [3, 5, 8, 10, 15], caps = [1000, 3000, 10000, 30000];
  const cell = (s, c) => {
    const e = econOf(row, c, s, state.weeks);
    return '<td class="num sens-cell' + (s === state.share && c === state.cap ? ' active' : '') + '"><span class="'
      + (e.netB > 0 ? 'pos' : 'neg') + '">' + fmtUsd(e.netB) + '</span></td>';
  };
  return '<div class="table-wrap"><table class="mini sens"><thead><tr><th>share</th>'
    + caps.map((c) => '<th class="num">$' + (c / 1000) + 'K</th>').join('') + '</tr></thead><tbody>'
    + shares.map((s) => '<tr>' + td(s + '%') + caps.map((c) => cell(s, c)).join('') + '</tr>').join('') + '</tbody></table></div>';
};
const breakEven = (row) => {
  const cap = Math.min(state.cap, row.tvl_usd * 0.0002), c = cap / (row.tvl_usd + cap);
  const fees = (state.weeks + 2) * (row.tx_fee_usd ?? 1), hours = 0.75 + (state.weeks * 10) / 60;
  const hurdle = Math.max(fees + cap * 0.04 * (state.weeks / 52), fees + 25 * hours);
  const shareNeed = hurdle / (row.implied_value_usd * c), oddsNeed = hurdle / ((state.share / 100) * row.launch_value_usd * c);
  const shareTxt = shareNeed > 1 ? 'no drop share below 100% clears FARM here' : 'clears FARM at drop share ≥' + (shareNeed * 100).toFixed(1) + '%';
  const oddsTxt = oddsNeed > 1 ? 'no odds ≤100% at ' + state.share + '% share' : 'or odds ≥' + (oddsNeed * 100).toFixed(1) + '% at ' + state.share + '% share';
  return '<p class="note breakeven">Break-even — ' + esc(shareTxt + '; ' + oddsTxt) + '.</p>';
};
const exitTrigger = (row) => {
  const pct = EV ? EV.exit_weekly_drop_pct : 0;
  return '<p class="note">Exit trigger — stop adding if 7d TVL prints the 5th-percentile snapshot drop (' + pct.toFixed(2) + '%), i.e. below '
    + fmtUsd(row.tvl_usd * (1 + pct / 100)) + ' on ' + fmtUsd(row.tvl_usd) + ' today; a review level, not a prediction.</p>';
};
const stepParts = (step) => {
  const costAt = step.indexOf(' Cost: ');
  if (costAt < 0) return { action: step, cost: '', time: '' };
  const meta = step.slice(costAt + 7);
  const timeAt = meta.lastIndexOf(' Time: ');
  if (timeAt < 0) return { action: step.slice(0, costAt), cost: meta.replace(/\.$/, ''), time: '' };
  return { action: step.slice(0, costAt), cost: meta.slice(0, timeAt).replace(/\.$/, ''), time: meta.slice(timeAt + 7).replace(/\.$/, '') };
};
const stepWhen = (i, n, weeks) =>
  i <= 1 ? 'day 0' : i === 2 ? 'enter' : i === 3 ? 'after entry'
  : i === n - 2 ? 'every session' : i === n - 1 ? 'after exit' : i === n - 3 ? 'exit test' : 'weekly ×' + weeks;

const detailContent = (row) => {
  const e = econOf(row);
  const n = row.farm_steps.length, txs = state.weeks + 2;
  const dSec = (span, title, html) => '<section class="d-sec" style="grid-column:span ' + span + '"><h3>' + esc(title) + '</h3>' + html + '</section>';
  const wrap = el('div', { class: 'detail-inner' },
    el('div', { class: 'detail-top' },
      el('div', null,
        el('span', { class: 'eyebrow', text: 'rank #' + row.rank + (row.rank_p10 !== row.rank_p90 ? ' (boot ' + row.rank_p10 + '–' + row.rank_p90 + ')' : '') + ' · ' + row.evidence_group + (row.on_watchlist ? ' · watchlist' : ' · off-list') }),
        el('h2', { text: row.name }), el('p', { text: categoryOf(row) + ' on ' + chainLabel(row) })),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close detail', text: '×', onclick: () => document.getElementById('detail-dialog').close() })),
    frag('<div class="detail-grid">'
      + detailStat('If-launch value', fmtUsd(row.launch_value_usd)) + detailStat('Token-record odds', fmtOdds(row.token_odds))
      + detailStat('Implied expected value', fmtUsd(row.implied_value_usd))
      + detailStat('Launch band p25–p75', fmtUsd(row.value_p25_usd) + '–' + fmtUsd(row.value_p75_usd))
      + detailStat('TVL', fmtUsd(row.tvl_usd)) + detailStat('7d TVL · age', fmtPct(row.change_7d) + ' · ' + fmtAge(row.age_days))
      + '</div><div class="d-main">'
      + dSec(4, 'How the figure is made', cascade(row)
        + '<h3 style="margin-top:8px">What-if — counterfactuals</h3>' + cfTable(row))
      + dSec(4, 'Scenario economics · live', econGrid(row)
        + '<h3 style="margin-top:8px">Sensitivity · net after 4% cash</h3>' + sensitivity(row) + breakEven(row) + exitTrigger(row))
      + dSec(4, 'On the size curve', '<div class="chart-slot"></div>'
        + '<h3 style="margin-top:8px">Nearest priced peers</h3>' + peersTable(row)
        + '<p class="note">Same group/category first, then closest log TVL; held-out cap is predicted without that comp.</p>')
      + '</div><section class="d-sec plan-wide"><div class="plan-head"><h3>Farm plan · ' + n + ' steps</h3><div class="plan-chips">'
      + '<span class="plan-chip">≈' + fmtUsd(e.cap) + ' capital</span><span class="plan-chip">' + state.weeks + 'w window</span>'
      + '<span class="plan-chip">' + txs + ' tx × ' + fmtUsd(row.tx_fee_usd) + ' = ' + fmtUsd(e.fees) + ' fees</span>'
      + '<span class="plan-chip">~' + e.hours.toFixed(1) + 'h hands-on</span></div></div>'
      + '<div class="table-wrap"><table class="mini plan-table"><thead><tr><th>#</th><th>when</th><th>what to do</th><th>cost</th><th>time</th></tr></thead><tbody>' + row.farm_steps.map((step, i) => {
        const s = stepParts(step);
        return '<tr><td class="num">' + (i + 1) + '</td><td><span class="when-chip">' + stepWhen(i, n, state.weeks) + '</span></td>'
          + '<td class="plan-action">' + esc(s.action) + '</td><td>' + esc(s.cost || '—') + '</td><td>' + esc(s.time || '—') + '</td></tr>';
      }).join('') + '</tbody></table></div></section>'));
  const chart = sizeCurveChart(row);
  const slot = wrap.querySelector('.chart-slot');
  if (slot && chart) slot.replaceWith(chart);
  return wrap;
};

// ---- render
const renderMain = () => {
  root.textContent = '';
  root.appendChild(topbar());
  // Board gets the full KPI + integrity chrome; ledger keeps the reconciling strip; evidence is composed for one square capture.
  if (state.view === 'board' && !state.focus) {
    const kpis = kpiRow();
    if (kpis) root.appendChild(kpis);
    root.appendChild(integrityStrip());
  } else if (state.view === 'ledger' || state.view === 'live') root.appendChild(integrityStrip());
  root.appendChild(controls());
  if (state.view === 'board') {
    root.appendChild(boardPanel());
    const marg = marginalsPanel();
    if (marg) root.appendChild(marg);
  } else if (state.view === 'ledger') root.appendChild(ledgerPanel());
  else if (state.view === 'live') root.appendChild(livePanel());
  else if (state.view === 'evidence') root.appendChild(evidenceView());
  if (state.selected && (state.view === 'board' || state.view === 'ledger')) {
    const row = DATA.rows.filter((r) => r.slug === state.selected)[0];
    if (row) setTimeout(() => openDetail(row.slug), 0);
  }
};
readHash();
renderMain();
})();
