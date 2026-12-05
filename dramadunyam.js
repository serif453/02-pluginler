/*
 * DramaDünyam Shorts plugini (02 IPTV, 2026-12-06, 1.0.1 — Türkçe).
 * 42 kısa dizi platformunu doğrudan DramaDünyam JSON API uçlarıyla sunar.
 * v1.0.1: İstek başına zaman aşımı, sıkışan inflight koruması, 412 IPv4/IPv6 bilet kurtarma ve hızlı hata raporu.
 */

const LANG = 'tr';
const PLUGIN_NAME = 'DramaDünyam';

const TEXT = {
  FILTER_PLATFORM: 'Platform',
  FILTER_GENRE: 'Tür',
  FILTER_AUDIO: 'Ses',
  DUBBED: 'Dublajlı',
  SUBBED: 'Altyazılı',
  ORIGINAL: 'Orijinal Ses (Altyazılı)',
  SORT_POPULAR: 'Popüler',
  SORT_LATEST: 'Yeni eklenen',
  SORT_WEEKLY: 'Haftalık popüler',
  SORT_MONTHLY: 'Aylık popüler',
  SORT_DAILY: 'Günlük popüler',
  EPISODE_PREFIX: 'Bölüm',
  AUTO_QUALITY: 'Otomatik'
};

const FALLBACK_PLATFORMS = [
  { value: 'PineDrama', label: 'PineDrama' },
  { value: 'NetShort', label: 'NetShort' },
  { value: 'FreeReels', label: 'FreeReels' },
  { value: 'DramaWave', label: 'DramaWave' },
  { value: 'ReelShort', label: 'ReelShort' },
  { value: 'MoboReels', label: 'MoboReels' },
  { value: 'FlexTV', label: 'FlexTV' },
  { value: 'StarDust', label: 'StarDust' },
  { value: 'iDrama', label: 'iDrama' },
  { value: 'ShortMax', label: 'ShortMax' },
  { value: 'SarosTV', label: 'SarosTV' },
  { value: 'DramaBox', label: 'DramaBox' },
  { value: 'Storyreel', label: 'Storyreel' },
  { value: 'FlickReels', label: 'FlickReels' },
  { value: 'BiliTV', label: 'BiliTV' },
  { value: 'CubeTV', label: 'CubeTV' },
  { value: 'GoodShort', label: 'GoodShort' },
  { value: 'My Muse', label: 'My Muse' },
  { value: 'ReelPine', label: 'ReelPine' },
  { value: 'My Drama', label: 'My Drama' },
  { value: 'KalosTV', label: 'KalosTV' },
  { value: 'VibeShort', label: 'VibeShort' },
  { value: 'MeloShort', label: 'MeloShort' },
  { value: 'ShortWave', label: 'ShortWave' },
  { value: 'DramaBite', label: 'DramaBite' },
  { value: 'Playlet', label: 'Playlet' },
  { value: 'StarShort', label: 'StarShort' },
  { value: 'ShortBox', label: 'ShortBox' },
  { value: 'Shorten', label: 'Shorten' },
  { value: 'DramaRush', label: 'DramaRush' },
  { value: 'RapidTV', label: 'RapidTV' },
  { value: 'BonusTV', label: 'BonusTV' },
  { value: 'SodaReels', label: 'SodaReels' },
  { value: 'BlinkDrama', label: 'BlinkDrama' },
  { value: 'FunDrama', label: 'FunDrama' },
  { value: 'MiniShort', label: 'MiniShort' }
];

const FALLBACK_GENRES = [
  { value: 'intikam', label: 'İntikam' },
  { value: 'modern', label: 'Modern' },
  { value: 'yukselis', label: 'Yükseliş' },
  { value: 'gizli-kimlik', label: 'Gizli Kimlik' },
  { value: 'hesap-sorma', label: 'Hesap Sorma' },
  { value: 'romantik', label: 'Romantik' },
  { value: 'aile', label: 'Aile' },
  { value: 'milyarder', label: 'Milyarder' },
  { value: 'yeniden-dogus', label: 'Yeniden Doğuş' },
  { value: 'fantastik', label: 'Fantastik' }
];

const BASE = 'https://dramadunyam.com';
const ROOT_HOST = 'dramadunyam.com';

const LIMITS = {
  MAX_REQUESTS_PER_CALL: 6,
  REQUEST_TIMEOUT_MS: 12000,
  TICKET_TIMEOUT_MS: 9000,
  INFLIGHT_STALE_MS: 13000,
  CALL_DEADLINE_MS: 24000,
  TICKET_DEFAULT_TTL_MS: 11 * 60 * 60 * 1000,
  FILTERS_TTL_MS: 30 * 60 * 1000,
  SERIES_TTL_MS: 5 * 60 * 1000,
  CATALOG_TTL_MS: 60 * 1000,
  SEARCH_TTL_MS: 60 * 1000,
  PAGE_LIMIT: 36
};

const hasOwn = Object.prototype.hasOwnProperty;

function createCache(maxSize) {
  const store = new Map();
  return {
    get(key) {
      if (!store.has(key)) return undefined;
      const entry = store.get(key);
      if (Date.now() > entry.exp) {
        store.delete(key);
        return undefined;
      }
      store.delete(key);
      store.set(key, entry);
      return entry.val;
    },
    set(key, val, ttlMs) {
      if (ttlMs <= 0) return;
      if (store.has(key)) store.delete(key);
      while (store.size >= maxSize) {
        const oldest = store.keys().next().value;
        store.delete(oldest);
      }
      store.set(key, { val: val, exp: Date.now() + ttlMs });
    }
  };
}

const state = {
  origin: BASE,
  ticket: { cookie: '', expiresAt: 0, generation: 0, inflight: null, inflightAt: 0 },
  inflightGets: new Map(),
  caches: {
    filters: createCache(2),
    series: createCache(80),
    catalog: createCache(40),
    search: createCache(40)
  }
};

function createBudget(max) {
  let used = 0;
  return {
    canSpend(n) { return (used + (n || 1)) <= max; },
    spend() {
      if (used >= max) return false;
      used++;
      return true;
    }
  };
}

function root() { return state.origin || BASE; }

function withLang(path) {
  const p = String(path || '');
  if (LANG === 'tr') return p;
  if (/[?&]lang=/.test(p)) return p;
  return p + (p.indexOf('?') >= 0 ? '&' : '?') + 'lang=' + encodeURIComponent(LANG);
}

function getHostname(urlStr) {
  try { return new URL(String(urlStr || '')).hostname.toLowerCase(); } catch (e) { return ''; }
}

function isTrustedDomain(hostname) {
  const h = String(hostname || '').toLowerCase();
  return h === ROOT_HOST || h.endsWith('.' + ROOT_HOST);
}

function isPrimaryHost(hostname) {
  const h = String(hostname || '').toLowerCase();
  return h === ROOT_HOST || h === ('www.' + ROOT_HOST);
}

function abs(u) {
  const s = String(u || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (s.indexOf('//') === 0) return 'https:' + s;
  try { return new URL(s, root() + '/').href; } catch (e) { return root() + (s.charAt(0) === '/' ? s : '/' + s); }
}

function sanitizeShortsId(raw) {
  return String(raw || '').trim().replace(/[^A-Za-z0-9._~-]/g, '').slice(0, 160);
}

function cleanText(raw, max) {
  return String(raw || '').replace(/\s+/g, ' ').trim().slice(0, max || 200);
}

function formatDebug(meta, extra) {
  const m = meta || { status: 0, size: 0, host: '' };
  const parts = ['kod ' + (m.status || 0), Math.round((m.size || 0) / 1024) + ' KB', m.host || '?'];
  if (m.cf) parts.push('cf:' + m.cf);
  if (m.error) parts.push(m.error);
  if (extra) parts.push(extra);
  return parts.join(' · ');
}

function sleep(ms) {
  return new Promise(function (resolve) {
    if (typeof setTimeout === 'function' && ms > 0) setTimeout(resolve, ms);
    else Promise.resolve().then(resolve);
  });
}

function withTimeout(promise, ms) {
  if (typeof setTimeout !== 'function' || !(ms > 0)) return promise;
  return new Promise(function (resolve, reject) {
    let settled = false;
    const timer = setTimeout(function () {
      if (settled) return;
      settled = true;
      reject(new Error('zaman_asimi_' + Math.round(ms / 1000) + 'sn'));
    }, ms);
    Promise.resolve(promise).then(
      function (val) {
        if (settled) return;
        settled = true;
        try { if (typeof clearTimeout === 'function') clearTimeout(timer); } catch (e) {}
        resolve(val);
      },
      function (err) {
        if (settled) return;
        settled = true;
        try { if (typeof clearTimeout === 'function') clearTimeout(timer); } catch (e) {}
        reject(err);
      }
    );
  });
}

function splitSetCookieHeader(raw) {
  const lines = [];
  if (Array.isArray(raw)) {
    for (let i = 0; i < raw.length; i++) if (raw[i]) lines.push(String(raw[i]));
  } else if (raw) {
    const byLine = String(raw).split(/\r?\n/);
    for (let i = 0; i < byLine.length; i++) if (byLine[i].trim()) lines.push(byLine[i].trim());
  }
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/,\s*(?=[^;,\s=]+=)/);
    for (let j = 0; j < parts.length; j++) {
      const p = parts[j].trim();
      if (p) out.push(p);
    }
  }
  return out;
}

function parseSetCookieList(res) {
  let raw = '';
  try {
    if (res && res.headers) {
      if (typeof res.headers.getSetCookie === 'function') raw = res.headers.getSetCookie();
      else if (typeof res.headers.get === 'function') raw = res.headers.get('set-cookie') || res.headers.get('Set-Cookie') || '';
    }
  } catch (e) {}
  const entries = [];
  const list = splitSetCookieHeader(raw);
  const now = Date.now();
  for (let i = 0; i < list.length; i++) {
    const segs = list[i].split(';');
    const pair = (segs[0] || '').trim();
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (!name) continue;
    let expiresAt = 0, deleted = false;
    for (let j = 1; j < segs.length; j++) {
      const attr = segs[j].trim();
      const aeq = attr.indexOf('=');
      if (aeq <= 0) continue;
      const ak = attr.slice(0, aeq).trim().toLowerCase();
      const av = attr.slice(aeq + 1).trim();
      if (ak === 'max-age') {
        const sec = parseInt(av, 10);
        if (Number.isFinite(sec)) { if (sec <= 0) deleted = true; else expiresAt = now + sec * 1000; }
      } else if (ak === 'expires' && !expiresAt) {
        const ts = Date.parse(av);
        if (Number.isFinite(ts)) { if (ts <= now) deleted = true; else expiresAt = ts; }
      }
    }
    entries.push({ name: name, value: value, expiresAt: expiresAt, deleted: deleted });
  }
  return entries;
}

function mergeCookieString(prev, entries) {
  const map = {};
  const order = [];
  if (prev) {
    const parts = String(prev).split(';');
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i].trim();
      const eq = part.indexOf('=');
      if (eq <= 0) continue;
      const k = part.slice(0, eq).trim();
      const v = part.slice(eq + 1).trim();
      if (!k) continue;
      if (!hasOwn.call(map, k)) order.push(k);
      map[k] = v;
    }
  }
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (!e || !e.name) continue;
    if (e.deleted || e.value === '') delete map[e.name];
    else { if (!hasOwn.call(map, e.name)) order.push(e.name); map[e.name] = e.value; }
  }
  const out = [];
  for (let i = 0; i < order.length; i++) {
    const k = order[i];
    if (hasOwn.call(map, k)) out.push(k + '=' + map[k]);
  }
  return out.join('; ');
}

function updateTicketFromEntries(entries, fallbackTtlMs) {
  if (!entries || !entries.length) return;
  const merged = mergeCookieString(state.ticket.cookie, entries);
  if (!merged) return;
  let minExp = Date.now() + (fallbackTtlMs || LIMITS.TICKET_DEFAULT_TTL_MS);
  for (let i = 0; i < entries.length; i++) {
    const ce = entries[i];
    if (ce && !ce.deleted && ce.expiresAt > Date.now() + 120000) {
      const safeExp = ce.expiresAt - 60000;
      if (safeExp < minExp) minExp = safeExp;
    }
  }
  state.ticket.cookie = merged;
  state.ticket.expiresAt = minExp;
  state.ticket.generation++;
}

async function rawFetch(target, opts) {
  opts = opts || {};
  const isAbsolute = /^https?:\/\//i.test(target);
  const url = isAbsolute ? target : (root() + target);
  const method = String(opts.method || 'GET').toUpperCase();
  const cookie = opts.cookie !== undefined ? opts.cookie : state.ticket.cookie;
  const timeoutMs = opts.timeoutMs > 0 ? opts.timeoutMs : LIMITS.REQUEST_TIMEOUT_MS;
  const canCoalesce = method === 'GET' && !opts.noCoalesce;
  const coalesceKey = canCoalesce ? (url + '|' + (opts.json ? '1' : '0') + '|' + cookie) : '';

  if (canCoalesce && state.inflightGets.has(coalesceKey)) {
    const existing = state.inflightGets.get(coalesceKey);
    if (existing && (Date.now() - existing.at) < LIMITS.INFLIGHT_STALE_MS) {
      return existing.promise;
    }
    state.inflightGets.delete(coalesceKey);
  }

  if (opts.budget && !opts.budget.spend()) {
    return { status: 0, ok: false, text: '', json: null, cookieEntries: [], errorType: 'budget_exhausted', meta: { status: 0, size: 0, host: getHostname(url), error: 'istek_siniri', cf: '' } };
  }

  const run = (async function () {
    const headers = {
      'Accept': opts.accept || (opts.json ? 'application/json' : 'application/json, text/html'),
      'Accept-Language': LANG === 'en' ? 'en-US,en;q=0.9' : 'tr-TR,tr;q=0.9',
      'Referer': opts.referer || (root() + '/')
    };
    if (cookie && isTrustedDomain(getHostname(url))) headers['Cookie'] = cookie;
    if (opts.extraHeaders) {
      const keys = Object.keys(opts.extraHeaders);
      for (let i = 0; i < keys.length; i++) headers[keys[i]] = opts.extraHeaders[keys[i]];
    }

    let res;
    try {
      res = await withTimeout(fetch(url, { method: method, headers: headers }), timeoutMs);
    } catch (e) {
      const msg = String((e && e.message) || e).slice(0, 140);
      const isTimeout = msg.indexOf('zaman_asimi_') === 0;
      return {
        status: 0,
        ok: false,
        text: '',
        json: null,
        cookieEntries: [],
        errorType: isTimeout ? 'timeout' : 'network_error',
        errorMessage: msg,
        meta: { status: 0, size: 0, host: getHostname(url), error: isTimeout ? msg : 'ag_hatasi', cf: '' }
      };
    }

    const finalUrl = (res && res.url) ? String(res.url) : url;
    const finalHost = getHostname(finalUrl);
    if (!isAbsolute && isPrimaryHost(finalHost)) {
      try { state.origin = new URL(finalUrl).origin; } catch (e) {}
    }

    let text = '';
    try {
      text = await withTimeout(res.text(), Math.min(timeoutMs, 8000));
    } catch (e) {
      const msg = String((e && e.message) || e).slice(0, 140);
      return { status: res.status || 0, ok: false, text: '', json: null, cookieEntries: [], errorType: 'read_error', errorMessage: msg, meta: { status: res.status || 0, size: 0, host: finalHost, error: 'okuma_hatasi', cf: '' } };
    }

    let cfNote = '';
    try {
      if (res && res.headers && typeof res.headers.get === 'function') cfNote = res.headers.get('x-02-cf') || '';
    } catch (e) {}

    const cookieEntries = parseSetCookieList(res);
    if (cookieEntries.length && isTrustedDomain(finalHost)) {
      updateTicketFromEntries(cookieEntries);
    }

    const meta = { status: res.status || 0, size: text.length, host: finalHost, error: '', cf: cfNote };
    let json = null, errorType = '';
    if (opts.json !== false) {
      if (!text.trim()) errorType = 'empty_body';
      else { try { json = JSON.parse(text); } catch (e) { errorType = 'invalid_json'; } }
    }
    if (res.status === 412) errorType = 'http_412';
    else if (res.status >= 500) errorType = 'http_5xx';
    else if (res.status >= 400) errorType = 'http_4xx';
    if (errorType && !res.ok) meta.error = errorType;

    return { status: res.status || 0, ok: Boolean(res.ok), url: finalUrl, text: text, json: json, cookieEntries: cookieEntries, errorType: errorType, meta: meta };
  })();

  if (canCoalesce) {
    const entry = { promise: run, at: Date.now() };
    state.inflightGets.set(coalesceKey, entry);
    run.then(
      function () { if (state.inflightGets.get(coalesceKey) === entry) state.inflightGets.delete(coalesceKey); },
      function () { if (state.inflightGets.get(coalesceKey) === entry) state.inflightGets.delete(coalesceKey); }
    );
  }
  return run;
}

function hasFreshTicket() {
  return Boolean(state.ticket.cookie && state.ticket.cookie.indexOf('dd_bilet=') >= 0 && Date.now() < state.ticket.expiresAt);
}

async function ensureTicket(force, failedGen, opts) {
  opts = opts || {};
  if (force && typeof failedGen === 'number' && failedGen >= 0 && state.ticket.generation > failedGen && hasFreshTicket()) {
    return { ok: true, meta: null, error: '' };
  }
  if (!force && hasFreshTicket()) return { ok: true, meta: null, error: '' };

  if (state.ticket.inflight && (Date.now() - state.ticket.inflightAt) < LIMITS.INFLIGHT_STALE_MS) {
    return state.ticket.inflight;
  }
  state.ticket.inflight = null;

  if (force) {
    state.ticket.cookie = '';
    state.ticket.expiresAt = 0;
  }

  const job = (async function () {
    const tMs = opts.timeoutMs > 0 ? Math.min(opts.timeoutMs, LIMITS.TICKET_TIMEOUT_MS) : LIMITS.TICKET_TIMEOUT_MS;
    const r = await rawFetch('/api/config', {
      json: true,
      noCoalesce: true,
      cookie: '',
      timeoutMs: tMs,
      budget: opts.budget
    });
    if (r.ok && hasFreshTicket()) return { ok: true, meta: r.meta, error: '' };
    if (!r.ok) {
      return { ok: false, meta: r.meta, error: r.errorMessage || r.errorType || 'bilet_alinamadi' };
    }
    const h = await rawFetch('/', {
      json: false,
      noCoalesce: true,
      cookie: '',
      timeoutMs: Math.min(tMs, 7000),
      budget: opts.budget
    });
    if (h.ok && hasFreshTicket()) return { ok: true, meta: h.meta, error: '' };
    return { ok: Boolean(r.ok || h.ok), meta: h.meta || r.meta, error: hasFreshTicket() ? '' : 'bilet_cerez_yok' };
  })();

  state.ticket.inflight = job;
  state.ticket.inflightAt = Date.now();
  try {
    return await job;
  } finally {
    if (state.ticket.inflight === job) {
      state.ticket.inflight = null;
      state.ticket.inflightAt = 0;
    }
  }
}

async function apiGet(path, opts) {
  opts = opts || {};
  const deadline = Date.now() + (opts.deadlineMs > 0 ? opts.deadlineMs : LIMITS.CALL_DEADLINE_MS);
  const rem0 = deadline - Date.now();
  const tk = await ensureTicket(false, -1, { budget: opts.budget, timeoutMs: Math.min(LIMITS.TICKET_TIMEOUT_MS, Math.max(3000, rem0)) });
  if (!tk.ok) {
    return {
      status: (tk.meta && tk.meta.status) || 0,
      ok: false,
      text: '',
      json: null,
      cookieEntries: [],
      errorType: 'ticket_failed',
      errorMessage: 'bilet:' + (tk.error || 'hata'),
      meta: tk.meta || { status: 0, size: 0, host: ROOT_HOST, error: 'bilet_hatasi', cf: '' }
    };
  }

  let res = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const rem = deadline - Date.now();
    if (rem < 2000) {
      return res || {
        status: 0,
        ok: false,
        text: '',
        json: null,
        cookieEntries: [],
        errorType: 'deadline_exceeded',
        errorMessage: 'sure_doldu',
        meta: { status: 0, size: 0, host: ROOT_HOST, error: 'sure_doldu', cf: '' }
      };
    }

    const genBefore = state.ticket.generation;
    const reqOpts = {
      json: opts.json,
      noCoalesce: attempt > 0 ? true : Boolean(opts.noCoalesce),
      referer: opts.referer,
      extraHeaders: opts.extraHeaders,
      budget: opts.budget,
      timeoutMs: Math.min(opts.timeoutMs > 0 ? opts.timeoutMs : LIMITS.REQUEST_TIMEOUT_MS, rem)
    };
    res = await rawFetch(path, reqOpts);

    const isTicketError = res.status === 412 || (res.json && res.json.error === 'bilet');
    if (!isTicketError || attempt >= 2) break;

    const remAfter = deadline - Date.now();
    if (remAfter < 4500) break;
    const tkRetry = await ensureTicket(true, genBefore, { budget: opts.budget, timeoutMs: Math.min(LIMITS.TICKET_TIMEOUT_MS, remAfter - 2000) });
    if (!tkRetry.ok) break;
    await sleep(200);
  }
  return res;
}

function isDubbedItem(it) {
  if (!it || typeof it !== 'object') return false;
  if (it.is_dubbed === true || it.dublaj === true || it.dubbed === true) return true;
  const title = String(it.title || '');
  const slug = String(it.slug || '');
  return /\(\s*(?:dublaj(?:lı|li)?|dubbed)\s*\)/i.test(title) || /\bdublaj(?:lı|li)?\b/i.test(title) || /(?:^|-)dublaj(?:li)?(?:$|-)/i.test(slug);
}

function mapSeriesCard(it) {
  if (!it || typeof it !== 'object') return null;
  const id = sanitizeShortsId(it.id || it.slug);
  const title = cleanText(it.title, 200);
  if (!id || !title) return null;
  const cover = it.cover ? abs(it.cover) : null;
  const epCount = Math.max(1, parseInt(it.available_episodes || it.total_episodes || it.episodes || 1, 10) || 1);
  const dubbed = isDubbedItem(it);
  return {
    id: id,
    title: title,
    poster: cover,
    episodes: epCount,
    badge: dubbed ? TEXT.DUBBED : (LANG === 'en' ? 'EN' : TEXT.SUBBED),
    platform: cleanText(it.platform, 40)
  };
}

function one(values, key) {
  let v = values && values[key];
  if (Array.isArray(v)) v = v[0];
  return v ? String(v).trim() : '';
}

async function getFilters() {
  const cached = state.caches.filters.get(LANG);
  if (cached) return cached;

  const deadline = Date.now() + 20000;
  const tk = await ensureTicket(false, -1, { timeoutMs: LIMITS.TICKET_TIMEOUT_MS });
  let pRes = { ok: false, json: null };
  let tRes = { ok: false, json: null };

  if (tk.ok && (deadline - Date.now()) > 3000) {
    pRes = await apiGet(withLang('/api/platforms'), { deadlineMs: Math.min(12000, deadline - Date.now()), timeoutMs: 8000 });
    if (pRes.ok && (deadline - Date.now()) > 3500) {
      tRes = await apiGet(withLang('/api/tags'), { deadlineMs: Math.min(8000, deadline - Date.now()), timeoutMs: 7000 });
    }
  }

  const platforms = [], seenP = {};
  if (pRes.ok && Array.isArray(pRes.json)) {
    const sorted = pRes.json.slice().sort(function (a, b) { return (Number(b && b.count) || 0) - (Number(a && a.count) || 0); });
    for (let i = 0; i < sorted.length; i++) {
      const p = sorted[i];
      if (!p || !p.name) continue;
      const val = String(p.name).trim();
      const key = val.toLowerCase();
      if (!val || hasOwn.call(seenP, key)) continue;
      seenP[key] = true;
      const opt = { value: val, label: val };
      const cnt = parseInt(p.count, 10) || 0;
      if (cnt > 0) opt.count = cnt;
      platforms.push(opt);
    }
  }

  const genres = [], seenG = {}, seenName = {};
  if (tRes.ok && Array.isArray(tRes.json)) {
    const sortedT = tRes.json.slice().sort(function (a, b) { return (Number(b && b.count) || 0) - (Number(a && a.count) || 0); });
    for (let i = 0; i < sortedT.length; i++) {
      const t = sortedT[i];
      if (!t || !t.slug || !t.name) continue;
      const slug = String(t.slug).trim().toLowerCase();
      const label = cleanText(t.name, 40);
      const labelKey = label.toLowerCase();
      if (!slug || !label || slug === 'dublaj' || slug === 'dublajli') continue;
      if (hasOwn.call(seenG, slug) || hasOwn.call(seenName, labelKey)) continue;
      seenG[slug] = true;
      seenName[labelKey] = true;
      genres.push({ value: slug, label: label });
      if (genres.length >= 60) break;
    }
  }

  const liveOk = platforms.length >= 10;
  const finalPlatforms = liveOk ? platforms : FALLBACK_PLATFORMS;
  const finalGenres = genres.length ? genres : FALLBACK_GENRES;

  const filters = [
    { id: 'platform', label: TEXT.FILTER_PLATFORM, kind: 'single', options: finalPlatforms },
    { id: 'genre', label: TEXT.FILTER_GENRE, kind: 'single', options: finalGenres }
  ];
  if (LANG === 'tr') {
    filters.push({
      id: 'audio',
      label: TEXT.FILTER_AUDIO,
      kind: 'single',
      options: [
        { value: 'dublaj', label: TEXT.DUBBED },
        { value: 'orijinal', label: TEXT.ORIGINAL }
      ]
    });
  }

  const result = {
    filters: filters,
    sorts: [
      { value: 'popular', label: TEXT.SORT_POPULAR },
      { value: 'latest', label: TEXT.SORT_LATEST },
      { value: 'weekly', label: TEXT.SORT_WEEKLY },
      { value: 'monthly', label: TEXT.SORT_MONTHLY },
      { value: 'daily', label: TEXT.SORT_DAILY }
    ],
    orders: [],
    partial: !liveOk
  };

  if (liveOk) state.caches.filters.set(LANG, result, LIMITS.FILTERS_TTL_MS);
  return result;
}

async function getCatalog(query, page) {
  const values = (query && query.values) || {};
  const platform = one(values, 'platform');
  const genre = one(values, 'genre');
  const audio = one(values, 'audio');
  const sort = (query && query.sort) ? String(query.sort).trim() : 'popular';
  page = Math.max(1, parseInt(page, 10) || 1);

  const hasFilter = Boolean(platform || genre || (LANG === 'tr' && audio === 'dublaj'));
  let path = '';
  let mode = 'series';

  if (!hasFilter && (sort === 'weekly' || sort === 'monthly' || sort === 'daily')) {
    const donem = sort === 'daily' ? 'gun' : (sort === 'monthly' ? 'ay' : 'hafta');
    path = withLang('/api/siralama?donem=' + donem);
    mode = 'siralama';
  } else if (!hasFilter && sort === 'latest') {
    path = withLang('/api/yeni-eklenenler?sayfa=' + page + '&adet=' + LIMITS.PAGE_LIMIT);
    mode = 'yeni';
  } else {
    const params = ['page=' + page, 'limit=' + LIMITS.PAGE_LIMIT];
    if (platform) params.push('platform=' + encodeURIComponent(platform));
    if (genre) params.push('tag=' + encodeURIComponent(genre));
    if (LANG === 'tr' && audio === 'dublaj') params.push('type=dublaj');
    if (sort === 'latest') params.push('sort=latest');
    path = withLang('/api/series?' + params.join('&'));
    mode = 'series';
  }

  const cacheKey = path + '|aud:' + audio;
  const cached = state.caches.catalog.get(cacheKey);
  if (cached) return cached;

  const res = await apiGet(path, { deadlineMs: 22000, timeoutMs: 10000 });
  if (!res.ok || !res.json || typeof res.json !== 'object') {
    return { items: [], hasMore: false, total: -1, debug: formatDebug(res.meta, res.errorMessage || res.errorType || 'hata') };
  }

  const j = res.json;
  const rawList = Array.isArray(j.data) ? j.data : (Array.isArray(j.items) ? j.items : []);
  const items = [], seen = {};
  for (let i = 0; i < rawList.length; i++) {
    const mapped = mapSeriesCard(rawList[i]);
    if (!mapped || hasOwn.call(seen, mapped.id)) continue;
    if (LANG === 'tr' && audio === 'orijinal' && mapped.badge === TEXT.DUBBED) continue;
    seen[mapped.id] = true;
    items.push(mapped);
  }

  let hasMore = false;
  let total = -1;
  if (mode === 'siralama') {
    hasMore = false;
    total = items.length;
  } else if (mode === 'yeni') {
    hasMore = Boolean(j.devam);
    total = Number.isFinite(Number(j.toplam)) ? Number(j.toplam) : -1;
  } else {
    const pages = parseInt(j.pages, 10) || 0;
    total = Number.isFinite(Number(j.total)) ? Number(j.total) : -1;
    if (pages > 0) hasMore = page < pages;
    else if (total > 0) hasMore = (page * LIMITS.PAGE_LIMIT) < total;
    else hasMore = rawList.length >= LIMITS.PAGE_LIMIT;
  }

  const output = {
    items: items,
    hasMore: hasMore,
    total: total,
    debug: formatDebug(res.meta, 'dizi ' + items.length + (total > 0 ? '/' + total : ''))
  };
  if (items.length > 0) state.caches.catalog.set(cacheKey, output, LIMITS.CATALOG_TTL_MS);
  return output;
}

async function getEpisodes(id) {
  const safeId = sanitizeShortsId(id);
  if (!safeId) return { episodes: [], debug: 'kimlik_eksik' };
  const cacheKey = LANG + '|' + safeId;
  const cached = state.caches.series.get(cacheKey);
  if (cached) return cached;

  const res = await apiGet(withLang('/api/series/' + encodeURIComponent(safeId) + '?core=1'), { deadlineMs: 20000, timeoutMs: 10000 });
  if (!res.ok || !res.json || typeof res.json !== 'object') {
    return { episodes: [], debug: formatDebug(res.meta, res.errorMessage || res.errorType || 'dizi_alinamadi') };
  }

  const d = res.json;
  const title = cleanText(d.title, 200) || safeId;
  const poster = d.cover ? abs(d.cover) : null;
  const description = cleanText(d.description, 2000);
  const platform = cleanText(d.platform, 40);
  const count = Math.max(0, parseInt(d.available_episodes || d.total_episodes || d.episodes_in_db || 0, 10) || 0);

  const episodes = [];
  for (let n = 1; n <= count; n++) {
    episodes.push({ number: n, title: TEXT.EPISODE_PREFIX + ' ' + n });
  }

  const output = {
    title: title,
    poster: poster,
    description: description,
    platform: platform,
    episodes: episodes,
    debug: formatDebug(res.meta, 'bölüm ' + episodes.length)
  };
  if (episodes.length > 0) state.caches.series.set(cacheKey, output, LIMITS.SERIES_TTL_MS);
  return output;
}

function normalizeSubtitleLang(rawLang, rawLabel) {
  const combined = (String(rawLang || '') + ' ' + String(rawLabel || '')).trim().toLowerCase();
  if (/(?:^|[\s_-])(tr|tur|turkish|türkçe|turkce)(?:$|[\s_-])/i.test(combined) || /^tr[-_]/i.test(String(rawLang || ''))) return 'tur';
  if (/(?:^|[\s_-])(en|eng|english|ingilizce)(?:$|[\s_-])/i.test(combined) || /^en[-_]/i.test(String(rawLang || ''))) return 'eng';
  return String(rawLang || '').trim().toLowerCase().split(/[-_]/)[0] || 'tur';
}

function pickSubtitles(list) {
  if (!Array.isArray(list) || !list.length) return [];
  const seenUrl = {}, normalized = [];
  for (let i = 0; i < list.length; i++) {
    const x = list[i];
    if (!x) continue;
    const u = abs(x.src || x.url);
    if (!u || !/^https?:\/\//i.test(u) || hasOwn.call(seenUrl, u)) continue;
    seenUrl[u] = true;
    normalized.push({ url: u, lang: normalizeSubtitleLang(x.dil || x.lang || x.language, x.label || x.ad) });
  }
  normalized.sort(function (a, b) {
    const pref = LANG === 'en' ? 'eng' : 'tur';
    const score = function (l) { return l === pref ? 0 : (l === 'tur' || l === 'eng' ? 1 : 2); };
    return score(a.lang) - score(b.lang);
  });
  const seenLang = {}, out = [];
  for (let i = 0; i < normalized.length; i++) {
    if (hasOwn.call(seenLang, normalized[i].lang)) continue;
    seenLang[normalized[i].lang] = true;
    out.push(normalized[i]);
  }
  return out;
}

function detectStreamType(rawType, streamUrl) {
  const t = String(rawType || '').toLowerCase().trim();
  if (t === 'mp4' || t === 'video/mp4') return 'mp4';
  if (t === 'hls' || t === 'm3u8' || t === 'application/vnd.apple.mpegurl') return 'hls';
  const u = String(streamUrl || '');
  if (/\.m3u8(\?|$)/i.test(u)) return 'hls';
  if (/\.mp4(\?|$)/i.test(u) || /[?&]mime_type=video[_/]mp4\b/i.test(u)) return 'mp4';
  return 'hls';
}

function buildStreamHeaders(streamUrl) {
  const headers = { 'Referer': root() + '/' };
  if (state.ticket.cookie && isTrustedDomain(getHostname(streamUrl))) {
    headers['Cookie'] = state.ticket.cookie;
  }
  return headers;
}

async function getPlay(id, episode) {
  const safeId = sanitizeShortsId(id);
  const epNum = parseInt(episode, 10);
  if (!safeId || !(epNum >= 1)) return [];

  const budget = createBudget(LIMITS.MAX_REQUESTS_PER_CALL);
  const playPath = withLang('/play/' + encodeURIComponent(safeId) + '/' + encodeURIComponent(epNum));

  let data = null;
  for (let attempt = 0; attempt < 3 && budget.canSpend(1); attempt++) {
    const res = await apiGet(playPath, {
      noCoalesce: true,
      budget: budget,
      deadlineMs: 18000,
      timeoutMs: 10000,
      extraHeaders: { 'X-DD-Native-MP4': '1' }
    });
    if (!res.ok || !res.json || typeof res.json !== 'object') break;
    const j = res.json;
    if (j.premium || j.yok || j.iptal) return [];
    if (j.url && j.delivery !== 'psig') {
      data = j;
      break;
    }
    if (j.hazirlaniyor || j.mesgul) {
      await sleep(1000);
      continue;
    }
    break;
  }

  if (!data || !data.url) return [];
  const streamUrl = abs(data.url);
  if (!/^https?:\/\//i.test(streamUrl)) return [];
  if (/\.mpd(\?|$)/i.test(streamUrl) || String(data.type || '').toLowerCase() === 'dash') return [];

  let rawSubs = Array.isArray(data.altyazilar) ? data.altyazilar : [];
  if (!rawSubs.length && budget.canSpend(1)) {
    const subRes = await apiGet(withLang('/api/subtitles/' + encodeURIComponent(safeId) + '/' + encodeURIComponent(epNum)), { budget: budget, deadlineMs: 6000, timeoutMs: 5000 });
    if (subRes.ok && Array.isArray(subRes.json)) rawSubs = subRes.json;
  }

  const streamType = detectStreamType(data.type, streamUrl);
  const subtitles = pickSubtitles(rawSubs);
  const headers = buildStreamHeaders(streamUrl);

  return [{
    name: PLUGIN_NAME,
    title: streamType === 'mp4' ? 'MP4' : TEXT.AUTO_QUALITY,
    quality: streamType === 'mp4' ? 'MP4' : 'Oto',
    url: streamUrl,
    type: streamType,
    headers: headers,
    subtitles: subtitles
  }];
}

async function getSearch(text) {
  const q = cleanText(text, 80);
  if (!q) return { items: [], hasMore: false, total: 0 };
  const cacheKey = LANG + '|' + q.toLowerCase();
  const cached = state.caches.search.get(cacheKey);
  if (cached) return cached;

  const res = await apiGet(withLang('/api/search?q=' + encodeURIComponent(q) + '&page=1&limit=36'), { deadlineMs: 18000, timeoutMs: 10000 });
  if (!res.ok || !res.json || typeof res.json !== 'object') {
    return { items: [], hasMore: false, total: -1, debug: formatDebug(res.meta, res.errorMessage || res.errorType || 'arama_hatasi') };
  }

  const rawList = Array.isArray(res.json.data) ? res.json.data : [];
  const items = [], seen = {};
  for (let i = 0; i < rawList.length; i++) {
    const mapped = mapSeriesCard(rawList[i]);
    if (!mapped || hasOwn.call(seen, mapped.id)) continue;
    seen[mapped.id] = true;
    items.push(mapped);
  }

  const output = {
    items: items,
    hasMore: false,
    total: items.length,
    debug: formatDebug(res.meta, 'sonuç ' + items.length)
  };
  state.caches.search.set(cacheKey, output, LIMITS.SEARCH_TTL_MS);
  return output;
}

module.exports = {
  getFilters: getFilters,
  getCatalog: getCatalog,
  getEpisodes: getEpisodes,
  getPlay: getPlay,
  getSearch: getSearch
};
