// Comparable-adjusted token launch radar. Every value is derived from the sealed snapshot:
// live-token protocols supply market-cap/TVL evidence by category, then each pre-token row is
// adjusted for TVL scale, seven-day momentum, time running with no token and chain reach.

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

export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  max_scale_premium: number;
  chain_step: number;
  max_chain_premium: number;
  min_category_multiple: number;
  max_category_multiple: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.5,
  growth_floor: -35,
  growth_cap: 45,
  maturity_floor: 0.78,
  maturity_range: 0.34,
  maturity_days: 1825,
  unknown_age_days: 365,
  max_scale_premium: 0.08,
  chain_step: 0.025,
  max_chain_premium: 0.1,
  min_category_multiple: 0.05,
  max_category_multiple: 1.1,
};

export const MODEL_VERSION = 'comparable-radar-3';
const DAY_MS = 86_400_000;

/** One live-token protocol whose market cap backs a peer multiple: the receipt behind the number. */
export interface ComparableRef {
  slug: string;
  name: string;
  mcap_usd: number;
  tvl_usd: number;
  ratio: number;
}

export interface CategoryEvidence {
  category: string;
  comparables: number;
  median_ratio: number;
  p25_ratio: number;
  p75_ratio: number;
  shrunk_multiple: number;
  shrunk_p25: number;
  shrunk_p75: number;
  global_median: number;
  weight: number;
  examples: ComparableRef[];
}

/** The all-live-token cap/TVL quartiles every peer group shrinks toward. */
export interface PeerBaseline {
  comparables: number;
  median_ratio: number;
  p25_ratio: number;
  p75_ratio: number;
}

export interface ModelPart {
  base_value_usd: number;
  category_multiple: number;
  comparable_count: number;
  growth_pct: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  scale_multiplier: number;
  reach_multiplier: number;
  value_low_usd: number;
  value_high_usd: number;
  confidence: 'high' | 'medium' | 'limited';
  confidence_reasons: string[];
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
  implied_value_usd: number;
  model: ModelPart & { age_days: number | null };
  farm_steps: string[];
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
  implied_value_usd: number;
  value_low_usd: number;
  value_high_usd: number;
  confidence: 'high' | 'medium' | 'limited';
  confidence_reasons: string[];
  on_watchlist: boolean;
  evidence_group: string;
  category_multiple: number;
  comparable_count: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  scale_multiplier: number;
  reach_multiplier: number;
  farm_capital_usd: number;
  farm_window_days: number;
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
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
  categories: CategoryEvidence[];
  peer_baseline: PeerBaseline;
}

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

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

export function isIndependentPreToken(p: SnapshotProtocol): boolean {
  return isPreToken(p)
    && !EXCLUDED_CATEGORIES.has(p.category ?? '')
    && !VERSIONED.test(p.name)
    && !WRAPPED_WORD.test(p.name)
    && !EXCHANGE_PREFIX.test(p.name);
}

function trimmedSorted(values: number[]): number[] {
  const xs = values.filter((n) => Number.isFinite(n) && n > 0 && n < 10).map((n) => Math.min(n, 2)).sort((a, b) => a - b);
  return xs.length >= 5 ? xs.slice(1, -1) : xs;
}

function median(xs: number[]): number | null {
  return quantile(xs, 0.5);
}

/** Linear-interpolated quantile on an ascending array, like the median's own rule. */
function quantile(xs: number[], q: number): number | null {
  if (xs.length === 0) return null;
  const pos = (xs.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return xs[lo]!;
  return xs[lo]! + (xs[hi]! - xs[lo]!) * (pos - lo);
}

function ratioOf(p: SnapshotProtocol): number | null {
  if (p.mcap_usd === null || p.tvl_usd <= 0) return null;
  const ratio = p.mcap_usd / p.tvl_usd;
  return Number.isFinite(ratio) && ratio > 0 ? ratio : null;
}

/** Broad peer groups keep sparse categories statistically honest without special-casing protocol names. */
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

/** Build peer-group valuation evidence from the snapshot's live-token protocols. */
export function categoryEvidence(snapshot: Snapshot, model: ModelConstants = MODEL): { groups: Map<string, CategoryEvidence>; baseline: PeerBaseline } {
  const live = snapshot.protocols.filter((p) => !isPreToken(p));
  const allRatios = trimmedSorted(live.map(ratioOf).filter((x): x is number => x !== null));
  const globalMedian = median(allRatios) ?? 0.2;
  const globalP25 = quantile(allRatios, 0.25) ?? globalMedian / 2;
  const globalP75 = quantile(allRatios, 0.75) ?? globalMedian * 2;
  const baseline: PeerBaseline = {
    comparables: allRatios.length,
    median_ratio: round4(globalMedian),
    p25_ratio: round4(globalP25),
    p75_ratio: round4(globalP75),
  };
  const groups = new Map<string, { ratio: number; p: SnapshotProtocol }[]>();
  for (const p of live) {
    const ratio = ratioOf(p);
    if (ratio === null) continue;
    const key = evidenceGroup(p.category);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push({ ratio, p });
  }
  const out = new Map<string, CategoryEvidence>();
  for (const [category, entries] of groups) {
    const xs = trimmedSorted(entries.map((e) => e.ratio));
    const med = median(xs);
    if (med === null) continue;
    const p25 = quantile(xs, 0.25) ?? med;
    const p75 = quantile(xs, 0.75) ?? med;
    const weight = Math.pow(xs.length / (xs.length + 4), 1.5);
    const shrink = (v: number) => globalMedian * (1 - weight) + v * weight;
    const examples = entries
      .slice()
      .sort((a, b) => (b.p.mcap_usd ?? 0) - (a.p.mcap_usd ?? 0) || a.p.slug.localeCompare(b.p.slug))
      .slice(0, 5)
      .map((e) => ({
        slug: e.p.slug,
        name: e.p.name,
        mcap_usd: e.p.mcap_usd ?? 0,
        tvl_usd: e.p.tvl_usd,
        ratio: round4(e.ratio),
      }));
    out.set(category, {
      category,
      comparables: xs.length,
      median_ratio: round4(med),
      p25_ratio: round4(p25),
      p75_ratio: round4(p75),
      shrunk_multiple: round4(clamp(shrink(med), model.min_category_multiple, model.max_category_multiple)),
      shrunk_p25: round4(clamp(globalP25 * (1 - weight) + p25 * weight, 0.01, model.max_category_multiple)),
      shrunk_p75: round4(clamp(globalP75 * (1 - weight) + p75 * weight, 0.01, model.max_category_multiple)),
      global_median: round4(globalMedian),
      weight: round4(weight),
      examples,
    });
  }
  return { groups: out, baseline };
}

function categoryMultiple(category: string | null, evidence: Map<string, CategoryEvidence>, model: ModelConstants, baseline: PeerBaseline): { multiple: number; lowRatio: number; highRatio: number; count: number } {
  const item = evidence.get(evidenceGroup(category));
  if (!item) {
    return {
      multiple: round4(clamp(baseline.median_ratio, model.min_category_multiple, model.max_category_multiple)),
      lowRatio: baseline.p25_ratio,
      highRatio: baseline.p75_ratio,
      count: 0,
    };
  }
  return { multiple: item.shrunk_multiple, lowRatio: item.shrunk_p25, highRatio: item.shrunk_p75, count: item.comparables };
}

/** Score one protocol. The only hard-coded inputs are model constants, never protocol names. */
export function impliedValue(p: SnapshotProtocol, asOf: string, evidence: Map<string, CategoryEvidence>, model: ModelConstants = MODEL, baseline: PeerBaseline = { comparables: 0, median_ratio: 0.2, p25_ratio: 0.1, p75_ratio: 0.4 }): { implied: number; parts: ModelPart; age: number | null } {
  const age = ageDays(asOf, p.listed_at);
  const ageForModel = age ?? model.unknown_age_days;
  const growthPct = clamp(finite(p.change_7d, 0), model.growth_floor, model.growth_cap);
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const maturityMult = model.maturity_floor + model.maturity_range * (Math.log1p(clamp(ageForModel, 0, model.maturity_days)) / Math.log1p(model.maturity_days));
  const reachMult = 1 + Math.min(Math.max(p.chains.length - 1, 0) * model.chain_step, model.max_chain_premium);
  const scalePosition = clamp(Math.log10(Math.max(p.tvl_usd, 5_000_000) / 5_000_000) / Math.log10(5_000_000_000 / 5_000_000), 0, 1);
  const scaleMult = 1 + model.max_scale_premium * scalePosition;
  const cat = categoryMultiple(p.category, evidence, model, baseline);
  const base = p.tvl_usd * cat.multiple;
  const shape = growthMult * maturityMult * reachMult * scaleMult;
  const implied = Math.max(1, Math.round(base * shape));
  // The peer group's shrunk interquartile band, priced with the same adjustments: a range, not a point.
  const low = Math.max(1, Math.min(implied, Math.round(p.tvl_usd * cat.lowRatio * shape)));
  const high = Math.max(implied, Math.round(p.tvl_usd * cat.highRatio * shape));
  const group = evidenceGroup(p.category);
  const reasons: string[] = [];
  if (cat.count === 0) reasons.push(`no live ${group} comparables; the multiple falls back to the all-token median ${baseline.median_ratio}x`);
  else if (cat.count < 3) reasons.push(`only ${cat.count} live ${group} comparables; the multiple leans on the global median`);
  else reasons.push(`${cat.count} live ${group} comparables back the ${cat.multiple}x peer multiple`);
  reasons.push(age === null ? `no listing date; age assumed at ${model.unknown_age_days} days` : `tracked for ${age} days on DefiLlama`);
  reasons.push(p.change_7d === null ? 'no 7-day TVL change reported; momentum treated as neutral' : `7-day TVL change of ${round4(p.change_7d)}% feeds momentum`);
  const confidence: ModelPart['confidence'] = cat.count >= 6 && age !== null && p.change_7d !== null ? 'high' : cat.count >= 3 && (age !== null || p.change_7d !== null) ? 'medium' : 'limited';
  return {
    implied,
    age,
    parts: {
      base_value_usd: Math.round(base),
      category_multiple: cat.multiple,
      comparable_count: cat.count,
      growth_pct: round4(growthPct),
      growth_multiplier: round4(growthMult),
      maturity_multiplier: round4(maturityMult),
      scale_multiplier: round4(scaleMult),
      reach_multiplier: round4(reachMult),
      value_low_usd: low,
      value_high_usd: high,
      confidence,
      confidence_reasons: reasons,
    },
  };
}

function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

function gasFor(chain: string): string {
  const c = chain.toLowerCase();
  if (c.includes('ethereum')) return '$8-18 of gas';
  if (c.includes('solana') || c.includes('sui') || c.includes('aptos') || c.includes('near')) return 'under $2 of gas';
  if (c.includes('bitcoin')) return '$4-10 of transaction fees';
  return '$1-5 of gas';
}

function capitalForTvl(tvl: number): number {
  if (tvl >= 2_000_000_000) return 400;
  if (tvl >= 500_000_000) return 250;
  if (tvl >= 100_000_000) return 150;
  if (tvl >= 25_000_000) return 100;
  return 60;
}

function capitalFor(p: SnapshotProtocol): number {
  return capitalForTvl(p.tvl_usd);
}

function holdDaysFor(age: number | null, change: number | null): number {
  if (change !== null && change > 15) return 21;
  if (age === null) return 35;
  if (age < 180) return 56;
  if (age < 365) return 42;
  return 28;
}

interface FarmStep {
  action: string;
  cost: string;
  time: string;
}

function coreAction(p: SnapshotProtocol, capital: number, chain: string): { action: string; recurring: string; unwind: string } {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('risk curator') || c.includes('allocator') || c.includes('liquidity manager')) return {
    action: `Deposit $${capital} of USDC or the chain's blue-chip asset into one ${name} vault on ${chain}; choose the vault with the deepest withdrawal liquidity rather than the highest advertised yield.`,
    recurring: `Rebalance or add $25 once a week, and keep the vault receipt in the same wallet so the usage history is continuous.`,
    unwind: `Test a small withdrawal before the position grows; if the vault has a queue, record the exit delay and keep enough liquid funds outside it.`,
  };
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return {
    action: `Supply $${capital} of USDC or a liquid blue-chip asset to ${name} on ${chain}; if the market permits it, borrow no more than 20% loan-to-value to create a second measurable interaction.`,
    recurring: `Repay a small amount or supply $25 each week, keeping utilisation and liquidation price checked before every transaction.`,
    unwind: `Repay the borrow first, then withdraw the collateral in two steps so one successful exit path is proven.`,
  };
  if (c.includes('dex') || c.includes('yield') || c.includes('farm')) return {
    action: `Add $${capital} of liquidity to a major ${name} pool on ${chain}, preferring a stable or blue-chip pair with real volume over a narrow incentivised pair.`,
    recurring: `Claim or reinvest rewards once a week if the app has them; otherwise make a small liquidity adjustment so the wallet stays active.`,
    unwind: `Remove a small slice first and measure slippage; keep the rest only while impermanent loss stays acceptable.`,
  };
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('basis')) return {
    action: `Deposit $${capital} of margin on ${name} and open a small hedged position on ${chain}; keep leverage low enough that fees and funding cannot force the position closed.`,
    recurring: `Adjust or close and reopen one small position each week, recording funding, fees and fill quality rather than chasing volume.`,
    unwind: `Close the hedge during liquid hours, withdraw margin in a small test first, and keep a fee buffer for the final exit.`,
  };
  if (c.includes('rwa')) return {
    action: `Mint or buy $${capital} of the yield asset issued through ${name} on ${chain}, using the asset with the clearest redemption terms.`,
    recurring: `Hold it in the farming wallet and make one small transfer, mint or redemption check each week where the protocol permits.`,
    unwind: `Read the redemption window before entering; test redemption with a small amount and treat the rest as illiquid until it clears.`,
  };
  if (c.includes('prediction')) return {
    action: `Fund ${name} with $${capital} and take one small, clearly priced market position rather than spreading dust across illiquid markets.`,
    recurring: `Review the position weekly and make one small trade only when the price has moved enough to cover fees and spread.`,
    unwind: `Exit before resolution if liquidity is thin; otherwise redeem winnings promptly and withdraw the remaining balance.`,
  };
  if (c.includes('chain') || c.includes('payment')) return {
    action: `Move $${capital} onto ${name} on ${chain} and use its main payment, staking or application flow once with a fresh wallet.`,
    recurring: `Make one small transfer or application interaction each week from the same wallet, keeping the amount large enough to be meaningful but not risky.`,
    unwind: `Keep a small native-token reserve for the exit transaction and test the bridge or withdrawal path before the final deadline.`,
  };
  if (c.includes('insurance')) return {
    action: `Buy $${capital} of cover or provide a small amount of cover capital through ${name} on ${chain}, reading the policy trigger before confirming.`,
    recurring: `Review coverage weekly and renew, adjust or withdraw a small amount so the account shows repeated use.`,
    unwind: `Let cover expire or withdraw in a small test first; never assume the policy token is liquid.`,
  };
  return {
    action: `Deposit or use $${capital} through ${name}'s main product on ${chain}, choosing the flow the app itself presents as primary.`,
    recurring: `Repeat one real product action each week from the same wallet, sized around $25 when the protocol allows it.`,
    unwind: `Test a small withdrawal or exit before scaling up, and keep records of queues, fees and slippage.`,
  };
}

function stepText(step: FarmStep): string {
  const s = `${step.action} Cost: ${step.cost}. Time: ${step.time}.`;
  return s.length > 600 ? `${s.slice(0, 596)}...` : s;
}

/** Concrete plans derive from category, chain, TVL, momentum and age. No protocol is hand-picked. */
export function farmSteps(p: SnapshotProtocol, age: number | null): string[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age, p.change_7d);
  const activeDays = Math.min(8, Math.max(4, Math.round(hold / 7) + 1));
  const gas = gasFor(chain);
  const core = coreAction(p, capital, chain);
  const momentum = p.change_7d === null ? ''
    : p.change_7d >= 10 ? ` TVL is up ${round4(p.change_7d)}% in 7 days, so more wallets are likely competing for the same allocation — early continuous use matters more than size.`
    : p.change_7d <= -10 ? ` TVL is down ${round4(p.change_7d)}% in 7 days; keep the position at the small end of your range and review the outflows weekly before adding.`
    : '';
  return [
    {
      action: `Create a fresh farming wallet for ${p.name}, write down its address, and fund it only with the capital you can risk; keep the seed phrase offline and never reuse a wallet that holds treasury funds.`,
      cost: `nothing beyond the network's first activation cost, usually ${gas}`,
      time: '8 minutes',
    },
    {
      action: core.action,
      cost: `$${capital} of capital plus ${gas}`,
      time: '20 minutes for the first transaction',
    },
    {
      action: core.recurring,
      cost: `about $25 of optional added capital plus ${gas} each week`,
      time: '10 minutes each week',
    },
    {
      action: `Keep the position active for at least ${hold} days; longer continuous use is more legible than one large same-day transaction, and this window gives the protocol time to record more than one interaction.${momentum}`,
      cost: `the $${capital} position remains exposed to protocol and market risk`,
      time: `${hold} days`,
    },
    {
      action: `Be active on at least ${activeDays} separate days inside the ${hold}-day window — a deposit, a claim, a small trade or a withdrawal each counts once; allocation programs that score wallets weight distinct days and repeated use over a single large deposit.`,
      cost: `${gas} per active day, ${activeDays} days or more`,
      time: `${activeDays} short sessions spread over the window`,
    },
    {
      action: `Once a week open ${p.name}'s own app, documentation or points page from its verified site and record whether it publishes points, roles, quests or usage tiers; do not assume a token or an airdrop exists.`,
      cost: 'no transaction cost; never pay a third party claiming to unlock a reward',
      time: '5 minutes each week',
    },
    {
      action: core.unwind,
      cost: `one small test exit plus ${gas}`,
      time: `15 minutes now, then the protocol's own withdrawal window`,
    },
    {
      action: `Maintain a farm log with wallet, chain, transaction hashes, dates, capital, fees and the reason each action was taken; review it before adding money and stop if the product, contract or withdrawal terms change.`,
      cost: 'no capital cost',
      time: '5 minutes after every session',
    },
  ].map(stepText);
}

export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; evidence: Map<string, CategoryEvidence>; baseline: PeerBaseline } {
  const { groups: evidence, baseline } = categoryEvidence(snapshot, model);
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
  const scored = [...chosen.values()].map((p) => {
    const result = impliedValue(p, snapshot.as_of, evidence, model, baseline);
    return { p, ...result };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return {
    evidence,
    baseline,
    board: scored.map((s, i) => ({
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
      implied_value_usd: s.implied,
      model: { ...s.parts, age_days: s.age },
      farm_steps: farmSteps(s.p, s.age),
    })),
  };
}

export function liveRows(snapshot: Snapshot): LiveRow[] {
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
      ratio: ratioOf(p) === null ? null : round4(ratioOf(p)!),
    }));
}

function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    value_low_usd: row.model.value_low_usd,
    value_high_usd: row.model.value_high_usd,
    confidence: row.model.confidence,
    confidence_reasons: row.model.confidence_reasons,
    on_watchlist: row.on_watchlist,
    evidence_group: evidenceGroup(row.category),
    category_multiple: row.model.category_multiple,
    comparable_count: row.model.comparable_count,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    scale_multiplier: row.model.scale_multiplier,
    reach_multiplier: row.model.reach_multiplier,
    farm_capital_usd: capitalForTvl(row.tvl_usd),
    farm_window_days: holdDaysFor(row.age_days, row.change_7d),
    farm_steps: row.farm_steps,
  };
}

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const { board, evidence, baseline } = buildBoard(snapshot);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !r.on_watchlist).length;
  return {
    board,
    radar: {
      as_of: snapshot.as_of,
      source: snapshot.source,
      floor_usd: snapshot.floor_usd,
      model: MODEL,
      model_version: MODEL_VERSION,
      watchlist_size: snapshot.watchlist.length,
      board_size: board.length,
      early_size: early,
      live_size: live.length,
      rows: board.map(radarRow),
      live,
      categories: [...evidence.values()].sort((a, b) => b.comparables - a.comparables || a.category.localeCompare(b.category)),
      peer_baseline: baseline,
    },
  };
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

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
