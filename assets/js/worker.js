'use strict';
/**
 * Telegram Stats — обработчик данных (Web Worker).
 *
 * Разбирает JSON-экспорт Telegram Desktop (result.json), нормализует сообщения
 * и считает статистику. Всё выполняется локально в браузере — данные никуда
 * не отправляются.
 *
 * Время берётся из поля `date` (локальное время машины, на которой делался
 * экспорт) и хранится как «псевдо-UTC» миллисекунды, чтобы часы и дни совпадали
 * с тем, что видно в самом Telegram.
 */

const DAY = 86400000;
const HOUR = 3600000;
const CONVO_GAP = 6 * HOUR; // пауза, после которой начинается новый «разговор»

const WORD_RE = /[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu;
const EMOJI_RE = /\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3|\p{Extended_Pictographic}(?:\uFE0F|[\u{1F3FB}-\u{1F3FF}])*(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|[\u{1F3FB}-\u{1F3FF}])*)*/gu;
const URL_RE = /https?:\/\/[^\s<>"']+/gi;
const MENTION_RE = /@[\w\d_]+/g;

const STOP = new Set((
  // русский
  'это эта эти этот этого этой этим этом этих тот той тем том тех те того так как что чтобы чтоб кто где там тут здесь ' +
  'для без про при под над перед после через между около вокруг его ее её них ним ней нам вам вас нас нем тебя тебе себя ' +
  'себе меня мне мной тобой собой свой своя свои свою своё свое своих мой моя мои мою моё мое моих твой твоя твои твою ' +
  'наш наша наши ваш ваша ваши весь вся все всё всех всем всеми всего был была было были будет буду будем будут будешь ' +
  'быть есть нет еще ещё уже или либо нибудь тоже также только очень просто даже ведь вообще кстати типа короче ладно ' +
  'давай щас сейчас потом тогда куда откуда зачем почему когда если потому поэтому чем чего чему какой какая какие какое ' +
  'каким какую который которая которые которых которое которую она они оно мы вы ты он сам сама сами самое самый ' +
  'может можно надо нужно хотя хоть раз два три много мало более менее итак вот ага угу неа нее него ничего никто ' +
  'никогда всегда иногда уж бы же ли ну да не ни но из за до от по со во ко об на ли лишь пока разве будто словно ' +
  'тебя вроде какой-то что-то кто-то где-то как-то чтото чето чет чё че шо что-нибудь сюда туда отсюда оттуда ' +
  'этому этою такой такая такие такое такую таких столько сколько ' +
  // english
  'the and for are but not you all any can had her was one our out has him his how its may new now old see two who did ' +
  'get got let say she too use that with have this will your from they know want been good much some time very when come ' +
  'here just like long make many more only over such take than them well were what there their about would these other ' +
  'which could then into also dont don\'t it\'s i\'m im yes yeah okay http https www com org net'
).split(/\s+/).filter(Boolean));

let CHATS = null;
let DATA = null;

const post = (type, payload = {}) => self.postMessage({ type, ...payload });

self.onmessage = async (e) => {
  const d = e.data;
  try {
    switch (d.cmd) {
      case 'load': {
        post('progress', { stage: 'Чтение файла…' });
        const text = await d.file.text();
        post('progress', { stage: 'Разбор JSON…' });
        let json;
        try {
          json = JSON.parse(text);
        } catch {
          throw new Error('Не удалось разобрать JSON. Убедитесь, что это файл result.json из экспорта Telegram в формате «Машиночитаемый JSON».');
        }
        handleRoot(json);
        break;
      }
      case 'demo':
        post('progress', { stage: 'Генерация демо-чата…' });
        handleRoot(makeDemo());
        break;
      case 'pick':
        openChat(CHATS[d.index]);
        break;
      case 'stats':
        post('progress', { stage: 'Подсчёт статистики…' });
        post('stats', { stats: compute(d.filter) });
        break;
      case 'word':
        post('word', { result: wordTrend(d.word, d.filter) });
        break;
    }
  } catch (err) {
    post('error', { message: (err && err.message) || String(err) });
  }
};

/* ------------------------------------------------------------------ */
/* Загрузка                                                            */
/* ------------------------------------------------------------------ */

function chatName(c) {
  if (c.name) return c.name;
  if (c.type === 'saved_messages') return 'Избранное';
  return 'Без названия';
}

function handleRoot(json) {
  if (json && Array.isArray(json.messages)) return openChat(json);
  const list = [
    ...((json && json.chats && json.chats.list) || []),
    ...((json && json.left_chats && json.left_chats.list) || []),
  ].filter((c) => Array.isArray(c.messages) && c.messages.length);
  if (!list.length) {
    throw new Error('В файле не найдено сообщений. Нужен result.json из экспорта чата Telegram Desktop в формате JSON.');
  }
  if (list.length === 1) return openChat(list[0]);
  CHATS = list;
  post('chats', {
    list: list
      .map((c, i) => ({ index: i, name: chatName(c), type: c.type, count: c.messages.length }))
      .sort((a, b) => b.count - a.count),
  });
}

function parseDate(r) {
  const s = r.date;
  if (typeof s === 'string' && s.length >= 19) {
    const t = Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), +s.slice(11, 13), +s.slice(14, 16), +s.slice(17, 19));
    if (!Number.isNaN(t)) return t;
  }
  if (r.date_unixtime) return +r.date_unixtime * 1000;
  return null;
}

function domainOf(u) {
  if (!u) return null;
  let s = String(u).trim().toLowerCase();
  if (/^(mailto|tg|tel):/.test(s)) return null;
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, '');
  s = s.split(/[/?#:]/)[0].replace(/^www\./, '');
  return s && s.includes('.') ? s : null;
}

function pushTo(obj, key, v) {
  if (!v) return;
  (obj[key] || (obj[key] = [])).push(v);
}

function extractText(r) {
  const out = { text: '', links: null, mentions: null, hashtags: null };
  const parts = Array.isArray(r.text_entities) ? r.text_entities : Array.isArray(r.text) ? r.text : null;
  if (parts) {
    let text = '';
    for (const p of parts) {
      if (typeof p === 'string') { text += p; continue; }
      if (!p) continue;
      const tx = typeof p.text === 'string' ? p.text : '';
      text += tx;
      switch (p.type) {
        case 'link': pushTo(out, 'links', domainOf(tx)); break;
        case 'text_link': pushTo(out, 'links', domainOf(p.href || tx)); break;
        case 'mention': pushTo(out, 'mentions', tx.toLowerCase()); break;
        case 'mention_name': pushTo(out, 'mentions', tx); break;
        case 'hashtag': pushTo(out, 'hashtags', tx.toLowerCase()); break;
      }
    }
    out.text = text;
  } else if (typeof r.text === 'string') {
    out.text = r.text;
    if (r.text.includes('http')) {
      const m = r.text.match(URL_RE);
      if (m) for (const u of m) pushTo(out, 'links', domainOf(u));
    }
  }
  return out;
}

function kindOf(r) {
  if (r.media_type) {
    return {
      sticker: 'sticker', voice_message: 'voice', video_message: 'videonote',
      video_file: 'video', animation: 'gif', audio_file: 'audio',
    }[r.media_type] || 'file';
  }
  if (r.photo) return 'photo';
  if (r.file) {
    const mt = r.mime_type || '';
    if (mt.startsWith('video/')) return 'video';
    if (mt.startsWith('image/')) return 'photo';
    if (mt.startsWith('audio/')) return 'audio';
    return 'file';
  }
  if (r.poll) return 'poll';
  if (r.location_information || r.place_name) return 'location';
  if (r.contact_information) return 'contact';
  if (r.game_title) return 'game';
  return 'text';
}

/** Каноничный вид эмодзи: без VS16 для подсчёта, с VS16 для отображения одиночных BMP-символов. */
function normEmoji(e) {
  const base = e.replace(/\uFE0F/g, '');
  const cps = [...base];
  if (cps.length === 1 && base.codePointAt(0) < 0x1f000) return base + '\uFE0F';
  return base;
}

function openChat(chat) {
  const users = [];
  const userIdx = new Map();
  const getUser = (id, name) => {
    const key = id || ('name:' + (name || '?'));
    let i = userIdx.get(key);
    if (i === undefined) {
      i = users.length;
      userIdx.set(key, i);
      users.push({ id: key, name: name || null, total: 0 });
    } else if (name) {
      users[i].name = name; // берём самое свежее имя
    }
    return i;
  };

  const raw = chat.messages;
  const n = raw.length;
  const msgs = [];
  const services = [];
  const idUser = new Map();

  for (let k = 0; k < n; k++) {
    const r = raw[k];
    if (k % 25000 === 0) post('progress', { stage: 'Обработка сообщений…', pct: k / n });
    if (!r) continue;
    const t = parseDate(r);
    if (t == null) continue;
    const day = Math.floor(t / DAY);

    if (r.type === 'service') {
      services.push({
        t, day,
        action: r.action || 'unknown',
        u: (r.actor_id || r.actor) ? getUser(r.actor_id, r.actor) : -1,
        dur: r.duration_seconds || 0,
        reason: r.discard_reason || null,
      });
      continue;
    }
    if (r.type !== 'message') continue;

    const u = getUser(r.from_id, r.from);
    users[u].total++;
    idUser.set(r.id, u);

    const { text, links, mentions, hashtags } = extractText(r);
    let kind = kindOf(r);
    if (kind === 'text' && !text) kind = 'other';

    let wc = 0;
    if (text) {
      const mm = text.match(WORD_RE);
      wc = mm ? mm.length : 0;
    }

    let react = 0, reacts = null, giv = null;
    if (Array.isArray(r.reactions)) {
      reacts = [];
      for (const re of r.reactions) {
        const key = re.type === 'emoji' && re.emoji ? normEmoji(re.emoji) : re.type === 'paid' ? 'paid' : 'custom';
        const c = re.count || 0;
        react += c;
        reacts.push([key, c]);
        if (Array.isArray(re.recent)) {
          for (const rc of re.recent) (giv || (giv = [])).push(getUser(rc.from_id, rc.from));
        }
      }
      if (!reacts.length) reacts = null;
    }

    const d = new Date(t);
    msgs.push({
      id: r.id,
      t, day,
      h: d.getUTCHours(),
      wd: (d.getUTCDay() + 6) % 7,
      u,
      kind,
      text,
      wc,
      cc: text.length,
      q: text.includes('?'),
      emo: text ? text.match(EMOJI_RE) : null,
      reply: r.reply_to_message_id || 0,
      fwd: !!r.forwarded_from,
      edited: !!(r.edited || r.edited_unixtime),
      react, reacts, giv,
      dur: r.duration_seconds || 0,
      stk: kind === 'sticker' ? normEmoji(r.sticker_emoji || '❔') : null,
      links, mentions, hashtags,
    });
  }

  if (!msgs.length) throw new Error('В этом чате нет обычных сообщений — только служебные.');
  msgs.sort((a, b) => a.t - b.t);
  services.sort((a, b) => a.t - b.t);

  DATA = {
    meta: { name: chatName(chat), type: chat.type || null, id: chat.id || null },
    users, msgs, services, idUser,
    minDay: msgs[0].day,
    maxDay: msgs[msgs.length - 1].day,
  };

  post('ready', {
    meta: DATA.meta,
    users: users.map((x) => ({ name: x.name, total: x.total })),
    minDay: DATA.minDay,
    maxDay: DATA.maxDay,
    total: msgs.length,
  });
  post('progress', { stage: 'Подсчёт статистики…' });
  post('stats', { stats: compute({}) });
}

/* ------------------------------------------------------------------ */
/* Подсчёт статистики                                                  */
/* ------------------------------------------------------------------ */

const inc = (map, k, by = 1) => map.set(k, (map.get(k) || 0) + by);
const top = (map, n) => [...map].sort((a, b) => b[1] - a[1]).slice(0, n);

function countWords(text, map) {
  let t = text;
  if (t.includes('://')) t = t.replace(URL_RE, ' ');
  if (t.includes('@')) t = t.replace(MENTION_RE, ' ');
  WORD_RE.lastIndex = 0;
  let m;
  while ((m = WORD_RE.exec(t))) {
    let w = m[0];
    if (w.length < 3) continue;
    w = w.toLowerCase();
    if (w.includes('ё')) w = w.replace(/ё/g, 'е');
    if (STOP.has(w)) continue;
    const c0 = w.charCodeAt(0);
    if (c0 >= 48 && c0 <= 57) continue; // числа
    map.set(w, (map.get(w) || 0) + 1);
  }
}

function slimMsg(m) {
  return {
    id: m.id, u: m.u, t: m.t, kind: m.kind,
    text: m.text.length > 700 ? m.text.slice(0, 700) + '…' : m.text,
    cc: m.cc, wc: m.wc, react: m.react, reacts: m.reacts, stk: m.stk, dur: m.dur,
  };
}

function selectByFilter(f) {
  const from = f.from ?? -Infinity;
  const to = f.to ?? Infinity;
  const uf = f.user ?? -1;
  const dm = [];
  for (const m of DATA.msgs) if (m.day >= from && m.day <= to) dm.push(m);
  const sel = uf >= 0 ? dm.filter((m) => m.u === uf) : dm;
  return { dm, sel, from, to, uf };
}

function compute(f = {}) {
  const D = DATA;
  const { dm, sel, from, to, uf } = selectByFilter(f);
  if (!sel.length) return { empty: true };

  /* ---- 1. Участники (по диапазону дат, без фильтра по участнику) ---- */
  const P = new Map();
  const person = (u) => {
    let p = P.get(u);
    if (!p) {
      p = {
        u, msgs: 0, words: 0, chars: 0, media: 0, kinds: {}, voiceSec: 0, roundSec: 0,
        fwd: 0, edited: 0, links: 0, emojis: 0, questions: 0, reactRecv: 0, reactGiven: 0,
        first: 0, last: 0, days: new Set(), hours: new Array(24).fill(0),
        starts: 0, replies: 0, repliedBy: 0, resp: [],
      };
      P.set(u, p);
    }
    return p;
  };
  const pairs = new Map();
  let prev = null, run = 0, runStart = 0;
  let mono = { u: -1, len: 0, t: 0 };

  for (const m of dm) {
    const p = person(m.u);
    if (!p.msgs) p.first = m.t;
    p.last = m.t;
    p.msgs++;
    p.words += m.wc;
    p.chars += m.cc;
    p.kinds[m.kind] = (p.kinds[m.kind] || 0) + 1;
    if (m.kind !== 'text' && m.kind !== 'other') p.media++;
    if (m.kind === 'voice') p.voiceSec += m.dur;
    else if (m.kind === 'videonote') p.roundSec += m.dur;
    if (m.fwd) p.fwd++;
    if (m.edited) p.edited++;
    if (m.links) p.links += m.links.length;
    if (m.emo) p.emojis += m.emo.length;
    if (m.q) p.questions++;
    p.reactRecv += m.react;
    if (m.giv) for (const g of m.giv) person(g).reactGiven++;
    p.days.add(m.day);
    p.hours[m.h]++;

    if (m.reply) {
      p.replies++;
      const tu = D.idUser.get(m.reply);
      if (tu !== undefined && tu !== m.u) {
        person(tu).repliedBy++;
        inc(pairs, m.u * 1048576 + tu);
      }
    }

    if (!prev || m.t - prev.t >= CONVO_GAP) p.starts++;
    else if (prev.u !== m.u) p.resp.push(m.t - prev.t);

    if (prev && prev.u === m.u) run++;
    else { run = 1; runStart = m.t; }
    if (run > mono.len) mono = { u: m.u, len: run, t: runStart };
    prev = m;
  }

  const people = [...P.values()]
    .filter((p) => p.msgs > 0)
    .map((p) => {
      const resp = p.resp.sort((a, b) => a - b);
      let peak = 0;
      for (let h = 1; h < 24; h++) if (p.hours[h] > p.hours[peak]) peak = h;
      let night = 0, morning = 0;
      for (let h = 0; h < 5; h++) night += p.hours[h];
      for (let h = 5; h < 9; h++) morning += p.hours[h];
      return {
        u: p.u, msgs: p.msgs, words: p.words, chars: p.chars, media: p.media, kinds: p.kinds,
        voiceSec: p.voiceSec, roundSec: p.roundSec, fwd: p.fwd, edited: p.edited, links: p.links,
        emojis: p.emojis, questions: p.questions, reactRecv: p.reactRecv, reactGiven: p.reactGiven,
        first: p.first, last: p.last, activeDays: p.days.size, peakHour: peak, hours: p.hours,
        starts: p.starts, replies: p.replies, repliedBy: p.repliedBy,
        respMedian: resp.length ? resp[resp.length >> 1] : null, respCount: resp.length,
        night, morning,
      };
    })
    .sort((a, b) => b.msgs - a.msgs);

  const mu = people.slice(0, 8).map((p) => p.u);
  const matrix = {
    users: mu,
    data: mu.map((a) => mu.map((b) => pairs.get(a * 1048576 + b) || 0)),
  };

  /* ---- 2. Содержимое (с учётом фильтра по участнику) ---- */
  const start = sel[0].day;
  const end = sel[sel.length - 1].day;
  const len = end - start + 1;
  const total = new Array(len).fill(0);
  const topU = uf >= 0 ? [uf] : people.slice(0, 6).map((p) => p.u);
  const seriesIdx = new Map(topU.map((u, i) => [u, i]));
  const series = topU.map((u) => ({ u, values: new Array(len).fill(0) }));
  const hourWeek = Array.from({ length: 7 }, () => new Array(24).fill(0));
  const hours = new Array(24).fill(0);
  const weekdays = new Array(7).fill(0);
  const kinds = {};
  const LEN_EDGES = [1, 2, 5, 10, 20, 50, 100, Infinity];
  const LEN_LABELS = ['1', '2', '3–5', '6–10', '11–20', '21–50', '51–100', '100+'];
  const lenHist = new Array(LEN_EDGES.length).fill(0);
  const words = new Map(), emojis = new Map(), stickers = new Map(), domains = new Map();
  const hashtags = new Map(), mentions = new Map(), reactions = new Map(), hourBuckets = new Map();
  const tot = {
    msgs: sel.length, words: 0, chars: 0, media: 0, edited: 0, fwd: 0, replies: 0, reactions: 0,
    links: 0, voice: 0, voiceSec: 0, round: 0, roundSec: 0, stickers: 0, emojis: 0, questions: 0,
    photos: 0, videos: 0, gifs: 0, files: 0, audio: 0, polls: 0,
  };
  const longest = [];
  const reacted = [];
  let silence = { ms: 0, a: 0, b: 0 };
  let prevT = null;

  for (const m of sel) {
    const i = m.day - start;
    total[i]++;
    const si = seriesIdx.get(m.u);
    if (si !== undefined) series[si].values[i]++;
    hourWeek[m.wd][m.h]++;
    hours[m.h]++;
    weekdays[m.wd]++;
    kinds[m.kind] = (kinds[m.kind] || 0) + 1;

    tot.words += m.wc;
    tot.chars += m.cc;
    if (m.kind !== 'text' && m.kind !== 'other') tot.media++;
    switch (m.kind) {
      case 'voice': tot.voice++; tot.voiceSec += m.dur; break;
      case 'videonote': tot.round++; tot.roundSec += m.dur; break;
      case 'sticker': tot.stickers++; inc(stickers, m.stk); break;
      case 'photo': tot.photos++; break;
      case 'video': tot.videos++; break;
      case 'gif': tot.gifs++; break;
      case 'file': tot.files++; break;
      case 'audio': tot.audio++; break;
      case 'poll': tot.polls++; break;
    }
    if (m.edited) tot.edited++;
    if (m.fwd) tot.fwd++;
    if (m.reply) tot.replies++;
    if (m.q) tot.questions++;

    if (m.wc > 0) {
      let b = 0;
      while (m.wc > LEN_EDGES[b]) b++;
      lenHist[b]++;
    }
    if (m.text) countWords(m.text, words);
    if (m.emo) for (const e of m.emo) { inc(emojis, normEmoji(e)); tot.emojis++; }
    if (m.links) for (const x of m.links) { inc(domains, x); tot.links++; }
    if (m.hashtags) for (const x of m.hashtags) inc(hashtags, x);
    if (m.mentions) for (const x of m.mentions) inc(mentions, x);
    if (m.reacts) for (const [k, c] of m.reacts) inc(reactions, k, c);
    if (m.react) { tot.reactions += m.react; reacted.push(m); }

    if (m.cc > 0 && (longest.length < 5 || m.cc > longest[longest.length - 1].cc)) {
      longest.push(m);
      longest.sort((a, b) => b.cc - a.cc);
      if (longest.length > 5) longest.pop();
    }

    inc(hourBuckets, Math.floor(m.t / HOUR));
    if (prevT !== null && m.t - prevT > silence.ms) silence = { ms: m.t - prevT, a: prevT, b: m.t };
    prevT = m.t;
  }

  // серии активных дней и затишья
  let activeDays = 0, streak = { len: 0, start: 0, end: 0 }, curLen = 0, curStart = 0;
  let gap = { len: 0, start: 0, end: 0 }, gLen = 0, gStart = 0;
  for (let i = 0; i < len; i++) {
    if (total[i] > 0) {
      activeDays++;
      if (!curLen) curStart = start + i;
      curLen++;
      if (curLen > streak.len) streak = { len: curLen, start: curStart, end: start + i };
      gLen = 0;
    } else {
      curLen = 0;
      if (!gLen) gStart = start + i;
      gLen++;
      if (gLen > gap.len) gap = { len: gLen, start: gStart, end: start + i };
    }
  }

  const busiestDays = total
    .map((v, i) => [start + i, v])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);
  let busiestHour = { t: 0, count: 0 };
  for (const [h, c] of hourBuckets) if (c > busiestHour.count) busiestHour = { t: h * HOUR, count: c };

  reacted.sort((a, b) => b.react - a.react);

  /* ---- 3. Служебные события ---- */
  const actions = new Map();
  const calls = { count: 0, sec: 0, missed: 0 };
  for (const s of D.services) {
    if (s.day < from || s.day > to) continue;
    if (uf >= 0 && s.u !== uf) continue;
    inc(actions, s.action);
    if (s.action === 'phone_call' || s.action === 'group_call') {
      calls.count++;
      calls.sec += s.dur;
      if (s.reason === 'missed' || s.reason === 'busy') calls.missed++;
    }
  }

  return {
    empty: false,
    filter: { from: Number.isFinite(from) ? from : null, to: Number.isFinite(to) ? to : null, user: uf },
    totals: { ...tot, users: uf >= 0 ? 1 : people.length, activeDays, spanDays: len },
    range: { start, end, firstT: sel[0].t, lastT: sel[sel.length - 1].t },
    daily: { start, total, series },
    hourWeek, hours, weekdays, kinds,
    lenHist: LEN_LABELS.map((label, i) => ({ label, value: lenHist[i] })),
    words: top(words, 150),
    uniqueWords: words.size,
    emojis: top(emojis, 60),
    stickers: top(stickers, 40),
    domains: top(domains, 25),
    hashtags: top(hashtags, 25),
    mentions: top(mentions, 25),
    reactions: top(reactions, 40),
    topReacted: reacted.slice(0, 8).map(slimMsg),
    longest: longest.map(slimMsg),
    first: slimMsg(sel[0]),
    last: slimMsg(sel[sel.length - 1]),
    busiestDays, busiestHour, streak, gap, silence,
    monologue: mono,
    people, matrix,
    services: { actions: top(actions, 30), calls },
  };
}

/* ------------------------------------------------------------------ */
/* Поиск слова                                                         */
/* ------------------------------------------------------------------ */

function wordTrend(q, f = {}) {
  q = String(q || '').trim().toLowerCase().replace(/ё/g, 'е');
  const prefix = q.endsWith('*');
  const core = q.replace(/\*+$/, '');
  if (!core) return null;
  const escd = core.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escd}${prefix ? '[\\p{L}\\p{N}]*' : '(?![\\p{L}\\p{N}])'}`, 'gu');

  const { sel } = selectByFilter(f);
  if (!sel.length) return { query: q, count: 0 };
  const start = sel[0].day;
  const len = sel[sel.length - 1].day - start + 1;
  const values = new Array(len).fill(0);
  const byUser = new Map();
  const perUserDay = new Map();
  const forms = new Map();
  let count = 0, msgs = 0, firstT = null, firstU = -1;

  for (const m of sel) {
    if (!m.text) continue;
    let lt = m.text.toLowerCase();
    if (lt.includes('ё')) lt = lt.replace(/ё/g, 'е');
    if (!lt.includes(core)) continue;
    re.lastIndex = 0;
    let c = 0, mm;
    while ((mm = re.exec(lt))) {
      c++;
      if (prefix) inc(forms, mm[0]);
    }
    if (!c) continue;
    if (firstT === null) { firstT = m.t; firstU = m.u; }
    count += c;
    msgs++;
    values[m.day - start] += c;
    inc(byUser, m.u, c);
    let arr = perUserDay.get(m.u);
    if (!arr) perUserDay.set(m.u, (arr = new Map()));
    inc(arr, m.day - start, c);
  }

  const people = top(byUser, 10);
  const series = people.slice(0, 5).map(([u]) => {
    const v = new Array(len).fill(0);
    for (const [i, c] of perUserDay.get(u)) v[i] = c;
    return { u, values: v };
  });

  return { query: q, prefix, count, msgs, start, values, series, people, forms: top(forms, 12), firstT, firstU };
}

/* ------------------------------------------------------------------ */
/* Демо-данные                                                          */
/* ------------------------------------------------------------------ */

function makeDemo() {
  let seed = 20241217;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const weighted = (items, w) => {
    const sum = w.reduce((a, b) => a + b, 0);
    let x = rnd() * sum;
    for (let i = 0; i < items.length; i++) { x -= w[i]; if (x <= 0) return items[i]; }
    return items[items.length - 1];
  };
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (t) => {
    const d = new Date(t);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
  };

  const people = [
    { id: 'user1001', name: 'Аня Смирнова', w: 30, hours: [4, 3, 2, 1, .5, .2, .3, .6, 2, 4, 5, 6, 7, 6, 6, 6, 7, 8, 10, 12, 14, 14, 12, 8] },
    { id: 'user1002', name: 'Максим', w: 24, hours: [1, .4, .2, .1, .1, .5, 2, 5, 7, 7, 6, 6, 7, 6, 6, 6, 7, 8, 9, 9, 8, 6, 4, 2] },
    { id: 'user1003', name: 'Лиза К.', w: 18, hours: [2, 1, .5, .2, .1, .1, .3, 1, 3, 5, 6, 7, 8, 8, 7, 7, 8, 9, 11, 12, 12, 10, 7, 4] },
    { id: 'user1004', name: 'Дима', w: 14, hours: [6, 5, 4, 2, 1, .3, .2, .3, .5, 1, 2, 3, 4, 5, 5, 6, 7, 8, 9, 10, 11, 12, 11, 9] },
    { id: 'user1005', name: 'Олег Петров', w: 9, hours: [.5, .2, .1, .1, .2, 1, 3, 6, 7, 6, 5, 5, 6, 5, 5, 5, 6, 6, 6, 5, 4, 3, 2, 1] },
    { id: 'user1006', name: 'Катя', w: 5, hours: [1, .5, .2, .1, .1, .2, .5, 1, 3, 5, 6, 7, 7, 7, 6, 6, 7, 8, 9, 10, 10, 8, 5, 2] },
  ];
  const phrases = [
    'привет всем', 'кто сегодня идёт в кино?', 'я уже дома', 'скиньте фотки с выходных', 'ахаха, это гениально',
    'кто-нибудь видел новый сериал?', 'давайте в субботу соберёмся', 'погода сегодня отличная', 'я опаздываю минут на десять',
    'это лучший мем недели', 'кто за пиццу?', 'завтра работаю допоздна', 'согласен', 'не, я пас', 'мне кажется, отличная идея',
    'надо купить билеты заранее', 'кофе или чай?', 'смотрите что нашёл', 'спасибо большое!', 'доброе утро', 'спокойной ночи',
    'сколько стоит?', 'го играть вечером', 'у меня кот опять уронил цветок', 'отпуск скоро!', 'кто может помочь с переездом?',
    'лол', 'огонь', 'жиза', 'в смысле?', 'ну наконец-то', 'я в шоке', 'поздравляю!', 'с днём рождения!', 'где встречаемся?',
    'у метро в семь', 'пятница, ура', 'концерт был просто космос', 'рецепт скину позже', 'пробежал сегодня 10 км',
    'кто читал эту книгу?', 'надо обсудить поездку на море', 'билеты на поезд подорожали', 'работа, работа…',
    'окей, договорились', 'прикольно', 'я тоже хочу', 'интересно, что будет дальше', 'пицца приехала', 'как прошёл день?',
    'сегодня был безумный день', 'в субботу шашлыки?', 'море, солнце, отпуск', 'кот передаёт привет', 'когда созвон?',
    'кто возьмёт гитару?', 'это было легендарно', 'надо повторить', 'сыграем в настолки?', 'я купил новую книгу',
  ];
  const emojis = ['😂', '🔥', '❤️', '👍', '😅', '🤔', '😍', '🙈', '🎉', '😎', '🥲', '👀', '💪', '😭', '🙏', '🍕', '☕'];
  const stickerEmojis = ['😂', '😎', '🤔', '😭', '👍', '🐱', '❤️', '🥳', '😡', '🙃'];
  const reactionEmojis = ['👍', '❤', '😁', '🔥', '🤣', '👏', '🤔', '😢', '🎉'];
  const sites = ['https://youtube.com/watch?v=dQw4w9WgXcQ', 'https://www.kinopoisk.ru/film/326/', 'https://habr.com/ru/articles/1/',
    'https://t.me/durov', 'https://github.com/deltorium/telegram-stats', 'https://music.yandex.ru/album/1', 'https://ru.wikipedia.org/wiki/Кот'];

  const now = new Date();
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const startT = end - 730 * DAY;
  const messages = [];
  let id = 1;
  const svc = (t, actor, action, extra = {}) => messages.push({
    id: id++, type: 'service', date: iso(t), date_unixtime: String(Math.floor(t / 1000)),
    actor: actor.name, actor_id: actor.id, action, text: '', text_entities: [], ...extra,
  });

  svc(startT + 10 * HOUR, people[0], 'create_group', { title: 'Друзья 🍕', members: people.map((p) => p.name) });

  for (let d = startT; d < end; d += DAY) {
    const di = (d - startT) / DAY;
    const wd = (new Date(d).getUTCDay() + 6) % 7;
    const base = 26 + 14 * Math.sin(di / 58) + di * 0.025;
    const weekend = wd >= 5 ? 1.35 : 1;
    const quiet = rnd() < 0.05 || (di > 400 && di < 409) ? 0 : 1;
    const burst = rnd() < 0.025 ? 3.2 : 1;
    const count = Math.max(0, Math.round(base * weekend * quiet * burst * (0.45 + rnd())));
    const items = [];
    for (let k = 0; k < count; k++) {
      const p = weighted(people, people.map((x) => x.w));
      const h = weighted([...Array(24).keys()], p.hours);
      items.push({ t: d + h * HOUR + Math.floor(rnd() * HOUR), p });
    }
    items.sort((a, b) => a.t - b.t);
    // немного «монологов» и диалоговых пар
    for (let k = 1; k < items.length; k++) if (rnd() < 0.35) items[k].p = items[k - 1].p;

    for (const { t, p } of items) {
      const m = {
        id: id++, type: 'message', date: iso(t), date_unixtime: String(Math.floor(t / 1000)),
        from: p.name, from_id: p.id, text: '', text_entities: [],
      };
      const setText = (s) => { m.text = s; m.text_entities = [{ type: 'plain', text: s }]; };
      const r = rnd();
      if (r < 0.06) {
        m.media_type = 'sticker'; m.sticker_emoji = pick(stickerEmojis); m.file = '(File not included)';
      } else if (r < 0.10) {
        m.photo = '(File not included)';
        if (rnd() < 0.3) setText(pick(phrases));
      } else if (r < 0.13) {
        m.media_type = 'voice_message'; m.duration_seconds = 3 + Math.floor(rnd() * rnd() * 180);
      } else if (r < 0.14) {
        m.media_type = 'video_message'; m.duration_seconds = 5 + Math.floor(rnd() * 55);
      } else if (r < 0.152) {
        m.media_type = 'animation'; m.file = '(File not included)';
      } else if (r < 0.168) {
        const url = pick(sites);
        const intro = pick(['смотрите', 'вот', 'зацените', 'то самое']) + ' ';
        m.text = [intro, { type: 'link', text: url }];
        m.text_entities = [{ type: 'plain', text: intro }, { type: 'link', text: url }];
      } else if (r < 0.171) {
        m.file = '(File not included)'; m.mime_type = 'application/pdf';
      } else if (r < 0.1725) {
        m.poll = { question: 'Куда идём в выходные?', closed: true, total_voters: 5, answers: [] };
      } else {
        let s = pick(phrases);
        if (rnd() < 0.3) s += ', ' + pick(phrases);
        if (rnd() < 0.22) s += ' ' + pick(emojis);
        if (rnd() < 0.06) s += pick(emojis);
        if (rnd() < 0.008) s = s + '. ' + phrases.slice(0, 12 + Math.floor(rnd() * 30)).join('. ');
        const ents = [];
        if (rnd() < 0.015) {
          const ment = pick(['@anya_s', '@maxim', '@liza']);
          ents.push({ type: 'mention', text: ment }, { type: 'plain', text: ' ' });
        }
        ents.push({ type: 'plain', text: s });
        if (rnd() < 0.02) {
          const tag = '#' + pick(['отпуск', 'кино', 'еда', 'спорт']);
          ents.push({ type: 'plain', text: ' ' }, { type: 'hashtag', text: tag });
        }
        m.text = ents.map((e) => e.text).join('');
        m.text_entities = ents;
      }
      if (id > 5 && rnd() < 0.15) m.reply_to_message_id = id - 2 - Math.floor(rnd() * 6);
      if (rnd() < 0.04) m.edited = iso(t + 60000);
      if (rnd() < 0.02) m.forwarded_from = pick(['Новости', 'Мемы каждый день', 'Кот Борис']);
      if (rnd() < 0.12) {
        const n = 1 + Math.floor(rnd() * rnd() * 5);
        const re = [];
        const used = new Set();
        for (let k = 0; k < n; k++) {
          const e = pick(reactionEmojis);
          const giver = pick(people);
          const existing = re.find((x) => x.emoji === e);
          if (used.has(giver.id + e)) continue;
          used.add(giver.id + e);
          const rec = { from: giver.name, from_id: giver.id, date: iso(t + 120000) };
          if (existing) { existing.count++; existing.recent.push(rec); }
          else re.push({ type: 'emoji', count: 1, emoji: e, recent: [rec] });
        }
        if (re.length) m.reactions = re;
      }
      messages.push(m);
    }

    if (rnd() < 0.12) {
      const a = pick(people);
      svc(d + 20 * HOUR + Math.floor(rnd() * 3 * HOUR), a, 'group_call', rnd() < 0.15 ? { duration_seconds: 0, discard_reason: 'missed' } : { duration_seconds: 60 + Math.floor(rnd() * 5400) });
    }
    if (rnd() < 0.01) svc(d + 15 * HOUR, pick(people), 'pin_message', { message_id: id - 3 });
  }
  messages.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { name: 'Друзья 🍕 (демо)', type: 'private_supergroup', id: 1, messages };
}
