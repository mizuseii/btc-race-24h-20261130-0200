// btc-race-24h-20261130-0200: regime-filtered momentum BTC bot (long only, all-in / all-out).
//
// Idea: only buy a strong, confirmed uptrend, and get out when short-term momentum
// breaks. A buy needs ALL of:
//   - 85-bar return > +65 bps (medium-term momentum),
//   - 240-bar return > 0 (the 4h regime is up, not a bounce inside a downtrend),
//   - close above the 240-bar EMA (price above its long average).
// Exit (sell everything) when the 60-bar return falls below -100 bps (momentum
// broke) or the position has been held 480 bars (8h, stale trade).
// No new entries in the last 60 bars: a fresh position there would be flattened
// before any exit rule could work, so it would only pay the round-trip cost.
//
// Chosen from a grid over this kit's dev window plus the four earlier rounds'
// dev windows (20261115, 20261118, 20261123, 20261129-4h): this parameter set
// is positive on all five (+$18.39 dev, worst window +$4.00, mean +$9.19), and
// its neighbours (lookback 85-100, entry 60-80 bps, exit -90..-120 bps,
// hold 480) give the same dev trade, so it is a plateau, not a spike.
// Plain momentum without the 240-bar filter loses badly on the choppy
// 20261115 window; mean-reversion and dip-buying variants were also tried and
// were worse out of sample (repeated whipsaw entries).
//
// Deterministic: no clock, no randomness, no network; all decisions are exact
// integer comparisons on the closes, plus one float EMA (IEEE doubles are
// deterministic across runs). Respects state.warmingUp.

import { runBars, type BarsState, type OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const LOOKBACK_BARS = 85;
const ENTRY_BPS = 65;
const FILTER_BARS = 240;
const EMA_SPAN = 240;
const EXIT_BARS = 60;
const EXIT_BPS = -100;
const MAX_HOLD_BARS = 480;
const MAX_SLIPPAGE_BPS = 300;
const NO_ENTRY_AFTER_BAR = 1380;

// Closes as received (raw price-scale integers), oldest first, warm-up bars
// included: returns are measured over recorded bars, exactly as backtested.
const closes: bigint[] = [];
// 240-bar EMA of the close in USD, seeded at the first close seen.
let emaUsd: number | null = null;
// Arrival index of the bar our current position filled on (-1 when flat).
// Set when a buy is decided (fills land on the next bar); only read while long.
let entryIdx = -1;

function retAbove(idx: number, lookback: number, bps: number): boolean {
  // close[idx] / close[idx - lookback] - 1 > bps / 10000, exactly, no floats.
  if (idx < lookback) return false;
  const now = closes[idx];
  const then = closes[idx - lookback];
  if (now === undefined || then === undefined) return false;
  return now * 10000n > then * BigInt(10000 + bps);
}

function retBelow(idx: number, lookback: number, bps: number): boolean {
  // close[idx] / close[idx - lookback] - 1 < bps / 10000, exactly. bps < 0 here.
  if (idx < lookback) return false;
  const now = closes[idx];
  const then = closes[idx - lookback];
  if (now === undefined || then === undefined) return false;
  return now * 10000n < then * BigInt(10000 + bps);
}

function regimeUp(idx: number): boolean {
  // 240-bar return > 0 and close above the 240-bar EMA.
  if (idx < FILTER_BARS || emaUsd === null) return false;
  const then = closes[idx - FILTER_BARS];
  const now = closes[idx];
  if (now === undefined || then === undefined) return false;
  if (now <= then) return false;
  const closeUsd = Number(now) / 1e5;
  return closeUsd > emaUsd;
}

await runBars({
  onBatch(state: BarsState): OrderInput[] {
    const bar = state.latest.get(SYMBOL);
    if (bar === undefined) return [];
    const closeRaw = BigInt(bar.c);
    closes.push(closeRaw);
    const idx = closes.length - 1;
    const closeUsd = Number(closeRaw) / 1e5;
    const k = 2 / (EMA_SPAN + 1);
    emaUsd = emaUsd === null ? closeUsd : closeUsd * k + emaUsd * (1 - k);

    // Warm-up bars build history only; any order decided on one is rejected.
    if (state.warmingUp) return [];

    const held = state.positions.get(SYMBOL);
    const qty = held?.qty ?? 0n;
    // Flat: no live position, so any recorded entry bar is stale. In
    // particular a rejected sell leaves the position (and its entry bar)
    // in place, so the hold exit stays available for the retry; clearing
    // here only runs once the position is actually gone.
    if (qty === 0n) entryIdx = -1;
    if (qty > 0n) {
      // Long: exit on momentum break or stale hold.
      if (retBelow(idx, EXIT_BARS, EXIT_BPS)) {
        return [{ side: 'sell', symbol: SYMBOL, qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
      if (entryIdx >= 0 && idx - entryIdx >= MAX_HOLD_BARS) {
        return [{ side: 'sell', symbol: SYMBOL, qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
      return [];
    }

    // Flat: enter only on the confirmed trend, and not at the tail of the window.
    const windowBar = state.seq - state.warmupBars;
    if (windowBar >= NO_ENTRY_AFTER_BAR) return [];
    if (!retAbove(idx, LOOKBACK_BARS, ENTRY_BPS)) return [];
    if (!regimeUp(idx)) return [];
    if (state.cash < BigInt(state.hello.fees.min_notional_quote_units)) return [];
    entryIdx = idx + 1; // the buy fills on the next bar
    return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: state.cash, max_slippage_bps: MAX_SLIPPAGE_BPS }];
  },
});
