// BTC Ledger bot: "Patient Long".
//
// The score is final BTC times (1 - worst drawdown), so a trade has to earn its
// keep twice: it must raise the final balance AND not deepen the worst
// drawdown. Two facts from the practice window drive this bot:
//
//   - The 0.3% fee per trade and the fill at the next candle's open make
//     frequent trading a guaranteed loss: the kit's own momentum baseline
//     flips on every candle, pays 440 trades of fees and scores 0.62 BTC on
//     the practice window. This bot trades at most a handful of times.
//   - The three ratios (ETH, SOL, RAY quoted in BTC) drift for hours at a
//     time and reverse slowly. A 12-hour / 24-hour momentum window is slow
//     enough to ignore 15-minute noise and fast enough to get out of a real
//     downtrend before it eats the score.
//
// The rule, per asset, in exact integer arithmetic (no float, no clock, no
// randomness, no network, no environment reads):
//
//   - At the asset's first candle, buy 25% of total holdings. Three assets
//     at 25% each leaves 25% of the paper BTC in cash as a buffer, so a
//     sudden fall in all three at once costs at most ~75% of the fall.
//   - Exit: sell 100% of the asset when its close has fallen 2% or more over
//     the last 48 candles (12 h) OR over the last 96 candles (24 h).
//   - Re-enter: buy 25% again only when BOTH available momenta are back at
//     +2% or better, so a dead-cat bounce does not pull it back in.
//   - Otherwise hold. Nothing else is ever traded.
//
// Fills are inferred exactly as the rules state them: an order decided on a
// line fills at the open of the asset's next candle, so when the asset's next
// line arrives exactly one step later the pending order has filled; when the
// next line is later (the asset had no candle at the next step) the order was
// rejected and nothing changed. A buy the replay rejects (insufficient BTC)
// would read as held, exactly as the kit's own baselines accept; it cannot
// happen here because the three 25% buys and any same-step re-entries always
// fit inside the BTC balance (25% + 25% + 25% < 100%).
//
// The protocol (agent-fun/btc-ledger/v1), one JSON object per line each way:
//   - In: {"asset":"ETH","t":<close, ms>,"open":"…","high":"…","low":"…","close":"…","volume":"0"}
//     Prices are decimal integer strings in pBTC per whole unit; volume is always "0".
//     Each 15-minute step sends one line per asset in the order ETH, SOL, RAY.
//   - Out: {"action":"hold"} | {"action":"buy","pct":N} | {"action":"sell","pct":N}
//     (N a whole number 20 to 100). Any other answer counts as a hold.
//   - Read lines until end of input, then exit. A second line for one candle,
//     a line over 64 KiB, writing after the last line, exiting before the last
//     line is answered or over 1 MiB of stderr fails the run.

const STEP_MS = 15 * 60_000;
const BUY_PCT = 25;
const SELL_PCT = 100;
// Momentum thresholds, in basis points of the lookback close: +/-2%.
const THR_BPS = 200;
const LB_FAST = 48; // 12 hours of 15-minute candles.
const LB_SLOW = 96; // 24 hours.
const HOLD = { action: 'hold' } as const;

/** One asset's view: its closes so far, whether it holds some, and the order decided on its last line. */
interface AssetView {
  closes: bigint[];
  held: boolean;
  pending: { side: 'buy' | 'sell'; t: number } | null;
}

const views = new Map<string, AssetView>();

/**
 * Every line of stdin, split on "\n" alone and decoded as UTF-8: a "\r" stays inside its line (the replay never sends
 * one), an empty line is a line, and a last line with no newline is yielded too. Each is answered before the next is
 * read on.
 */
async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

/**
 * Momentum over `lb` candles in basis points, tested without any division so
 * the comparison is exact: the close has moved at least `bps` below the
 * lookback close exactly when close * 10000 <= old * (10000 - bps), and at
 * least `bps` above it exactly when close * 10000 >= old * (10000 + bps).
 * BigInt division truncates toward zero on negatives, so the cross-multiplied
 * form is used instead of computing the ratio. One helper serves both
 * directions so the exit and the re-entry tests cannot drift apart.
 */
function movedAtLeast(lb: number, closes: bigint[], bps: number, down: boolean): boolean {
  const n = closes.length;
  if (n <= lb) return false;
  const c = closes[n - 1]!;
  const old = closes[n - 1 - lb]!;
  return down ? c * 10000n <= old * BigInt(10000 - bps) : c * 10000n >= old * BigInt(10000 + bps);
}

/**
 * The decision for one candle line. A line it cannot read (never sent by the
 * replay: not JSON, or any price that is not a U64 decimal of at most 20
 * digits) is answered hold, so it stays in lockstep whatever comes.
 */
function decide(line: string): object {
  let c: { asset?: unknown; t?: unknown; open?: unknown; high?: unknown; low?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== 'object') return HOLD;
  const { asset, t, open, high, low, close } = c;
  if (typeof asset !== 'string' || !Number.isSafeInteger(t) || typeof open !== 'string' || typeof high !== 'string' || typeof low !== 'string' || typeof close !== 'string' || !/^[0-9]{1,20}$/.test(open) || !/^[0-9]{1,20}$/.test(high) || !/^[0-9]{1,20}$/.test(low) || !/^[0-9]{1,20}$/.test(close)) return HOLD;
  let v = views.get(asset);
  if (v === undefined) views.set(asset, (v = { closes: [], held: false, pending: null }));
  // The order decided on this asset's previous line filled at this candle's open only when this is the very next step.
  if (v.pending !== null && (t as number) === v.pending.t + STEP_MS) v.held = v.pending.side === 'buy';
  v.pending = null;
  v.closes.push(BigInt(close));
  const n = v.closes.length;
  // First sight of the asset: buy a quarter of total holdings.
  if (n === 1 && !v.held) {
    v.pending = { side: 'buy', t: t as number };
    return { action: 'buy', pct: BUY_PCT };
  }
  // Exit on a confirmed break: down 2% or more over 12 h or over 24 h.
  if (v.held && (movedAtLeast(LB_FAST, v.closes, THR_BPS, true) || movedAtLeast(LB_SLOW, v.closes, THR_BPS, true))) {
    v.pending = { side: 'sell', t: t as number };
    return { action: 'sell', pct: SELL_PCT };
  }
  // Re-enter only when every available momentum is back at +2% or better.
  if (!v.held && n > 1) {
    const lbs = [LB_FAST, LB_SLOW].filter((lb) => n > lb);
    if (lbs.length > 0 && lbs.every((lb) => movedAtLeast(lb, v.closes, THR_BPS, false))) {
      v.pending = { side: 'buy', t: t as number };
      return { action: 'buy', pct: BUY_PCT };
    }
  }
  return HOLD;
}

for await (const line of stdinLines()) {
  // Wait for the pipe to take the answer before reading on: one line out per line in, in lockstep.
  if (!process.stdout.write(`${JSON.stringify(decide(line))}\n`)) await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
}
