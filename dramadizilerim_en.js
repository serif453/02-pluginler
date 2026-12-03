/*
 * Drama Dizilerim (EN) Shorts plugini (02 IPTV, 2026-12-04, 1.0.0).
 * dramadizilerim.net'in 119.000+ dizilik İngilizce kataloğunu (74 stüdyo: ReelShort, NetShort, DramaWave, DramaBox,
 * PineDrama, ShortMax, My Drama, ReelAI...) üyeliksiz ve kilitsiz olarak sunar.
 *
 * Kullanılan adresler:
 *   /en/studios                                         → 74 stüdyo ve dizi sayıları (HTML)
 *   /en/genres                                          → türler ve dizi sayıları (HTML)
 *   /en/dz/populer · /en/dz/diziler                     → popüler / yeni katalog, sayfalama (?page=) ve sıralama (?sort=)
 *   /en/studio/<platform> · /en/genre/<tür>             → stüdyo ve tür katalogları
 *   /en/dubbed                                          → İngilizce dublajlı diziler
 *   /en/search?q=<aranan>                               → arama
 *   /en/series/<slug> · /en/series/<slug>/episode-1     → dizi detayı, gerçek bölüm listesi ve sayısal dizi kimliği
 *   /api/b (GET + POST)                                 → SHA-256 tarayıcı bileti (__Host-b çerezi)
 *   /api/play/<diziId>/<bölüm>                          → { durum, tur, url, alt: [{ dil, src }], coz }
 */

const BASE = 'https://dramadizilerim.net';
const ROOT_HOST = 'dramadizilerim.net';

const LIMITS = {
  MAX_REQUESTS_PER_CALL: 11,
  MAX_POW_Z: 22,
  MAX_POW_ATTEMPTS: 250000,
  MAX_POW_MS: 8000,
  POW_YIELD_INTERVAL: 2048,
  TICKET_DEFAULT_TTL_MS: 10 * 60 * 60 * 1000,
  FILTERS_TTL_MS: 30 * 60 * 1000,
  SERIES_ID_TTL_MS: 6 * 60 * 60 * 1000,
  EPISODES_TTL_MS: 5 * 60 * 1000,
  CATALOG_TTL_MS: 60 * 1000,
  SEARCH_TTL_MS: 60 * 1000,
  MAX_GENRE_OPTIONS: 50
};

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

// ── Yardımcı Durum ve Önbellekler ──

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
  ticket: {
    cookie: '',
    expiresAt: 0,
    generation: 0,
    inflight: null
  },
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

// ── URL, Metin ve Debug Yardımcıları ──

function root() {
  return state.origin || BASE;
}

function getHostname(urlStr) {
  try {
    return new URL(String(urlStr || '')).hostname.toLowerCase();
  } catch (e) {
    return '';
  }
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
  try {
    return new URL(s, base).href;
  } catch (e) {
    return root() + (s.charAt(0) === '/' ? s : '/' + s);
  }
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

function plain(h) {
  return decode(String(h || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function formatDebug(meta, extra) {
  const m = meta || { status: 0, size: 0, host: '' };
  const parts = [
    'kod ' + (m.status || 0),
    Math.round((m.size || 0) / 1024) + ' KB',
    m.host || '?'
  ];
  if (m.error) parts.push(m.error);
  if (extra) parts.push(extra);
  return parts.join(' · ');
}

function sleep(ms) {
  return new Promise(function (resolve) {
    if (typeof setTimeout === 'function' && ms > 0) {
      setTimeout(resolve, ms);
    } else {
      Promise.resolve().then(resolve);
    }
  });
}

function yieldMicrotask() {
  return Promise.resolve();
}

// ── Cookie Yönetimi ──

function splitSetCookieHeader(raw) {
  const lines = [];
  if (Array.isArray(raw)) {
    for (let i = 0; i < raw.length; i++) {
      if (raw[i]) lines.push(String(raw[i]));
    }
  } else if (raw) {
    const byLine = String(raw).split(/\r?\n/);
    for (let i = 0; i < byLine.length; i++) {
      if (byLine[i].trim()) lines.push(byLine[i].trim());
    }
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
      if (typeof res.headers.getSetCookie === 'function') {
        raw = res.headers.getSetCookie();
      } else if (typeof res.headers.get === 'function') {
        raw = res.headers.get('set-cookie') || res.headers.get('Set-Cookie') || '';
      }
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

    let expiresAt = 0;
    let deleted = false;

    for (let j = 1; j < segs.length; j++) {
      const attr = segs[j].trim();
      const aeq = attr.indexOf('=');
      if (aeq <= 0) continue;
      const ak = attr.slice(0, aeq).trim().toLowerCase();
      const av = attr.slice(aeq + 1).trim();
      if (ak === 'max-age') {
        const sec = parseInt(av, 10);
        if (Number.isFinite(sec)) {
          if (sec <= 0) deleted = true;
          else expiresAt = now + sec * 1000;
        }
      } else if (ak === 'expires' && !expiresAt) {
        const ts = Date.parse(av);
        if (Number.isFinite(ts)) {
          if (ts <= now) deleted = true;
          else expiresAt = ts;
        }
      }
    }

    if (!expiresAt && !deleted && name === '__Host-b') {
      const tm = /^(\d{9,11})\./.exec(value);
      if (tm) {
        const tsMs = parseInt(tm[1], 10) * 1000;
        if (tsMs > now && tsMs < now + 30 * 24 * 60 * 60 * 1000) {
          expiresAt = tsMs;
        }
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
    if (e.deleted || e.value === '') {
      delete map[e.name];
    } else {
      if (!hasOwn.call(map, e.name)) order.push(e.name);
      map[e.name] = e.value;
    }
  }

  const out = [];
  for (let i = 0; i < order.length; i++) {
    const k = order[i];
    if (hasOwn.call(map, k)) out.push(k + '=' + map[k]);
  }
  return out.join('; ');
}

// ── HTTP İstemcisi ──

async function httpRequest(target, opts) {
  opts = opts || {};
  const isAbsolute = /^https?:\/\//i.test(target);
  const url = isAbsolute ? target : (root() + target);
  const method = String(opts.method || 'GET').toUpperCase();
  const canCoalesce = method === 'GET' && !opts.noCoalesce;
  const coalesceKey = canCoalesce ? (url + '|' + (opts.json ? '1' : '0') + '|' + (opts.cookie || '')) : '';

  if (canCoalesce && state.inflightGets.has(coalesceKey)) {
    return state.inflightGets.get(coalesceKey);
  }

  if (opts.budget && !opts.budget.spend()) {
    return {
      status: 0,
      ok: false,
      text: '',
      json: null,
      cookieEntries: [],
      errorType: 'budget_exhausted',
      meta: { status: 0, size: 0, host: getHostname(url), error: 'istek_siniri' }
    };
  }

  const run = (async function () {
    const headers = {
      'Accept': opts.accept || (opts.json ? 'application/json' : 'text/html,application/xhtml+xml'),
      'Accept-Language': 'en-US,en;q=0.9,tr;q=0.5'
    };
    if (opts.referer !== false) {
      headers['Referer'] = opts.referer || (root() + '/en/');
    }
    if (opts.cookie && isTrustedDomain(getHostname(url))) {
      headers['Cookie'] = opts.cookie;
    }
    if (method === 'POST') {
      headers['Content-Type'] = 'application/json';
      if (isTrustedDomain(getHostname(url))) headers['Origin'] = root();
    }

    const init = { method: method, headers: headers };
    if (opts.body !== undefined) init.body = opts.body;

    let res;
    try {
      res = await fetch(url, init);
    } catch (e) {
      return {
        status: 0,
        ok: false,
        text: '',
        json: null,
        cookieEntries: [],
        errorType: 'network_error',
        errorMessage: String((e && e.message) || e).slice(0, 140),
        meta: { status: 0, size: 0, host: getHostname(url), error: 'ag_hatasi' }
      };
    }

    const finalUrl = (res && res.url) ? String(res.url) : url;
    const finalHost = getHostname(finalUrl);
    if (!isAbsolute && isPrimaryHost(finalHost)) {
      try {
        state.origin = new URL(finalUrl).origin;
      } catch (e) {}
    }

    let text = '';
    try {
      text = await res.text();
    } catch (e) {
      return {
        status: res.status || 0,
        ok: false,
        text: '',
        json: null,
        cookieEntries: [],
        errorType: 'read_error',
        errorMessage: String((e && e.message) || e).slice(0, 140),
        meta: { status: res.status || 0, size: 0, host: finalHost, error: 'okuma_hatasi' }
      };
    }

    const cookieEntries = parseSetCookieList(res);
    const meta = {
      status: res.status || 0,
      size: text.length,
      host: finalHost,
      error: ''
    };

    let json = null;
    let errorType = '';

    if (opts.json) {
      if (!text.trim()) {
        errorType = 'empty_body';
      } else {
        try {
          json = JSON.parse(text);
        } catch (e) {
          errorType = 'invalid_json';
        }
      }
    } else if (!text.trim()) {
      errorType = 'empty_body';
    }

    if (res.status === 412) {
      errorType = 'http_412';
    } else if (res.status >= 500) {
      errorType = errorType === 'invalid_json' ? 'http_5xx_invalid_json' : 'http_5xx';
    } else if (res.status >= 400) {
      errorType = 'http_4xx';
    }

    if (errorType && !res.ok) meta.error = errorType;

    return {
      status: res.status || 0,
      ok: Boolean(res.ok),
      url: finalUrl,
      text: text,
      json: json,
      cookieEntries: cookieEntries,
      errorType: errorType,
      meta: meta
    };
  })();

  if (canCoalesce) {
    state.inflightGets.set(coalesceKey, run);
    run.finally(function () {
      state.inflightGets.delete(coalesceKey);
    });
  }

  return run;
}

// ── UTF-8, SHA-256 ve Midstate PoW ──

function utf8Bytes(str) {
  const s = String(str || '');
  const bytes = [];
  for (let i = 0; i < s.length; i++) {
    let cp = s.charCodeAt(i);
    if (cp < 0x80) {
      bytes.push(cp);
    } else if (cp < 0x800) {
      bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < s.length) {
      const next = s.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        cp = ((cp - 0xd800) << 10) + (next - 0xdc00) + 0x10000;
        i++;
        bytes.push(
          0xf0 | (cp >> 18),
          0x80 | ((cp >> 12) & 0x3f),
          0x80 | ((cp >> 6) & 0x3f),
          0x80 | (cp & 0x3f)
        );
      } else {
        bytes.push(0xef, 0xbf, 0xbd);
      }
    } else if (cp >= 0xd800 && cp <= 0xdfff) {
      bytes.push(0xef, 0xbf, 0xbd);
    } else {
      bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    }
  }
  return bytes;
}

function compressBlock(st, w, offset, m) {
  let a = st[0], bb = st[1], c = st[2], d = st[3];
  let e = st[4], f = st[5], g = st[6], hh = st[7];

  for (let j = 0; j < 64; j++) {
    if (j < 16) {
      m[j] = w[offset + j];
    } else {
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

    hh = g; g = f; f = e; e = (d + t1) | 0;
    d = c; c = bb; bb = a; a = (t1 + t2) | 0;
  }

  st[0] = (st[0] + a) | 0;
  st[1] = (st[1] + bb) | 0;
  st[2] = (st[2] + c) | 0;
  st[3] = (st[3] + d) | 0;
  st[4] = (st[4] + e) | 0;
  st[5] = (st[5] + f) | 0;
  st[6] = (st[6] + g) | 0;
  st[7] = (st[7] + hh) | 0;
}

function leadingZeroBits(words) {
  let total = 0;
  for (let i = 0; i < words.length; i++) {
    const x = words[i] >>> 0;
    if (x === 0) {
      total += 32;
      continue;
    }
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

  const midState = new Int32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
  ]);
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
    if (n === 0) {
      digitBuf[0] = 48;
      dLen = 1;
    } else {
      let tmp = n;
      while (tmp > 0) {
        digitBuf[dLen++] = 48 + (tmp % 10);
        tmp = Math.floor(tmp / 10);
      }
    }

    const remLen = remPrefixLen + dLen;
    const totalLen = prefixBytes.length + dLen;
    const tailWords = (((remLen + 8) >> 6) + 1) << 4;

    tailWordsBuf.fill(0, 0, tailWords);
    for (let i = 0; i < remPrefixLen; i++) {
      tailWordsBuf[i >> 2] |= prefixBytes[remOffset + i] << (24 - ((i & 3) << 3));
    }
    for (let i = 0; i < dLen; i++) {
      const pos = remPrefixLen + i;
      const b = digitBuf[dLen - 1 - i];
      tailWordsBuf[pos >> 2] |= b << (24 - ((pos & 3) << 3));
    }
    tailWordsBuf[remLen >> 2] |= 0x80 << (24 - ((remLen & 3) << 3));
    tailWordsBuf[tailWords - 2] = Math.floor(totalLen / 0x20000000) | 0;
    tailWordsBuf[tailWords - 1] = (totalLen << 3) | 0;

    workState.set(midState);
    compressBlock(workState, tailWordsBuf, 0, m);
    if (tailWords === 32) compressBlock(workState, tailWordsBuf, 16, m);

    const h0 = workState[0] >>> 0;
    if (h0 !== 0) {
      if (Math.clz32(h0) >= z) return n;
    } else if (leadingZeroBits(workState) >= z) {
      return n;
    }
  }

  return -1;
}

// ── Bilet / Oturum Yöneticisi ──

function hasFreshTicket() {
  return Boolean(state.ticket.cookie && Date.now() < state.ticket.expiresAt);
}

async function ensureTicket(opts) {
  opts = opts || {};
  const force = Boolean(opts.force);
  const failedGen = typeof opts.failedGeneration === 'number' ? opts.failedGeneration : -1;

  if (force && failedGen >= 0 && state.ticket.generation > failedGen && hasFreshTicket()) {
    return { cookie: state.ticket.cookie, generation: state.ticket.generation, ok: true };
  }

  if (!force && hasFreshTicket()) {
    return { cookie: state.ticket.cookie, generation: state.ticket.generation, ok: true };
  }

  if (state.ticket.inflight) {
    return state.ticket.inflight;
  }

  if (force) {
    state.ticket.cookie = '';
    state.ticket.expiresAt = 0;
  }

  const job = (async function () {
    const ch = await httpRequest('/api/b', {
      json: true,
      noCoalesce: true,
