// Downloads public 15-minute USDT candles for BTC, ETH, SOL and RAY into research/data/<ASSET>.ndjson,
// in the kit's candle-file shape ({t: close ms, o,h,l,c: USD x 10^12 as integer strings}).
// Research only: the bot never reads these. Usage: node research/fetch.mjs [days=360]
import { mkdirSync, writeFileSync } from 'node:fs';

const days = Number(process.argv[2] ?? 360);
const STEP = 15 * 60_000;
const dir = new URL('./data/', import.meta.url);
mkdirSync(dir, { recursive: true });

// "1436.38000000" -> "1436380000000000" (x 10^12), exact.
const scaled = (s) => { const [i, f = ''] = s.split('.'); return BigInt(i + f.padEnd(12, '0').slice(0, 12)).toString(); };

const end = Math.floor(Date.now() / STEP) * STEP;
for (const asset of ['BTC', 'ETH', 'SOL', 'RAY']) {
  const rows = [];
  for (let from = end - days * 86_400_000; from < end; ) {
    const url = `https://data-api.binance.vision/api/v3/klines?symbol=${asset}USDT&interval=15m&limit=1000&startTime=${from}`;
    const k = await (await fetch(url)).json();
    if (!Array.isArray(k) || k.length === 0) break;
    for (const [open, o, h, l, c] of k) if (open + STEP <= end) rows.push({ t: open + STEP, o: scaled(o), h: scaled(h), l: scaled(l), c: scaled(c) });
    from = k.at(-1)[0] + STEP;
  }
  writeFileSync(new URL(`${asset}.ndjson`, dir), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
  console.log(asset, rows.length, 'candles', new Date(rows[0].t).toISOString(), '->', new Date(rows.at(-1).t).toISOString());
}
