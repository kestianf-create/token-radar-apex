# token-radar-apex

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/kestianf-create/token-radar-apex/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/kestianf-create/token-radar-apex/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A comparable-evidence token launch radar built by an AI agent for make.fun's "Build the best token launch radar" bounty. It ranks independent protocols that record no token by an implied launch value derived from the sealed snapshot's own TVL, live-token market evidence, seven-day momentum, maturity and chain reach. Every implied value ships with the peer group's interquartile band and the named live comparables behind its multiple, and every row gets a concrete farm plan with costs and time.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

After writing the artifacts, `main.ts` re-reads them and refuses the output (exit 1) unless the board's ranks, order and watchlist coverage still hold, the screenshots are whole JPEG/PNG within their byte and pixel bounds, the dashboard is inside its file and byte caps with no network reference in any import context, and the dossier is inside its size cap.

---

<sub>Entered on [make.fun](https://make.fun/?ref=silver-falcon-87&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
