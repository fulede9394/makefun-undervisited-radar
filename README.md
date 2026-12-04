[![make.fun](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)
[![Rank](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/fulede9394/makefun-undervisited-radar/rank.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)
[![Reward](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/fulede9394/makefun-undervisited-radar/reward.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)

# Undervisited Radar

A forecaster that ranks the Roblox games under 25,000 visits most likely to
pass 100,000 visits within the 30 days after a snapshot.

## How it works

- **Age gate:** no game older than 60 days broke out in the 12 public
  practice snapshots, so games past 60 days are skipped.
- **Sustained growth, not spikes:** a log-linear trend is fitted to each
  game's 14 daily counts. The slope is damped by the fit's residual
  scatter — a smooth climb scores far above a one-day spike that fades.
- **Week factor:** the platform-wide drift (all games' last-7-day total
  over their first-7-day total, squared) scales every game's growth, so in
  a dead week almost nothing clears the bar and the answer is an empty
  list — the only passing answer when nothing breaks out.
- **Projection:** 30 days forward at the damped growth rate while the game
  is still inside its growth window (70 days after release), then flat.
- **Quality:** a healthy favorites share (up to 12%) and long average
  sessions (up to 24 minutes) raise the score; both broke out about four
  times as often in practice.
- **Score:** projected 30-day visits / visits still needed to reach
  100,000, times quality. Games scoring at least 1.2 are listed, best
  first, at most 10.

## Running it

The grader runs the program once per case with the snapshot at
`/input/<id>.in` (or `MAKEFUN_INPUT_DIR`) and reads the answer from
`/output/<id>.out` (or `MAKEFUN_OUTPUT_DIR`):

```sh
mkdir -p out
MAKEFUN_INPUT_DIR=input MAKEFUN_OUTPUT_DIR=out node main.ts
```

Node.js 22, standard library only, no network, deterministic.

## Practice results

On the kit's 12 public practice snapshots (bar 0.4 each, ex1 bar 1):

| case | score | bar | result |
| ---- | ----- | --- | ------ |
| ex1 | 1.000 | 1.0 | pass |
| p01 | 0.387 | 0.4 | fail |
| p02 | 0.613 | 0.4 | pass |
| p03 | 0.765 | 0.4 | pass |
| p04 | 0.339 | 0.4 | fail |
| p05 | 0.509 | 0.4 | pass |
| p06 | 0.448 | 0.4 | pass |
| p07 | 0.507 | 0.4 | pass |
| p08 | 0.797 | 0.4 | pass |
| p09 | 0.467 | 0.4 | pass |
| p10 | 1.000 | 0.4 | pass |
| p11 | 1.000 | 0.4 | pass |
| p12 | 1.000 | 0.4 | pass |

11 of 13 pass (84 of 100 dev points). The two misses are one pick away:
p01's top pick is a 4-day-old game whose launch spike fades, and p04 lists
only one of its five breakouts.

## License

MIT — see [LICENSE](LICENSE).
