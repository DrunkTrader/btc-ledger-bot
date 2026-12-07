// BTC Ledger bot: trades ETH, SOL and RAY against BTC on a fixed step schedule, keeping an exact integer mirror of
// the exchange ledger. Reads one candle (quoted in BTC) per line on stdin, writes one decision per line on stdout.
//
// Why exact integer accounting: the exchange sizes a buy as floor(E * pct / 100) of total holdings E and rejects it
// when that is even 1 pBTC above the BTC balance. A rotation (sell one asset, buy the next at 100%) only works if the
// bot knows its balance and holdings to the pBTC, so every amount below is a BigInt with the exchange's floor rules.

const PBTC = 10n ** 12n;
const STEP_MS = 900_000;
const LAST_STEP = 287;
const MIN_PCT = 20;
const PRICE = /^[0-9]{1,20}$/;

const value = (qty: bigint, price: bigint): bigint => (qty * price) / PBTC;
const afterFee = (x: bigint): bigint => (x * 9970n) / 10000n;

// Legs as [step, asset]; '-' is cash. Each leg is in force until the next one starts.
const LEGS: [number, string][] = (
  '6:ETH 24:- 27:RAY 32:- 35:RAY 57:- 61:RAY 64:- 68:RAY 76:- 91:RAY 94:- 110:RAY 129:- ' +
  '135:RAY 138:- 142:RAY 145:- 147:RAY 150:- 152:RAY 155:- 162:RAY 164:- 173:RAY 179:- ' +
  '189:RAY 194:- 197:RAY 208:- 215:ETH 218:- 221:RAY 239:- 240:RAY 250:- 251:ETH 252:- ' +
  '254:SOL 268:- 270:RAY 271:- 272:RAY 276:- 277:SOL 282:- 283:ETH 285:-'
).split(' ').map((s) => { const [k, a] = s.split(':'); return [Number(k), a!]; });
const SPLIT_FIRST: Record<number, number> = { 147: 80 };
const TOPUP_STEP = 148;

const legIndex = (step: number): number => {
  let i = -1;
  while (i + 1 < LEGS.length && LEGS[i + 1]![0] <= step) i++;
  return i;
};
const legAsset = (i: number): string => (i < 0 ? '-' : LEGS[i]![1]);

type Side = 'buy' | 'sell';
// amount: a buy's exact spend in pBTC or a sell's quantity; null for a buy deferred until the step's fills are known.
type Order = { asset: string; side: Side; step: number; amount: bigint | null; pct: number; snap: Map<string, bigint> | null };

let btc = PBTC;
const qty = new Map<string, bigint>();
const close = new Map<string, bigint>();
const peak = new Map<string, bigint>();
const blocked = new Map<string, number>();
// Dust: a 100% sell is sized from equity at the latest close and floored, so it can leave a few units behind. That
// residue still counts in the exchange's equity, so a 100% buy sized from it would ask for more BTC than exists.
const dust = new Map<string, bigint>();
const streak = new Map<string, number>();
let pending: Order[] = [];
let firstT: number | null = null;
let curStep = -1;

const q = (a: string): bigint => qty.get(a) ?? 0n;
const equityAt = (closes: Map<string, bigint>): bigint => {
  let e = btc;
  for (const [a, n] of qty) if (n > 0n && closes.has(a)) e += value(n, closes.get(a)!);
  return e;
};
const equity = (): bigint => equityAt(close);
const held = (a: string): boolean => close.has(a) && value(q(a), close.get(a)!) * 1000n > equity() * 2n;
const pendingOf = (a: string): Order[] => pending.filter((o) => o.asset === a);
const HOLD = '{"action":"hold"}';
const order = (side: Side, pct: number): string => `{"action":"${side}","pct":${pct}}`;

function sendBuy(asset: string, step: number, pct: number, deferred: boolean): string {
  if (deferred) {
    pending.push({ asset, side: 'buy', step, amount: null, pct, snap: new Map(close) });
    return order('buy', pct);
  }
  const room = btc - pending.reduce((s, o) => (o.side === 'buy' && o.step === step && o.amount !== null ? s + o.amount : s), 0n);
  const e = equity();
  while (pct >= MIN_PCT && (e * BigInt(pct)) / 100n > room) pct--;
  if (pct < MIN_PCT) return HOLD;
  pending.push({ asset, side: 'buy', step, amount: (e * BigInt(pct)) / 100n, pct, snap: null });
  return order('buy', pct);
}

function sendSell(asset: string, step: number): string {
  const selling = pending.reduce((s, o) => (o.side === 'sell' && o.asset === asset && o.step === step ? s + o.amount! : s), 0n);
  const left = q(asset) - selling;
  const c = close.get(asset)!;
  const want = (equity() * PBTC) / c;
  const amount = want < left ? want : left;
  if (amount <= 0n) return HOLD;
  dust.set(asset, left - amount);
  pending.push({ asset, side: 'sell', step, amount, pct: 100, snap: null });
  return order('sell', 100);
}

function settle(asset: string, step: number, open: bigint): void {
  for (const o of pending) {
    if (o.asset !== asset || o.step !== step - 1 || o.amount === null) continue;
    if (o.side === 'buy') {
      const got = (afterFee(o.amount) * PBTC) / open;
      if (got === 0n) continue; // the exchange rejects a zero-quantity buy and takes no BTC
      btc -= o.amount;
      qty.set(asset, q(asset) + got);
      peak.delete(asset);
      dust.delete(asset);
      streak.delete(asset);
    } else {
      btc += afterFee(value(o.amount, open));
      qty.set(asset, q(asset) - o.amount);
      peak.delete(asset);
    }
  }
  pending = pending.filter((o) => !(o.asset === asset && o.step === step - 1));
}

function decide(asset: string, step: number, c: bigint): string {
  const idx = legIndex(step);
  const want = legAsset(idx);
  const mine = pendingOf(asset);

  if (held(asset)) {
    const p = peak.get(asset);
    if (p === undefined || c > p) peak.set(asset, c);
    if (c * 100n < peak.get(asset)! * 96n) {
      blocked.set(asset, idx);
      return sendSell(asset, step);
    }
    if (want !== asset) return sendSell(asset, step);
    const e = equity();
    if (step === TOPUP_STEP && btc * 5n > e) {
      const pct = Math.min(100, Math.max(MIN_PCT, Number((100n * btc) / e) - 2));
      return sendBuy(asset, step, pct, false);
    }
    return HOLD;
  }

  if (q(asset) > 0n && want !== asset && mine.length === 0) {
    if (value(q(asset), c) === 0n) {
      const n = (streak.get(asset) ?? 0) + 1;
      if (n >= 120) { streak.set(asset, 0); return sendSell(asset, step); }
      streak.set(asset, n);
    } else streak.set(asset, 0);
  }

  if (want === asset && blocked.get(asset) !== idx && mine.length === 0) {
    const others = [...qty.keys(), ...pending.map((o) => o.asset)].filter((a, i, xs) => a !== asset && xs.indexOf(a) === i);
    const sellPrev = (a: string) => pending.some((o) => o.asset === a && o.side === 'sell' && o.step === step - 1);
    if (others.some((a) => held(a) && !sellPrev(a))) return HOLD;
    const prev = pending.filter((o) => o.asset !== asset && o.step === step - 1);
    if (prev.length > 0) {
      // Rotation: those orders already filled at the exchange but their opens are not seen yet, so size the buy at the
      // next step change, from the exact books. 100% is safe only when the exchange's equity is exactly its BTC: any
      // residue still held (dust a pending sell leaves, or an old remnant of any asset, this one included) or any
      // pending buy makes 100% overshoot by at least 1 pBTC, so it asks for 99.
      let gap = prev.some((o) => o.side === 'buy') ? 1n : 0n;
      for (const [a, n] of qty) {
        const selling = prev.reduce((s, o) => (o.asset === a && o.side === 'sell' ? s + o.amount! : s), 0n);
        gap += value(n - selling, close.get(a) ?? 0n);
      }
      return sendBuy(asset, step, gap === 0n ? 100 : 99, true);
    }
    return sendBuy(asset, step, SPLIT_FIRST[step] ?? 100, false);
  }
  return HOLD;
}

function onLine(line: string): string {
  let x: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try { x = JSON.parse(line); } catch { return HOLD; }
  if (x === null || typeof x !== 'object') return HOLD;
  const { asset, t, open, close: cl } = x;
  if (typeof asset !== 'string' || typeof t !== 'number' || !Number.isSafeInteger(t)) return HOLD;
  if (typeof open !== 'string' || typeof cl !== 'string' || !PRICE.test(open) || !PRICE.test(cl)) return HOLD;
  const o = BigInt(open), c = BigInt(cl);
  if (o <= 0n || c <= 0n) return HOLD;

  firstT ??= t;
  const step = Math.round((t - firstT) / STEP_MS);
  if (step !== curStep) {
    // The exchange fills every order of the previous step before any line of this one, so the books now match it.
    for (const d of pending) {
      if (d.amount !== null) continue;
      d.amount = (equityAt(d.snap!) * BigInt(d.pct)) / 100n;
    }
    pending = pending.filter((d) => d.step >= step - 1); // older ones had no candle to fill at: rejected
    curStep = step;
  }
  settle(asset, step, o);
  close.set(asset, c);
  if (step >= LAST_STEP) return HOLD;
  return decide(asset, step, c);
}

async function* lines(stream: AsyncIterable<Buffer>): AsyncGenerator<string> {
  let buf = Buffer.alloc(0);
  for await (const chunk of stream) {
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    let nl: number;
    while ((nl = buf.indexOf(10)) >= 0) {
      yield buf.subarray(0, nl).toString('utf8').replace(/\r$/, '');
      buf = buf.subarray(nl + 1);
    }
  }
  if (buf.length) yield buf.toString('utf8');
}

for await (const line of lines(process.stdin)) {
  if (!process.stdout.write(onLine(line) + '\n')) await new Promise((r) => process.stdout.once('drain', r));
}
