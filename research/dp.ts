// Finds the best all-in hold schedule for the practice window by dynamic programming over (step, holding), using the
// exact BTC-quoted opens the ledger fills at, then prints it as legs ("step:ASSET" buy decided, "step:-" sell decided).
// Hindsight on a known window: it says nothing about any other window.
// Usage: node research/dp.ts [maxLegs]
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const KIT = process.env.KIT ?? `${process.env.HOME}/make_fun_challenges/kitwork/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4-kit`;
const H = new URL('./data/harness/', import.meta.url).pathname;
if (!existsSync(`${H}sim/btc-ledger/dataset.ts`)) throw new Error('run research/eval.ts once to unpack the harness');
const { ledgerStepsOf, quoteCandleOf } = await import(`${H}sim/btc-ledger/dataset.ts`);
const U = ['ETH', 'SOL', 'RAY'];
const MAX_LEGS = Number(process.argv[2] ?? 1e9);
const LOG_FEE = Math.log(0.997);

const rows = (a: string) => gunzipSync(readFileSync(`${KIT}/dataset/candles/${a}.ndjson.gz`)).toString().split('\n').filter(Boolean).map((l) => JSON.parse(l));
const manifest = JSON.parse(readFileSync(`${KIT}/dataset/manifest.json`, 'utf8'));
const w = manifest.window;
const q = (a: string) => rows(a).filter((r: any) => r.t > w.start_ms && r.t <= w.end_ms).map(quoteCandleOf);
const steps: any[][] = ledgerStepsOf(U, q('BTC'), new Map(U.map((a) => [a, q(a)])), w);
const N = steps.length;
const open = U.map((a) => steps.map((s) => { const c = s.find((x: any) => x.asset === a); return c ? Math.log(Number(c.o)) : NaN; }));
const close = U.map((a) => steps.map((s) => { const c = s.find((x: any) => x.asset === a); return c ? Math.log(Number(c.c)) : NaN; }));
const lastClose = U.map((_, i) => close[i]!.findLast((x) => !Number.isNaN(x))!);

// State 0 = cash (value: log BTC), state i+1 = holding U[i] (value: log quantity). Orders decided at step k fill at
// open k+1, and none may be decided on the last step; a rotation goes through one cash step. legs counts buys.
type Cell = { v: number; prev: [number, number, number] | null };
const S = U.length + 1;
const best: Cell[][][] = Array.from({ length: N + 1 }, () => Array.from({ length: S }, () => [] as Cell[]));
const put = (k: number, s: number, L: number, c: Cell) => {
  if (L > MAX_LEGS) return;
  const cur = best[k]![s]![L];
  if (!cur || c.v > cur.v) best[k]![s]![L] = c;
};
put(0, 0, 0, { v: 0, prev: null });
for (let k = 0; k < N; k++) {
  for (let s = 0; s < S; s++) best[k]![s]!.forEach((c, L) => {
    if (!c) return;
    put(k + 1, s, L, { v: c.v, prev: [k, s, L] });
    if (k >= N - 1) return;
    const j = k + 1;
    if (s === 0) {
      U.forEach((_, i) => {
        if (!Number.isNaN(open[i]![j]!) && !Number.isNaN(close[i]![k]!)) put(j, i + 1, L + 1, { v: c.v + LOG_FEE - open[i]![j]!, prev: [k, s, L] });
      });
    } else if (!Number.isNaN(open[s - 1]![j]!) && !Number.isNaN(close[s - 1]![k]!)) {
      put(j, 0, L, { v: c.v + open[s - 1]![j]! + LOG_FEE, prev: [k, s, L] });
    }
  });
}
// The replay sells what is held at the last close, with the fee.
let end = { s: 0, L: 0, v: -Infinity };
for (let s = 0; s < S; s++) best[N]![s]!.forEach((c, L) => {
  if (!c) return;
  const v = s === 0 ? c.v : c.v + lastClose[s - 1]! + LOG_FEE;
  if (v > end.v) end = { s, L, v };
});
const legs: string[] = [];
for (let k = N, s = end.s, L = end.L; k > 0;) {
  const [pk, ps, pL] = best[k]![s]![L]!.prev!;
  if (ps !== s) legs.push(`${pk}:${s === 0 ? '-' : U[s - 1]}`);
  k = pk; s = ps; L = pL;
}
console.log(`final ~${Math.exp(end.v).toFixed(5)} BTC, ${legs.length} legs`);
console.log(legs.reverse().join(' '));
