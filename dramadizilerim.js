/*
 * Drama Dizilerim Shorts plugini (02 IPTV, 2026-12-02, 1.0.0).
 * 36 kısa dizi platformunu (FreeReels, NetShort, DramaWave, PineDrama, ReelShort, My Drama...) Türkçe altyazılı ve
 * Türkçe dublajlı olarak tek yerde sunar. Üyeliksiz ve kilitsizdir; bütün bölümler açıktır.
 *
 * Kullanılan adresler:
 *   /platformlar                                        → 36 platform ve dizi sayıları (HTML)
 *   /                                                   → öne çıkan kategoriler (HTML)
 *   /diziler · /p/<platform> · /kategori/<tür>          → katalog, sayfalama (?page=) ve sıralama (?sort=)
 *   /turkce-dublaj-drama                                → Türkçe dublajlı diziler
 *   /diziler?q=<aranan>                                 → arama
 *   /dizi/<slug> · /izle/<slug>                         → dizi detayı, bölüm sayısı ve sayısal dizi kimliği
 *   /api/b (GET + POST)                                 → 12-bit SHA-256 tarayıcı bileti (__Host-b çerezi)
 *   /api/play/<diziId>/<bölüm>                          → { durum, tur, url, alt: [{ dil, src }] }
 */
var BASE = 'https://dramadizilerim.net';
var origin = null;
var last = { status: 0, size: 0, host: '' };
var ticketCookie = '';
var idCache = {};

var SHA_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
];

function root() { return origin || BASE; }

function abs(u) {
  u = String(u || '').trim();
  if (!u) return '';
  return /^https?:\/\//i.test(u) ? u : root() + (u.charAt(0) === '/' ? u : '/' + u);
}

function decode(text) {
  return String(text || '')
    .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(parseInt(n, 10)); })
    .replace(/&#x([0-9a-f]+);/gi, function (_, n) { return String.fromCharCode(parseInt(n, 16)); })
    .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function plain(h) { return decode(String(h || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(); }

function debugLine(extra) {
  return 'kod ' + last.status + ' · ' + Math.round(last.size / 1024) + ' KB · ' + (last.host || '?') + (extra ? ' · ' + extra : '');
}

function extractCookies(res) {
  var raw = '';
  try {
    if (res && res.headers && typeof res.headers.get === 'function') {
      raw = res.headers.get('set-cookie') || res.headers.get('Set-Cookie') || '';
    }
  } catch (e) {}
  if (!raw) return '';
  var parts = String(raw).split(/\r?\n/);
  var pairs = [];
  for (var i = 0; i < parts.length; i++) {
    var first = parts[i].split(';')[0].trim();
    if (first && first.indexOf('=') > 0) pairs.push(first);
  }
  return pairs.join('; ');
}

function mergeCookies(prev, next) {
  var map = {};
  var order = [];
  function add(str) {
    if (!str) return;
    var list = String(str).split(';');
    for (var i = 0; i < list.length; i++) {
      var part = list[i].trim();
      var eq = part.indexOf('=');
      if (eq <= 0) continue;
      var k = part.slice(0, eq).trim();
      var v = part.slice(eq + 1).trim();
      if (!(k in map)) order.push(k);
      map[k] = v;
    }
  }
  add(prev);
  add(next);
  return order.map(function (k) { return k + '=' + map[k]; }).join('; ');
}

async function req(path, opts) {
  opts = opts || {};
  var headers = {
    'Accept': opts.json ? 'application/json' : 'text/html,application/xhtml+xml',
    'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
    'Referer': opts.referer || (root() + '/')
  };
  if (opts.cookie) headers['Cookie'] = opts.cookie;
  if (opts.method === 'POST') {
    headers['Content-Type'] = 'application/json';
    headers['Origin'] = root();
  }
  var init = { method: opts.method || 'GET', headers: headers };
  if (opts.body !== undefined) init.body = opts.body;

  var res = await fetch(root() + path, init);
  try { if (res.url) origin = new URL(res.url).origin; } catch (e) {}
  var text = await res.text();
  last.status = res.status;
  last.size = text.length;
  try { last.host = new URL(res.url || root()).hostname; } catch (e) { last.host = ''; }
  var ck = extractCookies(res);
  var json = null;
  if (opts.json) {
    try { json = JSON.parse(text); } catch (e) {}
  }
  return { status: res.status, ok: res.ok, text: text, json: json, cookie: ck };
}

function utf8Bytes(str) {
  var enc = encodeURIComponent(String(str || ''));
  var bytes = [];
  for (var i = 0; i < enc.length; i++) {
    if (enc.charAt(i) === '%') {
      bytes.push(parseInt(enc.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(enc.charCodeAt(i));
    }
  }
  return bytes;
}

function sha256Words(str) {
  var b = utf8Bytes(str);
  var n = b.length;
  var w = new Int32Array((((n + 8) >> 6) + 1) << 4);
  for (var i = 0; i < n; i++) w[i >> 2] |= b[i] << (24 - (i % 4) * 8);
  w[n >> 2] |= 0x80 << (24 - (n % 4) * 8);
  w[w.length - 1] = n * 8;

  var h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  var h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  var m = new Int32Array(64);

  for (var o = 0; o < w.length; o += 16) {
    var a = h0, bb = h1, c = h2, d = h3, e = h4, f = h5, g = h6, hh = h7;
    for (var j = 0; j < 64; j++) {
      if (j < 16) {
        m[j] = w[o + j];
      } else {
        var x = m[j - 15], y = m[j - 2];
        var s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
        var s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
        m[j] = (m[j - 16] + s0 + m[j - 7] + s1) | 0;
      }
      var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      var ch = (e & f) ^ (~e & g);
      var t1 = (hh + S1 + ch + SHA_K[j] + m[j]) | 0;
      var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      var maj = (a & bb) ^ (a & c) ^ (bb & c);
      var t2 = (S0 + maj) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + bb) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + hh) | 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7];
}

function leadingZeroBits(words) {
  var total = 0;
  for (var i = 0; i < words.length; i++) {
    var x = words[i] >>> 0;
    if (x === 0) { total += 32; continue; }
    total += Math.clz32(x);
    break;
  }
  return total;
}

async function ensureTicket(force, referer) {
  if (ticketCookie && !force) return ticketCookie;
  var ch = await req('/api/b', { json: true, referer: referer });
  if (!ch.ok || !ch.json || !ch.json.s) return '';
  var seed = String(ch.json.s);
  var z = Number(ch.json.z) || 12;
  var nonce = -1;
  for (var n = 0; n < 250000; n++) {
    if (leadingZeroBits(sha256Words(seed + ':' + n)) >= z) {
      nonce = n;
      break;
    }
  }
  if (nonce < 0) return '';
  var post = await req('/api/b', {
    method: 'POST',
    json: true,
    referer: referer,
    cookie: ch.cookie,
    body: JSON.stringify({ s: seed, n: String(nonce) })
  });
  var merged = mergeCookies(ch.cookie, post.cookie);
  if (post.ok && merged) ticketCookie = merged;
  return ticketCookie;
}

function readPlatforms(html) {
  var map = {};
  var out = [];
  var re = /<a[^>]*href="\/p\/([a-z0-9-]+)"[^>]*>([\s\S]*?)<\/a>/g;
  var m;
  while ((m = re.exec(html))) {
    var slug = m[1];
    var txt = plain(m[2]);
    if (!txt) continue;
    var label = txt;
    var count = 0;
    var cm = /^(.*?)\s+([\d.]+)$/.exec(txt);
    if (cm) {
      label = cm[1].trim();
      count = parseInt(cm[2].replace(/\./g, ''), 10) || 0;
    }
    if (!label) continue;
    if (!map[slug]) {
      var item = { value: slug, label: label };
      if (count > 0) item.count = count;
      map[slug] = item;
      out.push(item);
    } else if (count > 0 && !map[slug].count) {
      map[slug].count = count;
      map[slug].label = label;
    }
  }
  out.sort(function (a, b) { return (b.count || 0) - (a.count || 0); });
  return out;
}

function readGenres(html) {
  var seen = {};
  var out = [];
  var re = /<a[^>]*href="\/kategori\/([a-z0-9-]+)"[^>]*>([\s\S]*?)<\/a>/g;
  var m;
  while ((m = re.exec(html))) {
    var slug = m[1];
    if (slug === 'dublajli' || seen[slug]) continue;
    var label = plain(m[2]).replace(/\s+[\d.]+$/, '').trim();
    if (!label || /tümünü gör/i.test(label)) continue;
    seen[slug] = true;
    out.push({ value: slug, label: label });
  }
  return out;
}

async function getFilters() {
  var platforms = [];
  var genres = [];
  try {
    var res = await Promise.all([
      req('/platformlar'),
      req('/')
    ]);
    platforms = readPlatforms(res[0].text);
    genres = readGenres(res[1].text);
  } catch (e) {}

  var filters = [];
  if (platforms.length) filters.push({ id: 'platform', label: 'Platform', kind: 'single', options: platforms });
  if (genres.length) filters.push({ id: 'genre', label: 'Tür', kind: 'single', options: genres });
  filters.push({ id: 'audio', label: 'Ses', kind: 'single', options: [{ value: 'dublaj', label: 'Dublajlı' }] });

  return {
    filters: filters,
    sorts: [
      { value: 'latest', label: 'Yeni eklenen' },
      { value: 'popular_weekly', label: 'Haftalık popüler' },
      { value: 'popular_monthly', label: 'Aylık popüler' },
      { value: 'popular_daily', label: 'Günlük popüler' },
      { value: 'popular_yearly', label: 'Yıllık popüler' }
    ],
    orders: [],
    partial: !platforms.length
  };
}

function readCards(html) {
  var out = [];
  var seen = {};
  var re = /<a\b[^>]*href="\/dizi\/([A-Za-z0-9_-]+)"[^>]*>[\s\S]*?<\/a>/g;
  var m;
  while ((m = re.exec(html))) {
    var slug = m[1];
    var card = m[0];
    if (seen[slug] || card.indexOf('class="ad"') < 0) continue;
    seen[slug] = true;

    var title = plain((/<span[^>]*class="ad"[^>]*>([\s\S]*?)<\/span>/.exec(card) || [])[1] || '') ||
      plain((/alt="([^"]*)"/.exec(card) || [])[1] || '');
    var imgSrc = (/<img[^>]*\bsrc="([^"]+)"/.exec(card) || [])[1] || '';
    var poster = imgSrc ? abs(imgSrc.replace(/-(?:160|240|360)\.webp/, '-480.webp')) : null;
    var epsM = /<span[^>]*class="eps"[^>]*>([\s\S]*?)<\/span>/.exec(card);
    var epsNumM = /(\d+)/.exec(epsM ? plain(epsM[1]) : '');
    if (!epsNumM) epsNumM = /(\d+)\s*b[öo]l[üu]m/i.exec(plain(card));

    var rozet = plain((/<span[^>]*class="rozet"[^>]*>([\s\S]*?)<\/span>/.exec(card) || [])[1] || '');
    var isDubbed = /dublaj/i.test(rozet) || /dublaj/i.test(title);
    var platM = /<span[^>]*class="z-alt2"[^>]*>([^<]+)/.exec(card);
    var platform = platM ? plain(platM[1]) : '';

    out.push({
      id: slug,
      title: title,
      poster: poster,
      episodes: epsNumM ? parseInt(epsNumM[1], 10) : 0,
      badge: isDubbed ? 'Dublajlı' : 'Altyazılı',
      platform: platform
    });
  }
  return out;
}

function one(values, key) {
  var v = values && values[key];
  if (Array.isArray(v)) v = v[0];
  return v ? String(v) : '';
}

async function getCatalog(query, page) {
  var values = (query && query.values) || {};
  var platform = one(values, 'platform');
  var genre = one(values, 'genre');
  var audio = one(values, 'audio');
  var sort = (query && query.sort) ? String(query.sort) : '';
  page = Math.max(1, parseInt(page, 10) || 1);

  var path;
  if (platform) path = '/p/' + encodeURIComponent(platform);
  else if (genre) path = '/kategori/' + encodeURIComponent(genre);
  else if (audio === 'dublaj') path = '/turkce-dublaj-drama';
  else path = '/diziler';

  var params = [];
  if (sort) params.push('sort=' + encodeURIComponent(sort));
  if (page > 1) params.push('page=' + page);

  var res;
  try {
    res = await req(path + (params.length ? '?' + params.join('&') : ''));
  } catch (e) {
    return { items: [], hasMore: false, total: -1, debug: 'bağlantı: ' + String((e && e.message) || e).slice(0, 150) };
  }

  var items = readCards(res.text);
  if (audio === 'dublaj' && (platform || genre)) {
    items = items.filter(function (x) { return x.badge === 'Dublajlı'; });
  }
  var hasMore = items.length > 0 && res.text.indexOf('page=' + (page + 1)) >= 0;
  return { items: items, hasMore: hasMore, total: -1, debug: debugLine('dizi ' + items.length) };
}

function parseTvJsonLd(html) {
  var re = /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi;
  var m;
  while ((m = re.exec(html))) {
    try {
      var obj = JSON.parse(m[1].trim());
      if (obj && (obj['@type'] === 'TVSeries' || obj.numberOfEpisodes)) return obj;
    } catch (e) {}
  }
  return null;
}

async function getEpisodes(id) {
  var slug = String(id || '').trim();
  if (!slug) return { episodes: [], debug: 'kimlik' };

  var res;
  try {
    res = await req('/dizi/' + encodeURIComponent(slug));
  } catch (e) {
    return { episodes: [], debug: 'bağlantı: ' + String((e && e.message) || e).slice(0, 150) };
  }

  var ld = parseTvJsonLd(res.text) || {};
  var count = Number(ld.numberOfEpisodes) || 0;
  var title = ld.name ? decode(String(ld.name)) : plain((/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(res.text) || [])[1] || '');
  var desc = ld.description ? decode(String(ld.description)) : '';
  var platform = (ld.productionCompany && ld.productionCompany.name) ? decode(String(ld.productionCompany.name)) : '';
  var poster = null;
  if (Array.isArray(ld.image) && ld.image.length) {
    poster = abs(ld.image[ld.image.length - 1]);
  } else if (typeof ld.image === 'string' && ld.image) {
    poster = abs(ld.image);
  }

  var km = /\/k\/(\d+)-\d+\.webp/.exec(res.text);
  if (km) idCache[slug] = km[1];

  if (!count) {
    try {
      var w = await req('/izle/' + encodeURIComponent(slug));
      var dm = /data-id="(\d+)"/.exec(w.text);
      if (dm) idCache[slug] = dm[1];
      var sm = /data-son="(\d+)"/.exec(w.text);
      if (sm) count = parseInt(sm[1], 10) || 0;
      if (!title) title = decode((/data-baslik="([^"]+)"/.exec(w.text) || [])[1] || '');
    } catch (e) {}
  }

  var episodes = [];
  for (var n = 1; n <= count; n++) {
    episodes.push({ number: n, title: 'Bölüm ' + n });
  }

  return {
    title: title,
    poster: poster,
    description: desc,
    platform: platform,
    episodes: episodes,
    debug: debugLine('bölüm ' + episodes.length)
  };
}

function pickSubtitles(list) {
  var subs = (Array.isArray(list) ? list : []).filter(function (x) { return x && (x.src || x.url); });
  if (!subs.length) return [];
  var tr = subs.filter(function (x) { return /^(tr|tur|turkish)$/i.test(String(x.dil || x.lang || '')); })[0];
  var en = subs.filter(function (x) { return /^(en|eng|english)$/i.test(String(x.dil || x.lang || '')); })[0];
  if (tr) return [{ url: abs(tr.src || tr.url), lang: 'tur' }];
  if (en) return [{ url: abs(en.src || en.url), lang: 'eng' }];
  return [{ url: abs(subs[0].src || subs[0].url), lang: String(subs[0].dil || subs[0].lang || 'tur').toLowerCase() }];
}

async function resolveSeriesId(slug) {
  if (idCache[slug]) return idCache[slug];
  var w = await req('/izle/' + encodeURIComponent(slug));
  var m = /data-id="(\d+)"/.exec(w.text);
  if (m) {
    idCache[slug] = m[1];
    return m[1];
  }
  var km = /\/k\/(\d+)-\d+\.webp/.exec(w.text);
  if (km) {
    idCache[slug] = km[1];
    return km[1];
  }
  return '';
}

async function getPlay(id, episode) {
  var slug = String(id || '').trim();
  var epNum = Number(episode);
  if (!slug || !(epNum >= 1)) return [];

  var ref = root() + '/izle/' + encodeURIComponent(slug);
  var numId = await resolveSeriesId(slug);
  if (!numId) return [];

  var ck = await ensureTicket(false, ref);
  var playData = null;
  var ticketRetries = 0;

  for (var attempt = 0; attempt < 5; attempt++) {
    var r = await req('/api/play/' + encodeURIComponent(numId) + '/' + encodeURIComponent(epNum), {
      json: true,
      cookie: ck,
      referer: ref
    });
    if (r.status === 412 && ticketRetries < 2) {
      ticketRetries++;
      ck = await ensureTicket(true, ref);
      continue;
    }
    var j = r.json;
    if (j && j.durum === 'hazir' && j.url) {
      playData = j;
      break;
    }
    if (j && j.durum === 'yok') break;
    if (j && j.kesin && attempt >= 1) break;
  }

  if (!playData || !playData.url) return [];

  var streamUrl = abs(playData.url);
  if (!/^https?:\/\//i.test(streamUrl)) return [];

  var streamType = (playData.tur === 'mp4' || /\.mp4(\?|$)/i.test(streamUrl)) ? 'mp4' : 'hls';
  var qm = /\b(1080p|720p|480p|360p)\b/i.exec(streamUrl);
  var quality = qm ? qm[1] : '';
  var subtitles = pickSubtitles(playData.alt);
  var headers = { 'Referer': root() + '/' };
  if (ck && /dramadizilerim\.net/i.test(streamUrl)) headers['Cookie'] = ck;

  return [{
    name: 'Drama Dizilerim',
    title: quality || 'Video',
    quality: quality,
    url: streamUrl,
    type: streamType,
    headers: headers,
    subtitles: subtitles
  }];
}

async function getSearch(text) {
  var q = String(text || '').trim().slice(0, 80);
  if (!q) return { items: [], hasMore: false, total: 0 };

  var res;
  try {
    res = await req('/diziler?q=' + encodeURIComponent(q));
  } catch (e) {
    return { items: [], hasMore: false, total: -1, debug: 'bağlantı: ' + String((e && e.message) || e).slice(0, 150) };
  }

  var items = readCards(res.text);
  return {
    items: items,
    hasMore: false,
    total: items.length,
    debug: debugLine('sonuç ' + items.length)
  };
}

module.exports = {
  getFilters: getFilters,
  getCatalog: getCatalog,
  getEpisodes: getEpisodes,
  getPlay: getPlay,
  getSearch: getSearch
};
