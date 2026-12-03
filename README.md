# Meridian — Token Launch Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Rieff90/makefun-token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Rieff90/makefun-token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

An offline research desk that accounts for all 758 protocols in the sealed snapshot, ranks 178 pre-token subjects and makes valuation uncertainty, model validation and participation costs visible.

## Run

Node.js 22.18 or later. No install, third-party dependencies or runtime network required. Supply the competition kit's `input/` directory or its `snapshot.json` file:

```sh
node main.ts --input /path/to/kit/input --output /path/to/output
```

Or use the grader defaults, `/input/snapshot.json` and `/output`:

```sh
node main.ts
```

`MAKEFUN_INPUT_DIR` and `MAKEFUN_OUTPUT_DIR` also set the paths. Open `output/dashboard/index.html` directly in a browser. The output contains `board.json`, `data.js`, the local dashboard, four committed screenshots and canonical `dossier.json` from the kit's unmodified `vendor/makefun-board.ts`.

For development before capturing screenshots, `--prepare` writes the board and dashboard without a dossier. Capture the real page at 1440×900, then run the normal command to assemble the final package. The grader uses the normal command and the committed screenshots; it needs no browser.

## What it does

- Four disjoint, browsable lanes: 40 watchlist + 138 early + 416 live-token references + 164 excluded, with reasons.
- Conditional typical token value from standardized log-ridge regression, selected using leave-one-out and a listing-date holdout.
- Token-presence propensity from ridge logistic regression and category empirical Bayes, evaluated using deterministic ten-fold CV and a listing-date holdout.
- All six candidate terms tested in each stage, including deterministic hash noise. The audit shows rejected terms, not only the final model.
- Three descriptive priced peers and a nine-step category checklist for each ranked protocol.
- An explicit capital / propensity / duration scenario, including gas, swap/bridge reserve, opportunity cost, net scenario EV and net per active hour.
- Search, chain and category filters, clickable sortable headers, full scrollable ledgers, detail views and complete model provenance.
- Two- or three-protocol comparisons, optional persistent pins and pinned-first ordering.
- Command palette with `/`, Ctrl+K or Cmd+K, and filtered offline CSV export.
- A real 128-point leave-one-out calibration scatter, four TVL-band comparisons and four screenshot views.

## What the numbers mean

The snapshot is dated 2026-11-14. Its token-presence labels do not identify a future token-launch probability. The propensity is a scenario weight, not a forecast that a token launches in 90 days. Exponentiated log-value estimates a typical conditional valuation, not an unbiased arithmetic expectation.

The date holdout separates older and newer listing dates in one snapshot; it is not a historical walk-forward backtest. Feature selection reuses these validation splits, so selected-model performance is optimistic. Nearest peers also appear in training and are descriptive, not independent validation examples.

Pool shares, proportional capital allocation, eligibility, transaction gas and active time are scenario assumptions. No token, airdrop, eligibility, allocation or return is promised. Plans are category checklists: verify the actual deployment, restrictions and risks before any real transaction. Full formulas and boundaries are in [`dashboard/MODEL.md`](dashboard/MODEL.md).

## Tests

Pass the kit snapshot explicitly so tests work from any checkout:

```sh
RADAR_SNAPSHOT=/path/to/kit/input/snapshot.json node --test test/*.test.ts
```

The tests cover complete lane accounting, parent/wrapper exclusion, token-evidence edge cases, features, held-out metrics and calibration points, ranking schema, cost reconciliation, CLI paths and data-script parity. Development browser checks exercised all 178 details, all four lanes, sortable headers, pins, two- and three-way compare, keyboard navigation, downloaded CSV contents, scenario parity and absence of external network requests.

## License

MIT. The copied dossier library retains its original kit comments and is unchanged.
