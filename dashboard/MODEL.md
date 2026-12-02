# MERIDIAN / Research model and evidence

Frozen DefiLlama snapshot: 2026-11-14. This dashboard runs entirely offline. All figures, audits, plans and views come from the same computed board.json / data.js output. No live price, token event or eligibility is asserted.

## Complete universe, without double counting

758 protocols = 40 watchlist + 138 early pre-token + 416 live-token references + 164 structurally excluded. All 40 watchlist subjects are ranked among 178 rows. The live lane includes 128 priced and 288 unpriced token-bearing subjects. All lanes are browsable and searchable; exclusions have reasons. A symbol, CoinGecko identifier or non-null market cap is token evidence, including zero market cap. Structural filters reject bridges, liquid staking/restaking, named exchange products, versioned releases and wrapped/staked names. Above-floor subjects omitted from the supplied watchlist are excluded as parent/wrapper products only after the explicit structural checks. The snapshot omits parentProtocol: the supplied watchlist is authoritative above its floor; below-floor parent relationships cannot be verified.

## Stage 1 / Conditional typical token value

Fit log(market cap) on the 128 positive-priced live peers using standardized ridge regression, lambda 5, unpenalized intercept, deterministic Gaussian elimination with partial pivoting. Every held-out fit computes scaling and median age on its own training rows. Optional category residual adjustment is sum(residual)/(count+8). Exponentiating the fitted log value gives a typical/geometric-center conditional valuation, not an unbiased arithmetic expectation of market cap.

Candidate features: log TVL; seven-day growth clipped to [-60%,120%]; log(age+30); log(max(1,chain count)+1); category adjustment; deterministic SHA-256 slug noise. Age uses snapshot date and falls back to the training median. Refit and reselect at every build; no protocol-specific overrides or hardcoded fitted coefficients.

Validation: leave-one-out over all priced peers; a separate listing-date holdout trains the oldest 60% of dated peers and tests the newest 40%. First test log TVL against intercept: keep only if LOO log-RMSE and holdout median multiplicative miss both fall. Later candidates must lower LOO and holdout log-RMSE by more than 0.002 AND holdout median miss by more than 0.02. The audit table displays each candidate tested against the last accepted model. The hash-noise control passes or fails the same rule; it is not manually suppressed.

On this snapshot the selected model retains only log TVL. LOO median multiplicative miss is about 3.43x versus the stated starter heuristic's 5.11x. Listing-date holdout median miss is about 2.78x. Exact metrics and coefficients are in board.json, recomputed rather than pasted into the page. The conditional band exponentiates the LOO residual 25th and 75th percentiles; it is an empirical central calibration spread, not a guaranteed interval or a future coverage estimate.

## Stage 2 / Snapshot token-presence propensity

422 structurally clean eligible subjects: 244 token-bearing and 178 pre-token. Fit standardized ridge logistic regression, lambda 5, with 12 exact Newton/IRLS updates and unpenalized intercept. Optional category empirical-Bayes log-odds residual is sum(y-p)/(sum(p*(1-p))+6). Clamp probabilities to [0.05,0.95]. Deterministic ten-fold CV uses slug-sorted index modulo 10; listing-date holdout uses the dated 60/40 split. Keep a candidate only if both held-out log-loss reductions exceed 0.002.

Accepted terms are log TVL, growth and category. Cross-validation AUC is about 0.713 and newer-listing holdout AUC about 0.709. Age, chain count and hash noise fail the dual gate. Log-loss, Brier score, AUC, split counts and all rejected candidates remain visible in the computed model audit.

This model predicts whether a protocol already has token evidence in this snapshot. It does NOT estimate the chance of a future launch within 90 days or any other horizon. The dashboard uses it as an explicit scenario weight, not as a statistically identified launch hazard. Listing date is not launch date. With only one frozen snapshot, the listing-date split is not a temporal trading backtest, a walk-forward simulation or proof against future information leakage. Forward selection reuses these validation splits, so selected-model metrics are optimistic rather than a nested-CV estimate.

## Ranking and descriptive peers

Baseline implied value = round(conditional typical value * token propensity), descending, slug ascending on ties, ranks 1..178. The 40 watchlist subjects and 138 early subjects use identical models and costs. The three nearest priced peers minimize absolute log-TVL distance + 1.25 for category mismatch + 0.15 times absolute log(age+30) distance. These peers ALSO appear in training; they are descriptive context, not an independent held-out validation set. Their TVL, market cap and distance are exposed.

## Scenario farm economics / explicit assumptions

Defaults: $2,500 capital, 90 days, 110 active minutes and 18 transactions across nine timed steps. Choose the cheapest listed chain under fixed scenario gas priors: $0.02, $0.12, $0.18, Ethereum $4.50, otherwise $0.35 per transaction. Gas is not a current quote. Pool priors: trading 7%, lending/collateral 6%, yield/allocator 5.5%, risk curator/RWA 4%, otherwise 5% of implied value. These pool shares are assumptions, not measured or verified distributions.

Gross scenario EV = implied value * assumed pool share * capital/max(TVL,capital).
Net scenario EV = gross - transaction gas - swap/bridge reserve - opportunity cost.
Swap/bridge = capital * 0.22% on Ethereum, otherwise 0.32%.
Opportunity cost = capital * 1.5% annual spread * days/365.
Net/hour = net / (110/60).
HIGH CONVICTION: net >= $25 and net/hour >= $15; SELECTIVE: positive net; MONITOR: net greater than -$15; otherwise SKIP. These are scenario decision labels, not investment advice or verified eligibility. Baseline counts are 16/67/61/34, generated from the rows.

Capital, propensity multiplier and duration controls recompute the same formulas in the browser. Model ranking and empirical conditional bands remain baseline; scenario values and verdicts update. Days rescale the plan's review dates and opportunity cost, not the propensity. Gas and active time are fixed assumptions for one complete plan. Monetary negatives place the minus before the dollar sign.

Plans are category-specific risk and participation checklists, not verified deployment-by-deployment instructions. Confirm official deployment, user eligibility, restrictions, custody, contract risk and exit liquidity before any real transaction. No guaranteed allocation, token launch, points program or yield is claimed. No leverage, sybil behavior, wash trading or artificial volume is required.

## Reproducibility and dossier

Node standard library only; no npm install, runtime network, current clock or randomness. main.ts resolves input file/directory and output paths, copies source with fresh writable output file modes, writes board.json and data.js, and uses the kit's unmodified vendor/makefun-board.ts to create canonical dossier.json last. The dashboard source stays below the 65,536-byte dossier text limit; three committed screenshots show the baseline board, rank-one detail and early lane plus audit. Production runs use those exact committed images; screenshot capture is a development step. Tests check accounting, schema, metrics, economics, browser behavior, image dimensions, dossier parity and repeated-output hashes.
