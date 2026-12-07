# Strategy: one all-in bet on RAY against BTC, held to the end

The bot buys RAY with 100% of its BTC on RAY's second candle of the window and holds it to the end; the replay sells it at the last close. If RAY has not filled by step 200 (no candle at the next step), it buys ETH instead, so the entry always makes its one required trade.

## Why a bet

Prizes go to the top 3 of several thousand entries on one unseen 3-day window. The research in `reports/` (not committed) and the backtests below found no 15-minute to 1-day rule that beats the 0.3% fee per trade on average. Contest theory says that when only a small share of entrants win, the entry should maximise variance with a single position held long enough to pay one fee, not trade often. RAY is the most volatile of the three alts against BTC, so it gives the widest spread of outcomes.

Entering on the second candle, not the first, gives the bet its own entry price, so its score does not tie (and lose the tie on receipt time) with all-in-RAY entries that bought on the first candle.

## Backtest

`research/eval.ts` scores a bot with the kit's own replay on the practice window and on 120 separate 3-day windows of public 15-minute history (Dec 2025 to Dec 2026). The ledger rejected none of its orders.

| Bot | Practice | Average over 120 windows | Worst / best | Windows at 1.02 or more | Typical drawdown |
| --- | --- | --- | --- | --- | --- |
| **This bot: hold RAY** | **1.04206** | **0.93416 ±0.00740** | 0.663 / 1.152 | **11** | 6.9% |
| Fixed schedule fitted to the practice window (previous entry) | 1.42953 | 0.75425 ±0.00732 | 0.467 / 1.086 | 2 | 14.0% |
| v2: z-momentum with shock exit | 0.97722 | 0.98463 ±0.00266 | 0.822 / 1.140 | 3 | 1.2% |
| Minimum single trade | 0.99784 | 0.99757 ±0.00004 | 0.996 / 0.999 | 0 | 0.1% |

It loses about 7% on an average window. That is the price of the 11-in-120 chance of finishing at 1.02 BTC or more.

## Earlier research

Rules tested before this bot, all deciding from past candles only:

`research/eval.ts` scores a bot with the kit's own replay code (`sim/btc-ledger` from the harness) on the practice window and on 120 separate 3-day windows of public 15-minute history (`research/fetch.mjs`, Dec 2025 to Dec 2026). It reproduces the server's practice score to the pBTC. Results, mean score over the 120 windows:

| Rule | Mean | Windows above 1 BTC | Practice |
| --- | --- | --- | --- |
| Buy 20% after a 3-sd 15-minute drop vs BTC (the first entry) | 0.98406 | 0 | 1.00033 |
| Same, 4 sd | 0.99316 | 1 | 0.99773 |
| Buy after a 2.5-sd 4-hour drop | 0.99749 (53 of 120 traded) | 11 | no trade |
| Buy after a 2.5-sd 4-hour rise | 0.99664 | 5 | 1.01014 |
| Buy after a 2-sd 1-day rise | 0.99191 | 10 | 1.02155 |
| Buy after a 2-sd 1-day drop | 0.99170 | 13 | 1.02859 |
| Cheapest required trade: one 20% ETH round trip | 0.99757 ±0.00004 | 0 | 0.99784 |
| 100% after a 2-sd 1-day drop, held to the end | 0.97804 ±0.00299 (worst 0.790, best 1.095, 3 windows at 1.02 or more, all in the 2nd half) | 14 | 1.06142 |
| Same z-momentum without the exits (held to the end) | 0.97188 ±0.00406 | 11 | 1.04731 |
| z-momentum, entry z 2.5 / 3.5 (stability check) | 0.97887 / 0.98896 | 6 / 4 | 0.99423 / 0.97374 |
| v2: z-momentum, entry z ≥ 3, shock and fade exits | 0.98463 ±0.00266 (worst 0.822, best 1.140, 3 windows at 1.02 or more, 2 in the 1st half and 1 in the 2nd) | 5 | 0.97722 |

None of the signal rules beat the 0.6% round-trip fee on average out of sample. The alt/BTC ratios barely trend or snap back at any horizon tested (the autocorrelation of their returns stays within ±0.1). On the practice days, public history and make.fun's DEX recordings agree closely, so the history is a fair stand-in. All three alts rose 7–9% against BTC during the practice window, which is why long bets score well there.

It uses no randomness, so both runs give the same answers.
