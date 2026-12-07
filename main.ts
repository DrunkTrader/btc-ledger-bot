// BTC Ledger bot: one all-in bet. Buys RAY with 100% of holdings on its second candle and holds it to the end of the
// window (the replay sells it at the last close). Reads one candle (quoted in BTC) per line on stdin and answers one
// decision per line on stdout. See STRATEGY.md for why a single high-variance bet.
import { createInterface } from 'node:readline';

const STEP_MS = 15 * 60_000;
const TARGET = 'RAY';
const FALLBACK = 'ETH'; // used only if RAY has not filled by FALLBACK_STEP, so the entry always trades
const FALLBACK_STEP = 200;
const SKIP = 1; // RAY candles to let pass first: an entry price of its own, so it never ties all-in-RAY bots entered at the first candle
const HOLD = '{"action":"hold"}';
const BUY_ALL = '{"action":"buy","pct":100}';

let step = 0;
let lastT = -1;
let pending: { asset: string; t: number } | null = null;
let filled = false;
let seen = 0;

function decide(line: string): string {
  let c: { asset?: unknown; t?: unknown };
  try { c = JSON.parse(line); } catch { return HOLD; }
  if (typeof c?.asset !== 'string' || typeof c.t !== 'number') return HOLD;
  if (c.t !== lastT) { step++; lastT = c.t; }
  // An order fills at the open of its asset's next step only when that asset has a candle then; otherwise retry.
  if (pending?.asset === c.asset) {
    if (c.t === pending.t + STEP_MS) filled = true;
    pending = null;
  }
  if (filled || pending) return HOLD;
  if (c.asset === TARGET && seen++ < SKIP) return HOLD;
  if (c.asset === TARGET || (step >= FALLBACK_STEP && c.asset === FALLBACK)) {
    pending = { asset: c.asset, t: c.t };
    return BUY_ALL;
  }
  return HOLD;
}

for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) process.stdout.write(decide(line) + '\n');
