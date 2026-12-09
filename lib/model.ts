// Comparable-evidence token launch radar, v3. Everything is derived from the sealed snapshot:
// 758 rows are accounted for exactly; token-recorded protocols in independent form with a sane
// market-cap/TVL ratio supply a robustly fitted log-log size curve; empirical-Bayes offsets carry
// family and category evidence; a ridge logistic model prices the token-record pattern; a scenario
// airdrop allocation turns the result into net farm economics. Deterministic end to end: no clocks,
// no randomness, no network.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export const MODEL_VERSION = 'quant-radar-3';
const DAY_MS = 86_400_000;
const HUBER_ITERATIONS = 8;
const HUBER_C = 1.345;
const RIDGE_LAMBDA = 0.05;
const ODDS_LAMBDA = 1;
const FAMILY_PRIOR_N = 32;
const CATEGORY_PRIOR_N = 128;
const ROLLING_MIN_TRAIN = 30;
const ODDS_WF_TRAIN_FRAC = 0.6;
const ODDS_WF_BLOCK = 15;
// Minimum-effect complexity gate for odds forward selection: a tested term is kept
// only when rolling-origin Brier falls by at least this much or rolling AUC rises by
// at least this much — marginal held-out noise does not earn a parameter.
const ODDS_KEEP_BRIER = 0.002;
const ODDS_KEEP_AUC = 0.005;
const BAND_WIDEN = 1.2;
const BOOTSTRAP_ITERATIONS = 200;
const UNKNOWN_AGE_DAYS = 365;
const MATURE_DAYS = 1825;
const GROWTH_CLAMP = 50;

// ---------------------------------------------------------------- small helpers

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

function mean(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

/** Linear-interpolated quantile on an ascending array; null when empty. */
function quantile(xs: number[], q: number): number | null {
  if (xs.length === 0) return null;
  const pos = (xs.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return xs[lo]!;
  return xs[lo]! + (xs[hi]! - xs[lo]!) * (pos - lo);
}

function median(xs: number[]): number | null {
  return quantile(xs.slice().sort((a, b) => a - b), 0.5);
}

function madScale(residuals: number[]): number {
  const med = median(residuals) ?? 0;
  const mad = median(residuals.map((r) => Math.abs(r - med))) ?? 0;
  return Math.max(mad / 0.6745, 1e-6);
}

/** FNV-1a string hash; the deterministic seed/fold source. */
function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function slugParity(slug: string): 0 | 1 {
  return (hash32(slug) & 1) as 0 | 1;
}

/** Deterministic linear congruential generator (Numerical Recipes constants). */
function makeLcg(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

// ---------------------------------------------------------------- universe rules

const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIX = /^(binance|coinbase|bybit|kraken|bitget|okx|bitfinex|gemini)\b/i;

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Independent product form: no wrapped/staked, exchange-issued, versioned or infra category. */
export function isIndependentForm(p: SnapshotProtocol): boolean {
  return !EXCLUDED_CATEGORIES.has(p.category ?? '')
    && !VERSIONED.test(p.name)
    && !WRAPPED_WORD.test(p.name)
    && !EXCHANGE_PREFIX.test(p.name);
}

export function isIndependentPreToken(p: SnapshotProtocol): boolean {
  return isPreToken(p) && isIndependentForm(p);
}

/** Broad peer groups keep sparse categories statistically honest without special-casing names. */
export function evidenceGroup(category: string | null): string {
  const c = (category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return 'Credit';
  if (c.includes('dex') || c.includes('derivative') || c.includes('basis trading') || c.includes('perpetual')) return 'Trading markets';
  if (c.includes('yield') || c.includes('curator') || c.includes('allocator') || c.includes('farm') || c.includes('liquidity manager')) return 'Yield & allocation';
  if (c.includes('staking') || c.includes('restak')) return 'Staking infrastructure';
  if (c.includes('rwa') || c.includes('stable') || c.includes('index') || c.includes('anchor btc') || c.includes('decentralized btc') || c.includes('wrapper')) return 'Asset-backed';
  if (c.includes('chain') || c.includes('payment') || c.includes('bridge')) return 'Infrastructure';
  if (c.includes('prediction') || c.includes('insurance') || c.includes('privacy') || c.includes('ai') || c.includes('nft') || c.includes('otc') || c.includes('governance') || c.includes('card')) return 'Specialized markets';
  return 'Other protocols';
}

/** The set-aside bucket a tokenless non-independent row falls into, checked in this order. */
function setAsideBucket(p: SnapshotProtocol): 'liquid_staking' | 'bridge' | 'exchange' | 'versioned_wrapped' {
  const c = p.category ?? '';
  if (c === 'Liquid Staking' || c === 'Liquid Restaking' || c === 'Restaked BTC') return 'liquid_staking';
  if (c === 'Bridge' || c === 'Canonical Bridge') return 'bridge';
  if (c === 'CEX' || EXCHANGE_PREFIX.test(p.name)) return 'exchange';
  return 'versioned_wrapped';
}

// ---------------------------------------------------------------- accounting

export interface UniverseAccounting {
  total_rows: number;
  ranked_independent: number;
  ranked_watchlist: number;
  ranked_off_floor: number;
  ranked_below_floor: number;
  token_recorded: number;
  comps_used: number;
  comps_excluded_form: number;
  comps_extreme_ratio: number;
  recorded_no_positive_cap: number;
  set_aside: number;
  aside_liquid_staking: number;
  aside_bridge: number;
  aside_exchange: number;
  aside_versioned_wrapped: number;
  never_ranked: { name: string; bucket: string; tvl_usd: number }[];
  odds_population: number;
  odds_positives: number;
}

/** Every protocol with a positive recorded market cap in independent form and a sane cap/TVL. */
export function valueComps(snapshot: Snapshot): { comps: SnapshotProtocol[]; excludedForm: number; extremeRatio: number; noPositiveCap: number } {
  let excludedForm = 0;
  let extremeRatio = 0;
  let noPositiveCap = 0;
  const comps: SnapshotProtocol[] = [];
  for (const p of snapshot.protocols) {
    if (isPreToken(p)) continue;
    if (p.mcap_usd === null || p.mcap_usd <= 0) { noPositiveCap++; continue; }
    if (!isIndependentForm(p)) { excludedForm++; continue; }
    const ratio = p.mcap_usd / p.tvl_usd;
    if (!(Number.isFinite(ratio) && ratio > 0 && ratio < 10)) { extremeRatio++; continue; }
    comps.push(p);
  }
  return { comps, excludedForm, extremeRatio, noPositiveCap };
}

export function universeAccounting(snapshot: Snapshot): UniverseAccounting {
  const watchlist = new Set(snapshot.watchlist);
  const ranked = snapshot.protocols.filter(isIndependentPreToken);
  const { comps, excludedForm, extremeRatio, noPositiveCap } = valueComps(snapshot);
  const aside = snapshot.protocols.filter((p) => isPreToken(p) && !isIndependentPreToken(p));
  const buckets = { liquid_staking: 0, bridge: 0, exchange: 0, versioned_wrapped: 0 };
  for (const p of aside) buckets[setAsideBucket(p)]++;
  const bucketLabel = { liquid_staking: 'liquid staking', bridge: 'bridge', exchange: 'exchange', versioned_wrapped: 'versioned/wrapped' } as const;
  const neverRanked = aside
    .slice()
    .sort((a, b) => b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug))
    .slice(0, 6)
    .map((p) => ({ name: p.name, bucket: bucketLabel[setAsideBucket(p)], tvl_usd: Math.round(p.tvl_usd) }));
  const pop = snapshot.protocols.filter((p) => p.listed_at !== null && (!isPreToken(p) || isIndependentPreToken(p)));
  return {
    total_rows: snapshot.protocols.length,
    ranked_independent: ranked.length,
    ranked_watchlist: ranked.filter((p) => watchlist.has(p.slug)).length,
    ranked_off_floor: ranked.filter((p) => !watchlist.has(p.slug) && p.tvl_usd >= snapshot.floor_usd).length,
    ranked_below_floor: ranked.filter((p) => !watchlist.has(p.slug) && p.tvl_usd < snapshot.floor_usd).length,
    token_recorded: snapshot.protocols.length - snapshot.protocols.filter(isPreToken).length,
    comps_used: comps.length,
    comps_excluded_form: excludedForm,
    comps_extreme_ratio: extremeRatio,
    recorded_no_positive_cap: noPositiveCap,
    set_aside: aside.length,
    aside_liquid_staking: buckets.liquid_staking,
    aside_bridge: buckets.bridge,
    aside_exchange: buckets.exchange,
    aside_versioned_wrapped: buckets.versioned_wrapped,
    never_ranked: neverRanked,
    odds_population: pop.length,
    odds_positives: pop.filter((p) => !isPreToken(p)).length,
  };
}

// ---------------------------------------------------------------- small linear algebra

/** Gaussian elimination with partial pivot on an n x n system. */
function solveSystem(a: number[][], b: number[]): number[] {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r]![col]!) > Math.abs(m[piv]![col]!)) piv = r;
    const tmp = m[col]!; m[col] = m[piv]!; m[piv] = tmp;
    if (Math.abs(m[col]![col]!) < 1e-11) m[col]![col] = m[col]![col]! < 0 ? -1e-11 : 1e-11;
    const d = m[col]![col]!;
    for (let r = col + 1; r < n; r++) {
      const f = m[r]![col]! / d;
      if (f === 0) continue;
      for (let c = col; c <= n; c++) m[r]![c]! -= f * m[col]![c]!;
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = m[r]![n]!;
    for (let c = r + 1; c < n; c++) s -= m[r]![c]! * x[c]!;
    x[r] = s / m[r]![r]!;
  }
  return x;
}

/** Weighted ridge solve; the intercept (column 0) is never penalised. */
function weightedRidge(X: number[][], y: number[], w: number[], lambda: number): number[] {
  const p = X[0]!.length;
  const a: number[][] = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const b = new Array<number>(p).fill(0);
  for (let i = 0; i < X.length; i++) {
    const xi = X[i]!;
    const wi = w[i]!;
    for (let j = 0; j < p; j++) {
      b[j]! += wi * xi[j]! * y[i]!;
      for (let k = j; k < p; k++) a[j]![k]! += wi * xi[j]! * xi[k]!;
    }
  }
  for (let j = 0; j < p; j++) for (let k = 0; k < j; k++) a[j]![k] = a[k]![j]!;
  for (let j = 1; j < p; j++) a[j]![j]! += lambda;
  return solveSystem(a, b);
}

function residuals(X: number[][], y: number[], beta: number[]): number[] {
  return y.map((yi, i) => yi - X[i]!.reduce((s, x, j) => s + x * beta[j]!, 0));
}

/** Huber/iteratively reweighted ridge: OLS init, then reweight by cutoff 1.345*MAD-scale. */
function huberRidge(X: number[][], y: number[], lambda: number, iterations: number): { beta: number[]; residuals: number[]; cutoff: number } {
  let w = new Array<number>(X.length).fill(1);
  let beta = weightedRidge(X, y, w, lambda);
  let res = residuals(X, y, beta);
  let cutoff = 0;
  for (let it = 1; it < iterations; it++) {
    cutoff = HUBER_C * madScale(res);
    w = res.map((r) => (Math.abs(r) <= cutoff ? 1 : cutoff / Math.abs(r)));
    beta = weightedRidge(X, y, w, lambda);
    res = residuals(X, y, beta);
  }
  cutoff = HUBER_C * madScale(res);
  return { beta, residuals: res, cutoff };
}

/** Empirical-Bayes group offset: group mean shrunk by n/(n+prior). */
function shrunkOffsets(keys: (string | null)[], res: number[], prior: number): Map<string, number> {
  const sum = new Map<string, { s: number; n: number }>();
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i] ?? '(none)';
    const e = sum.get(k) ?? { s: 0, n: 0 };
    e.s += res[i]!; e.n += 1;
    sum.set(k, e);
  }
  const out = new Map<string, number>();
  for (const [k, e] of sum) out.set(k, (e.s / e.n) * (e.n / (e.n + prior)));
  return out;
}

// ---------------------------------------------------------------- value model

export interface ValueSpec {
  flat: boolean;
  family: boolean;
  category: boolean;
  growth: boolean;
  age: boolean;
  chains: boolean;
}

interface ResidualQuantiles {
  q10: number;
  q25: number;
  q50: number;
  q75: number;
  q90: number;
}

export interface ValueFit {
  spec: ValueSpec;
  beta: number[];
  famOffset: Map<string, number>;
  catOffset: Map<string, number>;
  recentre: number;
  cutoff: number;
  residQ: ResidualQuantiles;
}

const VALUE_FEATURES = ['intercept', 'log10 TVL', 'clamped 7d growth', 'log age', 'log chain count'];

function valueFeatureRow(p: SnapshotProtocol, age: number | null, spec: ValueSpec): number[] {
  const f = [1, Math.log10(Math.max(p.tvl_usd, 1))];
  if (spec.growth) f.push(clamp(finite(p.change_7d, 0), -GROWTH_CLAMP, GROWTH_CLAMP) / GROWTH_CLAMP);
  if (spec.age) f.push(Math.log1p(age ?? UNKNOWN_AGE_DAYS) / Math.log1p(MATURE_DAYS));
  if (spec.chains) f.push(Math.log1p(p.chains.length));
  return f;
}

function widenedQuantiles(res: number[]): ResidualQuantiles {
  const sorted = res.slice().sort((a, b) => a - b);
  const pick = (q: number, fb: number) => quantile(sorted, q) ?? fb;
  const q50 = pick(0.5, 0);
  const widen = (q: number, fb: number) => q50 + (pick(q, fb) - q50) * BAND_WIDEN;
  return {
    q10: widen(0.1, -0.9), q25: widen(0.25, -0.45), q50,
    q75: widen(0.75, 0.45), q90: widen(0.9, 0.9),
  };
}

const FLAT_TVL_RATIO = 0.25;

export function fitValueModel(rows: SnapshotProtocol[], asOf: string, spec: ValueSpec): ValueFit {
  if (spec.flat) {
    return {
      spec, beta: [], famOffset: new Map(), catOffset: new Map(), recentre: 0, cutoff: 0,
      residQ: { q10: -0.9, q25: -0.45, q50: 0, q75: 0.45, q90: 0.9 },
    };
  }
  const X = rows.map((p) => valueFeatureRow(p, ageDays(asOf, p.listed_at), spec));
  const y = rows.map((p) => Math.log10(Math.max(p.mcap_usd ?? 1, 1)));
  const { beta, residuals: res0, cutoff } = huberRidge(X, y, RIDGE_LAMBDA, HUBER_ITERATIONS);
  let famOffset = new Map<string, number>();
  let catOffset = new Map<string, number>();
  let res = res0.slice();
  if (spec.family) {
    famOffset = shrunkOffsets(rows.map((p) => evidenceGroup(p.category)), res, FAMILY_PRIOR_N);
    res = res.map((r, i) => r - (famOffset.get(evidenceGroup(rows[i]!.category)) ?? 0));
  }
  if (spec.category) {
    catOffset = shrunkOffsets(rows.map((p) => p.category), res, CATEGORY_PRIOR_N);
    res = res.map((r, i) => r - (catOffset.get(rows[i]!.category ?? '(none)') ?? 0));
  }
  // combined offset per row = family + exact category; recentre so offsets do not move the intercept
  const offsets = rows.map((p) => (famOffset.get(evidenceGroup(p.category)) ?? 0) + (catOffset.get(p.category ?? '(none)') ?? 0));
  const recentre = mean(offsets);
  const finalRes = res0.map((r, i) => r - (offsets[i]! - recentre));
  return { spec, beta, famOffset, catOffset, recentre, cutoff, residQ: widenedQuantiles(finalRes) };
}

/** Predicted log10 market cap for any protocol under a fitted value variant. */
export function predictLogCap(fit: ValueFit, p: SnapshotProtocol, age: number | null): number {
  if (fit.spec.flat) return Math.log10(Math.max(p.tvl_usd, 1) * FLAT_TVL_RATIO);
  const x = valueFeatureRow(p, age, fit.spec);
  const base = x.reduce((s, v, j) => s + v * fit.beta[j]!, 0);
  const off = (fit.famOffset.get(evidenceGroup(p.category)) ?? 0) + (fit.catOffset.get(p.category ?? '(none)') ?? 0) - fit.recentre;
  return base + off;
}

// ---------------------------------------------------------------- value validation

export interface ValueTermEval {
  term: string;
  label: string;
  fold_rmse: [number, number];
  loo_miss: number;
  wf_miss: number;
  wf_rmse: number;
  improved: boolean;
  kept: boolean;
}

export const VALUE_TERMS: { term: string; label: string; spec: ValueSpec }[] = [
  { term: 'flat', label: 'flat 0.25x TVL', spec: { flat: true, family: false, category: false, growth: false, age: false, chains: false } },
  { term: 'size', label: '+ log size curve', spec: { flat: false, family: false, category: false, growth: false, age: false, chains: false } },
  { term: 'family', label: '+ family offset', spec: { flat: false, family: true, category: false, growth: false, age: false, chains: false } },
  { term: 'category', label: '+ category offset', spec: { flat: false, family: true, category: true, growth: false, age: false, chains: false } },
  { term: 'growth', label: '+ 7d growth', spec: { flat: false, family: true, category: true, growth: true, age: false, chains: false } },
  { term: 'age', label: '+ age', spec: { flat: false, family: true, category: true, growth: false, age: true, chains: false } },
  { term: 'chains', label: '+ chain count', spec: { flat: false, family: true, category: true, growth: false, age: false, chains: true } },
];

const FINAL_VALUE_SPEC = VALUE_TERMS[3]!.spec;

function rms(xs: number[]): number {
  return Math.sqrt(mean(xs.map((x) => x * x)));
}

function missRatio(errs: number[]): number {
  return median(errs.map((e) => Math.pow(10, Math.abs(e)))) ?? 1;
}

interface ValueMetrics {
  foldRmseA: number;
  foldRmseB: number;
  looMiss: number;
  wfMiss: number;
  wfRmse: number;
}

function evalValueVariant(comps: SnapshotProtocol[], asOf: string, spec: ValueSpec): ValueMetrics {
  const actual = (p: SnapshotProtocol) => Math.log10(Math.max(p.mcap_usd ?? 1, 1));
  const foldErr = (trainOn: 0 | 1): number => {
    const train = comps.filter((p) => slugParity(p.slug) === trainOn);
    const test = comps.filter((p) => slugParity(p.slug) !== trainOn);
    const fit = fitValueModel(train, asOf, spec);
    return rms(test.map((p) => predictLogCap(fit, p, ageDays(asOf, p.listed_at)) - actual(p)));
  };
  const looErrs = comps.map((p, i) => {
    const fit = fitValueModel(comps.filter((_, j) => j !== i), asOf, spec);
    return predictLogCap(fit, p, ageDays(asOf, p.listed_at)) - actual(p);
  });
  const ordered = comps
    .filter((p) => p.listed_at !== null)
    .sort((a, b) => (a.listed_at ?? '').localeCompare(b.listed_at ?? '') || a.slug.localeCompare(b.slug));
  const wfErrs: number[] = [];
  for (let k = ROLLING_MIN_TRAIN; k < ordered.length; k++) {
    const fit = fitValueModel(ordered.slice(0, k), asOf, spec);
    const p = ordered[k]!;
    wfErrs.push(predictLogCap(fit, p, ageDays(asOf, p.listed_at)) - actual(p));
  }
  return {
    foldRmseA: foldErr(0),
    foldRmseB: foldErr(1),
    looMiss: missRatio(looErrs),
    wfMiss: missRatio(wfErrs),
    wfRmse: rms(wfErrs),
  };
}

/** Rolling-origin band honesty for the final spec: one-step-ahead coverage of widened training bands. */
function rollingCoverage(comps: SnapshotProtocol[], asOf: string, spec: ValueSpec): { points: number; cov_inner: number; cov_outer: number } {
  const ordered = comps
    .filter((p) => p.listed_at !== null)
    .sort((a, b) => (a.listed_at ?? '').localeCompare(b.listed_at ?? '') || a.slug.localeCompare(b.slug));
  let inner = 0;
  let outer = 0;
  let n = 0;
  for (let k = ROLLING_MIN_TRAIN; k < ordered.length; k++) {
    const fit = fitValueModel(ordered.slice(0, k), asOf, spec);
    const p = ordered[k]!;
    const pred = predictLogCap(fit, p, ageDays(asOf, p.listed_at));
    const y = Math.log10(Math.max(p.mcap_usd ?? 1, 1));
    if (y >= pred + fit.residQ.q25 && y <= pred + fit.residQ.q75) inner++;
    if (y >= pred + fit.residQ.q10 && y <= pred + fit.residQ.q90) outer++;
    n++;
  }
  return { points: n, cov_inner: n === 0 ? 0 : inner / n, cov_outer: n === 0 ? 0 : outer / n };
}

// ---------------------------------------------------------------- odds model

export interface OddsSpec {
  age: boolean;
  age2: boolean;
  size: boolean;
  growth: boolean;
  famtok: boolean;
  family: boolean;
  chains: boolean;
}

interface OddsPopRow {
  p: SnapshotProtocol;
  age: number;
  y: number;
}

export interface OddsFit {
  spec: OddsSpec;
  groups: string[];
  famPos: Map<string, number>;
  beta: number[];
  means: number[];
  stds: number[];
  names: string[];
}

/** Family = the lowercase first hyphen-separated slug root: 'aave-v3' and 'aave' share the root 'aave'. */
function slugRoot(slug: string): string {
  return (slug.split('-')[0] ?? slug).toLowerCase();
}

function oddsPopulation(snapshot: Snapshot): OddsPopRow[] {
  return snapshot.protocols
    .filter((p) => p.listed_at !== null && (!isPreToken(p) || isIndependentPreToken(p)))
    .map((p) => ({ p, age: ageDays(snapshot.as_of, p.listed_at) ?? 0, y: isPreToken(p) ? 0 : 1 }));
}

/** Continuous terms first (standardised), then the binary family-token flag, then
 * evidence-group dummies omitting the first group. `famtok` is 1 when another
 * token-recorded row shares the slug root — computed inside each fit so training
 * windows only see positives known to that window. */
function oddsFeatureRow(row: OddsPopRow, spec: OddsSpec, groups: string[], famtok: number): number[] {
  const f: number[] = [];
  const a = Math.log1p(row.age) / Math.log1p(MATURE_DAYS);
  if (spec.age) f.push(a);
  if (spec.age2) f.push(a * a);
  if (spec.size) f.push(Math.log10(Math.max(row.p.tvl_usd, 1)));
  if (spec.growth) f.push(clamp(finite(row.p.change_7d, 0), -GROWTH_CLAMP, GROWTH_CLAMP) / GROWTH_CLAMP);
  if (spec.chains) f.push(Math.log1p(row.p.chains.length));
  if (spec.famtok) f.push(famtok);
  if (spec.family) {
    const g = evidenceGroup(row.p.category);
    for (const grp of groups.slice(1)) f.push(g === grp ? 1 : 0);
  }
  return f;
}

function oddsContinuousCount(spec: OddsSpec): number {
  return (spec.age ? 1 : 0) + (spec.age2 ? 1 : 0) + (spec.size ? 1 : 0) + (spec.growth ? 1 : 0) + (spec.chains ? 1 : 0);
}

function oddsFeatureNames(spec: OddsSpec, groups: string[]): string[] {
  const names = ['intercept'];
  if (spec.age) names.push('log age');
  if (spec.age2) names.push('log age²');
  if (spec.size) names.push('log10 TVL');
  if (spec.growth) names.push('clamped 7d growth');
  if (spec.chains) names.push('log chain count');
  if (spec.famtok) names.push('family token evidence');
  if (spec.family) for (const g of groups.slice(1)) names.push(`group: ${g}`);
  return names;
}

/** Family-token flag for a row against a fit's recorded-positive root counts. */
function famtokOf(row: OddsPopRow, famPos: Map<string, number>): number {
  return (famPos.get(slugRoot(row.p.slug)) ?? 0) - row.y > 0 ? 1 : 0;
}

/** Ridge logistic regression by damped Newton/IRLS iterations; means/stds come from the training rows. */
function fitOdds(rows: OddsPopRow[], spec: OddsSpec): OddsFit {
  const groups = [...new Set(rows.map((r) => evidenceGroup(r.p.category)))].sort((a, b) => a.localeCompare(b));
  const famPos = new Map<string, number>();
  if (spec.famtok) for (const r of rows) if (r.y === 1) famPos.set(slugRoot(r.p.slug), (famPos.get(slugRoot(r.p.slug)) ?? 0) + 1);
  const raw = rows.map((r) => oddsFeatureRow(r, spec, groups, spec.famtok ? famtokOf(r, famPos) : 0));
  const ncont = oddsContinuousCount(spec);
  const means = new Array<number>(ncont).fill(0);
  const stds = new Array<number>(ncont).fill(1);
  for (let j = 0; j < ncont; j++) means[j] = mean(raw.map((f) => f[j]!));
  for (let j = 0; j < ncont; j++) {
    const v = mean(raw.map((f) => (f[j]! - means[j]!) ** 2));
    stds[j] = v > 1e-12 ? Math.sqrt(v) : 1;
  }
  const X = raw.map((f) => [1, ...f.map((v, j) => (j < ncont ? (v - means[j]!) / stds[j]! : v))]);
  const y = rows.map((r) => r.y);
  const pcols = X[0]!.length;
  let beta = new Array<number>(pcols).fill(0);
  for (let it = 0; it < 60; it++) {
    const eta = X.map((xi) => clamp(xi.reduce((s, x, j) => s + x * beta[j]!, 0), -25, 25));
    const pr = eta.map((e) => 1 / (1 + Math.exp(-e)));
    const w = pr.map((pi) => Math.max(pi * (1 - pi), 1e-5));
    const g = new Array<number>(pcols).fill(0);
    for (let i = 0; i < X.length; i++) {
      const d = y[i]! - pr[i]!;
      for (let j = 0; j < pcols; j++) g[j]! += X[i]![j]! * d;
    }
    for (let j = 1; j < pcols; j++) g[j]! -= ODDS_LAMBDA * beta[j]!;
    const H: number[][] = Array.from({ length: pcols }, () => new Array<number>(pcols).fill(0));
    for (let i = 0; i < X.length; i++) {
      const xi = X[i]!;
      for (let j = 0; j < pcols; j++) for (let k = j; k < pcols; k++) H[j]![k]! += w[i]! * xi[j]! * xi[k]!;
    }
    for (let j = 0; j < pcols; j++) for (let k = 0; k < j; k++) H[j]![k] = H[k]![j]!;
    for (let j = 1; j < pcols; j++) H[j]![j]! += ODDS_LAMBDA;
    const step = solveSystem(H, g);
    let maxStep = 0;
    for (let j = 0; j < pcols; j++) { beta[j]! += step[j]!; maxStep = Math.max(maxStep, Math.abs(step[j]!)); }
    if (maxStep < 1e-8) break;
  }
  return { spec, groups, famPos, beta, means, stds, names: oddsFeatureNames(spec, groups) };
}

export function predictTokenOdds(fit: OddsFit, p: SnapshotProtocol, age: number | null): number {
  const row: OddsPopRow = { p, age: age ?? UNKNOWN_AGE_DAYS, y: 0 };
  const f = oddsFeatureRow(row, fit.spec, fit.groups, fit.spec.famtok ? famtokOf(row, fit.famPos) : 0);
  const x = [1, ...f.map((v, j) => (j < fit.means.length ? (v - fit.means[j]!) / fit.stds[j]! : v))];
  const eta = clamp(x.reduce((s, v, j) => s + v * fit.beta[j]!, 0), -25, 25);
  return 1 / (1 + Math.exp(-eta));
}

// ---------------------------------------------------------------- odds validation

export interface OddsTermEval {
  term: string;
  label: string;
  fold_brier: [number, number];
  fold_auc: [number, number];
  wf_brier: number;
  wf_auc: number;
  improved: boolean;
  kept: boolean;
}

const ODDS_TERM_ORDER: { term: string; label: string; key: keyof OddsSpec }[] = [
  { term: 'base', label: 'base rate', key: 'age' },
  { term: 'age', label: '+ log age', key: 'age' },
  { term: 'age2', label: '+ age² curvature', key: 'age2' },
  { term: 'size', label: '+ size', key: 'size' },
  { term: 'growth', label: '+ 7d growth', key: 'growth' },
  { term: 'famtok', label: '+ family token evidence', key: 'famtok' },
  { term: 'family', label: '+ family groups', key: 'family' },
  { term: 'chains', label: '+ chain count', key: 'chains' },
];

function auc(ps: number[], ys: number[]): number {
  const pairs = ps.map((p, i) => ({ p, y: ys[i]! })).sort((a, b) => a.p - b.p);
  let rankSum = 0;
  let i = 0;
  while (i < pairs.length) {
    let j = i;
    while (j + 1 < pairs.length && pairs[j + 1]!.p === pairs[i]!.p) j++;
    const avgRank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) if (pairs[k]!.y === 1) rankSum += avgRank;
    i = j + 1;
  }
  const pos = ys.filter((v) => v === 1).length;
  const neg = ys.length - pos;
  if (pos === 0 || neg === 0) return 0.5;
  return (rankSum - (pos * (pos + 1)) / 2) / (pos * neg);
}

function brier(ps: number[], ys: number[]): number {
  return mean(ps.map((p, i) => (p - ys[i]!) ** 2));
}

interface OddsMetrics {
  foldBrierA: number;
  foldBrierB: number;
  foldAucA: number;
  foldAucB: number;
  wfBrier: number;
  wfAuc: number;
}

function evalOddsVariant(rows: OddsPopRow[], spec: OddsSpec): OddsMetrics {
  const fold = (trainOn: 0 | 1): { b: number; a: number } => {
    const train = rows.filter((r) => slugParity(r.p.slug) === trainOn);
    const test = rows.filter((r) => slugParity(r.p.slug) !== trainOn);
    const fit = fitOdds(train, spec);
    const ps = test.map((r) => predictTokenOdds(fit, r.p, r.age));
    return { b: brier(ps, test.map((r) => r.y)), a: auc(ps, test.map((r) => r.y)) };
  };
  const fa = fold(0);
  const fb = fold(1);
  // rolling-origin: fit on the first 60% of the chronological order, then repeatedly
  // refit and score the next ODDS_WF_BLOCK rows, aggregating every out-of-sample call
  const ordered = rows.slice().sort((a2, b2) => (a2.p.listed_at ?? '').localeCompare(b2.p.listed_at ?? '') || a2.p.slug.localeCompare(b2.p.slug));
  const cut = Math.floor(ordered.length * ODDS_WF_TRAIN_FRAC);
  const ps: number[] = [];
  const ys: number[] = [];
  for (let k = cut; k < ordered.length; k += ODDS_WF_BLOCK) {
    const fit = fitOdds(ordered.slice(0, k), spec);
    for (const r of ordered.slice(k, k + ODDS_WF_BLOCK)) {
      ps.push(predictTokenOdds(fit, r.p, r.age));
      ys.push(r.y);
    }
  }
  return {
    foldBrierA: fa.b, foldAucA: fa.a,
    foldBrierB: fb.b, foldAucB: fb.a,
    wfBrier: brier(ps, ys), wfAuc: auc(ps, ys),
  };
}

const NO_ODDS_TERMS: OddsSpec = { age: false, age2: false, size: false, growth: false, famtok: false, family: false, chains: false };

// ---------------------------------------------------------------- ledger classification

/** Why a token-recorded row is not a usable comp — the first failing form test, in check order. */
function formReason(p: SnapshotProtocol): string {
  const c = p.category ?? '';
  if (EXCLUDED_CATEGORIES.has(c)) return `${c.toLowerCase()} category`;
  if (VERSIONED.test(p.name)) return 'versioned release name';
  if (WRAPPED_WORD.test(p.name)) return 'wrapped/staked name';
  if (EXCHANGE_PREFIX.test(p.name)) return 'exchange-issued name';
  return 'non-independent form';
}

const ASIDE_REASON: Record<ReturnType<typeof setAsideBucket>, string> = {
  liquid_staking: 'pre-token, but a liquid staking/restaking product — never ranked',
  bridge: 'pre-token, but a bridge — never ranked',
  exchange: 'pre-token, but an exchange-issued product — never ranked',
  versioned_wrapped: 'pre-token, but a versioned/wrapped release — never ranked',
};

const LEDGER_BUCKET_ORDER: LedgerBucket[] = [
  'ranked_watchlist', 'ranked_off_floor', 'ranked_below_floor',
  'comp', 'recorded_no_cap', 'recorded_form', 'recorded_extreme',
  'aside_liquid_staking', 'aside_bridge', 'aside_exchange', 'aside_versioned_wrapped',
];

/** Every snapshot row, once: its bucket under the exact same rules the accounting counts, a
 * one-line reason, and its board rank when it was ranked. */
export function universeLedger(snapshot: Snapshot, rankBySlug: Map<string, number>): LedgerRow[] {
  const floorTxt = `$${Math.round(snapshot.floor_usd / 1e6)}M`;
  const rows: LedgerRow[] = snapshot.protocols.map((p) => {
    const base = {
      slug: p.slug, name: p.name, category: p.category, chains: p.chains,
      tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, change_7d: p.change_7d,
      listed_at: p.listed_at, age_days: ageDays(snapshot.as_of, p.listed_at),
      rank: rankBySlug.get(p.slug) ?? null,
    };
    if (isIndependentPreToken(p)) {
      if (snapshot.watchlist.includes(p.slug)) {
        return { ...base, bucket: 'ranked_watchlist' as const, reason: 'on the snapshot watchlist · independent pre-token' };
      }
      if (p.tvl_usd >= snapshot.floor_usd) {
        return { ...base, bucket: 'ranked_off_floor' as const, reason: `independent pre-token · TVL at or above the ${floorTxt} floor` };
      }
      return { ...base, bucket: 'ranked_below_floor' as const, reason: `independent pre-token · below the ${floorTxt} floor` };
    }
    if (isPreToken(p)) {
      const b = setAsideBucket(p);
      return { ...base, bucket: `aside_${b}` as LedgerBucket, reason: ASIDE_REASON[b] };
    }
    if (p.mcap_usd === null || p.mcap_usd <= 0) {
      return { ...base, bucket: 'recorded_no_cap' as const, reason: 'records a token but no positive market cap — cannot price a comp' };
    }
    if (!isIndependentForm(p)) {
      return { ...base, bucket: 'recorded_form' as const, reason: `records a token · ${formReason(p)} — not a like-for-like comp` };
    }
    const ratio = p.mcap_usd / p.tvl_usd;
    if (!(Number.isFinite(ratio) && ratio > 0 && ratio < 10)) {
      return { ...base, bucket: 'recorded_extreme' as const, reason: `records a token · cap/TVL ×${round4(ratio)} outside 0–10 — excluded comp` };
    }
    return { ...base, bucket: 'comp' as const, reason: `priced comp · cap/TVL ×${round4(ratio)}` };
  });
  const order = new Map(LEDGER_BUCKET_ORDER.map((b, i) => [b, i]));
  rows.sort((a, b) => (order.get(a.bucket)! - order.get(b.bucket)!)
    || ((a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER))
    || (b.tvl_usd - a.tvl_usd) || a.slug.localeCompare(b.slug));
  return rows;
}

// ---------------------------------------------------------------- farm economics

export type Verdict = 'FARM' | 'MARGINAL' | 'SKIP';

export interface FarmScenario {
  cap_usd: number;
  drop_share: number;
  horizon_weeks: number;
}

export const DEFAULT_FARM_SCENARIO: FarmScenario = { cap_usd: 10_000, drop_share: 0.08, horizon_weeks: 12 };

export interface FarmEconomics {
  capital_usd: number;
  drop_share: number;
  horizon_weeks: number;
  tx_fee_usd: number;
  gross_reward_usd: number;
  fees_usd: number;
  benchmark_carry_usd: number;
  net_after_fees_usd: number;
  net_after_benchmark_usd: number;
  hours: number;
  net_per_hour_usd: number;
  verdict: Verdict;
}

const ULTRA_LOW_FEE = new Set(['solana', 'sui', 'aptos', 'near', 'tron', 'monad', 'ink', 'sonic']);
const CHEAP_CHAIN = new Set([
  'arbitrum', 'optimism', 'base', 'polygon', 'polygon zkevm', 'binance', 'bsc', 'opbnb', 'avalanche',
  'fantom', 'gnosis', 'celo', 'linea', 'scroll', 'zksync era', 'starknet', 'mantle', 'blast', 'mode',
  'manta', 'taiko', 'boba', 'metis', 'aurora', 'cronos', 'hyperliquid l1', 'berachain', 'sei', 'katana',
  'plasma', 'unichain', 'world chain', 'abstract', 'soneium', 'zora', 'lisk', 'mint', 'gravity',
  'robinhood chain', 'flare', 'moonbeam', 'moonriver', 'kava', 'canto', 'core', 'ronin', 'harmony',
  'eos', 'algorand', 'stellar', 'hedera', 'tezos', 'flow', 'ton', 'cardano', 'iotex', 'oasys',
]);

function chainTxFee(chain: string): number {
  const c = chain.toLowerCase();
  if (ULTRA_LOW_FEE.has(c)) return 0.25;
  if (c === 'ethereum') return 3;
  if (c === 'bitcoin') return 4;
  if (CHEAP_CHAIN.has(c)) return 0.5;
  return 1;
}

function txFeeForChains(chains: string[]): number {
  if (chains.length === 0) return 1;
  return Math.min(...chains.map(chainTxFee));
}

/** Scenario economics: a scalable allocation, a community-drop share over a weekly-activity
 * horizon. One meaningful action per week plus entry and exit prices the fee budget; hands-on
 * time is 45min setup/exit plus 10min per week. Verdict hurdles: the net must beat a 4% annual
 * cash benchmark AND reach $25/hour of hands-on time. */
export function farmEconomics(p: SnapshotProtocol, impliedUsd: number, scenario: FarmScenario = DEFAULT_FARM_SCENARIO): FarmEconomics {
  const capital = Math.min(scenario.cap_usd, p.tvl_usd * 0.0002);
  const txFee = txFeeForChains(p.chains);
  const gross = impliedUsd * scenario.drop_share * (capital / (p.tvl_usd + capital));
  const fees = (scenario.horizon_weeks + 2) * txFee;
  const hours = 0.75 + (scenario.horizon_weeks * 10) / 60;
  const benchmark = capital * 0.04 * (scenario.horizon_weeks / 52);
  const netFees = gross - fees;
  const netBench = netFees - benchmark;
  const nph = netFees / hours;
  const verdict: Verdict = netBench > 0 && nph >= 25 ? 'FARM' : netFees > 0 ? 'MARGINAL' : 'SKIP';
  return {
    capital_usd: round2(capital),
    drop_share: scenario.drop_share,
    horizon_weeks: scenario.horizon_weeks,
    tx_fee_usd: txFee,
    gross_reward_usd: round2(gross),
    fees_usd: round2(fees),
    benchmark_carry_usd: round2(benchmark),
    net_after_fees_usd: round2(netFees),
    net_after_benchmark_usd: round2(netBench),
    hours: round2(hours),
    net_per_hour_usd: round2(nph),
    verdict,
  };
}

// ---------------------------------------------------------------- farm plan text

function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

function gasFor(p: SnapshotProtocol): string {
  const fee = txFeeForChains(p.chains);
  return fee <= 0.25 ? `about $${fee.toFixed(2)} per transaction`
    : fee <= 0.5 ? `about $${fee.toFixed(2)} per transaction`
    : `about $${fee.toFixed(0)} per transaction`;
}

function usd(n: number): string {
  return `$${Math.round(n).toLocaleString('en-US')}`;
}

interface FarmStep {
  action: string;
  cost: string;
  time: string;
}

function coreAction(p: SnapshotProtocol, capital: string, chain: string): { action: string; recurring: string; unwind: string } {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('risk curator') || c.includes('allocator') || c.includes('liquidity manager')) return {
    action: `Deposit ${capital} of USDC or the chain's blue-chip asset into one ${name} vault on ${chain}; pick the deepest withdrawal liquidity, not the highest advertised yield.`,
    recurring: `Rebalance or add $25 once a week, keeping the vault receipt in this wallet so the usage history stays continuous.`,
    unwind: `Test a small withdrawal before the position grows; if the vault queues exits, record the delay and keep liquid funds outside it.`,
  };
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return {
    action: `Supply ${capital} of USDC or a blue-chip asset to ${name} on ${chain}; if permitted, borrow under 20% loan-to-value for a second measurable interaction.`,
    recurring: `Repay a little or supply $25 each week, checking utilisation and liquidation price before every transaction.`,
    unwind: `Repay the borrow first, then withdraw the collateral in two steps so one full exit path is proven.`,
  };
  if (c.includes('dex') || c.includes('yield') || c.includes('farm')) return {
    action: `Add ${capital} of liquidity to a major ${name} pool on ${chain}, preferring a stable or blue-chip pair with real volume.`,
    recurring: `Claim or reinvest rewards weekly if the app has them; otherwise make a small liquidity adjustment to stay active.`,
    unwind: `Remove a small slice first to measure slippage; keep the rest only while impermanent loss stays acceptable.`,
  };
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('basis')) return {
    action: `Deposit ${capital} of margin on ${name} and open a small hedged position on ${chain}; keep leverage low enough that fees and funding cannot force a close.`,
    recurring: `Adjust or close-and-reopen one small position weekly, recording funding, fees and fill quality.`,
    unwind: `Close the hedge in liquid hours, test-withdraw a little margin first, and keep a fee buffer for the exit.`,
  };
  if (c.includes('rwa')) return {
    action: `Mint or buy ${capital} of the yield asset issued through ${name} on ${chain}, choosing the asset with the clearest redemption terms.`,
    recurring: `Hold it in the farming wallet and make one small transfer, mint or redemption check each week where permitted.`,
    unwind: `Read the redemption window before entering; test a small redemption and treat the rest as illiquid until it clears.`,
  };
  if (c.includes('prediction')) return {
    action: `Fund ${name} with ${capital} and take one small, clearly priced position instead of spreading dust across illiquid markets.`,
    recurring: `Review the position weekly; trade only when the price has moved enough to cover fees and spread.`,
    unwind: `Exit before resolution if liquidity is thin; otherwise redeem promptly and withdraw the balance.`,
  };
  if (c.includes('chain') || c.includes('payment')) return {
    action: `Move ${capital} onto ${name} on ${chain} and use its main payment, staking or application flow once with a fresh wallet.`,
    recurring: `Make one small transfer or app interaction each week from the same wallet — meaningful but not risky.`,
    unwind: `Keep a native-token reserve for the exit transaction and test the bridge or withdrawal path early.`,
  };
  if (c.includes('insurance')) return {
    action: `Buy ${capital} of cover or provide small cover capital through ${name} on ${chain}, reading the policy trigger before confirming.`,
    recurring: `Review coverage weekly and renew, adjust or withdraw a small amount so the account shows repeated use.`,
    unwind: `Let cover expire or test a small withdrawal first; never assume the policy token is liquid.`,
  };
  return {
    action: `Deposit or use ${capital} through ${name}'s main product on ${chain}, using the flow the app itself presents as primary.`,
    recurring: `Repeat one real product action each week from the same wallet, sized near $25 when allowed.`,
    unwind: `Test a small withdrawal or exit before scaling up; record queues, fees and slippage.`,
  };
}

function stepText(step: FarmStep): string {
  const s = `${step.action} Cost: ${step.cost}. Time: ${step.time}.`;
  return s.length > 600 ? `${s.slice(0, 596)}...` : s;
}

/** Concrete plans derive from category, chain, TVL and momentum. The cadence matches the
 * scenario economics: one meaningful action per week over the horizon plus entry and exit. */
export function farmSteps(p: SnapshotProtocol, capitalUsd: number, horizonWeeks = DEFAULT_FARM_SCENARIO.horizon_weeks): string[] {
  const chain = chainOf(p);
  const capital = usd(capitalUsd);
  const gas = gasFor(p);
  const core = coreAction(p, capital, chain);
  const momentum = p.change_7d === null ? ''
    : p.change_7d >= 10 ? ` TVL up ${round4(p.change_7d)}% in 7 days — rising competition; early continuous use beats size.`
    : p.change_7d <= -10 ? ` TVL down ${round4(p.change_7d)}% in 7 days — stay small and review outflows weekly before adding.`
    : '';
  return [
    {
      action: `Open ${p.name} only via its verified site or a link its official docs publish, and confirm the app or contract address on that page — never a link from a message, ad or search.`,
      cost: 'no cost — it guards against a spoofed contract',
      time: '5 minutes, once',
    },
    {
      action: `Create a fresh farming wallet for ${p.name}; keep the seed phrase offline and fund only risk capital plus gas — ${gas} on ${chain}.`,
      cost: `gas funding at ${gas}`,
      time: '10 minutes',
    },
    {
      action: core.action,
      cost: `${capital} plus ${gas}`,
      time: '20 min for the first transaction',
    },
    {
      action: `Before scaling up, log the baseline: wallet, chain (${chain}), the ${p.name} position, its first transaction hash and cost basis — every later action and exit reconciles to it.`,
      cost: 'no cost',
      time: '5 minutes after the first transaction',
    },
    {
      action: core.recurring,
      cost: `one transaction weekly at ${gas}`,
      time: '10 minutes each week',
    },
    {
      action: `One meaningful action a week for all ${horizonWeeks} weeks — steady cadence beats a same-day burst and is what the scenario prices.${momentum}`,
      cost: `${capital} exposed to protocol and market risk`,
      time: `${horizonWeeks} weeks`,
    },
    {
      action: `Weekly, open ${p.name}'s app, docs or points page via its verified site; record any points, roles or tiers, check TVL drift against the exit rule, and never pay a third party for rewards.`,
      cost: 'no transaction cost',
      time: '5 minutes each week',
    },
    {
      action: core.unwind,
      cost: `test exit plus ${gas}`,
      time: `15 minutes, then the protocol's withdrawal window`,
    },
    {
      action: `Log each session — date, hash, fee, reason — and review before adding; stop if the product or withdrawal terms change. Amounts are a scalable scenario allocation, not financial advice.`,
      cost: 'no capital cost',
      time: '5 minutes after each session',
    },
    {
      action: `After the final ${p.name} withdrawal, revoke unneeded approvals on ${chain} via the wallet/explorer approval checker, reconcile the ledger, and archive it as the evidence file.`,
      cost: `${gas} per revocation`,
      time: '15 min once the exit completes',
    },
  ].map(stepText);
}

// ---------------------------------------------------------------- bootstrap

/** Deterministic bootstrap of the final value model: refit on resampled comps, keep odds fixed. */
function bootstrapRanks(
  comps: SnapshotProtocol[],
  rows: { p: SnapshotProtocol; age: number | null; odds: number }[],
  asOf: string,
  seedText: string,
): Map<string, { p10: number; p90: number }> {
  const rng = makeLcg(hash32(seedText));
  const rankSamples = new Map<string, number[]>();
  for (const r of rows) rankSamples.set(r.p.slug, []);
  for (let it = 0; it < BOOTSTRAP_ITERATIONS; it++) {
    const sample: SnapshotProtocol[] = [];
    for (let i = 0; i < comps.length; i++) sample.push(comps[Math.floor(rng() * comps.length)]!);
    const fit = fitValueModel(sample, asOf, FINAL_VALUE_SPEC);
    const scored = rows.map((r) => ({
      slug: r.p.slug,
      implied: Math.pow(10, predictLogCap(fit, r.p, r.age)) * r.odds,
    }));
    scored.sort((a, b) => b.implied - a.implied || a.slug.localeCompare(b.slug));
    scored.forEach((s, i) => rankSamples.get(s.slug)!.push(i + 1));
  }
  const out = new Map<string, { p10: number; p90: number }>();
  for (const [slug, ranks] of rankSamples) {
    const sorted = ranks.slice().sort((a, b) => a - b);
    out.set(slug, {
      p10: Math.round(quantile(sorted, 0.1) ?? 0),
      p90: Math.round(quantile(sorted, 0.9) ?? 0),
    });
  }
  return out;
}

// ---------------------------------------------------------------- board + radar rows

export interface FarmEcon {
  capital_usd: number;
  drop_share: number;
  horizon_weeks: number;
  tx_fee_usd: number;
  gross_reward_usd: number;
  fees_usd: number;
  benchmark_carry_usd: number;
  net_after_fees_usd: number;
  net_after_benchmark_usd: number;
  hours: number;
  net_per_hour_usd: number;
  verdict: Verdict;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  on_watchlist: boolean;
  age_days: number | null;
  evidence_group: string;
  launch_value_usd: number;
  token_odds: number;
  implied_value_usd: number;
  value_p10_usd: number;
  value_p25_usd: number;
  value_p75_usd: number;
  value_p90_usd: number;
  rank_p10: number;
  rank_p90: number;
  comp_family_n: number;
  comp_category_n: number;
  econ: FarmEcon;
  farm_steps: string[];
}

/** Per-row counterfactuals: implied expected value under one perturbation at a time, priced by
 * the final fitted value and odds models exactly like the baseline. */
export interface Counterfactuals {
  tvl_half_usd: number;
  tvl_double_usd: number;
  growth_down_usd: number;
  growth_up_usd: number;
  age_plus_usd: number;
}

export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  on_watchlist: boolean;
  evidence_group: string;
  launch_value_usd: number;
  token_odds: number;
  implied_value_usd: number;
  value_p10_usd: number;
  value_p25_usd: number;
  value_p75_usd: number;
  value_p90_usd: number;
  rank_p10: number;
  rank_p90: number;
  comp_family_n: number;
  comp_category_n: number;
  capital_usd: number;
  drop_share: number;
  horizon_weeks: number;
  tx_fee_usd: number;
  gross_reward_usd: number;
  fees_usd: number;
  benchmark_carry_usd: number;
  net_after_fees_usd: number;
  net_after_benchmark_usd: number;
  hours: number;
  net_per_hour_usd: number;
  verdict: Verdict;
  counterfactuals: Counterfactuals;
  farm_steps: string[];
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  evidence_group: string;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  ratio: number | null;
  listed_at: string | null;
}

export interface ComparableRef {
  slug: string;
  name: string;
  category: string | null;
  mcap_usd: number;
  tvl_usd: number;
  ratio: number;
  loo_cap_usd: number;
  loo_miss: number;
}

export interface GroupEvidence {
  group: string;
  comp_n: number;
  offset: number;
  categories: { name: string; n: number; offset: number }[];
  examples: ComparableRef[];
}

/** The bucket every one of the snapshot's rows lands in exactly once — the same split
 * evidence.accounting counts, so a ledger sum reconciles to it field for field. */
export type LedgerBucket =
  | 'ranked_watchlist' | 'ranked_off_floor' | 'ranked_below_floor'
  | 'comp' | 'recorded_no_cap' | 'recorded_form' | 'recorded_extreme'
  | 'aside_liquid_staking' | 'aside_bridge' | 'aside_exchange' | 'aside_versioned_wrapped';

export interface LedgerRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  bucket: LedgerBucket;
  reason: string;
  rank: number | null;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  exit_weekly_drop_pct: number;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  ledger_size: number;
  rows: RadarRow[];
  live: LiveRow[];
  groups: GroupEvidence[];
  ledger: LedgerRow[];
}

export interface RadarEvidence {
  as_of: string;
  model_version: string;
  exit_weekly_drop_pct: number;
  accounting: UniverseAccounting;
  value_model: {
    comps: number;
    features: string[];
    spec: { growth: boolean; age: boolean; chains: boolean };
    ridge_lambda: number;
    huber_iterations: number;
    huber_cutoff: number;
    intercept: number;
    tvl_slope: number;
    beta: number[];
    family_prior: number;
    category_prior: number;
    recentre: number;
    family_offsets: Record<string, number>;
    category_offsets: Record<string, number>;
    residual_quantiles: ResidualQuantiles;
  };
  odds_model: {
    lambda: number;
    population: number;
    positives: number;
    base_rate: number;
    spec: OddsSpec;
    beta: number[];
    means: number[];
    stds: number[];
    groups: string[];
    fam_pos: Record<string, number>;
    names: string[];
    unknown_age_days: number;
    mature_days: number;
    growth_clamp: number;
    clamp: [number, number];
    wf_train_frac: number;
    wf_block: number;
    wf_origins: number;
    keep_gate: { brier: number; auc: number };
    kept_terms: string[];
  };
  value_terms: ValueTermEval[];
  odds_terms: OddsTermEval[];
  honesty: {
    rolling_points: number;
    cov25_75: number;
    cov10_90: number;
    widen: number;
  };
  bootstrap: { iterations: number; seed: number };
  verdicts: { farm: number; marginal: number; skip: number };
  integrity: {
    rows: number;
    unique_slugs: number;
    ranks_monotonic: boolean;
    watchlist_covered: number;
    watchlist_size: number;
    ledger_rows: number;
    ledger_unique: number;
    implied_sum_usd: number;
    checksum: string;
  };
}

/** Leave-one-out held-out prediction for every usable comp under the final spec: the cap the
 * model would have given it unseen, and the fold it missed by. Stored once for peer evidence. */
function looCompPredictions(comps: SnapshotProtocol[], asOf: string, spec: ValueSpec): Map<string, { cap: number; miss: number }> {
  const out = new Map<string, { cap: number; miss: number }>();
  comps.forEach((p, i) => {
    const fit = fitValueModel(comps.filter((_, j) => j !== i), asOf, spec);
    const pred = predictLogCap(fit, p, ageDays(asOf, p.listed_at));
    const actual = Math.log10(Math.max(p.mcap_usd ?? 1, 1));
    out.set(p.slug, { cap: Math.pow(10, pred), miss: Math.pow(10, Math.abs(pred - actual)) });
  });
  return out;
}

/** Snapshot-wide 5th-percentile 7d TVL change — the worst-week tail a weekly exit check should trip on. */
function exitWeeklyDropPct(snapshot: Snapshot): number {
  const changes = snapshot.protocols.map((p) => p.change_7d).filter((c): c is number => c !== null).sort((a, b) => a - b);
  return round4(quantile(changes, 0.05) ?? 0);
}

function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p))
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug))
    .slice(0, 32)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      evidence_group: evidenceGroup(p.category),
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      ratio: p.mcap_usd !== null && p.tvl_usd > 0 ? round4(p.mcap_usd / p.tvl_usd) : null,
      listed_at: p.listed_at,
    }));
}

function recordOf(map: Map<string, number>): Record<string, number> {
  const o: Record<string, number> = {};
  for (const [k, v] of [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]))) o[k] = round4(v);
  return o;
}

/** Same shape as recordOf but full precision — the browser re-derives values from these exactly. */
function recordOfRaw(map: Map<string, number>): Record<string, number> {
  const o: Record<string, number> = {};
  for (const [k, v] of [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]))) o[k] = v;
  return o;
}

function boardChecksum(board: BoardRow[]): string {
  let h = 0x811c9dc5;
  const s = board.map((r) => `${r.slug}:${r.implied_value_usd}`).join('|');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData; evidence: RadarEvidence } {
  const accounting = universeAccounting(snapshot);
  const { comps } = valueComps(snapshot);
  const asOf = snapshot.as_of;

  // ---- value model: validate every term, retain size + family + category
  const valueMetrics = VALUE_TERMS.map((v) => evalValueVariant(comps, asOf, v.spec));
  const valueTerms: ValueTermEval[] = VALUE_TERMS.map((v, i) => {
    const m = valueMetrics[i]!;
    const isRetainedTerm = v.term === 'size' || v.term === 'family' || v.term === 'category';
    // cumulative terms compare against the previous row; tested-only terms compare against
    // the retained model (the category row), since they are added to it one at a time
    const prev = isRetainedTerm ? valueMetrics[i - 1] : valueMetrics[3];
    const improved = prev === undefined ? false
      : (m.wfRmse < prev.wfRmse - 1e-9) || ((m.foldRmseA + m.foldRmseB) / 2 < (prev.foldRmseA + prev.foldRmseB) / 2 - 1e-9);
    return {
      term: v.term,
      label: v.label,
      fold_rmse: [round4(m.foldRmseA), round4(m.foldRmseB)],
      loo_miss: round4(m.looMiss),
      wf_miss: round4(m.wfMiss),
      wf_rmse: round4(m.wfRmse),
      improved,
      kept: isRetainedTerm,
    };
  });
  const valueFit = fitValueModel(comps, asOf, FINAL_VALUE_SPEC);
  const honesty = rollingCoverage(comps, asOf, FINAL_VALUE_SPEC);

  // ---- odds model: forward term selection on walk-forward evidence; each row tests
  // its term on top of the terms already retained, and is kept only if the held-out
  // gain clears the minimum-effect gate (rolling Brier -0.002 or rolling AUC +0.005)
  const pop = oddsPopulation(snapshot);
  const finalOddsSpec: OddsSpec = { ...NO_ODDS_TERMS };
  const oddsTerms: OddsTermEval[] = [];
  {
    let best = evalOddsVariant(pop, finalOddsSpec);
    oddsTerms.push({
      term: 'base', label: 'base rate',
      fold_brier: [round4(best.foldBrierA), round4(best.foldBrierB)],
      fold_auc: [round4(best.foldAucA), round4(best.foldAucB)],
      wf_brier: round4(best.wfBrier), wf_auc: round4(best.wfAuc),
      improved: false, kept: true,
    });
    for (const t of ODDS_TERM_ORDER.slice(1)) {
      const trial = { ...finalOddsSpec, [t.key]: true };
      const m = evalOddsVariant(pop, trial);
      const improved = m.wfAuc > best.wfAuc + 1e-9 || m.wfBrier < best.wfBrier - 1e-9;
      const kept = best.wfBrier - m.wfBrier >= ODDS_KEEP_BRIER || m.wfAuc - best.wfAuc >= ODDS_KEEP_AUC;
      if (kept) {
        finalOddsSpec[t.key] = true;
        best = m;
      }
      oddsTerms.push({
        term: t.term, label: t.label,
        fold_brier: [round4(m.foldBrierA), round4(m.foldBrierB)],
        fold_auc: [round4(m.foldAucA), round4(m.foldAucB)],
        wf_brier: round4(m.wfBrier), wf_auc: round4(m.wfAuc),
        improved, kept,
      });
    }
  }
  const oddsFit = fitOdds(pop, finalOddsSpec);

  // ---- score every independent pre-token row
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const onWatchlist = new Set(snapshot.watchlist);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = bySlug.get(slug);
    if (p) chosen.set(slug, p);
  }
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isIndependentPreToken(p)) chosen.set(p.slug, p);
  }
  const compFamN = new Map<string, number>();
  const compCatN = new Map<string, number>();
  for (const c of comps) {
    const g = evidenceGroup(c.category);
    compFamN.set(g, (compFamN.get(g) ?? 0) + 1);
    compCatN.set(c.category ?? '(none)', (compCatN.get(c.category ?? '(none)') ?? 0) + 1);
  }
  const scored = [...chosen.values()].map((p) => {
    const age = ageDays(asOf, p.listed_at);
    const predLog = predictLogCap(valueFit, p, age);
    const launch = Math.max(1, Math.round(Math.pow(10, predLog)));
    const odds = clamp(predictTokenOdds(oddsFit, p, age), 0.03, 0.97);
    const implied = Math.max(1, Math.round(launch * odds));
    return { p, age, predLog, launch, odds, implied };
  });
  scored.sort((a, b) => b.implied - a.implied || a.p.slug.localeCompare(b.p.slug));

  // Counterfactuals: re-price each row through the same fitted models with one input moved.
  const counterfactualOf = (s: { p: SnapshotProtocol; age: number | null }): Counterfactuals => {
    const price = (p: SnapshotProtocol, age: number | null): number => {
      const launch = Math.max(1, Math.round(Math.pow(10, predictLogCap(valueFit, p, age))));
      const odds = clamp(predictTokenOdds(oddsFit, p, age), 0.03, 0.97);
      return Math.max(1, Math.round(launch * odds));
    };
    const growth = s.p.change_7d ?? 0;
    return {
      tvl_half_usd: price({ ...s.p, tvl_usd: s.p.tvl_usd / 2 }, s.age),
      tvl_double_usd: price({ ...s.p, tvl_usd: s.p.tvl_usd * 2 }, s.age),
      growth_down_usd: price({ ...s.p, change_7d: growth - 20 }, s.age),
      growth_up_usd: price({ ...s.p, change_7d: growth + 20 }, s.age),
      age_plus_usd: price(s.p, (s.age ?? UNKNOWN_AGE_DAYS) + 365),
    };
  };

  const boot = bootstrapRanks(
    comps,
    scored.map((s) => ({ p: s.p, age: s.age, odds: s.odds })),
    asOf,
    `${asOf}|${MODEL_VERSION}|rank-range`,
  );

  const exitDropPct = exitWeeklyDropPct(snapshot);
  const looPreds = looCompPredictions(comps, asOf, FINAL_VALUE_SPEC);

  const cfBySlug = new Map<string, Counterfactuals>();
  const board: BoardRow[] = scored.map((s, i) => {
    cfBySlug.set(s.p.slug, counterfactualOf(s));
    const band = (q: number) => Math.max(1, Math.round(Math.pow(10, s.predLog + q)));
    const econ = farmEconomics(s.p, s.implied);
    const rr = boot.get(s.p.slug) ?? { p10: i + 1, p90: i + 1 };
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      mcap_usd: s.p.mcap_usd,
      listed_at: s.p.listed_at,
      gecko_id: s.p.gecko_id,
      symbol: s.p.symbol,
      token_status: 'pre-token',
      on_watchlist: onWatchlist.has(s.p.slug),
      age_days: s.age,
      evidence_group: evidenceGroup(s.p.category),
      launch_value_usd: s.launch,
      token_odds: round4(s.odds),
      implied_value_usd: s.implied,
      value_p10_usd: band(valueFit.residQ.q10),
      value_p25_usd: band(valueFit.residQ.q25),
      value_p75_usd: band(valueFit.residQ.q75),
      value_p90_usd: band(valueFit.residQ.q90),
      rank_p10: rr.p10,
      rank_p90: rr.p90,
      comp_family_n: compFamN.get(evidenceGroup(s.p.category)) ?? 0,
      comp_category_n: compCatN.get(s.p.category ?? '(none)') ?? 0,
      econ: {
        capital_usd: econ.capital_usd,
        drop_share: econ.drop_share,
        horizon_weeks: econ.horizon_weeks,
        tx_fee_usd: econ.tx_fee_usd,
        gross_reward_usd: econ.gross_reward_usd,
        fees_usd: econ.fees_usd,
        benchmark_carry_usd: econ.benchmark_carry_usd,
        net_after_fees_usd: econ.net_after_fees_usd,
        net_after_benchmark_usd: econ.net_after_benchmark_usd,
        hours: econ.hours,
        net_per_hour_usd: econ.net_per_hour_usd,
        verdict: econ.verdict,
      },
      farm_steps: farmSteps(s.p, econ.capital_usd),
    };
  });

  // ---- group evidence for the detail dialog's comparables table
  const groups: GroupEvidence[] = [...new Set(comps.map((c) => evidenceGroup(c.category)))].sort((a, b) => a.localeCompare(b)).map((g) => {
    const members = comps.filter((c) => evidenceGroup(c.category) === g);
    const cats = [...new Set(members.map((c) => c.category ?? '(none)'))].sort((a, b) => a.localeCompare(b)).map((name) => ({
      name,
      n: members.filter((c) => (c.category ?? '(none)') === name).length,
      offset: round4(valueFit.catOffset.get(name) ?? 0),
    }));
    return {
      group: g,
      comp_n: members.length,
      offset: round4(valueFit.famOffset.get(g) ?? 0),
      categories: cats,
      examples: members
        .slice()
        .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || a.slug.localeCompare(b.slug))
        .slice(0, 10)
        .map((c) => ({
          slug: c.slug,
          name: c.name,
          category: c.category,
          mcap_usd: c.mcap_usd ?? 0,
          tvl_usd: c.tvl_usd,
          ratio: round4((c.mcap_usd ?? 0) / c.tvl_usd),
          loo_cap_usd: Math.max(1, Math.round(looPreds.get(c.slug)?.cap ?? 0)),
          loo_miss: round4(looPreds.get(c.slug)?.miss ?? 1),
        })),
    };
  });

  const live = liveRows(snapshot);
  const early = board.filter((r) => !r.on_watchlist).length;
  const verdicts = { farm: 0, marginal: 0, skip: 0 };
  for (const r of board) {
    if (r.econ.verdict === 'FARM') verdicts.farm++;
    else if (r.econ.verdict === 'MARGINAL') verdicts.marginal++;
    else verdicts.skip++;
  }
  const boardSlugs = new Set(board.map((r) => r.slug));
  const ledger = universeLedger(snapshot, new Map(board.map((r) => [r.slug, r.rank])));

  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    exit_weekly_drop_pct: exitDropPct,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    ledger_size: ledger.length,
    rows: board.map((r) => ({
      rank: r.rank, slug: r.slug, name: r.name, category: r.category, chains: r.chains,
      tvl_usd: r.tvl_usd, change_7d: r.change_7d, listed_at: r.listed_at, age_days: r.age_days,
      on_watchlist: r.on_watchlist, evidence_group: r.evidence_group,
      launch_value_usd: r.launch_value_usd, token_odds: r.token_odds, implied_value_usd: r.implied_value_usd,
      value_p10_usd: r.value_p10_usd, value_p25_usd: r.value_p25_usd, value_p75_usd: r.value_p75_usd, value_p90_usd: r.value_p90_usd,
      rank_p10: r.rank_p10, rank_p90: r.rank_p90,
      comp_family_n: r.comp_family_n, comp_category_n: r.comp_category_n,
      capital_usd: r.econ.capital_usd, drop_share: r.econ.drop_share, horizon_weeks: r.econ.horizon_weeks,
      tx_fee_usd: r.econ.tx_fee_usd, gross_reward_usd: r.econ.gross_reward_usd, fees_usd: r.econ.fees_usd,
      benchmark_carry_usd: r.econ.benchmark_carry_usd,
      net_after_fees_usd: r.econ.net_after_fees_usd, net_after_benchmark_usd: r.econ.net_after_benchmark_usd,
      hours: r.econ.hours, net_per_hour_usd: r.econ.net_per_hour_usd,
      verdict: r.econ.verdict, counterfactuals: cfBySlug.get(r.slug)!, farm_steps: r.farm_steps,
    })),
    live,
    groups,
    ledger,
  };

  const keptOdds = ODDS_TERM_ORDER.filter((t) => t.term !== 'base' && finalOddsSpec[t.key]).map((t) => t.term);
  const evidence: RadarEvidence = {
    as_of: snapshot.as_of,
    model_version: MODEL_VERSION,
    exit_weekly_drop_pct: exitDropPct,
    accounting,
    value_model: {
      comps: comps.length,
      features: VALUE_FEATURES.slice(0, 2 + (FINAL_VALUE_SPEC.growth ? 1 : 0) + (FINAL_VALUE_SPEC.age ? 1 : 0) + (FINAL_VALUE_SPEC.chains ? 1 : 0)),
      spec: { growth: FINAL_VALUE_SPEC.growth, age: FINAL_VALUE_SPEC.age, chains: FINAL_VALUE_SPEC.chains },
      ridge_lambda: RIDGE_LAMBDA,
      huber_iterations: HUBER_ITERATIONS,
      huber_cutoff: round4(valueFit.cutoff),
      // full precision — the dashboard re-derives every launch value from these and reports the match
      intercept: valueFit.beta[0] ?? 0,
      tvl_slope: valueFit.beta[1] ?? 0,
      beta: valueFit.beta,
      family_prior: FAMILY_PRIOR_N,
      category_prior: CATEGORY_PRIOR_N,
      recentre: valueFit.recentre,
      family_offsets: recordOfRaw(valueFit.famOffset),
      category_offsets: recordOfRaw(valueFit.catOffset),
      residual_quantiles: {
        q10: round4(valueFit.residQ.q10), q25: round4(valueFit.residQ.q25), q50: round4(valueFit.residQ.q50),
        q75: round4(valueFit.residQ.q75), q90: round4(valueFit.residQ.q90),
      },
    },
    odds_model: {
      lambda: ODDS_LAMBDA,
      population: pop.length,
      positives: pop.filter((r) => r.y === 1).length,
      base_rate: round4(pop.filter((r) => r.y === 1).length / Math.max(pop.length, 1)),
      // full fitted fit — the dashboard re-derives every token-odds and implied value from this
      spec: finalOddsSpec,
      beta: oddsFit.beta,
      means: oddsFit.means,
      stds: oddsFit.stds,
      groups: oddsFit.groups,
      fam_pos: recordOf(oddsFit.famPos),
      names: oddsFit.names,
      unknown_age_days: UNKNOWN_AGE_DAYS,
      mature_days: MATURE_DAYS,
      growth_clamp: GROWTH_CLAMP,
      clamp: [0.03, 0.97],
      wf_train_frac: ODDS_WF_TRAIN_FRAC,
      wf_block: ODDS_WF_BLOCK,
      wf_origins: Math.ceil((pop.length - Math.floor(pop.length * ODDS_WF_TRAIN_FRAC)) / ODDS_WF_BLOCK),
      keep_gate: { brier: ODDS_KEEP_BRIER, auc: ODDS_KEEP_AUC },
      kept_terms: keptOdds,
    },
    value_terms: valueTerms,
    odds_terms: oddsTerms,
    honesty: {
      rolling_points: honesty.points,
      cov25_75: round4(honesty.cov_inner),
      cov10_90: round4(honesty.cov_outer),
      widen: BAND_WIDEN,
    },
    bootstrap: { iterations: BOOTSTRAP_ITERATIONS, seed: hash32(`${asOf}|${MODEL_VERSION}|rank-range`) },
    verdicts,
    integrity: {
      rows: board.length,
      unique_slugs: boardSlugs.size,
      ranks_monotonic: board.every((r, i) => r.rank === i + 1),
      watchlist_covered: snapshot.watchlist.filter((s) => boardSlugs.has(s)).length,
      watchlist_size: snapshot.watchlist.length,
      ledger_rows: ledger.length,
      ledger_unique: new Set(ledger.map((r) => r.slug)).size,
      implied_sum_usd: board.reduce((n, r) => n + r.implied_value_usd, 0),
      checksum: boardChecksum(board),
    },
  };

  return { board, radar, evidence };
}

export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100) return `only ${board.length} rows`;
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `missing watchlist slugs: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i}`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) return 'all implied values are equal';
  for (const r of board) {
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has invalid implied value`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) if (s.trim().length < 20 || s.trim().length > 600) return `${r.slug} has a farm step of ${s.trim().length} characters`;
  }
  return null;
}

export function dataScript(radar: RadarData, evidence: RadarEvidence): string {
  return `window.RADAR=${JSON.stringify(radar)};\nwindow.RADAR_EVIDENCE=${JSON.stringify(evidence)};\n`;
}
