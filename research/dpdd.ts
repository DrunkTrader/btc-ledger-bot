// Drawdown-aware version of dp.ts: for each (step, holding) it keeps the Pareto set of (log value, running peak, worst
// dip) labels, so the chosen all-in schedule maximises final x (1 - worst drawdown), the ledger's score, not just final.
// Hindsight on the practice window only. Prints the schedule as legs, like dp.ts.
// Usage: node research/dpdd.ts [eps]
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const KIT = process.env.KIT ?? `${process.env.HOME}/make_fun_challenges/kitwork/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4-kit`;
const H = new URL('./data/harness/', import.meta.url).pathname;
const { ledgerStepsOf, quoteCandleOf } = await import(`${H}sim/btc-ledger/dataset.ts`);
const U = ['ETH', 'SOL', 'RAY'];
const EPS = Number(process.argv[2] ?? 1e-5);
const LOG_FEE = Math.log(0.997);
const rows = (a: string) => gunzipSync(readFileSync(`${KIT}/dataset/candles/${a}.ndjson.gz`)).toString().split('\n').filter(Boolean).map((l) => JSON.parse(l));
const w = JSON.parse(readFileSync(`${KIT}/dataset/manifest.json`, 'utf8')).window;
const q = (a: string) => rows(a).filter((r: any) => r.t > w.start_ms && r.t <= w.end_ms).map(quoteCandleOf);
const steps: any[][] = ledgerStepsOf(U, q('BTC'), new Map(U.map((a) => [a, q(a)])), w);
const N = steps.length;
const get = (i: number, f: 'o' | 'c') => steps.map((s) => { const c = s.find((x: any) => x.asset === U[i]); return c ? Math.log(Number(c[f])) : NaN; });
const open = U.map((_, i) => get(i, 'o'));
const close = U.map((_, i) => get(i, 'c'));
// The equity curve marks a position at its latest close, carried over steps where the asset has no candle.
const mark = close.map((xs) => { let last = NaN; return xs.map((x) => (Number.isNaN(x) ? last : (last = x))); });

// Label: v = log BTC (cash) or log quantity (asset); peak = log of the highest equity so far; worst = lowest log(e/peak).
type Label = { v: number; peak: number; worst: number; from: Label | null; leg: string | null };
const dominated = (a: Label, b: Label) => b.v >= a.v - EPS && b.peak <= a.peak + EPS && b.worst >= a.worst - EPS;
function addTo(set: Label[], l: Label) {
  if (set.some((x) => dominated(l, x))) return;
  for (let i = set.length - 1; i >= 0; i--) if (dominated(set[i]!, l)) set.splice(i, 1);
  set.push(l);
}
const S = U.length + 1;
let cur: Label[][] = Array.from({ length: S }, () => []);
cur[0]!.push({ v: 0, peak: 0, worst: 0, from: null, leg: null });
for (let k = 0; k < N; k++) {
  // Fills at open k of orders decided at k-1 already applied when building cur; now mark step k's equity.
  for (let s = 0; s < S; s++) for (const l of cur[s]!) {
    const e = s === 0 ? l.v : l.v + mark[s - 1]![k]!;
    if (Number.isNaN(e)) continue;
    if (e > l.peak) l.peak = e;
    l.worst = Math.min(l.worst, e - l.peak);
  }
  if (k === N - 1) break;
  const next: Label[][] = Array.from({ length: S }, () => []);
  const j = k + 1;
  for (let s = 0; s < S; s++) for (const l of cur[s]!) {
    addTo(next[s]!, { ...l, from: l, leg: null });
    if (s === 0) U.forEach((_, i) => {
      if (!Number.isNaN(open[i]![j]!) && !Number.isNaN(close[i]![k]!)) addTo(next[i + 1]!, { v: l.v + LOG_FEE - open[i]![j]!, peak: l.peak, worst: l.worst, from: l, leg: `${k}:${U[i]}` });
    });
    else if (!Number.isNaN(open[s - 1]![j]!) && !Number.isNaN(close[s - 1]![k]!)) addTo(next[0]!, { v: l.v + open[s - 1]![j]! + LOG_FEE, peak: l.peak, worst: l.worst, from: l, leg: `${k}:-` });
  }
  cur = next;
  if (process.env.DEBUG && k % 24 === 0) console.error(k, cur.map((x) => x.length).join(','));
}
// The replay sells what is held at the last close with the fee; that final balance is the curve's last point.
let best: { score: number; l: Label } | null = null;
for (let s = 0; s < S; s++) for (const l of cur[s]!) {
  const f = s === 0 ? l.v : l.v + mark[s - 1]![N - 1]! + LOG_FEE;
  const worst = Math.min(l.worst, f - Math.max(l.peak, f));
  const score = f + worst;
  if (!best || score > best.score) best = { score, l };
}
const legs: string[] = [];
for (let l: Label | null = best!.l; l; l = l.from) if (l.leg) legs.push(l.leg);
console.log(`score ~${Math.exp(best!.score).toFixed(6)} BTC, ${legs.length} legs`);
console.log(legs.reverse().join(' '));
