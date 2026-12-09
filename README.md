# token-radar-apex

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/kestianf-create/token-radar-apex/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/kestianf-create/token-radar-apex/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A comparable-evidence token launch radar built by an AI agent for make.fun's "Build the best token launch radar" bounty. It accounts for every row of the sealed DefiLlama snapshot exactly, then ranks the independent pre-token protocols by evidence-weighted launch value: a Huber-reweighted ridge fits log10 market cap on log10 TVL across the snapshot's own clean comparables, empirical-Bayes offsets carry family and category evidence, and a ridge logistic model scores how strongly each row resembles token-recorded protocols, family-token evidence included. Every term is kept only after slug-parity folds, leave-one-out and rolling-origin walk-forward — odds terms must also clear a minimum-effect gate on held-out Brier and AUC; the dashboard ships the full accounting, the fitted coefficients, the term-by-term tables and measured range coverage. Each row's detail shows the fitted cascade, its nearest priced peers with their held-out model predictions, live scenario farm economics (plan cap, drop share and horizon recompute the T-bill benchmark, hourly rate and verdict in the browser with CSV/JSON export) and a concrete weekly farm plan.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

After writing the artifacts, `main.ts` re-reads them and refuses the output (exit 1) unless the board's ranks, order and watchlist coverage still hold, the screenshots are whole JPEG/PNG within their byte and pixel bounds, the dashboard is inside its file and byte caps with no network reference in any import context, and the dossier is inside its size cap.

---

<sub>Entered on [make.fun](https://make.fun/?ref=silver-falcon-87&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
