/* Token launch radar — quant console. Reads window.RADAR (board rows) and window.RADAR_EVIDENCE
   (fitted coefficients, term-by-term validation, band honesty and universe accounting), recomputes
   the board's integrity checks locally, and renders everything offline: filters, sorting, search,
   live-token evidence, radar map and a detail dialog with the row's economics and full farm plan. */
(function () {
  'use strict';

  var DATA = window.RADAR;
  var EV = window.RADAR_EVIDENCE || null;
  var root = document.getElementById('board');
  if (!DATA || !root) return;

  var state = { q: '', category: 'all', chain: 'all', verdict: 'all', tab: 'pre', sort: 'rank', dir: 1, selected: null };
  var money = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
  var isApple = /Mac|iPhone|iPad|iPod/.test((navigator.platform || '') + ' ' + (navigator.userAgent || ''));
  var searchHint = isApple ? '⌘K' : 'Ctrl K';

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    var sign = n < 0 ? '-' : '';
    var a = Math.abs(n);
    if (a >= 1e9) return sign + '$' + (a / 1e9).toFixed(a >= 1e10 ? 0 : 2) + 'B';
    if (a >= 1e6) return sign + '$' + (a / 1e6).toFixed(a >= 1e8 ? 0 : 1) + 'M';
    if (a >= 1e3) return sign + '$' + (a / 1e3).toFixed(a >= 1e5 ? 0 : 1) + 'K';
    if (a < 100) return sign + '$' + a.toFixed(2);
    return sign + '$' + money.format(a);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return '—';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.round(days) + 'd';
  }
  function fmtOdds(p) { return (p * 100).toFixed(0) + '%'; }
  function fmtX(n) { return n === null || n === undefined ? '—' : n.toFixed(2) + '×'; }
  function text(n) { return document.createTextNode(n); }
  function el(tag, attrs) {
    var node = document.createElement(tag);
    attrs = attrs || {};
    Object.keys(attrs).forEach(function (key) {
      var value = attrs[key];
      if (value === null || value === undefined) return;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key.slice(0, 2) === 'on') node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value);
    });
    for (var i = 2; i < arguments.length; i++) append(node, arguments[i]);
    return node;
  }
  function append(node, child) {
    if (child === null || child === undefined) return;
    if (Array.isArray(child)) child.forEach(function (c) { append(node, c); });
    else if (typeof child === 'string' || typeof child === 'number') node.appendChild(text(String(child)));
    else node.appendChild(child);
  }
  function svgEl(tag, attrs) {
    var node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.keys(attrs || {}).forEach(function (key) { node.setAttribute(key, attrs[key]); });
    for (var i = 2; i < arguments.length; i++) append(node, arguments[i]);
    return node;
  }
  function categoryOf(row) { return row.category || 'Other'; }
  function chainLabel(row) { return row.chains && row.chains.length ? row.chains.join(', ') : 'unlisted chain'; }
  function firstChain(row) { return row.chains && row.chains.length ? row.chains[0] : 'unlisted'; }

  /* The same FNV-1a checksum the pipeline stores in evidence, recomputed from board rows. */
  function boardChecksum(rows) {
    var h = 0x811c9dc5;
    var s = rows.map(function (r) { return r.slug + ':' + r.implied_value_usd; }).join('|');
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  function readHash() {
    var params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('verdict')) state.verdict = params.get('verdict');
    if (params.get('tab')) state.tab = params.get('tab');
    if (params.get('p')) state.selected = params.get('p');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.verdict !== 'all') params.set('verdict', state.verdict);
    if (state.tab !== 'pre') params.set('tab', state.tab);
    if (state.selected) params.set('p', state.selected);
    var encoded = params.toString();
    window.history.replaceState(null, '', encoded ? '#' + encoded : window.location.pathname + window.location.search);
  }

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (row) {
      if (state.category !== 'all' && categoryOf(row) !== state.category) return false;
      if (state.chain !== 'all' && (row.chains || []).indexOf(state.chain) < 0) return false;
      if (state.verdict !== 'all' && row.verdict !== state.verdict) return false;
      if (!q) return true;
      var hay = [row.name, row.slug, categoryOf(row), chainLabel(row), row.evidence_group, row.verdict, row.on_watchlist ? 'watchlist' : 'off-list'].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sorted(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'odds') { av = a.token_odds; bv = b.token_odds; }
      else if (key === 'launch') { av = a.launch_value_usd; bv = b.launch_value_usd; }
      else if (key === 'implied') { av = a.implied_value_usd; bv = b.implied_value_usd; }
      else if (key === 'netph') { av = a.net_per_hour_usd; bv = b.net_per_hour_usd; }
      else { av = a.rank; bv = b.rank; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }
  function unique(values) {
    return Array.from(new Set(values)).sort(function (a, b) { return a.localeCompare(b); });
  }

  // ---------------------------------------------------------------- header blocks

  function topbar() {
    return el('div', { class: 'topbar' },
      el('div', { class: 'brand' }, el('span', { class: 'signal' }), el('span', { text: 'Token radar · quant console' })),
      el('div', { class: 'meta' },
        el('span', { text: 'snapshot ' + DATA.as_of }),
        el('span', { text: DATA.model_version }),
        el('span', { text: 'local-only · no network' })
      )
    );
  }

  function formulaBar() {
    return el('div', { class: 'formula-bar' },
      el('span', { class: 'fx', text: 'launch value = 10^(β₀ + β₁·log₁₀TVL + shrunk family/category evidence)  ·  implied = launch value × token-record odds'}),
      el('span', { class: 'fx dim', text: 'odds = resemblance to token-recorded protocols — evidence weight, never a launch forecast' })
    );
  }

  function kpi(label, value, sub) {
    return el('div', { class: 'kpi' },
      el('span', { class: 'kpi-label', text: label }),
      el('b', { class: 'kpi-value', text: value }),
      sub ? el('small', { class: 'kpi-sub', text: sub }) : null
    );
  }

  function lastKeptOddsTerm() {
    if (!EV) return null;
    var kept = EV.odds_terms.filter(function (t) { return t.kept; });
    return kept.length ? kept[kept.length - 1] : null;
  }

  function kpiRow() {
    if (!EV) return null;
    var finalValue = EV.value_terms.filter(function (t) { return t.term === 'category'; })[0];
    var flat = EV.value_terms[0];
    var odds = lastKeptOddsTerm();
    var valueKept = EV.value_terms.filter(function (t) { return t.kept; }).length;
    var oddsKept = EV.odds_terms.filter(function (t) { return t.kept && t.term !== 'base'; }).length;
    var v = EV.verdicts;
    return el('div', { class: 'kpis' },
      kpi('walk-forward miss', finalValue ? fmtX(finalValue.wf_miss) : '—',
        'vs ' + (flat ? fmtX(flat.wf_miss) : '—') + ' flat 0.25× TVL'),
      kpi('range honesty', Math.round(EV.honesty.cov25_75 * 100) + '% / ' + Math.round(EV.honesty.cov10_90 * 100) + '%',
        'measured coverage of 50% / 80% bands · ' + EV.honesty.rolling_points + ' rolling origins'),
      kpi('token-record odds', odds ? 'Brier ' + odds.wf_brier.toFixed(3) : '—',
        odds ? 'walk-forward AUC ' + odds.wf_auc.toFixed(3) : ''),
      kpi('terms survived', valueKept + '/6 value · ' + oddsKept + '/5 odds',
        'every term earns its place on held-out data'),
      kpi('farm verdicts', v.farm + ' / ' + v.marginal + ' / ' + v.skip,
        'FARM ≥ $25/h · MARGINAL net>0 · SKIP'),
      kpi('watchlist', EV.integrity.watchlist_covered + '/' + EV.integrity.watchlist_size,
        'every flagged protocol ranked')
    );
  }

  // ---------------------------------------------------------------- accounting panel

  function segment(widthPct, cls, title) {
    return el('i', { class: 'seg ' + cls, style: 'width:' + widthPct + '%', title: title });
  }

  function accountingPanel() {
    if (!EV) return null;
    var a = EV.accounting;
    var total = a.total_rows;
    var pct = function (n) { return (n / total * 100).toFixed(2); };
    var otherRecorded = a.token_recorded - a.comps_used;
    var bar = el('div', { class: 'accts-bar' },
      segment(pct(a.ranked_watchlist), 's-wl', 'watchlist ' + a.ranked_watchlist),
      segment(pct(a.ranked_off_floor), 's-off', 'off-list ≥ floor ' + a.ranked_off_floor),
      segment(pct(a.ranked_below_floor), 's-early', 'below floor ' + a.ranked_below_floor),
      segment(pct(a.comps_used), 's-comp', 'usable comps ' + a.comps_used),
      segment(pct(otherRecorded), 's-rec', 'token records not usable ' + otherRecorded),
      segment(pct(a.aside_bridge), 's-bridge', 'bridges ' + a.aside_bridge),
      segment(pct(a.aside_liquid_staking), 's-lst', 'liquid staking ' + a.aside_liquid_staking),
      segment(pct(a.aside_exchange), 's-cex', 'exchange ' + a.aside_exchange),
      segment(pct(a.aside_versioned_wrapped), 's-ver', 'versioned/wrapped ' + a.aside_versioned_wrapped)
    );
    function group(titleText, totalText, parts) {
      return el('div', { class: 'acct-group' },
        el('div', { class: 'acct-head' }, el('b', { text: totalText }), el('span', { text: titleText })),
        el('ul', null, parts.map(function (p) {
          return el('li', null, el('i', { class: 'dot ' + p[2] }), el('span', { class: 'acct-name', text: p[0] }), el('b', { text: String(p[1]) }));
        }))
      );
    }
    return el('section', { class: 'panel acct-panel' },
      el('div', { class: 'panel-head tight' },
        el('h2', { text: 'Universe accounting · ' + total + ' snapshot rows' }),
        el('span', { class: 'dim', text: 'every row lands in exactly one bucket; counts computed at build time' })
      ),
      bar,
      el('div', { class: 'acct-grid' },
        group('ranked independent pre-token', String(a.ranked_independent), [
          ['watchlist', a.ranked_watchlist, 's-wl'],
          ['off-list ≥ $' + Math.round(EV.accounting ? (DATA.floor_usd / 1e6) : 50) + 'M floor', a.ranked_off_floor, 's-off'],
          ['below floor', a.ranked_below_floor, 's-early']
        ]),
        group('token-recorded', String(a.token_recorded), [
          ['usable value comps', a.comps_used, 's-comp'],
          ['positive cap, non-independent form', a.comps_excluded_form, 's-rec'],
          ['extreme cap/TVL ratio', a.comps_extreme_ratio, 's-rec'],
          ['no positive cap recorded', a.recorded_no_positive_cap, 's-rec']
        ]),
        group('set aside (tokenless, not independent)', String(a.set_aside), [
          ['liquid staking / restaking', a.aside_liquid_staking, 's-lst'],
          ['bridges', a.aside_bridge, 's-bridge'],
          ['exchange products', a.aside_exchange, 's-cex'],
          ['versioned / wrapped', a.aside_versioned_wrapped, 's-ver']
        ])
      )
    );
  }

  // ---------------------------------------------------------------- integrity strip

  function integrityStrip() {
    var rows = DATA.rows;
    var slugs = new Set();
    var monotonic = true;
    var nonIncreasing = true;
    var wl = 0;
    rows.forEach(function (r, i) {
      slugs.add(r.slug);
      if (r.rank !== i + 1) monotonic = false;
      if (i > 0 && r.implied_value_usd > rows[i - 1].implied_value_usd) nonIncreasing = false;
      if (r.on_watchlist) wl++;
    });
    var checksum = boardChecksum(rows);
    var stored = EV && EV.integrity ? EV.integrity.checksum : null;
    var ok = function (cond, label) {
      return el('span', { class: 'check ' + (cond ? 'ok' : 'bad'), text: (cond ? '✓ ' : '✗ ') + label });
    };
    return el('div', { class: 'integrity' },
      ok(monotonic, 'ranks 1…' + rows.length + ' recomputed'),
      ok(slugs.size === rows.length, slugs.size + ' unique slugs'),
      ok(nonIncreasing, 'implied value non-increasing'),
      ok(wl === DATA.watchlist_size, 'watchlist ' + wl + '/' + DATA.watchlist_size),
      ok(stored === null || stored === checksum, 'checksum ' + checksum + (stored !== null && stored !== checksum ? ' ≠ ' + stored : '')),
      el('span', { class: 'check ok', text: '✓ all data inline · zero network' })
    );
  }

  // ---------------------------------------------------------------- validation panels

  function statusChip(kept, improved) {
    if (kept) return el('span', { class: 'chip kept', text: 'retained' });
    return el('span', { class: 'chip tested', text: improved ? 'tested · helped' : 'tested · not kept' });
  }

  function valueTermsPanel() {
    if (!EV) return null;
    var head = el('tr', null,
      el('th', { text: 'value term' }), el('th', { class: 'num', text: 'fold RMSE ×2' }),
      el('th', { class: 'num', text: 'LOO miss' }), el('th', { class: 'num', text: 'WF miss' }),
      el('th', { class: 'num', text: 'WF RMSE' }), el('th', { text: 'status' }));
    var body = EV.value_terms.map(function (t) {
      return el('tr', { class: t.kept ? 'kept-row' : '' },
        el('td', { text: t.label }),
        el('td', { class: 'num', text: t.fold_rmse[0].toFixed(2) + ' / ' + t.fold_rmse[1].toFixed(2) }),
        el('td', { class: 'num', text: fmtX(t.loo_miss) }),
        el('td', { class: 'num', text: fmtX(t.wf_miss) }),
        el('td', { class: 'num', text: t.wf_rmse.toFixed(3) }),
        el('td', null, statusChip(t.kept, t.improved)));
    });
    return el('section', { class: 'panel vpanel' },
      el('div', { class: 'panel-head tight' }, el('h2', { text: 'If-launch value terms' }),
        el('span', { class: 'dim', text: EV.value_model.comps + ' comps · slug-parity folds · LOO · rolling origin' })),
      el('div', { class: 'table-wrap slim' }, el('table', { class: 'mini' }, el('thead', null, head), el('tbody', null, body))),
      el('p', { class: 'vp-note', text: 'β₀=' + EV.value_model.intercept.toFixed(3) + ' β₁=' + EV.value_model.tvl_slope.toFixed(3) + ' · Huber cutoff ' + EV.value_model.huber_cutoff.toFixed(2) + ' · family prior n+32, category n+128 · growth & age enter via the odds model' })
    );
  }

  function oddsTermsPanel() {
    if (!EV) return null;
    var head = el('tr', null,
      el('th', { text: 'odds term' }), el('th', { class: 'num', text: 'fold Brier ×2' }),
      el('th', { class: 'num', text: 'fold AUC ×2' }), el('th', { class: 'num', text: 'WF Brier' }),
      el('th', { class: 'num', text: 'WF AUC' }), el('th', { text: 'status' }));
    var body = EV.odds_terms.map(function (t) {
      return el('tr', { class: t.kept ? 'kept-row' : '' },
        el('td', { text: t.label }),
        el('td', { class: 'num', text: t.fold_brier[0].toFixed(3) + ' / ' + t.fold_brier[1].toFixed(3) }),
        el('td', { class: 'num', text: t.fold_auc[0].toFixed(2) + ' / ' + t.fold_auc[1].toFixed(2) }),
        el('td', { class: 'num', text: t.wf_brier.toFixed(3) }),
        el('td', { class: 'num', text: t.wf_auc.toFixed(3) }),
        el('td', null, t.term === 'base' ? el('span', { class: 'chip tested', text: 'reference' }) : statusChip(t.kept, t.improved)));
    });
    return el('section', { class: 'panel vpanel' },
      el('div', { class: 'panel-head tight' }, el('h2', { text: 'Token-record odds terms' }),
        el('span', { class: 'dim', text: EV.odds_model.population + ' rows · ' + EV.odds_model.positives + ' positives · base ' + EV.odds_model.base_rate.toFixed(2) })),
      el('div', { class: 'table-wrap slim' }, el('table', { class: 'mini' }, el('thead', null, head), el('tbody', null, body))),
      el('p', { class: 'vp-note', text: 'ridge λ=' + EV.odds_model.lambda + ' · IRLS Newton · chronological 60/40 walk-forward · incidence weight, not a forecast' })
    );
  }

  function honestyPanel() {
    if (!EV) return null;
    var q = EV.value_model.residual_quantiles;
    var rows = [
      ['q25–q75 band', 'nominal 50%', EV.honesty.cov25_75],
      ['q10–q90 band', 'nominal 80%', EV.honesty.cov10_90]
    ];
    var head = el('tr', null, el('th', { text: 'band' }), el('th', { class: 'num', text: 'target' }), el('th', { class: 'num', text: 'measured' }), el('th', { class: 'num', text: 'gap' }));
    var body = rows.map(function (r) {
      var measured = r[2];
      var nominal = r[0] === 'q25–q75 band' ? 0.5 : 0.8;
      var gap = measured - nominal;
      return el('tr', null,
        el('td', { text: r[0] }),
        el('td', { class: 'num', text: r[1] }),
        el('td', { class: 'num', text: Math.round(measured * 100) + '%' }),
        el('td', { class: 'num ' + (gap >= -0.05 ? 'pos' : 'neg'), text: (gap >= 0 ? '+' : '') + Math.round(gap * 100) + 'pt' }));
    });
    return el('section', { class: 'panel vpanel' },
      el('div', { class: 'panel-head tight' }, el('h2', { text: 'Range honesty' }),
        el('span', { class: 'dim', text: 'one-step-ahead coverage on ' + EV.honesty.rolling_points + ' rolling origins' })),
      el('div', { class: 'table-wrap slim' }, el('table', { class: 'mini' }, el('thead', null, head), el('tbody', null, body))),
      el('p', { class: 'vp-note', text: 'residual quantiles widened ×' + EV.honesty.widen + ' around the median: q10 ' + q.q10.toFixed(2) + ' · q25 ' + q.q25.toFixed(2) + ' · q50 ' + q.q50.toFixed(2) + ' · q75 ' + q.q75.toFixed(2) + ' · q90 ' + q.q90.toFixed(2) + ' · ranks bootstrapped ×' + EV.bootstrap.iterations + ' (LCG seed ' + EV.bootstrap.seed.toString(16) + ')' })
    );
  }

  function validationGrid() {
    if (!EV) return null;
    return el('div', { class: 'vgrid' }, valueTermsPanel(), oddsTermsPanel(), honestyPanel());
  }

  // ---------------------------------------------------------------- controls + board

  function controls() {
    var categories = unique(DATA.rows.map(categoryOf));
    var chains = unique(DATA.rows.reduce(function (all, row) { return all.concat(row.chains || []); }, []));
    var search = el('input', { type: 'search', id: 'q', value: state.q, placeholder: 'Search protocol, chain, group, verdict…', 'aria-label': 'Search protocols', 'aria-keyshortcuts': 'Control+K Meta+K', title: 'Focus search with ' + searchHint });
    search.addEventListener('input', function () {
      state.q = search.value;
      writeHash();
      var caret = search.value.length;
      renderMain();
      var next = document.getElementById('q');
      if (next) {
        next.focus();
        next.setSelectionRange(caret, caret);
      }
    });
    var cat = selectControl('category', 'All categories', categories, state.category);
    var chain = selectControl('chain', 'All chains', chains, state.chain);
    var verdict = selectControl('verdict', 'All verdicts', ['FARM', 'MARGINAL', 'SKIP'], state.verdict);
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }),
        el('div', { class: 'search-wrap' }, search, el('kbd', { class: 'search-hint', 'aria-hidden': 'true', text: searchHint }))),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), cat),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chain),
      el('div', { class: 'field' }, el('label', { for: 'verdict', text: 'Verdict' }), verdict),
      el('div', { class: 'field' }, el('span', { text: 'Token status' }), el('div', { class: 'tabs' },
        tabButton('pre', 'Pre-token board'),
        tabButton('live', 'Live-token evidence')
      )),
      el('span', { class: 'result-count', text: state.tab === 'pre' ? filteredRows().length + ' / ' + DATA.rows.length + ' rows' : DATA.live.length + ' live rows' })
    );
  }
  function selectControl(id, allLabel, values, current) {
    var select = el('select', { id: id, 'aria-label': allLabel }, el('option', { value: 'all', text: allLabel, selected: current === 'all' ? 'selected' : null }), values.map(function (value) {
      return el('option', { value: value, text: value, selected: value === current ? 'selected' : null });
    }));
    select.addEventListener('change', function () {
      state[id] = select.value;
      writeHash();
      renderMain();
    });
    return select;
  }
  function tabButton(id, label) {
    return el('button', { type: 'button', text: label, 'aria-pressed': state.tab === id ? 'true' : 'false', onclick: function () { state.tab = id; writeHash(); renderMain(); } });
  }

  function sortHeader(key, label) {
    var mark = state.sort === key ? (state.dir > 0 ? ' ↑' : ' ↓') : '';
    return el('th', { scope: 'col' }, el('button', { type: 'button', text: label + mark, onclick: function () {
      if (state.sort === key) state.dir = -state.dir;
      else { state.sort = key; state.dir = key === 'name' || key === 'rank' ? 1 : -1; }
      renderMain();
    } }));
  }

  function oddsCell(row) {
    return el('td', { class: 'num odds-cell' },
      el('b', { text: fmtOdds(row.token_odds) }),
      el('div', { class: 'mini-bar' }, el('i', { style: 'width:' + Math.max(3, Math.round(row.token_odds * 100)) + '%' }))
    );
  }

  function impliedCell(row, maxImplied) {
    var lo = Math.max(row.value_p25_usd * row.token_odds, 1);
    var hi = Math.max(row.value_p75_usd * row.token_odds, lo + 1);
    var width = Math.max(3, Math.round(row.implied_value_usd / maxImplied * 100));
    return el('td', { class: 'value-cell' },
      el('b', { text: fmtUsd(row.implied_value_usd) }),
      el('div', { class: 'value-bar' }, el('i', { style: 'width:' + width + '%' })),
      el('small', { class: 'range', text: 'implied p25–p75 ' + fmtUsd(lo) + '–' + fmtUsd(hi) })
    );
  }

  function verdictCell(row) {
    var cls = row.verdict === 'FARM' ? 'v-farm' : row.verdict === 'MARGINAL' ? 'v-marginal' : 'v-skip';
    return el('td', { class: 'verdict-cell' },
      el('span', { class: 'verdict ' + cls, text: row.verdict }),
      el('small', { text: 'net ' + fmtUsd(row.net_reward_usd) + ' · ' + fmtUsd(row.net_per_hour_usd) + '/h' })
    );
  }

  function boardPanel() {
    var rows = sorted(filteredRows());
    if (!rows.length) return emptyPanel();
    var maxImplied = rows.reduce(function (m, row) { return Math.max(m, row.implied_value_usd); }, 1);
    var body = el('tbody');
    rows.forEach(function (row) {
      var growthClass = row.change_7d === null ? 'nullish' : row.change_7d >= 0 ? 'pos' : 'neg';
      var rangeText = row.rank_p10 === row.rank_p90 ? '' : row.rank_p10 + '–' + row.rank_p90;
      body.appendChild(el('tr', {
        'data-selected': state.selected === row.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(row.slug); },
        onkeydown: function (event) { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openDetail(row.slug); } }
      },
        el('td', { class: 'rank num' + (row.rank <= 10 ? ' top' : '') },
          el('b', { text: '#' + row.rank }),
          rangeText ? el('small', { text: rangeText }) : null),
        el('td', { class: 'proto' },
          el('div', { class: 'proto-head' }, el('b', { text: row.name }),
            row.on_watchlist ? el('span', { class: 'watch-tag', text: 'watchlist' }) : el('span', { class: 'off-tag', text: 'off-list' })),
          el('span', { text: categoryOf(row) + ' · ' + chainLabel(row) })),
        el('td', { class: 'num', text: fmtUsd(row.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: fmtPct(row.change_7d) }),
        el('td', { class: 'num', text: fmtAge(row.age_days) }),
        oddsCell(row),
        el('td', { class: 'num', text: fmtUsd(row.launch_value_usd) }),
        impliedCell(row, maxImplied),
        verdictCell(row)
      ));
    });
    return el('section', { class: 'panel board-panel' },
      el('div', { class: 'panel-head' },
        el('div', null,
          el('h2', { text: 'Ranked pre-token board' }),
          el('p', { text: 'Rank = launch value × token-record odds. The small range under each rank is the bootstrap p10–p90; the value band is the model’s residual interquartile range. Open a row for evidence and economics.' })),
        el('span', { class: 'badge', text: DATA.rows.length + ' independent pre-token rows' })
      ),
      el('div', { class: 'table-wrap board-wrap' }, el('table', null,
        el('thead', null, el('tr', null,
          sortHeader('rank', 'Rank ± boot'),
          sortHeader('name', 'Protocol'),
          sortHeader('tvl', 'TVL'),
          sortHeader('growth', '7d TVL'),
          sortHeader('age', 'Age'),
          sortHeader('odds', 'Token odds'),
          sortHeader('launch', 'If-launch value'),
          sortHeader('implied', 'Implied EV'),
          sortHeader('netph', 'Verdict · net/h')
        )),
        body
      ))
    );
  }

  function livePanel() {
    var body = el('tbody');
    DATA.live.forEach(function (row) {
      body.appendChild(el('tr', null,
        el('td', { class: 'proto' }, el('b', { text: row.name }), el('span', { text: categoryOf(row) + ' · ' + chainLabel(row) })),
        el('td', { class: 'num', text: fmtUsd(row.tvl_usd) }),
        el('td', { class: 'num ' + (row.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(row.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(row.mcap_usd) }),
        el('td', { class: 'num', text: row.ratio === null ? 'n/a' : row.ratio.toFixed(2) + '×' }),
        el('td', null, el('span', { class: 'badge', text: row.evidence_group })),
        el('td', null, el('span', { class: 'chip tested', text: 'already trades' }))
      ));
    });
    return el('section', { class: 'panel' },
      el('div', { class: 'panel-head' }, el('div', null, el('h2', { text: 'Live-token evidence set' }), el('p', { text: 'Recorded-token protocols supply the size curve and odds patterns; they are never ranked as upcoming launches.' }))),
      el('div', { class: 'table-wrap' }, el('table', null,
        el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d TVL' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Cap/TVL' }), el('th', { scope: 'col', text: 'Peer group' }), el('th', { scope: 'col', text: 'Status' }))),
        body
      ))
    );
  }

  function emptyPanel() {
    return el('section', { class: 'panel empty' },
      el('h2', { text: 'No protocol matches this filter' }),
      el('p', { text: 'Clear the search or broaden the filters to bring rows back.' }),
      el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.verdict = 'all'; writeHash(); renderMain(); } })
    );
  }

  // ---------------------------------------------------------------- below the board

  function radarMap() {
    var width = 560;
    var height = 220;
    var pad = 30;
    var rows = DATA.rows;
    var maxTvl = Math.max.apply(null, rows.map(function (r) { return r.tvl_usd; }));
    var maxValue = Math.max.apply(null, rows.map(function (r) { return r.launch_value_usd; }));
    function x(v) { return pad + (Math.log10(Math.max(v, 5e6) / 5e6) / Math.log10(maxTvl / 5e6)) * (width - pad * 2); }
    function y(v) { return height - pad - (Math.log10(Math.max(v, 1) / 1e5) / Math.log10(maxValue / 1e5)) * (height - pad * 2); }
    var plot = svgEl('svg', { class: 'scatter', viewBox: '0 0 ' + width + ' ' + height, role: 'img', 'aria-label': 'TVL against if-launch value, points colored by verdict' },
      svgEl('line', { x1: pad, y1: height - pad, x2: width - pad, y2: height - pad, stroke: '#23423b' }),
      svgEl('line', { x1: pad, y1: pad, x2: pad, y2: height - pad, stroke: '#23423b' }),
      svgEl('text', { x: pad, y: 16 }, 'if-launch value'),
      svgEl('text', { x: width - pad - 60, y: height - 9 }, 'TVL →'),
      rows.map(function (row) {
        var color = row.verdict === 'FARM' ? '#35e0a1' : row.verdict === 'MARGINAL' ? '#71c7ff' : '#58716a';
        return svgEl('circle', { cx: x(row.tvl_usd).toFixed(1), cy: y(row.launch_value_usd).toFixed(1), r: row.rank <= 10 ? 3.4 : 2.1, fill: color, opacity: row.rank <= 50 ? '.9' : '.5' });
      })
    );
    return el('section', { class: 'panel map-panel' },
      el('div', { class: 'panel-head tight' }, el('h2', { text: 'Radar map' }),
        el('div', { class: 'legend' },
          el('span', null, el('i', { style: 'background:#35e0a1' }), 'FARM'),
          el('span', null, el('i', { style: 'background:#71c7ff' }), 'MARGINAL'),
          el('span', null, el('i', { style: 'background:#58716a' }), 'SKIP'))),
      plot
    );
  }

  function methodNotes() {
    var notes = [
      ['Size curve', 'a Huber-reweighted ridge on log₁₀ market cap vs log₁₀ TVL, fitted on the snapshot’s ' + (EV ? EV.value_model.comps : '') + ' clean comparables — outliers get bounded influence, never a veto.'],
      ['Shrunk evidence', 'family offsets shrink by n/(n+32), exact categories by n/(n+128), then recenter so the intercept stays unbiased.'],
      ['Honest ranges', 'the band under each launch value is the residual distribution, widened ×' + (EV ? EV.honesty.widen : '') + ', with coverage measured one step ahead on rolling origins.'],
      ['Token-record odds', 'a ridge logistic model scores how strongly size, age, growth and peer family resemble protocols that already record a token; it reweights value, it does not promise a launch.'],
      ['Scenario economics', 'a ' + '$10K-capped' + ' allocation at 0.02% of TVL, an 8% community-drop share over 12 weeks, real fee classes per chain and a full time budget — a comparison scenario, not financial advice.'],
      ['Determinism', 'no clocks, no RNG beyond a seeded LCG, no network: the same snapshot always writes the same bytes.']
    ];
    return el('section', { class: 'panel method-panel' },
      el('div', { class: 'panel-head tight' }, el('h2', { text: 'Method notes' })),
      el('ol', { class: 'method-list' }, notes.map(function (n) {
        return el('li', null, el('strong', { text: n[0] + ': ' }), n[1]);
      }))
    );
  }

  // ---------------------------------------------------------------- detail dialog

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    var dialog = document.getElementById('detail-dialog');
    if (!dialog) {
      dialog = el('dialog', { class: 'detail', id: 'detail-dialog' });
      document.body.appendChild(dialog);
      dialog.addEventListener('close', function () { state.selected = null; writeHash(); renderMain(); });
    }
    dialog.textContent = '';
    dialog.appendChild(detailContent(row));
    if (!dialog.open) dialog.showModal();
  }

  function groupEvidenceOf(row) {
    var found = (DATA.groups || []).filter(function (g) { return g.group === row.evidence_group; });
    return found.length ? found[0] : null;
  }

  function valueBand(row) {
    var lo = Math.max(row.value_p10_usd, 1);
    var hi = Math.max(row.value_p90_usd, lo + 1);
    var innerLo = Math.max(row.value_p25_usd, 1);
    var innerHi = Math.max(row.value_p75_usd, innerLo + 1);
    var logLo = Math.log(lo), logHi = Math.log(hi);
    var frac = function (v) {
      var f = (Math.log(Math.max(v, 1)) - logLo) / (logHi - logLo);
      return Math.max(0.01, Math.min(0.99, isFinite(f) ? f : 0.5));
    };
    return el('div', { class: 'range-band' },
      el('div', { class: 'range-track' },
        el('i', { class: 'range-fill', style: 'left:' + (frac(innerLo) * 100).toFixed(1) + '%;width:' + ((frac(innerHi) - frac(innerLo)) * 100).toFixed(1) + '%' }),
        el('i', { class: 'range-dot', style: 'left:' + (frac(row.launch_value_usd) * 100).toFixed(1) + '%' })),
      el('div', { class: 'range-ends' },
        el('span', { text: 'p10 ' + fmtUsd(lo) }),
        el('b', { text: 'launch ' + fmtUsd(row.launch_value_usd) }),
        el('span', { text: 'p90 ' + fmtUsd(hi) })
      )
    );
  }

  function coefficientBlock(row) {
    if (!EV) return null;
    var vm = EV.value_model;
    var famOff = (vm.family_offsets[row.evidence_group] || 0);
    var catOff = (vm.category_offsets[row.category || '(none)'] || 0);
    var items = [
      ['intercept β₀', vm.intercept.toFixed(4)],
      ['size slope β₁ · log₁₀TVL', vm.tvl_slope.toFixed(4)],
      ['family offset · ' + row.evidence_group, (famOff >= 0 ? '+' : '') + famOff.toFixed(4)],
      ['category offset · ' + categoryOf(row), (catOff >= 0 ? '+' : '') + catOff.toFixed(4)],
      ['recentring', vm.recentre.toFixed(4)],
      ['peers behind offsets', row.comp_family_n + ' family · ' + row.comp_category_n + ' category']
    ];
    return el('div', { class: 'coef-list' }, items.map(function (it) {
      return el('div', { class: 'coef-row' }, el('span', { text: it[0] }), el('b', { class: 'num', text: it[1] }));
    }));
  }

  function comparablesTable(row) {
    var ev = groupEvidenceOf(row);
    if (!ev || !ev.examples.length) {
      return el('p', { class: 'evidence-line', text: 'No same-group comparables in the clean comp set; this row rides the global size curve with only the recentred offsets.' });
    }
    return el('div', { class: 'comp-list' },
      el('div', { class: 'comp-head' }, el('span', { text: 'Largest ' + ev.group + ' comparables · ' + ev.comp_n + ' total' }), el('span', { text: 'cap · cap/TVL' })),
      ev.examples.slice(0, 5).map(function (comp) {
        return el('div', { class: 'comp-row' },
          el('span', { text: comp.name }),
          el('b', { text: fmtUsd(comp.mcap_usd) + ' · ' + comp.ratio.toFixed(2) + '×' }));
      })
    );
  }

  function detailStat(label, value) {
    return el('div', { class: 'detail-stat' }, el('span', { text: label }), el('b', { text: value }));
  }

  function stepParts(step) {
    var costAt = step.indexOf(' Cost: ');
    if (costAt < 0) return { action: step, cost: '', time: '' };
    var meta = step.slice(costAt + 7);
    var timeAt = meta.lastIndexOf(' Time: ');
    if (timeAt < 0) return { action: step.slice(0, costAt), cost: meta.replace(/\.$/, ''), time: '' };
    return {
      action: step.slice(0, costAt),
      cost: meta.slice(0, timeAt).replace(/\.$/, ''),
      time: meta.slice(timeAt + 7).replace(/\.$/, '')
    };
  }

  function detailContent(row) {
    var vcls = row.verdict === 'FARM' ? 'v-farm' : row.verdict === 'MARGINAL' ? 'v-marginal' : 'v-skip';
    return el('div', { class: 'detail-inner' },
      el('div', { class: 'detail-top' },
        el('div', null,
          el('span', { class: 'eyebrow', text: 'rank #' + row.rank + (row.rank_p10 !== row.rank_p90 ? ' (boot ' + row.rank_p10 + '–' + row.rank_p90 + ')' : '') + ' · ' + row.evidence_group + (row.on_watchlist ? ' · watchlist' : ' · off-list') }),
          el('h2', { text: row.name }),
          el('p', { text: categoryOf(row) + ' on ' + chainLabel(row) })
        ),
        el('button', { class: 'close', type: 'button', 'aria-label': 'Close detail', text: '×', onclick: function () { document.getElementById('detail-dialog').close(); } })
      ),
      el('div', { class: 'detail-cols' },
        el('div', { class: 'detail-col' },
          el('div', { class: 'detail-grid' },
            detailStat('If-launch value', fmtUsd(row.launch_value_usd)),
            detailStat('Token-record odds', fmtOdds(row.token_odds)),
            detailStat('Implied expected value', fmtUsd(row.implied_value_usd)),
            detailStat('Launch band p25–p75', fmtUsd(row.value_p25_usd) + '–' + fmtUsd(row.value_p75_usd)),
            detailStat('TVL', fmtUsd(row.tvl_usd)),
            detailStat('7d TVL · age', fmtPct(row.change_7d) + ' · ' + fmtAge(row.age_days))
          ),
          el('section', { class: 'detail-section' },
            el('h3', { text: 'Fitted value evidence' }),
            valueBand(row),
            coefficientBlock(row),
            comparablesTable(row),
            el('p', { class: 'note', text: 'The if-launch value is where the size curve plus shrunk peer evidence would capitalize this protocol’s TVL today; implied EV multiplies it by the odds that its profile matches token-recorded protocols. Neither is a price nor a promise that a token exists.' })
          )
        ),
        el('div', { class: 'detail-col plan-col' },
          el('section', { class: 'detail-section' },
            el('h3', { text: 'Scenario economics' }),
            el('div', { class: 'detail-grid econ-grid' },
              detailStat('Scenario capital', fmtUsd(row.capital_usd)),
              detailStat('Gross drop (8% share)', fmtUsd(row.gross_reward_usd)),
              detailStat('Fees · ' + row.active_days + ' active days', fmtUsd(row.fees_usd)),
              detailStat('Net reward', fmtUsd(row.net_reward_usd)),
              detailStat('Net / hour · ' + row.hours + 'h', fmtUsd(row.net_per_hour_usd)),
              el('div', { class: 'detail-stat' }, el('span', { text: 'Verdict' }), el('b', { class: 'verdict ' + vcls, text: row.verdict }))
            ),
            el('p', { class: 'note', text: 'Capital is min($10K, 0.02% of TVL) — a scalable scenario allocation for comparing rows, not financial advice. Fees price ' + row.active_days + ' active days plus entry/exit at ~$' + row.tx_fee_usd + '/tx on the cheapest listed chain over a ' + row.hold_days + '-day window.' })
          ),
          el('section', { class: 'detail-section' },
            el('div', { class: 'plan-head' },
              el('h3', { text: 'Farm plan · ' + row.farm_steps.length + ' steps' }),
              el('div', { class: 'plan-chips' },
                el('span', { class: 'plan-chip', text: '≈' + fmtUsd(row.capital_usd) + ' capital' }),
                el('span', { class: 'plan-chip', text: row.hold_days + '-day window' }),
                el('span', { class: 'plan-chip', text: '~$' + row.tx_fee_usd + '/tx on ' + firstChain(row) })
              )
            ),
            el('ol', { class: 'steps' }, row.farm_steps.map(function (step) {
              var split = stepParts(step);
              return el('li', null,
                el('p', { text: split.action }),
                split.cost || split.time ? el('div', { class: 'step-meta' },
                  split.cost ? el('span', { class: 'step-chip' }, el('b', { text: 'cost' }), text(split.cost)) : null,
                  split.time ? el('span', { class: 'step-chip' }, el('b', { text: 'time' }), text(split.time)) : null
                ) : null
              );
            }))
          )
        )
      )
    );
  }

  // ---------------------------------------------------------------- render

  function renderMain() {
    root.textContent = '';
    root.appendChild(topbar());
    root.appendChild(formulaBar());
    var kpis = kpiRow();
    if (kpis) root.appendChild(kpis);
    var acct = accountingPanel();
    if (acct) root.appendChild(acct);
    root.appendChild(integrityStrip());
    var vgrid = validationGrid();
    if (vgrid) root.appendChild(vgrid);
    root.appendChild(controls());
    root.appendChild(state.tab === 'pre' ? boardPanel() : livePanel());
    root.appendChild(el('div', { class: 'below-grid' }, radarMap(), methodNotes()));
    if (state.selected && state.tab === 'pre') {
      var row = DATA.rows.filter(function (r) { return r.slug === state.selected; })[0];
      if (row) setTimeout(function () { openDetail(row.slug); }, 0);
    }
  }

  document.addEventListener('keydown', function (event) {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    if (event.key !== 'k' && event.key !== 'K') return;
    if (document.querySelector('dialog[open]')) return;
    var search = document.getElementById('q');
    if (!search) return;
    event.preventDefault();
    search.focus();
    search.select();
  });

  readHash();
  renderMain();
})();
