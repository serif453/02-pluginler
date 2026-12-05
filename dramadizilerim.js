/*
 * Drama Dizilerim Shorts plugini (02 IPTV, 2026-12-05, 1.0.15).
 * 36 kısa dizi platformunu (NetShort, FreeReels, DramaWave, PineDrama, ReelShort, My Drama...) Türkçe altyazılı ve
 * Türkçe dublajlı olarak sunar. ShortsModels.kt SHORTS_ID kuralıyla (^[A-Za-z0-9._~-]{1,160}$) tam uyumludur;
 * dil çerezi karışsa dahi en__ ön ekiyle kartları kaybetmez ve Türkçe oturumu geri kazanmayı dener.
 */

const BASE = 'https://dramadizilerim.net';
const ROOT_HOST = 'dramadizilerim.net';

const LIMITS = {
  MAX_REQUESTS_PER_CALL: 8,
  MAX_POW_Z: 22,
  MAX_POW_ATTEMPTS: 200000,
  MAX_POW_MS: 5000,
  POW_YIELD_INTERVAL: 2048,
  TICKET_DEFAULT_TTL_MS: 10 * 60 * 60 * 1000,
  FILTERS_TTL_MS: 30 * 60 * 1000,
  SERIES_ID_TTL_MS: 6 * 60 * 60 * 1000,
  EPISODES_TTL_MS: 5 * 60 * 1000,
  CATALOG_TTL_MS: 60 * 1000,
  SEARCH_TTL_MS: 60 * 1000
};

const FALLBACK_PLATFORMS = [
  { value: 'netshort', label: 'NetShort' },
  { value: 'freereels', label: 'FreeReels' },
  { value: 'dramawave', label: 'DramaWave' },
  { value: 'pinedrama', label: 'PineDrama' },
  { value: 'reelshort', label: 'ReelShort' },
  { value: 'moboreels', label: 'MoboReels' },
  { value: 'flextv', label: 'FlexTV' },
  { value: 'stardust', label: 'StarDust' },
  { value: 'shortmax', label: 'ShortMax' },
  { value: 'idrama', label: 'iDrama' },
  { value: 'dramabox', label: 'DramaBox' },
  { value: 'sarostv', label: 'SarosTV' },
  { value: 'storyreel', label: 'Storyreel' },
  { value: 'flickreels', label: 'FlickReels' },
  { value: 'bilitv', label: 'BiliTV' },
  { value: 'goodshort', label: 'GoodShort' },
  { value: 'mymuse', label: 'My Muse' },
  { value: 'reelpine', label: 'ReelPine' },
  { value: 'cubetv', label: 'CubeTV' },
  { value: 'kalostv', label: 'KalosTV' },
  { value: 'vibeshort', label: 'VibeShort' },
  { value: 'mydrama', label: 'My Drama' },
  { value: 'meloshort', label: 'MeloShort' },
  { value: 'dramabite', label: 'DramaBite' },
  { value: 'playlet', label: 'Playlet' },
  { value: 'starshort', label: 'StarShort' },
  { value: 'shortbox', label: 'ShortBox' },
  { value: 'shorten', label: 'Shorten' },
  { value: 'shortwave', label: 'ShortWave' },
  { value: 'dramarush', label: 'DramaRush' },
  { value: 'rapidtv', label: 'RapidTV' },
  { value: 'bonustv', label: 'BonusTV' },
  { value: 'sodareels', label: 'SodaReels' },
  { value: 'blinkdrama', label: 'BlinkDrama' },
  { value: 'fundrama', label: 'FunDrama' },
  { value: 'minishort', label: 'MiniShort' }
];

const FALLBACK_GENRES = [
  { value: 'intikam', label: 'İntikam' },
  { value: 'romantik', label: 'Romantik' },
  { value: 'gizli-kimlik', label: 'Gizli Kimlik' },
  { value: 'aile', label: 'Aile' },
  { value: 'milyarder', label: 'Milyarder' },
  { value: 'yeniden-dogus', label: 'Yeniden Doğuş' },
  { value: 'hesap-sorma', label: 'Hesap Sorma' },
  { value: 'yukselis', label: 'Yükseliş' },
  { value: 'modern', label: 'Modern' },
  { value: 'fantastik', label: 'Fantastik' },
  { value: 'aksiyon', label: 'Aksiyon' },
  { value: 'mafya', label: 'Mafya' },
  { value: 'evlilik', label: 'Evlilik' },
  { value: 'ihanet', label: 'İhanet' }
];

const SHA_K = new Int32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);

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
    },
    del(key) {
      store.delete(key);
    }
  };
}

const state = {
  origin: BASE,
  langCookie: '',
  langResetTried: false,
  ticket: { cookie: '', expiresAt: 0, generation: 0, inflight: null },
  inflightGets: new Map(),
  inflightIds: new Map(),
  caches: {
    filters: createCache(2),
    seriesId: createCache(300),
    episodes: createCache(60),
    catalog: createCache(40),
    search: createCache(40)
  },
  lastPlayReason: ''
};

function createBudget(max) {
  let used = 0;
  return {
    canSpend(n) { return (used + (n || 1)) <= max; },
    spend() {
      if (used >= max) return false;
      used++;
      return true;
    },
    remaining() { return Math.max(0, max - used); }
  };
}

function root() { return state.origin || BASE; }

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

function abs(u, baseUrl) {
  const s = String(u || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (s.indexOf('//') === 0) return 'https:' + s;
  const base = baseUrl || (root() + '/');
  try { return new URL(s, base).href; } catch (e) { return root() + (s.charAt(0) === '/' ? s : '/' + s); }
}

function decode(text) {
  return String(text || '')
    .replace(/&#(\d+);/g, function (_, n) {
      const code = parseInt(n, 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : _;
    })
    .replace(/&#x([0-9a-f]+);/gi, function (_, n) {
      const code = parseInt(n, 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : _;
    })
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function plain(h) { return decode(String(h || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(); }

function sanitizeShortsId(raw) {
  return String(raw || '').trim().replace(/[^A-Za-z0-9._~-]/g, '').slice(0, 160);
}

function cleanPlatformLabel(rawText, slug) {
  let s = String(rawText || '').trim();
  s = s.replace(/(?:\s+|·|\|)?\s*[\d.,]+\s*(?:dizi|diziler|series|titles?|shows?|bölüm|ep)?\s*$/i, '').trim();
  s = s.replace(/\s+[\d.,]+$/g, '').trim();
  if (!s || /^[\d.,]+$/.test(s)) {
    return String(slug || '').replace(/[-_]+/g, ' ').trim();
  }
  return s;
}

function stripChromeRegions(html) {
  let s = String(html || '');
  s = s.replace(/<(?:header|nav|footer|aside)\b[^>]*>[\s\S]*?<\/(?:header|nav|footer|aside)>/gi, ' ');
  return s;
}

function isEnglishHtml(html) {
  const s = String(html || '');
  if (/<html\b[^>]*\blang\s*=\s*["']en\b/i.test(s.slice(0, 600))) return true;
  const hasEn = /\/en\/series\//i.test(s);
  const hasTr = /\/dizi\//i.test(s);
  return hasEn && !hasTr;
}

function mergePlatformsWithFallback(liveList) {
  const out = [];
  const seen = {};
  for (let i = 0; i < (liveList || []).length; i++) {
    const item = liveList[i];
    if (!item || !item.value || hasOwn.call(seen, item.value)) continue;
    seen[item.value] = true;
    out.push(item);
  }
  for (let i = 0; i < FALLBACK_PLATFORMS.length; i++) {
    const fb = FALLBACK_PLATFORMS[i];
    if (hasOwn.call(seen, fb.value)) continue;
    seen[fb.value] = true;
    out.push({ value: fb.value, label: fb.label });
  }
  return out;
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

function yieldMicrotask() { return Promise.resolve(); }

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
    if (!expiresAt && !deleted && name === '__Host-b') {
      const tm = /^(\d{9,11})\./.exec(value);
      if (tm) {
        const tsMs = parseInt(tm[1], 10) * 1000;
        if (tsMs > now && tsMs < now + 30 * 24 * 60 * 60 * 1000) expiresAt = tsMs;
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

function joinCookieStrings(a, b) {
  if (!a) return b || '';
  if (!b) return a;
  return a + '; ' + b;
}

async function httpRequest(target, opts) {
  opts = opts || {};
  const isAbsolute = /^https?:\/\//i.test(target);
  const url = isAbsolute ? target : (root() + target);
  const method = String(opts.method || 'GET').toUpperCase();
  const effectiveCookie = opts.skipLangCookie ? (opts.cookie || '') : joinCookieStrings(state.langCookie, opts.cookie || '');
  const canCoalesce = method === 'GET' && !opts.noCoalesce;
  const coalesceKey = canCoalesce ? (url + '|' + (opts.json ? '1' : '0') + '|' + effectiveCookie) : '';

  if (canCoalesce && state.inflightGets.has(coalesceKey)) return state.inflightGets.get(coalesceKey);
  if (opts.budget && !opts.budget.spend()) {
    return { status: 0, ok: false, text: '', json: null, cookieEntries: [], errorType: 'budget_exhausted', meta: { status: 0, size: 0, host: getHostname(url), error: 'istek_siniri', cf: '' } };
  }

  const run = (async function () {
    const headers = {
      'Accept': opts.accept || (opts.json ? 'application/json' : 'text/html,application/xhtml+xml'),
      'Accept-Language': 'tr-TR,tr;q=0.9'
    };
    if (opts.referer !== false) headers['Referer'] = opts.referer || (root() + '/');
    if (effectiveCookie && isTrustedDomain(getHostname(url))) headers['Cookie'] = effectiveCookie;
    if (method === 'POST') {
      headers['Content-Type'] = 'application/json';
      if (isTrustedDomain(getHostname(url))) headers['Origin'] = root();
    }

    const init = { method: method, headers: headers };
    if (opts.body !== undefined) init.body = opts.body;

    let res;
    try { res = await fetch(url, init); } catch (e) {
      return { status: 0, ok: false, text: '', json: null, cookieEntries: [], errorType: 'network_error', errorMessage: String((e && e.message) || e).slice(0, 140), meta: { status: 0, size: 0, host: getHostname(url), error: 'ag_hatasi', cf: '' } };
    }

    const finalUrl = (res && res.url) ? String(res.url) : url;
    const finalHost = getHostname(finalUrl);
    if (!isAbsolute && isPrimaryHost(finalHost)) {
      try { state.origin = new URL(finalUrl).origin; } catch (e) {}
    }

    let text = '';
    try { text = await res.text(); } catch (e) {
      return { status: res.status || 0, ok: false, text: '', json: null, cookieEntries: [], errorType: 'read_error', errorMessage: String((e && e.message) || e).slice(0, 140), meta: { status: res.status || 0, size: 0, host: finalHost, error: 'okuma_hatasi', cf: '' } };
    }

    let cfNote = '';
    try {
      if (res && res.headers && typeof res.headers.get === 'function') {
        cfNote = res.headers.get('x-02-cf') || '';
      }
    } catch (e) {}

    const cookieEntries = parseSetCookieList(res);
    const meta = { status: res.status || 0, size: text.length, host: finalHost, error: '', cf: cfNote };
    let json = null, errorType = '';

    if (opts.json) {
      if (!text.trim()) errorType = 'empty_body';
      else { try { json = JSON.parse(text); } catch (e) { errorType = 'invalid_json'; } }
    } else if (!text.trim()) {
      errorType = 'empty_body';
    }

    if (res.status === 412) errorType = 'http_412';
    else if (res.status >= 500) errorType = errorType === 'invalid_json' ? 'http_5xx_invalid_json' : 'http_5xx';
    else if (res.status >= 400) errorType = 'http_4xx';
    if (errorType && !res.ok) meta.error = errorType;

    return { status: res.status || 0, ok: Boolean(res.ok), url: finalUrl, text: text, json: json, cookieEntries: cookieEntries, errorType: errorType, meta: meta };
  })();

  if (canCoalesce) {
    state.inflightGets.set(coalesceKey, run);
    run.finally(function () { state.inflightGets.delete(coalesceKey); });
  }
  return run;
}

async function tryRecoverTurkishSession() {
  if (state.langResetTried) return false;
  state.langResetTried = true;
  const home = await httpRequest('/', { noCoalesce: true, skipLangCookie: true });
  if (home && home.ok && home.cookieEntries && home.cookieEntries.length) {
    const merged = mergeCookieString('', home.cookieEntries);
    if (merged) {
      state.langCookie = merged;
      return true;
    }
  }
  return false;
}

function utf8Bytes(str) {
  const s = String(str || '');
  const bytes = [];
  for (let i = 0; i < s.length; i++) {
    let cp = s.charCodeAt(i);
    if (cp < 0x80) bytes.push(cp);
    else if (cp < 0x800) bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    else if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < s.length) {
      const next = s.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        cp = ((cp - 0xd800) << 10) + (next - 0xdc00) + 0x10000;
        i++;
        bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      } else bytes.push(0xef, 0xbf, 0xbd);
    } else if (cp >= 0xd800 && cp <= 0xdfff) bytes.push(0xef, 0xbf, 0xbd);
    else bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
  }
  return bytes;
}

function compressBlock(st, w, offset, m) {
  let a = st[0], bb = st[1], c = st[2], d = st[3], e = st[4], f = st[5], g = st[6], hh = st[7];
  for (let j = 0; j < 64; j++) {
    if (j < 16) m[j] = w[offset + j];
    else {
      const x = m[j - 15], y = m[j - 2];
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      m[j] = (m[j - 16] + s0 + m[j - 7] + s1) | 0;
    }
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const ch = (e & f) ^ (~e & g);
    const t1 = (hh + S1 + ch + SHA_K[j] + m[j]) | 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const maj = (a & bb) ^ (a & c) ^ (bb & c);
    const t2 = (S0 + maj) | 0;
    hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
  }
  st[0] = (st[0] + a) | 0; st[1] = (st[1] + bb) | 0; st[2] = (st[2] + c) | 0; st[3] = (st[3] + d) | 0;
  st[4] = (st[4] + e) | 0; st[5] = (st[5] + f) | 0; st[6] = (st[6] + g) | 0; st[7] = (st[7] + hh) | 0;
}

function leadingZeroBits(words) {
  let total = 0;
  for (let i = 0; i < words.length; i++) {
    const x = words[i] >>> 0;
    if (x === 0) { total += 32; continue; }
    total += Math.clz32(x);
    break;
  }
  return total;
}

async function solvePow(seed, rawZ) {
  const z = parseInt(rawZ, 10);
  if (!Number.isFinite(z) || z < 0 || z > LIMITS.MAX_POW_Z) return -1;
  if (z === 0) return 0;

  const prefixBytes = utf8Bytes(String(seed) + ':');
  const fullBlocks = prefixBytes.length >> 6;
  const remOffset = fullBlocks << 6;
  const remPrefixLen = prefixBytes.length - remOffset;
  const midState = new Int32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const m = new Int32Array(64);
  const blockBuf = new Int32Array(16);

  for (let blk = 0; blk < fullBlocks; blk++) {
    const base = blk << 6;
    for (let i = 0; i < 16; i++) {
      const k = base + (i << 2);
      blockBuf[i] = (prefixBytes[k] << 24) | (prefixBytes[k + 1] << 16) | (prefixBytes[k + 2] << 8) | prefixBytes[k + 3];
    }
    compressBlock(midState, blockBuf, 0, m);
  }

  const tailWordsBuf = new Int32Array(32);
  const workState = new Int32Array(8);
  const digitBuf = new Int32Array(12);
  const expected = z < 20 ? (1 << z) : 1048576;
  const maxAttempts = Math.min(LIMITS.MAX_POW_ATTEMPTS, Math.max(16384, expected * 16));
  const startedAt = Date.now();

  for (let n = 0; n < maxAttempts; n++) {
    if (n > 0 && (n & (LIMITS.POW_YIELD_INTERVAL - 1)) === 0) {
      if (Date.now() - startedAt > LIMITS.MAX_POW_MS) return -1;
      await yieldMicrotask();
    }
    let dLen = 0;
    if (n === 0) { digitBuf[0] = 48; dLen = 1; }
    else { let tmp = n; while (tmp > 0) { digitBuf[dLen++] = 48 + (tmp % 10); tmp = Math.floor(tmp / 10); } }

    const remLen = remPrefixLen + dLen;
    const totalLen = prefixBytes.length + dLen;
    const tailWords = (((remLen + 8) >> 6) + 1) << 4;
    tailWordsBuf.fill(0, 0, tailWords);
    for (let i = 0; i < remPrefixLen; i++) tailWordsBuf[i >> 2] |= prefixBytes[remOffset + i] << (24 - ((i & 3) << 3));
    for (let i = 0; i < dLen; i++) {
      const pos = remPrefixLen + i;
      tailWordsBuf[pos >> 2] |= digitBuf[dLen - 1 - i] << (24 - ((pos & 3) << 3));
    }
    tailWordsBuf[remLen >> 2] |= 0x80 << (24 - ((remLen & 3) << 3));
    tailWordsBuf[tailWords - 2] = Math.floor(totalLen / 0x20000000) | 0;
    tailWordsBuf[tailWords - 1] = (totalLen << 3) | 0;

    workState.set(midState);
    compressBlock(workState, tailWordsBuf, 0, m);
    if (tailWords === 32) compressBlock(workState, tailWordsBuf, 16, m);

    const h0 = workState[0] >>> 0;
    if (h0 !== 0) { if (Math.clz32(h0) >= z) return n; }
    else if (leadingZeroBits(workState) >= z) return n;
  }
  return -1;
}

function hasFreshTicket() { return Boolean(state.ticket.cookie && Date.now() < state.ticket.expiresAt); }

async function ensureTicket(opts) {
  opts = opts || {};
  const force = Boolean(opts.force);
  const failedGen = typeof opts.failedGeneration === 'number' ? opts.failedGeneration : -1;
  if (force && failedGen >= 0 && state.ticket.generation > failedGen && hasFreshTicket()) {
    return { cookie: state.ticket.cookie, generation: state.ticket.generation, ok: true };
  }
  if (!force && hasFreshTicket()) return { cookie: state.ticket.cookie, generation: state.ticket.generation, ok: true };
  if (state.ticket.inflight) return state.ticket.inflight;
  if (force) { state.ticket.cookie = ''; state.ticket.expiresAt = 0; }

  const job = (async function () {
    const ch = await httpRequest('/api/b', { json: true, noCoalesce: true, referer: opts.referer, budget: opts.budget });
    if (!ch.ok || !ch.json || typeof ch.json.s !== 'string' || !ch.json.s) return { cookie: '', generation: state.ticket.generation, ok: false, reason: 'ticket_challenge_failed' };
    const seed = ch.json.s;
    const z = typeof ch.json.z === 'number' ? ch.json.z : parseInt(ch.json.z, 10);
    const nonce = await solvePow(seed, Number.isFinite(z) ? z : 12);
    if (nonce < 0) return { cookie: '', generation: state.ticket.generation, ok: false, reason: 'ticket_pow_failed' };

    const challengeCookie = mergeCookieString('', ch.cookieEntries);
    const post = await httpRequest('/api/b', {
      method: 'POST', json: true, noCoalesce: true, referer: opts.referer,
      cookie: challengeCookie, budget: opts.budget, body: JSON.stringify({ s: seed, n: String(nonce) })
    });
    if (!post.ok) return { cookie: '', generation: state.ticket.generation, ok: false, reason: 'ticket_post_failed' };

    const merged = mergeCookieString(challengeCookie, post.cookieEntries);
    if (!merged) return { cookie: '', generation: state.ticket.generation, ok: false, reason: 'ticket_cookie_missing' };

    let minExp = Date.now() + LIMITS.TICKET_DEFAULT_TTL_MS;
    for (let i = 0; i < post.cookieEntries.length; i++) {
      const ce = post.cookieEntries[i];
      if (ce && !ce.deleted && ce.expiresAt > Date.now() + 120000) {
        const safeExp = ce.expiresAt - 60000;
        if (safeExp < minExp) minExp = safeExp;
      }
    }
    state.ticket.cookie = merged;
    state.ticket.expiresAt = minExp;
    state.ticket.generation++;
    return { cookie: merged, generation: state.ticket.generation, ok: true };
  })();

  state.ticket.inflight = job;
  try { return await job; } finally { if (state.ticket.inflight === job) state.ticket.inflight = null; }
}

function parseAttrs(attrText) {
  const attrs = {};
  const re = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(String(attrText || '')))) {
    const key = m[1].toLowerCase();
    const val = m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : (m[4] !== undefined ? m[4] : ''));
    attrs[key] = decode(val);
  }
  return attrs;
}

function hasClass(classAttr, token) {
  if (!classAttr) return false;
  const list = String(classAttr).trim().split(/\s+/);
  for (let i = 0; i < list.length; i++) if (list[i] === token) return true;
  return false;
}

function extractMainRegion(html) {
  const s = stripChromeRegions(html);
  const m = /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(s);
  return m ? m[1] : s;
}

function extractInnerByClass(html, className) {
  const s = String(html || '');
  const openRe = /<([a-z][a-z0-9]*)\b([^>]*)>/gi;
  let m;
  while ((m = openRe.exec(s))) {
    const tag = m[1].toLowerCase();
    const attrs = parseAttrs(m[2]);
    if (!hasClass(attrs['class'], className)) continue;
    if (/\/\s*$/.test(m[2])) return '';
    const start = openRe.lastIndex;
    const depthRe = new RegExp('<(\\/?)' + tag + '\\b[^>]*>', 'gi');
    depthRe.lastIndex = start;
    let depth = 1, dm;
    while ((dm = depthRe.exec(s))) {
      if (dm[1] === '/') { depth--; if (depth === 0) return s.slice(start, dm.index); }
      else if (!/\/\s*>$/.test(dm[0])) depth++;
    }
    return s.slice(start);
  }
  return '';
}

function pickBestSrcset(srcset) {
  if (!srcset) return '';
  const parts = String(srcset).split(',');
  let bestUrl = '', bestW = -1;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i].trim();
    if (!p) continue;
    const segs = p.split(/\s+/);
    const u = segs[0];
    if (!u || /^data:/i.test(u)) continue;
    const wm = /^(\d+)w$/i.exec(segs[1] || '');
    const w = wm ? parseInt(wm[1], 10) : 0;
    if (w > bestW || !bestUrl) { bestW = w; bestUrl = u; }
  }
  return bestUrl;
}

function extractPosterFromHtml(fragment) {
  const imgRe = /<img\b([^>]*)>/gi;
  let m;
  while ((m = imgRe.exec(String(fragment || '')))) {
    const a = parseAttrs(m[1]);
    const candidates = [pickBestSrcset(a['data-srcset'] || a['srcset']), a['data-src'], a['data-original'], a['data-lazy-src'], a['src']];
    for (let i = 0; i < candidates.length; i++) {
      const c = String(candidates[i] || '').trim();
      if (!c || /^data:/i.test(c)) continue;
      return abs(c.replace(/-(?:160|240|360)\.webp(\?|$)/i, '-480.webp$1'));
    }
  }
  return null;
}

function extractFirstImgAlt(fragment) {
  const m = /<img\b([^>]*)>/i.exec(String(fragment || ''));
  if (!m) return '';
  return String(parseAttrs(m[1]).alt || '').trim();
}

function readSelectOptions(html, selectName, excludeMap) {
  const out = [], seen = {};
  const escaped = String(selectName || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const selRe = new RegExp('<select\\b[^>]*\\bname\\s*=\\s*["\']' + escaped + '["\'][^>]*>([\\s\\S]*?)<\\/select>', 'i');
  const m = selRe.exec(String(html || ''));
  if (!m) return out;
  const optRe = /<option\b([^>]*)>([\s\S]*?)<\/option>/gi;
  let om;
  while ((om = optRe.exec(m[1]))) {
    const attrs = parseAttrs(om[1]);
    const val = String(attrs.value || '').trim();
    const label = plain(om[2]);
    if (!val || !label) continue;
    if (excludeMap && hasOwn.call(excludeMap, val.toLowerCase())) continue;
    if (hasOwn.call(seen, val)) continue;
    seen[val] = true;
    out.push({ value: val, label: label });
  }
  return out;
}

function readPlatforms(html) {
  const map = {}, out = [];
  const cleaned = stripChromeRegions(html);
  const re = /<a\b[^>]*\bhref\s*=\s*["'](?:https?:\/\/[^"'\/]+)?(?:\/(?:tr|en))?\/(?:p|studio)\/([a-z0-9-]+)\/?(?:\?[^"']*)?["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(cleaned))) {
    const slug = m[1].toLowerCase();
    const txt = plain(m[2]);
    if (!txt) continue;
    let count = 0;
    const cm = /([\d.,]+)\s*(?:dizi|diziler|series|titles?|shows?)?$/i.exec(txt);
    if (cm) count = parseInt(cm[1].replace(/[.,]/g, ''), 10) || 0;
    const label = cleanPlatformLabel(txt, slug);
    if (!label) continue;
    if (!hasOwn.call(map, slug)) {
      const item = { value: slug, label: label };
      if (count > 0) item.count = count;
      map[slug] = item; out.push(item);
    } else if (count > 0 && !map[slug].count) { map[slug].count = count; map[slug].label = label; }
  }
  out.sort(function (a, b) { return (b.count || 0) - (a.count || 0); });
  return out;
}

function readGenres(html) {
  const seen = {}, out = [];
  const cleaned = stripChromeRegions(html);
  const re = /<a\b[^>]*\bhref\s*=\s*["'](?:https?:\/\/[^"'\/]+)?(?:\/(?:tr|en))?\/(?:kategori|genre)\/([a-z0-9-]+)\/?(?:\?[^"']*)?["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(cleaned))) {
    const slug = m[1].toLowerCase();
    if (slug === 'dublajli' || hasOwn.call(seen, slug)) continue;
    const label = plain(m[2]).replace(/\s+[\d.,]+$/, '').trim();
    if (!label || /tümünü gör|see all/i.test(label)) continue;
    seen[slug] = true;
    out.push({ value: slug, label: label });
  }
  return out;
}

function slugToTitle(slug) { return String(slug || '').replace(/[-_]+/g, ' ').trim(); }

function readCards(html, opts) {
  const region = extractMainRegion(html);
  let items = parseCardsFromRegion(region, opts);
  if (!items.length && region !== html) items = parseCardsFromRegion(stripChromeRegions(html), opts);
  return items;
}

function parseCardsFromRegion(html, opts) {
  const out = [], seen = {};
  const forceDubbed = Boolean(opts && opts.forceDubbed);
  const cardRe = /<a\b([^>]*\bhref\s*=\s*["'](?:https?:\/\/[^"'\/]+)?(?:\/tr)?\/dizi\/([^"'\/?#]+)\/?(?:\?[^"']*)?["'][^>]*)>([\s\S]*?)<\/a>/gi;
  const enCardRe = /<a\b([^>]*\bhref\s*=\s*["'](?:https?:\/\/[^"'\/]+)?\/en\/series\/([^"'\/?#]+)\/?(?:\?[^"']*)?["'][^>]*)>([\s\S]*?)<\/a>/gi;

  function scanWith(pattern, isEnPath) {
    let m;
    while ((m = pattern.exec(String(html || '')))) {
      const attrText = m[1], rawSlug = m[2], inner = m[3];
      const slug = sanitizeShortsId(rawSlug);
      if (!slug || hasOwn.call(seen, slug)) continue;
      const attrs = parseAttrs(attrText);
      const isCard = hasClass(attrs['class'], 'kart') || inner.indexOf('class="ad"') >= 0 || inner.indexOf('<img') >= 0;
      if (!isCard) continue;
      seen[slug] = true;

      const adHtml = extractInnerByClass(inner, 'ad');
      const headingM = /<h[2-4][^>]*>([\s\S]*?)<\/h[2-4]>/i.exec(inner);
      const title = plain(adHtml) || (headingM ? plain(headingM[1]) : '') || extractFirstImgAlt(inner) || String(attrs.title || attrs['aria-label'] || '').trim() || slugToTitle(slug);
      const poster = extractPosterFromHtml(inner);
      const epsHtml = extractInnerByClass(inner, 'eps');
      let epsM = /(\d+)/.exec(plain(epsHtml));
      if (!epsM) epsM = /(\d+)\s*(?:b[öo]l[üu]m|ep\b|episodes?)/i.exec(plain(inner));
      const epCount = epsM ? Math.max(1, parseInt(epsM[1], 10) || 1) : 1;

      const rozetTxt = plain(extractInnerByClass(inner, 'rozet') || extractInnerByClass(inner, 'badge'));
      const isDubbed = forceDubbed || /dublaj|dubbing|\btr\s*dub/i.test(rozetTxt) || /dublaj|dubbing|\btr\s*dub/i.test(title) || /(?:^|-)dublaj(?:li)?(?:$|-)/i.test(slug);

      const alt2Html = extractInnerByClass(inner, 'z-alt2');
      let platform = '';
      if (alt2Html) {
        const beforeTag = alt2Html.split('<')[0];
        platform = cleanPlatformLabel(beforeTag.split('·')[0], '');
        if (!platform) platform = cleanPlatformLabel(alt2Html.split('·')[0], '');
      }

      const itemId = sanitizeShortsId(isEnPath ? ('en__' + slug) : slug);
      if (!itemId) continue;

      if (poster) {
        const km = /\/k\/(\d+)-\d+\.webp/i.exec(poster);
        if (km) state.caches.seriesId.set(itemId, km[1], LIMITS.SERIES_ID_TTL_MS);
      }

      out.push({
        id: itemId,
        title: title,
        poster: poster,
        episodes: epCount,
        badge: isDubbed ? 'Dublajlı' : (isEnPath ? 'EN' : 'Altyazılı'),
        platform: platform
      });
    }
  }

  scanWith(cardRe, false);
  if (!out.length) scanWith(enCardRe, true);
  return out;
}

function detectHasMore(html, currentPage, rawItemCount) {
  if (!rawItemCount) return false;
  const s = String(html || '');
  if (/<link\b[^>]*\brel\s*=\s*["']?next["']?[^>]*>/i.test(s)) return true;
  if (/<a\b[^>]*\brel\s*=\s*["']?next["']?[^>]*>/i.test(s)) return true;
  const nextPage = currentPage + 1;
  let maxPageFound = 0;
  const re = /[?&]page=(\d+)\b/gi;
  let m;
  while ((m = re.exec(s))) {
    const pNum = parseInt(m[1], 10);
    if (pNum === nextPage) return true;
    if (pNum > maxPageFound) maxPageFound = pNum;
  }
  return maxPageFound > currentPage;
}

function one(values, key) {
  let v = values && values[key];
  if (Array.isArray(v)) v = v[0];
  return v ? String(v).trim() : '';
}

function parseTvJsonLd(html) {
  const re = /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(String(html || '')))) {
    try {
      const raw = JSON.parse(m[1].trim());
      const list = Array.isArray(raw) ? raw : [raw];
      for (let i = 0; i < list.length; i++) {
        const obj = list[i];
        if (obj && (obj['@type'] === 'TVSeries' || obj.numberOfEpisodes)) return obj;
      }
    } catch (e) {}
  }
  return null;
}

function parseWatchMetadata(html) {
  const s = String(html || '');
  const idM = /\bdata-id\s*=\s*["'](\d+)["']/i.exec(s);
  const sonM = /\bdata-son\s*=\s*["'](\d+)["']/i.exec(s) || /\bdata-bn\s*=\s*["'][^"']*\/\s*(\d+)\s*b[öo]l[üu]m["']/i.exec(s);
  const baslikM = /\bdata-baslik\s*=\s*["']([^"']+)["']/i.exec(s);
  const km = /\/k\/(\d+)-\d+\.webp/i.exec(s);
  return {
    numId: idM ? idM[1] : (km ? km[1] : ''),
    count: sonM ? (parseInt(sonM[1], 10) || 0) : 0,
    title: baslikM ? decode(baslikM[1]) : ''
  };
}

function cleanEpisodeTitle(rawText, epNum) {
  const txt = plain(rawText);
  if (!txt || /^\d+$/.test(txt) || /^(?:b[öo]l[üu]m\s*\d+|\d+\s*\.?\s*b[öo]l[üu]m|ep\s*\d+|episode\s*\d+)$/i.test(txt)) return 'Bölüm ' + epNum;
  return txt;
}

function extractRealEpisodesFromWatch(html, slug) {
  const s = String(html || '');
  const listScope = extractInnerByClass(s, 'bolumler') || s;
  const byNum = {}, episodes = [];
  function registerEpisode(num, titleText, epId, published) {
    if (!Number.isFinite(num) || num < 1 || hasOwn.call(byNum, num)) return;
    const item = { number: num, title: cleanEpisodeTitle(titleText, num) };
    if (epId) item.id = String(epId);
    if (published) item.date = String(published);
    byNum[num] = item;
    episodes.push(item);
  }
  const elemRe = /<(a|button)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
  let m;
  const escapedSlug = slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const slugLinkRe = new RegExp('/(?:izle|en/series)/' + escapedSlug + '(?:\\?[^"\']*\\be=(\\d+))?$', 'i');
  while ((m = elemRe.exec(listScope))) {
    const attrs = parseAttrs(m[2]);
    let num = 0;
    if (attrs['data-n'] && /^\d+$/.test(attrs['data-n'])) num = parseInt(attrs['data-n'], 10);
    else if (attrs.href) {
      const em = /[?&]e=(\d+)\b/i.exec(attrs.href) || /\/episode-(\d+)(?:\?|$)/i.exec(attrs.href);
      if (em) num = parseInt(em[1], 10);
      else if (slugLinkRe.test(attrs.href) && attrs.href.indexOf('e=') < 0 && hasClass(attrs['class'], 'aktif')) num = 1;
    }
    if (num >= 1) registerEpisode(num, attrs.title || attrs['aria-label'] || m[3], attrs['data-ep-id'] || attrs['data-episode-id'] || '', attrs['data-date'] || attrs['data-published'] || '');
  }
  episodes.sort(function (a, b) { return a.number - b.number; });
  return episodes;
}

function isUnsupportedOrDrmStream(playData, streamUrl) {
  if (!playData || typeof playData !== 'object') return 'invalid_payload';
  if (playData.coz && playData.coz !== 0 && playData.coz !== '0' && playData.coz !== false) return 'encrypted_coz';
  if (playData.drm || playData.licenseUrl || playData.widevine || playData.fairplay) return 'drm_unsupported';
  const tur = String(playData.tur || '').toLowerCase().trim();
  if (tur === 'dash' || tur === 'mpd' || tur === 'drm') return 'unsupported_format';
  if (/\.mpd(\?|$)/i.test(streamUrl)) return 'unsupported_dash';
  return '';
}

function detectStreamType(tur, streamUrl) {
  const t = String(tur || '').toLowerCase().trim();
  if (t === 'mp4' || t === 'video/mp4') return 'mp4';
  if (t === 'hls' || t === 'm3u8' || t === 'application/vnd.apple.mpegurl') return 'hls';
  const u = String(streamUrl || '');
  if (/\.m3u8(\?|$)/i.test(u) || /[?&](?:format|type)=m3u8\b/i.test(u) || /\/hls\//i.test(u)) return 'hls';
  if (/\.mp4(\?|$)/i.test(u) || /[?&]mime_type=video[_/]mp4\b/i.test(u) || /[?&](?:format|type)=mp4\b/i.test(u)) return 'mp4';
  return 'hls';
}

function extractQualityFromUrl(u) {
  const m = /(?:^|[^\d])(2160p|1440p|1080p|720p|540p|480p|360p)(?:[^\d]|$)/i.exec(String(u || ''));
  return m ? m[1].toLowerCase() : '';
}

function normalizeSubtitleLang(rawLang, rawLabel) {
  const combined = (String(rawLang || '') + ' ' + String(rawLabel || '')).trim().toLowerCase();
  if (/(?:^|[\s_-])(tr|tur|turkish|türkçe|turkce)(?:$|[\s_-])/i.test(combined) || /^tr[-_]/i.test(String(rawLang || ''))) return 'tur';
  if (/(?:^|[\s_-])(en|eng|english|ingilizce)(?:$|[\s_-])/i.test(combined) || /^en[-_]/i.test(String(rawLang || ''))) return 'eng';
  return String(rawLang || '').trim().toLowerCase().split(/[-_]/)[0] || 'tur';
}

function pickSubtitles(list, baseUrl) {
  if (!Array.isArray(list) || !list.length) return [];
  const seenUrl = {}, normalized = [];
  for (let i = 0; i < list.length; i++) {
    const x = list[i];
    if (!x) continue;
    const u = abs(x.src || x.url, baseUrl);
    if (!u || !/^https?:\/\//i.test(u) || hasOwn.call(seenUrl, u)) continue;
    seenUrl[u] = true;
    normalized.push({ url: u, lang: normalizeSubtitleLang(x.dil || x.lang || x.language, x.label || x.ad) });
  }
  normalized.sort(function (a, b) {
    const score = function (l) { return l === 'tur' ? 0 : (l === 'eng' ? 1 : 2); };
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

function buildPlayHeaders(streamUrl, cookie) {
  const headers = { 'Referer': root() + '/' };
  if (cookie && isTrustedDomain(getHostname(streamUrl))) headers['Cookie'] = cookie;
  return headers;
}

function parseHlsMasterPlaylist(playlistText, masterUrl) {
  const text = String(playlistText || '');
  if (text.indexOf('#EXTM3U') < 0) return { drm: false, variants: [] };
  if (/#EXT-X-KEY:[^\n]*(?:METHOD=SAMPLE-AES|urn:uuid:|com\.widevine|com\.apple\.streamingkeydelivery|com\.microsoft\.playready)/i.test(text)) {
    return { drm: true, variants: [] };
  }
  if (text.indexOf('#EXT-X-STREAM-INF:') < 0) return { drm: false, variants: [] };
  const lines = text.split(/\r?\n/), variants = [], seenUrl = {};
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.indexOf('#EXT-X-STREAM-INF:') !== 0) continue;
    const info = line.slice('#EXT-X-STREAM-INF:'.length);
    let uri = '';
    for (let j = i + 1; j < lines.length; j++) {
      const next = lines[j].trim();
      if (!next || next.charAt(0) === '#') continue;
      uri = next; i = j; break;
    }
    if (!uri) continue;
    const fullUrl = abs(uri, masterUrl);
    if (!/^https?:\/\//i.test(fullUrl) || hasOwn.call(seenUrl, fullUrl)) continue;
    seenUrl[fullUrl] = true;
    const resM = /RESOLUTION=\d+x(\d+)/i.exec(info);
    const bwM = /BANDWIDTH=(\d+)/i.exec(info);
    const height = resM ? parseInt(resM[1], 10) : 0;
    const bandwidth = bwM ? parseInt(bwM[1], 10) : 0;
    const label = height ? (height + 'p') : (bandwidth ? (Math.round(bandwidth / 1000) + 'k') : '');
    variants.push({ url: fullUrl, quality: label, height: height, bandwidth: bandwidth });
  }
  variants.sort(function (a, b) { return (b.height - a.height) || (b.bandwidth - a.bandwidth); });
  const dedup = [], seenQ = {};
  for (let i = 0; i < variants.length; i++) {
    const v = variants[i];
    if (v.quality) { if (hasOwn.call(seenQ, v.quality)) continue; seenQ[v.quality] = true; }
    dedup.push(v);
  }
  return { drm: false, variants: dedup };
}

function parseSlugInput(rawId) {
  const s = String(rawId || '').trim();
  if (s.indexOf('en__') === 0) return { isEn: true, slug: s.slice(4).trim() };
  if (s.indexOf('en:') === 0) return { isEn: true, slug: s.slice(3).trim() };
  return { isEn: false, slug: s };
}

async function resolveSeriesId(rawId, budget) {
  const info = parseSlugInput(rawId);
  const slug = info.slug;
  const cacheKey = info.isEn ? ('en__' + slug) : slug;
  const cached = state.caches.seriesId.get(cacheKey);
  if (cached) return cached;
  if (state.inflightIds.has(cacheKey)) return state.inflightIds.get(cacheKey);

  const job = (async function () {
    const primaryPath = info.isEn ? ('/en/series/' + encodeURIComponent(slug) + '/episode-1') : ('/izle/' + encodeURIComponent(slug));
    const w = await httpRequest(primaryPath, { budget: budget });
    if (w.ok && w.text) {
      const meta = parseWatchMetadata(w.text);
      if (meta.numId) { state.caches.seriesId.set(cacheKey, meta.numId, LIMITS.SERIES_ID_TTL_MS); return meta.numId; }
    }
    if (!budget || budget.canSpend(1)) {
      const detailPath = info.isEn ? ('/en/series/' + encodeURIComponent(slug)) : ('/dizi/' + encodeURIComponent(slug));
      const d = await httpRequest(detailPath, { budget: budget });
      if (d.ok && d.text) {
        const km = /\/k\/(\d+)-\d+\.webp/i.exec(d.text);
        if (km) { state.caches.seriesId.set(cacheKey, km[1], LIMITS.SERIES_ID_TTL_MS); return km[1]; }
      }
    }
    return '';
  })();
  state.inflightIds.set(cacheKey, job);
  try { return await job; } finally { state.inflightIds.delete(cacheKey); }
}

async function getFilters() {
  const cached = state.caches.filters.get('tr');
  if (cached) return cached;

  let platforms = [], genres = [], liveTurkish = false;
  try {
    let pRes = await httpRequest('/platformlar');
    if (pRes && pRes.ok && isEnglishHtml(pRes.text)) {
      if (await tryRecoverTurkishSession()) {
        pRes = await httpRequest('/platformlar', { noCoalesce: true });
      }
    }
    if (pRes && pRes.ok && pRes.text) {
      const enPage = isEnglishHtml(pRes.text);
      platforms = readPlatforms(pRes.text);
      genres = readGenres(pRes.text);
      if (!enPage && platforms.length >= 25) {
        liveTurkish = true;
      }
    }

    if (!liveTurkish || !genres.length) {
      let dRes = await httpRequest('/diziler');
      if (dRes && dRes.ok && isEnglishHtml(dRes.text)) {
        if (await tryRecoverTurkishSession()) {
          dRes = await httpRequest('/diziler', { noCoalesce: true });
        }
      }
      if (dRes && dRes.ok && dRes.text) {
        const enPage = isEnglishHtml(dRes.text);
        const selP = readSelectOptions(dRes.text, 'provider');
        const selG = readSelectOptions(dRes.text, 'genre', { dublajli: true });
        if (!enPage && selP.length >= 25) {
          if (platforms.length < selP.length) {
            const countMap = {};
            for (let i = 0; i < platforms.length; i++) if (platforms[i].count) countMap[platforms[i].value] = platforms[i].count;
            platforms = selP.map(function (o) {
              const item = { value: o.value, label: o.label };
              if (countMap[o.value]) item.count = countMap[o.value];
              return item;
            });
          }
          liveTurkish = true;
        } else if (!platforms.length) {
          platforms = readPlatforms(dRes.text);
        }
        if (selG.length) genres = selG;
        else if (!genres.length) genres = readGenres(dRes.text);
      }
    }
  } catch (e) {}

  if (liveTurkish) {
    platforms = mergePlatformsWithFallback(platforms);
  } else if (!platforms.length) {
    platforms = FALLBACK_PLATFORMS;
  }
  if (!genres.length) genres = FALLBACK_GENRES;

  const result = {
    filters: [
      { id: 'platform', label: 'Platform', kind: 'single', options: platforms },
      { id: 'genre', label: 'Tür', kind: 'single', options: genres },
      {
        id: 'audio',
        label: 'Ses',
        kind: 'single',
        options: [
          { value: 'dublaj', label: 'Dublajlı' },
          { value: 'orijinal', label: 'Orijinal Ses (Altyazılı)' }
        ]
      }
    ],
    sorts: [
      { value: 'popular_yearly', label: 'Popüler (Tüm zamanlar)' },
      { value: 'popular_weekly', label: 'Haftalık popüler' },
      { value: 'popular_monthly', label: 'Aylık popüler' },
      { value: 'popular_daily', label: 'Günlük popüler' },
      { value: 'latest', label: 'Yeni eklenen' }
    ],
    orders: [],
    partial: !liveTurkish
  };

  if (liveTurkish) state.caches.filters.set('tr', result, LIMITS.FILTERS_TTL_MS);
  return result;
}

function buildFilteredDizilerPath(platform, genre, audio, sort, page) {
  const params = [];
  if (platform) params.push('provider=' + encodeURIComponent(platform));
  if (genre) params.push('genre=' + encodeURIComponent(genre));
  if (audio === 'dublaj') params.push('dubbed=1');
  if (sort) params.push('sort=' + encodeURIComponent(sort));
  if (page > 1) params.push('page=' + page);
  return '/diziler' + (params.length ? '?' + params.join('&') : '');
}

async function getCatalog(query, page) {
  const values = (query && query.values) || {};
  const platform = one(values, 'platform');
  const genre = one(values, 'genre');
  const audio = one(values, 'audio');
  const sort = (query && query.sort) ? String(query.sort).trim() : '';
  page = Math.max(1, parseInt(page, 10) || 1);

  const hasCombo = Boolean((platform && genre) || (audio === 'dublaj' && (platform || genre)));
  let fullPath = '', fallbackPaths = [], serverDubFiltered = false;
  const notes = [];

  if (hasCombo) {
    fullPath = buildFilteredDizilerPath(platform, genre, audio, sort, page);
    serverDubFiltered = (audio === 'dublaj');
    if (platform) fallbackPaths.push('/p/' + encodeURIComponent(platform) + (page > 1 ? '?page=' + page : ''));
  } else if (platform) {
    const p = [];
    if (sort && sort !== 'popular_yearly' && sort !== 'popular') p.push('sort=' + encodeURIComponent(sort));
    if (page > 1) p.push('page=' + page);
    const qs = p.length ? '?' + p.join('&') : '';
    fullPath = '/p/' + encodeURIComponent(platform) + qs;
    fallbackPaths.push(buildFilteredDizilerPath(platform, '', '', sort, page));
    fallbackPaths.push('/en/studio/' + encodeURIComponent(platform) + (page > 1 ? '?page=' + page : ''));
  } else if (genre) {
    const p = [];
    if (sort && sort !== 'popular_yearly' && sort !== 'popular') p.push('sort=' + encodeURIComponent(sort));
    if (page > 1) p.push('page=' + page);
    const qs = p.length ? '?' + p.join('&') : '';
    fullPath = '/kategori/' + encodeURIComponent(genre) + qs;
    fallbackPaths.push(buildFilteredDizilerPath('', genre, '', sort, page));
    fallbackPaths.push('/en/genre/' + encodeURIComponent(genre) + (page > 1 ? '?page=' + page : ''));
  } else if (audio === 'dublaj') {
    const p = [];
    if (sort && sort !== 'popular_yearly' && sort !== 'popular') p.push('sort=' + encodeURIComponent(sort));
    if (page > 1) p.push('page=' + page);
    const qs = p.length ? '?' + p.join('&') : '';
    fullPath = '/turkce-dublaj-drama' + qs;
    fallbackPaths.push(buildFilteredDizilerPath('', '', 'dublaj', sort, page));
    serverDubFiltered = true;
  } else if (sort === 'latest') {
    fullPath = '/diziler' + (page > 1 ? '?page=' + page : '');
    fallbackPaths.push('/populer' + (page > 1 ? '?page=' + page : ''));
  } else {
    const p = [];
    if (sort && sort !== 'popular_yearly' && sort !== 'popular') p.push('sort=' + encodeURIComponent(sort));
    if (page > 1) p.push('page=' + page);
    const qs = p.length ? '?' + p.join('&') : '';
    fullPath = '/populer' + qs;
    fallbackPaths.push('/diziler' + qs);
  }

  const cacheKey = fullPath + '|aud:' + audio;
  const cached = state.caches.catalog.get(cacheKey);
  if (cached) return cached;

  let res = await httpRequest(fullPath);
  if (res.ok && isEnglishHtml(res.text)) {
    if (await tryRecoverTurkishSession()) {
      const retry = await httpRequest(fullPath, { noCoalesce: true });
      if (retry.ok) res = retry;
    }
  }

  let rawItems = res.ok ? readCards(res.text, { forceDubbed: serverDubFiltered }) : [];

  if (!res.ok || !rawItems.length) {
    for (let i = 0; i < fallbackPaths.length; i++) {
      const fp = fallbackPaths[i];
      if (!fp || fp === fullPath) continue;
      const fb = await httpRequest(fp);
      if (fb.ok) {
        const fbItems = readCards(fb.text, { forceDubbed: serverDubFiltered });
        if (fbItems.length) {
          res = fb;
          rawItems = fbItems;
          notes.push('yedek');
          break;
        }
      }
    }
  }

  if (!res.ok) {
    return { items: [], hasMore: false, total: -1, debug: formatDebug(res.meta, res.errorMessage || res.errorType || 'hata') };
  }

  const hasMore = detectHasMore(res.text, page, rawItems.length);
  let items = rawItems;
  if (audio === 'dublaj' && !serverDubFiltered) items = rawItems.filter(function (x) { return x.badge === 'Dublajlı'; });
  else if (audio === 'orijinal') items = rawItems.filter(function (x) { return x.badge !== 'Dublajlı'; });

  if (isEnglishHtml(res.text)) notes.push('dil:EN');
  notes.push('dizi ' + items.length + (items.length !== rawItems.length ? '/' + rawItems.length : ''));
  const output = { items: items, hasMore: hasMore, total: -1, debug: formatDebug(res.meta, notes.join(' · ')) };
  if (rawItems.length > 0 && !isEnglishHtml(res.text)) state.caches.catalog.set(cacheKey, output, LIMITS.CATALOG_TTL_MS);
  return output;
}

async function getEpisodes(id) {
  const info = parseSlugInput(id);
  const slug = info.slug;
  if (!slug) return { episodes: [], debug: 'kimlik_eksik' };
  const cacheKey = info.isEn ? ('en__' + slug) : slug;
  const cached = state.caches.episodes.get(cacheKey);
  if (cached) return cached;

  const detailPath = info.isEn ? ('/en/series/' + encodeURIComponent(slug)) : ('/dizi/' + encodeURIComponent(slug));
  const watchPath = info.isEn ? ('/en/series/' + encodeURIComponent(slug) + '/episode-1') : ('/izle/' + encodeURIComponent(slug));

  const results = await Promise.all([
    httpRequest(detailPath),
    httpRequest(watchPath)
  ]);
  const detailRes = results[0], watchRes = results[1];
  if (!detailRes.ok && !watchRes.ok) {
    return { episodes: [], debug: formatDebug(detailRes.meta, detailRes.errorMessage || detailRes.errorType || 'sayfa_alinamadi') };
  }

  const ld = (detailRes.ok && detailRes.text) ? (parseTvJsonLd(detailRes.text) || {}) : {};
  const watchMeta = (watchRes.ok && watchRes.text) ? parseWatchMetadata(watchRes.text) : { numId: '', count: 0, title: '' };
  if (watchMeta.numId) state.caches.seriesId.set(cacheKey, watchMeta.numId, LIMITS.SERIES_ID_TTL_MS);
  else if (detailRes.ok && detailRes.text) {
    const km = /\/k\/(\d+)-\d+\.webp/i.exec(detailRes.text);
    if (km) state.caches.seriesId.set(cacheKey, km[1], LIMITS.SERIES_ID_TTL_MS);
  }

  const h1M = detailRes.text ? /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(detailRes.text) : null;
  const title = (ld.name ? decode(String(ld.name)) : '') || (h1M ? plain(h1M[1]) : '') || watchMeta.title || slugToTitle(slug);
  const desc = ld.description ? decode(String(ld.description)) : '';

  let platform = (ld.productionCompany && ld.productionCompany.name) ? decode(String(ld.productionCompany.name)) : '';
  if (!platform && detailRes.text) {
    const sm = /<a[^>]*href="\/(?:p|en\/studio)\/[a-z0-9-]+"[^>]*>([\s\S]*?)<\/a>/i.exec(extractMainRegion(detailRes.text));
    if (sm) platform = cleanPlatformLabel(plain(sm[1]), '');
  }

  let poster = null;
  if (Array.isArray(ld.image) && ld.image.length) poster = abs(ld.image[ld.image.length - 1]);
  else if (typeof ld.image === 'string' && ld.image) poster = abs(ld.image);
  else if (detailRes.text) poster = extractPosterFromHtml(extractMainRegion(detailRes.text));

  let episodes = (watchRes.ok && watchRes.text) ? extractRealEpisodesFromWatch(watchRes.text, slug) : [];
  if (!episodes.length && detailRes.ok && detailRes.text) episodes = extractRealEpisodesFromWatch(detailRes.text, slug);
  let sourceTag = 'gercek';

  if (!episodes.length) {
    let count = Number(ld.numberOfEpisodes) || watchMeta.count || 0;
    if (!count && detailRes.text) {
      const em = /(\d+)\s*(?:b[öo]l[üu]m|episodes?)\b/i.exec(extractMainRegion(detailRes.text));
      if (em) count = parseInt(em[1], 10) || 0;
    }
    sourceTag = 'fallback';
    for (let n = 1; n <= count; n++) episodes.push({ number: n, title: 'Bölüm ' + n });
  }

  const refMeta = detailRes.ok ? detailRes.meta : watchRes.meta;
  const output = { title: title, poster: poster, description: desc, platform: platform, episodes: episodes, debug: formatDebug(refMeta, 'bölüm ' + episodes.length + ' (' + sourceTag + ')') };
  if (episodes.length > 0) state.caches.episodes.set(cacheKey, output, LIMITS.EPISODES_TTL_MS);
  return output;
}

async function getPlay(id, episode) {
  const slug = String(id || '').trim();
  const epNum = parseInt(episode, 10);
  state.lastPlayReason = '';
  if (!slug || !(epNum >= 1)) { state.lastPlayReason = 'invalid_args'; return []; }

  const info = parseSlugInput(slug);
  const budget = createBudget(LIMITS.MAX_REQUESTS_PER_CALL);
  const ref = info.isEn
    ? (root() + '/en/series/' + encodeURIComponent(info.slug) + '/episode-' + encodeURIComponent(epNum))
    : (root() + '/izle/' + encodeURIComponent(info.slug));
  const numId = await resolveSeriesId(slug, budget);
  if (!numId) { state.lastPlayReason = 'id_missing'; return []; }

  let ticket = await ensureTicket({ force: false, referer: ref, budget: budget });
  if (!ticket.ok && !budget.canSpend(1)) { state.lastPlayReason = ticket.reason || 'ticket_failed'; return []; }

  let playData = null, ticketRetries = 0, definiteErrors = 0, lastReason = 'unknown';
  for (let attempt = 0; attempt < 3 && budget.canSpend(1); attempt++) {
    const usedGen = ticket.generation;
    const res = await httpRequest('/api/play/' + encodeURIComponent(numId) + '/' + encodeURIComponent(epNum), {
      json: true, noCoalesce: true, cookie: ticket.cookie, referer: ref, budget: budget
    });
    if (res.status === 412) {
      lastReason = 'ticket_expired';
      if (ticketRetries < 1 && budget.canSpend(3)) {
        ticketRetries++;
        ticket = await ensureTicket({ force: true, failedGeneration: usedGen, referer: ref, budget: budget });
        if (!ticket.ok) { lastReason = ticket.reason || 'ticket_refresh_failed'; break; }
        continue;
      }
      break;
    }
    if (res.status === 409) { lastReason = 'unplayable_409'; break; }
    if (res.status === 404) { lastReason = 'not_found'; break; }
    if (res.errorType === 'network_error' || res.errorType === 'read_error') {
      lastReason = res.errorType;
      await sleep(Math.min(2000, 300 * (1 << attempt)));
      continue;
    }
    const j = res.json;
    if (!j || typeof j !== 'object') {
      lastReason = res.errorType || 'invalid_json';
      if (res.status >= 500) { await sleep(Math.min(2000, 400 * (1 << attempt))); continue; }
      break;
    }
    if (j.durum === 'hazir' && j.url) { playData = j; lastReason = 'ok'; break; }
    if (j.durum === 'yok') { lastReason = String(j.neden || 'unavailable'); break; }
    lastReason = String(j.neden || j.durum || 'preparing');
    if (j.kesin && ++definiteErrors >= 2) break;
    const serverWaitMs = (Number(j.bekle) > 0 ? Math.min(3, Number(j.bekle)) : 1) * 1000;
    await sleep(Math.min(2500, Math.max(serverWaitMs, 400 * (1 << attempt))));
  }

  if (!playData || !playData.url) { state.lastPlayReason = lastReason; return []; }
  const streamUrl = abs(playData.url, root() + '/');
  if (!/^https?:\/\//i.test(streamUrl)) { state.lastPlayReason = 'invalid_stream_url'; return []; }
  const unsupportedReason = isUnsupportedOrDrmStream(playData, streamUrl);
  if (unsupportedReason) { state.lastPlayReason = unsupportedReason; return []; }

  const streamType = detectStreamType(playData.tur, streamUrl);
  const subtitles = pickSubtitles(playData.alt, root() + '/');
  const mainHeaders = buildPlayHeaders(streamUrl, ticket.cookie);
  const mainQuality = extractQualityFromUrl(streamUrl);

  if (streamType === 'hls' && budget.canSpend(1)) {
    try {
      const m3u = await httpRequest(streamUrl, {
        accept: 'application/vnd.apple.mpegurl, application/x-mpegURL, text/plain, */*',
        referer: root() + '/',
        cookie: isTrustedDomain(getHostname(streamUrl)) ? ticket.cookie : '',
        noCoalesce: true,
        budget: budget
      });
      if (m3u.ok && m3u.text && m3u.text.indexOf('#EXTM3U') >= 0) {
        const parsed = parseHlsMasterPlaylist(m3u.text, m3u.url || streamUrl);
        if (parsed.drm) { state.lastPlayReason = 'drm_hls_key'; return []; }
        if (parsed.variants.length > 1) {
          const sources = [{ name: 'Drama Dizilerim', title: 'Otomatik', quality: 'Oto', url: streamUrl, type: 'hls', headers: mainHeaders, subtitles: subtitles }];
          for (let i = 0; i < parsed.variants.length; i++) {
            const v = parsed.variants[i];
            sources.push({ name: 'Drama Dizilerim', title: v.quality || 'Video', quality: v.quality || '', url: v.url, type: 'hls', headers: buildPlayHeaders(v.url, ticket.cookie), subtitles: subtitles });
          }
          state.lastPlayReason = 'ok_master';
          return sources;
        }
      }
    } catch (e) {}
  }

  state.lastPlayReason = 'ok';
  return [{ name: 'Drama Dizilerim', title: mainQuality || 'Video', quality: mainQuality, url: streamUrl, type: streamType, headers: mainHeaders, subtitles: subtitles }];
}

async function getSearch(text) {
  const q = String(text || '').trim().slice(0, 80);
  if (!q) return { items: [], hasMore: false, total: 0 };
  const cacheKey = q.toLowerCase();
  const cached = state.caches.search.get(cacheKey);
  if (cached) return cached;

  let res = await httpRequest('/diziler?q=' + encodeURIComponent(q));
  let items = res.ok ? readCards(res.text) : [];
  if (!items.length) {
    const enRes = await httpRequest('/en/series?q=' + encodeURIComponent(q));
    if (enRes.ok) {
      const enItems = readCards(enRes.text);
      if (enItems.length) { res = enRes; items = enItems; }
    }
  }
  if (!res.ok) return { items: [], hasMore: false, total: -1, debug: formatDebug(res.meta, res.errorMessage || res.errorType || 'arama_hatasi') };

  const output = { items: items, hasMore: false, total: items.length, debug: formatDebug(res.meta, 'sonuç ' + items.length) };
  state.caches.search.set(cacheKey, output, LIMITS.SEARCH_TTL_MS);
  return output;
}

module.exports = { getFilters: getFilters, getCatalog: getCatalog, getEpisodes: getEpisodes, getPlay: getPlay, getSearch: getSearch };
