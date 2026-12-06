# Strategy: stay in BTC, make the one required round trip as cheaply as possible

The bot keeps everything in BTC. On the first ETH candle it buys ETH with 20% of holdings (the smallest trade the rules allow). On the next ETH candle it sells all of that ETH. After that it holds to the end. If either order fails to fill (ETH has no candle at the next step), it places the same order again on the next ETH candle. ETH is used because it is the least volatile of the three assets against BTC, so one candle of exposure risks the least.

## Why it doesn't trade a signal

The score is final BTC times one minus the worst drawdown, and every trade pays 0.3%, so a 20% round trip costs about 0.12% of holdings. A signal has to earn more than that to help.

`research/eval.ts` scores a bot with the kit's own replay code (`sim/btc-ledger` from the harness) on the practice window and on 120 separate 3-day windows of public 15-minute history (`research/fetch.mjs`, Dec 2025 to Dec 2026). It reproduces the server's practice score to the pBTC. Results, mean score over the 120 windows:

| Rule | Mean | Windows above 1 BTC | Practice |
| --- | --- | --- | --- |
| Buy 20% after a 3-sd 15-minute drop vs BTC (the first version of this bot) | 0.98406 | 0 | 1.00033 |
| Same, 4 sd | 0.99316 | 1 | 0.99773 |
| Buy after a 2.5-sd 4-hour drop | 0.99749 (53 of 120 traded) | 11 | no trade |
| Buy after a 2.5-sd 4-hour rise | 0.99664 | 5 | 1.01014 |
| Buy after a 2-sd 1-day rise | 0.99191 | 10 | 1.02155 |
| Buy after a 2-sd 1-day drop | 0.99170 | 13 | 1.02859 |
| **This bot: one 20% ETH round trip** | **0.99757 ±0.00004** | 0 | 0.99784 |

None of the signal rules beat the 0.6% round-trip fee out of sample. The alt/BTC ratios barely trend or snap back at any horizon tested (the autocorrelation of their returns stays within ±0.1). The practice window's three days were a strong rise of all three alts against BTC, so any long bet scored well there, but that doesn't carry over to other windows. The best average score is therefore the smallest cost the rules force.

It uses no randomness, so both runs give the same answers.
