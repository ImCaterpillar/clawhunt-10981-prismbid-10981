/**
 * PrismBid 棱镜投放 — 主应用与交互状态管理
 */
(function () {
  'use strict';

  const DATA = window.PRISM_DATA;
  const PA = window.PrismAttribution;
  const PC = window.PrismCharts;

  const END_DATE = DATA.meta.end_date; // 2026-12-16
  const START_DATE = DATA.meta.start_date; // 2026-11-17

  const state = {
    tab: 'overview',
    dateStart: START_DATE,
    dateEnd: END_DATE,
    daysPreset: 30,
    channels: DATA.channels.map(c => c.id),
    search: '',
    model: 'last_click',
    halfLife: 72,
    posFirst: 40,
    posLast: 40,
    includeViews: true,
    metricMode: 'spend_revenue',
    gran: 'day',
    sortKey: 'spend',
    sortDir: -1,
    creativeFilter: 'all',
    budgetRatios: {},
    budgetLock: true,
    budgetSelectedCurve: null,
    selectedDrawerCampaign: null,
    selectedModalCreative: null
  };

  DATA.budget_curves.curves.forEach(c => { state.budgetRatios[c.channel_id] = 0; });

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function addDays(iso, delta) {
    const d = new Date(iso + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + delta);
    return d.toISOString().slice(0, 10);
  }

  let toastTimer = null;
  function showToast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  }

  // ========== 渠道 Chips ==========
  function renderChannelChips() {
    const wrap = $('#channel-chips');
    wrap.innerHTML = '';
    DATA.channels.forEach(function (c) {
      const active = state.channels.indexOf(c.id) >= 0;
      const btn = document.createElement('button');
      btn.className = 'channel-chip' + (active ? '' : ' inactive');
      btn.style.setProperty('--chip-color', c.color);
      btn.setAttribute('data-channel', c.id);
      btn.setAttribute('data-testid', 'chip-' + c.id);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.innerHTML = '<span class="chip-dot"></span><span>' + c.short + '</span>';
      btn.addEventListener('click', function () { toggleChannel(c.id); });
      wrap.appendChild(btn);
    });
  }

  function toggleChannel(cid) {
    const idx = state.channels.indexOf(cid);
    if (idx >= 0) {
      if (state.channels.length <= 1) {
        // 至少保留 1 个渠道：尝试恢复全选并提示
        state.channels = DATA.channels.map(c => c.id);
        showToast('已至少保留一个渠道（自动恢复全渠道，可继续调整）');
      } else {
        state.channels.splice(idx, 1);
      }
    } else {
      // 按原顺序插入
      state.channels = DATA.channels.filter(c => state.channels.indexOf(c.id) >= 0 || c.id === cid).map(c => c.id);
    }
    renderChannelChips();
    renderAll();
  }

  // ========== 日期筛选 ==========
  function applyPreset(days) {
    state.daysPreset = days;
    state.dateEnd = END_DATE;
    state.dateStart = addDays(END_DATE, -(days - 1));
    $('#date-start').value = state.dateStart;
    $('#date-end').value = state.dateEnd;
    syncPresetButtons();
    renderAll();
  }

  function syncPresetButtons() {
    $$('.date-preset').forEach(function (b) {
      b.classList.toggle('active', Number(b.getAttribute('data-days')) === state.daysPreset);
    });
  }

  function applyCustomDates() {
    let s = $('#date-start').value || START_DATE;
    let e = $('#date-end').value || END_DATE;
    if (s < START_DATE) s = START_DATE;
    if (e > END_DATE) e = END_DATE;
    if (s > e) { const tmp = s; s = e; e = tmp; }
    state.dateStart = s;
    state.dateEnd = e;
    state.daysPreset = null;
    $('#date-start').value = s;
    $('#date-end').value = e;
    syncPresetButtons();
    renderAll();
  }

  // ========== 视图 Tab ==========
  function switchTab(tab) {
    state.tab = tab;
    $$('.nav-tab').forEach(b => b.classList.toggle('active', b.getAttribute('data-tab') === tab));
    $$('.view').forEach(function (v) {
      const active = v.id === 'view-' + tab;
      v.classList.toggle('active', active);
      v.hidden = !active;
    });
    renderAll();
  }

  // ========== 归因模型 ==========
  function setModel(model) {
    state.model = model;
    $('#model-select').value = model;
    $$('.model-card').forEach(c => c.classList.toggle('active', c.getAttribute('data-model') === model));
    $('#time-decay-panel').classList.toggle('param-highlight', model === 'time_decay');
    $('#position-panel').classList.toggle('param-highlight', model === 'position_based');
    $('#model-formula').innerHTML = PA.FORMULAS[model] || '';
    renderAll();
  }

  // ========== 总览渲染 ==========
  function getOverview() {
    return PA.computeOverview(state, DATA, {
      halfLife: state.halfLife,
      posFirst: state.posFirst,
      posLast: state.posLast,
      includeViews: state.includeViews
    });
  }

  function renderOverview(ov) {
    // KPI 1: Spend
    const spendValEl = $('#kpi-spend .kpi-value');
    spendValEl.textContent = PC.fmtMoney(ov.spend);
    spendValEl.setAttribute('data-value', ov.spend.toFixed(2));
    const deltaEl = $('#kpi-spend .kpi-delta');
    deltaEl.className = 'kpi-delta ' + (ov.spendDeltaPct >= 0 ? 'up' : 'down');
    deltaEl.textContent = (ov.spendDeltaPct >= 0 ? '+' : '') + ov.spendDeltaPct.toFixed(1) + '%';
    $('#spark-spend').innerHTML = PC.sparkline(ov.dailySeries.map(d => d.spend), '#22D3EE');

    // KPI 2: Revenue
    const revEl = $('#kpi-revenue .kpi-value');
    revEl.textContent = PC.fmtMoney(ov.attrRevenue);
    revEl.setAttribute('data-value', ov.attrRevenue.toFixed(2));
    $('#kpi-revenue .kpi-sub-model').textContent = PA.MODEL_NAMES[state.model] + ' · ' + state.dateStart.slice(5) + '~' + state.dateEnd.slice(5);
    $('#spark-revenue').innerHTML = PC.sparkline(ov.dailySeries.map(d => d.revenue), '#A78BFA');

    // KPI 3: ROAS
    const roasEl = $('#kpi-roas .kpi-value');
    roasEl.textContent = ov.roas.toFixed(2);
    roasEl.setAttribute('data-value', ov.roas.toFixed(4));
    $('#kpi-roas .kpi-platform').textContent = '平台自报 ROAS ' + ov.platformRoas.toFixed(2);
    $('#kpi-inflation').textContent = '溢价 +' + ov.inflationPct.toFixed(1) + '%';
    $('#spark-roas').innerHTML = PC.sparkline(ov.dailySeries.map(d => d.roas), '#34D399');

    // KPI 4: Conversions & CPA
    const convEl = $('#kpi-cpa .kpi-value');
    convEl.textContent = ov.validOrders.toLocaleString('en-US');
    convEl.setAttribute('data-value', String(ov.validOrders));
    $('#kpi-cpa .kpi-cpa-val').textContent = 'CPA ' + PC.fmtMoney(ov.cpa);
    $('#kpi-ctr').textContent = 'CTR ' + (ov.ctr * 100).toFixed(2) + '%';
    $('#spark-conv').innerHTML = PC.sparkline(ov.dailySeries.map(d => d.conversions || 0), '#FB7185');

    // Trend chart
    $('#legend-line').innerHTML = state.metricMode === 'roas'
      ? '<i class="dot line-dot"></i>归因 ROAS (右轴)'
      : '<i class="dot line-dot"></i>归因收入 (右轴)';
    PC.renderTrend($('#trend-svg'), $('#chart-tooltip'), ov.dailySeries, state.metricMode, state.gran);

    // Donut
    const spendByCh = {};
    DATA.daily.forEach(function (d) {
      if (d.date >= state.dateStart && d.date <= state.dateEnd && state.channels.indexOf(d.channel_id) >= 0) {
        spendByCh[d.channel_id] = (spendByCh[d.channel_id] || 0) + d.spend;
      }
    });
    const donutRows = ov.attr.rows.map(r => Object.assign({}, r, { spend: spendByCh[r.channelId] || 0 }));
    const donutSvg = $('#donut-svg');
    donutSvg.__onChannelClick = function (cid) {
      toggleChannel(cid);
      showToast('渠道筛选已切换');
    };
    PC.renderDonut(donutSvg, $('#donut-legend'), donutRows, $('#donut-center-label'), $('#donut-center-value'), state.channels.length === 1 ? state.channels[0] : null);

    renderTable(ov);
  }

  function renderTable(ov) {
    const tbody = $('#campaign-tbody');
    tbody.innerHTML = '';
    const rows = ov.campaigns.slice().sort(function (a, b) {
      const k = state.sortKey;
      let va, vb;
      if (k === 'name') { va = a.campaign_name; vb = b.campaign_name; return va.localeCompare(vb, 'zh-CN') * state.sortDir; }
      va = a[k]; vb = b[k];
      return (va - vb) * state.sortDir;
    });
    $$('#campaign-table th.sortable').forEach(function (th) {
      const arrow = $('.sort-arrow', th);
      arrow.textContent = th.getAttribute('data-sort') === state.sortKey ? (state.sortDir === 1 ? '↑' : '↓') : '';
    });
    $('#table-count').textContent = '共 ' + rows.length + ' 个计划 · 模型：' + PA.MODEL_NAMES[state.model];

    rows.forEach(function (m) {
      const tr = document.createElement('tr');
      tr.setAttribute('data-campaign', m.campaign_id);
      tr.setAttribute('data-testid', 'row-' + m.campaign_id);
      const ch = DATA.channels.find(c => c.id === m.channel_id);
      const roasCls = m.roas >= 2.4 ? 'roas-high' : m.roas >= 1.8 ? 'roas-mid' : 'roas-low';
      tr.innerHTML =
        '<td class="campaign-name-cell">' + PC.escapeXml(m.campaign_name) + '<span class="campaign-obj">' + m.objective + '</span></td>' +
        '<td><span class="channel-badge" style="color:' + ch.color + '">' + ch.name + '</span></td>' +
        '<td class="num" data-field="spend" data-value="' + m.spend.toFixed(2) + '">' + PC.fmtMoney(m.spend) + '</td>' +
        '<td class="num" data-field="revenue" data-value="' + m.revenue.toFixed(2) + '">' + PC.fmtMoney(m.revenue) + '</td>' +
        '<td class="num"><span class="roas-pill ' + roasCls + '" data-field="roas" data-value="' + m.roas.toFixed(4) + '">' + m.roas.toFixed(2) + '</span></td>' +
        '<td class="num" data-field="cpa" data-value="' + m.cpa.toFixed(2) + '">' + PC.fmtMoney(m.cpa) + '</td>' +
        '<td class="num" data-field="ctr" data-value="' + m.ctr.toFixed(5) + '">' + (m.ctr * 100).toFixed(2) + '%</td>' +
        '<td>' + PC.sparkline(m.days.map(d => d.spend), ch.color, 96, 28) + '</td>';
      tr.addEventListener('click', function () { openCampaignDrawer(m.campaign_id); });
      tbody.appendChild(tr);
    });
  }

  // ========== 计划下钻抽屉 ==========
  function openCampaignDrawer(cid) {
    const ov = getOverview();
    const m = ov.campaigns.find(x => x.campaign_id === cid);
    if (!m) { showToast('当前筛选下未找到该计划'); return; }
    state.selectedDrawerCampaign = cid;
    $('#drawer-kicker').textContent = m.channel_name + ' · ' + m.objective;
    $('#drawer-title').textContent = m.campaign_name;
    const spendMax = Math.max.apply(null, m.days.map(d => d.spend)) || 1;
    const rowsHtml = m.days.slice(-10).reverse().map(function (d) {
      return '<tr><td>' + d.date + '</td><td>' + PC.fmtMoney(d.spend) + '</td><td>' + PC.fmtMoney(d.revenue) + '</td><td>' + (d.spend > 0 ? (d.revenue / d.spend).toFixed(2) : '--') + '</td></tr>';
    }).join('');

    $('#drawer-body').innerHTML =
      '<div class="dr-kpis">' +
        '<div class="dr-kpi"><span>筛选期消耗</span><b>' + PC.fmtMoney(m.spend) + '</b></div>' +
        '<div class="dr-kpi"><span>模型归因收入</span><b style="color:#A78BFA">' + PC.fmtMoney(m.revenue) + '</b></div>' +
        '<div class="dr-kpi"><span>模型 ROAS</span><b style="color:#34D399">' + m.roas.toFixed(2) + '</b></div>' +
        '<div class="dr-kpi"><span>CPA / CTR</span><b>' + PC.fmtMoney(m.cpa) + ' · ' + (m.ctr * 100).toFixed(2) + '%</b></div>' +
      '</div>' +
      '<div class="dr-section-title">日度消耗节奏（峰值 ' + PC.fmtMoney(spendMax) + '）</div>' +
      PC.sparkline(m.days.map(d => d.spend), '#22D3EE', 400, 64).replace('<svg ', '<svg style="width:100%;height:64px" ') +
      '<div class="dr-section-title">近期逐日明细（最近 10 个自然日）</div>' +
      '<table class="dr-table"><thead><tr><th>日期</th><th>消耗</th><th>基准收入</th><th>ROAS</th></tr></thead><tbody>' + rowsHtml + '</tbody></table>' +
      '<div class="formula-box" style="margin-top:14px">当前归因模型：<b>' + PA.MODEL_NAMES[state.model] + '</b>。计划归因收入已按该模型对旅程触点渠道分摊后聚合校准，全表合计与顶部 KPI 归因收入保持一致。</div>';

    $('#drawer-backdrop').hidden = false;
    $('#campaign-drawer').classList.add('open');
    $('#campaign-drawer').setAttribute('data-open', 'true');
  }

  function closeDrawer() {
    $('#drawer-backdrop').hidden = true;
    $('#campaign-drawer').classList.remove('open');
    $('#campaign-drawer').setAttribute('data-open', 'false');
    state.selectedDrawerCampaign = null;
  }

  // ========== 归因实验室视图 ==========
  function renderAttribution(ov) {
    const attr = ov.attr;
    $('#attr-total-revenue').textContent = PC.fmtMoney(attr.totalRevenue);
    $('#attr-valid-orders').textContent = attr.validOrders.toLocaleString('en-US');
    $('#inflation-badge').textContent = '+' + attr.inflationPct.toFixed(1) + '%';
    $('#attr-avg-touches').textContent = attr.avgTouches.toFixed(2);

    const barsWrap = $('#attr-bars');
    barsWrap.innerHTML = '';
    const maxVal = Math.max.apply(null, attr.rows.map(r => Math.max(r.revenue, r.platformRevenue))) || 1;
    attr.rows.forEach(function (r) {
      const row = document.createElement('div');
      row.className = 'attr-bar-row';
      row.setAttribute('data-channel', r.channelId);
      const platShare = r.platformRevenue > 0 ? (r.platformRevenue / r.revenue).toFixed(2) : '--';
      row.innerHTML =
        '<div class="attr-bar-name"><span class="dl-swatch" style="background:' + r.color + '"></span>' + r.channelName + '</div>' +
        '<div class="attr-track">' +
          '<div class="attr-bar-attr" style="width:' + (r.revenue / maxVal * 100).toFixed(1) + '%;background:' + r.color + '" title="模型归因收入 ' + Math.round(r.revenue).toLocaleString('en-US') + '"></div>' +
          '<div class="attr-bar-plat" style="width:' + (r.platformRevenue / maxVal * 100).toFixed(1) + '%;background:' + r.color + '" title="平台自报收入 ' + Math.round(r.platformRevenue).toLocaleString('en-US') + '"></div>' +
        '</div>' +
        '<div class="attr-bar-nums"><b>' + PC.fmtMoney(r.revenue, true) + '</b> / 自报 ' + platShare + 'x</div>';
      barsWrap.appendChild(row);
    });

    // 路径长度分布
    const dist = attr.pathLengthDist;
    const distTotal = Object.values(dist).reduce((a, b) => a + b, 0) || 1;
    const distWrap = $('#path-dist');
    distWrap.innerHTML = '';
    [1, 2, 3, 4, '5+'].forEach(function (k) {
      const c = dist[k] || 0;
      const row = document.createElement('div');
      row.className = 'path-row';
      row.setAttribute('data-len', String(k));
      row.innerHTML = '<span>' + (k === '5+' ? '5+ 触点' : k + ' 触点') + '</span><div class="path-track"><div class="path-fill" style="width:' + (c / distTotal * 100).toFixed(1) + '%"></div></div><span style="text-align:right;color:#E2E8F0;font-weight:600">' + (c / distTotal * 100).toFixed(1) + '%</span>';
      distWrap.appendChild(row);
    });

    // Top 路径
    const tpWrap = $('#top-paths');
    tpWrap.innerHTML = '';
    const chShortMap = {};
    DATA.channels.forEach(c => { chShortMap[c.id] = c.short; });
    attr.topPaths.forEach(function (p) {
      const item = document.createElement('div');
      item.className = 'top-path-item';
      const seqHtml = p.channels.map(id => '<span>' + (chShortMap[id] || id) + '</span>').join('<span class="tp-arrow">→</span>');
      item.innerHTML = '<div class="tp-seq">' + seqHtml + '</div><div class="tp-val">' + PC.fmtMoney(p.revenue, true) + '</div>';
      tpWrap.appendChild(item);
    });

    // 参数面板数值同步
    $('#halflife-val').textContent = state.halfLife + 'h';
    $('#pos-first-val').textContent = state.posFirst + '%';
    $('#pos-last-val').textContent = state.posLast + '%';
    $('#pos-mid-val').textContent = Math.max(0, 100 - state.posFirst - state.posLast) + '%';
    $('#time-decay-panel').style.opacity = state.model === 'time_decay' ? '1' : '0.85';
    $('#position-panel').style.opacity = state.model === 'position_based' ? '1' : '0.85';
  }

  // ========== 预算沙盘视图 ==========
  function renderBudget() {
    const bm = PA.budgetModel(DATA, state.budgetRatios);
    $('#budget-base-total').textContent = PC.fmtMoney(bm.baseTotal);
    $('#budget-new-total').textContent = PC.fmtMoney(bm.newTotal);
    $('#budget-delta-pct').textContent = (bm.deltaTotalPct >= 0 ? '+' : '') + bm.deltaTotalPct.toFixed(1) + '% vs 基准';
    $('#budget-pred-revenue').textContent = PC.fmtMoney(bm.predRevenue);
    $('#budget-pred-roas').textContent = bm.predRoas.toFixed(2) + ' (基准 ' + bm.baseRoas.toFixed(2) + ')';
    $('#budget-delta-rev').textContent = (bm.deltaRevenue >= 0 ? '+' : '') + PC.fmtMoney(bm.deltaRevenue);

    const lockWarn = $('#budget-warning');
    const lockStatus = $('#budget-lock-status');
    if (state.budgetLock) {
      const deviation = bm.newTotal - bm.baseTotal;
      if (Math.abs(deviation) <= bm.baseTotal * 0.0015) {
        lockWarn.hidden = true;
        lockStatus.textContent = '总预算守恒中';
        lockStatus.style.color = '#34D399';
      } else {
        lockWarn.hidden = false;
        lockWarn.textContent = '⚠ 预算提示：手动滑块调整后总预算与锁定基准偏差 ' + PC.fmtMoney(deviation) + '（建议点击「一键优化配比」自动重新配平，或关闭锁定允许扩张）。';
        lockStatus.textContent = '手动偏差待配平';
        lockStatus.style.color = '#FBBF24';
      }
    } else {
      lockWarn.hidden = false;
      lockWarn.textContent = '已关闭总预算锁定：当前允许总预算自由扩张（当前相对基准 ' + (bm.deltaTotalPct >= 0 ? '+' : '') + bm.deltaTotalPct.toFixed(1) + '%）。';
      lockStatus.textContent = '预算自由模式';
      lockStatus.style.color = '#FBBF24';
    }

    // 渠道滑块行（只在首次或重建时创建 DOM，输入过程中保留焦点）
    const wrap = $('#budget-sliders');
    if (wrap.children.length !== DATA.budget_curves.curves.length) {
      wrap.innerHTML = '';
      DATA.budget_curves.curves.forEach(function (c) {
        const row = document.createElement('div');
        row.className = 'bs-channel-row';
        row.setAttribute('data-channel', c.channel_id);
        row.innerHTML =
          '<div class="bs-head">' +
            '<div class="bs-ch-name"><span class="dl-swatch" style="background:' + c.color + '"></span><span>' + c.channel_name + '</span><span class="bs-ch-meta">边际指数 b=' + c.exponent + '</span></div>' +
            '<div class="bs-ch-meta">预测 ROAS <b class="bs-roas-val" style="color:' + c.color + '"></b></div>' +
          '</div>' +
          '<div class="bs-sliders-wrap">' +
            '<input type="range" class="budget-slider" data-channel="' + c.channel_id + '" data-testid="budget-slider-' + c.channel_id + '" min="-50" max="50" step="1" value="0" />' +
            '<span class="bs-pct"></span>' +
            '<span class="bs-amt"></span>' +
          '</div>';
        const slider = $('input[type="range"]', row);
        slider.addEventListener('input', function () {
          state.budgetRatios[c.channel_id] = Number(slider.value) / 100;
          updateBudgetSliderDisplays();
          updateBudgetNumbersOnly();
        });
        wrap.appendChild(row);
      });
    }
    updateBudgetSliderDisplays();
    PC.renderBudgetCurves($('#budget-curve-svg'), $('#curve-legend'), DATA.budget_curves.curves, state.budgetRatios, state.budgetSelectedCurve);
    $('#budget-curve-svg').__onCurveLegend = function (cid) {
      state.budgetSelectedCurve = state.budgetSelectedCurve === cid ? null : cid;
      PC.renderBudgetCurves($('#budget-curve-svg'), $('#curve-legend'), DATA.budget_curves.curves, state.budgetRatios, state.budgetSelectedCurve);
    };
  }

  function updateBudgetSliderDisplays() {
    $$('.bs-channel-row').forEach(function (row) {
      const cid = row.getAttribute('data-channel');
      const pct = Math.round((state.budgetRatios[cid] || 0) * 100);
      const slider = $('input[type="range"]', row);
      slider.value = String(pct);
      $('.bs-pct', row).textContent = (pct >= 0 ? '+' : '') + pct + '%';
      const curve = DATA.budget_curves.curves.find(c => c.channel_id === cid);
      $('.bs-amt', row).textContent = PC.fmtMoney(curve.x0 * (1 + pct / 100), true);
    });
  }

  function updateBudgetNumbersOnly() {
    const bm = PA.budgetModel(DATA, state.budgetRatios);
    $('#budget-base-total').textContent = PC.fmtMoney(bm.baseTotal);
    $('#budget-new-total').textContent = PC.fmtMoney(bm.newTotal);
    $('#budget-delta-pct').textContent = (bm.deltaTotalPct >= 0 ? '+' : '') + bm.deltaTotalPct.toFixed(1) + '% vs 基准';
    $('#budget-pred-revenue').textContent = PC.fmtMoney(bm.predRevenue);
    $('#budget-pred-roas').textContent = bm.predRoas.toFixed(2) + ' (基准 ' + bm.baseRoas.toFixed(2) + ')';
    $('#budget-delta-rev').textContent = (bm.deltaRevenue >= 0 ? '+' : '') + PC.fmtMoney(bm.deltaRevenue);
    $$('.bs-channel-row').forEach(function (row) {
      const cid = row.getAttribute('data-channel');
      const item = bm.items.find(x => x.channel_id === cid);
      $('.bs-roas-val', row).textContent = item.predRoas.toFixed(2);
    });
    // 预算守恒提示实时刷新
    const lockWarn = $('#budget-warning');
    const lockStatus = $('#budget-lock-status');
    if (state.budgetLock) {
      const dev = bm.newTotal - bm.baseTotal;
      if (Math.abs(dev) <= bm.baseTotal * 0.0015) {
        lockWarn.hidden = true;
        lockStatus.textContent = '总预算守恒中';
        lockStatus.style.color = '#34D399';
      } else {
        lockWarn.hidden = false;
        lockWarn.textContent = '⚠ 预算提示：当前总预算较基准偏差 ' + PC.fmtMoney(dev) + '，可点击「一键优化配比」自动配平并最大化收入。';
        lockStatus.textContent = '手动偏差待配平';
        lockStatus.style.color = '#FBBF24';
      }
    } else {
      lockWarn.hidden = false;
      lockWarn.textContent = '已关闭总预算锁定：当前总预算相对基准 ' + (bm.deltaTotalPct >= 0 ? '+' : '') + bm.deltaTotalPct.toFixed(1) + '%（自由扩张模式）。';
    }
    PC.renderBudgetCurves($('#budget-curve-svg'), $('#curve-legend'), DATA.budget_curves.curves, state.budgetRatios, state.budgetSelectedCurve);
  }

  function optimizeBudget() {
    const ratios = PA.optimizeBudgetRatios(DATA, 1);
    Object.keys(ratios).forEach(k => { state.budgetRatios[k] = ratios[k]; });
    renderBudget();
    const bm = PA.budgetModel(DATA, state.budgetRatios);
    showToast('已按等边际收益原则配平总预算，预测收入 ' + (bm.deltaRevenue >= 0 ? '+' : '') + PC.fmtMoney(bm.deltaRevenue));
  }

  function exportBudgetCSV() {
    const bm = PA.budgetModel(DATA, state.budgetRatios);
    const header = ['渠道ID', '渠道名称', '边际指数b', '基准月预算(元)', '调整比例(%)', '调整后预算(元)', '基准收入(元)', '预测收入(元)', '预测ROAS', '较基准收入增量(元)'];
    const lines = [header.join(',')];
    bm.items.forEach(function (it) {
      lines.push([
        it.channel_id,
        '"' + it.channel_name + '"',
        it.exponent,
        it.x0.toFixed(2),
        (it.ratio * 100).toFixed(1),
        it.newSpend.toFixed(2),
        it.baseRevenue.toFixed(2),
        it.predRevenue.toFixed(2),
        it.predRoas.toFixed(4),
        it.deltaRevenue.toFixed(2)
      ].join(','));
    });
    // 汇总行
    lines.push(['TOTAL', '"合计"', '', bm.baseTotal.toFixed(2), bm.deltaTotalPct.toFixed(2), bm.newTotal.toFixed(2), bm.baseRevenue.toFixed(2), bm.predRevenue.toFixed(2), bm.predRoas.toFixed(4), bm.deltaRevenue.toFixed(2)].join(','));
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'prismbid_budget_plan_' + state.dateStart + '_' + state.dateEnd + '.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 150);
    showToast('已导出 CSV 预算调度方案（' + bm.items.length + ' 个渠道）');
    return lines.join('\n');
  }

  // ========== 素材疲劳视图 ==========
  function renderCreative() {
    const chSet = new Set(state.channels);
    const search = (state.search || '').trim().toLowerCase();
    let list = DATA.creatives.filter(c => chSet.has(c.channel_id) && (!search || c.title.toLowerCase().indexOf(search) >= 0));
    const counts = { healthy: 0, warning: 0, fatigued: 0 };
    list.forEach(c => { counts[c.fatigue_level] = (counts[c.fatigue_level] || 0) + 1; });
    $('#cnt-healthy').textContent = counts.healthy;
    $('#cnt-warning').textContent = counts.warning;
    $('#cnt-fatigued').textContent = counts.fatigued;

    $$('.creative-filter').forEach(b => b.classList.toggle('active', b.getAttribute('data-filter') === state.creativeFilter));
    const filtered = state.creativeFilter === 'all' ? list : list.filter(c => c.fatigue_level === state.creativeFilter);

    PC.renderBubbleScatter($('#bubble-svg'), filtered, function (cid) { openCreativeModal(cid); });

    const cardsWrap = $('#creative-list');
    cardsWrap.innerHTML = '';
    filtered.forEach(function (c) {
      const card = document.createElement('div');
      card.className = 'creative-card';
      card.setAttribute('data-id', c.creative_id);
      card.setAttribute('data-level', c.fatigue_level);
      card.setAttribute('data-testid', 'creative-card-' + c.creative_id);
      const lvLabel = c.fatigue_level === 'healthy' ? '健康' : c.fatigue_level === 'warning' ? '预警' : '已疲劳';
      const decayColor = c.ctr_decay_pct <= -30 ? '#FB7185' : c.ctr_decay_pct <= -12 ? '#FBBF24' : '#34D399';
      card.innerHTML =
        '<div class="cc-top">' +
          '<div class="cc-thumb">' + PC.creativePosterSVG(c, false) + '</div>' +
          '<div class="cc-info">' +
            '<div class="cc-title" title="' + PC.escapeXml(c.title) + '">' + PC.escapeXml(c.title) + '</div>' +
            '<div class="cc-ch">' + c.channel_name + ' · ' + c.format + '</div>' +
            '<div style="margin-top:4px">' + PC.sparkline(c.daily.map(d => d.ctr), c.palette[0], 120, 22) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="cc-metrics">' +
          '<span>频次 <b style="color:#E2E8F0">' + c.avg_frequency_last3 + '</b></span>' +
          '<span class="cc-decay" style="color:' + decayColor + '">' + c.ctr_decay_pct.toFixed(1) + '%</span>' +
          '<span class="lv-badge lv-' + c.fatigue_level + '">' + lvLabel + '</span>' +
        '</div>';
      card.addEventListener('click', function () { openCreativeModal(c.creative_id); });
      cardsWrap.appendChild(card);
    });
  }

  function openCreativeModal(cid) {
    const c = DATA.creatives.find(x => x.creative_id === cid);
    if (!c) return;
    state.selectedModalCreative = cid;
    $('#modal-subtitle').textContent = c.channel_name + ' · ' + c.format + ' · 素材编号 ' + c.creative_id;
    $('#modal-title').textContent = c.title;
    $('#modal-poster').innerHTML = PC.creativePosterSVG(c, true);
    PC.renderModalTrend($('#modal-chart-svg'), c);

    let advice = '';
    if (c.fatigue_level === 'fatigued') {
      advice = '<b style="color:#FB7185">诊断：重度素材疲劳</b><br>14天 CTR 衰减 ' + c.ctr_decay_pct.toFixed(1) + '%，近3日频次已高达 ' + c.avg_frequency_last3 + '，人群重复触达过度、边际点击成本快速上升。建议 <b>48 小时内下线或降权 50%</b>，更换前 3 秒钩子与主视觉色调，保留爆量文案结构做 A/B 新素材承接。';
    } else if (c.fatigue_level === 'warning') {
      advice = '<b style="color:#FBBF24">诊断：疲劳预警期</b><br>14天 CTR 下滑 ' + c.ctr_decay_pct.toFixed(1) + '%，频次升至 ' + c.avg_frequency_last3 + '。建议 <b>未来 3~5 天内轮换新封面/开头帧</b>，适当拓宽相似人群包或收紧频控上限至 3.5 次/人，避免跌入重度疲劳区。';
    } else {
      advice = '<b style="color:#34D399">诊断：素材健康稳定</b><br>14天 CTR 波动仅 ' + c.ctr_decay_pct.toFixed(1) + '%，平均频次 ' + c.avg_frequency_last3 + ' 处于良性区间。可维持当前投放预算与人群定向，持续观察频次突破 4.5 后的斜率变化。';
    }
    $('#modal-advice').innerHTML = advice;
    $('#modal-metrics').innerHTML =
      '<div class="dr-kpi"><span>首日 CTR</span><b>' + (c.first_ctr * 100).toFixed(2) + '%</b></div>' +
      '<div class="dr-kpi"><span>末日 CTR</span><b>' + (c.last_ctr * 100).toFixed(2) + '%</b></div>' +
      '<div class="dr-kpi"><span>14天 CTR 衰减</span><b style="color:#FB7185">' + c.ctr_decay_pct.toFixed(2) + '%</b></div>' +
      '<div class="dr-kpi"><span>近3日平均频次</span><b style="color:#FBBF24">' + c.avg_frequency_last3 + '</b></div>';

    $('#creative-modal').hidden = false;
    $('#creative-modal').setAttribute('data-open', 'true');
  }

  function closeCreativeModal() {
    $('#creative-modal').hidden = true;
    $('#creative-modal').setAttribute('data-open', 'false');
    state.selectedModalCreative = null;
  }

  // ========== 全局渲染与重置 ==========
  function renderAll() {
    const ov = getOverview();
    renderOverview(ov);
    if (state.tab === 'attribution' || state.model !== 'last_click') renderAttribution(ov);
    renderAttribution(ov);
    renderBudget();
    renderCreative();
  }

  function resetFilters() {
    state.dateStart = START_DATE;
    state.dateEnd = END_DATE;
    state.daysPreset = 30;
    state.channels = DATA.channels.map(c => c.id);
    state.search = '';
    state.model = 'last_click';
    state.halfLife = 72;
    state.posFirst = 40;
    state.posLast = 40;
    state.includeViews = true;
    state.metricMode = 'spend_revenue';
    state.gran = 'day';
    state.sortKey = 'spend';
    state.sortDir = -1;
    state.creativeFilter = 'all';
    state.budgetRatios = {};
    DATA.budget_curves.curves.forEach(c => { state.budgetRatios[c.channel_id] = 0; });
    state.budgetLock = true;
    $('#date-start').value = START_DATE;
    $('#date-end').value = END_DATE;
    $('#search-input').value = '';
    $('#model-select').value = 'last_click';
    $('#halflife-slider').value = '72';
    $('#pos-first-slider').value = '40';
    $('#pos-last-slider').value = '40';
    $('#include-views-toggle').checked = true;
    $('#budget-lock-toggle').checked = true;
    $$('.metric-btn').forEach(b => b.classList.toggle('active', b.getAttribute('data-metric') === 'spend_revenue'));
    $$('.gran-btn').forEach(b => b.classList.toggle('active', b.getAttribute('data-gran') === 'day'));
    $$('.model-card').forEach(c => c.classList.toggle('active', c.getAttribute('data-model') === 'last_click'));
    $('#model-formula').innerHTML = PA.FORMULAS.last_click;
    syncPresetButtons();
    renderChannelChips();
    renderAll();
    showToast('已重置全部筛选条件与归因参数');
  }

  // ========== 事件绑定 ==========
  function bindEvents() {
    $$('.nav-tab').forEach(b => b.addEventListener('click', function () { switchTab(b.getAttribute('data-tab')); }));
    $$('.date-preset').forEach(b => b.addEventListener('click', function () { applyPreset(Number(b.getAttribute('data-days'))); }));
    $('#date-start').addEventListener('change', applyCustomDates);
    $('#date-end').addEventListener('change', applyCustomDates);

    let searchTimer = null;
    $('#search-input').addEventListener('input', function (e) {
      clearTimeout(searchTimer);
      const val = e.target.value;
      searchTimer = setTimeout(function () { state.search = val; renderAll(); }, 60);
    });
    $('#model-select').addEventListener('change', function (e) { setModel(e.target.value); });
    $('#reset-filters').addEventListener('click', resetFilters);

    $$('.metric-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        state.metricMode = b.getAttribute('data-metric');
        $$('.metric-btn').forEach(x => x.classList.toggle('active', x === b));
        renderOverview(getOverview());
      });
    });
    $$('.gran-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        state.gran = b.getAttribute('data-gran');
        $$('.gran-btn').forEach(x => x.classList.toggle('active', x === b));
        renderOverview(getOverview());
      });
    });
    $$('#campaign-table th.sortable').forEach(function (th) {
      th.addEventListener('click', function () {
        const key = th.getAttribute('data-sort');
        if (state.sortKey === key) state.sortDir = -state.sortDir;
        else { state.sortKey = key; state.sortDir = -1; }
        renderTable(getOverview());
      });
    });

    $$('.model-card').forEach(function (c) {
      c.addEventListener('click', function () { setModel(c.getAttribute('data-model')); });
    });
    $('#halflife-slider').addEventListener('input', function (e) {
      state.halfLife = Number(e.target.value);
      if (state.model !== 'time_decay') {
        // 调节半衰期时若当前非时间衰减模型，自动切至时间衰减使效果立即可见
        state.model = 'time_decay';
        $('#model-select').value = 'time_decay';
        $$('.model-card').forEach(c => c.classList.toggle('active', c.getAttribute('data-model') === 'time_decay'));
        $('#model-formula').innerHTML = PA.FORMULAS.time_decay;
      }
      renderAll();
    });
    $('#pos-first-slider').addEventListener('input', function (e) {
      state.posFirst = Math.min(Number(e.target.value), 90 - state.posLast);
      e.target.value = String(state.posFirst);
      if (state.model !== 'position_based') {
        state.model = 'position_based';
        $('#model-select').value = 'position_based';
        $$('.model-card').forEach(c => c.classList.toggle('active', c.getAttribute('data-model') === 'position_based'));
        $('#model-formula').innerHTML = PA.FORMULAS.position_based;
      }
      renderAll();
    });
    $('#pos-last-slider').addEventListener('input', function (e) {
      state.posLast = Math.min(Number(e.target.value), 90 - state.posFirst);
      e.target.value = String(state.posLast);
      if (state.model !== 'position_based') {
        state.model = 'position_based';
        $('#model-select').value = 'position_based';
        $$('.model-card').forEach(c => c.classList.toggle('active', c.getAttribute('data-model') === 'position_based'));
        $('#model-formula').innerHTML = PA.FORMULAS.position_based;
      }
      renderAll();
    });
    $('#include-views-toggle').addEventListener('change', function (e) {
      state.includeViews = e.target.checked;
      renderAll();
    });

    $('#budget-lock-toggle').addEventListener('change', function (e) {
      state.budgetLock = e.target.checked;
      renderBudget();
    });
    $('#budget-optimize').addEventListener('click', optimizeBudget);
    $('#budget-reset').addEventListener('click', function () {
      Object.keys(state.budgetRatios).forEach(k => { state.budgetRatios[k] = 0; });
      renderBudget();
      showToast('已恢复各渠道基准预算');
    });
    $('#budget-export-csv').addEventListener('click', exportBudgetCSV);

    $$('.creative-filter').forEach(function (b) {
      b.addEventListener('click', function () {
        state.creativeFilter = b.getAttribute('data-filter');
        renderCreative();
      });
    });

    $('#drawer-close').addEventListener('click', closeDrawer);
    $('#drawer-backdrop').addEventListener('click', closeDrawer);
    $('#modal-close').addEventListener('click', closeCreativeModal);
    $('#creative-modal').addEventListener('click', function (e) {
      if (e.target === $('#creative-modal')) closeCreativeModal();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (!$('#creative-modal').hidden) closeCreativeModal();
        if ($('#campaign-drawer').classList.contains('open')) closeDrawer();
      }
    });
  }

  // 初始化
  function init() {
    $('#model-formula').innerHTML = PA.FORMULAS.last_click;
    renderChannelChips();
    bindEvents();
    renderAll();
  }

  // 对外只读/自动化验收接口
  window.__PRISM__ = {
    getState: function () { return JSON.parse(JSON.stringify(state)); },
    getOverview: function () { return getOverview(); },
    computeAttribution: function (model, options) {
      return PA.computeAttribution(model || state.model, Object.assign({ halfLife: state.halfLife, posFirst: state.posFirst / 100, posLast: state.posLast / 100, includeViews: state.includeViews }, options || {}), state, DATA);
    },
    touchWeights: PA.touchWeights,
    computeBudget: function () { return PA.budgetModel(DATA, state.budgetRatios); },
    switchTab: switchTab,
    setModel: setModel,
    exportBudgetCSV: exportBudgetCSV
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
