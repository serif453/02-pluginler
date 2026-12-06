/*
 * DirectDrama TR Shorts plugini (02 IPTV, 2026-12-05, 1.0.1). Kısa dikey dizilerin (NetShort, ReelShort, FreeReels, ShortMax,
 * DramaWave, FlickReels...) çok dilli dizini; bu dosya Türkçe katalog (~24.700 dizi; altyazılı ve Türkçe dublajlı). Ücretsiz ve üyeliksiz
 * (site: "every episode is free, no account needed"). Video düz HLS, bilet ya da şifre yok (2026-12-05 laptoptan denendi).
 * İngilizce katalog aynı kodla directdrama.js'te (yalnızca LANG farklı; iki dosya birlikte değiştirilir).
 *
 * Kullanılan adresler (sitenin kendi sayfaları ve oynatıcısının adresleri; EN / TR):
 *   /explore · /tr/kesfet ?genre=&platform=&status=&sort=&page=   → dizi kartları (HTML) ve süzgeç listesi (sayfadaki veri)
 *   /dubbed/<n> · /tr/turkce-dublaj/<n>                              → dublajlı diziler
 *   /series/<slug> · /tr/dizi/<slug>                                 → konu, platform (HTML)
 *   /series/<slug>/episode-1 · /tr/dizi/<slug>/bolum-1  (RSC: 1)     → bölüm listesi ve bölüm kimlikleri
 *   /api/stream/<bölüm kimliği>?locale=                               → {type:"hls", url, subtitles:[{lang,url}]}
 *   /search · /tr/ara, sonra /api/series/suggest?locale=&q=          → arama (en çok 10; site önce sayfanın açılmasını ister)
 * Dizi kimliği = sitenin slug'ı. Dil adresten ve locale'den seçilir (aynı sitenin TR ve EN plugini birbirini bozmaz).
 */
var LANG = 'tr';

var BASE = 'https://directdrama.com';
var PATHS = {
  en: { prefix: '', explore: '/explore', dubbed: '/dubbed', series: '/series', episode: 'episode-', search: '/search', accept: 'en-US,en;q=0.9' },
  tr: { prefix: '/tr', explore: '/kesfet', dubbed: '/turkce-dublaj', series: '/dizi', episode: 'bolum-', search: '/ara', accept: 'tr-TR,tr;q=0.9' }
}[LANG];
var NAME = LANG === 'tr' ? 'DirectDrama TR' : 'DirectDrama';
var origin = null;
var last = { status: 0, size: 0, host: '' };

function root() { return origin || BASE; }

function decode(text) {
  return String(text || '')
    .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(parseInt(n, 10)); })
    .replace(/&#x([0-9a-f]+);/gi, function (_, n) { return String.fromCharCode(parseInt(n, 16)); })
    .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function plain(h) { return decode(String(h || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(); }

/** JSON içindeki kaçışlı yazı ("a'b" vb.). */
function unescapeJson(s) {
  try { return JSON.parse('"' + String(s || '') + '"'); } catch (e) { return String(s || ''); }
}

async function request(path, opts) {
  opts = opts || {};
  var headers = { 'Accept-Language': PATHS.accept };
  headers['Accept'] = opts.json ? 'application/json' : 'text/html,application/xhtml+xml';
  if (opts.rsc) headers['RSC'] = '1';
  if (opts.cookie) headers['Cookie'] = opts.cookie;
  headers['Referer'] = root() + (PATHS.prefix || '') + '/';
  var res = await fetch(root() + path, { headers: headers });
  try { if (res.url) origin = new URL(res.url).origin; } catch (e) {}
  var text = await res.text();
  last.status = res.status; last.size = text.length;
  try { last.host = new URL(res.url || root()).hostname; } catch (e) { last.host = ''; }
  return { res: res, text: text };
}

async function get(path, opts) { return (await request(path, opts)).text; }

async function getJson(path, opts) {
  var text = await get(path, Object.assign({ json: true }, opts || {}));
  try { return JSON.parse(text); } catch (e) { return null; }
}

function debugLine(extra) {
  return 'kod ' + last.status + ' · ' + Math.round(last.size / 1024) + ' KB · ' + (last.host || '?') + (extra ? ' · ' + extra : '');
}

function failLine(e) { return 'bağlantı: ' + String((e && e.message) || e).slice(0, 150); }

/** Sayfadaki RSC verisinde "<anahtar>":[...] dizisi (süzgeç seçenekleri). */
function readArray(html, key) {
  var data = String(html || '').replace(/\\"/g, '"');
  var i = data.indexOf('"' + key + '":[{"value"');
  if (i < 0) return [];
  var start = data.indexOf('[', i), depth = 0;
  for (var j = start; j < data.length && j < start + 60000; j++) {
    var c = data.charAt(j);
    if (c === '[') depth++;
    else if (c === ']') { depth--; if (depth === 0) { try { return JSON.parse(data.slice(start, j + 1)); } catch (e) { return []; } } }
  }
  return [];
}

/** Sayfada süzgeç listesi yoksa (dublajlı liste) rozetin adı → platform adı (2026-12-05'teki 44 platform). */
var KNOWN = { netshort: 'NetShort', reelshort: 'ReelShort', vibeshort: 'VibeShort', reelife: 'Reelife', dramawave: 'DramaWave',
  freereels: 'FreeReels', shortwave: 'ShortsWave', luminareels: 'LuminaReels', meloshort: 'MeloShort', moboreels: 'MoboReels',
  storyreel: 'StoryReel', pinedrama: 'PineDrama', shortmax: 'ShortMax', flickreels: 'FlickReels', goodshort: 'GoodShort',
  stardusttv: 'StarDust TV', snackshort: 'SnackShort', happyshort: 'HappyShort', flareflow: 'FlareFlow', idrama: 'iDrama',
  shotshort: 'ShotShort', serialplus: 'Serial+', dramabox: 'DramaBox', flextv: 'FlexTV', shortbox: 'ShortBox', rapidtv: 'RapidTV',
  playlet: 'Playlet', cubetv: 'CubeTV', vigloo: 'Vigloo', dramabite: 'DramaBite', bonustv: 'BonusTV', radreels: 'RadReels',
  starshort: 'StarShort', melolo: 'Melolo', raptdrama: 'RaptDrama', microdrama: 'MicroDrama', dramarush: 'DramaRush',
  dotdrama: 'DotDrama', minishort: 'MiniShort', shorten: 'Shorten', shortsky: 'ShortSky', velolo: 'Velolo', reelbuzz: 'ReelBuzz',
  fundrama: 'FunDrama' };

/** Platform rozetinin dosya adı ("flickreels-svg") → platform adı; önce sayfadaki süzgeç listesinin logo adları. */
function logoMap(platforms) {
  var map = {};
  Object.keys(KNOWN).forEach(function (k) { ['svg', 'png', 'jpeg', 'jpg', 'webp'].forEach(function (x) { map[k + '-' + x] = KNOWN[k]; }); });
  (platforms || []).forEach(function (p) {
    var logo = String(p.logo || '').split('/').pop();
    if (logo && p.label) map[logo.replace(/\./g, '-').toLowerCase()] = decode(String(p.label));
  });
  return map;
}

function options(list) {
  return (list || []).filter(function (x) { return x && x.value && x.label; }).map(function (x) {
    var o = { value: String(x.value), label: decode(String(x.label)) };
    if (typeof x.count === 'number') o.count = x.count;
    return o;
  });
}

async function getFilters() {
  var html = '';
  for (var tryNo = 0; tryNo < 2 && !html; tryNo++) {
    try { html = await get(PATHS.prefix + PATHS.explore); } catch (e) {}
  }
  var genres = options(readArray(html, 'genres'));
  var platforms = options(readArray(html, 'platforms'));
  var statuses = options(readArray(html, 'statuses'));
  var sorts = options(readArray(html, 'sorts'));
  var dub = LANG === 'tr' ? 'Türkçe dublaj' : 'Dubbed';
  var filters = [];
  if (platforms.length) filters.push({ id: 'platform', label: 'Platform', kind: 'single', options: platforms });
  if (genres.length) filters.push({ id: 'genre', label: 'Tür', kind: 'single', options: genres });
  if (statuses.length) filters.push({ id: 'status', label: 'Durum', kind: 'single', options: statuses });
  // Dublajlı liste sitede ayrı sayfa; seçilince öbür süzgeçler uygulanmaz.
  filters.push({ id: 'audio', label: 'Ses', kind: 'single', options: [{ value: 'dubbed', label: dub }] });
  return {
    filters: filters,
    sorts: sorts.length ? sorts : [{ value: 'popular', label: 'Popular' }],
    orders: [],
    partial: !platforms.length || !genres.length
  };
}

/** Dizi kartları: <a href="/series/<slug>"> içinde afiş (/img/covers/<anahtar>/), "N eps", platform rozeti, ad ve tür. */
function readCards(html, platforms) {
  var out = [], seen = {}, m;
  var esc = (PATHS.prefix + PATHS.series).replace(/\//g, '\\/');
  var re = new RegExp('<a[^>]*href="' + esc + '\\/([a-z0-9-]+)"[^>]*>([\\s\\S]*?)<\\/a>', 'g');
  var logos = logoMap(platforms);
  while ((m = re.exec(html))) {
    var slug = m[1], card = m[2];
    if (seen[slug]) continue;
    var key = (/\/img\/covers\/([A-Za-z0-9]+)\//.exec(card) || [])[1];
    if (!key) continue;
    seen[slug] = true;
    var spans = [], sm, sre = /<span[^>]*>([^<]{1,200})<\/span>/g;
    while ((sm = sre.exec(card))) spans.push(plain(sm[1]));
    var eps = /(\d+)\s*(?:eps|episodes?|bölüm)/i.exec(plain(card));
    var texts = spans.filter(function (s) { return s && !/^\d+\s*(eps|episodes?|bölüm)/i.test(s); });
    // Ad: afişin alt yazısı ("<ad> poster" / "<ad> afişi"); yoksa son iki yazıdan ilki (ad ve tür; "Yeni" gibi rozetler araya girebilir).
    var title = plain((/<img[^>]*alt="([^"]+)"/.exec(card) || [])[1] || '').replace(/\s+(poster|afişi)$/i, '');
    if (!title) title = texts.length >= 2 ? texts[texts.length - 2] : (texts[0] || '');
    var logo = (/\/img\/platforms\/sm\/([a-z0-9-]+?)-64\.webp/.exec(card) || [])[1];
    var platform = (logo && logos[logo.toLowerCase()]) || '';
    var dubbed = /-(dubbed|dublajli)$/.test(slug);
    out.push({
      id: slug,
      title: decode(title),
      poster: root() + '/img/covers/' + key + '/360.webp',
      episodes: eps ? parseInt(eps[1], 10) : 0,
      badge: dubbed ? 'Dublajlı' : (LANG === 'tr' ? 'Altyazılı' : ''),
      platform: platform
    });
  }
  return out;
}

function one(values, key) { var v = values && values[key]; if (Array.isArray(v)) v = v[0]; return v ? String(v) : ''; }

function safeValue(v) { return /^[a-z0-9-]{1,60}$/.test(v) ? v : ''; }

async function getCatalog(query, page) {
  var values = (query && query.values) || {};
  var platform = safeValue(one(values, 'platform')), genre = safeValue(one(values, 'genre'));
  var status = safeValue(one(values, 'status')), audio = one(values, 'audio');
  var sort = safeValue(String((query && query.sort) || ''));
  page = Math.max(1, parseInt(page, 10) || 1);
  var path, next;
  if (audio === 'dubbed') {
    path = PATHS.prefix + PATHS.dubbed + (page > 1 ? '/' + page : '');
    next = PATHS.dubbed + '/' + (page + 1);
  } else {
    var params = [];
    if (genre) params.push('genre=' + genre);
    if (platform) params.push('platform=' + platform);
    if (status) params.push('status=' + status);
    if (sort && sort !== 'popular') params.push('sort=' + sort);
    if (page > 1) params.push('page=' + page);
    path = PATHS.prefix + PATHS.explore + (params.length ? '?' + params.join('&') : '');
    next = 'page=' + (page + 1);
  }
  var html;
  try {
    html = await get(path);
  } catch (e) {
    return { items: [], hasMore: false, total: -1, debug: failLine(e) };
  }
  var items = readCards(html, readArray(html, 'platforms'));
  var hasMore = items.length > 0 && html.indexOf(next) >= 0;
  return { items: items, hasMore: hasMore, total: -1, debug: debugLine('dizi ' + items.length) };
}

/** Adres sitenin kendisinde mi (directdrama.com ya da yönlendirildiği adres). */
function sameSite(u) {
  try {
    var h = new URL(u).hostname.toLowerCase(), r = new URL(root()).hostname.toLowerCase();
    return h === r || h === 'directdrama.com' || /\.directdrama\.com$/.test(h);
  } catch (e) { return false; }
}

function slugOf(id) { var s = String(id || ''); return /^[a-z0-9-]{1,160}$/.test(s) ? s : ''; }

/**
 * Sitenin oynatıcısı ve araması "dd_view" çerezi istiyor (yoksa viewing_context_required). Çerezi her sayfa veriyor
 * (RSC isteği vermiyor); en küçük sayfa arama sayfası (~130 KB). Bir çalıştırmada bir kez alınır.
 */
var viewCookie = null;
async function getViewCookie() {
  if (viewCookie !== null) return viewCookie;
  var page = await request(PATHS.prefix + PATHS.search);
  var raw = '';
  try { raw = (page.res.headers.getSetCookie ? page.res.headers.getSetCookie().join('\n') : '') || page.res.headers.get('set-cookie') || ''; } catch (e) {}
  viewCookie = String(raw).split('\n').map(function (c) { return c.trim().split(';')[0]; })
    .filter(function (c) { return /^(dd_view|dd_geo|NEXT_LOCALE)=/.test(c); }).join('; ');
  return viewCookie;
}

/** Bölüm sayfasının verisi (RSC): dizi bilgisi ve bütün bölümlerin kimlikleri. */
async function episodeData(slug, n) {
  var path = PATHS.prefix + PATHS.series + '/' + slug + '/' + PATHS.episode + (n || 1);
  var text = await get(path, { rsc: true });
  var data = text.replace(/\\"/g, '"');
  if (data.indexOf('"episodes":[{"id"') < 0) data = (await get(path)).replace(/\\"/g, '"');
  var episodes = [], seen = {}, m;
  var i = data.indexOf('"episodes":[{"id"');
  if (i >= 0) {
    var end = data.indexOf(']', i);
    var re = /\{"id":(\d+),"number":(\d+)(?:,"durationSec":(\d+|null))?(?:,"thumbKey":[^,]*)?(?:,"title":(null|"((?:[^"\\]|\\.)*)"))?/g;
    re.lastIndex = i;
    while ((m = re.exec(data)) && m.index < end) {
      var num = parseInt(m[2], 10);
      if (num < 1 || seen[num]) continue;
      seen[num] = true;
      episodes.push({ id: m[1], number: num, duration: m[3] && m[3] !== 'null' ? parseInt(m[3], 10) : 0, title: m[5] ? unescapeJson(m[5]) : '' });
    }
  }
  episodes.sort(function (a, b) { return a.number - b.number; });
  var series = /"series":\{"id":\d+,"slug":"[^"]*","title":"((?:[^"\\]|\\.)*)","coverKey":"([A-Za-z0-9]+)"/.exec(data);
  return { episodes: episodes, title: series ? unescapeJson(series[1]) : '', cover: series ? series[2] : '' };
}

async function getEpisodes(id) {
  var slug = slugOf(id);
  if (!slug) return { episodes: [], debug: 'kimlik' };
  var info, page = '';
  try {
    info = await episodeData(slug, 1);
  } catch (e) {
    return { episodes: [], debug: failLine(e) };
  }
  var epDebug = debugLine('bölüm ' + info.episodes.length);
  try { page = await get(PATHS.prefix + PATHS.series + '/' + slug); } catch (e) {}
  var data = page.replace(/\\"/g, '"');
  var desc = (/"@type":"TVSeries"[\s\S]*?"description":"((?:[^"\\]|\\.)*)"/.exec(data) || [])[1];
  var plat = (/href="(?:\/[a-z]{2})?\/platform\/[a-z0-9-]+">([^<]{1,40})<\/a><\/dd>/.exec(page) || [])[1];
  var word = LANG === 'tr' ? 'Bölüm ' : 'Episode ';
  return {
    title: info.title,
    poster: info.cover ? root() + '/img/covers/' + info.cover + '/360.webp' : null,
    description: desc ? unescapeJson(desc) : '',
    platform: plat ? decode(plat) : '',
    episodes: info.episodes.map(function (e) { return { number: e.number, title: e.title || (word + e.number), duration: e.duration }; }),
    debug: epDebug
  };
}

/** Bölümün videosu: önce bölüm kimliği (bölüm sayfasının verisi), sonra sitenin oynatıcısının istediği /api/stream. */
async function getPlay(id, episode) {
  var slug = slugOf(id), n = parseInt(episode, 10);
  if (!slug || !(n >= 1)) return [];
  var info = await episodeData(slug, n);
  var ep = info.episodes.filter(function (e) { return e.number === n; })[0];
  if (!ep) return [];
  var data = await getJson('/api/stream/' + encodeURIComponent(ep.id) + '?locale=' + LANG, { cookie: await getViewCookie() });
  if (!data || !data.url) return [];
  function abs(u) { u = String(u || ''); return /^https?:\/\//i.test(u) ? u : root() + (u.charAt(0) === '/' ? u : '/' + u); }
  var subs = (Array.isArray(data.subtitles) ? data.subtitles : []).filter(function (x) { return x && x.url; });
  var tr = subs.filter(function (x) { return /^(tr|tur|turkish)/i.test(String(x.lang || '')); })[0];
  var en = subs.filter(function (x) { return /^(en|eng|english)/i.test(String(x.lang || '')); })[0];
  var pick = LANG === 'tr' ? (tr || en) : (en || tr);
  var url = abs(data.url);
  if (!/^https?:\/\//i.test(url)) return [];
  // Video bazen sitenin kendi adresinde (/px/, /v/), bazen platformun sunucusunda. Sitenin adresindeki video ve altyazı
  // dd_view çerezi ister. Çerez ve Referer yalnızca sitenin kendi adreslerine gider: videoya video sitedeyse, altyazıya kendi
  // başlığıyla (02 IPTV / Shorts 02 v0.191'den beri altyazının başlıkları videonunkinden ayrı; platform sunucusu Referer'ı
  // reddedebiliyor, FlickReels 403).
  var own = sameSite(url);
  var siteHeaders = { 'Referer': root() + '/' };
  var cookie = await getViewCookie();
  if (cookie) siteHeaders['Cookie'] = cookie;
  var subtitles = [];
  if (pick) {
    var subUrl = abs(pick.url);
    var sub = { url: subUrl, lang: pick === tr ? 'tur' : 'eng' };
    sub.headers = sameSite(subUrl) ? siteHeaders : {};
    subtitles.push(sub);
  }
  var headers = own ? siteHeaders : {};
  return [{
    name: NAME, title: 'Video', quality: '', url: url,
    type: String(data.type || 'hls') === 'hls' ? 'hls' : 'mp4',
    headers: headers,
    subtitles: subtitles
  }];
}

/** Arama: sitenin canlı araması (en çok 10 sonuç). Site önce bir sayfanın açılmasını istiyor (dd_view çerezi). */
async function getSearch(text) {
  var q = String(text || '').trim().slice(0, 80);
  if (!q) return { items: [], hasMore: false, total: 0 };
  var data;
  try {
    data = await getJson('/api/series/suggest?locale=' + LANG + '&q=' + encodeURIComponent(q), { cookie: await getViewCookie() });
  } catch (e) {
    return { items: [], hasMore: false, total: -1, debug: failLine(e) };
  }
  var list = (data && data.items) || [];
  var items = list.map(function (it) {
    var slug = slugOf(it && it.slug), key = String((it && it.coverKey) || '');
    if (!slug) return null;
    return {
      id: slug,
      title: decode(String(it.title || '')),
      poster: /^[A-Za-z0-9]+$/.test(key) ? root() + '/img/covers/' + key + '/360.webp' : null,
      episodes: Number(it.episodes) || 0,
      badge: /-(dubbed|dublajli)$/.test(slug) ? 'Dublajlı' : (LANG === 'tr' ? 'Altyazılı' : ''),
      platform: ''
    };
  }).filter(Boolean);
  return { items: items, hasMore: false, total: items.length, debug: debugLine('sonuç ' + items.length) };
}

module.exports = { getFilters: getFilters, getCatalog: getCatalog, getEpisodes: getEpisodes, getPlay: getPlay, getSearch: getSearch };
