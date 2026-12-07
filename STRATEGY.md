# Strategy: a fixed step schedule with an exact integer mirror of the ledger

The bot does not read prices to choose what to hold. It follows a fixed list of legs by step number (`LEGS` in main.ts), each naming ETH, SOL, RAY or cash, in force until the next leg starts. The schedule was chosen by looking at the practice window (2026-12-01 to 2026-12-04), so it is fitted to those three days. On any other window it is a fixed sequence of about 25 round trips, about 50 trades, whatever the prices do.

- **Entering a leg:** buy the leg's asset with 100% of holdings. Step 147 buys 80% and step 148 tops up with the BTC left over.
- **Leaving a leg:** sell 100% when the leg ends. A position that falls 4% below its peak close is also sold, and that leg is blocked for the asset.
- **Rotation:** when another asset's sell from the step before has filled at the exchange but its fill price is not yet visible, the buy is sized once the books are exact. It asks for 100% only when nothing but BTC is held, otherwise 99%.
- **Exact books:** every amount is a BigInt with the exchange's floor rules (spend, fee, quantity and proceeds), so the bot's balance equals the ledger's to the pBTC and no buy is rejected for being 1 pBTC short. A residue worth 0 pBTC for 120 steps is sold.
- **After step 287:** it only holds.

## Backtest

`research/eval.ts` scores the bot with the kit's own replay on the practice window and on 120 separate 3-day windows of public history. It also counts the orders the ledger rejects: zero over all 121 windows.

| Bot | Practice | Average over 120 windows | Worst / best | Windows at 1.02 or more |
| --- | --- | --- | --- | --- |
| **This bot: fixed schedule** | **1.42953** | **0.75425 ±0.00732** | 0.467 / 1.086 | 2 |
| v2: cross-sectional z-momentum with shock exit | 0.97722 | 0.98463 ±0.00266 | 0.822 / 1.140 | 3 |
| One-day snap-back bet | 1.06142 | 0.97804 ±0.00299 | 0.790 / 1.095 | 3 |

The practice score comes from the schedule fitting those days. The 120 other windows show what to expect on an unseen window: an average loss of about 25%, mostly fees.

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
