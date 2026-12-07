// Scores a bot on the kit's practice window and on every disjoint 3-day window of research/data (fetch.mjs),
// with the kit's own replay (harness sim/btc-ledger: ledgerStepsOf + runLedger), so each number is the server's rule.
// Usage: KIT=<unpacked kit> node research/eval.ts [bot=main.ts]
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const KIT = process.env.KIT ?? `${process.env.HOME}/make_fun_challenges/kitwork/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4-kit`;
const BOT = process.argv[2] ?? 'main.ts';
const DATA = new URL('./data/', import.meta.url).pathname;
const H = `${DATA}harness`;
if (!existsSync(`${H}/sim/btc-ledger/ledger.ts`)) {
  mkdirSync(H, { recursive: true });
  spawnSync('tar', ['xzf', `${KIT}/harness/harness-src.tar.gz`, '-C', H], { stdio: 'inherit' });
}
const { runLedger, STEP_MS } = await import(`${H}/sim/btc-ledger/ledger.ts`);
const { ledgerStepsOf, quoteCandleOf } = await import(`${H}/sim/btc-ledger/dataset.ts`);

const UNIVERSE = ['ETH', 'SOL', 'RAY'];
const STEPS = 288;
type Row = { t: number; o: string; h: string; l: string; c: string };
const parse = (text: string): Row[] => text.split('\n').filter(Boolean).map((l) => JSON.parse(l));

// Rejected orders by reason, over every window scored: the bot's books disagreeing with the ledger shows up here.
const rejected: Record<string, number> = {};

function score(series: Record<string, Row[]>, start_ms: number) {
  const window = { start_ms, end_ms: start_ms + STEPS * STEP_MS, steps: STEPS };
  const inWin = (r: Row) => r.t > window.start_ms && r.t <= window.end_ms;
  const q = (a: string) => series[a].filter(inWin).map(quoteCandleOf);
  const steps = ledgerStepsOf(UNIVERSE, q('BTC'), new Map(UNIVERSE.map((a) => [a, q(a)])), window);
  const input = steps.flat().map((c: any) =>
    `{"asset":"${c.asset}","t":${c.t},"open":"${c.o}","high":"${c.h}","low":"${c.l}","close":"${c.c}","volume":"0"}\n`).join('');
  const run = spawnSync('node', [BOT], { input, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (run.status !== 0) throw new Error(`bot exited ${run.status}: ${run.stderr.slice(0, 500)}`);
  const answers = run.stdout.split('\n');
  let i = 0;
  const { engine, score: s } = runLedger(UNIVERSE, steps, () => answers[i++]);
  if (i !== steps.flat().length) throw new Error(`answered ${i} of ${steps.flat().length}`);
  for (const e of engine.log) if (e.kind === 'rejected') rejected[e.reason] = (rejected[e.reason] ?? 0) + 1;
  return { score: s.score as bigint, dd: Number(s.drawdown_ppm) / 1e4, trades: s.trades as number };
}

// Practice window, exactly as grade-local replays it.
const practice: Record<string, Row[]> = {};
for (const a of ['BTC', ...UNIVERSE]) practice[a] = parse(gunzipSync(readFileSync(`${KIT}/dataset/candles/${a}.ndjson.gz`)).toString());
const manifest = JSON.parse(readFileSync(`${KIT}/dataset/manifest.json`, 'utf8'));
const p = score(practice, manifest.window.start_ms);
console.log(`practice  score ${p.score} pBTC  dd ${p.dd.toFixed(2)}%  trades ${p.trades}`);

// Historical windows: disjoint, 288 steps each.
const hist: Record<string, Row[]> = {};
for (const a of ['BTC', ...UNIVERSE]) hist[a] = parse(readFileSync(`${DATA}${a}.ndjson`, 'utf8'));
const first = hist.BTC[0].t - STEP_MS;
const last = hist.BTC.at(-1)!.t;
const rs: { score: number; dd: number; trades: number }[] = [];
for (let s = first; s + STEPS * STEP_MS <= last; s += STEPS * STEP_MS) {
  const r = score(hist, s);
  rs.push({ score: Number(r.score) / 1e12, dd: r.dd, trades: r.trades });
}
const summary = (xs: typeof rs) => {
  const v = xs.map((r) => r.score).sort((a, b) => a - b);
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  const se = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (v.length - 1) / v.length);
  const avg = (f: (r: (typeof rs)[0]) => number) => (xs.reduce((a, r) => a + f(r), 0) / xs.length).toFixed(2);
  const pct = (q: number) => v[Math.min(v.length - 1, Math.floor(v.length * q))].toFixed(5);
  return `n ${v.length}  mean ${mean.toFixed(5)} ±${se.toFixed(5)}  median ${pct(0.5)}  p10 ${pct(0.1)}  p90 ${pct(0.9)}  min ${v[0].toFixed(5)}  max ${v.at(-1)!.toFixed(5)}  >1: ${v.filter((x) => x > 1).length}  >=1.01: ${v.filter((x) => x >= 1.01).length}  >=1.02: ${v.filter((x) => x >= 1.02).length}  traded: ${xs.filter((r) => r.trades > 0).length}  trades ${avg((r) => r.trades)}  dd ${avg((r) => r.dd)}%`;
};
const half = rs.length >> 1;
console.log(`history   ${summary(rs)}`);
console.log(`  1st half ${summary(rs.slice(0, half))}`);
console.log(`  2nd half ${summary(rs.slice(half))}`);
console.log(`rejected  ${JSON.stringify(rejected)}`);
