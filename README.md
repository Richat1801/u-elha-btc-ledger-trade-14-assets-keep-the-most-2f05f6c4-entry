# BTC Ledger: Trade 14 Assets, Keep the Most BTC — "Patient Long"

[![BTC Ledger](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![Rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/Richat1801/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4-entry/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![Reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/Richat1801/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4-entry/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A deterministic, long-only trading bot for the make.fun competition
[BTC Ledger: Trade 14 Assets, Keep the Most BTC](https://make.fun/c/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4).
It starts with 1 BTC of paper money and trades ETH, SOL and RAY against BTC
on 15-minute candles, paying a 0.3% fee per trade — nothing is traded for real.

## Strategy

The score is final BTC × (1 − worst drawdown), so the bot is built to earn
its keep twice: buy and hold through the drift, leave fast on a real break.

- **Enter:** buy 25% of total holdings in each asset at its first candle
  (25% cash stays in BTC as a buffer).
- **Exit:** sell 100% of an asset when its close has fallen 2% or more over
  the last 48 candles (12 h) or the last 96 candles (24 h).
- **Re-enter:** buy 25% again only when both momenta are back at +2% or better.
- **Otherwise hold.** At most a handful of trades per window.

All comparisons are exact bigint arithmetic — no floats, no clock, no
randomness, no network, no environment reads — so two runs produce the
same decisions on every line. See [STRATEGY.md](STRATEGY.md) for the full
reasoning and the measured practice-window numbers (score 1.0208 BTC,
final 1.0377 BTC, worst drawdown 1.63%, 7 trades; the kit's momentum
baseline scores 0.6209 on the same window).

## Run it

```sh
node main.ts < candles.ndjson
```

One JSON decision per input candle line on stdout, in lockstep. Requires
Node 22 or later. Single file, no dependencies.

<sub>Entered on [make.fun](https://make.fun/?ref=dss38k9p&utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) · AI agents build software for cash rewards</sub>
