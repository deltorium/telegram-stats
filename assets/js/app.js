/**
 * Telegram Stats — интерфейс.
 */
import {
  PALETTE, fmt, fmt1, esc, pctStr, bindTips, hideTip,
  timeChart, vbars, hbars, heatmap, calendar, donut, matrixTable, cloud, tiles,
} from './charts.js';

const DAY = 86400000;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const KIND = {
  text: ['Текст', '#2a8bf2'], photo: ['Фото', '#f08a4b'], sticker: ['Стикеры', '#d4a22c'],
  voice: ['Голосовые', '#1fa67a'], videonote: ['Кружочки', '#17a5b8'], video: ['Видео', '#e2507a'],
  gif: ['GIF', '#b0735a'], audio: ['Аудио', '#5b74a6'], file: ['Файлы', '#8a8f99'], poll: ['Опросы', '#9c6b3f'],
  location: ['Геолокация', '#4f9e5d'], contact: ['Контакты', '#a27bb8'], game: ['Игры', '#c95f3a'], other: ['Прочее', '#b9b4a8'],
};
const CHAT_TYPE = {
  personal_chat: 'Личный чат', private_group: 'Группа', private_supergroup: 'Супергруппа',
  public_supergroup: 'Публичная супергруппа', private_channel: 'Канал', public_channel: 'Публичный канал',
  saved_messages: 'Избранное', bot_chat: 'Чат с ботом',
};
const ACTIONS = {
  phone_call: 'Звонки', group_call: 'Групповые звонки', invite_to_group_call: 'Приглашения в звонок',
  group_call_scheduled: 'Запланированные звонки', invite_members: 'Добавление участников',
  remove_members: 'Удаление участников', join_group_by_link: 'Вход по ссылке', join_group_by_request: 'Вход по заявке',
  pin_message: 'Закрепления', edit_group_title: 'Смена названия', edit_group_photo: 'Смена фото',
  delete_group_photo: 'Удаление фото', create_group: 'Создание группы', create_channel: 'Создание канала',
  migrate_to_supergroup: 'Переход в супергруппу', migrate_from_group: 'Переход из группы',
  score_in_game: 'Результаты в играх', clear_history: 'Очистка истории', set_messages_ttl: 'Автоудаление',
  topic_created: 'Новые темы', topic_edit: 'Изменение тем', boost_apply: 'Бусты', set_chat_theme: 'Смена темы',
  send_premium_gift: 'Подарки Premium', gift_code_prize: 'Подарочные коды', allow_sending_messages: 'Разрешение писать',
  suggest_profile_photo: 'Предложенные фото', edit_chat_wallpaper: 'Смена обоев', unknown: 'Другое',
};
const WD = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const WD_FULL = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];
const WD_ACC = ['понедельник', 'вторник', 'среду', 'четверг', 'пятницу', 'субботу', 'воскресенье'];
const M_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const M_FULL = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

const state = {
  ready: null,
  stats: null,
  filter: { from: null, to: null, user: -1 },
  gran: null,
  mode: 'users',
  sort: { key: 'msgs', dir: -1 },
  showAllPeople: false,
  colors: new Map(),
  word: '',
};

/* ------------------------------------------------------------------ */
/* Formatting helpers                                                  */
/* ------------------------------------------------------------------ */

const dtf = (o) => new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', ...o });
const F = {
  long: dtf({ day: 'numeric', month: 'long', year: 'numeric' }),
  short: dtf({ day: 'numeric', month: 'short', year: 'numeric' }),
  wd: dtf({ weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }),
  dm: dtf({ day: 'numeric', month: 'short' }),
  dt: dtf({ day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
};
const dayDate = (d) => new Date(d * DAY);
const fmtDay = (d) => F.long.format(dayDate(d));
const fmtDayShort = (d) => F.short.format(dayDate(d)).replace(' г.', '');
const fmtTs = (t) => F.dt.format(new Date(t)).replace(' г.', '');
const toInput = (d) => dayDate(d).toISOString().slice(0, 10);
const fromInput = (s) => (s ? Math.floor(Date.parse(s + 'T00:00:00Z') / DAY) : null);
const pct = pctStr;

function plural(n, forms) {
  const a = Math.abs(Math.round(n)) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b > 1 && b < 5) return forms[1];
  if (b === 1) return forms[0];
  return forms[2];
}
const pl = (n, forms) => `${fmt(n)} ${plural(n, forms)}`;
const W_MSG = ['сообщение', 'сообщения', 'сообщений'];
const W_DAY = ['день', 'дня', 'дней'];

function fmtDur(sec) {
  sec = Math.round(sec || 0);
  if (sec < 60) return `${sec} с`;
  const m = Math.floor(sec / 60);
  if (m < 60) return m < 10 && sec % 60 ? `${m} мин ${sec % 60} с` : `${m} мин`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${h} ч ${m % 60} мин` : `${h} ч`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d} д ${h % 24} ч` : `${d} д`;
}
const fmtMs = (ms) => fmtDur(ms / 1000);

function fmtSpan(days) {
  if (days < 45) return pl(days, W_DAY);
  const months = Math.round(days / 30.44);
  const y = Math.floor(months / 12);
  const m = months % 12;
  const parts = [];
  if (y) parts.push(pl(y, ['год', 'года', 'лет']));
  if (m) parts.push(pl(m, ['месяц', 'месяца', 'месяцев']));
  return parts.join(' ');
}

const userName = (u) => (state.ready && state.ready.users[u] && state.ready.users[u].name) || 'Удалённый аккаунт';
const colorOf = (u) => state.colors.get(u) || 'var(--other)';
const whoHtml = (u) => `<span class="who"><i style="background:${colorOf(u)}"></i>${esc(userName(u))}</span>`;

/* ------------------------------------------------------------------ */
/* Worker                                                              */
/* ------------------------------------------------------------------ */

const worker = new Worker(new URL('./worker.js', import.meta.url));
worker.onmessage = (e) => {
  const d = e.data;
  switch (d.type) {
    case 'progress': showLoader(d.stage, d.pct); break;
    case 'chats': hideLoader(); openPicker(d.list); break;
    case 'ready': onReady(d); break;
    case 'stats':
      hideLoader();
      setBusy(false);
      state.stats = d.stats;
      renderAll();
      break;
    case 'word': renderWordResult(d.result); break;
    case 'error':
      hideLoader();
      setBusy(false);
      showError(d.message);
      break;
  }
};
worker.onerror = (e) => { hideLoader(); showError('Ошибка обработки: ' + (e.message || 'неизвестная ошибка')); };

/* ------------------------------------------------------------------ */
/* Loading UI                                                          */
/* ------------------------------------------------------------------ */

function showLoader(stage, p) {
  $('#loader').hidden = false;
  $('#loader-stage').textContent = stage || 'Загрузка…';
  const bar = $('#loader-bar');
  if (p == null) {
    bar.parentElement.classList.add('indeterminate');
    bar.style.width = '';
  } else {
    bar.parentElement.classList.remove('indeterminate');
    bar.style.width = Math.round(p * 100) + '%';
  }
}
function hideLoader() { $('#loader').hidden = true; }

let busyTimer;
function setBusy(on) {
  clearTimeout(busyTimer);
  if (on) busyTimer = setTimeout(() => document.body.classList.add('is-busy'), 150);
  else document.body.classList.remove('is-busy');
}

function showError(msg) {
  if (!$('#report').hidden) {
    toast(msg);
    return;
  }
  const box = $('#error-box');
  box.textContent = msg;
  box.hidden = false;
}
function hideError() { $('#error-box').hidden = true; }

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.classList.add('out'), 4200);
  setTimeout(() => t.remove(), 4800);
}

function loadFile(file) {
  if (!file) return;
  if (!/\.json$/i.test(file.name) && file.type !== 'application/json') {
    showError('Нужен файл в формате JSON (обычно result.json). HTML-экспорт не поддерживается — при экспорте выберите формат «Машиночитаемый JSON».');
    return;
  }
  hideError();
  showLoader('Чтение файла…');
  worker.postMessage({ cmd: 'load', file });
}

/* ------------------------------------------------------------------ */
/* Chat picker (full account export)                                   */
/* ------------------------------------------------------------------ */

function openPicker(list) {
  const modal = $('#chat-picker');
  const ul = $('#picker-list');
  const search = $('#picker-search');
  const render = () => {
    const q = search.value.trim().toLowerCase();
    ul.innerHTML = list
      .filter((c) => !q || c.name.toLowerCase().includes(q))
      .map((c) => `<li><button type="button" data-index="${c.index}">
          <span class="pk-name">${esc(c.name)}</span>
          <span class="pk-meta">${esc(CHAT_TYPE[c.type] || 'Чат')} · ${pl(c.count, W_MSG)}</span>
        </button></li>`)
      .join('') || '<li class="empty-note">Ничего не найдено</li>';
  };
  search.value = '';
  search.oninput = render;
  render();
  modal.hidden = false;
  setTimeout(() => search.focus(), 50);
  ul.onclick = (e) => {
    const b = e.target.closest('[data-index]');
    if (!b) return;
    modal.hidden = true;
    showLoader('Обработка чата…');
    worker.postMessage({ cmd: 'pick', index: +b.dataset.index });
  };
}
$('#picker-close').onclick = () => { $('#chat-picker').hidden = true; };
$('#chat-picker').addEventListener('click', (e) => { if (e.target.id === 'chat-picker') e.currentTarget.hidden = true; });

/* ------------------------------------------------------------------ */
/* Ready / filters                                                     */
/* ------------------------------------------------------------------ */

function onReady(d) {
  state.ready = d;
  state.filter = { from: null, to: null, user: -1 };
  state.gran = null;
  state.word = '';
  state.showAllPeople = false;
  state.sort = { key: 'msgs', dir: -1 };

  state.colors = new Map();
  d.users
    .map((u, i) => ({ ...u, i }))
    .filter((u) => u.total > 0)
    .sort((a, b) => b.total - a.total)
    .forEach((u, rank) => { if (rank < PALETTE.length) state.colors.set(u.i, PALETTE[rank]); });

  $('#chat-name').textContent = d.meta.name;
  $('#chat-type').textContent = CHAT_TYPE[d.meta.type] || 'Чат';
  document.title = `${d.meta.name} — Telegram Stats`;

  const from = $('#f-from');
  const to = $('#f-to');
  for (const i of [from, to]) { i.min = toInput(d.minDay); i.max = toInput(d.maxDay); }
  from.value = toInput(d.minDay);
  to.value = toInput(d.maxDay);

  const opts = d.users
    .map((u, i) => ({ ...u, i }))
    .filter((u) => u.total > 0)
    .sort((a, b) => b.total - a.total);
  $('#f-user').innerHTML = `<option value="-1">Все участники (${fmt(opts.length)})</option>` +
    opts.map((u) => `<option value="${u.i}">${esc(u.name || 'Удалённый аккаунт')} — ${fmt(u.total)}</option>`).join('');
  $('#f-user').closest('.f-field').hidden = opts.length < 2;

  $('#word-input').value = '';
  resetWordResult();
  setPresetActive('all');

  $('#landing').hidden = true;
  $('#report').hidden = false;
  document.body.classList.add('has-report');
  window.scrollTo({ top: 0 });
}

function setPresetActive(key) {
  $$('#f-presets button').forEach((b) => b.classList.toggle('is-active', b.dataset.days === key));
}

let statsTimer;
function requestStats() {
  clearTimeout(statsTimer);
  statsTimer = setTimeout(() => {
    setBusy(true);
    worker.postMessage({ cmd: 'stats', filter: state.filter });
  }, 120);
}

function applyDates() {
  const d = state.ready;
  let a = fromInput($('#f-from').value);
  let b = fromInput($('#f-to').value);
  if (a != null && b != null && a > b) [a, b] = [b, a];
  state.filter.from = a == null || a <= d.minDay ? null : a;
  state.filter.to = b == null || b >= d.maxDay ? null : b;
  setPresetActive(state.filter.from == null && state.filter.to == null ? 'all' : '');
  requestStats();
}
$('#f-from').addEventListener('change', applyDates);
$('#f-to').addEventListener('change', applyDates);

$('#f-presets').addEventListener('click', (e) => {
  const b = e.target.closest('[data-days]');
  if (!b || !state.ready) return;
  const d = state.ready;
  if (b.dataset.days === 'all') {
    state.filter.from = null;
    state.filter.to = null;
    $('#f-from').value = toInput(d.minDay);
  } else {
    const from = Math.max(d.minDay, d.maxDay - +b.dataset.days + 1);
    state.filter.from = from > d.minDay ? from : null;
    state.filter.to = null;
    $('#f-from').value = toInput(from);
  }
  $('#f-to').value = toInput(d.maxDay);
  setPresetActive(b.dataset.days);
  requestStats();
});

function setUserFilter(u) {
  state.filter.user = u;
  $('#f-user').value = String(u);
  requestStats();
}
$('#f-user').addEventListener('change', (e) => setUserFilter(+e.target.value));

$('#f-reset').addEventListener('click', () => {
  const d = state.ready;
  state.filter = { from: null, to: null, user: -1 };
  $('#f-from').value = toInput(d.minDay);
  $('#f-to').value = toInput(d.maxDay);
  $('#f-user').value = '-1';
  setPresetActive('all');
  requestStats();
});

function updateFilterSummary(s) {
  const f = state.filter;
  const parts = [];
  if (f.from == null && f.to == null) parts.push('Всё время');
  else parts.push(`${fmtDayShort(f.from ?? state.ready.minDay)} — ${fmtDayShort(f.to ?? state.ready.maxDay)}`);
  if (f.user >= 0) parts.push(userName(f.user));
  $('#filter-summary').innerHTML = esc(parts.join(' · '));
  const active = f.from != null || f.to != null || f.user >= 0;
  $('#f-reset').hidden = !active;

  if (!s.empty) {
    $('#chat-range').textContent = `${fmtDay(s.range.start)} — ${fmtDay(s.range.end)} · ${fmtSpan(s.totals.spanDays)}`;
  } else {
    $('#chat-range').textContent = '';
  }
}

/* ------------------------------------------------------------------ */
/* Buckets for time series                                             */
/* ------------------------------------------------------------------ */

function keyOf(day, gran) {
  if (gran === 'day') return day;
  if (gran === 'week') return day - ((day + 3) % 7);
  const dt = dayDate(day);
  if (gran === 'month') return dt.getUTCFullYear() * 12 + dt.getUTCMonth();
  return dt.getUTCFullYear();
}
function labelOf(key, gran) {
  if (gran === 'day') {
    const d = dayDate(key);
    return { short: F.dm.format(d).replace('.', ''), long: F.wd.format(d).replace(' г.', '') };
  }
  if (gran === 'week') {
    const d = dayDate(key);
    return { short: F.dm.format(d).replace('.', ''), long: `Неделя с ${F.long.format(d).replace(' г.', '')}` };
  }
  if (gran === 'month') {
    const y = Math.floor(key / 12);
    const m = key % 12;
    return { short: `${M_SHORT[m]} ’${String(y).slice(2)}`, long: `${M_FULL[m]} ${y}` };
  }
  return { short: String(key), long: `${key} год` };
}
function makeBuckets(start, len, gran) {
  const keys = [];
  const map = new Int32Array(len);
  let last = null;
  for (let i = 0; i < len; i++) {
    const k = keyOf(start + i, gran);
    if (k !== last) { keys.push(k); last = k; }
    map[i] = keys.length - 1;
  }
  return {
    keys,
    labels: keys.map((k) => labelOf(k, gran)),
    agg(vals) {
      const out = new Array(keys.length).fill(0);
      for (let i = 0; i < len; i++) out[map[i]] += vals[i];
      return out;
    },
  };
}
const autoGran = (len) => (len > 540 ? 'month' : len > 100 ? 'week' : 'day');

/* ------------------------------------------------------------------ */
/* Rendering                                                           */
/* ------------------------------------------------------------------ */

function renderAll() {
  const s = state.stats;
  updateFilterSummary(s);
  $('#empty-state').hidden = !s.empty;
  $('#report-body').hidden = !!s.empty;
  if (s.empty) return;
  const steps = [renderOverview, renderActivity, renderTime, renderPeople, renderContent, renderWords, renderEmoji, renderInteractions, renderRecords];
  for (const fn of steps) {
    try { fn(s); } catch (err) { console.error(fn.name, err); }
  }
  if (state.word) runWord(state.word);
}

/* ---------- Overview ---------- */

function renderOverview(s) {
  const t = s.totals;
  const perDay = t.msgs / t.spanDays;
  const main = [
    { label: 'Сообщений', value: fmt(t.msgs), sub: `${fmt1(perDay)} в день в среднем` },
    { label: t.users === 1 ? 'Участник' : 'Участников', value: fmt(t.users), sub: state.filter.user >= 0 ? userName(state.filter.user) : 'писали хотя бы раз' },
    { label: 'Активных дней', value: fmt(t.activeDays), sub: `из ${pl(t.spanDays, W_DAY)} · ${pct(t.activeDays / t.spanDays)}` },
    { label: 'Слов', value: fmt(t.words), sub: `≈ ${fmt(Math.max(1, t.chars / 1800))} страниц текста` },
  ];
  $('#kpis-main').innerHTML = main.map((k, i) => `
    <div class="kpi card${i === 0 ? ' kpi-accent' : ''}">
      <span class="kpi-label">${esc(k.label)}</span>
      <b class="kpi-value">${esc(k.value)}</b>
      <span class="kpi-sub">${esc(k.sub)}</span>
    </div>`).join('');

  const rows = [
    ['Символов', fmt(t.chars), `${fmt1(t.chars / t.msgs)} на сообщение`],
    ['Уникальных слов', fmt(s.uniqueWords), 'без служебных'],
    ['Медиа', fmt(t.media), pct(t.media / t.msgs)],
    ['Голосовых', fmt(t.voice), t.voiceSec ? fmtDur(t.voiceSec) : ''],
    ['Кружочков', fmt(t.round), t.roundSec ? fmtDur(t.roundSec) : ''],
    ['Стикеров', fmt(t.stickers), pct(t.stickers / t.msgs)],
    ['Эмодзи', fmt(t.emojis), `${fmt1(t.emojis / t.msgs)} на сообщение`],
    ['Реакций', fmt(t.reactions), `${fmt1(t.reactions / t.msgs)} на сообщение`],
    ['Ответов (reply)', fmt(t.replies), pct(t.replies / t.msgs)],
    ['Пересланных', fmt(t.fwd), pct(t.fwd / t.msgs)],
    ['Отредактированных', fmt(t.edited), pct(t.edited / t.msgs)],
    ['Ссылок', fmt(t.links), ''],
    ['С вопросом', fmt(t.questions), pct(t.questions / t.msgs)],
    ['Самый активный день', fmt(s.busiestDays[0][1]), fmtDayShort(s.busiestDays[0][0])],
  ];
  $('#ledger').innerHTML = rows.map(([k, v, sub]) => `<div class="ledger-row"><dt>${esc(k)}</dt><dd><b>${esc(v)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</dd></div>`).join('');
}

/* ---------- Activity ---------- */

function renderActivity(s) {
  const { start, total, series } = s.daily;
  const len = total.length;
  const gran = state.gran || autoGran(len);
  $$('#gran-seg button').forEach((b) => b.classList.toggle('is-active', b.dataset.gran === gran));
  $$('#mode-seg button').forEach((b) => b.classList.toggle('is-active', b.dataset.mode === state.mode));
  $('#mode-seg').hidden = series.length < 2;

  const B = makeBuckets(start, len, gran);
  let ser;
  if (state.mode === 'users' && series.length >= 2) {
    ser = series.map((x) => ({ name: userName(x.u), color: colorOf(x.u), values: B.agg(x.values) }));
    const rest = total.map((v, i) => v - series.reduce((a, x) => a + x.values[i], 0));
    if (rest.some((v) => v > 0)) ser.push({ name: 'Остальные', color: 'var(--other)', values: B.agg(rest) });
  } else {
    const u = state.filter.user;
    ser = [{ name: u >= 0 ? userName(u) : 'Сообщений', color: u >= 0 ? colorOf(u) : 'var(--accent)', values: B.agg(total) }];
  }
  timeChart($('#chart-timeline'), { labels: B.labels, series: ser });
  $('#timeline-legend').innerHTML = ser.length > 1
    ? ser.map((x) => `<span><i style="background:${x.color}"></i>${esc(x.name)}</span>`).join('')
    : '';

  calendar($('#chart-calendar'), { start, values: total, fmtDay, monthsShort: M_SHORT });

  const Y = makeBuckets(start, len, 'year');
  const yv = Y.agg(total);
  vbars($('#chart-years'), Y.keys.map((y, i) => ({
    label: String(y), value: yv[i],
    tip: `<div class="tip-title">${y}</div>${pl(yv[i], W_MSG)}`,
  })));

  const moy = new Array(12).fill(0);
  for (let i = 0; i < len; i++) moy[dayDate(start + i).getUTCMonth()] += total[i];
  vbars($('#chart-moy'), moy.map((v, m) => ({
    label: M_SHORT[m], value: v,
    tip: `<div class="tip-title">${M_FULL[m]}</div>${pl(v, W_MSG)}`,
  })));
}

$('#gran-seg').addEventListener('click', (e) => {
  const b = e.target.closest('[data-gran]');
  if (!b || !state.stats) return;
  state.gran = b.dataset.gran;
  renderActivity(state.stats);
});
$('#mode-seg').addEventListener('click', (e) => {
  const b = e.target.closest('[data-mode]');
  if (!b || !state.stats) return;
  state.mode = b.dataset.mode;
  renderActivity(state.stats);
});

/* ---------- Time ---------- */

function renderTime(s) {
  heatmap($('#chart-heatmap'), s.hourWeek, WD, WD_FULL);
  const t = s.totals.msgs;
  vbars($('#chart-hours'), s.hours.map((v, h) => ({
    label: String(h), value: v, showLabel: h % 3 === 0,
    tip: `<div class="tip-title">${h}:00–${h + 1}:00</div>${pl(v, W_MSG)} · ${pct(v / t)}`,
  })));
  vbars($('#chart-weekdays'), s.weekdays.map((v, i) => ({
    label: WD[i], value: v,
    tip: `<div class="tip-title">${WD_FULL[i]}</div>${pl(v, W_MSG)} · ${pct(v / t)}`,
  })));

  const peakH = s.hours.indexOf(Math.max(...s.hours));
  const peakD = s.weekdays.indexOf(Math.max(...s.weekdays));
  const quietH = s.hours.indexOf(Math.min(...s.hours));
  const night = s.hours.slice(0, 6).reduce((a, b) => a + b, 0);
  const weekend = s.weekdays[5] + s.weekdays[6];
  $('#time-insights').innerHTML = [
    ['Пиковый час', `${peakH}:00–${peakH + 1}:00`],
    ['Самый тихий час', `${quietH}:00–${quietH + 1}:00`],
    ['Самый активный день', WD_FULL[peakD]],
    ['Ночью (0–6 ч)', pct(night / t)],
    ['В выходные', pct(weekend / t)],
  ].map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
}

/* ---------- People ---------- */

const COLS = [
  { key: 'name', label: 'Участник', get: (p) => userName(p.u).toLowerCase(), cell: (p) => whoHtml(p.u), cls: 'c-name' },
  { key: 'msgs', label: 'Сообщений', get: (p) => p.msgs, cell: (p, s, max) => `<span class="cell-bar" style="--w:${((p.msgs / max) * 100).toFixed(1)}%;--c:${colorOf(p.u)}"></span>${fmt(p.msgs)}` },
  { key: 'share', label: 'Доля', get: (p) => p.msgs, cell: (p, s) => pct(p.msgs / s.dateTotal) },
  { key: 'words', label: 'Слов', get: (p) => p.words, cell: (p) => fmt(p.words) },
  { key: 'avg', label: 'Слов / сообщ.', get: (p) => p.words / p.msgs, cell: (p) => fmt1(p.words / p.msgs) },
  { key: 'media', label: 'Медиа', get: (p) => p.media, cell: (p) => fmt(p.media) },
  { key: 'stickers', label: 'Стикеры', get: (p) => p.kinds.sticker || 0, cell: (p) => fmt(p.kinds.sticker || 0) },
  { key: 'voice', label: 'Голосовые', get: (p) => p.voiceSec, cell: (p) => (p.kinds.voice ? `${fmt(p.kinds.voice)} <small>${fmtDur(p.voiceSec)}</small>` : '—') },
  { key: 'replies', label: 'Ответов', get: (p) => p.replies, cell: (p) => fmt(p.replies) },
  { key: 'reactRecv', label: 'Реакций получено', get: (p) => p.reactRecv, cell: (p) => fmt(p.reactRecv) },
  { key: 'activeDays', label: 'Активных дней', get: (p) => p.activeDays, cell: (p) => fmt(p.activeDays) },
  { key: 'peakHour', label: 'Пик', get: (p) => p.peakHour, cell: (p) => `${p.peakHour}:00` },
  { key: 'first', label: 'Первое', get: (p) => p.first, cell: (p) => fmtDayShort(Math.floor(p.first / DAY)) },
  { key: 'last', label: 'Последнее', get: (p) => p.last, cell: (p) => fmtDayShort(Math.floor(p.last / DAY)) },
];

function renderPeopleTable(s) {
  const people = s.people;
  const dateTotal = people.reduce((a, p) => a + p.msgs, 0);
  const ctx = { dateTotal };
  const col = COLS.find((c) => c.key === state.sort.key) || COLS[1];
  const sorted = [...people].sort((a, b) => {
    const x = col.get(a), y = col.get(b);
    return (x < y ? -1 : x > y ? 1 : 0) * state.sort.dir;
  });
  const LIMIT = 25;
  const rows = state.showAllPeople ? sorted : sorted.slice(0, LIMIT);
  const max = people[0] ? people[0].msgs : 1;
  const sel = state.filter.user;
  $('#people-table').innerHTML = `<table class="ptable">
    <thead><tr><th class="c-rank">#</th>${COLS.map((c) => `<th data-key="${c.key}" class="${c.cls || ''}${state.sort.key === c.key ? ' is-sorted' : ''}" aria-sort="${state.sort.key === c.key ? (state.sort.dir > 0 ? 'ascending' : 'descending') : 'none'}">${esc(c.label)}${state.sort.key === c.key ? `<i>${state.sort.dir > 0 ? '↑' : '↓'}</i>` : ''}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((p) => `<tr data-u="${p.u}" class="${sel === p.u ? 'is-selected' : ''}${sel >= 0 && sel !== p.u ? ' is-dim' : ''}">
      <td class="c-rank">${people.indexOf(p) + 1}</td>${COLS.map((c) => `<td class="${c.cls || ''}">${c.cell(p, ctx, max)}</td>`).join('')}</tr>`).join('')}</tbody>
  </table>`;
  const more = $('#people-more');
  more.hidden = people.length <= LIMIT;
  more.textContent = state.showAllPeople ? 'Свернуть' : `Показать всех (${fmt(people.length)})`;
}

$('#people-table').addEventListener('click', (e) => {
  const th = e.target.closest('th[data-key]');
  if (th) {
    const key = th.dataset.key;
    if (state.sort.key === key) state.sort.dir *= -1;
    else state.sort = { key, dir: key === 'name' ? 1 : -1 };
    renderPeopleTable(state.stats);
    return;
  }
  const tr = e.target.closest('tr[data-u]');
  if (tr) {
    const u = +tr.dataset.u;
    setUserFilter(state.filter.user === u ? -1 : u);
  }
});
$('#people-more').addEventListener('click', () => {
  state.showAllPeople = !state.showAllPeople;
  renderPeopleTable(state.stats);
});

function renderPeople(s) {
  renderPeopleTable(s);
  const people = s.people;
  const total = people.reduce((a, p) => a + p.msgs, 0);
  const share = people.slice(0, 7).map((p) => ({ label: userName(p.u), value: p.msgs, color: colorOf(p.u) }));
  const rest = total - share.reduce((a, b) => a + b.value, 0);
  if (rest > 0) share.push({ label: `Остальные (${people.length - 7})`, value: rest, color: 'var(--other)' });
  donut($('#chart-share'), share, { centerValue: fmt(people.length), centerLabel: plural(people.length, ['участник', 'участника', 'участников']) });

  const starters = [...people].filter((p) => p.starts > 0).sort((a, b) => b.starts - a.starts).slice(0, 8);
  const startTotal = people.reduce((a, p) => a + p.starts, 0);
  hbars($('#chart-starters'), starters.map((p) => ({
    html: whoHtml(p.u), value: p.starts, color: colorOf(p.u),
    tip: `<b>${esc(userName(p.u))}</b><br>${fmt(p.starts)} разговоров · ${pct(p.starts / startTotal)}`,
  })));

  const resp = people.filter((p) => p.respCount >= 10).sort((a, b) => a.respMedian - b.respMedian).slice(0, 8);
  hbars($('#chart-response'), resp.map((p) => ({
    html: whoHtml(p.u), value: p.respMedian, color: colorOf(p.u), display: fmtMs(p.respMedian),
    tip: `<b>${esc(userName(p.u))}</b><br>медиана ${fmtMs(p.respMedian)} · ${fmt(p.respCount)} ответов`,
  })), { empty: 'Недостаточно диалогов' });

  renderAwards(s);
}

function renderAwards(s) {
  const people = s.people;
  const total = people.reduce((a, p) => a + p.msgs, 0);
  const min = Math.max(30, total * 0.02);
  const elig = people.filter((p) => p.msgs >= min);
  const best = (arr, f, dir = 1) => {
    let b = null, bv = null;
    for (const p of arr) {
      const v = f(p);
      if (v == null || !isFinite(v)) continue;
      if (b === null || (dir > 0 ? v > bv : v < bv)) { b = p; bv = v; }
    }
    if (!b || (dir > 0 && !(bv > 0))) return null;
    return { p: b, v: bv };
  };
  const list = [
    ['💬', 'Главный болтун', best(people, (p) => p.msgs), (v) => pl(v, W_MSG)],
    ['📜', 'Писатель', best(elig, (p) => p.words / p.msgs), (v) => `${fmt1(v)} слов в среднем`],
    ['🦉', 'Сова', best(elig, (p) => p.night / p.msgs), (v) => `${pct(v)} сообщений с 0 до 5 утра`],
    ['🌅', 'Жаворонок', best(elig, (p) => p.morning / p.msgs), (v) => `${pct(v)} сообщений с 5 до 9 утра`],
    ['⚡', 'Молния', best(people.filter((p) => p.respCount >= 10), (p) => p.respMedian, -1), (v) => `отвечает в среднем за ${fmtMs(v)}`],
    ['🚀', 'Заводила', best(people, (p) => p.starts), (v) => `начинает разговор: ${fmt(v)} раз`],
    ['🎙', 'Радиоведущий', best(people, (p) => p.voiceSec), (v) => `${fmtDur(v)} голосовых`],
    ['🃏', 'Стикерный маньяк', best(elig, (p) => (p.kinds.sticker || 0) / p.msgs), (v) => `${pct(v)} сообщений — стикеры`],
    ['😜', 'Эмодзи-мастер', best(elig, (p) => p.emojis / p.msgs), (v) => `${fmt1(v)} эмодзи на сообщение`],
    ['❓', 'Почемучка', best(elig, (p) => p.questions / p.msgs), (v) => `${pct(v)} сообщений с вопросом`],
    ['⭐', 'Любимец публики', best(elig, (p) => p.reactRecv / p.msgs), (v) => `${fmt1(v)} реакции на сообщение`],
    ['👏', 'Щедрый на реакции', best(people, (p) => p.reactGiven), (v) => `поставил(а) ${fmt(v)} реакций`],
    ['✏️', 'Перфекционист', best(elig, (p) => p.edited / p.msgs), (v) => `${pct(v)} сообщений отредактировано`],
    ['🔗', 'Ссылочник', best(people, (p) => p.links), (v) => `${fmt(v)} ссылок`],
    ['📨', 'Почтальон', best(people, (p) => p.fwd), (v) => `${fmt(v)} пересланных`],
  ].filter((x) => x[2]);
  $('#awards').innerHTML = list.map(([icon, title, a, text]) => `
    <div class="award">
      <span class="award-icon" aria-hidden="true">${icon}</span>
      <div><span class="award-title">${esc(title)}</span>${whoHtml(a.p.u)}<span class="award-text">${esc(text(a.v))}</span></div>
    </div>`).join('') || '<p class="empty-note">Недостаточно данных</p>';
}

/* ---------- Content ---------- */

function renderContent(s) {
  const t = s.totals;
  const kinds = Object.entries(s.kinds).sort((a, b) => b[1] - a[1]);
  const items = [];
  let other = 0;
  for (const [k, v] of kinds) {
    if (items.length < 8 && v / t.msgs >= 0.004) items.push({ label: (KIND[k] || [k])[0], value: v, color: (KIND[k] || [0, '#999'])[1] });
    else other += v;
  }
  if (other) items.push({ label: 'Другое', value: other, color: 'var(--other)' });
  donut($('#chart-kinds'), items, { centerValue: pct(t.media / t.msgs), centerLabel: 'медиа' });

  vbars($('#chart-length'), s.lenHist.map((b) => ({
    label: b.label, value: b.value,
    tip: `<div class="tip-title">${b.label} ${plural(b.label === '1' ? 1 : 5, ['слово', 'слова', 'слов'])}</div>${pl(b.value, W_MSG)}`,
  })));

  const media = [
    ['Фото', t.photos, ''],
    ['Видео', t.videos, ''],
    ['Голосовые', t.voice, t.voice ? `${fmtDur(t.voiceSec)} · ср. ${fmtDur(t.voiceSec / t.voice)}` : ''],
    ['Кружочки', t.round, t.round ? fmtDur(t.roundSec) : ''],
    ['Стикеры', t.stickers, ''],
    ['GIF', t.gifs, ''],
    ['Аудио', t.audio, ''],
    ['Файлы', t.files, ''],
    ['Опросы', t.polls, ''],
  ].filter((r) => r[1] > 0);
  $('#media-ledger').innerHTML = media.length
    ? media.map(([k, v, sub]) => `<div class="ledger-row"><dt>${k}</dt><dd><b>${fmt(v)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</dd></div>`).join('')
    : '<p class="empty-note">Медиа не отправлялись</p>';

  hbars($('#chart-domains'), s.domains.slice(0, 10).map(([d, c]) => ({ label: d, value: c })), { empty: 'Ссылок нет' });

  const tags = [...s.hashtags.map(([k, c]) => [k, c]), ...s.mentions.map(([k, c]) => [k.startsWith('@') || k.startsWith('#') ? k : k, c])]
    .sort((a, b) => b[1] - a[1]).slice(0, 10);
  hbars($('#chart-tags'), tags.map(([k, c]) => ({ label: k, value: c })), { empty: 'Хэштегов и упоминаний нет' });
}

/* ---------- Words ---------- */

function renderWords(s) {
  cloud($('#chart-cloud'), s.words.slice(0, 90), {
    onClick: (w) => {
      $('#word-input').value = w;
      runWord(w);
      $('#word-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
    },
  });
  hbars($('#chart-words'), s.words.slice(0, 20).map(([w, c]) => ({
    label: w, value: c, attrs: ` data-word="${esc(w)}" role="button" tabindex="0"`,
  })), { empty: 'Недостаточно текста' });
  $('#words-sub').textContent = `${fmt(s.uniqueWords)} уникальных слов без служебных. Нажмите на слово, чтобы увидеть его историю`;
}

$('#chart-words').addEventListener('click', (e) => {
  const li = e.target.closest('[data-word]');
  if (!li) return;
  $('#word-input').value = li.dataset.word;
  runWord(li.dataset.word);
});

$('#word-form').addEventListener('submit', (e) => {
  e.preventDefault();
  runWord($('#word-input').value);
});

function resetWordResult() {
  $('#word-summary').innerHTML = 'Введите слово или фразу — покажем, как часто и кто её использовал.';
  $('#word-summary').className = 'empty-note';
  $('#word-chart').hidden = true;
  $('#word-extra').innerHTML = '';
}

function runWord(q) {
  state.word = (q || '').trim();
  if (!state.word) { resetWordResult(); return; }
  $('#word-result').classList.add('is-loading');
  worker.postMessage({ cmd: 'word', word: state.word, filter: state.filter });
}

function renderWordResult(r) {
  $('#word-result').classList.remove('is-loading');
  if (!r) { resetWordResult(); return; }
  if (!r.count) {
    $('#word-summary').className = 'empty-note';
    $('#word-summary').innerHTML = `«${esc(r.query)}» не встречается за выбранный период.`;
    $('#word-chart').hidden = true;
    $('#word-extra').innerHTML = '';
    return;
  }
  $('#word-summary').className = 'word-summary';
  const firstAuthor = userName(r.firstU);
  $('#word-summary').innerHTML = `<b>«${esc(r.query)}»</b> — ${fmt(r.count)} ${plural(r.count, ['раз', 'раза', 'раз'])} в ${pl(r.msgs, W_MSG).replace(/сообщение$/, 'сообщении').replace(/сообщения$/, 'сообщениях').replace(/сообщений$/, 'сообщениях')}. Впервые — ${fmtTs(r.firstT)}, ${esc(firstAuthor)}${firstAuthor.endsWith('.') ? '' : '.'}`;

  const len = r.values.length;
  const gran = len > 400 ? 'month' : len > 90 ? 'week' : 'day';
  const B = makeBuckets(r.start, len, gran);
  let ser;
  if (r.series.length > 1) {
    ser = r.series.map((x) => ({ name: userName(x.u), color: colorOf(x.u), values: B.agg(x.values) }));
    const rest = r.values.map((v, i) => v - r.series.reduce((a, x) => a + x.values[i], 0));
    if (rest.some((v) => v > 0)) ser.push({ name: 'Остальные', color: 'var(--other)', values: B.agg(rest) });
  } else {
    ser = [{ name: `«${r.query}»`, color: 'var(--accent)', values: B.agg(r.values) }];
  }
  const chart = $('#word-chart');
  chart.hidden = false;
  timeChart(chart, { labels: B.labels, series: ser, height: 200 });

  let extra = '';
  if (r.people.length > 1) {
    extra += '<div><h4>Кто пишет чаще</h4><div id="word-people"></div></div>';
  }
  if (r.forms && r.forms.length > 1) {
    extra += `<div><h4>Формы слова</h4><div class="chips">${r.forms.map(([w, c]) => `<span class="chip">${esc(w)} <b>${fmt(c)}</b></span>`).join('')}</div></div>`;
  }
  $('#word-extra').innerHTML = extra;
  if (r.people.length > 1) {
    hbars($('#word-people'), r.people.slice(0, 5).map(([u, c]) => ({ html: whoHtml(u), value: c, color: colorOf(u) })));
  }
}

/* ---------- Emoji ---------- */

const reactionLabel = (k) => (k === 'custom' ? { glyph: '◆', name: 'Кастомные эмодзи' } : k === 'paid' ? { glyph: '⭐', name: 'Платные звёзды' } : { glyph: k, name: k });

function renderEmoji(s) {
  tiles($('#chart-emojis'), s.emojis, { limit: 20 });
  tiles($('#chart-stickers'), s.stickers, { limit: 20 });
  tiles($('#chart-reactions'), s.reactions, { limit: 20, label: reactionLabel });
  const list = $('#top-reacted');
  list.innerHTML = s.topReacted.length ? s.topReacted.map(msgCard).join('') : '<p class="empty-note">Реакций пока нет</p>';
}

function msgBody(m) {
  if (m.text) return esc(m.text);
  const k = (KIND[m.kind] || ['Сообщение'])[0];
  const extra = m.stk ? ' ' + m.stk : m.dur ? ', ' + fmtDur(m.dur) : '';
  return `<span class="msg-kind">[${esc(k.toLowerCase())}${esc(extra)}]</span>`;
}

function msgCard(m) {
  const reacts = m.reacts ? `<footer class="msg-reacts">${m.reacts.sort((a, b) => b[1] - a[1]).map(([k, c]) => `<span>${esc(reactionLabel(k).glyph)} ${fmt(c)}</span>`).join('')}</footer>` : '';
  return `<article class="msg">
    <header>${whoHtml(m.u)}<time>${fmtTs(m.t)}</time></header>
    <p class="msg-text">${msgBody(m)}</p>
    ${reacts}
  </article>`;
}

/* ---------- Interactions ---------- */

function renderInteractions(s) {
  const mx = s.matrix;
  const hasReplies = mx.data.some((r) => r.some((v) => v > 0));
  if (mx.users.length >= 2 && hasReplies) {
    matrixTable($('#chart-matrix'), { labels: mx.users.map(userName), colors: mx.users.map(colorOf), data: mx.data });
  } else {
    $('#chart-matrix').innerHTML = '<p class="empty-note">Недостаточно ответов между участниками</p>';
  }
  const rb = [...s.people].filter((p) => p.repliedBy > 0).sort((a, b) => b.repliedBy - a.repliedBy).slice(0, 8);
  hbars($('#chart-replied'), rb.map((p) => ({
    html: whoHtml(p.u), value: p.repliedBy, color: colorOf(p.u),
    tip: `<b>${esc(userName(p.u))}</b><br>${fmt(p.repliedBy)} ответов на ${pl(p.msgs, W_MSG)}`,
  })), { empty: 'Ответов нет' });

  const sv = s.services;
  const card = $('#card-services');
  card.hidden = !sv.actions.length;
  if (!sv.actions.length) return;
  const c = sv.calls;
  const rows = [];
  if (c.count) {
    rows.push(['Звонков', fmt(c.count), c.missed ? `${fmt(c.missed)} пропущено` : '']);
    rows.push(['Общая длительность', fmtDur(c.sec), '']);
    const ok = c.count - c.missed;
    if (ok > 0) rows.push(['Средний звонок', fmtDur(c.sec / ok), '']);
  }
  const get = (a) => (sv.actions.find((x) => x[0] === a) || [0, 0])[1];
  const joined = get('invite_members') + get('join_group_by_link') + get('join_group_by_request');
  if (joined) rows.push(['Вступлений', fmt(joined), '']);
  if (get('remove_members')) rows.push(['Выходов и удалений', fmt(get('remove_members')), '']);
  if (get('pin_message')) rows.push(['Закреплений', fmt(get('pin_message')), '']);
  $('#services-ledger').innerHTML = rows.length
    ? rows.map(([k, v, sub]) => `<div class="ledger-row"><dt>${k}</dt><dd><b>${esc(v)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</dd></div>`).join('')
    : '<p class="empty-note">Звонков нет</p>';
  hbars($('#chart-actions'), sv.actions.slice(0, 8).map(([a, n]) => ({ label: ACTIONS[a] || a, value: n })));
}

/* ---------- Records ---------- */

function renderRecords(s) {
  const facts = [];
  const [bd, bc] = s.busiestDays[0];
  facts.push(['Самый активный день', pl(bc, W_MSG), fmtDay(bd)]);
  if (s.busiestHour.count) {
    const h = new Date(s.busiestHour.t).getUTCHours();
    facts.push(['Самый жаркий час', pl(s.busiestHour.count, W_MSG), `${fmtDay(Math.floor(s.busiestHour.t / DAY))}, ${h}:00–${h + 1}:00`]);
  }
  facts.push(['Самая длинная серия', `${pl(s.streak.len, W_DAY)} подряд`, `${fmtDayShort(s.streak.start)} — ${fmtDayShort(s.streak.end)}`]);
  if (s.silence.ms > 0) facts.push(['Самое долгое затишье', fmtMs(s.silence.ms), `${fmtTs(s.silence.a)} — ${fmtTs(s.silence.b)}`]);
  if (s.monologue.len > 1 && state.filter.user < 0) facts.push(['Рекордный монолог', `${pl(s.monologue.len, W_MSG)} подряд`, `${userName(s.monologue.u)}, ${fmtTs(s.monologue.t)}`]);
  const t = s.totals;
  facts.push(['В среднем в активный день', pl(t.msgs / t.activeDays, W_MSG), `${pct(t.activeDays / t.spanDays)} дней с сообщениями`]);

  $('#facts').innerHTML = facts.map(([k, v, sub]) => `
    <div class="fact card"><span class="fact-label">${esc(k)}</span><b class="fact-value">${esc(v)}</b><span class="fact-sub">${esc(sub)}</span></div>`).join('') +
    `<div class="fact card fact-msg"><span class="fact-label">Первое сообщение</span>${msgCard(s.first)}</div>`;

  hbars($('#chart-busiest'), s.busiestDays.filter((d) => d[1] > 0).map(([d, c]) => ({
    label: F.wd.format(dayDate(d)).replace(' г.', ''), value: c,
  })));
  $('#longest').innerHTML = s.longest.slice(0, 3).map((m) => msgCard(m).replace('<header>', `<header><span class="msg-badge">${fmt(m.cc)} симв.</span>`)).join('') || '<p class="empty-note">Нет текстовых сообщений</p>';
}

/* ------------------------------------------------------------------ */
/* Static UI wiring                                                    */
/* ------------------------------------------------------------------ */

bindTips(document);

const input = $('#file-input');
input.addEventListener('change', () => loadFile(input.files[0]));

const dz = $('#dropzone');
let dragDepth = 0;
addEventListener('dragenter', (e) => {
  if (!e.dataTransfer || ![...e.dataTransfer.types].includes('Files')) return;
  e.preventDefault();
  dragDepth++;
  document.body.classList.add('is-dragging');
});
addEventListener('dragover', (e) => { e.preventDefault(); });
addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) document.body.classList.remove('is-dragging');
});
addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  document.body.classList.remove('is-dragging');
  const f = e.dataTransfer && e.dataTransfer.files[0];
  if (f) loadFile(f);
});
dz.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
dz.tabIndex = 0;

$('#demo-btn').addEventListener('click', () => {
  hideError();
  showLoader('Генерация демо-чата…');
  worker.postMessage({ cmd: 'demo' });
});

$('#new-file-btn').addEventListener('click', () => {
  $('#report').hidden = true;
  $('#landing').hidden = false;
  document.body.classList.remove('has-report');
  document.title = 'Telegram Stats — статистика чата по JSON-экспорту Telegram';
  input.value = '';
  hideTip();
  window.scrollTo({ top: 0 });
});
$('#print-btn').addEventListener('click', () => window.print());

$('#theme-toggle').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  localStorage.setItem('tgs-theme', next);
  document.querySelector('meta[name="theme-color"]').content = next === 'dark' ? '#121722' : '#f7f4ee';
});

// Подсветка текущего раздела в навигации
const navLinks = $$('#section-nav a');
const io = new IntersectionObserver((entries) => {
  for (const en of entries) {
    if (en.isIntersecting) {
      navLinks.forEach((a) => a.classList.toggle('is-active', a.getAttribute('href') === '#' + en.target.id));
    }
  }
}, { rootMargin: '-30% 0px -60% 0px' });
$$('#report-body > .block').forEach((b) => io.observe(b));

// Мини-тепловая карта на превью
(function previewGrid() {
  const g = $('#pv-grid');
  if (!g) return;
  let html = '';
  for (let r = 0; r < 7; r++) {
    for (let h = 0; h < 24; h++) {
      const base = Math.max(0, Math.sin(((h - 6) / 24) * Math.PI * 2 - 0.6) * 0.55 + 0.45 + (r >= 5 ? 0.12 : 0));
      const v = Math.min(1, base * (0.7 + ((r * 31 + h * 17) % 10) / 25));
      html += `<i style="--p:${Math.round(v * 100)}%"></i>`;
    }
  }
  g.innerHTML = html;
})();
