/*
 * Net Drama Shorts plugini (02 IPTV, 2026-12-02, 1.0.2). Kısa dikey dizilerin (ReelShort, DramaBox, NetShort...) Türkçe
 * sitesi (netdramaizle.com). Ücretsiz ve üyeliksiz, çok geniş arşiv (~43.000 dizi). Altyazı videonun içine gömülü.
 *
 * Video adresi iki adımda alınır (sitenin kendi oynatıcısı gibi): bölüm sayfasındaki geçici "bilet" ile POST /embed/play.
 *   /diziler?page= · /p/<platform>?page= · /kategori/<tür>?page=  (&sort=new)  → dizi kartları (HTML)
 *   /dizi/<slug>                                                               → dizi sayfası (bölümler, konu, kaynak)
 *   /dizi/<slug>/<bölüm>-bolum                                                  → data-ticket + data-sources
 *   POST /embed/play {t:bilet, k:kaynak, n:0, f:0}  (başlık x-player:1)         → {ok, kind:"hls", url}
 *   /ara?q=                                                                     → arama (dizi kartları)
 * Dizi kimliği = site slug'ı (tek parça). Site adresi değişirse BASE değişir.
 */
var BASE = 'https://netdramaizle.com';
// Site oynatma biletini ve çerezini tarayıcı kimliğine (User-Agent) bağlıyor: sayfa, /embed/play ve oynatıcı aynı kimliği
// kullanmalı (1.0.2; farklı kimlikle video 403).
var UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
var origin = null;
var last = { status: 0, size: 0, host: '' };

var CATEGORIES = [
  ['ceo-ve-milyarder', 'CEO & Milyarder'], ['intikam', 'İntikam'], ['romantik', 'Romantik'], ['evlilik', 'Evlilik'],
  ['gizli-kimlik', 'Gizli Kimlik'], ['mafya', 'Mafya'], ['yeniden-dogus-ve-zaman-yolculugu', 'Yeniden Doğuş & Zaman'],
  ['ezikten-zirveye', 'Ezikten Zirveye'], ['kurt-adam-ve-dogaustu', 'Kurt Adam & Doğaüstü'], ['aile-dramasi', 'Aile Draması'],
  ['gizem-ve-gerilim', 'Gizem & Gerilim'], ['aksiyon', 'Aksiyon'], ['fantastik', 'Fantastik'], ['tarihi', 'Tarihi'],
  ['hamilelik-ve-bebek', 'Hamilelik & Bebek'], ['genclik-ve-okul', 'Gençlik & Okul'], ['komedi', 'Komedi'], ['modern', 'Modern']
];
var PLATFORM_NAMES = {
  netshort: 'NetShort', dramawave: 'DramaWave', reelshort: 'ReelShort', dramabox: 'DramaBox', shortmax: 'ShortMax',
  vibeshort: 'VibeShort', stardusttv: 'StardustTV', goodshort: 'GoodShort', moboreels: 'MoboReels', dramabite: 'DramaBite',
  storyreel: 'StoryReel', freereels: 'FreeReels', starshort: 'StarShort', microdrama: 'MicroDrama', pinedrama: 'PineDrama',
  cubetv: 'CubeTV', meloshort: 'MeloShort', dramapops: 'DramaPops', sarostv: 'SarosTV', flextv: 'FlexTV'
};

function root() { return origin || BASE; }

function decode(text) {
  return String(text || '')
    .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(parseInt(n, 10)); })
    .replace(/&#x([0-9a-f]+);/gi, function (_, n) { return String.fromCharCode(parseInt(n, 16)); })
    .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function plain(h) { return decode(String(h || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(); }

function niceName(slug) { return PLATFORM_NAMES[slug] || slug.charAt(0).toUpperCase() + slug.slice(1); }

async function get(path) {
  var res = await fetch(root() + path, { headers: { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'tr-TR,tr;q=0.9' } });
  try { if (res.url) origin = new URL(res.url).origin; } catch (e) {}
  var text = await res.text();
  last.status = res.status; last.size = text.length;
  try { last.host = new URL(res.url || root()).hostname; } catch (e) { last.host = ''; }
  return text;
}

function debugLine(extra) {
  return 'kod ' + last.status + ' · ' + Math.round(last.size / 1024) + ' KB · ' + (last.host || '?') + (extra ? ' · ' + extra : '');
}

async function getFilters() {
  var platforms = [], seen = {}, m, html = '';
  try { html = await get('/platformlar'); } catch (e) {}
  var re = /href="(?:https?:\/\/[^/]+)?\/p\/([a-z0-9-]+)"/g;
  while ((m = re.exec(html))) { if (!seen[m[1]]) { seen[m[1]] = true; platforms.push({ value: m[1], label: niceName(m[1]) }); } }
  var filters = [];
  if (platforms.length) filters.push({ id: 'platform', label: 'Platform', kind: 'single', options: platforms });
  filters.push({ id: 'genre', label: 'Kategori', kind: 'single', options: CATEGORIES.map(function (c) { return { value: c[0], label: c[1] }; }) });
  return { filters: filters, sorts: [{ value: 'popular', label: 'Popüler' }, { value: 'new', label: 'Yeni eklenen' }], orders: [] };
}

/** Dizi kartları: href /dizi/<slug>, başlık h3.card-title, afiş img, ses rozeti b-dub/b-sub, "N Bölüm" metni. */
function readCards(html) {
  var out = [], seen = {}, m, re = /<a[^>]*href="(?:https?:\/\/[^/]+)?\/dizi\/([a-z0-9-]+)"[\s\S]*?<\/a>/g;
  while ((m = re.exec(html))) {
    var slug = m[1];
    if (seen[slug]) continue;
    seen[slug] = true;
    var card = m[0];
    var title = plain((/<h3[^>]*card-title[^>]*>([\s\S]*?)<\/h3>/.exec(card) || [])[1] || '') ||
      decode((/alt="([^"]*)"/.exec(card) || [])[1] || '');
    var poster = (/<img[^>]*src="([^"]+)"/.exec(card) || [])[1] || null;
    var badge = /b-dub/.test(card) ? 'Dublajlı' : /b-sub/.test(card) ? 'Altyazılı' : '';
    var eps = /(\d+)\s*B[öo]l[üu]m/i.exec(plain(card));
    out.push({ id: slug, title: title, poster: poster, episodes: eps ? parseInt(eps[1], 10) : 0, badge: badge, platform: '' });
  }
  return out;
}

function one(values, key) { var v = values && values[key]; if (Array.isArray(v)) v = v[0]; return v ? String(v) : ''; }

async function getCatalog(query, page) {
  var values = (query && query.values) || {};
  var platform = one(values, 'platform'), genre = one(values, 'genre');
  page = page || 1;
  var path = platform ? '/p/' + encodeURIComponent(platform) : genre ? '/kategori/' + encodeURIComponent(genre) : '/diziler';
  var params = ['page=' + page];
  if ((query && query.sort) === 'new') params.push('sort=new');
  var html;
  try {
    html = await get(path + '?' + params.join('&'));
  } catch (e) {
    return { items: [], hasMore: false, total: -1, debug: 'bağlantı: ' + String((e && e.message) || e).slice(0, 150) };
  }
  var items = readCards(html);
  var hasMore = items.length > 0 && html.indexOf('page=' + (page + 1)) >= 0;
  return { items: items, hasMore: hasMore, total: -1, debug: debugLine('dizi ' + items.length) };
}

function meta(html, name) {
  var m = new RegExp('<meta[^>]*(?:property|name)="' + name + '"[^>]*content="([^"]*)"', 'i').exec(html);
  return m ? decode(m[1]).trim() : '';
}

async function getEpisodes(id) {
  var slug = String(id || '').trim();
  if (!/^[a-z0-9-]+$/.test(slug)) return { episodes: [], debug: 'kimlik' };
  var html;
  try {
    html = await get('/dizi/' + slug);
  } catch (e) {
    return { episodes: [], debug: 'bağlantı: ' + String((e && e.message) || e).slice(0, 150) };
  }
  var nums = {}, m, re = /data-ep="?(\d+)/g;
  while ((m = re.exec(html))) nums[parseInt(m[1], 10)] = true;
  if (!Object.keys(nums).length) {
    var er = new RegExp('/dizi/' + slug.replace(/[-]/g, '\\-') + '/(\\d+)-bolum', 'g');
    while ((m = er.exec(html))) nums[parseInt(m[1], 10)] = true;
  }
  var episodes = Object.keys(nums).map(Number).filter(function (n) { return n >= 1; }).sort(function (a, b) { return a - b; })
    .map(function (n) { return { number: n, title: n + '. Bölüm' }; });
  var title = plain((/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html) || [])[1] || '') || meta(html, 'og:title');
  // Kaynak (platform) sayfada "Kaynak: ReelShort" ya da benzeri geçer.
  var pm = /Kaynak[\s:<>\/a-z"=-]{0,40}?>\s*([A-Za-z][A-Za-z0-9 ]{1,20})/.exec(html);
  return {
    title: title.replace(/\s*(Konusu|izle|Full).*$/i, '').trim(),
    poster: meta(html, 'og:image') || null,
    description: meta(html, 'description') || meta(html, 'og:description'),
    platform: pm ? pm[1].trim() : '',
    episodes: episodes,
    debug: debugLine('bölüm ' + episodes.length)
  };
}

/** Bölümün videosu: sayfadaki bilet ile POST /embed/play. Türkçe kaynak önce; gömülü (embed) ise atlanır. */
async function getPlay(id, episode) {
  var slug = String(id || '').trim();
  if (!/^[a-z0-9-]+$/.test(slug)) return [];
  var pageUrl = root() + '/dizi/' + slug + '/' + encodeURIComponent(episode) + '-bolum';
  var html;
  try {
    html = await get('/dizi/' + slug + '/' + encodeURIComponent(episode) + '-bolum');
  } catch (e) {
    return [];
  }
  var ticket = (/data-ticket="([^"]+)"/.exec(html) || [])[1];
  if (!ticket) return [];
  var sources = [];
  try { sources = JSON.parse(decode((/data-sources="([^"]*)"/.exec(html) || [])[1] || '[]')); } catch (e) {}
  var current = (/data-current="([^"]+)"/.exec(html) || [])[1];
  var keys = sources.map(function (s) { return s && s.key; }).filter(Boolean);
  // Türkçe kaynak önce, sonra sitenin seçtiği, sonra ilki.
  var key = keys.filter(function (k) { return /^tr/i.test(k); })[0] || current || keys[0] || 'tr-sub';
  var data, cookie = '';
  try {
    var res = await fetch(root() + '/embed/play', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-player': '1', 'Referer': pageUrl, 'User-Agent': UA },
      body: JSON.stringify({ t: ticket, k: key, n: 0, f: 0 })
    });
    // Site videoyu yalnızca bu adımda verdiği oturum çerezi (vk) ile açar; çerezi videonun isteğine ekleriz.
    var sc = '';
    try { if (res.headers && res.headers.getSetCookie) sc = res.headers.getSetCookie().join('\n'); } catch (e) {}
    if (!sc) { try { sc = (res.headers && res.headers.get('set-cookie')) || ''; } catch (e) {} }
    cookie = sc.split('\n').map(function (c) { return c.trim().split(';')[0]; }).filter(function (c) { return c.indexOf('=') > 0; }).join('; ');
    data = JSON.parse(await res.text());
  } catch (e) {
    return [];
  }
  if (!data || !data.ok || data.kind === 'embed' || !data.url) return [];
  var url = /^https?:\/\//i.test(data.url) ? data.url : root() + (data.url.charAt(0) === '/' ? data.url : '/' + data.url);
  var headers = { 'Referer': pageUrl, 'User-Agent': UA };
  if (cookie) headers['Cookie'] = cookie;
  return [{ name: 'Net Drama', title: 'Video', url: url, type: 'hls', headers: headers }];
}

async function getSearch(text) {
  var q = String(text || '').trim().slice(0, 80);
  if (!q) return { items: [], hasMore: false, total: 0 };
  var html;
  try {
    html = await get('/ara?q=' + encodeURIComponent(q));
  } catch (e) {
    return { items: [], hasMore: false, total: -1, debug: 'bağlantı: ' + String((e && e.message) || e).slice(0, 150) };
  }
  var items = readCards(html);
  return { items: items, hasMore: false, total: items.length, debug: debugLine('sonuç ' + items.length) };
}

module.exports = { getFilters: getFilters, getCatalog: getCatalog, getEpisodes: getEpisodes, getPlay: getPlay, getSearch: getSearch };
