/* Token Launch Radar dashboard. It renders only window.RADAR, recomputes the visible model inputs,
   and keeps every interaction local: search, category and chain filters, sorting, live-token view,
   scatter map and a detail dialog with the row's complete farm plan. */
(function () {
  'use strict';

  var DATA = window.RADAR;
  var root = document.getElementById('board');
  if (!DATA || !root) return;

  var state = { q: '', category: 'all', chain: 'all', tab: 'pre', sort: 'rank', dir: 1, selected: null };
  var money = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
  var oneDecimal = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
  var isApple = /Mac|iPhone|iPad|iPod/.test((navigator.platform || '') + ' ' + (navigator.userAgent || ''));
  var searchHint = isApple ? '⌘K' : 'Ctrl K';

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    var sign = n < 0 ? '-' : '';
    var a = Math.abs(n);
    if (a >= 1e9) return sign + '$' + (a / 1e9).toFixed(a >= 1e10 ? 0 : 2) + 'B';
    if (a >= 1e6) return sign + '$' + (a / 1e6).toFixed(a >= 1e8 ? 0 : 1) + 'M';
    if (a >= 1e3) return sign + '$' + Math.round(a / 1e3) + 'K';
    return sign + '$' + money.format(a);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return oneDecimal.format(days / 365) + 'y';
    return Math.round(days) + 'd';
  }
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

  function readHash() {
    var params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('tab')) state.tab = params.get('tab');
    if (params.get('p')) state.selected = params.get('p');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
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
      if (!q) return true;
      var hay = [row.name, row.slug, categoryOf(row), chainLabel(row), row.confidence, row.on_watchlist ? 'watchlist' : 'early'].join(' ').toLowerCase();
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
      else if (key === 'multiple') { av = a.category_multiple; bv = b.category_multiple; }
      else if (key === 'implied') { av = a.implied_value_usd; bv = b.implied_value_usd; }
      else { av = a.rank; bv = b.rank; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }
  function unique(values) {
    return Array.from(new Set(values)).sort(function (a, b) { return a.localeCompare(b); });
  }

  function topbar() {
    return el('div', { class: 'topbar' },
      el('div', { class: 'brand' }, el('span', { class: 'signal' }), el('span', { text: 'Token launch radar' })),
      el('div', { class: 'meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: DATA.model_version }),
        el('span', { text: 'Sealed DefiLlama index' })
      )
    );
  }
  function hero() {
    return el('section', { class: 'hero' },
      el('div', { class: 'hero-copy' },
        el('div', { class: 'eyebrow', text: 'pre-token opportunities ranked by market evidence' }),
        el('h1', {}, 'Which token launch could be ', el('em', { text: 'worth farming' }), ' next?'),
        el('p', { class: 'lede', text: 'A comparable-evidence radar over ' + DATA.board_size + ' independent protocols that record no token. It covers the whole ' + DATA.watchlist_size + '-protocol watchlist, excludes live tokens and wrapped or exchange products, then prices each launch from TVL, sector market evidence, momentum, age and chain reach — and reports a quartile range, not a point.' }),
        el('div', { class: 'hero-stats' },
          stat('Watchlist covered', DATA.watchlist_size + '/' + DATA.watchlist_size),
          stat('Pre-token rows', String(DATA.board_size)),
          stat('Below-floor signals', String(DATA.early_size)),
          stat('Live tokens separated', String(DATA.live_size))
        )
      ),
      evidenceCard()
    );
  }
  function stat(label, value) {
    return el('div', { class: 'stat' }, el('span', { text: label }), el('b', { text: value }));
  }
  function evidenceCard() {
    var used = {};
    DATA.rows.forEach(function (row) { used[row.evidence_group] = true; });
    var cats = DATA.categories.filter(function (c) { return used[c.category]; }).sort(function (a, b) { return b.shrunk_multiple - a.shrunk_multiple; }).slice(0, 4);
    var max = cats.length ? cats[0].shrunk_multiple : 1;
    return el('aside', { class: 'evidence-card' },
      el('div', null,
        el('h2', { text: 'Market-derived valuation multiples' }),
        el('p', { text: 'Live-token protocols in the same snapshot supply each peer group’s market-cap/TVL evidence. Thin evidence shrinks toward the global median of ' + DATA.peer_baseline.median_ratio.toFixed(2) + '× (' + DATA.peer_baseline.comparables + ' comparables) instead of trusting one outlier.' })
      ),
      el('div', { class: 'formula', text: 'implied = TVL × peer multiple × momentum × maturity × reach × scale · range = peer quartiles' }),
      el('div', { class: 'evidence-list' }, cats.map(function (c) {
        return el('div', { class: 'evidence-row' },
          el('span', { text: c.category + ' · ' + c.comparables + ' comps' }),
          el('b', { text: c.shrunk_multiple.toFixed(2) + '×' }),
          el('small', { text: 'median ' + c.median_ratio.toFixed(2) + '× · band ' + c.shrunk_p25.toFixed(2) + '–' + c.shrunk_p75.toFixed(2) + '× · ' + Math.round(c.weight * 100) + '% peer weight' }),
          el('div', { class: 'evidence-bar' }, el('i', { style: 'width:' + Math.max(5, Math.round(c.shrunk_multiple / max * 100)) + '%' }))
        );
      }))
    );
  }

  function controls() {
    var categories = unique(DATA.rows.map(categoryOf));
    var chains = unique(DATA.rows.reduce(function (all, row) { return all.concat(row.chains || []); }, []));
    var search = el('input', { type: 'search', id: 'q', value: state.q, placeholder: 'Search protocol, chain, confidence…', 'aria-label': 'Search protocols', 'aria-keyshortcuts': 'Control+K Meta+K', title: 'Focus search with ' + searchHint });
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
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }),
        el('div', { class: 'search-wrap' }, search, el('kbd', { class: 'search-hint', 'aria-hidden': 'true', text: searchHint }))),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), cat),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chain),
      el('div', { class: 'field' }, el('span', { text: 'Token status' }), el('div', { class: 'tabs' },
        tabButton('pre', 'Pre-token'),
        tabButton('live', 'Live token')
      )),
      el('span', { class: 'result-count', text: state.tab === 'pre' ? filteredRows().length + ' of ' + DATA.rows.length + ' rows' : DATA.live.length + ' live rows' })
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

  function boardPanel() {
    var rows = sorted(filteredRows());
    if (!rows.length) return emptyPanel();
    var max = rows.reduce(function (m, row) { return Math.max(m, row.implied_value_usd); }, 1);
    var body = el('tbody');
    rows.forEach(function (row) {
      var growthClass = row.change_7d === null ? 'nullish' : row.change_7d >= 0 ? 'pos' : 'neg';
      body.appendChild(el('tr', {
        'data-selected': state.selected === row.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(row.slug); },
        onkeydown: function (event) { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openDetail(row.slug); } }
      },
        el('td', { class: 'rank num' + (row.rank <= 10 ? ' top' : ''), text: '#' + row.rank }),
        el('td', { class: 'proto' }, el('div', { class: 'proto-head' }, el('b', { text: row.name }), row.on_watchlist ? el('span', { class: 'watch-tag', text: 'watchlist' }) : null), el('span', { text: categoryOf(row) + ' · ' + chainLabel(row) })),
        el('td', { class: 'num', text: fmtUsd(row.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: fmtPct(row.change_7d) }),
        el('td', { class: 'num', text: fmtAge(row.age_days) }),
        el('td', { class: 'num peer-cell' }, el('b', { text: row.category_multiple.toFixed(2) + '×' }), el('small', { text: row.comparable_count + ' comps' })),
        el('td', { class: 'value-cell' }, el('b', { text: fmtUsd(row.implied_value_usd) }), el('div', { class: 'value-bar' }, el('i', { style: 'width:' + Math.max(3, Math.round(row.implied_value_usd / max * 100)) + '%' })), el('small', { class: 'range', text: 'band ' + fmtUsd(row.value_low_usd) + '–' + fmtUsd(row.value_high_usd) })),
        el('td', null, el('span', { class: 'badge ' + row.confidence, text: row.confidence }))
      ));
    });
    return el('section', { class: 'panel' },
      el('div', { class: 'panel-head' },
        el('div', null, el('h2', { text: 'Ranked pre-token board' }), el('p', { text: 'Implied value sets the rank; the band is the peer group’s interquartile range. Open a row for evidence and the farm plan.' })),
        el('span', { class: 'badge', text: 'no token recorded' })
      ),
      el('div', { class: 'table-wrap' }, el('table', null,
        el('thead', null, el('tr', null,
          sortHeader('rank', 'Rank'), sortHeader('name', 'Protocol'), sortHeader('tvl', 'TVL'), sortHeader('growth', '7d TVL'), sortHeader('age', 'Age'), sortHeader('multiple', 'Peer ×'), sortHeader('implied', 'Implied value'), el('th', { scope: 'col', text: 'Evidence' })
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
        el('td', null, el('span', { class: 'badge limited', text: 'already trades' }))
      ));
    });
    return el('section', { class: 'panel' },
      el('div', { class: 'panel-head' }, el('div', null, el('h2', { text: 'Live-token evidence set' }), el('p', { text: 'These protocols already trade, so the radar does not rank them as upcoming launches.' }))),
      el('div', { class: 'live-note', text: 'Their market caps are facts in the snapshot and supply the peer multiples: each row’s cap/TVL ratio is one vote in its peer group’s median. This separation keeps the pre-token board clean.' }),
      el('div', { class: 'table-wrap' }, el('table', null,
        el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d TVL' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Cap/TVL' }), el('th', { scope: 'col', text: 'Peer group' }), el('th', { scope: 'col', text: 'Status' }))),
        body
      ))
    );
  }

  function emptyPanel() {
    return el('section', { class: 'panel empty' },
      el('h2', { text: 'No protocol matches this filter' }),
      el('p', { text: 'Clear the search or broaden category and chain to bring rows back.' }),
      el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; writeHash(); renderMain(); } })
    );
  }

  function scatterCard() {
    var width = 280;
    var height = 210;
    var pad = 27;
    var rows = DATA.rows;
    var maxTvl = Math.max.apply(null, rows.map(function (r) { return r.tvl_usd; }));
    var maxValue = Math.max.apply(null, rows.map(function (r) { return r.implied_value_usd; }));
    function x(v) { return pad + (Math.log10(Math.max(v, 5e6) / 5e6) / Math.log10(maxTvl / 5e6)) * (width - pad * 2); }
    function y(v) { return height - pad - (Math.log10(Math.max(v, 1) / 1e5) / Math.log10(maxValue / 1e5)) * (height - pad * 2); }
    var plot = svgEl('svg', { class: 'scatter', viewBox: '0 0 ' + width + ' ' + height, role: 'img', 'aria-label': 'Scatter map of TVL against implied value' },
      svgEl('line', { x1: pad, y1: height - pad, x2: width - pad, y2: height - pad, stroke: '#23423b' }),
      svgEl('line', { x1: pad, y1: pad, x2: pad, y2: height - pad, stroke: '#23423b' }),
      svgEl('text', { x: pad, y: 15 }, 'high implied value'),
      svgEl('text', { x: width - pad - 70, y: height - 8 }, 'larger TVL'),
      rows.map(function (row) {
        var color = row.rank <= 10 ? '#35e0a1' : row.rank <= 50 ? '#71c7ff' : '#58716a';
        return svgEl('circle', { cx: x(row.tvl_usd).toFixed(1), cy: y(row.implied_value_usd).toFixed(1), r: row.rank <= 10 ? 3.6 : 2.2, fill: color, opacity: row.rank <= 50 ? '.9' : '.52' });
      })
    );
    return el('aside', { class: 'map-card' },
      el('h2', { text: 'Radar map' }),
      plot,
      el('div', { class: 'legend' }, el('span', null, el('i'), 'top 10'), el('span', null, el('i', { style: 'background:#71c7ff' }), 'top 50'), el('span', null, el('i', { style: 'background:#58716a' }), 'tail'))
    );
  }

  function methodCard() {
    return el('aside', { class: 'method-card' },
      el('h2', { text: 'Why this model is credible' }),
      el('ol', null,
        el('li', null, el('strong', { text: 'Comparable anchor: ' }), 'peer-group multiples come from named live-token market-cap/TVL ratios inside the same sealed snapshot — open any row to see which protocols supply them.'),
        el('li', null, el('strong', { text: 'Honest uncertainty: ' }), 'every implied value ships with the peer group’s interquartile band, and each confidence grade lists which inputs were missing.'),
        el('li', null, el('strong', { text: 'Outlier control: ' }), 'ratios are capped, trimmed, medianed and thin peer groups are shrunk toward the global median.'),
        el('li', null, el('strong', { text: 'Protocol neutral: ' }), 'the same function scores every row; no protocol name receives a manual boost.'),
        el('li', null, el('strong', { text: 'Clean universe: ' }), 'live tokens, exchange products, wrapped assets, staking products, bridges and versioned pools are kept out of the ranking.')
      )
    );
  }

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

  function groupEvidence(row) {
    var found = DATA.categories.filter(function (c) { return c.category === row.evidence_group; });
    return found.length ? found[0] : null;
  }

  function rangeBand(row) {
    var lo = Math.max(row.value_low_usd, 1);
    var hi = Math.max(row.value_high_usd, lo + 1);
    var pos = (Math.log(row.implied_value_usd) - Math.log(lo)) / (Math.log(hi) - Math.log(lo));
    if (!isFinite(pos)) pos = 0.5;
    pos = Math.max(0.03, Math.min(0.97, pos));
    return el('div', { class: 'range-band' },
      el('div', { class: 'range-track' }, el('i', { class: 'range-fill' }), el('i', { class: 'range-dot', style: 'left:' + (pos * 100).toFixed(1) + '%' })),
      el('div', { class: 'range-ends' },
        el('span', { text: 'low ' + fmtUsd(lo) }),
        el('b', { text: 'implied ' + fmtUsd(row.implied_value_usd) }),
        el('span', { text: 'high ' + fmtUsd(hi) })
      )
    );
  }

  function peerEvidence(row) {
    var ev = groupEvidence(row);
    var summary = ev === null
      ? 'No live ' + row.evidence_group + ' comparables exist in the snapshot, so the all-token median of ' + DATA.peer_baseline.median_ratio.toFixed(2) + '× applies directly.'
      : 'The peer median is ' + ev.median_ratio.toFixed(2) + '× across ' + ev.comparables + ' live comparables; shrinkage blends it ' + Math.round(ev.weight * 100) + '% peer / ' + Math.round((1 - ev.weight) * 100) + '% global (' + ev.global_median.toFixed(2) + '×) into the ' + ev.shrunk_multiple.toFixed(2) + '× applied.';
    return el('section', { class: 'detail-section' },
      el('h3', { text: 'Peer evidence · ' + row.evidence_group }),
      el('p', { class: 'evidence-line', text: summary }),
      rangeBand(row),
      ev === null || !ev.examples.length ? null : el('div', { class: 'comp-list' },
        el('div', { class: 'comp-head' }, el('span', { text: 'Largest live comparables' }), el('span', { text: 'market cap · cap/TVL' })),
        ev.examples.slice(0, 4).map(function (comp) {
          return el('div', { class: 'comp-row' },
            el('span', { text: comp.name }),
            el('b', { text: fmtUsd(comp.mcap_usd) + ' · ' + comp.ratio.toFixed(2) + '×' })
          );
        })
      ),
      el('ul', { class: 'reasons' }, row.confidence_reasons.map(function (reason) { return el('li', { text: reason }); }))
    );
  }

  function detailContent(row) {
    var parts = [
      ['TVL base', fmtUsd(row.tvl_usd)],
      [row.evidence_group + ' multiple', row.category_multiple.toFixed(2) + '×'],
      ['Momentum', row.growth_multiplier.toFixed(2) + '×'],
      ['Maturity', row.maturity_multiplier.toFixed(2) + '×'],
      ['Chain reach', row.reach_multiplier.toFixed(2) + '×'],
      ['Scale', row.scale_multiplier.toFixed(2) + '×']
    ];
    return el('div', { class: 'detail-inner' },
      el('div', { class: 'detail-top' },
        el('div', null,
          el('span', { class: 'eyebrow', text: 'rank #' + row.rank + ' · ' + row.confidence + ' evidence' + (row.on_watchlist ? ' · watchlist' : ' · below floor') }),
          el('h2', { text: row.name }),
          el('p', { text: categoryOf(row) + ' on ' + chainLabel(row) })
        ),
        el('button', { class: 'close', type: 'button', 'aria-label': 'Close detail', text: '×', onclick: function () { document.getElementById('detail-dialog').close(); } })
      ),
      el('div', { class: 'detail-cols' },
        el('div', { class: 'detail-col' },
          el('div', { class: 'detail-grid' },
            detailStat('Implied launch value', fmtUsd(row.implied_value_usd)),
            detailStat('Implied range', fmtUsd(row.value_low_usd) + '–' + fmtUsd(row.value_high_usd)),
            detailStat('TVL', fmtUsd(row.tvl_usd)),
            detailStat('7d TVL change', fmtPct(row.change_7d)),
            detailStat('Age tracked', fmtAge(row.age_days)),
            detailStat('Peer multiple', row.category_multiple.toFixed(2) + '× · ' + row.comparable_count + ' comps')
          ),
          peerEvidence(row),
          el('section', { class: 'detail-section' },
            el('h3', { text: 'Value decomposition' }),
            el('div', { class: 'multipliers' }, parts.map(function (part, index) {
              var numeric = index === 0 ? 1 : parseFloat(part[1]);
              var width = index === 0 ? 100 : Math.max(8, Math.min(100, numeric / 1.25 * 100));
              return el('div', { class: 'mult-row' }, el('span', { text: part[0] }), el('div', { class: 'mult-bar' }, el('i', { style: 'width:' + width + '%' })), el('b', { text: part[1] }));
            })),
            el('p', { class: 'note', text: 'The implied value is the model’s estimate of what a launch could capitalize at if today’s snapshot persisted; the band is the peer group’s interquartile range under the same adjustments. It is not a price, a prediction that a token exists, or a promise of an airdrop.' })
          )
        ),
        el('div', { class: 'detail-col plan-col' },
          el('div', { class: 'plan-head' },
            el('h3', { text: 'Farm plan · ' + row.farm_steps.length + ' steps' }),
            el('div', { class: 'plan-chips' },
              el('span', { class: 'plan-chip', text: '≈' + fmtUsd(row.farm_capital_usd) + ' capital' }),
              el('span', { class: 'plan-chip', text: row.farm_window_days + '-day window' }),
              el('span', { class: 'plan-chip', text: 'gas on ' + firstChain(row) })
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

  function renderMain() {
    root.textContent = '';
    root.appendChild(topbar());
    root.appendChild(hero());
    root.appendChild(controls());
    var content = state.tab === 'pre' ? boardPanel() : livePanel();
    root.appendChild(el('div', { class: 'layout' }, content, el('div', { class: 'side' }, scatterCard(), methodCard())));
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
