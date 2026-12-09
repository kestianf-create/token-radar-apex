// Entrypoint for token-radar-01. It reads the sealed DefiLlama snapshot, scores every independent
// pre-token protocol with the comparable-evidence model, and writes the exact artifacts the gate reads.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, evidenceGroup, parseSnapshot, type BoardRow, type LedgerRow, type Snapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const DASHBOARD_CAPS = { max_files: 400, max_bytes: 4_194_304 };
const DOSSIER_MAX_BYTES = 1_572_864;
const BOARD_LIMITS = { max_rows: 4000, max_implied_usd: 100_000_000_000_000 };
const SHOT_LIMITS = { min: 3, max: SCREENSHOT_CAPS.max, max_bytes: SCREENSHOT_CAPS.max_bytes, long_side: 1440, short_side: 800 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;
const EXTERNAL_URL = /^(?:https?:|\/\/)/i;

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

// ------------------------------------------------------------ post-write audit
// The gate re-reads what is written, so after writing we re-read it too: board rows off the disk,
// whole screenshots inside their pixel and byte bounds, the dashboard inside its caps and clean of
// network references, and the dossier inside its size. Anything the audit refuses exits nonzero.

/** A PNG or JPEG's pixel size from its header; null when the file is not a whole image of either kind. */
function imageSize(path: string): { kind: 'png' | 'jpeg'; width: number; height: number } | null {
  const b = readFileSync(path);
  if (
    b.length >= 33 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
    && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a
    && b.readUInt32BE(12) === 0x49484452
    && b.readUInt32BE(b.length - 12) === 0 && b.toString('latin1', b.length - 8, b.length - 4) === 'IEND'
  ) return { kind: 'png', width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    let eoi = false;
    for (let i = Math.max(2, b.length - 64); i < b.length - 1; i++) if (b[i] === 0xff && b[i + 1] === 0xd9) eoi = true;
    if (!eoi) return null;
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) { i++; continue; }
      const marker = b[i + 1]!;
      if (marker === 0xda) break;
      const standalone = marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7);
      const len = standalone ? 0 : b.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc)
        return { kind: 'jpeg', width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
      if (!standalone && len < 2) break;
      i += 2 + len;
    }
  }
  return null;
}

/** Import-style specifiers in JavaScript that reach the network: import, export-from, require, dynamic import. */
function jsExternalRefs(source: string): string[] {
  const refs: string[] = [];
  const specifier = /\b(?:import|export)\s+[\w*$ ,\n{}]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]|\brequire\s*\(\s*['"]([^'"]+)['"]/g;
  for (const m of source.matchAll(specifier)) {
    const s = m.slice(1).find((v) => v !== undefined);
    if (s !== undefined && EXTERNAL_URL.test(s)) refs.push(s);
  }
  return refs;
}

/** A CSS body (a file or a <style> block) that names a network address, comments aside; the address or null. */
function cssExternalRef(source: string): string | null {
  const body = source.replace(/\/\*[\s\S]*?\*\//g, '');
  const m = body.match(/https?:\/\/[^\s'")]+/i) ?? body.match(/(?:url\(|@import)[^;)]*\/\/[^\s'")]*/i);
  return m === null ? null : m[0];
}

/** Attribute values, <style> bodies and inline <script> imports in HTML that name a network address. */
function htmlExternalRefs(source: string): string[] {
  const body = source.replace(/<!--[\s\S]*?-->/g, '');
  const refs: string[] = [];
  for (const tag of body.matchAll(/<[a-zA-Z][^<>]*>/g)) {
    for (const attr of tag[0].matchAll(/[\w-]+\s*=\s*("[^"]*"|'[^']*')/g)) {
      const v = attr[1]!.slice(1, -1).trim();
      if (/https?:\/\//i.test(v) || /^\/\//.test(v)) refs.push(v);
    }
  }
  for (const m of body.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)) {
    const hit = cssExternalRef(m[1]!);
    if (hit !== null) refs.push(hit);
  }
  for (const m of body.matchAll(/<script(?![^>]*\bsrc\b)[^>]*>([\s\S]*?)<\/script>/gi)) refs.push(...jsExternalRefs(m[1]!));
  return refs;
}

interface AuditOutcome {
  fails: string[];
  summary: string;
}

/** Re-derives a board row's implied value from the emitted fitted parameters alone — the same
 * arithmetic the dashboard runs in the browser to verify the pipeline's printed values. */
function reImplied(
  r: { slug: string; category: string | null; chains: string[]; tvl_usd: number; change_7d: number | null; age_days: number | null },
  vm: { spec: { growth: boolean; age: boolean; chains: boolean }; beta: number[]; family_offsets: Record<string, number>; category_offsets: Record<string, number>; recentre: number },
  om: { spec: Record<string, boolean>; beta: number[]; means: number[]; stds: number[]; groups: string[]; fam_pos: Record<string, number>; unknown_age_days: number; mature_days: number; growth_clamp: number; clamp: [number, number] },
): number {
  const cl = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi);
  const gc = om.growth_clamp, ua = om.unknown_age_days, md = om.mature_days;
  const g = r.change_7d ?? 0;
  const f = [1, Math.log10(Math.max(r.tvl_usd, 1))];
  if (vm.spec.growth) f.push(cl(g, -gc, gc) / gc);
  if (vm.spec.age) f.push(Math.log1p(r.age_days ?? ua) / Math.log1p(md));
  if (vm.spec.chains) f.push(Math.log1p(r.chains.length));
  const pred = f.reduce((s, v, j) => s + v * (vm.beta[j] ?? 0), 0)
    + (vm.family_offsets[evidenceGroup(r.category)] ?? 0)
    + (vm.category_offsets[r.category ?? '(none)'] ?? 0) - vm.recentre;
  const launch = Math.max(1, Math.round(Math.pow(10, pred)));
  const a = Math.log1p(r.age_days ?? ua) / Math.log1p(md);
  const feat: number[] = [];
  if (om.spec['age']) feat.push(a);
  if (om.spec['age2']) feat.push(a * a);
  if (om.spec['size']) feat.push(Math.log10(Math.max(r.tvl_usd, 1)));
  if (om.spec['growth']) feat.push(cl(g, -gc, gc) / gc);
  if (om.spec['chains']) feat.push(Math.log1p(r.chains.length));
  if (om.spec['famtok']) feat.push((om.fam_pos[(r.slug.split('-')[0] ?? r.slug).toLowerCase()] ?? 0) > 0 ? 1 : 0);
  if (om.spec['family']) for (const grp of om.groups.slice(1)) feat.push(evidenceGroup(r.category) === grp ? 1 : 0);
  const x = [1, ...feat.map((v, j) => (j < om.means.length ? (v - om.means[j]!) / om.stds[j]! : v))];
  const eta = cl(x.reduce((s, v, j) => s + v * (om.beta[j] ?? 0), 0), -25, 25);
  const o = cl(1 / (1 + Math.exp(-eta)), om.clamp[0], om.clamp[1]);
  return Math.max(1, Math.round(launch * o));
}

/** Re-reads the written artifacts under `dir` and checks them against the gate's stated limits. */
function auditOutput(dir: string, snapshot: Snapshot): AuditOutcome {
  const fails: string[] = [];
  const bySlug = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

  let rows: BoardRow[] | null = null;
  try {
    const doc = JSON.parse(readFileSync(join(dir, 'board.json'), 'utf8')) as { rows?: unknown };
    if (typeof doc !== 'object' || doc === null || !Array.isArray(doc.rows)) fails.push('board.json has no rows array');
    else rows = doc.rows as BoardRow[];
  } catch {
    fails.push('board.json is not JSON');
  }
  if (rows !== null) {
    if (rows.length > BOARD_LIMITS.max_rows) fails.push(`board.json holds ${rows.length} rows, over the ${BOARD_LIMITS.max_rows} the gate allows`);
    const issue = boardIssue(rows, snapshot);
    if (issue !== null) fails.push(`board.json: ${issue}`);
    const known = new Set(snapshot.protocols.map((p) => p.slug));
    for (const r of rows) {
      if (typeof r.slug !== 'string' || !known.has(r.slug)) { fails.push(`board.json holds a slug outside the snapshot: ${String(r.slug)}`); break; }
      if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd > BOARD_LIMITS.max_implied_usd) { fails.push(`board.json: ${r.slug}'s implied value is not an integer inside the gate's cap`); break; }
    }
  }

  try {
    const text = readFileSync(join(dir, 'data.js'), 'utf8');
    const sep = '\nwindow.RADAR_EVIDENCE=';
    const cut = text.indexOf(sep);
    const data = (text.startsWith('window.RADAR=') && cut > 0
      ? JSON.parse(text.slice(13, cut).trim().replace(/;$/, ''))
      : null) as { rows?: BoardRow[] & { counterfactuals?: unknown }[]; watchlist_size?: unknown; ledger?: LedgerRow[] } | null;
    const ev = (cut > 0 ? JSON.parse(text.slice(cut + sep.length).trim().replace(/;$/, '')) : null) as {
      accounting?: import('./lib/model.ts').UniverseAccounting;
      value_model?: Parameters<typeof reImplied>[1];
      odds_model?: Parameters<typeof reImplied>[2];
    } | null;
    if (data === null || !Array.isArray(data.rows) || rows === null || data.rows.length !== rows.length) fails.push('data.js does not carry the board rows');
    else {
      if (data.watchlist_size !== snapshot.watchlist.length) fails.push('data.js watchlist size differs from the snapshot');
      const CF_KEYS = ['tvl_half_usd', 'tvl_double_usd', 'growth_down_usd', 'growth_up_usd', 'age_plus_usd'];
      if (!data.rows.every((r) => r.counterfactuals && CF_KEYS.every((k) => Number.isFinite((r.counterfactuals as Record<string, number>)[k])))) {
        fails.push('data.js rows lack finite counterfactual values');
      }
      const ledger = data.ledger;
      if (!Array.isArray(ledger) || ledger.length !== snapshot.protocols.length) {
        fails.push(`data.js ledger does not hold all ${snapshot.protocols.length} snapshot rows`);
      } else {
        const known = new Set(snapshot.protocols.map((p) => p.slug));
        const lslugs = new Set(ledger.map((r) => r.slug));
        if (lslugs.size !== ledger.length || ledger.some((r) => !known.has(r.slug))) fails.push('data.js ledger is not each snapshot slug exactly once');
        const a = ev?.accounting;
        if (a) {
          const counts: Record<string, number> = {};
          for (const r of ledger) counts[r.bucket] = (counts[r.bucket] ?? 0) + 1;
          const pairs: [string, number][] = [
            ['ranked_watchlist', a.ranked_watchlist], ['ranked_off_floor', a.ranked_off_floor], ['ranked_below_floor', a.ranked_below_floor],
            ['comp', a.comps_used], ['recorded_no_cap', a.recorded_no_positive_cap], ['recorded_form', a.comps_excluded_form],
            ['recorded_extreme', a.comps_extreme_ratio], ['aside_liquid_staking', a.aside_liquid_staking], ['aside_bridge', a.aside_bridge],
            ['aside_exchange', a.aside_exchange], ['aside_versioned_wrapped', a.aside_versioned_wrapped],
          ];
          for (const [b, want] of pairs) if ((counts[b] ?? 0) !== want) { fails.push(`data.js ledger bucket ${b} is ${counts[b] ?? 0}, accounting says ${want}`); break; }
        }
      }
      if (ev?.value_model && ev.odds_model && Array.isArray(ev.odds_model.beta) && Array.isArray(ev.value_model.beta)) {
        let misses = 0, maxDev = 0;
        for (const r of data.rows) {
          const v = reImplied(r, ev.value_model, ev.odds_model);
          const dev = Math.abs(v - r.implied_value_usd);
          if (dev > 0) misses++;
          if (dev > maxDev) maxDev = dev;
        }
        if (misses > 0) fails.push(`emitted model params re-derive only ${data.rows.length - misses}/${data.rows.length} implied values (max deviation $${maxDev})`);
      } else fails.push('data.js evidence lacks the fitted model parameters the dashboard re-derives from');
    }
    if (ev === null || ev.accounting === undefined) fails.push('data.js does not carry the evidence block');
  } catch {
    fails.push('data.js does not parse');
  }

  const dash: { path: string; size: number }[] = [];
  const dashRoot = join(dir, 'dashboard');
  const stack = [''];
  while (stack.length > 0) {
    const rel = stack.pop()!;
    let entries: import('node:fs').Dirent[];
    try {
      entries = readdirSync(join(dashRoot, rel), { withFileTypes: true });
    } catch {
      fails.push(rel === '' ? 'dashboard/ cannot be read' : `dashboard/${rel} cannot be read`);
      break;
    }
    for (const e of entries.sort((a, b) => bySlug(a.name, b.name))) {
      const p = rel === '' ? e.name : `${rel}/${e.name}`;
      if (e.isDirectory()) {
        if (e.name.startsWith('.')) fails.push(`dashboard/${p} is a dot-directory`);
        else stack.push(p);
      } else if (e.isFile()) {
        if (!IMAGE_NAME.test(e.name)) fails.push(`dashboard/${p}: a file's name is letters, digits and . _ -`);
        else dash.push({ path: p, size: statSync(join(dashRoot, p)).size });
      } else {
        fails.push(`dashboard/${p} is not a regular file`);
      }
    }
  }
  const dashBytes = dash.reduce((n, f) => n + f.size, 0);
  if (dash.length === 0) fails.push('dashboard/ holds no files');
  if (dash.length > DASHBOARD_CAPS.max_files) fails.push(`dashboard/ holds ${dash.length} files, over the ${DASHBOARD_CAPS.max_files} allowed`);
  if (dashBytes > DASHBOARD_CAPS.max_bytes) fails.push(`dashboard/ is ${dashBytes} bytes, over the ${DASHBOARD_CAPS.max_bytes} allowed`);
  if (!dash.some((f) => f.path === 'index.html')) fails.push('dashboard/ has no index.html');
  if (!dash.some((f) => f.path.endsWith('.css'))) fails.push('dashboard/ has no .css file');
  if (!dash.some((f) => f.path.endsWith('.js'))) fails.push('dashboard/ has no .js file');
  for (const f of dash) {
    if (!/\.(?:html?|css|m?js)$/i.test(f.path)) continue;
    const text = readFileSync(join(dashRoot, f.path), 'utf8');
    let refs: string[];
    if (/\.html?$/i.test(f.path)) refs = htmlExternalRefs(text);
    else if (/\.css$/i.test(f.path)) { const hit = cssExternalRef(text); refs = hit === null ? [] : [hit]; }
    else refs = jsExternalRefs(text);
    if (refs.length > 0) fails.push(`dashboard/${f.path} names a network address in an import context: ${refs[0]}`);
  }

  const shotDir = join(dir, 'screenshots');
  let shotNames: string[] | null = null;
  try {
    shotNames = readdirSync(shotDir, { withFileTypes: true }).filter((e) => e.isFile() && !e.name.startsWith('.')).map((e) => e.name).sort(bySlug);
  } catch {
    fails.push('screenshots/ cannot be read');
  }
  if (shotNames !== null && (shotNames.length < SHOT_LIMITS.min || shotNames.length > SHOT_LIMITS.max))
    fails.push(`screenshots/ holds ${shotNames.length} images, outside ${SHOT_LIMITS.min}-${SHOT_LIMITS.max}`);
  const shotShapes = new Set<string>();
  for (const name of shotNames ?? []) {
    const path = join(shotDir, name);
    const size = statSync(path).size;
    if (size > SHOT_LIMITS.max_bytes) { fails.push(`screenshots/${name} is ${size} bytes, over the ${SHOT_LIMITS.max_bytes} allowed`); continue; }
    const info = imageSize(path);
    if (info === null) { fails.push(`screenshots/${name} is not a whole PNG or JPEG`); continue; }
    const long = Math.max(info.width, info.height);
    const short = Math.min(info.width, info.height);
    if (long > SHOT_LIMITS.long_side || short < SHOT_LIMITS.short_side) {
      fails.push(`screenshots/${name} is ${info.width}x${info.height}; the gate wants long side <= ${SHOT_LIMITS.long_side} and short side >= ${SHOT_LIMITS.short_side}`);
    } else {
      shotShapes.add(`${info.kind} ${info.width}x${info.height}`);
    }
  }

  let dossierBytes = 0;
  try {
    dossierBytes = statSync(join(dir, 'dossier.json')).size;
    if (dossierBytes > DOSSIER_MAX_BYTES) fails.push(`dossier.json is ${dossierBytes} bytes, over the ${DOSSIER_MAX_BYTES} the gate reads`);
    const doc = JSON.parse(readFileSync(join(dir, 'dossier.json'), 'utf8')) as { schema?: unknown; images?: unknown; text?: unknown };
    if (doc.schema !== 'makefun/dossier/v1') fails.push('dossier.json is not a makefun/dossier/v1 document');
    if (!Array.isArray(doc.images) || doc.images.length !== (shotNames ?? []).length) fails.push('dossier.json image list does not match screenshots/');
    if (typeof doc.text !== 'string' || Buffer.byteLength(doc.text, 'utf8') > TEXT_MAX_BYTES) fails.push('dossier.json text is missing or over its cap');
  } catch {
    fails.push('dossier.json cannot be read or is not JSON');
  }

  const summary = `board ${rows?.length ?? 0} rows; dashboard ${dash.length} files/${dashBytes} B clean; screenshots ${(shotNames ?? []).length} (${[...shotShapes].join(', ') || 'none'}); dossier ${dossierBytes} B`;
  return { fails, summary };
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}; pass --input <snapshot.json|directory>\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { board, radar, evidence } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: invalid board: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(out, 'data.js'), dataScript(radar, evidence));
copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < SHOT_LIMITS.min || shots.length > SHOT_LIMITS.max) {
  process.stderr.write(`token radar: screenshots/ must hold ${SHOT_LIMITS.min} or ${SHOT_LIMITS.max} images, found ${shots.length}\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token radar: screenshots/${name} has a name the dossier refuses\n`);
    process.exit(1);
  }
}

writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, {
    text_max_bytes: TEXT_MAX_BYTES,
    screenshots: { max: SHOT_LIMITS.max, max_bytes: SHOT_LIMITS.max_bytes },
    dashboard: DASHBOARD_CAPS,
  }),
);

const audit = auditOutput(out, snapshot);
if (audit.fails.length > 0) {
  for (const f of audit.fails) process.stderr.write(`token radar: output refused by post-write audit: ${f}\n`);
  process.exit(1);
}

const boardSlugs = new Set(board.map((r) => r.slug));
const covered = snapshot.watchlist.filter((s) => boardSlugs.has(s)).length;
const acc = evidence.accounting;
const keptOdds = evidence.odds_model.kept_terms.join('+') || 'base';
process.stdout.write(
  `token radar: ${board.length} ranked pre-token rows (${acc.ranked_watchlist} watchlist, ${acc.ranked_off_floor} off-list >= floor, ${acc.ranked_below_floor} below floor); ` +
  `${acc.token_recorded} token-recorded (${acc.comps_used} comps); ${acc.set_aside} set aside\n` +
  `token radar: size curve ${evidence.value_model.intercept} + ${evidence.value_model.tvl_slope}*log10(TVL); odds terms kept: ${keptOdds}; ` +
  `walk-forward coverage 50% band ${Math.round(evidence.honesty.cov25_75 * 100)}%, 80% band ${Math.round(evidence.honesty.cov10_90 * 100)}%\n` +
  `token radar: ${covered}/${snapshot.watchlist.length} watchlist covered; verdicts ${evidence.verdicts.farm} farm / ${evidence.verdicts.marginal} marginal / ${evidence.verdicts.skip} skip\n` +
  `token radar: audit clean — ${audit.summary}\n` +
  `token radar: ledger ${radar.ledger.length}/${snapshot.protocols.length} rows bucketed once; wrote board.json, data.js (radar + evidence), dashboard/, screenshots/ and dossier.json in ${out}\n`,
);
