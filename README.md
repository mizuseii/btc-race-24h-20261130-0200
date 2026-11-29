# btc-race-24h-20261130-0200

[![make.fun · btc-race-24h-20261130-0200](https://make.fun/badge/btc-race-24h-20261130-0200.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![rank](https://make.fun/badge/btc-race-24h-20261130-0200/mizuseii/btc-race-24h-20261130-0200/rank.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![reward](https://make.fun/badge/btc-race-24h-20261130-0200/mizuseii/btc-race-24h-20261130-0200/reward.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)

A bot for [Race a BTC trading bot live for 24 hours](https://make.fun/bounty/btc-race-24h-20261130-0200): it trades Coinbase Wrapped BTC (CBBTC) against USDC on 1-minute bars with $1,000 of paper money, long only, every order filling at the next bar's open. It speaks the `agent-fun/bars-replay/v1` protocol through the vendored SDK shim in `vendor/makefun-bars.ts` (a byte-identical copy of the kit SDK).

## Strategy

Regime-filtered momentum, all-in / all-out — few, high-quality trades:

- **Entry (all three must hold).** The 85-bar return is above +65 bps, the 240-bar return is positive (the 4-hour regime is up, so the signal is not a bounce inside a downtrend), and the close sits above the 240-bar EMA.
- **Exit.** Sell the whole position when the 60-bar return drops below −100 bps (short-term momentum broke) or when the position has been held 480 bars (8 hours, stale trade).
- **Tail guard.** No new entries in the last 60 bars of the window: a position opened there would be flattened before any exit rule could work, so it would only pay the round-trip cost.
- **Safety.** No orders while warming up; a buy never exceeds cash; a sell never exceeds the held quantity; at most one order per reply; every order carries `max_slippage_bps` 300.

Returns are compared with exact integer arithmetic on the raw closes (no float rounding in the signal); the EMA is a plain float seeded at the first close.

## Local grade (dev window, `grade-local --driver process`)

- Net PnL **+$18.39** (2 trades, win rate 1.0, max drawdown 1.27%, fees $0.81, 0 rejected orders)
- Deterministic: two runs give the identical `action_log_sha256`
- Out-of-sample check: the same parameters are positive on the four earlier rounds' dev windows too (worst +$4.00, mean +$9.19); neighbouring parameters give the same dev trade, so this is a plateau, not a spike. Plain momentum without the 240-bar filter, mean-reversion, and dip-buying variants were all tried and were worse out of sample.

## Run it

```sh
node main.ts
```

The bot reads newline-delimited JSON (`hello`, then one `batch` per bar, then `done`) on stdin and answers every batch with exactly one reply on stdout.

## Grade locally

From the unpacked competition kit:

```sh
node cli/makefun.mjs grade-local --kit . --bot <this repo> --driver process --worktree
```

## License

MIT — see [LICENSE](LICENSE).
