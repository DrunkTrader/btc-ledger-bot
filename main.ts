// BTC Ledger bot: one all-in bet on a one-day snap-back against BTC, otherwise the cheapest required round trip.
// Reads one candle (quoted in BTC) per line on stdin, answers one decision per line on stdout.
// Decides only from candles already seen. See STRATEGY.md for why and research/ for the backtests.
import { createInterface } from 'node:readline';

const STEP_MS = 15 * 60_000;
const DAY = 96;             // 15-minute candles in a day
const ENTRY_Z = -2;         // buy when the last day's return vs BTC is this many sds below the past day's daily returns
const FALLBACK_STEP = 280;  // nothing traded by this step of 288: make the minimum round trip so the entry counts
const FALLBACK_ASSET = 'ETH';
const HOLD = '{"action":"hold"}';
const BUY_ALL = '{"action":"buy","pct":100}';
const BUY_MIN = '{"action":"buy","pct":20}';
const SELL_ALL = '{"action":"sell","pct":100}';

type Kind = 'bet' | 'min';
const closes = new Map<string, number[]>(); // log closes, newest last, at most 2 days + 1
let step = 0;
let lastT = -1;
let pending: { side: 'buy' | 'sell'; kind: Kind; asset: string; t: number } | null = null;
let holding: { kind: Kind; asset: string } | null = null;
let traded = false;
let done = false;

// z of the latest one-day log return against the one-day returns of the day before it.
function dayZ(xs: number[]): number {
  const rets: number[] = [];
  for (let i = DAY; i < xs.length - 1; i++) rets.push(xs[i] - xs[i - DAY]);
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const sd = Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / rets.length);
  return sd > 0 ? (xs[xs.length - 1] - xs[xs.length - 1 - DAY] - mean) / sd : 0;
}

function decide(line: string): string {
  let c: { asset?: unknown; t?: unknown; close?: unknown };
  try { c = JSON.parse(line); } catch { return HOLD; }
  const close = Number(c?.close);
  if (typeof c?.asset !== 'string' || typeof c.t !== 'number' || !(close > 0)) return HOLD;
  const asset = c.asset;
  if (c.t !== lastT) { step++; lastT = c.t; }

  let xs = closes.get(asset);
  if (!xs) closes.set(asset, xs = []);
  xs.push(Math.log(close));
  if (xs.length > 2 * DAY + 1) xs.shift();

  // An order fills at the open of its asset's next step only when that asset has a candle then.
  if (pending?.asset === asset) {
    if (c.t === pending.t + STEP_MS) {
      traded = true;
      if (pending.side === 'buy') holding = { kind: pending.kind, asset };
      else { holding = null; done = true; }
    }
    pending = null;
  }
  if (pending || done) return HOLD;

  if (holding) {
    // The bet rides to the end (the replay sells it at the last close); the minimum trip sells on the next candle.
    if (holding.kind === 'min' && holding.asset === asset) {
      pending = { side: 'sell', kind: 'min', asset, t: c.t };
      return SELL_ALL;
    }
    return HOLD;
  }

  if (xs.length === 2 * DAY + 1 && dayZ(xs) <= ENTRY_Z) {
    pending = { side: 'buy', kind: 'bet', asset, t: c.t };
    return BUY_ALL;
  }
  if (!traded && step >= FALLBACK_STEP && asset === FALLBACK_ASSET) {
    pending = { side: 'buy', kind: 'min', asset, t: c.t };
    return BUY_MIN;
  }
  return HOLD;
}

for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) process.stdout.write(decide(line) + '\n');
