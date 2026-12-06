# Strategy: snap-back after sharp drops against BTC

The bot keeps its holdings in BTC and only steps out briefly when an asset falls unusually hard against BTC.

- For each asset (ETH, SOL, RAY) it keeps the last 48 closes of the asset's BTC price (12 hours of 15-minute candles).
- On each new candle it measures that candle's log return against the mean and standard deviation of the previous 47 returns.
- When the return is 3 or more standard deviations below normal, it buys with 20% of total holdings, expecting part of the drop to reverse.
- It sells the whole position once the price regains the close from before the drop, or after 4 candles (1 hour), whichever comes first.
- Otherwise it holds.

Why so conservative: the score is final BTC times one minus the worst drawdown, and every trade pays 0.3%. Doing nothing keeps exactly 1 BTC, so the bot only trades on rare, sharp moves and caps each position at 20%. With a 2-sd entry it traded 46 times on the practice window and lost to fees; at 3 sd it trades rarely and finishes just above 1 BTC.

It decides only from candles it has already been sent. It uses no randomness, so both runs give the same answers.
