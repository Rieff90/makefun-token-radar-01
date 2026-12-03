(() => {
  'use strict';
  const D = window.RADAR;
  const app = document.getElementById('app');
  if (!D || !Array.isArray(D.rows)) { app.innerHTML = '<p class="empty">Research data are missing. Run main.ts and open the output dashboard.</p>'; return; }
  const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const usd = (v, digits = 2) => `${v < 0 ? '-' : ''}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
  const compact = n => Math.abs(n) >= 1e9 ? `${usd(n / 1e9)}B` : Math.abs(n) >= 1e6 ? `${usd(n / 1e6)}M` : Math.abs(n) >= 1e3 ? `${usd(n / 1e3)}K` : usd(n);
  const pct = n => `${(100 * n).toFixed(1)}%`;
  const fix = (n, digits = 3) => Number(n).toFixed(digits);
  const pill = (text, extra = '') => `<span class="pill ${extra || text.toLowerCase().replace(/ /g, '-')}">${esc(text)}</span>`;
  const sign = n => n < 0 ? 'negative' : 'positive';
  const query = new URLSearchParams(location.search);
  const queryNumber = (key, fallback, min, max) => {
    const raw = query.get(key), value = Number(raw);
    return raw !== null && raw.trim() !== '' && Number.isFinite(value) && value >= min && value <= max ? value : fallback;
  };
  const bySlug = new Map(D.rows.map(r => [r.slug, r]));
  const validCompare = values => [...new Set(values)].filter(s => bySlug.has(s)).slice(0, 3);
  let savedPins = [];
  try { const p = JSON.parse(localStorage.getItem('meridian-pins') || '[]'); if (Array.isArray(p)) savedPins = p.filter(s => bySlug.has(s)); } catch (_) {}
  const views = ['all', 'watchlist', 'early', 'live', 'excluded', 'audit', 'calibration', 'detail'];
  const state = { view: views.includes(query.get('view')) ? query.get('view') : 'all', audit: query.get('audit') === '1', slug: query.get('slug'), search: '', category: '', chain: '', sort: 'value', direction: 'desc', capital: queryNumber('capital', 2500, 1, 10000000), multiplier: queryNumber('multiplier', 1, 0, 2), days: queryNumber('days', 90, 1, 730), compare: validCompare((query.get('compare') || '').split(',')), pins: new Set(savedPins), pinnedOnly: false, pinnedFirst: false };
  const defaultCompare = () => validCompare([D.rows[0]?.slug, D.rows[1]?.slug, D.rows.find(r => r.lane === 'early' && r.farm.verdict === 'HIGH CONVICTION')?.slug]);
  if (state.view === 'calibration' && !state.compare.length) state.compare = defaultCompare();
  const viewUrl = (view, slug) => {
    const params = new URLSearchParams({ view, capital: String(state.capital), multiplier: String(state.multiplier), days: String(state.days) });
    if (slug) params.set('slug', slug);
    if (state.compare.length) params.set('compare', state.compare.join(','));
    if (state.audit && view !== 'detail') params.set('audit', '1');
    return '?' + params.toString();
  };
  const syncUrl = () => { try { history.replaceState(null, '', viewUrl(state.view, state.view === 'detail' ? state.slug : null)); } catch (_) {} };
  const I = D.integrity;
  document.getElementById('edition').textContent = `SEALED ${D.as_of} · OFFLINE / USD`;
  document.getElementById('integrity').innerHTML = `<span class="check">✓ UNIVERSE RECONCILED</span><span><b>${I.watchlist}</b> WATCHLIST</span><span><b>${I.early}</b> EARLY</span><span><b>${I.live}</b> LIVE TOKEN</span><span><b>${I.excluded}</b> EXCLUDED</span><span class="muted">= <b>${I.total}</b> PROTOCOLS · <b>${I.watchlist_covered}/${I.watchlist}</b> COVERAGE</span>`;
  const V = D.models.value, O = D.models.odds;
  function scenario(r) {
    const f = r.farm;
    const odds = Math.max(0.05, Math.min(0.95, r.launch_odds * state.multiplier));
    const value = Math.max(1, Math.round(r.conditional_value_usd * odds));
    const gross = value * f.pool_pct * state.capital / Math.max(r.tvl_usd, state.capital);
    const slip = state.capital * (f.chain === 'Ethereum' ? 0.0022 : 0.0032);
    const opp = state.capital * 0.015 * state.days / 365;
    const net = gross - f.gas - slip - opp;
    const hourly = net * 60 / f.minutes;
    const verdict = net >= 25 && hourly >= 15 ? 'HIGH CONVICTION' : net > 0 ? 'SELECTIVE' : net > -15 ? 'MONITOR' : 'SKIP';
    return { odds, value, gross, slip, opp, net, hourly, verdict };
  }
  function intro(title, subtitle, note = '') {
    return `<section class="intro"><div><p class="eyebrow">Independent research / ${D.as_of}</p><h1>${title}</h1><p>${subtitle}</p></div><div class="intro-note">${note}</div></section>`;
  }
  function sandbox(detail = false) {
    return `<div class="sandbox ${detail ? 'detail-sandbox' : ''}"><strong>SCENARIO LAB</strong><label>Capital $<input id="capital" type="number" min="1" max="10000000" step="100" value="${state.capital}"></label><label>Propensity ×<input id="multiplier" type="range" min="0" max="2" step="0.05" value="${state.multiplier}"><output id="multiplier-value">${state.multiplier.toFixed(2)}</output></label><label>Days<input id="days" type="number" min="1" max="730" value="${state.days}"></label><span class="assumption">Hypothetical pool share & eligibility. Capital at risk; no verified airdrop or 90-day launch probability.</span></div>`;
  }
  const limits = () => `<details class="limitations"><summary>Read the model boundaries & assumptions</summary><ul>${D.limitations.map(t => `<li>${esc(t)}</li>`).join('')}</ul><p>Transaction gas is a fixed scenario prior, not a live quote. The risk-free spread is 1.5% per year. Farm plans are category checklists, not verified instructions for individual deployments.</p></details>`;
  function auditPanels(full = false) {
    const names = { ltvl: 'Log TVL', growth: '7d growth', lage: 'Log age', lchains: 'Chain count', category: 'Category EB', noise: 'Hash noise' };
    const rows = (m, value) => m.audits.map(a => `<tr><td>${names[a.term]}</td><td class="right num">${fix(a.cv_metric)}</td><td class="right num">${value ? `×${fix(a.wf_med, 2)}` : fix(a.wf_metric)}</td><td class="right">${pill(a.kept ? 'KEPT' : 'REJECTED', a.kept ? '' : 'rejected')}</td></tr>`).join('');
    return `<section class="audit-grid ${full ? 'full-audit' : ''}"><article class="panel"><div class="panel-header"><div><p class="eyebrow">Stage 01 / Conditional value</p><h2>Only TVL earns its place.</h2></div><span class="sub">${V.training_count} priced peers</span></div><div class="metricline"><span>LOO miss <b class="num">×${fix(V.cv.med_mult, 2)}</b></span><span>Starter <b class="num">×${fix(V.starter.cv.med_mult, 2)}</b></span><span>Holdout <b class="num">×${fix(V.wf.med_mult, 2)}</b></span></div><table class="audit-table"><thead><tr><th>Candidate</th><th class="right">LOO log-RMSE ↓</th><th class="right">Holdout med miss ↓</th><th class="right">Decision</th></tr></thead><tbody>${rows(V, true)}</tbody></table><p class="audit-foot">Each row adds one term to the accepted model. Base TVL gate: LOO RMSE + holdout median miss; later terms must also lower holdout log-RMSE. ${V.wf.train_count} older / ${V.wf.count} newer dated peers.</p></article><article class="panel"><div class="panel-header"><div><p class="eyebrow">Stage 02 / Token propensity</p><h2>Evidence over extra features.</h2></div><span class="sub">${O.training_count} eligible protocols</span></div><div class="metricline"><span>10-fold AUC <b class="num">${fix(O.cv.auc)}</b></span><span>Holdout AUC <b class="num">${fix(O.wf.auc)}</b></span><span>Brier <b class="num">${fix(O.cv.brier)}</b></span></div><table class="audit-table"><thead><tr><th>Candidate</th><th class="right">10F log-loss ↓</th><th class="right">Holdout log-loss ↓</th><th class="right">Decision</th></tr></thead><tbody>${rows(O, false)}</tbody></table><p class="audit-foot">Keep only if both log-loss deltas &lt; −0.002. Hash noise is tested, never forced out. Listing-date holdout: ${O.wf.train_count} / ${O.wf.count}. Predicts snapshot token presence, not a future launch event.</p></article></section>`;
  }
  const sortNames = { rank: 'Rank', name: 'Protocol', tvl: 'TVL', growth: '7d', conditional: 'Cond. value', odds: 'Propensity', value: 'Implied value', net: 'Net / hr' };
  function sortValue(r, key) {
    if (key === 'name') return r.name;
    if (key === 'rank') return r.rank ?? null;
    if (key === 'tvl') return r.tvl_usd;
    if (key === 'growth') return r.change_7d;
    if (key === 'conditional') return r.conditional_value_usd ?? null;
    if (key === 'odds') return r.farm ? scenario(r).odds : null;
    if (key === 'net') return r.farm ? scenario(r).hourly : null;
    return r.farm ? scenario(r).value : r.mcap_usd;
  }
  function currentRows() {
    let rows = state.view === 'live' ? D.lanes.live : state.view === 'excluded' ? D.lanes.excluded : D.rows;
    if (state.view === 'watchlist' || state.view === 'early') rows = rows.filter(r => r.lane === state.view);
    const needle = state.search.trim().toLowerCase();
    rows = rows.filter(r => (!needle || `${r.name} ${r.slug} ${r.category}`.toLowerCase().includes(needle)) && (!state.category || r.category === state.category) && (!state.chain || r.chains.includes(state.chain)) && (!state.pinnedOnly || state.pins.has(r.slug)));
    return [...rows].sort((a, b) => {
      if (state.pinnedFirst && state.pins.has(a.slug) !== state.pins.has(b.slug)) return state.pins.has(a.slug) ? -1 : 1;
      const x = sortValue(a, state.sort), y = sortValue(b, state.sort);
      if (x == null || y == null) return x == null && y == null ? a.slug.localeCompare(b.slug, 'en') : x == null ? 1 : -1;
      const cmp = typeof x === 'string' ? x.localeCompare(y, 'en') : x - y;
      return cmp * (state.direction === 'asc' ? 1 : -1) || a.slug.localeCompare(b.slug, 'en');
    });
  }
  function sortHeader(key, label = sortNames[key]) {
    const active = state.sort === key;
    return `<th data-sort="${key}" aria-sort="${active ? state.direction === 'asc' ? 'ascending' : 'descending' : 'none'}" class="${key === 'name' || key === 'rank' ? '' : 'right'}"><button>${esc(label)}<span aria-hidden="true">${active ? state.direction === 'asc' ? ' ▲' : ' ▼' : ' ↕'}</span></button></th>`;
  }
  function boardTable(rows) {
    const ranked = !['live', 'excluded'].includes(state.view);
    const header = ranked ? ['rank', 'name', 'tvl', 'growth', 'conditional', 'odds', 'value', 'net'].map(k => sortHeader(k)).join('') + '<th class="right">Verdict</th><th>Pin / compare</th>' : sortHeader('name') + '<th>Chains</th>' + sortHeader('tvl') + sortHeader('value', 'Token mcap') + '<th>Status / reason</th>';
    const maxLog = Math.max(1, ...D.rows.map(r => Math.log10(r.implied_value_usd)));
    const body = rows.map(r => {
      if (!ranked) return `<tr data-slug="${esc(r.slug)}"><td class="protocol">${esc(r.name)}<small>${esc(r.category ?? 'Unknown')} · ${esc(r.symbol || 'no ticker')}</small></td><td>${esc(r.chains.slice(0, 3).join(', ') || 'Unknown')}${r.chains.length > 3 ? ` +${r.chains.length - 3}` : ''}</td><td class="right num">${compact(r.tvl_usd)}</td><td class="right num">${r.mcap_usd > 0 ? compact(r.mcap_usd) : 'unpriced'}</td><td>${esc(r.reason || 'Token evidence in snapshot')}</td></tr>`;
      const s = scenario(r), pinned = state.pins.has(r.slug), compared = state.compare.includes(r.slug);
      return `<tr data-slug="${esc(r.slug)}" class="${pinned ? 'is-pinned' : ''}"><td class="num row-rank">${String(r.rank).padStart(2, '0')}</td><td class="protocol"><a href="${esc(viewUrl('detail', r.slug))}" data-open="${esc(r.slug)}">${esc(r.name)} ↗</a><small>${esc(r.category || 'Unknown')} · ${esc(r.farm.chain)} · ${r.lane === 'early' ? 'EARLY' : 'WATCHLIST'}</small></td><td class="right num">${compact(r.tvl_usd)}</td><td class="right num ${r.change_7d == null ? 'muted' : sign(r.change_7d)}">${r.change_7d == null ? '—' : `${r.change_7d > 0 ? '+' : ''}${fix(r.change_7d, 1)}%`}</td><td class="right num">${compact(r.conditional_value_usd)}</td><td class="right num">${pct(s.odds)}</td><td class="right num value">${compact(s.value)}<span class="magnitude" aria-hidden="true"><i style="width:${Math.max(1, Math.min(100, Math.log10(s.value) / maxLog * 100))}%"></i></span></td><td class="right num ${sign(s.hourly)}">${usd(s.hourly)}</td><td class="right">${pill(s.verdict)}</td><td class="row-tools"><button data-pin="${esc(r.slug)}" aria-label="Pin ${esc(r.name)}" aria-pressed="${pinned}">${pinned ? '★' : '☆'}</button><button data-compare="${esc(r.slug)}" aria-label="Compare ${esc(r.name)}" aria-pressed="${compared}">${compared ? '✓' : '+'}</button></td></tr>`;
    }).join('');
    return `<div class="table-wrap ledger-scroll"><table aria-label="${esc(state.view)} protocol ledger"><thead><tr>${header}</tr></thead><tbody>${body || `<tr><td colspan="${ranked ? 10 : 5}" class="empty">No protocols match these filters.</td></tr>`}</tbody></table></div>`;
  }
  function board() {
    const early = state.view === 'early', audit = state.view === 'audit', cal = state.view === 'calibration';
    const tabs = [['all','Ranked radar',I.ranked],['watchlist','Watchlist',I.watchlist],['early','Early radar',I.early],['live','Live tokens',I.live],['excluded','Excluded',I.excluded],['audit','Model audit',2],['calibration','Calibration',I.priced]];
    const universe = D.rows.concat(D.lanes.live,D.lanes.excluded);
    const categories = [...new Set(universe.map(r => r.category).filter(Boolean))].sort(), chains = [...new Set(universe.flatMap(r => r.chains))].sort();
    const options = Object.entries(sortNames).flatMap(([k,n]) => ['desc','asc'].map(dir => `<option value="${k}:${dir}" ${state.sort === k && state.direction === dir ? 'selected' : ''}>${n} ${dir === 'asc' ? '↑' : '↓'}</option>`)).join('');
    app.innerHTML = intro(cal ? 'Calibration, then conviction.' : early ? 'Early signals. Same standard.' : audit ? 'Every extra feature has to earn it.' : 'Find the launch. Price the uncertainty.', cal ? '128 genuine held-out predictions. A shared scenario for every comparison.' : early ? 'Below $50M TVL. The same strict token and structural filters as the watchlist.' : 'A complete pre-token ledger, calibrated to live peers. Value × token propensity, with costed participation plans.', `${I.ranked} ranked subjects · ${I.priced} priced peers<br>Two model stages · every assumption visible`) +
      (!early && !audit && !cal ? `<section class="kpis"><div class="kpi"><small>Pre-token universe</small><strong>${I.ranked}</strong><span>${I.watchlist} watchlist + ${I.early} early-stage</span></div><div class="kpi"><small>Value model / LOO</small><strong>×${fix(V.cv.med_mult,2)}</strong><span>Median miss vs starter ×${fix(V.starter.cv.med_mult,2)}</span></div><div class="kpi"><small>Token propensity / 10-fold</small><strong>${fix(O.cv.auc)}</strong><span>AUC · listing-date holdout ${fix(O.wf.auc)}</span></div><div class="kpi accent"><small>Scenario conviction</small><strong id="conviction-count">${D.rows.filter(r => scenario(r).verdict === 'HIGH CONVICTION').length}</strong><span>Net ≥ $25 and ≥ $15 per hour</span></div></section>` : '') +
      `<section class="toolbar"><nav class="tabs" aria-label="Research lanes">${tabs.map(([k,n,c]) => `<button class="tab ${state.view === k ? 'active' : ''}" data-view="${k}" aria-pressed="${state.view === k}">${n}<span>${c}</span></button>`).join('')}</nav>${!audit && !cal ? `<div class="controls"><label>Find a protocol<input id="search" type="search" placeholder="Name, slug or category" value="${esc(state.search)}"></label><label>Category<select id="category"><option value="">All sectors</option>${categories.map(c => `<option ${state.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label><label>Chain<select id="chain"><option value="">All chains</option>${chains.map(c => `<option ${state.chain === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label><label>Sort by<select id="sort">${options}</select></label><button id="reset">Reset</button><button id="audit-toggle" aria-pressed="${state.audit}">${state.audit ? 'Hide' : 'Show'} audit</button></div>` : ''}<div class="actions"><div><button id="pinned" aria-pressed="${state.pinnedOnly}">★ Pinned (${state.pins.size})</button><button id="pin-first" aria-pressed="${state.pinnedFirst}">Pinned first ${state.pinnedFirst ? '✓' : ''}</button></div><span id="action-status" role="status">${state.compare.length}/3 selected to compare</span><div><button id="export-csv">Export CSV ↓</button><button id="jump" aria-keyshortcuts="Control+k Meta+k /">⌘K / Jump</button></div></div>${!audit ? sandbox() : ''}</section>` +
      (early ? `<div class="filter-banner"><strong>EARLY RADAR / ${I.early} of ${I.ranked} ranked protocols</strong><span>TVL below ${compact(D.floor_usd)} · no token evidence · structural filters passed</span></div>` : '') +
      (cal ? calibration() + `<div id="compare-host">${compareDrawer()}</div>` : (audit || state.audit ? auditPanels(audit) : '') +
      (!audit ? `<div class="section-top"><h2>${state.view === 'live' ? 'Live-token reference ledger' : state.view === 'excluded' ? 'Excluded, with a reason' : early ? 'Below the floor, inside the radar' : 'The ranked opportunity ledger'}</h2><span id="row-count"></span></div><div id="ledger"></div><p class="reference-note">Snapshot propensity is a scenario weight, not a future launch probability. Baseline ranks stay fixed as scenario values change.</p><div id="compare-host">${compareDrawer()}</div>` : '<div class="notice">One frozen snapshot, split by listing date. No historical trading backtest. Selected-model metrics reuse the validation splits and are optimistic.</div>')) + limits();
    bindCommon(); renderLedger();
  }
  function fitLedger() {
    const box = document.querySelector('.ledger-scroll'), row = box?.querySelector('tbody tr[data-slug]');
    if (!box || !row || innerWidth < 1001) return;
    const head = box.querySelector('thead').getBoundingClientRect().height, height = row.getBoundingClientRect().height;
    const available = innerHeight - box.getBoundingClientRect().top - 67;
    box.style.maxHeight = `${head + Math.max(2,Math.floor((available - head) / height)) * height + 1}px`;
  }
  function renderLedger() {
    const host = document.getElementById('ledger'); if (!host) return;
    const rows = currentRows(); host.innerHTML = boardTable(rows);
    document.getElementById('row-count').textContent = `${rows.length} matching · click headers to sort, ★ pin, + compare`;
    const select = document.getElementById('sort'); if (select) select.value = `${state.sort}:${state.direction}`;
    const count = document.getElementById('conviction-count');
    if (count) count.textContent = D.rows.filter(r => scenario(r).verdict === 'HIGH CONVICTION').length;
    fitLedger();
  }
  function detail() {
    const r = D.rows.find(r => r.slug === state.slug) || (!state.slug ? D.rows[0] : null);
    if (!r) { app.innerHTML = `<a class="back" href="${esc(viewUrl('all'))}">← BACK TO RADAR</a><p class="empty">Protocol not in the ranked pre-token universe.</p>`; return; }
    const s = scenario(r), f = r.farm;
    app.innerHTML = `<a class="back" href="${esc(viewUrl('all'))}">← BACK TO RANKED RADAR</a><section class="intro detail-intro"><div><p class="eyebrow">Protocol dossier / #${r.rank} · ${esc(r.lane)}</p><h1>${esc(r.name)} <span class="tiny">${pill(s.verdict)}</span></h1><p>${esc(r.category)} · ${esc(f.chain)} · TVL ${compact(r.tvl_usd)} · ${r.age_days === null ? 'Listing date unavailable' : `${r.age_days} days tracked`}</p></div><div class="intro-note">Three nearest priced peers · nine-step participation plan<br>Capital ${usd(state.capital, 0)} · ${state.days} days · 18 tx / 110 min</div></section><section class="formula"><div><div class="label">Conditional token value × propensity = scenario-weighted implied value</div><div class="equation">${compact(r.conditional_value_usd)} × ${pct(s.odds)} = <span data-implied="${s.value}">${compact(s.value)}</span></div><small>Conditional 50% empirical residual band: ${compact(r.value_low_usd)}–${compact(r.value_high_usd)} · wide uncertainty is part of the model.</small></div><div><div class="label">Scenario net per hour</div><div class="result ${s.hourly < 0 ? 'negative' : ''}">${usd(s.hourly)}</div><small>After modeled costs / 110 active minutes</small></div></section><section class="waterfall" aria-label="Gross to net scenario waterfall"><div><small>Gross scenario EV</small><strong>${usd(s.gross)}</strong><span>${pct(f.pool_pct)} pool × capital / TVL</span></div><div><small>− Gas</small><strong>${usd(-f.gas)}</strong><span>18 tx on ${esc(f.chain)}</span></div><div><small>− Swap / bridge</small><strong>${usd(-s.slip)}</strong><span>${f.chain === 'Ethereum' ? '0.22%' : '0.32%'} of capital</span></div><div><small>− Opportunity cost</small><strong>${usd(-s.opp)}</strong><span>1.5% annual spread × ${state.days}d</span></div><div><small>= Net scenario EV</small><strong class="${sign(s.net)}">${usd(s.net)}</strong><span>Hypothetical allocation, no guarantee</span></div><div><small>Decision at baseline</small><strong class="${sign(s.hourly)}">${usd(s.hourly)}/h</strong><span>${esc(s.verdict)}</span></div></section><section class="detail-grid"><article class="panel"><div class="panel-header"><div><p class="eyebrow">Participation / costed checklist</p><h2>Nine steps. Every cost counted.</h2></div><span class="sub">18 tx · 110 min</span></div><table class="plan-table"><thead><tr><th>Day</th><th>Action / verify before execution</th><th class="right">Tx</th><th class="right">Gas</th><th class="right">Min</th></tr></thead><tbody>${f.steps.map(step => `<tr><td class="num">${Math.max(1, Math.round(step.day * state.days / 90))}</td><td class="action">${esc(step.action)}</td><td class="right num">${step.tx}</td><td class="right num">${usd(step.gas)}</td><td class="right num">${step.minutes}</td></tr>`).join('')}</tbody></table><p class="audit-foot">Category checklist only. Verify official deployment, eligibility, access restrictions and exit liquidity first. No sybil activity, manufactured volume or leverage required.</p></article><aside class="panel"><p class="eyebrow">Valuation context / descriptive peers</p><h2>The nearest live-token neighbors.</h2><p class="reference-note">Distance = |Δ log TVL| + category mismatch 1.25 + 0.15 |Δ log age|. These peers also appear in model training.</p><table class="peer-table"><thead><tr><th>Priced protocol</th><th class="right">TVL</th><th class="right">Mkt cap</th><th class="right">Dist.</th></tr></thead><tbody>${r.peers.map(p => `<tr><td><strong>${esc(p.name)}</strong><br><span class="muted">${esc(p.category)}</span></td><td class="right num">${compact(p.tvl_usd)}</td><td class="right num">${compact(p.mcap_usd)}</td><td class="right num">${fix(p.distance, 2)}</td></tr>`).join('')}</tbody></table><div class="provenance"><p class="eyebrow">Model provenance</p><p><strong>Conditional value:</strong> log-ridge λ5 · ${V.training_count} priced peers · LOO ×${fix(V.cv.med_mult, 2)} · newer-listing holdout ×${fix(V.wf.med_mult, 2)}.</p><p><strong>Token propensity:</strong> ridge logistic + category EB · ${O.training_count} labels · 10F AUC ${fix(O.cv.auc)} / holdout ${fix(O.wf.auc)}.</p><p><strong>Kept terms:</strong> value = ${esc(V.terms.join(', '))}; propensity = ${esc(O.terms.join(', '))}. Noise rejected in both.</p><p class="caution">Snapshot propensity ≠ future launch probability. Pool size, eligibility and proportional allocation are assumptions. A negative scenario is a reason to stop.</p></div></aside></section>${sandbox(true)}${limits()}`;
    bindCommon();
  }
  function compareDrawer() {
    const rows = state.compare.map(s => bySlug.get(s));
    if (!rows.length) return '';
    if (rows.length === 1) return `<section class="compare-panel panel"><h2>Compare / ${esc(rows[0].name)}</h2><p>Select one or two more protocols with +. <button data-compare="${esc(rows[0].slug)}">Clear selection</button></p></section>`;
    const metrics = [
      ['Lane / tracked age',r => `${r.lane === 'early' ? 'Early' : 'Watchlist'} · ${r.age_days == null ? 'age unavailable' : `${r.age_days}d`}`],
      ['TVL / 7d change',r => `${compact(r.tvl_usd)} / ${r.change_7d == null ? '—' : `${fix(r.change_7d,1)}%`}`],
      ['Conditional value · 50% band',r => `<b>${compact(r.conditional_value_usd)}</b><small>${compact(r.value_low_usd)}–${compact(r.value_high_usd)}</small>`],
      ['Propensity / implied value',(r,s) => `${pct(s.odds)} / <b>${compact(s.value)}</b>`],
      ['Gross scenario EV / gas',(r,s) => `${usd(s.gross)} / ${usd(-r.farm.gas)}`],
      ['Swap & bridge / opportunity',(r,s) => `${usd(-s.slip)} / ${usd(-s.opp)}`],
      ['Net EV / active hour',(r,s) => `<b class="${sign(s.net)}">${usd(s.net)} / ${usd(s.hourly)}/h</b>`],
      ['Scenario verdict',(r,s) => pill(s.verdict)],
      ['Primary chain',r => esc(r.farm.chain)],
      ['Nearest priced peer',r => esc(r.peers[0]?.name || 'Unavailable')],
    ];
    return `<section class="compare-panel panel" aria-label="Side-by-side protocol comparison"><div class="panel-header"><div><p class="eyebrow">Decision desk / ${rows.length} protocols</p><h2>Compare the opportunity. Count the cost.</h2></div><button id="clear-compare" class="small-btn">Clear compare ×</button></div><div class="table-wrap"><table class="compare-table"><thead><tr><th>Shared scenario · ${usd(state.capital,0)} / ${state.days}d</th>${rows.map(r => `<th data-compared="${esc(r.slug)}"><a data-open="${esc(r.slug)}" href="${esc(viewUrl('detail',r.slug))}">#${r.rank} ${esc(r.name)}</a><button data-compare="${esc(r.slug)}" aria-label="Remove ${esc(r.name)} from compare">×</button></th>`).join('')}</tr></thead><tbody>${metrics.map(([label,fn]) => `<tr><td>${label}</td>${rows.map(r => `<td>${fn(r,scenario(r))}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="audit-foot">Shared scenario; bands show conditional calibration spread. Nearest peers are descriptive. Propensity is not a forecast of a 90-day launch.</p></section>`;
  }
  function calibration() {
    const points = D.calibration?.points || [], bands = D.calibration?.bands || [];
    if (!points.length) return '<p class="empty">Rebuild this dashboard to produce held-out calibration points.</p>';
    const logs = points.flatMap(p => [Math.log10(p.actual_mcap_usd),Math.log10(p.loo_pred_usd)]);
    const lo = Math.floor(Math.min(...logs)), hi = Math.ceil(Math.max(...logs)), spread = hi - lo || 1;
    const x = v => 63 + (v - lo) / spread * 647, y = v => 214 - (v - lo) / spread * 194;
    const offset = Math.log10(3), ticks = Array.from({length:hi-lo+1},(_,i) => lo+i);
    const band = [[lo,lo-offset],[hi,hi-offset],[hi,hi+offset],[lo,lo+offset]].map(([a,b]) => `${x(a)},${y(b)}`).join(' ');
    return `<section class="calibration-grid panel"><div class="scatter"><div class="panel-header"><div><p class="eyebrow">Out-of-sample evidence / ${points.length} priced peers</p><h2>A wide miss, honestly measured.</h2></div><span class="sub">● Meridian LOO · shaded ×3 band</span></div><svg id="calibration-scatter" viewBox="0 0 740 255" role="img" aria-label="Actual token market cap versus leave-one-out predicted value, logarithmic axes, ${points.length} peers"><defs><clipPath id="plot-clip"><rect x="63" y="20" width="647" height="194"/></clipPath></defs>${ticks.map(t => `<path class="plot-grid" d="M${x(t)},20V214M63,${y(t)}H710"/><text x="${x(t)}" y="232" text-anchor="middle">${esc(compact(10**t))}</text><text x="55" y="${y(t)+3}" text-anchor="end">${esc(compact(10**t))}</text>`).join('')}<g clip-path="url(#plot-clip)"><polygon class="plot-band" points="${band}"/><line class="perfect-fit" x1="${x(lo)}" y1="${y(lo)}" x2="${x(hi)}" y2="${y(hi)}"/>${points.map(p => `<circle data-calibration="${esc(p.slug)}" cx="${x(Math.log10(p.actual_mcap_usd)).toFixed(3)}" cy="${y(Math.log10(p.loo_pred_usd)).toFixed(3)}" r="3.3"><title>${esc(p.name)} · actual ${compact(p.actual_mcap_usd)} · LOO ${compact(p.loo_pred_usd)}</title></circle>`).join('')}</g><text class="axis-title" x="387" y="252" text-anchor="middle">ACTUAL MARKET CAP / USD · log₁₀</text><text class="axis-title" transform="translate(13 117) rotate(-90)" text-anchor="middle">LOO VALUE / USD · log₁₀</text><text x="${x(hi)-55}" y="${y(hi)+14}">y = x</text></svg></div><aside class="calibration-summary"><p class="eyebrow">Median multiplicative miss ↓</p><div class="calibration-score"><strong>×${fix(V.cv.med_mult,2)}</strong><span>Meridian LOO<br>Starter <b>×${fix(V.starter.cv.med_mult,2)}</b></span></div><table class="band-table"><thead><tr><th>TVL band</th><th>N</th><th>Meridian</th><th>Starter</th></tr></thead><tbody>${bands.map(b => `<tr><td>${esc(b.label)}</td><td>${b.count}</td><td>${b.meridian_med_mult == null ? '—' : `×${fix(b.meridian_med_mult,2)}`}</td><td>${b.starter_med_mult == null ? '—' : `×${fix(b.starter_med_mult,2)}`}</td></tr>`).join('')}</tbody></table><p class="audit-foot">Fixed TVL bands, not equal-sized quartiles. Each dot uses a model fitted without that peer. Feature selection reused CV; this is not nested validation.</p></aside></section>`;
  }
  function render() {
    document.body.dataset.view = state.view;
    if (state.view === 'detail') detail(); else board();
    syncUrl();
  }
  function go(view, slug) {
    state.view = view; state.slug = slug || null;
    state.search = ''; state.category = ''; state.chain = '';
    if (view === 'early') state.audit = true;
    if (view === 'calibration' && !state.compare.length) state.compare = defaultCompare();
    render(); window.scrollTo(0,0);
  }
  function reset() {
    Object.assign(state,{search:'',category:'',chain:'',sort:'value',direction:'desc',capital:2500,multiplier:1,days:90,pinnedOnly:false,pinnedFirst:false});
    render();
  }
  function refreshSelection() {
    renderLedger();
    const host = document.getElementById('compare-host'); if (host) host.innerHTML = compareDrawer();
    const p = document.getElementById('pinned'); if (p) { p.textContent = `★ Pinned (${state.pins.size})`; p.setAttribute('aria-pressed',String(state.pinnedOnly)); }
    const status = document.getElementById('action-status'); if (status) status.textContent = `${state.compare.length}/3 selected to compare`;
    syncUrl();
  }
  function toggleCompare(slug) {
    if (!bySlug.has(slug)) return;
    if (state.compare.includes(slug)) state.compare = state.compare.filter(s => s !== slug);
    else if (state.compare.length < 3) state.compare.push(slug);
    else { const status = document.getElementById('action-status'); if (status) status.textContent = 'Three selected. Remove one before adding another.'; return; }
    refreshSelection();
  }
  function csvText(rows = currentRows()) {
    const fields = ['rank','slug','name','lane','category','primary_chain','tvl_usd','change_7d','conditional_value_usd','propensity','implied_value_usd','net_ev_usd','net_per_hour','verdict'];
    const cell = v => {
      if (v == null) return '';
      let text = String(v);
      if (typeof v === 'string' && /^[=+@\-\t\r]/.test(text)) text = "'" + text;
      return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g,'""') + '"' : text;
    };
    return [fields.join(','),...rows.map(r => {
      const s = r.farm ? scenario(r) : null;
      return [r.rank,r.slug,r.name,r.lane || (state.view === 'live' ? 'live' : 'excluded'),r.category,r.farm?.chain || r.chains[0],r.tvl_usd,r.change_7d,r.conditional_value_usd,s?.odds,s?.value,s?.net,s?.hourly,s?.verdict].map(cell).join(',');
    })].join('\r\n') + '\r\n';
  }
  function exportCSV() {
    const url = URL.createObjectURL(new Blob([csvText()],{type:'text/csv;charset=utf-8'}));
    const a = document.createElement('a'); a.href = url; a.download = 'meridian-radar.csv';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url),1000);
    const status = document.getElementById('action-status'); if (status) status.textContent = `${currentRows().length} rows exported offline`;
  }
  function bindCommon() {
    for (const key of ['capital', 'multiplier', 'days']) {
      const input = document.getElementById(key); if (!input) continue;
      input.addEventListener('change', () => {
        const value = Number(input.value);
        if (!input.value.trim() || !Number.isFinite(value) || value < Number(input.min) || value > Number(input.max)) { input.value = state[key]; return; }
        const focused = document.activeElement === input;
        state[key] = value; render();
        if (focused) document.getElementById(key)?.focus({preventScroll:true});
      });
    }
    for (const key of ['search','category','chain']) {
      const el = document.getElementById(key); if (!el) continue;
      el.addEventListener(key === 'search' ? 'input' : 'change',() => { state[key] = el.value; renderLedger(); });
    }
    const sort = document.getElementById('sort'); if (sort) sort.onchange = () => { [state.sort,state.direction] = sort.value.split(':'); renderLedger(); };
    const actions = {
      reset, 'audit-toggle':() => { state.audit = !state.audit; render(); },
      pinned:() => { state.pinnedOnly = !state.pinnedOnly; if (['live','excluded','audit','calibration'].includes(state.view)) state.view = 'all'; render(); },
      'pin-first':() => { state.pinnedFirst = !state.pinnedFirst; render(); },
      'export-csv':exportCSV, jump:openPalette,
    };
    for (const [id,fn] of Object.entries(actions)) { const el = document.getElementById(id); if (el) el.onclick = fn; }
  }
  app.addEventListener('click',e => {
    const b = e.target.closest('button,a'); if (!b) return;
    if (b.matches('a') && (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)) return;
    if (b.dataset.view) { e.preventDefault(); go(b.dataset.view); }
    else if (b.dataset.open) { e.preventDefault(); go('detail',b.dataset.open); }
    else if (b.dataset.pin) {
      const slug = b.dataset.pin; if (state.pins.has(slug)) state.pins.delete(slug); else state.pins.add(slug);
      try { localStorage.setItem('meridian-pins',JSON.stringify([...state.pins])); } catch (_) {}
      refreshSelection();
    } else if (b.dataset.compare) toggleCompare(b.dataset.compare);
    else if (b.id === 'clear-compare') { state.compare = []; refreshSelection(); }
    else if (b.closest('th[data-sort]')) {
      const key = b.closest('th').dataset.sort;
      state.direction = state.sort === key ? state.direction === 'asc' ? 'desc' : 'asc' : key === 'name' || key === 'rank' ? 'asc' : 'desc';
      state.sort = key; renderLedger();
    }
  });
  const palette = document.createElement('dialog'); palette.id = 'palette'; palette.setAttribute('aria-label','Jump to a protocol or action');
  palette.innerHTML = '<div class="palette-head"><label for="palette-search">JUMP / PROTOCOLS & ACTIONS</label><button id="palette-close" aria-label="Close command palette">Esc ×</button></div><input id="palette-search" type="search" role="combobox" aria-controls="palette-results" aria-expanded="true" aria-autocomplete="list" placeholder="Search 178 protocols or an action…" autocomplete="off"><div id="palette-results" role="listbox" aria-label="Matching protocols and actions"></div><p>↑ ↓ navigate · Enter open · Esc close</p>';
  document.body.appendChild(palette);
  const paletteSearch = palette.querySelector('input'), paletteResults = document.getElementById('palette-results');
  let matches = [], active = 0, returnFocus = null;
  const commands = [
    {label:'Switch to Early Radar',meta:'Lane / 138 protocols',run:() => go('early')},
    {label:'Open Calibration & Compare',meta:'128 LOO points / decision desk',run:() => go('calibration')},
    {label:'Open Model Audit',meta:'Two stages / held-out term gates',run:() => go('audit')},
    {label:'Export Filtered CSV',meta:'Offline / current sorted rows',run:exportCSV},
    {label:'Reset Filters',meta:'Restore baseline scenario',run:reset},
  ];
  function paletteList() {
    const needle = paletteSearch.value.trim().toLowerCase();
    matches = commands.concat(D.rows.map(r => ({label:r.name,meta:`#${r.rank} · ${r.lane} · ${r.category}`,search:r.slug,run:() => go('detail',r.slug)}))).filter(x => `${x.label} ${x.meta} ${x.search || ''}`.toLowerCase().includes(needle)).slice(0,10);
    active = Math.max(0,Math.min(active,matches.length-1));
    paletteResults.innerHTML = matches.map((x,i) => `<button id="jump-${i}" role="option" aria-selected="${i === active}" data-index="${i}"><strong>${esc(x.label)}</strong><span>${esc(x.meta)}</span></button>`).join('') || '<p class="empty">No protocol or action matches.</p>';
    if (matches.length) paletteSearch.setAttribute('aria-activedescendant',`jump-${active}`); else paletteSearch.removeAttribute('aria-activedescendant');
  }
  function closePalette() { palette.close(); if (returnFocus?.isConnected) returnFocus.focus(); }
  function choose(i) { const choice = matches[i]; if (choice) { closePalette(); choice.run(); } }
  function openPalette() { returnFocus = document.activeElement; paletteSearch.value = ''; active = 0; paletteList(); if (!palette.open) palette.showModal(); paletteSearch.focus(); }
  paletteSearch.oninput = () => { active = 0; paletteList(); };
  palette.querySelector('#palette-close').onclick = closePalette;
  palette.addEventListener('cancel',e => { e.preventDefault(); closePalette(); });
  paletteResults.onclick = e => { const b = e.target.closest('[data-index]'); if (b) choose(Number(b.dataset.index)); };
  palette.addEventListener('keydown',e => {
    if (e.key === 'Escape') { e.preventDefault(); closePalette(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (matches.length) active = (active + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length; paletteList(); palette.querySelector('[aria-selected="true"]')?.scrollIntoView({block:'nearest'}); }
    if (e.key === 'Enter' && e.target === paletteSearch) { e.preventDefault(); choose(active); }
  });
  document.addEventListener('keydown',e => {
    const typing = e.target.closest('input,textarea,select,[contenteditable="true"]');
    if (((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing && !e.altKey && !e.metaKey && !e.ctrlKey)) { e.preventDefault(); if (palette.open) closePalette(); else openPalette(); }
  });
  window.addEventListener('resize',fitLedger);
  window.Meridian = { scenario, currentRows, state, render, usd, compact, csvText, exportCSV };
  render();
})();
