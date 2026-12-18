/**
 * Telegram Stats — лёгкая библиотека графиков (SVG/HTML, без зависимостей).
 */

const DAY = 86400000;

export const PALETTE = ['#2a8bf2', '#f08a4b', '#1fa67a', '#e2507a', '#d4a22c', '#5b74a6', '#17a5b8', '#b0735a'];

const nf = new Intl.NumberFormat('ru-RU');
const nf1 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
export const fmt = (n) => nf.format(Math.round(n || 0));
export const fmt1 = (n) => nf1.format(n || 0);

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function shortNum(n) {
  if (n >= 1e6) return nf1.format(n / 1e6) + 'M';
  if (n >= 1e4) return nf1.format(n / 1e3) + 'k';
  return nf.format(n);
}

/* ---------------- tooltip ---------------- */

let tipEl = null;
const tip = () => tipEl || (tipEl = document.getElementById('tooltip'));

export function showTip(html, ev) {
  const t = tip();
  t.innerHTML = html;
  t.classList.add('show');
  moveTip(ev);
}
export function moveTip(ev) {
  const t = tip();
  const pad = 14;
  const r = t.getBoundingClientRect();
  let x = ev.clientX + pad;
  let y = ev.clientY + pad;
  if (x + r.width > innerWidth - 8) x = ev.clientX - r.width - pad;
  if (y + r.height > innerHeight - 8) y = ev.clientY - r.height - pad;
  t.style.transform = `translate(${Math.max(8, x)}px, ${Math.max(8, y)}px)`;
}
export function hideTip() {
  tip().classList.remove('show');
}

/** Делегированные подсказки для любых элементов с data-tip. */
export function bindTips(root = document) {
  root.addEventListener('pointerover', (e) => {
    const el = e.target.closest && e.target.closest('[data-tip]');
    if (el) showTip(el.dataset.tip, e);
  });
  root.addEventListener('pointermove', (e) => {
    if (e.target.closest && e.target.closest('[data-tip]')) moveTip(e);
  });
  root.addEventListener('pointerout', (e) => {
    const el = e.target.closest && e.target.closest('[data-tip]');
    if (el && !(e.relatedTarget && el.contains(e.relatedTarget))) hideTip();
  });
  addEventListener('scroll', hideTip, { passive: true });
}

/* ---------------- responsiveness ---------------- */

const ro = new ResizeObserver((entries) => {
  for (const e of entries) {
    const el = e.target;
    if (!el.isConnected) { ro.unobserve(el); continue; }
    const w = Math.round(e.contentRect.width);
    if (w && el._w !== w) {
      el._w = w;
      el._render && el._render();
    }
  }
});

function responsive(el, render) {
  el._render = render;
  el._w = Math.round(el.clientWidth);
  render();
  ro.observe(el);
}

function niceTicks(max, count = 4) {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw;
  const st = step < 1 && max >= 1 ? 1 : step;
  const ticks = [];
  for (let v = 0; v < max + st * 0.999; v += st) ticks.push(Math.round(v * 1000) / 1000);
  if (ticks.length < 2) ticks.push(st);
  return ticks;
}

/* ---------------- time series (stacked area / bars) ---------------- */

/**
 * @param {HTMLElement} el
 * @param {{labels: {short: string, long: string}[], series: {name: string, color: string, values: number[]}[], height?: number, unit?: string}} o
 */
export function timeChart(el, o) {
  const { labels, series, height = 300, unit = '' } = o;
  responsive(el, () => {
    const W = Math.max(280, el.clientWidth);
    const H = height;
    const pl = 46, pr = 12, pt = 12, pb = 28;
    const iw = W - pl - pr;
    const ih = H - pt - pb;
    const n = labels.length;

    const layers = [];
    let acc = new Array(n).fill(0);
    let maxV = 1;
    for (const s of series) {
      const hi = acc.map((v, i) => v + (s.values[i] || 0));
      layers.push({ lo: acc, hi });
      acc = hi;
    }
    for (const v of acc) if (v > maxV) maxV = v;
    const ticks = niceTicks(maxV);
    const topV = ticks[ticks.length - 1];
    const Y = (v) => pt + ih - (v / topV) * ih;
    const bars = n <= 72;
    const bw = iw / Math.max(1, n);
    const X = bars ? (i) => pl + (i + 0.5) * bw : (i) => pl + (n === 1 ? iw / 2 : (i * iw) / (n - 1));

    let svg = `<svg class="ts" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img">`;
    for (const t of ticks) {
      const y = Y(t).toFixed(1);
      svg += `<line class="grid" x1="${pl}" x2="${W - pr}" y1="${y}" y2="${y}"/>`;
      svg += `<text class="axis" x="${pl - 8}" y="${+y + 4}" text-anchor="end">${shortNum(t)}</text>`;
    }

    if (bars) {
      const gap = Math.min(6, bw * 0.28);
      svg += '<g class="bars">';
      layers.forEach((L, k) => {
        for (let i = 0; i < n; i++) {
          const y1 = Y(L.hi[i]);
          const y0 = Y(L.lo[i]);
          if (y0 - y1 < 0.3) continue;
          svg += `<rect x="${(pl + i * bw + gap / 2).toFixed(1)}" y="${y1.toFixed(1)}" width="${Math.max(1, bw - gap).toFixed(1)}" height="${(y0 - y1).toFixed(1)}" style="fill:${series[k].color}"/>`;
        }
      });
      svg += '</g>';
    } else {
      svg += '<g class="areas">';
      layers.forEach((L, k) => {
        let d = '';
        for (let i = 0; i < n; i++) d += (i ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(L.hi[i]).toFixed(1);
        let line = d;
        for (let i = n - 1; i >= 0; i--) d += 'L' + X(i).toFixed(1) + ',' + Y(L.lo[i]).toFixed(1);
        svg += `<path class="area" d="${d}Z" style="fill:${series[k].color}"/>`;
        svg += `<path class="line" d="${line}" style="stroke:${series[k].color}"/>`;
      });
      svg += '</g>';
    }

    const step = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 84))));
    for (let i = 0; i < n; i += step) {
      svg += `<text class="axis" x="${X(i).toFixed(1)}" y="${H - 8}" text-anchor="middle">${esc(labels[i].short)}</text>`;
    }
    svg += `<line class="cursor" x1="0" x2="0" y1="${pt}" y2="${pt + ih}" visibility="hidden"/>`;
    svg += `<rect class="hit" x="${pl}" y="${pt}" width="${iw}" height="${ih}" fill="transparent"/>`;
    svg += '</svg>';
    el.innerHTML = svg;

    const hit = el.querySelector('.hit');
    const cursor = el.querySelector('.cursor');
    const move = (e) => {
      const r = hit.getBoundingClientRect();
      const px = e.clientX - r.left;
      let i = bars ? Math.floor(px / bw) : Math.round((px / iw) * (n - 1));
      i = Math.max(0, Math.min(n - 1, i));
      const x = X(i).toFixed(1);
      cursor.setAttribute('x1', x);
      cursor.setAttribute('x2', x);
      cursor.setAttribute('visibility', 'visible');
      let html = `<div class="tip-title">${esc(labels[i].long)}</div>`;
      let sum = 0;
      const rows = series.map((s) => {
        const v = s.values[i] || 0;
        sum += v;
        return `<div class="tip-row"><i style="background:${s.color}"></i><span>${esc(s.name)}</span><b>${fmt(v)}</b></div>`;
      });
      if (series.length > 1) rows.unshift(`<div class="tip-row tip-total"><span>Всего</span><b>${fmt(sum)}${unit}</b></div>`);
      showTip(html + rows.join(''), e);
    };
    hit.addEventListener('pointermove', move);
    hit.addEventListener('pointerenter', move);
    hit.addEventListener('pointerleave', () => { cursor.setAttribute('visibility', 'hidden'); hideTip(); });
  });
}

/* ---------------- vertical bars (HTML) ---------------- */

/** items: [{label, value, tip?, showLabel?}] */
export function vbars(el, items, { height = 170 } = {}) {
  let max = 0, maxIdx = -1;
  items.forEach((it, i) => { if (it.value > max) { max = it.value; maxIdx = i; } });
  max = max || 1;
  el.innerHTML = `<div class="vbars" style="--h:${height}px">${items.map((it, i) => {
    const tipHtml = it.tip ?? `<div class="tip-title">${esc(it.label)}</div>${fmt(it.value)}`;
    return `<div class="vbar-col" data-tip="${esc(tipHtml)}">
      <div class="vbar-track"><div class="vbar${i === maxIdx ? ' is-max' : ''}" style="height:${((it.value / max) * 100).toFixed(2)}%;animation-delay:${i * 12}ms"></div></div>
      <span class="vbar-label">${it.showLabel === false ? '&nbsp;' : esc(it.label)}</span>
    </div>`;
  }).join('')}</div>`;
}

/* ---------------- horizontal bars (HTML) ---------------- */

/** items: [{label|html, value, color?, tip?, display?}] */
export function hbars(el, items, { valueFmt = fmt, max, empty = 'Нет данных' } = {}) {
  if (!items.length) { el.innerHTML = `<p class="empty-note">${esc(empty)}</p>`; return; }
  const m = max ?? Math.max(1, ...items.map((i) => i.value));
  el.innerHTML = `<ol class="hbars">${items.map((it, i) => `
    <li class="hbar"${it.tip ? ` data-tip="${esc(it.tip)}"` : ''}${it.attrs || ''}>
      <span class="hbar-rank">${i + 1}</span>
      <span class="hbar-main">
        <span class="hbar-text"><span class="hbar-label">${it.html ?? esc(it.label)}</span><span class="hbar-value">${it.display ?? valueFmt(it.value)}</span></span>
        <span class="hbar-track"><span class="hbar-fill" style="width:${Math.max(0.5, (it.value / m) * 100).toFixed(2)}%;${it.color ? `background:${it.color};` : ''}animation-delay:${i * 25}ms"></span></span>
      </span>
    </li>`).join('')}</ol>`;
}

/* ---------------- weekday × hour heatmap ---------------- */

export function heatmap(el, matrix, rowLabels, rowLong) {
  let max = 1;
  for (const r of matrix) for (const v of r) if (v > max) max = v;
  let html = '<div class="hm"><span></span>';
  for (let h = 0; h < 24; h++) html += `<span class="hm-col">${h % 3 === 0 ? h : ''}</span>`;
  matrix.forEach((row, r) => {
    html += `<span class="hm-row">${esc(rowLabels[r])}</span>`;
    row.forEach((v, h) => {
      const p = v ? Math.round(12 + Math.sqrt(v / max) * 88) : 0;
      const tipHtml = `<div class="tip-title">${esc(rowLong[r])}, ${h}:00–${h + 1}:00</div>${fmt(v)} сообщ.`;
      html += `<span class="hm-cell" style="--p:${p}%" data-tip="${esc(tipHtml)}"></span>`;
    });
  });
  el.innerHTML = html + '</div>';
}

/* ---------------- calendar heatmap ---------------- */

export function calendar(el, { start, values, fmtDay, monthsShort }) {
  const len = values.length;
  const end = start + len - 1;
  const y0 = new Date(start * DAY).getUTCFullYear();
  const y1 = new Date(end * DAY).getUTCFullYear();
  const nz = values.filter((v) => v > 0).sort((a, b) => a - b);
  const q = (p) => (nz.length ? nz[Math.min(nz.length - 1, Math.floor(p * nz.length))] : 1);
  const th = [q(0.25), q(0.5), q(0.75), q(0.93)];
  const level = (v) => (v <= 0 ? 0 : v <= th[0] ? 1 : v <= th[1] ? 2 : v <= th[2] ? 3 : 4);
  const S = 13, G = 3, L = 28, T = 16;

  let html = '';
  for (let y = y1; y >= y0; y--) {
    const ys = Math.floor(Date.UTC(y, 0, 1) / DAY);
    const ye = Math.floor(Date.UTC(y, 11, 31) / DAY);
    const off = (ys + 3) % 7;
    const cols = Math.ceil((ye - ys + 1 + off) / 7);
    const w = L + cols * S;
    const h = T + 7 * S;
    let cells = '';
    let sum = 0;
    for (let d = ys; d <= ye; d++) {
      const idx = d - ys + off;
      const c = Math.floor(idx / 7);
      const r = idx % 7;
      const inRange = d >= start && d <= end;
      const v = inRange ? values[d - start] : 0;
      sum += v;
      const tipAttr = inRange ? ` data-tip="${esc(`<div class="tip-title">${fmtDay(d)}</div>${fmt(v)} сообщ.`)}"` : '';
      cells += `<rect x="${L + c * S}" y="${T + r * S}" width="${S - G}" height="${S - G}" rx="2.5" class="cal-c ${inRange ? 'lv' + level(v) : 'lvx'}"${tipAttr}/>`;
    }
    let labels = '';
    for (let m = 0; m < 12; m++) {
      const d = Math.floor(Date.UTC(y, m, 1) / DAY);
      const c = Math.floor((d - ys + off) / 7);
      labels += `<text class="axis" x="${L + c * S}" y="10">${monthsShort[m]}</text>`;
    }
    labels += ['Пн', 'Ср', 'Пт'].map((t, i) => `<text class="axis" x="0" y="${T + i * 2 * S + 9}">${t}</text>`).join('');
    html += `<div class="cal-year"><div class="cal-head"><b>${y}</b><span>${fmt(sum)} сообщ.</span></div>
      <div class="cal-scroll"><svg class="cal-svg" viewBox="0 0 ${w} ${h}" style="min-width:${Math.round(w * 0.82)}px">${labels}${cells}</svg></div></div>`;
  }
  el.innerHTML = html + `<div class="cal-legend"><span>меньше</span>${[0, 1, 2, 3, 4].map((l) => `<i class="lv${l}"></i>`).join('')}<span>больше</span></div>`;
}

/* ---------------- donut ---------------- */

/** items: [{label, value, color}] */
export function donut(el, items, { centerValue = '', centerLabel = '' } = {}) {
  const total = items.reduce((a, b) => a + b.value, 0) || 1;
  const R = 70;
  const C = 2 * Math.PI * R;
  let acc = 0;
  const arcs = items.map((it) => {
    const len = (it.value / total) * C;
    const gap = items.length > 1 ? Math.min(2.2, len * 0.35) : 0;
    const tipHtml = `<div class="tip-title">${esc(it.label)}</div>${fmt(it.value)} · ${pctStr(it.value / total)}`;
    const s = `<circle class="donut-arc" r="${R}" cx="90" cy="90" style="stroke:${it.color}" stroke-dasharray="${Math.max(0.01, len - gap).toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-acc).toFixed(2)}" data-tip="${esc(tipHtml)}"/>`;
    acc += len;
    return s;
  }).join('');
  el.innerHTML = `<div class="donut">
    <svg class="donut-svg" viewBox="0 0 180 180"><circle r="${R}" cx="90" cy="90" class="donut-bg"/><g transform="rotate(-90 90 90)">${arcs}</g>
      <text x="90" y="88" text-anchor="middle" class="donut-value">${esc(centerValue)}</text>
      <text x="90" y="108" text-anchor="middle" class="donut-label">${esc(centerLabel)}</text></svg>
    <ul class="legend">${items.map((it) => `<li><i style="background:${it.color}"></i><span>${esc(it.label)}</span><b>${pctStr(it.value / total)}</b></li>`).join('')}</ul>
  </div>`;
}

export function pctStr(x) {
  if (!isFinite(x)) return '—';
  const v = x * 100;
  return (v > 0 && v < 1 ? nf1.format(v) : v < 10 ? nf1.format(v) : nf.format(Math.round(v))) + '%';
}

/* ---------------- reply matrix ---------------- */

export function matrixTable(el, { labels, colors, data }) {
  let max = 1;
  for (const r of data) for (const v of r) if (v > max) max = v;
  const initials = (s) => s.split(/\s+/).map((w) => [...w][0] || '').join('').slice(0, 2).toUpperCase();
  let html = '<div class="mx-wrap"><table class="mx"><thead><tr><th class="mx-corner"><span>кто ↓ · кому →</span></th>';
  labels.forEach((l, j) => { html += `<th title="${esc(l)}"><span class="mx-av" style="background:${colors[j]}">${esc(initials(l))}</span></th>`; });
  html += '</tr></thead><tbody>';
  data.forEach((row, i) => {
    html += `<tr><th class="mx-name"><i style="background:${colors[i]}"></i>${esc(labels[i])}</th>`;
    row.forEach((v, j) => {
      if (i === j) { html += '<td class="mx-self"></td>'; return; }
      const p = v ? Math.round(10 + Math.sqrt(v / max) * 80) : 0;
      const tipHtml = `<b>${esc(labels[i])}</b> → <b>${esc(labels[j])}</b><br>${fmt(v)} ответов`;
      html += `<td style="--p:${p}%" class="${p > 55 ? 'mx-dark' : ''}" data-tip="${esc(tipHtml)}">${v ? shortNum(v) : ''}</td>`;
    });
    html += '</tr>';
  });
  el.innerHTML = html + '</tbody></table></div>';
}

/* ---------------- word cloud ---------------- */

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function cloud(el, items, { onClick } = {}) {
  if (!items.length) { el.innerHTML = '<p class="empty-note">Недостаточно текста</p>'; return; }
  const max = items[0][1];
  const min = items[items.length - 1][1];
  const scale = (v) => (max === min ? 0.5 : Math.sqrt((v - min) / (max - min)));
  const arr = items.map(([w, c], rank) => ({ w, c, rank, h: hash(w) })).sort((a, b) => a.h - b.h);
  el.innerHTML = `<div class="cloud">${arr.map((x) => {
    const tipHtml = `<div class="tip-title">${esc(x.w)}</div>${fmt(x.c)} раз · место ${x.rank + 1}`;
    return `<button type="button" class="cloud-w t${Math.min(3, Math.floor(x.rank / 10))}" style="font-size:${(0.8 + scale(x.c) * 1.9).toFixed(2)}rem" data-word="${esc(x.w)}" data-tip="${esc(tipHtml)}">${esc(x.w)}</button>`;
  }).join('')}</div>`;
  el.onclick = (e) => {
    const b = e.target.closest('[data-word]');
    if (b && onClick) onClick(b.dataset.word);
  };
}

/* ---------------- emoji tiles ---------------- */

/** items: [[key, count]], label(key) → {glyph, name} */
export function tiles(el, items, { limit = 24, label = (k) => ({ glyph: k, name: k }), unit = '' } = {}) {
  if (!items.length) { el.innerHTML = '<p class="empty-note">Нет данных</p>'; return; }
  const max = items[0][1];
  const total = items.reduce((a, b) => a + b[1], 0);
  el.innerHTML = `<ol class="tiles">${items.slice(0, limit).map(([k, c], i) => {
    const l = label(k);
    const tipHtml = `<div class="tip-title">${esc(l.name)}</div>${fmt(c)}${unit} · ${pctStr(c / total)}`;
    return `<li class="tile${i < 3 ? ' tile-top' : ''}" data-tip="${esc(tipHtml)}" style="--p:${(c / max).toFixed(3)};animation-delay:${i * 18}ms">
      <span class="tile-glyph">${esc(l.glyph)}</span><span class="tile-count">${fmt(c)}</span></li>`;
  }).join('')}</ol>`;
}
