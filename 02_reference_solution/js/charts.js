/**
 * PrismBid — 纯原生 SVG 图表渲染器
 */
(function (global) {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';

  function el(tag, attrs, parent) {
    const node = document.createElementNS(NS, tag);
    if (attrs) {
      for (const k in attrs) {
        if (attrs[k] !== undefined && attrs[k] !== null) node.setAttribute(k, String(attrs[k]));
      }
    }
    if (parent) parent.appendChild(node);
    return node;
  }

  function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }

  function fmtMoney(v, compact) {
    if (compact) {
      if (Math.abs(v) >= 1e8) return '¥' + (v / 1e8).toFixed(2) + '亿';
      if (Math.abs(v) >= 1e4) return '¥' + (v / 1e4).toFixed(1) + '万';
    }
    return '¥' + Math.round(v).toLocaleString('en-US');
  }

  function sparkline(values, color, w, h) {
    w = w || 108; h = h || 32;
    if (!values || values.length === 0) return '';
    const min = Math.min.apply(null, values);
    const max = Math.max.apply(null, values);
    const span = (max - min) || 1;
    const pts = values.map(function (v, i) {
      const x = values.length === 1 ? w / 2 : (i / (values.length - 1)) * (w - 4) + 2;
      const y = h - 4 - ((v - min) / span) * (h - 8);
      return x.toFixed(1) + ',' + y.toFixed(1);
    });
    const poly = pts.join(' ');
    const lastPt = pts[pts.length - 1].split(',');
    const area = 'M2,' + (h - 2) + ' L' + pts.join(' L') + ' L' + (w - 2) + ',' + (h - 2) + ' Z';
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" xmlns="' + NS + '">' +
      '<path d="' + area + '" fill="' + color + '" opacity="0.12"></path>' +
      '<polyline points="' + poly + '" fill="none" stroke="' + color + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></polyline>' +
      '<circle cx="' + lastPt[0] + '" cy="' + lastPt[1] + '" r="2.8" fill="' + color + '"></circle>' +
      '</svg>';
  }

  function groupByWeek(dailySeries) {
    // 每 7 天聚为一个周桶
    const buckets = [];
    for (let i = 0; i < dailySeries.length; i += 7) {
      const slice = dailySeries.slice(i, i + 7);
      const spend = slice.reduce((a, x) => a + x.spend, 0);
      const revenue = slice.reduce((a, x) => a + x.revenue, 0);
      buckets.push({
        date: slice[0].date.slice(5) + '~' + slice[slice.length - 1].date.slice(5),
        fullDate: slice[0].date + ' 至 ' + slice[slice.length - 1].date,
        spend: spend,
        revenue: revenue,
        roas: spend > 0 ? revenue / spend : 0,
        conversions: slice.reduce((a, x) => a + (x.conversions || 0), 0),
        isWeek: true
      });
    }
    return buckets;
  }

  function renderTrend(svg, tooltip, dailySeries, metricMode, gran) {
    clear(svg);
    clear(tooltip);
    tooltip.hidden = true;
    const W = 940, H = 290;
    const padL = 64, padR = 64, padT = 18, padB = 38;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const data = gran === 'week' ? groupByWeek(dailySeries) : dailySeries.map(d => Object.assign({ fullDate: d.date }, d));
    if (!data.length) return;

    const maxSpend = Math.max.apply(null, data.map(d => d.spend)) * 1.15 || 1;
    const isRoasMode = metricMode === 'roas';
    const maxRight = isRoasMode
      ? Math.max(3.5, Math.max.apply(null, data.map(d => d.roas)) * 1.25)
      : Math.max.apply(null, data.map(d => d.revenue)) * 1.15 || 1;

    // 横向网格与左右 Y 轴刻度
    for (let i = 0; i <= 4; i++) {
      const y = padT + plotH - (plotH * i / 4);
      el('line', { x1: padL, x2: W - padR, y1: y, y2: y, stroke: '#1B2C46', 'stroke-width': 1, 'stroke-dasharray': i === 0 ? '' : '3 5' }, svg);
      const lt = el('text', { x: padL - 10, y: y + 4, 'text-anchor': 'end', fill: '#7C8FB0', 'font-size': 10.5 }, svg);
      lt.textContent = fmtMoney(maxSpend * i / 4, true);
      const rt = el('text', { x: W - padR + 10, y: y + 4, 'text-anchor': 'start', fill: '#A78BFA', 'font-size': 10.5 }, svg);
      rt.textContent = isRoasMode ? (maxRight * i / 4).toFixed(1) : fmtMoney(maxRight * i / 4, true);
    }

    const n = data.length;
    const slot = plotW / n;
    const barW = Math.max(5, Math.min(24, slot * 0.56));
    const linePts = [];

    data.forEach(function (d, i) {
      const cx = padL + slot * i + slot / 2;
      const bh = (d.spend / maxSpend) * plotH;
      const bar = el('rect', {
        x: cx - barW / 2, y: padT + plotH - bh, width: barW, height: Math.max(1, bh), rx: 3,
        class: 'trend-bar', 'data-idx': i
      }, svg);
      const rv = isRoasMode ? d.roas : d.revenue;
      const ly = padT + plotH - (rv / maxRight) * plotH;
      linePts.push([cx, ly]);

      if (i % Math.ceil(n / 10) === 0 || i === n - 1) {
        const label = d.date.length > 10 ? d.date.split('~')[0] : d.date.slice(5);
        const xt = el('text', { x: cx, y: H - 13, 'text-anchor': 'middle', fill: '#6B7FA3', 'font-size': 10.5 }, svg);
        xt.textContent = label;
      }
    });

    const polyStr = linePts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
    const areaStr = 'M' + linePts[0][0].toFixed(1) + ',' + (padT + plotH) + ' L' + linePts.map(p => p.join(',')).join(' L') + ' L' + linePts[linePts.length - 1][0].toFixed(1) + ',' + (padT + plotH) + ' Z';
    el('path', { d: areaStr, fill: 'rgba(167,139,250,0.10)' }, svg);
    el('polyline', { points: polyStr, fill: 'none', stroke: '#A78BFA', 'stroke-width': 2.6, 'stroke-linejoin': 'round', class: 'trend-line' }, svg);
    linePts.forEach(function (p, i) {
      el('circle', { cx: p[0], cy: p[1], r: 3.2, fill: '#0F1A2E', stroke: '#A78BFA', 'stroke-width': 2, class: 'trend-point', 'data-idx': i }, svg);
    });

    // 十字准星与悬浮交互层
    const crosshair = el('line', { x1: 0, x2: 0, y1: padT, y2: padT + plotH, stroke: '#22D3EE', 'stroke-width': 1.2, 'stroke-dasharray': '4 4', opacity: 0, class: 'crosshair-line' }, svg);
    const hoverDot = el('circle', { cx: 0, cy: 0, r: 5, fill: '#A78BFA', stroke: '#fff', 'stroke-width': 2, opacity: 0, class: 'hover-dot' }, svg);
    const hitRect = el('rect', { x: padL, y: padT, width: plotW, height: plotH, fill: 'transparent' }, svg);

    function onMove(evt) {
      const rect = svg.getBoundingClientRect();
      const scaleX = W / rect.width;
      const mx = (evt.clientX - rect.left) * scaleX;
      let idx = Math.floor((mx - padL) / slot);
      if (idx < 0) idx = 0;
      if (idx >= n) idx = n - 1;
      const d = data[idx];
      const cx = linePts[idx][0];
      crosshair.setAttribute('x1', cx);
      crosshair.setAttribute('x2', cx);
      crosshair.setAttribute('opacity', '1');
      hoverDot.setAttribute('cx', cx);
      hoverDot.setAttribute('cy', linePts[idx][1]);
      hoverDot.setAttribute('opacity', '1');

      tooltip.hidden = false;
      tooltip.innerHTML =
        '<div class="tt-title">' + (d.fullDate || d.date) + '</div>' +
        '<div class="tt-row"><span>广告消耗</span><b>' + fmtMoney(d.spend) + '</b></div>' +
        '<div class="tt-row"><span>归因收入</span><b style="color:#A78BFA">' + fmtMoney(d.revenue) + '</b></div>' +
        '<div class="tt-row"><span>归因 ROAS</span><b style="color:#34D399">' + d.roas.toFixed(2) + '</b></div>' +
        (d.ctr ? '<div class="tt-row"><span>点击率 CTR</span><b>' + (d.ctr * 100).toFixed(2) + '%</b></div>' : '');
      const px = (cx / W) * rect.width;
      const tw = tooltip.offsetWidth || 180;
      const left = px + tw + 24 > rect.width ? px - tw - 12 : px + 14;
      tooltip.style.left = Math.max(4, left) + 'px';
      tooltip.style.top = '18px';
    }
    hitRect.addEventListener('mousemove', onMove);
    hitRect.addEventListener('mouseleave', function () {
      crosshair.setAttribute('opacity', '0');
      hoverDot.setAttribute('opacity', '0');
      tooltip.hidden = true;
    });
  }

  function renderDonut(svg, legendEl, rows, centerLabelEl, centerValueEl, selectedChannelId) {
    clear(svg);
    clear(legendEl);
    const totalRev = rows.reduce((a, r) => a + r.revenue, 0) || 1;
    const totalSpendInfo = rows.reduce((a, r) => a + (r.spend || 0), 0) || 1;
    const cx = 120, cy = 120, r = 88, sw = 28;
    const circumference = 2 * Math.PI * r;

    // 背景圆环
    el('circle', { cx: cx, cy: cy, r: r, fill: 'none', stroke: '#15243B', 'stroke-width': sw }, svg);

    let offset = 0;
    rows.forEach(function (row) {
      const frac = row.revenue / totalRev;
      const len = Math.max(0, frac * circumference - (frac > 0.015 ? 3 : 0));
      const circle = el('circle', {
        cx: cx, cy: cy, r: r, fill: 'none', stroke: row.color,
        'stroke-width': row.channelId === selectedChannelId ? 33 : sw,
        'stroke-dasharray': len.toFixed(2) + ' ' + circumference.toFixed(2),
        'stroke-dashoffset': (-offset).toFixed(2),
        class: 'donut-slice',
        'data-channel': row.channelId,
        opacity: selectedChannelId && selectedChannelId !== row.channelId ? '0.32' : '1'
      }, svg);
      offset += frac * circumference;

      circle.addEventListener('click', function () {
        if (typeof svg.__onChannelClick === 'function') svg.__onChannelClick(row.channelId);
      });

      const item = document.createElement('div');
      item.className = 'donut-legend-item' + (row.channelId === selectedChannelId ? ' highlight' : '');
      item.setAttribute('data-channel', row.channelId);
      const spendShare = row.spend != null ? (row.spend / totalSpendInfo * 100).toFixed(1) + '%消耗' : '';
      item.innerHTML =
        '<div class="dl-left"><span class="dl-swatch" style="background:' + row.color + '"></span><span>' + row.channelName + '</span></div>' +
        '<div class="dl-pct">' + (frac * 100).toFixed(1) + '%</div>' +
        '<div class="dl-spend">' + spendShare + '</div>';
      item.addEventListener('click', function () {
        if (typeof svg.__onChannelClick === 'function') svg.__onChannelClick(row.channelId);
      });
      item.addEventListener('mouseenter', function () {
        centerLabelEl.textContent = row.channelName;
        centerValueEl.textContent = fmtMoney(row.revenue, true);
      });
      item.addEventListener('mouseleave', function () {
        centerLabelEl.textContent = '归因总收入';
        centerValueEl.textContent = fmtMoney(totalRev, true);
      });
      legendEl.appendChild(item);
    });

    centerLabelEl.textContent = '归因总收入';
    centerValueEl.textContent = fmtMoney(totalRev, true);
  }

  function renderBudgetCurves(svg, legendEl, curves, ratios, selectedId) {
    clear(svg);
    clear(legendEl);
    const W = 760, H = 400, padL = 76, padR = 26, padT = 20, padB = 44;
    const pw = W - padL - padR, ph = H - padT - padB;
    const xMin = 0.45, xMax = 1.6;
    // 以倍数归一化曲线形状（各渠道基准收入不同，采用「收入相对基准 R(x)/R0 (%)」作为纵轴更便于横向对比效率）
    const yMaxPct = 1.55;
    const xScale = x => padL + ((x - xMin) / (xMax - xMin)) * pw;
    const yScale = y => padT + ph - ((y - 0.6) / (yMaxPct - 0.6)) * ph;

    for (let i = 0; i <= 5; i++) {
      const yv = 0.6 + (yMaxPct - 0.6) * i / 5;
      const y = yScale(yv);
      el('line', { x1: padL, x2: W - padR, y1: y, y2: y, stroke: '#1B2C46', 'stroke-dasharray': Math.abs(yv - 1) < 0.01 ? '' : '3 5' }, svg);
      const t = el('text', { x: padL - 10, y: y + 4, 'text-anchor': 'end', fill: '#7C8FB0', 'font-size': 11 }, svg);
      t.textContent = (yv * 100).toFixed(0) + '%';
    }
    for (let xv = 0.5; xv <= 1.61; xv += 0.25) {
      const x = xScale(xv);
      el('line', { x1: x, x2: x, y1: padT, y2: padT + ph, stroke: xv === 1 ? '#2B4266' : '#152338', 'stroke-dasharray': xv === 1 ? '4 4' : '2 6' }, svg);
      const t = el('text', { x: x, y: H - 18, 'text-anchor': 'middle', fill: '#7C8FB0', 'font-size': 11 }, svg);
      t.textContent = (xv * 100).toFixed(0) + '% 基准预算';
    }

    curves.forEach(function (c) {
      const r = ratios[c.channel_id] || 0;
      const dim = selectedId && selectedId !== c.channel_id;
      const lg = document.createElement('button');
      lg.className = 'curve-legend-item' + (dim ? ' dimmed' : '');
      lg.setAttribute('data-channel', c.channel_id);
      lg.innerHTML = '<span class="dl-swatch" style="background:' + c.color + '"></span><span>' + c.channel_name + ' b=' + c.exponent + '</span>';
      lg.addEventListener('click', function () {
        if (typeof svg.__onCurveLegend === 'function') svg.__onCurveLegend(c.channel_id);
      });
      legendEl.appendChild(lg);

      const pts = [];
      for (let k = 0; k <= 40; k++) {
        const mult = xMin + (xMax - xMin) * k / 40;
        const yRel = Math.pow(mult, c.exponent);
        pts.push(xScale(mult).toFixed(1) + ',' + yScale(yRel).toFixed(1));
      }
      el('polyline', {
        points: pts.join(' '), fill: 'none', stroke: c.color, 'stroke-width': dim ? 1.5 : 2.6,
        opacity: dim ? 0.25 : 0.95, class: 'curve-line', 'data-channel': c.channel_id
      }, svg);
      // 基准空心点
      el('circle', { cx: xScale(1), cy: yScale(1), r: 5, fill: '#0C1628', stroke: c.color, 'stroke-width': 2, opacity: dim ? 0.25 : 0.85 }, svg);
      // 调整点
      const curMult = 1 + r;
      const dot = el('circle', {
        cx: xScale(curMult), cy: yScale(Math.pow(curMult, c.exponent)),
        r: 7.5, fill: c.color, stroke: '#FFFFFF', 'stroke-width': 2,
        opacity: dim ? 0.3 : 1, class: 'curve-current-dot', 'data-channel': c.channel_id
      }, svg);
      dot.appendChild(document.createElementNS(NS, 'title')).textContent = c.channel_name + ' 当前预算倍数 ' + curMult.toFixed(2) + 'x，预测收入 ' + Math.round(c.r0 * Math.pow(curMult, c.exponent)).toLocaleString('en-US') + ' 元';
    });
  }

  function renderBubbleScatter(svg, items, onSelect) {
    clear(svg);
    const W = 720, H = 430, padL = 62, padR = 26, padT = 24, padB = 52;
    const pw = W - padL - padR, ph = H - padT - padB;
    const xMin = 0, xMax = 10.5, yMin = -68, yMax = 12;
    const xS = x => padL + ((x - xMin) / (xMax - xMin)) * pw;
    const yS = y => padT + (yMax - y) / (yMax - yMin) * ph;

    // 四象限背景色带
    el('rect', { x: xS(4.5), y: yS(12), width: W - padR - xS(4.5), height: yS(-30) - yS(12), fill: 'rgba(251,191,36,0.05)' }, svg);
    el('rect', { x: xS(4.5), y: yS(-30), width: W - padR - xS(4.5), height: padT + ph - yS(-30), fill: 'rgba(251,113,133,0.07)' }, svg);
    el('rect', { x: padL, y: padT, width: xS(4.5) - padL, height: yS(-30) - padT, fill: 'rgba(52,211,153,0.04)' }, svg);

    // 网格和坐标轴
    for (let xv = 0; xv <= 10; xv += 2) {
      const x = xS(xv);
      el('line', { x1: x, x2: x, y1: padT, y2: padT + ph, stroke: '#16253E' }, svg);
      const t = el('text', { x: x, y: H - 28, 'text-anchor': 'middle', fill: '#7C8FB0', 'font-size': 11 }, svg);
      t.textContent = xv;
    }
    for (let yv = -60; yv <= 10; yv += 10) {
      const y = yS(yv);
      el('line', { x1: padL, x2: W - padR, y1: y, y2: y, stroke: '#16253E' }, svg);
      const t = el('text', { x: padL - 10, y: y + 4, 'text-anchor': 'end', fill: '#7C8FB0', 'font-size': 11 }, svg);
      t.textContent = yv + '%';
    }
    // 阈值虚线
    el('line', { x1: xS(4.5), x2: xS(4.5), y1: padT, y2: padT + ph, stroke: '#FBBF24', 'stroke-dasharray': '5 5', 'stroke-width': 1.4, opacity: 0.65 }, svg);
    el('line', { x1: padL, x2: W - padR, y1: yS(-30), y2: yS(-30), stroke: '#FB7185', 'stroke-dasharray': '5 5', 'stroke-width': 1.4, opacity: 0.65 }, svg);

    // 象限标签
    const labels = [
      [xS(9.9), yS(9), 'end', '高产·稳定区', '#34D399'],
      [xS(10.2), yS(-63), 'end', '高疲劳·高危区', '#FB7185'],
      [xS(0.3), yS(9), 'start', '低频次·健康探索区', '#22D3EE'],
      [xS(0.3), yS(-63), 'start', '低量·衰减观察区', '#94A3B8']
    ];
    labels.forEach(function (L) {
      const t = el('text', { x: L[0], y: L[1], 'text-anchor': L[2], fill: L[4], 'font-size': 11.5, 'font-weight': 600, opacity: 0.85 }, svg);
      t.textContent = L[3];
    });

    const axisX = el('text', { x: padL + pw / 2, y: H - 6, 'text-anchor': 'middle', fill: '#94A3B8', 'font-size': 11.5 }, svg);
    axisX.textContent = '近3日平均曝光频次 (Frequency)';
    const axisY = el('text', { x: -padT - ph / 2, y: 16, transform: 'rotate(-90)', 'text-anchor': 'middle', fill: '#94A3B8', 'font-size': 11.5 }, svg);
    axisY.textContent = '14天 CTR 衰减率 (%)';

    const colors = { healthy: '#34D399', warning: '#FBBF24', fatigued: '#FB7185' };
    items.forEach(function (c) {
      const totalSpend = c.daily.reduce((a, d) => a + d.spend, 0);
      const r = Math.max(8, Math.min(26, Math.sqrt(totalSpend) / 95));
      const g = el('g', { class: 'bubble-group', 'data-id': c.creative_id });
      const circle = el('circle', {
        cx: xS(c.avg_frequency_last3), cy: yS(c.ctr_decay_pct), r: r,
        fill: colors[c.fatigue_level], 'fill-opacity': 0.72, stroke: colors[c.fatigue_level], 'stroke-width': 1.6,
        class: 'bubble', 'data-id': c.creative_id, 'data-level': c.fatigue_level
      }, g);
      const title = document.createElementNS(NS, 'title');
      title.textContent = c.title + ' | 渠道：' + c.channel_name + ' | 平均频次：' + c.avg_frequency_last3 + ' | CTR衰减：' + c.ctr_decay_pct + '%';
      g.appendChild(title);
      svg.appendChild(g);
      circle.addEventListener('click', function () { if (onSelect) onSelect(c.creative_id); });
      g.addEventListener('click', function () { if (onSelect) onSelect(c.creative_id); });
    });
  }

  function creativePosterSVG(c, fullSize) {
    const w = fullSize ? 240 : 104, h = fullSize ? 300 : 104;
    const c0 = c.palette[0], c1 = c.palette[1] || '#0F172A';
    const accent = c.fatigue_level === 'fatigued' ? '#FB7185' : c.fatigue_level === 'warning' ? '#FBBF24' : '#34D399';
    const gid = 'pg_' + c.creative_id + (fullSize ? '_lg' : '');
    const badge = c.fatigue_level === 'fatigued' ? 'CTR ↓ 疲劳焕新' : c.fatigue_level === 'warning' ? 'CTR 观察期' : '高效跑量中';
    return '<svg viewBox="0 0 240 300" xmlns="http://www.w3.org/2000/svg" data-creative="' + c.creative_id + '">' +
      '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="' + c0 + '" stop-opacity="0.85"/><stop offset="100%" stop-color="' + c1 + '"/></linearGradient></defs>' +
      '<rect width="240" height="300" fill="' + c1 + '"/>' +
      '<rect width="240" height="300" fill="url(#' + gid + ')" opacity="0.45"/>' +
      '<circle cx="195" cy="60" r="65" fill="' + c0 + '" opacity="0.22"/>' +
      '<polygon points="120,48 42,168 198,168" fill="rgba(255,255,255,0.06)" stroke="' + c0 + '" stroke-width="3"/>' +
      '<circle cx="120" cy="125" r="24" fill="' + accent + '" opacity="0.85"/>' +
      '<rect x="20" y="186" width="200" height="30" rx="6" fill="rgba(7,11,20,0.75)"/>' +
      '<text x="120" y="206" text-anchor="middle" fill="#F8FAFC" font-size="13" font-weight="700">' + escapeXml(c.channel_name) + ' · 原创创意海报</text>' +
      '<text x="20" y="240" fill="' + c0 + '" font-size="14" font-weight="700">' + escapeXml(c.format.slice(0, 10)) + '</text>' +
      '<text x="20" y="264" fill="#CBD5E1" font-size="12">CTR ' + (c.last_ctr * 100).toFixed(2) + '% · 频次 ' + c.avg_frequency_last3 + '</text>' +
      '<rect x="20" y="272" width="150" height="20" rx="10" fill="' + accent + '" opacity="0.9"/>' +
      '<text x="95" y="286" text-anchor="middle" fill="#070B14" font-size="11" font-weight="800">' + badge + '</text>' +
      '</svg>';
  }

  function renderModalTrend(svg, creative) {
    clear(svg);
    const W = 640, H = 300, padL = 54, padR = 50, padT = 20, padB = 40;
    const pw = W - padL - padR, ph = H - padT - padB;
    const d = creative.daily;
    const maxCtr = Math.max.apply(null, d.map(x => x.ctr)) * 1.18 || 0.06;
    const maxFreq = Math.max.apply(null, d.map(x => x.frequency)) * 1.15 || 10;
    for (let i = 0; i <= 4; i++) {
      const y = padT + ph - ph * i / 4;
      el('line', { x1: padL, x2: W - padR, y1: y, y2: y, stroke: '#1B2C46', 'stroke-dasharray': i === 0 ? '' : '3 5' }, svg);
      const lt = el('text', { x: padL - 8, y: y + 4, 'text-anchor': 'end', fill: '#22D3EE', 'font-size': 10.5 }, svg);
      lt.textContent = (maxCtr * i / 4 * 100).toFixed(2) + '%';
      const rt = el('text', { x: W - padR + 8, y: y + 4, fill: '#FBBF24', 'font-size': 10.5 }, svg);
      rt.textContent = (maxFreq * i / 4).toFixed(1);
    }
    const step = pw / (d.length - 1);
    const ctrPts = [], freqBars = [];
    d.forEach(function (pt, i) {
      const cx = padL + step * i;
      const cy = padT + ph - (pt.ctr / maxCtr) * ph;
      const fy = (pt.frequency / maxFreq) * ph;
      ctrPts.push(cx.toFixed(1) + ',' + cy.toFixed(1));
      el('rect', { x: cx - 7, y: padT + ph - fy, width: 14, height: fy, rx: 2, fill: 'rgba(251,191,36,0.35)' }, svg);
      el('circle', { cx: cx, cy: cy, r: 3.5, fill: '#22D3EE' }, svg);
      if (i % 2 === 0) {
        const t = el('text', { x: cx, y: H - 14, 'text-anchor': 'middle', fill: '#7C8FB0', 'font-size': 10 }, svg);
        t.textContent = pt.date.slice(5);
      }
    });
    el('polyline', { points: ctrPts.join(' '), fill: 'none', stroke: '#22D3EE', 'stroke-width': 2.6 }, svg);
    const lg1 = el('text', { x: padL, y: 14, fill: '#22D3EE', 'font-size': 11, 'font-weight': 600 }, svg);
    lg1.textContent = '— CTR 点击率（左轴，青色折线）';
    const lg2 = el('text', { x: padL + 210, y: 14, fill: '#FBBF24', 'font-size': 11, 'font-weight': 600 }, svg);
    lg2.textContent = '▮ 曝光频次 Frequency（右轴，琥珀柱）';
  }

  function escapeXml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  global.PrismCharts = {
    fmtMoney: fmtMoney,
    sparkline: sparkline,
    groupByWeek: groupByWeek,
    renderTrend: renderTrend,
    renderDonut: renderDonut,
    renderBudgetCurves: renderBudgetCurves,
    renderBubbleScatter: renderBubbleScatter,
    creativePosterSVG: creativePosterSVG,
    renderModalTrend: renderModalTrend,
    escapeXml: escapeXml
  };
})(window);
