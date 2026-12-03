import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Snapshot } from '../lib/model.ts';

const snapshotPath = process.env.RADAR_SNAPSHOT ?? '/home/lyra/projects/makefun/kits/token-radar-01/token-radar-01-kit/input/snapshot.json';
const snapshot: Snapshot = JSON.parse(readFileSync(snapshotPath, 'utf8'));
const loadModel = () => import('../lib/model.ts');

test('partitions the sealed universe exactly once and retains all 40 watchlist subjects', async () => {
  const { partitionUniverse } = await loadModel();
  const lanes = partitionUniverse(snapshot);
  assert.deepEqual([lanes.watchlist.length, lanes.early.length, lanes.live.length, lanes.excluded.length], [40, 138, 416, 164]);
  const all = [...lanes.watchlist, ...lanes.early, ...lanes.live, ...lanes.excluded];
  assert.equal(new Set(all.map(p => p.slug)).size, 758);
  assert.deepEqual(lanes.watchlist.map(p => p.slug).sort(), [...snapshot.watchlist].sort());
  assert.equal(lanes.live.filter(p => p.mcap_usd > 0).length, 128);
  assert.equal(lanes.cleanLive.length, 244);
});

test('omitted above-floor subproducts never leak into the ranked lanes', async () => {
  const { partitionUniverse } = await loadModel();
  const lanes = partitionUniverse(snapshot);
  const ranked = new Set([...lanes.watchlist, ...lanes.early].map(p => p.slug));
  for (const slug of ['solv-strategies', 'circle-gateway', 'usdcx', 'sentora-curator']) {
    assert.equal(ranked.has(slug), false, slug);
    assert.equal(lanes.excluded.find(p => p.slug === slug)?.reason, 'Omitted from watchlist (parent protocol / wrapper)');
  }
  assert.equal(lanes.excluded.filter(p => p.reason === 'Omitted from watchlist (parent protocol / wrapper)').length, 20);
});

test('token evidence takes precedence even when market cap is missing or zero', async () => {
  const { partitionUniverse } = await loadModel();
  const base = { name: 'Example', category: 'Lending', chains: [], tvl_usd: 6000000, change_7d: null, listed_at: null, mcap_usd: null, gecko_id: null, symbol: null };
  const input = { as_of: '2026-11-14', floor_usd: 50000000, watchlist: [], protocols: [
    { ...base, slug: 'ticker', symbol: 'TEST' },
    { ...base, slug: 'gecko', gecko_id: 'test' },
    { ...base, slug: 'zero', mcap_usd: 0 },
    { ...base, slug: 'early' },
    { ...base, slug: 'bridge', category: 'Bridge' },
    { ...base, slug: 'version', name: 'Example v2' },
  ] };
  const lanes = partitionUniverse(input);
  assert.deepEqual(lanes.live.map(p => p.slug).sort(), ['gecko', 'ticker', 'zero']);
  assert.deepEqual(lanes.early.map(p => p.slug), ['early']);
  assert.equal(lanes.excluded.length, 2);
});

test('farm costs reconcile to nine steps, eighteen transactions and 110 minutes', async () => {
  const { farmPlan } = await loadModel();
  const p = { ...snapshot.protocols[0], category: 'Lending', chains: ['Ethereum', 'Base'], tvl_usd: 50000000 };
  const result = farmPlan(p, 100000000);
  assert.equal(result.chain, 'Base');
  assert.equal(result.steps.length, 9);
  assert.equal(result.steps.reduce((s, x) => s + x.tx, 0), 18);
  assert.equal(result.steps.reduce((s, x) => s + x.minutes, 0), 110);
  assert.equal(result.gas, 3.24);
  assert.equal(result.gross_ev, 300);
  assert.equal(result.slippage_bridge, 8);
  assert.ok(Math.abs(result.opp_cost - 9.246575342465754) < 1e-10);
  assert.ok(Math.abs(result.net_ev - (300 - 3.24 - 8 - result.opp_cost)) < 1e-10);
  assert.ok(Math.abs(result.net_per_hour - result.net_ev * 60 / 110) < 1e-10);
  assert.equal(result.verdict, 'HIGH CONVICTION');
  assert.ok(result.steps.every(x => x.text.length >= 20 && x.text.length <= 600));
  const eth = farmPlan({ ...p, chains: ['Ethereum'] }, 1);
  assert.equal(eth.gas, 81);
  assert.equal(eth.verdict, 'SKIP');
});

test('features use snapshot dates and training age fallback, with deterministic slug noise', async () => {
  const { features } = await loadModel();
  const p = { ...snapshot.protocols[0], listed_at: null, tvl_usd: 100, change_7d: 500, chains: [] };
  const f = features(p, '2026-11-14', 90);
  assert.equal(f.growth, 1.2);
  assert.equal(f.lage, Math.log(120));
  assert.equal(f.ltvl, Math.log(100));
  assert.equal(f.lchains, Math.log(2));
  assert.equal(f.noise, features(p, '2026-11-14', 1).noise);
  assert.ok(f.noise >= -1 && f.noise <= 1);
});

type Radar = ReturnType<typeof import('../lib/model.ts').buildRadar>;
let radarPromise: Promise<Radar> | undefined;
const radar = () => radarPromise ??= loadModel().then(m => m.buildRadar(snapshot));

test('empirical model builds a finite 178-row ranking with complete plans and genuine held-out audits', async () => {
  const result = await radar();
  assert.equal(result.rows.length, 178);
  assert.equal(result.models.value.training_count, 128);
  assert.equal(result.models.odds.training_count, 422);
  assert.ok(result.models.value.cv.med_mult < result.models.value.starter.cv.med_mult);
  assert.ok(result.models.value.wf.med_mult < result.models.value.starter.wf.med_mult);
  assert.ok(result.models.odds.cv.auc > 0.65);
  assert.ok(result.models.odds.wf.auc > 0.6);
  for (const stage of ['value', 'odds'] as const) {
    const m = result.models[stage];
    assert.equal(m.audits.find(x => x.term === 'noise').kept, false);
    assert.ok(m.audits.length >= 6);
    for (const a of m.audits.filter(x => x.kept)) {
      assert.ok(a.cv_delta < 0, stage + ':' + a.term);
      assert.ok((stage === 'value' && a.term === 'ltvl' ? a.med_delta : a.wf_delta) < 0, stage + ':' + a.term);
    }
  }
  for (const [i, row] of result.rows.entries()) {
    assert.equal(row.rank, i + 1);
    assert.ok(Number.isSafeInteger(row.implied_value_usd) && row.implied_value_usd > 0);
    assert.ok(row.implied_value_usd <= 1e14);
    if (i) assert.ok(result.rows[i - 1].implied_value_usd >= row.implied_value_usd);
    assert.ok(row.launch_odds >= 0.05 && row.launch_odds <= 0.95);
    assert.equal(row.farm_steps.length, 9);
    assert.equal(row.peers.length, 3);
    assert.ok(row.peers.every(x => (x.mcap_usd ?? 0) > 0 && x.slug !== row.slug));
    assert.ok(row.value_low_usd <= row.conditional_value_usd && row.value_high_usd >= row.conditional_value_usd);
  }
});

test('calibration exports all 128 held-out predictions with errors matching the model audit', async () => {
  const result = await radar();
  const points = result.calibration?.points;
  assert.ok(Array.isArray(points), 'calibration points must be exported');
  assert.equal(points.length, 128);
  assert.equal(new Set(points.map(p => p.slug)).size, 128);
  const errors = points.map(p => {
    const source = snapshot.protocols.find(s => s.slug === p.slug);
    assert.ok(source, 'calibration peer exists in snapshot');
    assert.equal(p.actual_mcap_usd, source.mcap_usd);
    assert.equal(p.tvl_usd, source.tvl_usd);
    assert.ok(p.loo_pred_usd > 0 && p.starter_pred_usd > 0);
    return Math.log(p.actual_mcap_usd / p.loo_pred_usd);
  });
  const rmse = Math.sqrt(errors.reduce((sum, e) => sum + e * e, 0) / errors.length);
  assert.ok(Math.abs(rmse - result.models.value.cv.rmse) < 1e-10, 'scatter must use out-of-sample predictions');
  const medianMiss = (key: 'loo_pred_usd' | 'starter_pred_usd') => {
    const misses = points.map(p => Math.max(p[key] / p.actual_mcap_usd, p.actual_mcap_usd / p[key])).sort((a, b) => a - b);
    return Math.sqrt(misses[63] * misses[64]);
  };
  assert.ok(Math.abs(medianMiss('loo_pred_usd') - result.models.value.cv.med_mult) < 1e-10);
  assert.ok(Math.abs(medianMiss('starter_pred_usd') - result.models.value.starter.cv.med_mult) < 1e-10);
});

test('four calibration TVL bands reconcile to every priced peer without altering baseline ranks', async () => {
  const result = await radar();
  assert.equal(result.calibration?.bands.length, 4);
  assert.equal(result.calibration.bands.reduce((n, b) => n + b.count, 0), 128);
  assert.deepEqual(result.rows.slice(0, 2).map(p => p.slug), ['veda', 'steakhouse-financial']);
  assert.deepEqual(['HIGH CONVICTION', 'SELECTIVE', 'MONITOR', 'SKIP'].map(v => result.rows.filter(p => p.farm.verdict === v).length), [16, 67, 61, 34]);
  for (const b of result.calibration.bands) {
    assert.ok(b.meridian_med_mult !== null && b.meridian_med_mult >= 1);
    assert.ok(b.starter_med_mult !== null && b.starter_med_mult >= 1);
    const matches = result.calibration.points.filter(p => p.tvl_usd >= b.min_tvl_usd && (b.max_tvl_usd === null || p.tvl_usd < b.max_tvl_usd));
    assert.equal(matches.length, b.count);
  }
});

test('models expose cross-sectional token prevalence honestly, with no invented launch horizon', async () => {
  const result = await radar();
  assert.equal(result.models.odds.target, 'snapshot_token_presence');
  assert.equal(result.models.odds.horizon_days, null);
  assert.equal(result.models.odds.wf.kind, 'listing_date_holdout');
});
