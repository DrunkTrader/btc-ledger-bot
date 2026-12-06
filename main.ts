// BTC Ledger bot: snap-back after sharp drops against BTC.
// Reads one candle (quoted in BTC) per line on stdin, answers one decision per line on stdout.
// Decides only from candles already seen. See STRATEGY.md.
import { createInterface } from 'node:readline';

const STEP_MS = 15 * 60_000;
const WINDOW = 48;      // candles of history used for the volatility estimate (12 h)
const ENTRY_Z = -3.0;   // buy when the last candle's log return is this many sds below normal
const MAX_BARS = 4;     // sell after holding this many candles at most
const BUY_PCT = 20;
const HOLD = '{"action":"hold"}';

interface View {
  closes: number[];                 // past closes, newest last
  held: boolean;
  bars: number;                     // candles seen while held
  target: number;                   // close before the drop: exit once regained
  pending: { side: 'buy' | 'sell'; t: number; target: number } | null;
}
const views = new Map<string, View>();

function decide(line: string): string {
  let c: { asset: string; t: number; close: string };
  try { c = JSON.parse(line); } catch { return HOLD; }
  if (typeof c?.asset !== 'string' || typeof c.t !== 'number') return HOLD;
  const close = Number(c.close);
  if (!(close > 0)) return HOLD;

  let v = views.get(c.asset);
  if (!v) views.set(c.asset, v = { closes: [], held: false, bars: 0, target: 0, pending: null });

  // An order fills only when the asset's next candle comes exactly one step later.
  if (v.pending) {
    if (c.t === v.pending.t + STEP_MS) {
      v.held = v.pending.side === 'buy';
      v.bars = 0;
      v.target = v.pending.target;
    }
    v.pending = null;
  }

  const prev = v.closes.at(-1);
  v.closes.push(close);
  if (v.closes.length > WINDOW + 1) v.closes.shift();

  if (v.held) {
    v.bars++;
    if (v.bars >= MAX_BARS || close >= v.target) {
      v.pending = { side: 'sell', t: c.t, target: 0 };
      return '{"action":"sell","pct":100}';
    }
    return HOLD;
  }

  if (prev === undefined || v.closes.length < WINDOW + 1) return HOLD;
  const rets: number[] = [];
  for (let i = 1; i < v.closes.length - 1; i++) rets.push(Math.log(v.closes[i] / v.closes[i - 1]));
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const sd = Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / rets.length);
  const z = sd > 0 ? (Math.log(close / prev) - mean) / sd : 0;
  if (z <= ENTRY_Z) {
    v.pending = { side: 'buy', t: c.t, target: prev };
    return `{"action":"buy","pct":${BUY_PCT}}`;
  }
  return HOLD;
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of rl) process.stdout.write(decide(line) + '\n');
