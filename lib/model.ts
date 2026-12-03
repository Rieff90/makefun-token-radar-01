import { createHash } from 'node:crypto';

export interface Protocol {
  slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; change_7d: number | null; mcap_usd: number | null;
  listed_at: string | null; gecko_id: string | null; symbol: string | null;
  reason?: string;
}
export interface Snapshot {
  as_of: string; floor_usd: number; protocols: Protocol[]; watchlist: string[];
}
const bySlug = (a: Protocol, b: Protocol) => a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
export const hasToken = (p: Protocol) => p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null;
export function structuralReason(p: Protocol): string | null {
  if (['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX'].includes(p.category ?? '')) return `Excluded category: ${p.category}`;
  if (/\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/.test(p.name)) return 'Versioned product';
  if (/\b(wrapped|staked|staking)\b/i.test(p.name)) return 'Wrapped or staked product';
  if (/^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i.test(p.name)) return 'Exchange-branded product';
  return null;
}
export function partitionUniverse(snapshot: Snapshot) {
  const watch = new Set(snapshot.watchlist);
  const lanes = { watchlist: [] as Protocol[], early: [] as Protocol[], live: [] as Protocol[], excluded: [] as Protocol[], cleanLive: [] as Protocol[] };
  const seen = new Set<string>();
  for (const p of [...snapshot.protocols].sort(bySlug)) {
    if (seen.has(p.slug)) throw new Error(`Duplicate protocol slug: ${p.slug}`);
    seen.add(p.slug);
    if (hasToken(p)) {
      lanes.live.push(p);
      if (!structuralReason(p)) lanes.cleanLive.push(p);
    } else if (watch.has(p.slug)) {
      lanes.watchlist.push(p);
    } else {
      const omitted = p.tvl_usd >= snapshot.floor_usd;
      const reason = structuralReason(p) ?? (omitted ? 'Omitted from watchlist (parent protocol / wrapper)' : null);
      if (reason) lanes.excluded.push({ ...p, reason });
      else lanes.early.push(p);
    }
  }
  for (const slug of watch) if (!seen.has(slug)) throw new Error(`Watchlist subject missing: ${slug}`);
  return lanes;
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
export function quantile(xs: number[], q: number) {
  const a = [...xs].sort((a, b) => a - b);
  if (!a.length) return 0;
  const i = (a.length - 1) * q, lo = Math.floor(i);
  return a[lo] + (a[Math.ceil(i)] - a[lo]) * (i - lo);
}
export function ageDays(p: Protocol, asOf: string): number | null {
  if (!p.listed_at) return null;
  const days = (Date.parse(asOf) - Date.parse(p.listed_at)) / 86400000;
  return Number.isFinite(days) ? Math.max(0, Math.floor(days)) : null;
}
export function features(p: Protocol, asOf: string, medAge = 365): Record<string, number> {
  return {
    ltvl: Math.log(Math.max(1, p.tvl_usd)),
    growth: clamp(p.change_7d ?? 0, -60, 120) / 100,
    lage: Math.log((ageDays(p, asOf) ?? medAge) + 30),
    lchains: Math.log(Math.max(1, p.chains.length) + 1),
    noise: (parseInt(createHash('sha256').update(p.slug).digest('hex').slice(0, 8), 16) / 0xffffffff - 0.5) * 2,
  };
}
function solve(matrix: number[][], target: number[]): number[] {
  const a = matrix.map((r, i) => [...r, target[i]]), n = target.length;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    if (Math.abs(a[col][col]) < 1e-12) a[col][col] = 1e-12;
    for (let r = col + 1; r < n; r++) {
      const f = a[r][col] / a[col][col];
      for (let k = col; k <= n; k++) a[r][k] -= f * a[col][k];
    }
  }
  const out = Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) out[r] = (a[r][n] - a[r].slice(r + 1, n).reduce((s, v, k) => s + v * out[r + 1 + k], 0)) / a[r][r];
  return out;
}
const sigmoid = (x: number) => 1 / (1 + Math.exp(-clamp(x, -35, 35)));
const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);
function fitModel(train: Protocol[], terms: string[], asOf: string, logistic: boolean) {
  if (!train.length) throw new Error('No training protocols');
  const ages = train.map(p => ageDays(p, asOf)).filter((x): x is number => x !== null);
  const medAge = ages.length ? quantile(ages, 0.5) : 365;
  const numeric = terms.filter(t => t !== 'category');
  const raw = train.map(p => features(p, asOf, medAge));
  const center = numeric.map(t => mean(raw.map(f => f[t])));
  const scale = numeric.map((t, j) => Math.sqrt(mean(raw.map(f => (f[t] - center[j]) ** 2))) || 1);
  const vector = (p: Protocol) => {
    const f = features(p, asOf, medAge);
    return [1, ...numeric.map((t, j) => (f[t] - center[j]) / scale[j])];
  };
  const x = train.map(vector), y = train.map(p => logistic ? Number(hasToken(p)) : Math.log(p.mcap_usd!));
  const n = numeric.length + 1;
  let beta = Array(n).fill(0);
  if (logistic) beta[0] = Math.log((y.reduce((a, b) => a + b, 0) + 0.5) / (y.length - y.reduce((a, b) => a + b, 0) + 0.5));
  for (let iter = 0; iter < (logistic ? 12 : 1); iter++) {
    const h = Array.from({ length: n }, () => Array(n).fill(0));
    const b = Array(n).fill(0);
    for (let i = 0; i < x.length; i++) {
      const p = logistic ? sigmoid(dot(x[i], beta)) : 0;
      const w = logistic ? Math.max(1e-8, p * (1 - p)) : 1;
      for (let j = 0; j < n; j++) {
        b[j] += x[i][j] * (logistic ? y[i] - p : y[i]);
        for (let k = 0; k < n; k++) h[j][k] += w * x[i][j] * x[i][k];
      }
    }
    for (let j = 1; j < n; j++) { h[j][j] += 5; if (logistic) b[j] -= 5 * beta[j]; }
    const step = solve(h, b);
    beta = logistic ? beta.map((v, i) => v + step[i]) : step;
  }
  const sums: Record<string, { residual: number; weight: number; count: number }> = {};
  if (terms.includes('category')) train.forEach((p, i) => {
    const key = p.category ?? 'Unknown', pred = dot(x[i], beta), pr = sigmoid(pred);
    const s = sums[key] ??= { residual: 0, weight: 0, count: 0 };
    s.residual += y[i] - (logistic ? pr : pred);
    s.weight += logistic ? pr * (1 - pr) : 1; s.count++;
  });
  const category = Object.fromEntries(Object.entries(sums).map(([k, v]) => [k, v.residual / (v.weight + (logistic ? 6 : 8))]));
  const linear = (p: Protocol) => dot(vector(p), beta) + (category[p.category ?? 'Unknown'] ?? 0);
  return {
    predict: (p: Protocol) => logistic ? clamp(sigmoid(linear(p)), 0.05, 0.95) : linear(p),
    spec: { terms, intercept: beta[0], coefficients: Object.fromEntries(numeric.map((t, i) => [t, { beta: beta[i + 1], mean: center[i], scale: scale[i] }])), category, median_age: medAge, lambda: 5 },
  };
}
function valueMetrics(actual: number[], predicted: number[]) {
  const residuals = actual.map((x, i) => x - predicted[i]);
  const mse = mean(residuals.map(x => x * x));
  return { rmse: Math.sqrt(mse), med_mult: Math.exp(quantile(residuals.map(Math.abs), 0.5)), r2: 1 - mse / Math.max(1e-12, mean(actual.map(x => (x - mean(actual)) ** 2))), count: actual.length, residuals };
}
function oddsMetrics(actual: number[], predicted: number[]) {
  const positives = actual.reduce((s, x) => s + x, 0), negatives = actual.length - positives;
  let concordant = 0;
  actual.forEach((y, i) => { if (y) actual.forEach((other, j) => { if (!other) concordant += predicted[i] > predicted[j] ? 1 : predicted[i] === predicted[j] ? 0.5 : 0; }); });
  return { logloss: -mean(actual.map((y, i) => y * Math.log(predicted[i]) + (1 - y) * Math.log(1 - predicted[i]))), brier: mean(actual.map((y, i) => (y - predicted[i]) ** 2)), auc: positives && negatives ? concordant / (positives * negatives) : 0.5, count: actual.length };
}
function temporalSplit(data: Protocol[]) {
  const dated = data.filter(p => p.listed_at && Number.isFinite(Date.parse(p.listed_at))).sort((a, b) => a.listed_at! < b.listed_at! ? -1 : a.listed_at! > b.listed_at! ? 1 : bySlug(a, b));
  const cut = Math.max(1, Math.min(dated.length - 1, Math.floor(dated.length * 0.6)));
  return { train: dated.slice(0, cut), test: dated.slice(cut) };
}
function evaluateValue(data: Protocol[], terms: string[], asOf: string) {
  const predicted = data.map((p, i) => fitModel(data.filter((_, j) => i !== j), terms, asOf, false).predict(p));
  const split = temporalSplit(data), m = fitModel(split.train, terms, asOf, false);
  return { cv: valueMetrics(data.map(p => Math.log(p.mcap_usd!)), predicted), wf: { ...valueMetrics(split.test.map(p => Math.log(p.mcap_usd!)), split.test.map(m.predict)), kind: 'listing_date_holdout', train_count: split.train.length } };
}
function evaluateOdds(data: Protocol[], terms: string[], asOf: string) {
  const predicted = Array(data.length).fill(0);
  for (let fold = 0; fold < 10; fold++) {
    const m = fitModel(data.filter((_, i) => i % 10 !== fold), terms, asOf, true);
    data.forEach((p, i) => { if (i % 10 === fold) predicted[i] = m.predict(p); });
  }
  const split = temporalSplit(data), m = fitModel(split.train, terms, asOf, true);
  return { cv: oddsMetrics(data.map(p => Number(hasToken(p))), predicted), wf: { ...oddsMetrics(split.test.map(p => Number(hasToken(p))), split.test.map(m.predict)), kind: 'listing_date_holdout', train_count: split.train.length } };
}
export function farmPlan(p: Protocol, implied: number, capital = 2500, days = 90, rf = 0.015) {
  if (!Number.isFinite(capital) || capital <= 0 || !Number.isFinite(days) || days <= 0) throw new Error('Capital and horizon must be positive');
  const gasRate = (chain: string) => /^(Solana|Stellar|Tron|Sui|Aptos|TON|Near|Hyperliquid L1)$/.test(chain) ? 0.02 : /^(Avalanche|BSC|Binance|Polygon|Gnosis|Berachain|Monad|Unichain)$/.test(chain) ? 0.12 : /^(Arbitrum|Base|Optimism|Ink|Mantle|Linea|Scroll|zkSync Era|Starknet|Blast|Sonic)$/.test(chain) ? 0.18 : chain === 'Ethereum' ? 4.5 : 0.35;
  const chain = [...p.chains].sort((a, b) => gasRate(a) - gasRate(b) || (a < b ? -1 : a > b ? 1 : 0))[0] ?? 'Other';
  const c = p.category ?? '', pool_pct = /Dex|Derivative|Prediction/i.test(c) ? 0.07 : /Lending|CDP|Collateral/i.test(c) ? 0.06 : /Yield|Farm|Allocator|Basis/i.test(c) ? 0.055 : /Risk Curator|RWA/i.test(c) ? 0.04 : 0.05;
  const kind = /Lending|CDP|Collateral/i.test(c) ? 'lending' : /Dex|Derivative|Prediction/i.test(c) ? 'trading' : /Curator|Allocator|RWA/i.test(c) ? 'vault' : 'general';
  const actions: Record<string, string[]> = {
    lending: ['Read collateral, liquidation, oracle and withdrawal terms; confirm official identity before funding.', 'Bridge only the budget to the selected chain, reserve gas, and approve a capped stablecoin allowance.', 'Supply a small test position and redeem part to verify accounting and withdrawal behavior.', 'Add remaining budget only after the test; if borrowing, keep a conservative health factor and no leverage.', 'Inspect utilization, rates and collateral risk; rebalance only when economically justified.', 'Repay any test debt and check that withdrawal liquidity remains sufficient.', 'Review token or points announcements through verified channels; never assume eligibility.', 'Reduce exposure and revoke unused allowances; document fees and time spent.', 'Close the remaining position, withdraw capital and reconcile all realized costs.'],
    trading: ['Read venue, pool, settlement and contract risks; verify official deployment before funding.', 'Bridge the budget, reserve gas and set strictly limited token approvals.', 'Test a small swap or position and unwind part to confirm settlement and slippage.', 'Use a small unlevered liquidity position or ordinary trade only if expected utility justifies fees.', 'Check inventory and impermanent-loss exposure; avoid artificial volume or wash trading.', 'Rebalance only as needed and compare paid fees with the scenario benefit.', 'Check verified reward terms; avoid leverage, sybil activity and unverifiable claims.', 'Remove most liquidity or close exposure and revoke unused allowances.', 'Exit the remaining position and reconcile swaps, gas, realized PnL and time.'],
    vault: ['Check vault mandate, curator, custody, asset restrictions and redemption windows.', 'Bridge a limited budget, reserve gas and use capped approval on the verified deployment.', 'Deposit a small test amount and request a partial redemption to validate the path.', 'Allocate the remaining budget only after checking liquidity, strategy and eligibility limits.', 'Review underlying assets, leverage and counterparty concentration; reduce risk if terms change.', 'Test available redemption liquidity; document strategy fees and any lockup.', 'Review verified points or token terms; no reward is promised by this plan.', 'Request redemption early enough for the documented settlement window; revoke stale approvals.', 'Complete redemption, withdraw proceeds and reconcile fees, time and opportunity cost.'],
    general: ['Verify official deployment, security history, withdrawal rules and whether the product is usable.', 'Bridge only the budget, retain gas reserves and approve a capped allowance.', 'Make a small deposit or core product transaction, then test a partial withdrawal.', 'Increase participation only after the test and only for a product you understand.', 'Review risk and liquidity; transact only for a real product need.', 'Check positions and fees; stop if costs exceed the scenario reward.', 'Read verified reward terms; do not infer token launch or eligibility from activity.', 'Reduce positions and revoke allowances; plan for any withdrawal delay.', 'Exit the remainder and reconcile actual costs and time against the scenario.'],
  };
  const day = [1, 1, 2, 3, 14, 30, 45, 70, 90], tx = [0, 3, 3, 2, 2, 2, 2, 2, 2], mins = [15, 20, 15, 10, 10, 10, 10, 10, 10];
  const steps = actions[kind].map((action, i) => ({ day: Math.max(1, Math.round(day[i] * days / 90)), action, tx: tx[i], minutes: mins[i], gas: Number((tx[i] * gasRate(chain)).toFixed(2)), text: `Day ${Math.max(1, Math.round(day[i] * days / 90))}: ${action} ${chain}; ${tx[i]} tx, gas $${(tx[i] * gasRate(chain)).toFixed(2)}, ${mins[i]} min.` }));
  const gas = Number((18 * gasRate(chain)).toFixed(2));
  const gross_ev = implied * pool_pct * capital / Math.max(p.tvl_usd, capital);
  const slippage_bridge = capital * (chain === 'Ethereum' ? 0.0022 : 0.0032), opp_cost = capital * rf * days / 365;
  const net_ev = gross_ev - gas - slippage_bridge - opp_cost, net_per_hour = net_ev * 60 / 110;
  const verdict = net_ev >= 25 && net_per_hour >= 15 ? 'HIGH CONVICTION' : net_ev > 0 ? 'SELECTIVE' : net_ev > -15 ? 'MONITOR' : 'SKIP';
  return { chain, capital, days, rf, pool_pct, steps, gas, gross_ev, slippage_bridge, opp_cost, net_ev, net_per_hour, verdict, tx: 18, minutes: 110 };
}
export function buildRadar(snapshot: Snapshot) {
  const lanes = partitionUniverse(snapshot), asOf = snapshot.as_of;
  const priced = lanes.live.filter(p => (p.mcap_usd ?? 0) > 0 && p.tvl_usd > 0);
  const eligible = [...lanes.cleanLive, ...lanes.watchlist, ...lanes.early].sort(bySlug);
  let valueTerms: string[] = [], valueEval = evaluateValue(priced, [], asOf);
  const valueAudits: any[] = [];
  for (const term of ['ltvl', 'growth', 'lage', 'lchains', 'category', 'noise']) {
    const e = evaluateValue(priced, [...valueTerms, term], asOf);
    const cv_delta = e.cv.rmse - valueEval.cv.rmse, wf_delta = e.wf.rmse - valueEval.wf.rmse, med_delta = e.wf.med_mult - valueEval.wf.med_mult;
    const kept = term === 'ltvl' ? cv_delta < 0 && med_delta < 0 : cv_delta < -0.002 && wf_delta < -0.002 && med_delta < -0.02;
    valueAudits.push({ term, cv_metric: e.cv.rmse, wf_metric: e.wf.rmse, wf_med: e.wf.med_mult, cv_delta, wf_delta, med_delta, kept, reason: kept ? 'Improves both held-out gates' : 'Fails dual improvement gate' });
    if (kept) { valueTerms.push(term); valueEval = e; }
  }
  let oddsTerms: string[] = [], oddsEval = evaluateOdds(eligible, [], asOf);
  const oddsAudits: any[] = [];
  for (const term of ['ltvl', 'growth', 'category', 'lage', 'lchains', 'noise']) {
    const e = evaluateOdds(eligible, [...oddsTerms, term], asOf);
    const cv_delta = e.cv.logloss - oddsEval.cv.logloss, wf_delta = e.wf.logloss - oddsEval.wf.logloss;
    const kept = cv_delta < -0.002 && wf_delta < -0.002;
    oddsAudits.push({ term, cv_metric: e.cv.logloss, wf_metric: e.wf.logloss, cv_delta, wf_delta, kept, reason: kept ? 'Improves both held-out gates' : 'Fails dual improvement gate' });
    if (kept) { oddsTerms.push(term); oddsEval = e; }
  }
  const starter = (p: Protocol) => Math.log(Math.max(1, 0.25 * p.tvl_usd * (1 + 0.5 * clamp(p.change_7d ?? 0, -60, 120) / 100) * (0.6 + 0.4 * Math.min(ageDays(p, asOf) ?? 365, 1095) / 1095)));
  const split = temporalSplit(priced);
  const valueFit = fitModel(priced, valueTerms, asOf, false), oddsFit = fitModel(eligible, oddsTerms, asOf, true);
  const q25 = Math.min(0, quantile(valueEval.cv.residuals, 0.25)), q75 = Math.max(0, quantile(valueEval.cv.residuals, 0.75));
  const watch = new Set(snapshot.watchlist);
  const rows = [...lanes.watchlist, ...lanes.early].map(p => {
    const logValue = valueFit.predict(p), conditional_value_usd = Math.min(1e14, Math.max(1, Math.round(Math.exp(logValue))));
    const launch_odds = oddsFit.predict(p), implied_value_usd = Math.max(1, Math.round(conditional_value_usd * launch_odds));
    const aAge = ageDays(p, asOf) ?? valueFit.spec.median_age;
    const peers = priced.map(peer => ({ ...peer, distance: Math.abs(Math.log(Math.max(1, peer.tvl_usd)) - Math.log(Math.max(1, p.tvl_usd))) + (peer.category === p.category ? 0 : 1.25) + 0.15 * Math.abs(Math.log((ageDays(peer, asOf) ?? valueFit.spec.median_age) + 30) - Math.log(aAge + 30)) })).sort((a, b) => a.distance - b.distance || bySlug(a, b)).slice(0, 3);
    const farm = farmPlan(p, implied_value_usd);
    return { ...p, lane: watch.has(p.slug) ? 'watchlist' : 'early', age_days: ageDays(p, asOf), rank: 0, conditional_value_usd, launch_odds, implied_value_usd, value_low_usd: Math.max(1, Math.round(Math.exp(logValue + q25))), value_high_usd: Math.min(1e14, Math.round(Math.exp(logValue + q75))), peers, farm, farm_steps: farm.steps.map(s => s.text) };
  }).sort((a, b) => b.implied_value_usd - a.implied_value_usd || bySlug(a, b));
  rows.forEach((r, i) => r.rank = i + 1);
  const stripResidual = (m: any) => { const { residuals, ...rest } = m; return rest; };
  const points = priced.map((p, i) => ({
    slug: p.slug, name: p.name, category: p.category, tvl_usd: p.tvl_usd,
    actual_mcap_usd: p.mcap_usd!,
    loo_pred_usd: Math.exp(Math.log(p.mcap_usd!) - valueEval.cv.residuals[i]),
    starter_pred_usd: Math.exp(starter(p)),
  }));
  const cuts = [0, 25000000, 100000000, 500000000, Infinity];
  const bands = cuts.slice(0, -1).map((lo, i) => {
    const members = points.filter(p => p.tvl_usd >= lo && p.tvl_usd < cuts[i + 1]);
    const miss = (key: 'loo_pred_usd' | 'starter_pred_usd') => members.length
      ? Math.exp(quantile(members.map(p => Math.abs(Math.log(p.actual_mcap_usd / p[key]))), 0.5)) : null;
    return { label: ['<$25M', '$25M–$100M', '$100M–$500M', '≥$500M'][i],
      min_tvl_usd: lo, max_tvl_usd: Number.isFinite(cuts[i + 1]) ? cuts[i + 1] : null,
      count: members.length, meridian_med_mult: miss('loo_pred_usd'), starter_med_mult: miss('starter_pred_usd') };
  });
  return {
    as_of: asOf, floor_usd: snapshot.floor_usd, rows, calibration: { points, bands },
    lanes: { watchlist: lanes.watchlist.map(p => p.slug), early: lanes.early.map(p => p.slug), live: lanes.live, excluded: lanes.excluded },
    integrity: { total: snapshot.protocols.length, watchlist: lanes.watchlist.length, early: lanes.early.length, live: lanes.live.length, excluded: lanes.excluded.length, ranked: rows.length, priced: priced.length, watchlist_covered: rows.filter(p => watch.has(p.slug)).length },
    models: {
      value: { training_count: priced.length, ...valueFit.spec, cv: stripResidual(valueEval.cv), wf: stripResidual(valueEval.wf), residual_q25: q25, residual_q75: q75, audits: valueAudits, starter: { cv: stripResidual(valueMetrics(priced.map(p => Math.log(p.mcap_usd!)), priced.map(starter))), wf: stripResidual(valueMetrics(split.test.map(p => Math.log(p.mcap_usd!)), split.test.map(starter))) } },
      odds: { training_count: eligible.length, target: 'snapshot_token_presence', horizon_days: null, ...oddsFit.spec, ...oddsEval, audits: oddsAudits },
    },
    limitations: ['Token-presence propensity is cross-sectional, not a calibrated probability of a future launch.', 'Listing-date holdout uses one frozen snapshot; it is not a historical backtest or future information test.', 'Feature selection reuses held-out splits; selected-model metrics are optimistic, not a nested-CV estimate.', 'Scenario EV assumes a category pool share, proportional capital allocation and eligibility; none is observed or promised.', 'The 50% residual band is empirical calibration spread, not a prediction guarantee. Nearest peers are descriptive, not an independent validation set.'],
  };
}
