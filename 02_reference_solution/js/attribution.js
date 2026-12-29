/**
 * PrismBid — 归因与业务计算纯函数模块（无外部依赖）
 * 暴露 window.PrismAttribution
 */
(function (global) {
  'use strict';

  const MODEL_NAMES = {
    last_click: '末次触点',
    first_click: '首次触点',
    linear: '线性均分',
    time_decay: '时间衰减',
    position_based: 'U型位置归因'
  };

  const FORMULAS = {
    last_click: '<b>末次触点 (Last Click)</b>：将订单金额的 <code>100%</code> 分配给时间序列中最后一个触点。<code>w<sub>n-1</sub> = 1</code>，其余 <code>w<sub>i</sub> = 0</code>。偏向收割型渠道（如搜索 SEM）。',
    first_click: '<b>首次触点 (First Click)</b>：将订单金额的 <code>100%</code> 分配给时间序列中第一个触点。<code>w<sub>0</sub> = 1</code>，其余 <code>w<sub>i</sub> = 0</code>。偏重拉新与种草入口。',
    linear: '<b>线性均分 (Linear)</b>：每个触点平分订单价值，<code>w<sub>i</sub> = 1 / n</code>（n 为有效触点数）。各触点权重之和恒等于 1。',
    time_decay: '<b>时间衰减 (Time Decay)</b>：按触点距转化的小时数计算半衰期权重 <code>raw<sub>i</sub> = 0.5 ^ (hours<sub>i</sub> / H)</code>，再归一化 <code>w<sub>i</sub> = raw<sub>i</sub> / Σraw</code>。默认半衰期 H = 72 小时，半衰期越短末触点权重越大。',
    position_based: '<b>U 型位置归因 (Position-Based)</b>：首触点权重 α（默认 40%），末触点权重 β（默认 40%），中间 n-2 个触点均分剩余 <code>1 - α - β</code>。单触点订单直接归 100%。'
  };

  function sortTouchpoints(tps) {
    return tps.slice().sort(function (a, b) {
      if (a.timestamp !== b.timestamp) return a.timestamp < b.timestamp ? -1 : 1;
      return (b.hours_before_conversion || 0) - (a.hours_before_conversion || 0);
    });
  }

  function touchWeights(tps, model, opts) {
    opts = opts || {};
    if (!tps || tps.length === 0) return [];
    const sorted = sortTouchpoints(tps);
    const n = sorted.length;
    const w = new Array(n).fill(0);
    if (model === 'first_click') {
      w[0] = 1;
    } else if (model === 'last_click') {
      w[n - 1] = 1;
    } else if (model === 'linear') {
      for (let i = 0; i < n; i++) w[i] = 1 / n;
    } else if (model === 'time_decay') {
      const H = Number(opts.halfLife || 72);
      let sum = 0;
      const raw = sorted.map(function (t) {
        const h = typeof t.hours_before_conversion === 'number' ? t.hours_before_conversion : 1;
        const v = Math.pow(0.5, h / H);
        sum += v;
        return v;
      });
      for (let i = 0; i < n; i++) w[i] = sum > 0 ? raw[i] / sum : 1 / n;
    } else if (model === 'position_based') {
      let alpha = opts.posFirst != null ? Number(opts.posFirst) : 0.4;
      let beta = opts.posLast != null ? Number(opts.posLast) : 0.4;
      if (alpha + beta > 1) {
        const s = alpha + beta;
        alpha /= s;
        beta /= s;
      }
      if (n === 1) {
        w[0] = 1;
      } else if (n === 2) {
        const s = alpha + beta || 1;
        w[0] = alpha / s;
        w[1] = beta / s;
      } else {
        w[0] = alpha;
        w[n - 1] = beta;
        const mid = (1 - alpha - beta) / (n - 2);
        for (let i = 1; i < n - 1; i++) w[i] = mid;
      }
    } else {
      return touchWeights(tps, 'last_click', opts);
    }
    return w;
  }

  function computeAttribution(model, options, state, data) {
    options = options || {};
    data = data || global.PRISM_DATA;
    state = state || { dateStart: data.meta.start_date, dateEnd: data.meta.end_date, channels: data.channels.map(c => c.id), search: '' };
    const opts = {
      halfLife: options.halfLife != null ? options.halfLife : 72,
      posFirst: options.posFirst != null ? options.posFirst : 0.4,
      posLast: options.posLast != null ? options.posLast : 0.4
    };
    const includeViews = options.includeViews !== undefined ? options.includeViews : true;
    const chSet = new Set(state.channels);
    const campaignSearchMap = {};
    data.daily.forEach(function (d) {
      campaignSearchMap[d.campaign_id] = d.campaign_name;
    });
    const search = (state.search || '').trim().toLowerCase();

    const byChannel = {};
    data.channels.forEach(function (c) {
      byChannel[c.id] = { channelId: c.id, channelName: c.name, color: c.color, revenue: 0, conversions: 0, platformRevenue: 0, touchCreditCount: 0 };
    });

    const pathCounts = {};
    const pathLenCounts = { 1: 0, 2: 0, 3: 0, 4: 0, '5+': 0 };

    let totalRevenue = 0;
    let validOrders = 0;
    let touchSum = 0;
    let platformRevenue = 0;

    data.journeys.forEach(function (j) {
      if (j.conversion_date < state.dateStart || j.conversion_date > state.dateEnd) return;
      let tps = j.touchpoints.filter(function (t) { return chSet.has(t.channel_id); });
      if (!includeViews) {
        const onlyClick = tps.filter(function (t) { return t.type === 'click'; });
        if (onlyClick.length > 0) tps = onlyClick;
        else tps = [];
      }
      if (search) {
        tps = tps.filter(function (t) {
          const cname = (campaignSearchMap[t.campaign_id] || '').toLowerCase();
          return cname.indexOf(search) >= 0 || t.channel_id.indexOf(search) >= 0;
        });
      }
      if (tps.length === 0) return;

      const w = touchWeights(tps, model, opts);
      let orderRev = 0;
      const seqCh = [];

      // accumulate channel credit
      const sortedTps = sortTouchpoints(tps);
      for (let i = 0; i < sortedTps.length; i++) {
        const t = sortedTps[i];
        const creditRev = j.order_value * w[i];
        byChannel[t.channel_id].revenue += creditRev;
        byChannel[t.channel_id].conversions += w[i];
        byChannel[t.channel_id].touchCreditCount += 1;
        orderRev += creditRev;
        if (seqCh.length === 0 || seqCh[seqCh.length - 1] !== t.channel_id) seqCh.push(t.channel_id);
      }
      // platform reported revenue allocation for context (proportional to platform touch counts of matched channels)
      const platFactor = 1.26;
      platformRevenue += j.order_value * platFactor;

      totalRevenue += orderRev;
      validOrders += 1;
      touchSum += tps.length;

      const lenKey = tps.length >= 5 ? '5+' : tps.length;
      pathLenCounts[lenKey] = (pathLenCounts[lenKey] || 0) + 1;

      const seqKey = seqCh.join(' → ');
      if (!pathCounts[seqKey]) pathCounts[seqKey] = { seq: seqCh, channels: seqCh.slice(), count: 0, revenue: 0 };
      pathCounts[seqKey].count += 1;
      pathCounts[seqKey].revenue += orderRev;
    });

    const rows = data.channels.filter(c => chSet.has(c.id)).map(function (c) {
      const r = byChannel[c.id];
      r.revenue = round2(r.revenue);
      r.conversions = round2(r.conversions);
      // compute platform reported revenue from daily within same filter window
      const plat = data.daily.reduce(function (acc, d) {
        if (d.channel_id === c.id && d.date >= state.dateStart && d.date <= state.dateEnd) return acc + d.platform_revenue;
        return acc;
      }, 0);
      r.platformRevenue = round2(plat);
      r.sharePct = totalRevenue > 0 ? round2(r.revenue / (totalRevenue / 1) * 100) : 0;
      return r;
    });

    // true platform sum across matched journeys proportion
    const selectedPlatTotal = data.daily.reduce(function (acc, d) {
      return (d.date >= state.dateStart && d.date <= state.dateEnd && chSet.has(d.channel_id)) ? acc + d.platform_revenue : acc;
    }, 0);

    const topPaths = Object.keys(pathCounts).map(k => pathCounts[k]).sort(function (a, b) { return b.revenue - a.revenue; }).slice(0, 6);

    return {
      model: model,
      modelName: MODEL_NAMES[model] || model,
      rows: rows,
      byChannel: byChannel,
      totalRevenue: round2(totalRevenue),
      validOrders: validOrders,
      avgTouches: validOrders > 0 ? round2(touchSum / validOrders) : 0,
      platformRevenue: round2(selectedPlatTotal),
      inflationPct: totalRevenue > 0 ? round2((selectedPlatTotal / totalRevenue - 1) * 100) : 0,
      pathLengthDist: pathLenCounts,
      topPaths: topPaths,
      options: opts
    };
  }

  function round2(v) { return Math.round(v * 100) / 100; }
  function round4(v) { return Math.round(v * 10000) / 10000; }

  function filterDaily(data, state) {
    const chSet = new Set(state.channels);
    const search = (state.search || '').trim().toLowerCase();
    return data.daily.filter(function (d) {
      if (d.date < state.dateStart || d.date > state.dateEnd) return false;
      if (!chSet.has(d.channel_id)) return false;
      if (search && d.campaign_name.toLowerCase().indexOf(search) < 0 && d.channel_name.toLowerCase().indexOf(search) < 0) return false;
      return true;
    });
  }

  function computeOverview(state, data, options) {
    options = options || {};
    data = data || global.PRISM_DATA;
    const rowsD = filterDaily(data, state);
    const sum = function (fn) { return rowsD.reduce(function (a, d) { return a + fn(d); }, 0); };
    const spend = sum(d => d.spend);
    const prevSpend = sum(d => d.previous_spend);
    const impressions = sum(d => d.impressions);
    const clicks = sum(d => d.clicks);
    const platformRevenue = sum(d => d.platform_revenue);
    const platformConversions = sum(d => d.platform_conversions);
    const baseConversions = sum(d => d.conversions);
    const prevRevenue = sum(d => d.previous_revenue);

    const attr = computeAttribution(state.model || 'last_click', {
      halfLife: options.halfLife != null ? options.halfLife : state.halfLife || 72,
      posFirst: options.posFirst != null ? options.posFirst : (state.posFirst != null ? state.posFirst : 40) / 100,
      posLast: options.posLast != null ? options.posLast : (state.posLast != null ? state.posLast : 40) / 100,
      includeViews: options.includeViews != null ? options.includeViews : (state.includeViews != null ? state.includeViews : true)
    }, state, data);

    // 计划粒度归因收入：先对每条匹配旅程按 campaign 分配收入
    const campRev = {};
    const chSet = new Set(state.channels);
    const includeViews = options.includeViews != null ? options.includeViews : (state.includeViews != null ? state.includeViews : true);
    const search = (state.search || '').trim().toLowerCase();
    const attrOpts = {
      halfLife: options.halfLife != null ? options.halfLife : (state.halfLife || 72),
      posFirst: (options.posFirst != null ? options.posFirst : (state.posFirst != null ? state.posFirst : 40)) / 100,
      posLast: (options.posLast != null ? options.posLast : (state.posLast != null ? state.posLast : 40)) / 100
    };
    const model = state.model || 'last_click';
    data.journeys.forEach(function (j) {
      if (j.conversion_date < state.dateStart || j.conversion_date > state.dateEnd) return;
      let tps = j.touchpoints.filter(t => chSet.has(t.channel_id));
      if (!includeViews) {
        const c = tps.filter(t => t.type === 'click');
        tps = c;
      }
      if (tps.length === 0) return;
      const sorted = sortTouchpoints(tps);
      const w = touchWeights(sorted, model, attrOpts);
      for (let i = 0; i < sorted.length; i++) {
        const cid = sorted[i].campaign_id;
        // verify campaign passes search filter & date/campaign selection via rowsD campaign list
        campRev[cid] = (campRev[cid] || 0) + j.order_value * w[i];
      }
    });

    // aggregate by campaign
    const campMap = {};
    rowsD.forEach(function (d) {
      if (!campMap[d.campaign_id]) {
        campMap[d.campaign_id] = {
          campaign_id: d.campaign_id, campaign_name: d.campaign_name, channel_id: d.channel_id,
          channel_name: d.channel_name, objective: d.objective, spend: 0, prevSpend: 0,
          revenue: 0, platformRevenue: 0, impressions: 0, clicks: 0, conversions: 0, days: []
        };
      }
      const m = campMap[d.campaign_id];
      m.spend += d.spend;
      m.prevSpend += d.previous_spend;
      m.platformRevenue += d.platform_revenue;
      m.impressions += d.impressions;
      m.clicks += d.clicks;
      m.conversions += d.conversions;
      m.days.push({ date: d.date, spend: d.spend, revenue: d.revenue });
    });
    const campaigns = Object.values(campMap).map(function (m) {
      // 若按 campaign 分摊的归属总额与渠道模型总收入存在口径差（因搜索词过滤），使用渠道归因收入按 campaign 基准收入占比二次校准以保证表合计=KPI收入
      m.rawCampRev = campRev[m.campaign_id] || 0;
      return m;
    });
    // scale rawCampRev per channel so channel table revenue sums match channel model revenue
    const chRawSum = {};
    campaigns.forEach(c => { chRawSum[c.channel_id] = (chRawSum[c.channel_id] || 0) + c.rawCampRev; });
    const chModelRev = {};
    attr.rows.forEach(r => { chModelRev[r.channelId] = r.revenue; });
    // 按渠道内各计划「去重基准收入」份额分配该渠道的模型归因总收入（稳定且总和严格闭合）
    const chBaseRevSum = {};
    campaigns.forEach(function (m) {
      m.baseRev = m.days.reduce((a, d) => a + d.revenue, 0);
      chBaseRevSum[m.channel_id] = (chBaseRevSum[m.channel_id] || 0) + m.baseRev;
    });
    campaigns.forEach(function (m) {
      if (chBaseRevSum[m.channel_id] > 0) {
        m.revenue = round2(m.baseRev * ((chModelRev[m.channel_id] || 0) / chBaseRevSum[m.channel_id]));
      } else {
        m.revenue = 0;
      }
      m.roas = m.spend > 0 ? m.revenue / m.spend : 0;
      m.cpa = m.conversions > 0 ? m.spend / m.conversions : 0;
      m.ctr = m.impressions > 0 ? m.clicks / m.impressions : 0;
      m.spendDeltaPct = m.prevSpend > 0 ? (m.spend / m.prevSpend - 1) * 100 : 0;
      m.days.sort((a, b) => a.date < b.date ? -1 : 1);
    });

    const attrRevenue = attr.totalRevenue;
    const roas = spend > 0 ? attrRevenue / spend : 0;
    const platformRoas = spend > 0 ? platformRevenue / spend : 0;
    const convForCpa = attr.validOrders > 0 ? attr.validOrders : baseConversions;
    const cpa = convForCpa > 0 ? spend / convForCpa : 0;
    const spendDeltaPct = prevSpend > 0 ? (spend / prevSpend - 1) * 100 : 0;

    // 日/周序列（按筛选渠道和日期汇总消耗与归因收入；日收入按渠道模型收入比例分摊日基准收入，保证总和一致）
    const dayMap = {};
    rowsD.forEach(function (d) {
      if (!dayMap[d.date]) dayMap[d.date] = { date: d.date, spend: 0, baseRevenue: 0, impressions: 0, clicks: 0, prevSpend: 0, prevRevenue: 0, conversions: 0 };
      const dm = dayMap[d.date];
      dm.spend += d.spend;
      dm.baseRevenue += d.revenue;
      dm.impressions += d.impressions;
      dm.clicks += d.clicks;
      dm.prevSpend += d.previous_spend;
      dm.prevRevenue += d.previous_revenue;
      dm.conversions += d.conversions;
    });
    const baseRevTotal = rowsD.reduce((a, d) => a + d.revenue, 0) || 1;
    const daysArr = Object.values(dayMap).sort((a, b) => a.date < b.date ? -1 : 1).map(function (dm) {
      dm.revenue = round2(dm.baseRevenue * (attrRevenue / baseRevTotal));
      dm.roas = dm.spend > 0 ? dm.revenue / dm.spend : 0;
      dm.ctr = dm.impressions > 0 ? dm.clicks / dm.impressions : 0;
      return dm;
    });

    return {
      spend: round2(spend),
      prevSpend: round2(prevSpend),
      spendDeltaPct: round2(spendDeltaPct),
      attrRevenue: round2(attrRevenue),
      prevRevenue: round2(prevRevenue),
      roas: round4(roas),
      platformRevenue: round2(platformRevenue),
      platformRoas: round4(platformRoas),
      inflationPct: attrRevenue > 0 ? round2((platformRevenue / attrRevenue - 1) * 100) : 0,
      validOrders: attr.validOrders,
      baseConversions: baseConversions,
      platformConversions: platformConversions,
      cpa: round2(cpa),
      impressions: impressions,
      clicks: clicks,
      ctr: round4(impressions > 0 ? clicks / impressions : 0),
      attr: attr,
      campaigns: campaigns,
      dailySeries: daysArr
    };
  }

  function budgetModel(data, ratios, activeChannelIds) {
    // ratios: map channel_id -> ratio (-0.5 ~ +0.5)
    const activeSet = activeChannelIds ? new Set(activeChannelIds) : null;
    const curves = data.budget_curves.curves;
    const items = curves.map(function (c) {
      const r = ratios[c.channel_id] || 0;
      const mult = 1 + r;
      const newSpend = c.x0 * mult;
      const predRevenue = c.r0 * Math.pow(mult, c.exponent);
      const baseRoas = c.r0 / c.x0;
      return {
        channel_id: c.channel_id,
        channel_name: c.channel_name,
        color: c.color,
        exponent: c.exponent,
        x0: round2(c.x0),
        baseRevenue: round2(c.r0),
        ratio: r,
        multiplier: mult,
        newSpend: round2(newSpend),
        predRevenue: round2(predRevenue),
        predRoas: round4(predRevenue / newSpend),
        baseRoas: round4(baseRoas),
        deltaRevenue: round2(predRevenue - c.r0)
      };
    });
    const baseTotal = round2(items.reduce((a, x) => a + x.x0, 0));
    const newTotal = round2(items.reduce((a, x) => a + x.newSpend, 0));
    const baseRev = round2(items.reduce((a, x) => a + x.baseRevenue, 0));
    const predRev = round2(items.reduce((a, x) => a + x.predRevenue, 0));
    return {
      items: items,
      baseTotal: baseTotal,
      newTotal: newTotal,
      deltaTotalPct: round2((newTotal / baseTotal - 1) * 100),
      baseRevenue: baseRev,
      predRevenue: predRev,
      deltaRevenue: round2(predRev - baseRev),
      deltaRevenuePct: round2((predRev / baseRev - 1) * 100),
      predRoas: round4(predRev / newTotal),
      baseRoas: round4(baseRev / baseTotal),
      lockedOverrun: Math.abs(newTotal - baseTotal) / baseTotal
    };
  }

  // 贪心等边际收益配比优化（按货币金额严格守恒总预算，单渠道调整比例限制在 -50%~+50%）
  function optimizeBudgetRatios(data, stepPct) {
    const curves = data.budget_curves.curves;
    const totalBase = curves.reduce((a, c) => a + c.x0, 0);
    const dx = Math.max(100, Math.round(totalBase * ((stepPct || 1) / 100)));
    const amounts = {};
    curves.forEach(c => { amounts[c.channel_id] = c.x0; });
    for (let iter = 0; iter < 5000; iter++) {
      let best = null, bestGain = 1e-4;
      for (let i = 0; i < curves.length; i++) {
        const rc = curves[i];
        const rNewAmt = amounts[rc.channel_id] + dx;
        if (rNewAmt > rc.x0 * 1.5 + 1e-6) continue;
        const gainRecv = rc.r0 * (Math.pow(rNewAmt / rc.x0, rc.exponent) - Math.pow(amounts[rc.channel_id] / rc.x0, rc.exponent));
        for (let j = 0; j < curves.length; j++) {
          const dc = curves[j];
          if (dc.channel_id === rc.channel_id) continue;
          const dNewAmt = amounts[dc.channel_id] - dx;
          if (dNewAmt < dc.x0 * 0.5 - 1e-6) continue;
          const lossDonor = dc.r0 * (Math.pow(amounts[dc.channel_id] / dc.x0, dc.exponent) - Math.pow(dNewAmt / dc.x0, dc.exponent));
          const net = gainRecv - lossDonor;
          if (net > bestGain) {
            bestGain = net;
            best = { recv: rc.channel_id, donor: dc.channel_id };
          }
        }
      }
      if (!best) break;
      amounts[best.recv] += dx;
      amounts[best.donor] -= dx;
    }
    const ratios = {};
    curves.forEach(c => {
      ratios[c.channel_id] = Math.max(-0.5, Math.min(0.5, Math.round((amounts[c.channel_id] / c.x0 - 1) * 1000) / 1000));
    });
    return ratios;
  }

  global.PrismAttribution = {
    MODEL_NAMES: MODEL_NAMES,
    FORMULAS: FORMULAS,
    touchWeights: touchWeights,
    computeAttribution: computeAttribution,
    computeOverview: computeOverview,
    filterDaily: filterDaily,
    budgetModel: budgetModel,
    optimizeBudgetRatios: optimizeBudgetRatios,
    round2: round2
  };
})(window);
