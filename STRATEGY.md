# Strategy: cross-sectional z-momentum with a minimax fee gate and a shock exit

The bot holds BTC until one asset is clearly running ahead of the others against BTC. Then it puts everything on that asset and gets out as soon as the run stalls or crashes.

- **Z-momentum.** For each asset (ETH, SOL, RAY) it divides the last hour's (4 candles) BTC-quoted log return by the 15-minute volatility over the last day, scaled to one hour.
- **Cross-sectional.** It only buys the asset whose z is the highest of the three, and only when that z is 3 or more.
- **Minimax gate.** It buys only if the worst case still beats the 0.6% round-trip fee. The worst case is the expected gain over the next 12 hours (0.3 × z × σ × √H), minus 0.5 σ√H for uncertainty. The gate binds: with it off the mean falls to 0.98016 and the best window to 1.095. It mostly blocks entries late in the window, when H is short. BETA = 0.3 assumes momentum continues, which the measured return autocorrelation (within ±0.1) does not support.
- **Shock exit.** It sells 100% when the held asset's latest candle falls 4 or more sds, or when its z drops to 0 or below. It holds at most one asset.
- If nothing has traded by step 280 of 288, it makes the minimum round trip: 20% into ETH, sold on the next candle. An entry with no trade ranks below every entry that traded.
- An order that fails to fill (the asset has no candle at the next step) leaves the state unchanged.

## Why a bet and not an edge

This is a deliberate high-variance entry. Prizes go to the top 3 of several thousand entries on one unseen window, and the backtests below found no rule whose average beats just holding BTC. The cheapest required trade averages 0.9976 BTC and can't place. This bet averages less but sometimes finishes well above 1 BTC.

`research/eval.ts` scores a bot with the kit's own replay code (`sim/btc-ledger` from the harness) on the practice window and on 120 separate 3-day windows of public 15-minute history (`research/fetch.mjs`, Dec 2025 to Dec 2026). It reproduces the server's practice score to the pBTC. Results, mean score over the 120 windows:

| Rule | Mean | Windows above 1 BTC | Practice |
| --- | --- | --- | --- |
| Buy 20% after a 3-sd 15-minute drop vs BTC (the first version of this bot) | 0.98406 | 0 | 1.00033 |
| Same, 4 sd | 0.99316 | 1 | 0.99773 |
| Buy after a 2.5-sd 4-hour drop | 0.99749 (53 of 120 traded) | 11 | no trade |
| Buy after a 2.5-sd 4-hour rise | 0.99664 | 5 | 1.01014 |
| Buy after a 2-sd 1-day rise | 0.99191 | 10 | 1.02155 |
| Buy after a 2-sd 1-day drop | 0.99170 | 13 | 1.02859 |
| Cheapest required trade: one 20% ETH round trip | 0.99757 ±0.00004 | 0 | 0.99784 |
| Previous entry: 100% after a 2-sd 1-day drop, held to the end | 0.97804 ±0.00299 (worst 0.790, best 1.095, 3 windows at 1.02 or more, all in the 2nd half) | 14 | 1.06142 |
| Same z-momentum without the exits (held to the end) | 0.97188 ±0.00406 | 11 | 1.04731 |
| z-momentum, entry z 2.5 / 3.5 (stability check) | 0.97887 / 0.98896 | 6 / 4 | 0.99423 / 0.97374 |
| **This bot: z-momentum, entry z ≥ 3, shock and fade exits** | **0.98463 ±0.00266** (worst 0.822, best 1.140, 3 windows at 1.02 or more, 2 in the 1st half and 1 in the 2nd) | 5 | 0.97722 |

None of the signal rules beat the 0.6% round-trip fee on average out of sample. The alt/BTC ratios barely trend or snap back at any horizon tested (the autocorrelation of their returns stays within ±0.1). On the practice days, public history and make.fun's DEX recordings agree closely, so the history is a fair stand-in. All three alts rose 7–9% against BTC during the practice window, which is why long bets score well there.

It uses no randomness, so both runs give the same answers.
