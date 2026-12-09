/* Token launch radar — quant console. Reads window.RADAR (board rows, held-out peer examples) and
   window.RADAR_EVIDENCE (fitted terms, walk-forward validation, band honesty, accounting), recomputes
   integrity and live scenario economics locally, and renders everything offline: filters, sorting,
   search, scenario controls, exports, live-token evidence and a full detail view per protocol. */
(() => {
'use strict';
const DATA = window.RADAR, EV = window.RADAR_EVIDENCE || null, root = document.getElementById('board');
if (!DATA || !root) return;

const state = { q: '', category: 'all', chain: 'all', verdict: 'all', tab: 'pre', sort: 'rank', dir: 1, selected: null, cap: 10000, share: 8, weeks: 12, focus: false };
const money = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

const fmtUsd = (n) => {
  if (n === null || n === undefined || !isFinite(n)) return 'n/a';
  const s = n < 0 ? '-' : '', a = Math.abs(n);
  if (a >= 1e9) return s + '$' + (a / 1e9).toFixed(a >= 1e10 ? 0 : 2) + 'B';
  if (a >= 1e6) return s + '$' + (a / 1e6).toFixed(a >= 1e8 ? 0 : 1) + 'M';
  if (a >= 1e3) return s + '$' + (a / 1e3).toFixed(a >= 1e5 ? 0 : 1) + 'K';
  if (a < 100) return s + '$' + a.toFixed(2);
  return s + '$' + money.format(a);
};
const fmtPct = (n) => n === null || n === undefined || !isFinite(n) ? 'n/a' : (n > 0 ? '+' : '') + n.toFixed(2) + '%';
const fmtAge = (d) => d === null || d === undefined ? '—' : d >= 365 ? (d / 365).toFixed(1) + 'y' : Math.round(d) + 'd';
const fmtOdds = (p) => (p * 100).toFixed(0) + '%';
const fmtX = (n) => n === null || n === undefined ? '—' : n.toFixed(2) + '×';
const text = (n) => document.createTextNode(n);
const append = (node, child) => {
  if (child === null || child === undefined) return;
  if (Array.isArray(child)) child.forEach((c) => append(node, c));
  else if (typeof child === 'string' || typeof child === 'number') node.appendChild(text(String(child)));
  else node.appendChild(child);
};
const el = (tag, attrs, ...kids) => {
  const node = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([k, v]) => {
    if (v === null || v === undefined) return;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  });
  kids.forEach((c) => append(node, c));
  return node;
};
const svgEl = (tag, attrs) => {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.entries(attrs || {}).forEach(([k, v]) => node.setAttribute(k, v));
  return node;
};
const t = (txt) => el('span', { text: txt });
const tdn = (v, cls) => el('td', { class: 'num' + (cls ? ' ' + cls : ''), text: v });
const th = (txt, num) => el('th', num ? { class: 'num', text: txt } : { text: txt });
const field = (forId, label, ctrl) => el('div', { class: 'field' }, el('label', { for: forId, text: label }), ctrl);
const categoryOf = (r) => r.category || 'Other';
const chainLabel = (r) => r.chains && r.chains.length ? r.chains.join(', ') : 'unlisted chain';
const firstChain = (r) => r.chains && r.chains.length ? r.chains[0] : 'unlisted';
const unique = (v) => [...new Set(v)].sort();

/* Live scenario economics: identical formulas to the pipeline. capital = min(plan cap, 0.02% TVL);
   gross = implied × share × capital/(TVL+capital); fees = (weeks+2) × cheapest-chain fee;
   hours = 0.75 + weeks×10/60; benchmark = capital×4%×weeks/52.
   FARM: net beats the cash benchmark AND ≥$25/hour; MARGINAL: net-positive after fees only. */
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

const NUMKEY = ',cap,share,weeks,dir,';
const readHash = () => {
  const params = new URLSearchParams(location.hash.replace(/^#/, ''));
  'q,category,chain,verdict,tab,cap,share,weeks,sort,dir'.split(',').forEach((k) => {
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
  [['category', 'all'], ['chain', 'all'], ['verdict', 'all'], ['tab', 'pre'], ['cap', 10000], ['share', 8], ['weeks', 12], ['sort', 'rank'], ['dir', 1]]
    .forEach(([k, d]) => { if (state[k] !== d) params.set(k, String(state[k])); });
  const encoded = params.toString();
  history.replaceState(null, '', encoded ? '#' + encoded : location.pathname + location.search);
};

const filteredRows = (verdict = state.verdict) => {
  const q = state.q.trim().toLowerCase();
  return DATA.rows.filter((row) => {
    if (state.category !== 'all' && categoryOf(row) !== state.category) return false;
    if (state.chain !== 'all' && (row.chains || []).indexOf(state.chain) < 0) return false;
    if (verdict !== 'all' && econOf(row).v !== verdict) return false;
    if (!q) return true;
    return [row.name, row.slug, categoryOf(row), chainLabel(row), row.evidence_group, econOf(row).v, row.on_watchlist ? 'watchlist' : 'off-list'].join(' ').toLowerCase().indexOf(q) >= 0;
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
const vCls = (v) => 'v-' + v.toLowerCase();
const openKeys = (slug) => (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openDetail(slug); } };

// ---- header

const topbar = () => el('div', null,
  el('div', { class: 'topbar' },
    el('div', { class: 'brand' }, el('span', { class: 'signal' }),
      el('div', null, el('b', { text: 'Token Radar' }), el('small', { text: 'quant console' }))),
    formulaBar(),
    el('div', { class: 'meta' }, t('snapshot ' + DATA.as_of), t(DATA.model_version + ' · local-only'))),
  el('p', { class: 'method' }, text('How a rank is made: implied value = fitted if-launch value × token-record odds. '),
    el('b', { text: 'Every term is fit on this snapshot and kept only if it improves held-out results' }),
    text(' — rows that still record no token are ranked; rows that already trade are the evidence.')));

const formulaBar = () => {
  const vm = EV && EV.value_model;
  const sizeTxt = vm
    ? '10^(' + vm.intercept.toFixed(3) + ' + ' + vm.tvl_slope.toFixed(3) + '·log₁₀TVL + offsets)'
    : '10^(β₀ + β₁·log₁₀TVL + offsets)';
  return el('div', { class: 'meta' }, el('span', { text: 'launch = ' + sizeTxt }), el('span', { text: 'implied = launch × odds' }));
};

const kpi = (label, value, sub) => el('div', { class: 'kpi' },
  el('span', { class: 'kpi-label', text: label }), el('b', { class: 'kpi-value', text: value }),
  sub ? el('small', { class: 'kpi-sub', text: sub }) : null);

const kpiRow = () => {
  if (!EV) return null;
  const finalValue = EV.value_terms.filter((x) => x.term === 'category')[0];
  const flat = EV.value_terms[0];
  const kept = EV.odds_terms.filter((x) => x.kept);
  const odds = kept.length ? kept[kept.length - 1] : null;
  const v = EV.verdicts;
  return el('div', { class: 'kpis' },
    kpi('walk-forward miss', finalValue ? fmtX(finalValue.wf_miss) : '—', 'vs ' + (flat ? fmtX(flat.wf_miss) : '—') + ' flat 0.25× TVL'),
    kpi('range honesty', Math.round(EV.honesty.cov25_75 * 100) + '% / ' + Math.round(EV.honesty.cov10_90 * 100) + '%',
      '50% / 80% band coverage · ' + EV.honesty.rolling_points + ' origins'),
    kpi('token-record odds', odds ? 'AUC ' + odds.fold_auc.map((a) => a.toFixed(2)).join('/') : '—',
      odds ? 'rolling Brier ' + odds.wf_brier.toFixed(3) + ' · AUC ' + odds.wf_auc.toFixed(3) : ''),
    kpi('terms survived', EV.value_terms.filter((x) => x.kept).length + '/' + EV.value_terms.length + 'v · ' + (kept.length - 1) + '/' + (EV.odds_terms.length - 1) + 'o', 'held-out'),
    kpi('farm verdicts', v.farm + '/' + v.marginal + '/' + v.skip, 'beats 4% cash & ≥$25/h · default'),
    kpi('watchlist', EV.integrity.watchlist_covered + '/' + EV.integrity.watchlist_size, 'every flagged row ranked'));
};

// ---- accounting + integrity

const accountingPanel = () => {
  if (!EV) return null;
  const a = EV.accounting, total = a.total_rows, pct = (n) => (n / total * 100).toFixed(2);
  const seg = (w, cls, title) => el('i', { class: 'seg ' + cls, style: 'width:' + w + '%', title });
  const group = (titleText, totalText, parts) => el('div', { class: 'acct-group' },
    el('div', { class: 'acct-head' }, el('b', { text: totalText }), t(titleText)),
    el('ul', null, parts.map((p) => el('li', null, el('i', { class: 'dot ' + p[2] }), el('span', { class: 'acct-name', text: p[0] }), el('b', { text: String(p[1]) })))));
  return el('section', { class: 'panel acct-panel' },
    el('div', { class: 'panel-head tight' },
      el('h2', { text: 'Universe accounting · ' + total + ' snapshot rows' }),
      el('span', { class: 'dim', text: 'every row lands in exactly one bucket; counts computed at build time' })),
    el('div', { class: 'accts-bar' }, [
      [a.ranked_watchlist, 's-wl', 'watchlist'],
      [a.ranked_off_floor, 's-off', 'off-list ≥ floor'],
      [a.ranked_below_floor, 's-early', 'below floor'],
      [a.comps_used, 's-comp', 'usable comps'],
      [a.token_recorded - a.comps_used, 's-rec', 'token records not usable'],
      [a.aside_bridge, 's-bridge', 'bridges'],
      [a.aside_liquid_staking, 's-lst', 'liquid staking'],
      [a.aside_exchange, 's-cex', 'exchange'],
      [a.aside_versioned_wrapped, 's-ver', 'versioned/wrapped'],
    ].map(([n, cls, name]) => seg(pct(n), cls, name + ' ' + n))),
    el('div', { class: 'acct-grid' },
      group('ranked independent pre-token', String(a.ranked_independent), [
        ['watchlist', a.ranked_watchlist, 's-wl'],
        ['off-list ≥ $' + Math.round(DATA.floor_usd / 1e6) + 'M floor', a.ranked_off_floor, 's-off'],
        ['below floor', a.ranked_below_floor, 's-early']]),
      group('token-recorded', String(a.token_recorded), [
        ['usable value comps', a.comps_used, 's-comp'],
        ['positive cap, non-independent form', a.comps_excluded_form, 's-rec'],
        ['extreme cap/TVL ratio', a.comps_extreme_ratio, 's-rec'],
        ['no positive cap recorded', a.recorded_no_positive_cap, 's-rec']]),
      group('set aside (tokenless, not independent)', String(a.set_aside), [
        ['liquid staking / restaking', a.aside_liquid_staking, 's-lst'],
        ['bridges', a.aside_bridge, 's-bridge'],
        ['exchange products', a.aside_exchange, 's-cex'],
        ['versioned / wrapped', a.aside_versioned_wrapped, 's-ver']])),
    el('p', { class: 'never-line', text: 'never ranked — highest-TVL set aside: ' + (a.never_ranked || []).map((x) => x.name + ' ' + fmtUsd(x.tvl_usd) + ' (' + x.bucket + ')').join(', ') }));
};

const integrityStrip = () => {
  const rows = DATA.rows, slugs = new Set();
  let monotonic = true, nonIncreasing = true, wl = 0;
  rows.forEach((r, i) => {
    slugs.add(r.slug);
    if (r.rank !== i + 1) monotonic = false;
    if (i > 0 && r.implied_value_usd > rows[i - 1].implied_value_usd) nonIncreasing = false;
    if (r.on_watchlist) wl++;
  });
  const checksum = boardChecksum(rows);
  const stored = EV && EV.integrity ? EV.integrity.checksum : null;
  const storedSum = EV && EV.integrity ? EV.integrity.implied_sum_usd : null;
  const impliedSum = rows.reduce((n, r) => n + r.implied_value_usd, 0);
  const ok = (cond, label) => el('span', { class: 'check ' + (cond ? 'ok' : 'bad'), text: (cond ? '✓ ' : '✗ ') + label });
  return el('div', { class: 'integrity' }, [
    [monotonic, 'ranks 1…' + rows.length],
    [slugs.size === rows.length, slugs.size + ' unique slugs'],
    [nonIncreasing, 'implied value non-increasing'],
    [wl === DATA.watchlist_size, 'watchlist ' + wl + '/' + DATA.watchlist_size],
    [storedSum === null || storedSum === impliedSum, 'Σ implied $' + money.format(impliedSum)],
    [stored === null || stored === checksum, 'checksum ' + checksum + (stored !== null && stored !== checksum ? ' ≠ ' + stored : '')],
  ].map(([c, l]) => ok(c, l)),
    el('span', { class: 'check ok', text: '✓ all data inline · zero network' }));
};

// ---- validation panels

const statusChip = (kept, improved) => kept
  ? el('span', { class: 'chip kept', text: 'retained' })
  : el('span', { class: 'chip tested', text: improved ? 'helped' : 'not kept' });

const oddsChip = (x) => x.term === 'base'
  ? el('span', { class: 'chip tested', text: 'reference' })
  : x.kept ? el('span', { class: 'chip kept', text: 'retained' })
  : el('span', { class: 'chip tested', text: x.improved ? 'under gate' : 'not kept' });

const miniTable = (headCells, body) => el('div', { class: 'table-wrap' },
  el('table', { class: 'mini' }, el('thead', null, el('tr', null, headCells)), el('tbody', null, body)));

const vPanel = (title, dim, head, body, note) => el('section', { class: 'panel vpanel' },
  el('div', { class: 'panel-head tight' }, el('h2', { text: title }), el('span', { class: 'dim', text: dim })),
  miniTable(head, body), el('p', { class: 'vp-note', text: note }));
const secPanel = (title, sub, body, cls) => el('section', { class: 'panel' + (cls ? ' ' + cls : '') },
  el('div', { class: 'panel-head' }, el('div', null, el('h2', { text: title }), sub ? el('p', { text: sub }) : null)), body);

const valueTermsPanel = () => vPanel(
  'If-launch value terms',
  EV.value_model.comps + ' comps · slug-parity folds · LOO · rolling origin',
  [th('value term'), th('fold RMSE ×2', 1), th('LOO miss', 1), th('WF miss', 1), th('status')],
  EV.value_terms.map((x) => el('tr', { class: x.kept ? 'kept-row' : '' },
    el('td', { text: x.label }), tdn(x.fold_rmse[0].toFixed(2) + ' / ' + x.fold_rmse[1].toFixed(2)),
    tdn(fmtX(x.loo_miss)), tdn(fmtX(x.wf_miss)),
    el('td', null, statusChip(x.kept, x.improved)))),
  'β₀=' + EV.value_model.intercept.toFixed(3) + ' β₁=' + EV.value_model.tvl_slope.toFixed(3) + ' · Huber ' + EV.value_model.huber_cutoff.toFixed(2) + ' · priors family n+' + EV.value_model.family_prior + ' / cat n+' + EV.value_model.category_prior + ' · growth & age → odds');

const oddsTermsPanel = () => {
  const g = EV.odds_model.keep_gate;
  return vPanel(
    'Token-record odds terms',
    EV.odds_model.population + ' rows · ' + EV.odds_model.positives + ' positives · base ' + EV.odds_model.base_rate.toFixed(2) + ' · resemblance, not a forecast',
    [th('odds term'), th('fold Brier ×2', 1), th('fold AUC ×2', 1), th('WF Brier·AUC', 1), th('status')],
    EV.odds_terms.map((x) => el('tr', { class: x.kept ? 'kept-row' : '' },
      el('td', { text: x.label }), tdn(x.fold_brier[0].toFixed(3) + ' / ' + x.fold_brier[1].toFixed(3)),
      tdn(x.fold_auc[0].toFixed(2) + ' / ' + x.fold_auc[1].toFixed(2)), tdn(x.wf_brier.toFixed(3) + '·' + x.wf_auc.toFixed(3)),
      el('td', null, oddsChip(x)))),
    'ridge λ=' + EV.odds_model.lambda + ' · rolling origin: fit first ' + Math.round(EV.odds_model.wf_train_frac * 100) + '% chronologically, refit+score each ' + EV.odds_model.wf_block + '-row block (' + EV.odds_model.wf_origins + ' origins) · keep gate ΔBrier≤−' + g.brier + ' / ΔAUC≥+' + g.auc + ' · incidence, not forecast');
};

const honestyPanel = () => {
  const q = EV.value_model.residual_quantiles;
  return vPanel('Range honesty',
    'one-step-ahead · ' + EV.honesty.rolling_points + ' origins',
    [th('band'), th('target', 1), th('measured', 1), th('gap', 1)],
    [['q25–q75 band', '50%', EV.honesty.cov25_75, 0.5], ['q10–q90 band', '80%', EV.honesty.cov10_90, 0.8]].map((r) => {
      const gap = r[2] - r[3];
      return el('tr', null, el('td', { text: r[0] }), tdn(r[1]), tdn(Math.round(r[2] * 100) + '%'),
        tdn((gap >= 0 ? '+' : '') + Math.round(gap * 100) + 'pt', gap >= -0.05 ? 'pos' : 'neg'));
    }),
    'residuals widened ×' + EV.honesty.widen + ': q10 ' + q.q10.toFixed(2) + ' · q50 ' + q.q50.toFixed(2) + ' · q90 ' + q.q90.toFixed(2) + ' · ranks bootstrapped ×' + EV.bootstrap.iterations + ' (seed ' + EV.bootstrap.seed.toString(16) + ')');
};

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
const tabButton = (id, label) => el('button', { type: 'button', text: label, 'aria-pressed': state.tab === id ? 'true' : 'false', onclick: () => { state.tab = id; writeHash(); renderMain(); } });
const sortHeader = (key, label) => {
  const mark = state.sort === key ? (state.dir > 0 ? ' ↑' : ' ↓') : '';
  return el('th', { scope: 'col' }, el('button', { type: 'button', text: label + mark, onclick: () => {
    if (state.sort === key) state.dir = -state.dir;
    else { state.sort = key; state.dir = key === 'name' || key === 'rank' ? 1 : -1; }
    writeHash();
    renderMain();
  } }));
};

const assumptionLine = () => 'cap ≤0.02% TVL · weekly actions + entry/exit · vs 4% cash · ≥$25/h';

const scenarioControls = () => {
  const capSel = el('select', { id: 'cap', 'aria-label': 'Plan capital' }, [1000, 3000, 10000, 30000].map((c) =>
    el('option', { value: c, text: '$' + (c / 1000) + 'K', selected: state.cap === c ? 'selected' : null })));
  capSel.addEventListener('change', () => { state.cap = Number(capSel.value); writeHash(); renderMain(); });
  const slider = (key, min, max, fmt) => {
    const s = el('input', { type: 'range', id: key, min, max, step: 1, value: state[key], 'aria-label': key === 'share' ? 'Drop share' : 'Horizon weeks' });
    s.addEventListener('input', () => { state[key] = Number(s.value); writeHash(); renderMain(); });
    return el('div', { class: 'slider' }, s, el('b', { class: 'num', text: fmt(state[key]) }));
  };
  const download = (name, text_, type) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text_], { type }));
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const exportRows = () => sorted(filteredRows()).map((r) => ({ row: r, e: econOf(r) }));
  const csvCell = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  // export schema: row fields verbatim, then the live scenario economics under stable names
  const fields = 'rank,slug,name,category,chains,tvl_usd,change_7d,age_days,token_odds,launch_value_usd,implied_value_usd,capital_usd,gross_reward_usd,fees_usd,benchmark_carry_usd,net_after_fees_usd,net_after_benchmark_usd,hours,net_per_hour_usd,verdict'.split(',');
  const econKey = { capital_usd: 'cap', gross_reward_usd: 'gross', fees_usd: 'fees', benchmark_carry_usd: 'bench', net_after_fees_usd: 'netF', net_after_benchmark_usd: 'netB', hours: 'hours', net_per_hour_usd: 'nph', verdict: 'v' };
  const jsonRow = (row, e) => Object.fromEntries(fields.map((f) => [f, econKey[f] ? e[econKey[f]] : row[f]]));
  const exportCsv = () => download('token-radar-board.csv',
    [fields.join(',')].concat(exportRows().map(({ row, e }) => {
      const j = jsonRow(row, e);
      return fields.map((f) => f === 'chains' ? csvCell((j.chains || []).join(';')) : csvCell(j[f])).join(',');
    })).join('\n') + '\n', 'text/csv');
  const exportJson = () => download('token-radar-board.json', JSON.stringify({
    scenario: { cap_usd: state.cap, drop_share_pct: state.share, horizon_weeks: state.weeks }, assumptions: assumptionLine(),
    rows: exportRows().map(({ row, e }) => jsonRow(row, e)),
  }, null, 1), 'application/json');
  return el('div', { class: 'scenario' },
    field('cap', 'Plan cap', capSel),
    field('share', 'Drop share', slider('share', 3, 15, (v) => v + '%')),
    field('weeks', 'Horizon', slider('weeks', 6, 16, (v) => v + 'w')),
    el('span', { class: 'assumption', text: assumptionLine() }),
    el('button', { class: 'button sm', type: 'button', text: 'CSV', onclick: exportCsv }),
    el('button', { class: 'button sm', type: 'button', text: 'JSON', onclick: exportJson }));
};

const controls = () => {
  const categories = unique(DATA.rows.map(categoryOf));
  const chains = unique(DATA.rows.reduce((all, row) => all.concat(row.chains || []), []));
  const search = el('input', { type: 'search', id: 'q', value: state.q, placeholder: 'Search protocol, chain, group, verdict…', 'aria-label': 'Search protocols' });
  search.addEventListener('input', () => {
    state.q = search.value;
    writeHash();
    const caret = search.value.length;
    renderMain();
    const next = document.getElementById('q');
    if (next) { next.focus(); next.setSelectionRange(caret, caret); }
  });
  return el('div', { class: 'controls' },
    field('q', 'Search', search),
    field('category', 'Category', selectControl('category', 'All categories', categories, state.category)),
    field('chain', 'Chain', selectControl('chain', 'All chains', chains, state.chain)),
    field('verdict', 'Verdict', selectControl('verdict', 'All verdicts', ['FARM', 'MARGINAL', 'SKIP'], state.verdict)),
    el('div', { class: 'field' }, t('Token status'), el('div', { class: 'tabs' },
      tabButton('pre', 'Pre-token'), tabButton('live', 'Live evidence'))),
    scenarioControls(),
    el('button', { class: 'button sm', type: 'button', 'aria-pressed': state.focus ? 'true' : 'false', text: 'Focus rows', onclick: () => { state.focus = !state.focus; writeHash(); renderMain(); } }),
    el('span', { class: 'result-count', text: state.tab === 'pre' ? filteredRows().length + ' / ' + DATA.rows.length + ' rows' : DATA.live.length + ' live rows' }));
};

// ---- board + live

const boardPanel = () => {
  const rows = sorted(filteredRows());
  if (!rows.length) return emptyPanel();
  const maxImplied = rows.reduce((m, r) => Math.max(m, r.implied_value_usd), 1);
  const body = el('tbody');
  rows.forEach((row) => {
    const lo = Math.max(row.value_p25_usd * row.token_odds, 1);
    const hi = Math.max(row.value_p75_usd * row.token_odds, lo + 1);
    const rangeText = row.rank_p10 === row.rank_p90 ? '' : row.rank_p10 + '–' + row.rank_p90;
    const e = econOf(row);
    body.appendChild(el('tr', {
      'data-selected': state.selected === row.slug ? 'true' : 'false', tabindex: '0',
      onclick: () => openDetail(row.slug), onkeydown: openKeys(row.slug),
    },
      el('td', { class: 'rank num' + (row.rank <= 10 ? ' top' : '') }, el('b', { text: '#' + row.rank }), rangeText ? el('small', { text: rangeText }) : null),
      el('td', { class: 'proto' },
        el('div', { class: 'proto-head' }, el('b', { text: row.name }),
          row.on_watchlist ? el('span', { class: 'watch-tag', text: 'watchlist' }) : el('span', { class: 'off-tag', text: 'off-list' })),
        t(categoryOf(row) + ' · ' + chainLabel(row))),
      tdn(fmtUsd(row.tvl_usd)),
      tdn(fmtPct(row.change_7d), row.change_7d === null ? 'nullish' : row.change_7d >= 0 ? 'pos' : 'neg'),
      tdn(fmtAge(row.age_days)),
      el('td', { class: 'num odds-cell' },
        el('b', { text: fmtOdds(row.token_odds) }),
        el('div', { class: 'mini-bar' }, el('i', { style: 'width:' + Math.max(3, Math.round(row.token_odds * 100)) + '%' }))),
      tdn(fmtUsd(row.launch_value_usd)),
      el('td', { class: 'value-cell' },
        el('b', { text: fmtUsd(row.implied_value_usd) }),
        el('div', { class: 'value-bar' }, el('i', { style: 'width:' + Math.max(3, Math.round(row.implied_value_usd / maxImplied * 100)) + '%' })),
        el('small', { class: 'range', text: 'implied p25–p75 ' + fmtUsd(lo) + '–' + fmtUsd(hi) })),
      el('td', { class: 'verdict-cell' },
        el('span', { class: 'verdict ' + vCls(e.v), text: e.v }),
        el('small', { text: 'net ' + fmtUsd(e.netF) + ' · ' + fmtUsd(e.nph) + '/h' }),
        e.netF > 0 && e.netB <= 0 ? el('small', { class: 'below-bench', text: 'below 4% cash' }) : null)));
  });
  return secPanel('Ranked pre-token board',
    'Rank = launch value × token odds · range bootstrap p10–p90 · band residual IQR · open a row for evidence. ' + DATA.rows.length + ' independent rows.',
    el('div', { class: 'table-wrap board-wrap' }, el('table', null,
      el('thead', null, el('tr', null,
        sortHeader('rank', 'Rank ± boot'), sortHeader('name', 'Protocol'), sortHeader('tvl', 'TVL'),
        sortHeader('growth', '7d TVL'), sortHeader('age', 'Age'), sortHeader('odds', 'Token odds'),
        sortHeader('launch', 'If-launch value'), sortHeader('implied', 'Implied EV'), sortHeader('netph', 'Verdict · net/h'))),
      body)), 'board-panel');
};

/* Closest marginals: in focus mode sorted by net/hour, the first rows that miss the FARM
   hurdles — each with the dollar gap on the exact hurdle it fails, at the active scenario. */
const hurdleGap = (e) => {
  if (e.netF <= 0) return 'drop does not cover fees — short ' + fmtUsd(-e.netF);
  const parts = [];
  if (e.netB <= 0) parts.push('misses 4% cash carry by ' + fmtUsd(-e.netB));
  if (e.nph < 25) parts.push('misses $25/h by ' + fmtUsd(25 - e.nph) + '/h');
  return parts.join(' · ');
};
const marginalsPanel = () => {
  if (!state.focus || state.tab !== 'pre' || state.sort !== 'netph') return null;
  const pool = filteredRows('all').map((r) => ({ r, e: econOf(r) })).filter((x) => x.e.v !== 'FARM')
    .sort((a, b) => b.e.nph - a.e.nph || a.r.rank - b.r.rank).slice(0, 4);
  if (!pool.length) return null;
  return el('section', { class: 'panel marg-panel' },
    el('div', { class: 'panel-head tight' },
      el('div', null, el('h2', { text: 'Closest marginals — next behind FARM' }),
        el('p', { text: 'Highest net/hour among the misses; the last column names the hurdle each fails.' }))),
    el('div', { class: 'table-wrap' }, el('table', null,
      el('thead', null, el('tr', null, [th('rank'), th('protocol'), th('implied EV', 1), th('net after fees', 1), th('net/hour', 1), th('hurdle failed')])),
      el('tbody', null, pool.map(({ r, e }) => el('tr', {
        tabindex: '0', onclick: () => openDetail(r.slug), onkeydown: openKeys(r.slug) },
        tdn('#' + r.rank), el('td', { class: 'proto' }, el('b', { text: r.name }), t(categoryOf(r))),
        tdn(fmtUsd(r.implied_value_usd)), tdn(fmtUsd(e.netF)), tdn(fmtUsd(e.nph) + '/h'),
        el('td', { class: 'hurdle', text: hurdleGap(e) })))))));
};

const livePanel = () => {
  const body = el('tbody');
  DATA.live.forEach((row) => body.appendChild(el('tr', null,
    el('td', { class: 'proto' }, el('b', { text: row.name }), t(categoryOf(row) + ' · ' + chainLabel(row))),
    tdn(fmtUsd(row.tvl_usd)),
    tdn(fmtPct(row.change_7d), row.change_7d >= 0 ? 'pos' : 'neg'),
    tdn(fmtUsd(row.mcap_usd)),
    tdn(row.ratio === null ? 'n/a' : row.ratio.toFixed(2) + '×'),
    el('td', null, el('span', { class: 'badge', text: row.evidence_group })),
    el('td', null, el('span', { class: 'chip tested', text: 'already trades' })))));
  return secPanel('Live-token evidence set',
    'Recorded-token rows supply the size curve and odds patterns; never ranked as upcoming launches.',
    el('div', { class: 'table-wrap' }, el('table', null,
      el('thead', null, el('tr', null, ['Protocol', 'TVL', '7d TVL', 'Market cap', 'Cap/TVL', 'Peer group', 'Status'].map((h) => el('th', { scope: 'col', text: h })))),
      body)));
};

const emptyPanel = () => el('section', { class: 'panel empty' },
  el('h2', { text: 'No protocol matches this filter' }),
  el('p', { text: 'Clear the search or filters.' }),
  el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: () => { state.q = ''; state.category = 'all'; state.chain = 'all'; state.verdict = 'all'; writeHash(); renderMain(); } }));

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

const detailStat = (label, value) => el('div', { class: 'detail-stat' }, t(label), el('b', { text: value }));

const valueBand = (row) => {
  const lo = Math.max(row.value_p10_usd, 1), hi = Math.max(row.value_p90_usd, lo + 1);
  const innerLo = Math.max(row.value_p25_usd, 1), innerHi = Math.max(row.value_p75_usd, innerLo + 1);
  const logLo = Math.log(lo), logHi = Math.log(hi);
  const frac = (v) => Math.max(0.01, Math.min(0.99, (Math.log(Math.max(v, 1)) - logLo) / (logHi - logLo)));
  return el('div', { class: 'range-band' },
    el('div', { class: 'range-track' },
      el('i', { class: 'range-fill', style: 'left:' + (frac(innerLo) * 100).toFixed(1) + '%;width:' + ((frac(innerHi) - frac(innerLo)) * 100).toFixed(1) + '%' }),
      el('i', { class: 'range-dot', style: 'left:' + (frac(row.launch_value_usd) * 100).toFixed(1) + '%' })),
    el('div', { class: 'range-ends' },
      t('p10 ' + fmtUsd(lo)), el('b', { text: 'launch ' + fmtUsd(row.launch_value_usd) }), t('p90 ' + fmtUsd(hi))));
};

/* How the figure is made: actual fitted intercept/slope/offsets, each multiplier with its running value. */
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
  return el('div', { class: 'cascade' }, rows.map((r) =>
    el('div', { class: 'casc-row' }, t(r[0]), el('span', { class: 'casc-mid', text: r[1] }), el('b', { class: 'num', text: r[2] }))));
};

/* The size curve drawn honestly: log TVL vs log market cap for every priced comp the model kept,
   the fitted line with its widened p10–p90 residual band, and this row's TVL and if-launch value. */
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
  const svg = svgEl('svg', { class: 'chart', viewBox: '0 0 ' + W + ' ' + H, role: 'img',
    'aria-label': 'log TVL vs log market cap for the priced comparables, the fitted size curve and this protocol' });
  const pt = (x, y) => f1(X(x)) + ',' + f1(Y(y));
  // widened residual band around the fitted line (the same quantiles the launch band prints)
  svg.appendChild(svgEl('polygon', { fill: 'rgba(14,122,91,.12)',
    points: pt(x0, lineY(x0) + q.q10) + ' ' + pt(x1, lineY(x1) + q.q10) + ' ' + pt(x1, lineY(x1) + q.q90) + ' ' + pt(x0, lineY(x0) + q.q90) }));
  pts.forEach((p) => svg.appendChild(svgEl('circle', {
    cx: f1(X(p.x)), cy: f1(Y(p.y)), r: p.same ? 3 : 2.2, fill: p.same ? '#2b5f96' : 'rgba(29,42,58,.35)' })));
  svg.appendChild(svgEl('line', { x1: f1(X(x0)), y1: f1(Y(lineY(x0))), x2: f1(X(x1)), y2: f1(Y(lineY(x1))), stroke: '#0e7a5b', 'stroke-width': 2 }));
  // this protocol: dashed guide from its TVL up to the if-launch value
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
  return el('div', null, svg,
    el('p', { class: 'note', text: 'log–log · ' + pts.length + ' priced comps (blue = same group) · line = fitted size curve · band = widened p10–p90 residuals · ring = ' + row.name }));
};

/* Nearest priced peers: same exact category first, then closest by log TVL — from computed comps only. */
const peersTable = (row) => {
  const g = (DATA.groups || []).filter((x) => x.group === row.evidence_group)[0];
  if (!g || !g.examples.length) return el('p', { class: 'note', text: 'No same-group comparables in the clean comp set; this row rides the global size curve plus recentred offsets.' });
  const peers = g.examples.slice().sort((a, b) =>
    ((a.category === row.category ? 0 : 1) - (b.category === row.category ? 0 : 1))
    || Math.abs(Math.log10(a.tvl_usd / row.tvl_usd)) - Math.abs(Math.log10(b.tvl_usd / row.tvl_usd))
    || (a.slug < b.slug ? -1 : 1)).slice(0, 5);
  return el('div', { class: 'table-wrap' }, el('table', { class: 'mini' },
    el('thead', null, el('tr', null, [th('token'), th('cap/TVL', 1), th('held-out', 1), th('miss', 1)])),
    el('tbody', null, peers.map((c) => el('tr', null,
      el('td', null, el('b', { text: c.name }), el('div', { class: 'dim', text: (c.category || '(none)') + ' · ' + fmtUsd(c.tvl_usd) + '→' + fmtUsd(c.mcap_usd) })),
      tdn(c.ratio.toFixed(2) + '×'), tdn(fmtUsd(c.loo_cap_usd)), tdn(c.loo_miss.toFixed(2) + '×'))))));
};

const econPanel = (row) => {
  const e = econOf(row);
  return el('div', null,
    el('div', { class: 'econ-grid' },
      detailStat('Scenario capital', fmtUsd(e.cap)),
      detailStat('Drop ' + state.share + '% modelled', fmtUsd(e.gross)),
      detailStat('Fees ' + state.weeks + 'w + exit', fmtUsd(e.fees)),
      detailStat('Net after fees', fmtUsd(e.netF)),
      detailStat('4% cash bench', fmtUsd(e.bench)),
      detailStat('Net vs 4% bench', fmtUsd(e.netB)),
      detailStat('Hands-on hours', e.hours.toFixed(2) + 'h'),
      detailStat('Net / hour', fmtUsd(e.nph)),
      el('div', { class: 'detail-stat' }, t('Verdict'), el('b', { class: 'verdict ' + vCls(e.v), text: e.v }))),
    el('p', { class: 'note', text: 'Capital = min(plan cap, 0.02% TVL). FARM needs net above 4% cash AND ≥$25/h; MARGINAL clears fees but misses a hurdle.' }));
};

/* Sensitivity: net after the cash benchmark at the active horizon — rows are drop shares,
   columns deposits (still capped at 0.02% of TVL). Highlighted cell = active scenario. */
const sensitivity = (row) => {
  const shares = [3, 5, 8, 10, 15], caps = [1000, 3000, 10000, 30000];
  const cell = (s, c) => {
    const e = econOf(row, c, s, state.weeks);
    return el('td', { class: 'num sens-cell' + (s === state.share && c === state.cap ? ' active' : '') },
      el('span', { class: e.netB > 0 ? 'pos' : 'neg', text: fmtUsd(e.netB) }));
  };
  return el('div', { class: 'table-wrap' },
    el('table', { class: 'mini' },
      el('thead', null, el('tr', null, th('drop \\ deposit'), caps.map((c) => th('$' + (c / 1000) + 'K', 1)))),
      el('tbody', null, shares.map((s) => el('tr', null, el('td', { text: s + '%' }), caps.map((c) => cell(s, c)))))));
};

/* Break-even: the minimum drop share, and the minimum token odds at the active share, that still
   clear the FARM hurdles (net > 4% benchmark AND ≥$25/h) at the active deposit and horizon. */
const breakEven = (row) => {
  const cap = Math.min(state.cap, row.tvl_usd * 0.0002);
  const c = cap / (row.tvl_usd + cap);
  const fees = (state.weeks + 2) * (row.tx_fee_usd ?? 1);
  const hours = 0.75 + (state.weeks * 10) / 60;
  const hurdle = Math.max(fees + cap * 0.04 * (state.weeks / 52), fees + 25 * hours);
  const shareNeed = hurdle / (row.implied_value_usd * c);
  const oddsNeed = hurdle / ((state.share / 100) * row.launch_value_usd * c);
  const shareTxt = shareNeed > 1 ? 'no drop share below 100% clears FARM here' : 'clears FARM at drop share ≥' + (shareNeed * 100).toFixed(1) + '%';
  const oddsTxt = oddsNeed > 1 ? 'no odds ≤100% at ' + state.share + '% share' : 'or odds ≥' + (oddsNeed * 100).toFixed(1) + '% at ' + state.share + '% share';
  return el('p', { class: 'note breakeven', text: 'Break-even — ' + shareTxt + '; ' + oddsTxt + '.' });
};

const exitTrigger = (row) => {
  const pct = EV ? EV.exit_weekly_drop_pct : 0;
  return el('p', { class: 'note', text: 'Exit trigger — stop adding if 7d TVL prints the 5th-percentile snapshot drop (' + pct.toFixed(2) + '%), i.e. below ' + fmtUsd(row.tvl_usd * (1 + pct / 100)) + ' on ' + fmtUsd(row.tvl_usd) + ' today; a review level, not a prediction.' });
};

const stepParts = (step) => {
  const costAt = step.indexOf(' Cost: ');
  if (costAt < 0) return { action: step, cost: '', time: '' };
  const meta = step.slice(costAt + 7);
  const timeAt = meta.lastIndexOf(' Time: ');
  if (timeAt < 0) return { action: step.slice(0, costAt), cost: meta.replace(/\.$/, ''), time: '' };
  return { action: step.slice(0, costAt), cost: meta.slice(0, timeAt).replace(/\.$/, ''), time: meta.slice(timeAt + 7).replace(/\.$/, '') };
};

const dSec = (span, title, ...kids) => el('section', { class: 'd-sec', style: 'grid-column:span ' + span },
  el('h3', { text: title }), kids);

const detailContent = (row) => {
  const e = econOf(row);
  return el('div', { class: 'detail-inner' },
    el('div', { class: 'detail-top' },
      el('div', null,
        el('span', { class: 'eyebrow', text: 'rank #' + row.rank + (row.rank_p10 !== row.rank_p90 ? ' (boot ' + row.rank_p10 + '–' + row.rank_p90 + ')' : '') + ' · ' + row.evidence_group + (row.on_watchlist ? ' · watchlist' : ' · off-list') }),
        el('h2', { text: row.name }),
        el('p', { text: categoryOf(row) + ' on ' + chainLabel(row) })),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close detail', text: '×', onclick: () => document.getElementById('detail-dialog').close() })),
    el('div', { class: 'detail-grid' },
      detailStat('If-launch value', fmtUsd(row.launch_value_usd)),
      detailStat('Token-record odds', fmtOdds(row.token_odds)),
      detailStat('Implied expected value', fmtUsd(row.implied_value_usd)),
      detailStat('Launch band p25–p75', fmtUsd(row.value_p25_usd) + '–' + fmtUsd(row.value_p75_usd)),
      detailStat('TVL', fmtUsd(row.tvl_usd)),
      detailStat('7d TVL · age', fmtPct(row.change_7d) + ' · ' + fmtAge(row.age_days))),
    el('div', { class: 'd-main' },
      dSec(4, 'How the figure is made',
        cascade(row),
        el('p', { class: 'note', text: 'Each line shows its multiplier and running value. Growth and age are tested but price nothing — they feed odds only.' }),
        el('h3', { text: 'Launch value band', style: 'margin-top:8px' }), valueBand(row)),
      dSec(4, 'Scenario economics · live',
        econPanel(row),
        el('h3', { text: 'Sensitivity · net after 4% cash', style: 'margin-top:8px' }),
        sensitivity(row),
        breakEven(row), exitTrigger(row)),
      dSec(4, 'On the size curve',
        sizeCurveChart(row),
        el('h3', { text: 'Nearest priced peers', style: 'margin-top:8px' }),
        peersTable(row),
        el('p', { class: 'note', text: 'Same group, same category first, closest by log TVL. Held-out cap is the model\'s prediction for a comp it never saw — and the fold it missed by.' }))),
    el('section', { class: 'd-sec plan-wide' },
      el('div', { class: 'plan-head' },
        el('h3', { text: 'Farm plan · ' + row.farm_steps.length + ' steps' }),
        el('div', { class: 'plan-chips' },
          el('span', { class: 'plan-chip', text: '≈' + fmtUsd(e.cap) + ' capital' }),
          el('span', { class: 'plan-chip', text: state.weeks + '-week window' }),
          el('span', { class: 'plan-chip', text: '~$' + row.tx_fee_usd + '/tx on ' + firstChain(row) }))),
      el('div', { class: 'steps-scroll' }, el('ol', { class: 'steps' }, row.farm_steps.map((step) => {
        const split = stepParts(step);
        return el('li', null, el('p', { text: split.action }),
          split.cost || split.time ? el('div', { class: 'step-meta' },
            split.cost ? el('span', { class: 'step-chip' }, el('b', { text: 'cost' }), text(split.cost)) : null,
            split.time ? el('span', { class: 'step-chip' }, el('b', { text: 'time' }), text(split.time)) : null) : null);
      })))));
};

// ---- render

const renderMain = () => {
  root.textContent = '';
  root.appendChild(topbar());
  if (!state.focus) {
    const kpis = kpiRow();
    if (kpis) root.appendChild(kpis);
    const acct = accountingPanel();
    if (acct) root.appendChild(acct);
    root.appendChild(integrityStrip());
    if (EV) root.appendChild(el('div', { class: 'vgrid' }, valueTermsPanel(), oddsTermsPanel(), honestyPanel()));
  }
  root.appendChild(controls());
  root.appendChild(state.tab === 'pre' ? boardPanel() : livePanel());
  const marg = marginalsPanel();
  if (marg) root.appendChild(marg);
  if (state.selected && state.tab === 'pre') {
    const row = DATA.rows.filter((r) => r.slug === state.selected)[0];
    if (row) setTimeout(() => openDetail(row.slug), 0);
  }
};

readHash();
renderMain();
})();
