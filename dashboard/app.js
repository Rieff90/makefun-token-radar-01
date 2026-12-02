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
  const state = { view: query.get('view') || 'all', audit: query.get('audit') === '1', slug: query.get('slug'), search: '', category: '', chain: '', sort: 'value', capital: queryNumber('capital', 2500, 1, 10000000), multiplier: queryNumber('multiplier', 1, 0, 2), days: queryNumber('days', 90, 1, 730), page: 0 };
  const viewUrl = (view, slug) => {
    const params = new URLSearchParams({ view, capital: String(state.capital), multiplier: String(state.multiplier), days: String(state.days) });
    if (slug) params.set('slug', slug);
    return '?' + params.toString();
  };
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
  function currentRows() {
    let rows = state.view === 'live' ? D.lanes.live : state.view === 'excluded' ? D.lanes.excluded : D.rows;
    if (state.view === 'watchlist' || state.view === 'early') rows = rows.filter(r => r.lane === state.view);
    const needle = state.search.toLowerCase();
    rows = rows.filter(r => (!needle || `${r.name} ${r.slug} ${r.category}`.toLowerCase().includes(needle)) && (!state.category || r.category === state.category) && (!state.chain || r.chains.includes(state.chain)));
    return [...rows].sort((a, b) => {
      if (state.sort === 'name') return a.name.localeCompare(b.name, 'en') || a.slug.localeCompare(b.slug, 'en');
      if (state.sort === 'tvl') return b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug, 'en');
      if (state.sort === 'net') return (b.farm ? scenario(b).hourly : -Infinity) - (a.farm ? scenario(a).hourly : -Infinity) || a.slug.localeCompare(b.slug, 'en');
      return (b.implied_value_usd ?? b.mcap_usd ?? 0) - (a.implied_value_usd ?? a.mcap_usd ?? 0) || a.slug.localeCompare(b.slug, 'en');
    });
  }
  function boardTable(rows) {
    const ranked = !['live', 'excluded'].includes(state.view);
    const header = ranked ? '<th>#</th><th>Protocol / sector</th><th class="right">TVL</th><th class="right">Conditional value</th><th class="right">Propensity¹</th><th class="right">Implied value</th><th class="right">Scenario net / hr</th><th class="right">Farm verdict</th>' : '<th>Protocol / sector</th><th>Chains</th><th class="right">TVL</th><th class="right">Token market cap</th><th>Status / reason</th>';
    const body = rows.map(r => {
      if (!ranked) return `<tr data-slug="${esc(r.slug)}"><td class="protocol">${esc(r.name)}<small>${esc(r.category ?? 'Unknown')} · ${esc(r.symbol || 'no ticker')}</small></td><td>${esc(r.chains.slice(0, 3).join(', ') || 'Unknown')}${r.chains.length > 3 ? ` +${r.chains.length - 3}` : ''}</td><td class="right num">${compact(r.tvl_usd)}</td><td class="right num">${r.mcap_usd > 0 ? compact(r.mcap_usd) : 'unpriced'}</td><td>${esc(r.reason || 'Token evidence in snapshot')}</td></tr>`;
      const s = scenario(r);
      return `<tr data-slug="${esc(r.slug)}"><td class="num row-rank">${String(r.rank).padStart(2, '0')}</td><td class="protocol"><a href="${esc(viewUrl('detail', r.slug))}">${esc(r.name)} ↗</a><small>${esc(r.category || 'Unknown')} · ${esc(r.farm.chain)} · ${r.lane === 'early' ? 'EARLY' : 'WATCHLIST'}</small></td><td class="right num">${compact(r.tvl_usd)}</td><td class="right num">${compact(r.conditional_value_usd)}</td><td class="right num">${pct(s.odds)}</td><td class="right num value">${compact(s.value)}</td><td class="right num ${sign(s.hourly)}">${usd(s.hourly)}</td><td class="right">${pill(s.verdict)}</td></tr>`;
    }).join('');
    return `<div class="table-wrap"><table aria-label="${esc(state.view)} protocol ledger"><thead><tr>${header}</tr></thead><tbody>${body || `<tr><td colspan="8" class="empty">No protocols match these filters.</td></tr>`}</tbody></table></div>`;
  }
  function board() {
    const early = state.view === 'early', audit = state.view === 'audit';
    const count = D.rows.filter(r => scenario(r).verdict === 'HIGH CONVICTION').length;
    const tabs = [['all', 'Ranked radar', I.ranked], ['watchlist', 'Watchlist', I.watchlist], ['early', 'Early radar', I.early], ['live', 'Live tokens', I.live], ['excluded', 'Excluded', I.excluded], ['audit', 'Model audit', '2']];
    const categories = [...new Set(D.rows.concat(D.lanes.live, D.lanes.excluded).map(r => r.category).filter(Boolean))].sort();
    const chains = [...new Set(D.rows.concat(D.lanes.live, D.lanes.excluded).flatMap(r => r.chains))].sort();
    app.innerHTML = intro(early ? 'Early signals. Same standard.' : audit ? 'Every extra feature has to earn it.' : 'Find the launch. Price the uncertainty.', early ? 'Below $50M TVL. The same strict token and structural filters as the core watchlist.' : 'A complete pre-token ledger, calibrated to live peers. Value × token propensity, with costed participation plans.', '178 ranked subjects · 128 priced peers<br>Two model stages · every assumption visible') +
      (!early && !audit ? `<section class="kpis"><div class="kpi"><small>Pre-token universe</small><strong>${I.ranked}</strong><span>${I.watchlist} watchlist + ${I.early} early-stage</span></div><div class="kpi"><small>Value model / LOO</small><strong>×${fix(V.cv.med_mult, 2)}</strong><span>Median miss vs starter ×${fix(V.starter.cv.med_mult, 2)}</span></div><div class="kpi"><small>Token propensity / 10-fold</small><strong>${fix(O.cv.auc)}</strong><span>AUC · listing-date holdout ${fix(O.wf.auc)}</span></div><div class="kpi accent"><small>Scenario conviction</small><strong id="conviction-count">${count}</strong><span>Net ≥ $25 and ≥ $15 per hour</span></div></section>` : '') +
      `<section class="toolbar"><nav class="tabs" aria-label="Research lanes">${tabs.map(([key, label, n]) => `<button class="tab ${state.view === key ? 'active' : ''}" data-view="${key}" aria-pressed="${state.view === key}">${label}<span>${n}</span></button>`).join('')}</nav>${!audit ? `<div class="controls"><label>Find a protocol<input id="search" type="search" placeholder="Name, slug or category" value="${esc(state.search)}"></label><label>Category<select id="category"><option value="">All sectors</option>${categories.map(c => `<option${state.category === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label><label>Chain<select id="chain"><option value="">All chains</option>${chains.map(c => `<option${state.chain === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label><label>Sort by<select id="sort"><option value="value">Implied value ↓</option><option value="tvl">TVL ↓</option><option value="net">Net per hour ↓</option><option value="name">Name A–Z</option></select></label><button id="reset">Reset</button><button id="audit-toggle" aria-pressed="${state.audit}">${state.audit ? 'Hide' : 'Show'} model audit</button></div>${sandbox()}` : ''}</section>` +
      (early ? `<div class="filter-banner"><strong>EARLY RADAR / ${I.early} of ${I.ranked} ranked protocols</strong><span>TVL below ${compact(D.floor_usd)} · no token evidence · structural filters passed</span></div>` : '') +
      (audit || state.audit ? auditPanels(audit) : '') +
      (!audit ? `<div class="section-top"><h2>${state.view === 'live' ? 'Live-token reference ledger' : state.view === 'excluded' ? 'Excluded, with a reason' : early ? 'Below the floor, inside the radar' : 'The ranked opportunity ledger'}</h2><span id="row-count"></span></div><div id="ledger"></div><div id="pagination" class="pager"></div><p class="reference-note">¹ Cross-sectional token propensity is used as a scenario weight. It is not a calibrated probability of a future launch. Ranking is fixed at baseline; scenario controls update values and net costs.</p>` : `<div class="notice">This is a listing-date holdout on one frozen snapshot. It does not simulate information available in the past. Feature selection reuses the held-out splits; reported metrics are not a nested-CV performance estimate.</div>`) + limits();
    bindCommon();
    document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => { state.view = b.dataset.view; state.page = 0; state.search = ''; state.category = ''; state.chain = ''; if (state.view === 'early') state.audit = true; board(); }));
    if (audit) return;
    document.getElementById('sort').value = state.sort;
    for (const key of ['search', 'category', 'chain', 'sort']) document.getElementById(key).addEventListener(key === 'search' ? 'input' : 'change', e => { state[key] = e.target.value; state.page = 0; renderLedger(); });
    document.getElementById('reset').addEventListener('click', () => { state.search = ''; state.category = ''; state.chain = ''; state.sort = 'value'; state.capital = 2500; state.multiplier = 1; state.days = 90; state.page = 0; board(); });
    document.getElementById('audit-toggle').addEventListener('click', () => { state.audit = !state.audit; board(); });
    renderLedger();
  }
  function renderLedger() {
    const rows = currentRows(), size = 10, pages = Math.max(1, Math.ceil(rows.length / size));
    state.page = Math.min(state.page, pages - 1);
    document.getElementById('ledger').innerHTML = boardTable(rows.slice(state.page * size, (state.page + 1) * size));
    document.getElementById('row-count').textContent = `${rows.length} matching · page ${state.page + 1}/${pages}`;
    document.getElementById('pagination').innerHTML = `<span>${rows.length ? state.page * size + 1 : 0}–${Math.min((state.page + 1) * size, rows.length)} of ${rows.length} subjects · baseline ranks retained</span><span><button id="prev" class="small-btn" ${state.page ? '' : 'disabled'}>← Previous</button><button id="next" class="small-btn" ${state.page < pages - 1 ? '' : 'disabled'}>Next →</button></span>`;
    document.getElementById('prev').onclick = () => { state.page--; renderLedger(); };
    document.getElementById('next').onclick = () => { state.page++; renderLedger(); };
    const count = document.getElementById('conviction-count');
    if (count) count.textContent = D.rows.filter(r => scenario(r).verdict === 'HIGH CONVICTION').length;
  }
  function detail() {
    const r = D.rows.find(r => r.slug === state.slug) || (!state.slug ? D.rows[0] : null);
    if (!r) { app.innerHTML = `<a class="back" href="${esc(viewUrl('all'))}">← BACK TO RADAR</a><p class="empty">Protocol not in the ranked pre-token universe.</p>`; return; }
    const s = scenario(r), f = r.farm;
    app.innerHTML = `<a class="back" href="${esc(viewUrl('all'))}">← BACK TO RANKED RADAR</a><section class="intro detail-intro"><div><p class="eyebrow">Protocol dossier / #${r.rank} · ${esc(r.lane)}</p><h1>${esc(r.name)} <span class="tiny">${pill(s.verdict)}</span></h1><p>${esc(r.category)} · ${esc(f.chain)} · TVL ${compact(r.tvl_usd)} · ${r.age_days === null ? 'Listing date unavailable' : `${r.age_days} days tracked`}</p></div><div class="intro-note">Three nearest priced peers · nine-step participation plan<br>Capital ${usd(state.capital, 0)} · ${state.days} days · 18 tx / 110 min</div></section><section class="formula"><div><div class="label">Conditional token value × propensity = scenario-weighted implied value</div><div class="equation">${compact(r.conditional_value_usd)} × ${pct(s.odds)} = <span data-implied="${s.value}">${compact(s.value)}</span></div><small>Conditional 50% empirical residual band: ${compact(r.value_low_usd)}–${compact(r.value_high_usd)} · wide uncertainty is part of the model.</small></div><div><div class="label">Scenario net per hour</div><div class="result ${s.hourly < 0 ? 'negative' : ''}">${usd(s.hourly)}</div><small>After modeled costs / 110 active minutes</small></div></section><section class="waterfall" aria-label="Gross to net scenario waterfall"><div><small>Gross scenario EV</small><strong>${usd(s.gross)}</strong><span>${pct(f.pool_pct)} pool × capital / TVL</span></div><div><small>− Gas</small><strong>${usd(-f.gas)}</strong><span>18 tx on ${esc(f.chain)}</span></div><div><small>− Swap / bridge</small><strong>${usd(-s.slip)}</strong><span>${f.chain === 'Ethereum' ? '0.22%' : '0.32%'} of capital</span></div><div><small>− Opportunity cost</small><strong>${usd(-s.opp)}</strong><span>1.5% annual spread × ${state.days}d</span></div><div><small>= Net scenario EV</small><strong class="${sign(s.net)}">${usd(s.net)}</strong><span>Hypothetical allocation, no guarantee</span></div><div><small>Decision at baseline</small><strong class="${sign(s.hourly)}">${usd(s.hourly)}/h</strong><span>${esc(s.verdict)}</span></div></section><section class="detail-grid"><article class="panel"><div class="panel-header"><div><p class="eyebrow">Participation / costed checklist</p><h2>Nine steps. Every cost counted.</h2></div><span class="sub">18 tx · 110 min</span></div><table class="plan-table"><thead><tr><th>Day</th><th>Action / verify before execution</th><th class="right">Tx</th><th class="right">Gas</th><th class="right">Min</th></tr></thead><tbody>${f.steps.map(step => `<tr><td class="num">${Math.max(1, Math.round(step.day * state.days / 90))}</td><td class="action">${esc(step.action)}</td><td class="right num">${step.tx}</td><td class="right num">${usd(step.gas)}</td><td class="right num">${step.minutes}</td></tr>`).join('')}</tbody></table><p class="audit-foot">Category checklist only. Verify official deployment, eligibility, access restrictions and exit liquidity first. No sybil activity, manufactured volume or leverage required.</p></article><aside class="panel"><p class="eyebrow">Valuation context / descriptive peers</p><h2>The nearest live-token neighbors.</h2><p class="reference-note">Distance = |Δ log TVL| + category mismatch 1.25 + 0.15 |Δ log age|. These peers also appear in model training.</p><table class="peer-table"><thead><tr><th>Priced protocol</th><th class="right">TVL</th><th class="right">Mkt cap</th><th class="right">Dist.</th></tr></thead><tbody>${r.peers.map(p => `<tr><td><strong>${esc(p.name)}</strong><br><span class="muted">${esc(p.category)}</span></td><td class="right num">${compact(p.tvl_usd)}</td><td class="right num">${compact(p.mcap_usd)}</td><td class="right num">${fix(p.distance, 2)}</td></tr>`).join('')}</tbody></table><div class="provenance"><p class="eyebrow">Model provenance</p><p><strong>Conditional value:</strong> log-ridge λ5 · ${V.training_count} priced peers · LOO ×${fix(V.cv.med_mult, 2)} · newer-listing holdout ×${fix(V.wf.med_mult, 2)}.</p><p><strong>Token propensity:</strong> ridge logistic + category EB · ${O.training_count} labels · 10F AUC ${fix(O.cv.auc)} / holdout ${fix(O.wf.auc)}.</p><p><strong>Kept terms:</strong> value = ${esc(V.terms.join(', '))}; propensity = ${esc(O.terms.join(', '))}. Noise rejected in both.</p><p class="caution">Snapshot propensity ≠ future launch probability. Pool size, eligibility and proportional allocation are assumptions. A negative scenario is a reason to stop.</p></div></aside></section>${sandbox(true)}${limits()}`;
    bindCommon();
  }
  function bindCommon() {
    for (const key of ['capital', 'multiplier', 'days']) {
      const input = document.getElementById(key);
      if (!input) continue;
      input.addEventListener('change', () => {
        const value = Number(input.value);
        if (!Number.isFinite(value) || value < Number(input.min) || value > Number(input.max)) { input.value = state[key]; return; }
        state[key] = value;
        if (state.view === 'detail') detail(); else { document.getElementById('multiplier-value').textContent = state.multiplier.toFixed(2); renderLedger(); }
      });
    }
  }
  window.Meridian = { scenario, currentRows, state, render: () => state.view === 'detail' ? detail() : board(), usd, compact };
  if (state.view === 'detail') detail(); else board();
})();
