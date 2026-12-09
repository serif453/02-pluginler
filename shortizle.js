/*
 * Shortizle Shorts plugini (02 IPTV, 2026-12-09, 1.0.1). shortizle.com: Türkçe altyazılı / dublajlı kısa dikey diziler
 * (DramaWave, ReelShort, NetShort... ~60 platform). Ücretsiz, üyeliksiz (sitenin ayarında abonelik kapalı, içerikler "free").
 * İlk sürüm plugin kaydediciyle (araclar/kaydedici) çıkarıldı: siteye bulut makinesinden erişilemiyor, laptopta denenecek.
 *
 * Site Laravel + Inertia: her sayfanın verisi HTML'deki <script data-page="app" type="application/json"> içinde JSON.
 *   /yeni-cikanlar, /trendler, /populer, /kategori/<slug>, /platform/<anahtar>  (?page=N)  → dizi listesi
 *   /search/suggest?q=&page=&full=1 (Accept: application/json)                              → {titles:{data,next_page_url}}
 *   /icerik/<slug>                                                                           → dizi: konu, sezonlar, bölümler
 *   /watch/<slug>/<sezon>/<bölüm>                                                            → externalSources (altyazi, dublaj)
 *   kaynağın resolve_url'si (sayfanın oturum çereziyle)                                      → {type:"hls", url}
 * Video çoğunlukla api.mybigdramapool.com'da düz HLS (standart AES-128 anahtarı listede, oynatıcı kendisi alır).
 * Sitenin oynatıcısındaki iki başka yol da var (koruma kutusu "protected-storage" ve "gateway_bootstrap"); ikisi de sitenin
 * kendi bilet adımları, aynen izlendi ama henüz bir dizide görülmedi.
 * Dizi kimliği = sitenin slug'ı (ör. cocukla-gelen-gercek-2zzx).
 */
var BASE = 'https://shortizle.com';
var NAME = 'Shortizle';
var last = { status: 0, size: 0, host: '' };

function decode(text) {
  return String(text || '')
    .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(parseInt(n, 10)); })
    .replace(/&#x([0-9a-f]+);/gi, function (_, n) { return String.fromCharCode(parseInt(n, 16)); })
    .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function debugLine(extra) {
  return 'kod ' + last.status + ' · ' + Math.round(last.size / 1024) + ' KB · ' + (last.host || '?') + (extra ? ' · ' + extra : '');
}

function failLine(e) { return 'bağlantı: ' + String((e && e.message) || e).slice(0, 150); }

/** Set-Cookie satırları → "ad=değer; ad=değer" (uygulamanın köprüsü satırları \n ile verir, Node getSetCookie ile). */
function cookiesOf(res) {
  var lines = [];
  try {
    if (res.headers.getSetCookie) lines = res.headers.getSetCookie();
    if (!lines.length) lines = String(res.headers.get('set-cookie') || '').split('\n');
  } catch (e) {}
  var jar = {};
  lines.forEach(function (l) {
    var m = /^\s*([A-Za-z0-9_.-]+)=([^;]*)/.exec(String(l || ''));
    if (m && m[2] !== '' && !/^deleted$/i.test(m[2])) jar[m[1]] = m[2];
  });
  return jar;
}

function cookieHeader(jar) {
  return Object.keys(jar || {}).map(function (k) { return k + '=' + jar[k]; }).join('; ');
}

async function request(url, opts) {
  opts = opts || {};
  var headers = { 'Accept-Language': 'tr-TR,tr;q=0.9' };
  headers['Accept'] = opts.json ? 'application/json' : 'text/html,application/xhtml+xml';
  headers['Referer'] = opts.referer || BASE + '/';
  if (opts.cookie) headers['Cookie'] = opts.cookie;
  if (opts.headers) Object.keys(opts.headers).forEach(function (k) { headers[k] = opts.headers[k]; });
  var init = { method: opts.method || 'GET', headers: headers };
  if (opts.body !== undefined) { init.body = JSON.stringify(opts.body); headers['Content-Type'] = 'application/json'; }
  var res = await fetch(/^https?:/i.test(url) ? url : BASE + url, init);
  var text = await res.text();
  last.status = res.status; last.size = text.length;
  try { last.host = new URL(res.url || BASE).hostname; } catch (e) { last.host = ''; }
  return { res: res, text: text };
}

/** Sayfanın Inertia verisi ({component, props, url}). */
function pageData(html) {
  var m = /<script[^>]*data-page="app"[^>]*>([\s\S]*?)<\/script>/.exec(String(html || ''));
  if (m) { try { return JSON.parse(m[1]); } catch (e) {} }
  // Eski Inertia: <div id="app" data-page="{...}">
  m = /data-page="(\{[^"]*\})"/.exec(String(html || ''));
  if (m) { try { return JSON.parse(decode(m[1])); } catch (e) {} }
  return null;
}

async function page(path, opts) {
  var r = await request(path, opts);
  return { data: pageData(r.text), res: r.res };
}

function posterOf(t) {
  if (!t) return null;
  if (typeof t.poster === 'string' && /^https?:\/\//.test(t.poster)) return t.poster;
  var m = /url\(['"]?(https?:\/\/[^'")]+)['"]?\)/.exec(String(t.poster_gradient || ''));
  return m ? m[1] : null;
}

function platformName(key) {
  key = String(key || '');
  if (!key) return '';
  return key.split(/[-_]/).map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }).join(' ');
}

function slugOf(id) { var s = String(id || ''); return /^[a-z0-9-]{1,160}$/.test(s) ? s : ''; }

/** Dizi nesnesi mi (sitenin kart verisi: slug, name, afiş). */
function isTitle(o) {
  return o && typeof o === 'object' && typeof o.slug === 'string' && typeof o.name === 'string' &&
    (o.poster_gradient || o.poster) && (!o.type || o.type === 'series' || o.type === 'movie');
}

function toItem(t) {
  var badge = t.has_dublaj ? 'Dublajlı' : (t.has_altyazi === false ? '' : 'Altyazılı');
  return {
    id: t.slug,
    title: decode(t.name),
    poster: posterOf(t),
    episodes: Number(t.episode_count) || 0,
    badge: badge,
    platform: platformName(t.platform || t.primary_platform)
  };
}

/**
 * Sayfadaki dizi listesi: önce sayfalı liste (Laravel: data + next_page_url), yoksa en uzun dizi listesi.
 * Liste sayfalarının alan adları kayıtta görülmedi (yalnızca ana sayfa, dizi ve izleme sayfası); bu yüzden yapıya göre bulunur.
 */
function findList(props) {
  var best = null, paged = null;
  function walk(o, depth) {
    if (!o || typeof o !== 'object' || depth > 5) return;
    if (Array.isArray(o)) {
      var titles = o.filter(isTitle);
      if (titles.length && (!best || titles.length > best.length)) best = titles;
      // newEpisodes gibi { title: {...} } listeleri
      var inner = o.map(function (x) { return x && isTitle(x.title) ? x.title : null; }).filter(Boolean);
      if (inner.length && (!best || inner.length > best.length)) best = inner;
      o.forEach(function (x) { walk(x, depth + 1); });
      return;
    }
    if (Array.isArray(o.data) && ('next_page_url' in o || 'current_page' in o || 'last_page' in o)) {
      var t = o.data.filter(isTitle);
      if (t.length && (!paged || t.length > paged.items.length)) {
        paged = { items: t, more: !!o.next_page_url || (o.current_page < o.last_page), total: Number(o.total) >= 0 ? Number(o.total) : -1 };
      }
    }
    Object.keys(o).forEach(function (k) { if (k !== 'seo' && k !== 'i18n' && k !== 'site') walk(o[k], depth + 1); });
  }
  walk(props, 0);
  if (paged) return paged;
  return { items: best || [], more: null };
}

var SORTS = [
  { value: 'yeni', label: 'Yeni çıkanlar', path: '/yeni-cikanlar' },
  { value: 'trend', label: 'Trendler', path: '/trendler' },
  { value: 'populer', label: 'Popüler', path: '/populer' }
];

async function getFilters() {
  var data = null;
  try { data = (await page('/')).data; } catch (e) {}
  var props = (data && data.props) || {};
  var cats = (props.categories || []).filter(function (c) { return c && c.slug && c.name; })
    .map(function (c) { return { value: String(c.slug), label: decode(c.name) }; });
  var plats = (props.platformShelf || []).filter(function (p) { return p && p.key && p.label; })
    .map(function (p) { return { value: String(p.key), label: decode(p.label) }; });
  var filters = [];
  if (plats.length) filters.push({ id: 'platform', label: 'Platform', kind: 'single', options: plats });
  if (cats.length) filters.push({ id: 'genre', label: 'Tür', kind: 'single', options: cats });
  return {
    filters: filters,
    sorts: SORTS.map(function (s) { return { value: s.value, label: s.label }; }),
    orders: [],
    partial: !cats.length || !plats.length
  };
}

function one(values, key) { var v = values && values[key]; if (Array.isArray(v)) v = v[0]; return v ? String(v) : ''; }

function safeValue(v) { return /^[a-z0-9-]{1,60}$/i.test(v) ? v : ''; }

async function getCatalog(query, pageNo) {
  var values = (query && query.values) || {};
  var platform = safeValue(one(values, 'platform')), genre = safeValue(one(values, 'genre'));
  var sort = String((query && query.sort) || 'yeni');
  pageNo = Math.max(1, parseInt(pageNo, 10) || 1);
  // Site tek süzgeçli sayfalar veriyor: platform > tür > sıralama.
  var path = platform ? '/platform/' + encodeURIComponent(platform)
    : genre ? '/kategori/' + encodeURIComponent(genre)
    : (SORTS.filter(function (s) { return s.value === sort; })[0] || SORTS[0]).path;
  if (pageNo > 1) path += '?page=' + pageNo;
  var data;
  try { data = (await page(path)).data; } catch (e) { return { items: [], hasMore: false, total: -1, debug: failLine(e) }; }
  if (!data) return { items: [], hasMore: false, total: -1, debug: debugLine('sayfa verisi yok') };
  var list = findList(data.props);
  var items = list.items.map(toItem);
  // Sayfalı liste değilse ikinci sayfa yok sayılır (aynı liste tekrar gelmesin).
  var hasMore = list.more === null ? false : list.more;
  if (list.more === null && pageNo > 1) items = [];
  // Toplam: sitenin sayfalı listesi söylüyorsa (Laravel paginate "total"; simplePaginate söylemez).
  var total = list.total >= 0 ? list.total : -1;
  return { items: items, hasMore: hasMore, total: total, debug: debugLine('dizi ' + items.length + (list.more === null ? ' (sayfasız)' : '') + (total >= 0 ? ' · toplam ' + total : ' · toplam yok')) };
}

/** Dizinin bütün bölümleri, sırayla (sezon, bölüm); yayınlanmamışlar atlanır. */
function episodesOf(title) {
  var out = [];
  (title && title.seasons || []).forEach(function (s) {
    (s.episodes || []).forEach(function (e) {
      if (e && !e.is_upcoming && Number(e.number) >= 1) out.push({ season: Number(s.number) || Number(e.season_number) || 1, number: Number(e.number), name: e.name || e.title || '' });
    });
  });
  out.sort(function (a, b) { return a.season - b.season || a.number - b.number; });
  return out;
}

async function titleData(slug) {
  var data = (await page('/icerik/' + slug)).data;
  return data && data.props && data.props.title ? data.props.title : null;
}

async function getEpisodes(id) {
  var slug = slugOf(id);
  if (!slug) return { episodes: [], debug: 'kimlik' };
  var t;
  try { t = await titleData(slug); } catch (e) { return { episodes: [], debug: failLine(e) }; }
  if (!t) return { episodes: [], debug: debugLine('dizi verisi yok') };
  var eps = episodesOf(t);
  var seasons = {};
  eps.forEach(function (e) { seasons[e.season] = true; });
  var multi = Object.keys(seasons).length > 1;
  return {
    title: decode(t.name || ''),
    poster: posterOf(t),
    description: decode(t.description || ''),
    platform: platformName(t.platform),
    // Birden çok sezonda bölümler sırayla numaralanır (getPlay aynı sırayı kullanır).
    episodes: eps.map(function (e, i) {
      return { number: multi ? i + 1 : e.number, title: multi ? 'S' + e.season + ' · Bölüm ' + e.number : (e.name || 'Bölüm ' + e.number), duration: 0 };
    }),
    debug: debugLine('bölüm ' + eps.length)
  };
}

function absolute(u) {
  u = String(u || '');
  if (/^https?:\/\//i.test(u)) return u;
  if (u.charAt(0) === '/' && u.charAt(1) !== '/') return BASE + u;
  return '';
}

function ownHost(u) {
  try { var h = new URL(u).hostname.toLowerCase(); return h === 'shortizle.com' || /\.shortizle\.com$/.test(h); } catch (e) { return false; }
}

/**
 * Kaynağın video adresi: sitenin oynatıcısının yaptığının aynısı (Watch / resolveLiveSource). Çerez kavanozu yok: izleme
 * sayfasının verdiği oturum çerezi yalnızca bu adımlarda ve sitenin kendi video adresinde kullanılır.
 */
async function resolve(src, jar, referer) {
  if (!src.resolve_url) {
    var direct = absolute(src.url);
    return direct ? { type: src.type, url: direct, jar: jar } : null;
  }
  var url = absolute(src.resolve_url);
  if (!url || !ownHost(url)) return null;
  var hdr = { 'X-Requested-With': 'XMLHttpRequest', 'X-Storage-Pilot': '1', 'X-Protected-Storage': '1' };
  var r = await request(url, { json: true, cookie: cookieHeader(jar), referer: referer, headers: hdr });
  Object.assign(jar, cookiesOf(r.res));
  if (!r.res.ok) return { error: 'kaynak ' + r.res.status };
  var d; try { d = JSON.parse(r.text); } catch (e) { return { error: 'kaynak cevabı okunamadı' }; }
  if (d.type === 'protected-storage' && /^https:\/\/[a-z0-9-]+\.shortizle\.com$/.test(String(d.base_url || ''))) {
    var base = d.base_url;
    var s = await request(base + '/session', { method: 'POST', body: {}, json: true, cookie: cookieHeader(jar), referer: referer });
    Object.assign(jar, cookiesOf(s.res));
    var sid = (JSON.parse(s.text || '{}') || {}).sid;
    if (!/^[a-f0-9]{64}$/.test(String(sid || ''))) return { error: 'koruma oturumu yok' };
    var t = await request(url, { json: true, cookie: cookieHeader(jar), referer: referer, headers: { 'X-Protected-Storage': '1', 'X-Storage-Session': sid } });
    Object.assign(jar, cookiesOf(t.res));
    var ticket = (JSON.parse(t.text || '{}') || {}).ticket;
    if (!/^[a-f0-9]{64}$/.test(String(ticket || ''))) return { error: 'bilet yok' };
    var a = await request(base + '/authorize', { method: 'POST', body: { ticket: ticket }, json: true, cookie: cookieHeader(jar), referer: referer });
    Object.assign(jar, cookiesOf(a.res));
    var ad = JSON.parse(a.text || '{}') || {};
    if (!ad.url || new URL(ad.url).origin !== base) return { error: 'izin verilmedi' };
    return { type: 'hls', url: ad.url, jar: jar };
  }
  if (d.gateway_bootstrap && d.gateway_bootstrap.url === 'https://stream.shortizle.com/authorize') {
    var g = await request(d.gateway_bootstrap.url, { method: 'POST', body: { token: String(d.gateway_bootstrap.token || '') }, json: true, cookie: cookieHeader(jar), referer: referer });
    Object.assign(jar, cookiesOf(g.res));
    var gd = JSON.parse(g.text || '{}') || {};
    if (!gd.url || !/^https:\/\/stream\.shortizle\.com\/v1\//.test(gd.url)) return { error: 'izin verilmedi' };
    return { type: gd.type, url: gd.url, jar: jar };
  }
  var vurl = absolute(d.url);
  if (!vurl || ['hls', 'native'].indexOf(d.type) < 0) return { error: 'geçersiz kaynak' };
  return { type: d.type, url: vurl, jar: jar };
}

async function getPlay(id, episode) {
  var slug = slugOf(id), n = parseInt(episode, 10);
  if (!slug || !(n >= 1)) return [];
  // Tek sezonda bölüm numarası doğrudan; çok sezonda sıra numarası (getEpisodes) sezon/bölüme çevrilir.
  var season = 1, number = n;
  var t = await titleData(slug);
  if (t) {
    var eps = episodesOf(t), seasons = {};
    eps.forEach(function (e) { seasons[e.season] = true; });
    if (Object.keys(seasons).length > 1) {
      var e = eps[n - 1];
      if (!e) return [];
      season = e.season; number = e.number;
    } else if (eps.length) {
      season = eps[0].season;
    }
  }
  var watchPath = '/watch/' + slug + '/' + season + '/' + number;
  var w = await page(watchPath, { referer: BASE + '/icerik/' + slug });
  var data = w.data;
  if (!data || !data.props) return [];
  var props = data.props;
  if (props.paywall || props.access_granted === false) return [];
  var jar = cookiesOf(w.res);
  var referer = BASE + watchPath;
  var sources = props.externalSources || {};
  var out = [];
  var kinds = [['altyazi', 'Altyazılı'], ['dublaj', 'Türkçe dublaj']];
  for (var k = 0; k < kinds.length; k++) {
    var list = (sources[kinds[k][0]] || []).slice().sort(function (a, b) { return Number(!!b.primary) - Number(!!a.primary); });
    for (var i = 0; i < list.length && i < 2; i++) {
      var r;
      try { r = await resolve(list[i], jar, referer); } catch (e) { r = null; }
      if (!r || !r.url) continue;
      var headers = { 'Referer': BASE + '/', 'Origin': BASE };
      var cookie = cookieHeader(r.jar);
      // Çerez yalnızca sitenin kendi adresindeki videoya (koruma kutusu, stream.shortizle.com) gider.
      if (ownHost(r.url) && cookie) headers['Cookie'] = cookie;
      var subtitles = [];
      var sub = absolute(list[i].subtitle_url);
      if (sub) subtitles.push({ url: sub, lang: 'tur', headers: ownHost(sub) ? headers : {} });
      out.push({
        name: NAME, title: kinds[k][1], quality: list[i].quality || '', url: r.url,
        type: r.type === 'native' && !/\.m3u8(\?|$)/i.test(r.url) ? 'mp4' : 'hls',
        headers: headers, subtitles: subtitles
      });
      break;   // her türden ilk çalışan kaynak yeter
    }
  }
  return out;
}

async function getSearch(text) {
  var q = String(text || '').trim().slice(0, 80);
  if (!q) return { items: [], hasMore: false, total: 0 };
  var r;
  try {
    r = await request('/search/suggest?q=' + encodeURIComponent(q) + '&page=1&full=1', { json: true, headers: { 'X-Requested-With': 'XMLHttpRequest' } });
  } catch (e) {
    return { items: [], hasMore: false, total: -1, debug: failLine(e) };
  }
  var d; try { d = JSON.parse(r.text); } catch (e) { d = null; }
  var titles = d && d.titles && Array.isArray(d.titles.data) ? d.titles.data : [];
  var items = titles.filter(function (t) { return t && t.slug && t.name; }).map(toItem);
  return { items: items, hasMore: false, total: d && d.titles ? Number(d.titles.total) || items.length : items.length, debug: debugLine('sonuç ' + items.length) };
}

module.exports = { getFilters: getFilters, getCatalog: getCatalog, getEpisodes: getEpisodes, getPlay: getPlay, getSearch: getSearch };
