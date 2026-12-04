# Strategy — "Patient Long"

The score is **final BTC × (1 − worst drawdown)**, so a trade has to earn its
keep twice: raise the final balance *and* not deepen the worst drawdown.
Two facts from the practice window (1–4 Dec 2026, 288 fifteen-minute
candles of ETH, SOL and RAY quoted in BTC) drive every decision:

1. **Fees punish activity.** Each trade costs 0.3% and fills at the next
   candle's open. The kit's own momentum baseline flips on every candle,
   pays 440 trades of fees and scores **0.62 BTC** on the practice window.
   This bot trades at most a handful of times.
2. **Ratios drift for hours, then reverse slowly.** A 12-hour / 24-hour
   momentum window is slow enough to ignore 15-minute noise and fast enough
   to leave a real downtrend before it eats the score.

## Rules (per asset, exact integer arithmetic — no floats, no clock, no randomness)

- **Enter:** at the asset's first candle, buy **25% of total holdings**.
  Three assets at 25% each leaves 25% of the paper BTC in cash as a buffer,
  so a sudden fall in all three at once costs at most ~75% of the fall.
- **Exit:** sell **100%** of the asset when its close has fallen **2% or
  more** over the last **48 candles (12 h)** *or* over the last **96 candles
  (24 h)**. The test is cross-multiplied (`close × 10000 ≤ old × 9800`), so
  it is exact — no float division anywhere.
- **Re-enter:** buy 25% again only when **every** available momentum (12 h
  and 24 h, once warmed up) is back at **+2% or better**, so a dead-cat
  bounce does not pull the bot back in.
- **Otherwise hold.** Nothing else is ever traded.

Fills are inferred exactly as the rules state them: an order decided on a
line fills at the open of the asset's next candle, so when the asset's next
line arrives exactly one step later the pending order has filled; when the
next line is later (the asset had no candle at the next step) the order was
rejected and nothing changed.

## Measured on the practice window (local replica of the house engine, exact
integer replay; the kit's `grade-local --driver process` reproduces it)

| Bot | Score (BTC) | Final (BTC) | Worst DD | Trades |
| --- | --- | --- | --- | --- |
| Hold (no trades — ineligible) | 1.0000 | 1.0000 | 0.00% | 0 |
| Kit momentum baseline | 0.6209 | 0.7880 | 21.20% | 440 |
| Buy-and-hold 33% × 3, no exit | 1.0544 | 1.0809 | 2.45% | 3 |
| **Patient Long (this bot)** | **1.0208** | **1.0377** | **1.63%** | **7** |

Buy-and-hold scores higher on this one uptrend window — but on the same
window mirrored into a downtrend it scores **0.823**, while Patient Long
scores **0.954**: the exit rule gives up ~3.5 points of upside to insure
~13 points of downside. On rolling 144-step windows cut from the practice
data its mean score is 0.993 with a worst window of 0.974 (buy-and-hold:
mean 1.001, worst 0.967). Shorter/faster exits were tested and rejected:
12 h-only exits whipsaw (0.996 full, 13 trades), tight trailing stops
churn (0.91–0.98 full), and rotating into the single strongest asset
collapses (0.75–0.85 full).

## What it does not do

- No leverage, no shorting, no network, no environment reads, no model
  calls. One file, Node 22 standard library only (`node:fs` is not even
  used — stdin/stdout only).
- No position is ever larger than 25% of total holdings at entry, and the
  three 25% buys always fit inside the BTC balance, so no buy is ever
  rejected for insufficient funds.
