// BTC Ledger bot: stays in BTC and makes only the one round trip the rules require, as cheaply as it can.
// Reads one candle (quoted in BTC) per line on stdin, answers one decision per line on stdout.
// Why not trade a signal: see STRATEGY.md and research/ (no price rule tested beat the 0.6% round-trip fee).
import { createInterface } from 'node:readline';

const STEP_MS = 15 * 60_000;
const ASSET = 'ETH'; // the least volatile of the three against BTC, so one candle of exposure risks least
const HOLD = '{"action":"hold"}';
const ORDER = { buy: '{"action":"buy","pct":20}', sell: '{"action":"sell","pct":100}' };

let phase: 'buy' | 'sell' | 'done' = 'buy';
let pendingT: number | null = null; // close time of the line whose order waits to fill

function decide(line: string): string {
  let c: { asset?: unknown; t?: unknown };
  try { c = JSON.parse(line); } catch { return HOLD; }
  if (c?.asset !== ASSET || typeof c.t !== 'number') return HOLD;
  if (pendingT !== null) {
    // An order fills at the next step's open only when the asset has a candle then; otherwise place it again.
    if (c.t === pendingT + STEP_MS) phase = phase === 'buy' ? 'sell' : 'done';
    pendingT = null;
  }
  if (phase === 'done') return HOLD;
  pendingT = c.t;
  return ORDER[phase];
}

for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) process.stdout.write(decide(line) + '\n');
