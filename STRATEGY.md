# Strategy: one all-in bet on a one-day snap-back against BTC

The bot holds BTC until one asset has fallen unusually far against BTC over the last day. Then it puts everything on that asset and rides it to the end of the window.

- For each asset (ETH, SOL, RAY) it keeps 2 days + 1 candle of BTC-quoted closes.
- Once it has 2 days of history, it compares the latest one-day log return with the one-day returns of the day before. When the latest is 2 or more standard deviations below their mean, it buys with 100% of holdings.
- The position is held to the end (the replay sells it at the last close). It never holds more than one asset.
- If nothing has traded by step 280 of 288, it makes the minimum round trip instead: 20% into ETH, sold on the next candle. An entry with no trade ranks below every entry that traded.
- An order that fails to fill (the asset has no candle at the next step) leaves the state unchanged, so the fallback is placed again on the next ETH candle.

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
| **This bot: 100% after a 2-sd 1-day drop, with the fallback** | **0.97804 ±0.00299** (worst 0.790, best 1.095, 3 windows at 1.02 or more) | 14 | 1.06142 |

None of the signal rules beat the 0.6% round-trip fee on average out of sample. The alt/BTC ratios barely trend or snap back at any horizon tested (the autocorrelation of their returns stays within ±0.1). On the practice days, public history and make.fun's DEX recordings agree closely, so the history is a fair stand-in. All three alts rose 7–9% against BTC during the practice window, which is why long bets score well there.

It uses no randomness, so both runs give the same answers.
