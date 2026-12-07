// BTC Ledger v2: cross-sectional z-momentum entry, minimax (worst-case) fee gate, shock exit, min-trade fallback.
// Reads one candle (quoted in BTC) per line on stdin, answers one decision per line; decides only from candles already seen.
import { createInterface } from 'node:readline';

const P = { K: 4, W: 96, BETA: 0.3, KAPPA: 0.5, HMAX: 48, ENTRY_Z: 3, EXIT_Z: 0, SHOCK: 4, SIZE: 100 };
const STEP_MS = 15 * 60_000, STEPS = 288, FEE = 0.003, FALLBACK_STEP = 280, FALLBACK_ASSET = 'ETH';
const HOLD = '{"action":"hold"}', SELL_ALL = '{"action":"sell","pct":100}';
const buy = (pct: number) => `{"action":"buy","pct":${pct}}`;

type Kind = 'bet' | 'min';
const closes = new Map<string, number[]>();
const zNow = new Map<string, number>();
let step = 0, lastT = -1, traded = false, done = false;
let pending: { side: 'buy' | 'sell'; kind: Kind; asset: string; t: number } | null = null;
let holding: { kind: Kind; asset: string } | null = null;

// z-momentum: K-step log return in units of the 1-step sd over the last W steps, plus that sd and the last step's z.
function zMom(xs: number[]): { z: number; sd: number; last: number } | null {
  if (xs.length < P.W + P.K + 1) return null;
  const r: number[] = [];
  for (let i = xs.length - P.W; i < xs.length; i++) r.push(xs[i] - xs[i - 1]);
  const m = r.reduce((a, b) => a + b, 0) / r.length;
  const sd = Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / r.length);
  if (!(sd > 0)) return null;
  return { z: (xs.at(-1)! - xs.at(-1 - P.K)!) / (sd * Math.sqrt(P.K)), sd, last: r.at(-1)! / sd };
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
  if (xs.length > P.W + P.K + 1) xs.shift();
  const s = zMom(xs);
  if (s) zNow.set(asset, s.z); else zNow.delete(asset);

  if (pending?.asset === asset) {
    if (c.t === pending.t + STEP_MS) {
      traded = true;
      holding = pending.side === 'buy' ? { kind: pending.kind, asset } : null;
      if (pending.kind === 'min' && pending.side === 'sell') done = true;
    }
    pending = null;
  }
  if (pending || done) return HOLD;
  const left = STEPS - step;

  if (holding) {
    if (holding.asset !== asset) return HOLD;
    // Shock exit on a one-candle crash; momentum exit when the lead fades; the min trip sells at once.
    const exit = holding.kind === 'min' || !s || s.last <= -P.SHOCK || s.z <= P.EXIT_Z;
    if (exit && left > 1) { pending = { side: 'sell', kind: holding.kind, asset, t: c.t }; return SELL_ALL; }
    return HOLD;
  }

  if (s && left > 2 && s.z >= P.ENTRY_Z) {
    const lead = [...zNow].every(([a, z]) => a === asset || s.z > z); // cross-sectional leader
    // Minimax gate: worst-case log gain (edge - KAPPA sd) over horizon H must beat the round-trip fee.
    const H = Math.min(P.HMAX, left - 1);
    const worst = (P.BETA * s.z - P.KAPPA) * s.sd * Math.sqrt(H);
    if (lead && worst > 2 * FEE) { pending = { side: 'buy', kind: 'bet', asset, t: c.t }; return buy(P.SIZE); }
  }
  if (!traded && step >= FALLBACK_STEP && asset === FALLBACK_ASSET) { pending = { side: 'buy', kind: 'min', asset, t: c.t }; return buy(20); }
  return HOLD;
}

for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) process.stdout.write(decide(line) + '\n');
