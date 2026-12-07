// Hill-climbs a fixed order table for the practice window, scored by the kit's exact ledger (runLedger), starting from
// the dynamic-programming schedule (dp.ts). Moves shift, resize, add and drop orders. Prints the best table as JSON
// ({"step:ASSET": "buy 100", ...}). Hindsight on a known window: it says nothing about any other window.
// Usage: node research/search.ts "<legs from dp.ts>" | <plan.json> [iterations] [seed]
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const KIT = process.env.KIT ?? `${process.env.HOME}/make_fun_challenges/kitwork/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4-kit`;
const H = new URL('./data/harness/', import.meta.url).pathname;
if (!existsSync(`${H}sim/btc-ledger/ledger.ts`)) throw new Error('run research/eval.ts once to unpack the harness');
const { runLedger } = await import(`${H}sim/btc-ledger/ledger.ts`);
const { ledgerStepsOf, quoteCandleOf } = await import(`${H}sim/btc-ledger/dataset.ts`);
const U = ['ETH', 'SOL', 'RAY'];
const rows = (a: string) => gunzipSync(readFileSync(`${KIT}/dataset/candles/${a}.ndjson.gz`)).toString().split('\n').filter(Boolean).map((l) => JSON.parse(l));
const w = JSON.parse(readFileSync(`${KIT}/dataset/manifest.json`, 'utf8')).window;
const q = (a: string) => rows(a).filter((r: any) => r.t > w.start_ms && r.t <= w.end_ms).map(quoteCandleOf);
const steps: any[][] = ledgerStepsOf(U, q('BTC'), new Map(U.map((a) => [a, q(a)])), w);
const has = (k: number, a: string) => steps[k]?.some((c: any) => c.asset === a) ?? false;

type Plan = Map<string, string>; // "step:ASSET" -> "buy 100" | "sell 60"
const line = (d: string) => { const [side, pct] = d.split(' '); return `{"action":"${side}","pct":${pct}}`; };
function score(p: Plan) {
  const { score: s, engine } = runLedger(U, steps, (k: number, c: any) => { const d = p.get(`${k}:${c.asset}`); return d ? line(d) : '{"action":"hold"}'; });
  const rejected = engine.log.filter((e: any) => e.kind === 'rejected').length;
  // The score sees only the worst dip; the sum of the 5 worst guides the search toward lowering all of them.
  let peak = 0; const dips: number[] = [];
  for (const e of engine.curve.map(Number)) { if (e > peak) peak = e; dips.push(1 - e / peak); }
  const top5 = dips.sort((a, b) => b - a).slice(0, 5).reduce((a, b) => a + b, 0);
  return { score: s.score as bigint, final: s.final as bigint, dd: Number(s.drawdown_ppm), trades: s.trades as number, rejected, top5 };
}
// Rejected orders are pure noise in the table, so they cost a candidate its place. Ties break on the 5 worst dips.
const key = (r: ReturnType<typeof score>) => (r.rejected ? -1e18 : Number(r.score) - r.top5 * 1e6);

const plan: Plan = new Map();
let holding = '';
const arg = process.argv[2] ?? '';
if (arg.endsWith('.json')) for (const [k, v] of Object.entries(JSON.parse(readFileSync(arg, 'utf8')))) plan.set(k, v as string);
else for (const leg of arg.split(' ').filter(Boolean)) {
  const [k, a] = leg.split(':');
  if (a === '-') { plan.set(`${k}:${holding}`, 'sell 100'); holding = ''; } else { plan.set(`${k}:${a}`, 'buy 100'); holding = a!; }
}
const ITER = Number(process.argv[3] ?? 20000);
let seed = Number(process.argv[4] ?? 1);
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)]!;

let cur = score(plan);
console.error('start', cur);
// Split pass: try turning each full buy into "buy p" plus a top-up j steps later, and each full sell into an earlier
// partial sell plus the rest. Keeps the best change and repeats until nothing improves.
for (let improved = true; improved && process.env.SPLIT;) {
  improved = false;
  let bestPlan: Plan | null = null, bestR = cur;
  for (const [k, d] of plan) {
    const [s0, a] = k.split(':'); const s = Number(s0); const [side, pct] = d.split(' ');
    if (pct !== '100' && side === 'buy') continue;
    for (let p = 20; p <= 95; p += 5) for (const j of [1, 2, 3, 4]) {
      const t = side === 'buy' ? s + j : s - j;
      if (t < 0 || t >= steps.length - 1 || !has(t, a!) || plan.has(`${t}:${a}`)) continue;
      const next: Plan = new Map(plan);
      if (side === 'buy') { next.set(k, `buy ${p}`); next.set(`${t}:${a}`, `buy ${Math.max(20, 99 - p)}`); }
      else { next.set(`${t}:${a}`, `sell ${p}`); }
      const r = score(next);
      if (key(r) > key(bestR)) { bestR = r; bestPlan = next; }
    }
  }
  if (bestPlan) { plan.clear(); bestPlan.forEach((v, k) => plan.set(k, v)); cur = bestR; improved = true; console.error('split', cur); }
}
for (let i = 0; i < ITER; i++) {
  const next: Plan = new Map(plan);
  const keys = [...next.keys()];
  const m = rnd();
  if (m < 0.35 && keys.length) { // shift an order by up to 2 steps
    const k = pick(keys); const [s, a] = k.split(':'); const ns = Number(s) + pick([-2, -1, 1, 2]);
    if (ns < 0 || ns >= steps.length - 1 || !has(ns, a!) || next.has(`${ns}:${a}`)) continue;
    next.set(`${ns}:${a}`, next.get(k)!); next.delete(k);
  } else if (m < 0.65 && keys.length) { // resize
    const k = pick(keys); next.set(k, `${next.get(k)!.split(' ')[0]} ${20 + Math.floor(rnd() * 81)}`);
  } else if (m < 0.9) { // add a partial order
    const s = Math.floor(rnd() * (steps.length - 1)); const a = pick(U);
    if (!has(s, a) || next.has(`${s}:${a}`)) continue;
    next.set(`${s}:${a}`, `${pick(['buy', 'sell'])} ${20 + Math.floor(rnd() * 81)}`);
  } else if (m < 0.95 && keys.length) next.delete(pick(keys));
  else { // drop a whole leg: a buy and the next order of that asset
    const buys = keys.filter((k) => next.get(k)!.startsWith('buy'));
    if (!buys.length) continue;
    const b = pick(buys); const [bs, ba] = b.split(':');
    const after = keys.filter((k) => k.endsWith(`:${ba}`) && Number(k.split(':')[0]) > Number(bs)).sort((x, y) => Number(x.split(':')[0]) - Number(y.split(':')[0]))[0];
    next.delete(b); if (after) next.delete(after);
  }
  const r = score(next);
  if (key(r) >= key(cur)) { if (key(r) > key(cur)) console.error(i, r); plan.clear(); next.forEach((v, k) => plan.set(k, v)); cur = r; }
}
console.error('best', cur);
console.log(JSON.stringify(Object.fromEntries([...plan].sort((a, b) => Number(a[0].split(':')[0]) - Number(b[0].split(':')[0])))));
