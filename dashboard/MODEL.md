# MERIDIAN / Model evidence

Offline snapshot 2026-11-14: 40 watchlist +138 early +416 live (128 priced) +164 excluded =758; 178 ranked, 40/40 coverage. Token/structural filters reject live assets/wrappers; watchlist rules apply above floor. Parent links unavailable below floor.

Value: log-market-cap ridge, lambda 5, unpenalized intercept; training-only scaling/age fallback, deterministic solve; category residual sum/(n+8). Forward gates use LOO and a listing-date 60/40 holdout. TVL must lower LOO RMSE and holdout median miss; later terms need both RMSE deltas below -0.002 and median-miss delta below -0.02. Only TVL survives: LOO 3.43x vs starter 5.11x, holdout 2.78x. 128 genuine LOO points; fixed TVL bands, not quartiles; 50% empirical residual band.

Propensity: ridge logistic, lambda 5, 12 IRLS steps; category sum(y-p)/(sum(p*(1-p))+6), clamp [.05,.95]. 422 clean labels (244 live/178 pre-token); slug-index 10-fold CV and dated 60/40 holdout both need log-loss improvement >.002. TVL/growth/category survive; age/chains/hash noise fail. AUC .713/.709. Snapshot token presence is NOT future launch probability. Date holdout is not a historical backtest; reused selection splits are optimistic, not nested CV. Exponentiated log value is typical, not an arithmetic expectation. Peers also train the model: descriptive only.

Rank round(value*propensity), ties by slug. Nine category steps total 18 tx/110 min. Defaults $2500/90d; gas and pool shares (4-7%) are assumptions. Net = implied*pool*capital/max(TVL,capital) - gas - capital*(.0022 Ethereum, else .0032) - capital*.015*days/365; hourly=net*60/110. Verdicts: net>=25 and hourly>=15; else net>0; else net>-15; else skip. No promised token, eligibility, allocation or return. Verify deployment, terms and exit liquidity.
