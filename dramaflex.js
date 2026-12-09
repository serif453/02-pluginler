/*
 * DramaFlex Shorts plugini (02 IPTV, 2026-12-09, 1.0.1). dramaflex.net: Türkçe altyazılı / dublajlı kısa diziler (ReelShort,
 * DramaBox, NetShort, ShortMax...). Site "ücretsiz, jetonsuz" diyor; giriş yalnızca beğeni, liste ve yorum için.
 * Plugin kaydediciyle (araclar/kaydedici) çıkarıldı; bulut makinesinden siteye erişilemiyor, laptopta denenecek.
 *
 *   /  (/sayfa/N), /diziler, /dublajli, /<platform>-izle, /tur/<tür>   → dizi kartları (a.card → /dizi/<slug>)
 *   /ara?q=                                                           → arama
 *   /dizi/<slug>                                                      → window.DH_CONFIG: bölüm listesi, her bölümün bileti (t)
 *   /api/video?slug=&ep=&t=&g=0&dil=tr (sayfanın çereziyle)           → {url:"/live.php?...", subs:[{lang,url}]}
 * live.php: t=s ise tek mp4, değilse HLS (sitenin dhHlsGerekebilir kuralı).
 * g: sitenin oynatıcısı tarayıcıda gerçek ekran kartı var mı diye bakıp 1/0 gönderiyor (yazılımla çizen tarayıcıya 0).
 * Plugin bunu taklit etmez, 0 gönderir; site 0'la video vermezse bu bot korumasıdır ve plugin çalışmaz (kural: atlatılmaz).
 * Dizi kimliği = sitenin slug'ı.
 */
var BASE = 'https://dramaflex.net';
var NAME = 'DramaFlex';
var last = { status: 0, size: 0, host: '' };

function decode(text) {
  return String(text || '')
    .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(parseInt(n, 10)); })
    .replace(/&#x([0-9a-f]+);/gi, function (_, n) { return String.fromCharCode(parseInt(n, 16)); })
    .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function plain(html) { return decode(String(html || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(); }

function debugLine(extra) {
  return 'kod ' + last.status + ' · ' + Math.round(last.size / 1024) + ' KB · ' + (last.host || '?') + (extra ? ' · ' + extra : '');
}

function failLine(e) { return 'bağlantı: ' + String((e && e.message) || e).slice(0, 150); }

/** Set-Cookie satırları → {ad: değer} (uygulamanın köprüsü satırları \n ile verir, Node getSetCookie ile). */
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

function cookieHeader(jar) { return Object.keys(jar || {}).map(function (k) { return k + '=' + jar[k]; }).join('; '); }

async function request(path, opts) {
  opts = opts || {};
  var headers = {
    'Accept-Language': 'tr-TR,tr;q=0.9',
    'Accept': opts.json ? 'application/json' : 'text/html,application/xhtml+xml',
    'Referer': opts.referer || BASE + '/'
  };
  if (opts.cookie) headers['Cookie'] = opts.cookie;
  var res = await fetch(/^https?:/i.test(path) ? path : BASE + path, { method: 'GET', headers: headers });
  var text = await res.text();
  last.status = res.status; last.size = text.length;
  try { last.host = new URL(res.url || BASE).hostname; } catch (e) { last.host = ''; }
  return { res: res, text: text };
}

function slugOf(id) { var s = String(id || ''); return /^[a-z0-9-]{1,160}$/.test(s) ? s : ''; }

function absolute(u) {
  u = String(u || '');
  if (/^https?:\/\//i.test(u)) return u;
  if (u.charAt(0) === '/' && u.charAt(1) !== '/') return BASE + u;
  return '';
}

function ownHost(u) {
  try { var h = new URL(u).hostname.toLowerCase(); return h === 'dramaflex.net' || /\.dramaflex\.net$/.test(h); } catch (e) { return false; }
}

/** Sayfadaki dizi kartları: içinde afiş olan /dizi/<slug> bağlantıları (sıra korunur, aynı dizi bir kez). */
function readCards(html) {
  var out = [], seen = {};
  // Bağlantı göreli ya da tam adres olabilir, sonu /bolum-N olabilir; afiş src ya da data-src'de (tembel yükleme).
  var re = /<a\b([^>]*\bhref="(?:https?:\/\/(?:www\.)?dramaflex\.net)?\/dizi\/([a-z0-9-]+)(?:\/[^"]*)?"[^>]*)>([\s\S]*?)<\/a>/g, m;
  while ((m = re.exec(String(html || '')))) {
    var attrs = m[1], slug = m[2], inner = m[3];
    if (seen[slug] || inner.indexOf('<img') < 0) continue;
    var img = /<img\b[^>]*>/.exec(inner)[0];
    var src = /\bdata-src="([^"]+)"/.exec(img) || /\bsrc="(?!data:)([^"]+)"/.exec(img), alt = /\balt="([^"]*)"/.exec(img);
    var name = /class="card-name"[^>]*>([\s\S]*?)<\/div>/.exec(inner), dataTitle = /\bdata-title="([^"]*)"/.exec(attrs);
    var title = (name && plain(name[1])) || (dataTitle && decode(dataTitle[1])) || (alt && decode(alt[1])) || slug.replace(/-/g, ' ');
    var count = /(\d+)\s*Bölüm/i.exec(plain(inner) + ' ' + (/\bdata-meta="([^"]*)"/.exec(attrs) || ['', ''])[1]);
    var lang = /class="ks-dil"[^>]*>([\s\S]*?)<\/span>/.exec(inner);
    var dub = /dublaj/i.test(slug + ' ' + title) || /kr-dub/.test(inner) || (lang && /dublaj/i.test(plain(lang[1])));
    seen[slug] = true;
    out.push({
      id: slug,
      title: title,
      poster: src ? absolute(decode(src[1])) || null : null,
      episodes: count ? Number(count[1]) : 0,
      badge: dub ? 'Dublajlı' : 'Altyazılı',
      platform: ''
    });
  }
  return out;
}

function hasNext(html, pageNo) {
  return new RegExp('(?:/sayfa/|[?&](?:amp;)?(?:sayfa|page)=)' + (pageNo + 1) + '\\b').test(String(html || ''));
}

var SORTS = [
  { value: 'ana', label: 'Ana sayfa', path: '' },
  { value: 'tum', label: 'Tüm diziler', path: '/diziler' }
];

// Sitenin platform sayfaları (ana sayfadaki bağlantılar).
var PLATFORMS = [
  ['reelshort', 'ReelShort'], ['dramabox', 'DramaBox'], ['dramawave', 'DramaWave'], ['netshort', 'NetShort'],
  ['shortmax', 'ShortMax'], ['goodshort', 'GoodShort'], ['flextv', 'FlexTV'], ['freereels', 'FreeReels'], ['moboreels', 'MoboReels']
];

async function getFilters() {
  var html = '';
  try { html = (await request('/')).text; } catch (e) {}
  var cats = [], seen = {}, re = /href="\/tur\/([a-z0-9-]{1,60})"[^>]*>([^<]{2,60})</g, m;
  while ((m = re.exec(html))) {
    if (seen[m[1]]) continue;
    seen[m[1]] = true;
    cats.push({ value: m[1], label: decode(m[2]).trim() });
  }
  var plats = PLATFORMS.filter(function (p) { return !html || html.indexOf('href="/' + p[0] + '-izle"') >= 0; })
    .map(function (p) { return { value: p[0], label: p[1] }; });
  var filters = [];
  if (plats.length) filters.push({ id: 'platform', label: 'Platform', kind: 'single', options: plats });
  if (cats.length) filters.push({ id: 'genre', label: 'Tür', kind: 'single', options: cats });
  filters.push({ id: 'audio', label: 'Ses', kind: 'single', options: [{ value: 'dublaj', label: 'Türkçe dublaj' }] });
  return {
    filters: filters,
    sorts: SORTS.map(function (s) { return { value: s.value, label: s.label }; }),
    orders: [],
    partial: !cats.length
  };
}

function one(values, key) { var v = values && values[key]; if (Array.isArray(v)) v = v[0]; return v ? String(v) : ''; }

function safeValue(v) { return /^[a-z0-9-]{1,60}$/.test(v) ? v : ''; }

async function getCatalog(query, pageNo) {
  var values = (query && query.values) || {};
  var platform = safeValue(one(values, 'platform')), genre = safeValue(one(values, 'genre'));
  var dub = one(values, 'audio') === 'dublaj';
  var sort = String((query && query.sort) || 'ana');
  pageNo = Math.max(1, parseInt(pageNo, 10) || 1);
  // Site tek süzgeçli sayfalar veriyor: platform > tür > dublaj > sıralama. Sayfalar /sayfa/N (ana sayfadaki biçim).
  var path = platform ? '/' + platform + '-izle'
    : genre ? '/tur/' + genre
    : dub ? '/dublajli'
    : (SORTS.filter(function (s) { return s.value === sort; })[0] || SORTS[0]).path;
  if (pageNo > 1) path += '/sayfa/' + pageNo;
  var r;
  try { r = await request(path || '/'); } catch (e) { return { items: [], hasMore: false, total: -1, debug: failLine(e) }; }
  if (!r.res.ok) return { items: [], hasMore: false, total: -1, debug: debugLine() };
  var items = readCards(r.text);
  var clue = '';
  if (!items.length) {
    // Boş liste: sayfada dizi bağlantısı var mı, nasıl yazılmış (kart biçimi kayıtta görülmedi).
    var links = String(r.text).match(/\/dizi\/[a-z0-9-]+[^"' >]{0,20}/g) || [];
    clue = ' · dizi bağlantısı ' + links.length + (links.length ? ' (ör. ' + links[0] + ')' : '') + ' · img ' + (String(r.text).match(/<img\b/g) || []).length;
  }
  return { items: items, hasMore: items.length > 0 && hasNext(r.text, pageNo), total: -1, debug: debugLine('dizi ' + items.length + clue) };
}

/** Metindeki konumdan başlayan JSON nesnesi (dizgi içindeki parantezler sayılmaz). */
function jsonAt(text, start) {
  var depth = 0, inStr = false, esc = false;
  for (var i = start; i < text.length; i++) {
    var c = text.charAt(i);
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) { try { return JSON.parse(text.slice(start, i + 1)); } catch (e) { return null; } }
  }
  return null;
}

async function seriesData(slug) {
  var r = await request('/dizi/' + slug);
  if (!r.res.ok) return null;
  var i = r.text.indexOf('window.DH_CONFIG');
  var cfg = i >= 0 ? jsonAt(r.text, r.text.indexOf('{', i)) : null;
  if (!cfg) return null;
  var desc = /<meta name="description" content="([^"]*)"/.exec(r.text);
  return { cfg: cfg, jar: cookiesOf(r.res), description: desc ? decode(desc[1]) : '' };
}

async function getEpisodes(id) {
  var slug = slugOf(id);
  if (!slug) return { episodes: [], debug: 'kimlik' };
  var s;
  try { s = await seriesData(slug); } catch (e) { return { episodes: [], debug: failLine(e) }; }
  if (!s) return { episodes: [], debug: debugLine('dizi verisi yok') };
  var cfg = s.cfg;
  var list = Array.isArray(cfg.epList) && cfg.epList.length ? cfg.epList.map(function (e) { return Number(e.episode_number); })
    : (cfg.items || []).map(function (e) { return Number(e.ep); });
  list = list.filter(function (n) { return n >= 1; });
  return {
    title: String(cfg.baslik || ''),
    poster: absolute(cfg.poster) || null,
    description: s.description.replace(/^[^:]{1,120} izle:\s*/, ''),
    episodes: list.map(function (n) { return { number: n, title: 'Bölüm ' + n, duration: 0 }; }),
    debug: debugLine('bölüm ' + list.length + (cfg.vipMi ? ' · VIP işaretli' : ''))
  };
}

async function getPlay(id, episode) {
  var slug = slugOf(id), n = parseInt(episode, 10);
  if (!slug || !(n >= 1)) return [];
  var s = await seriesData(slug);
  if (!s || s.cfg.vipMi) return [];   // VIP işaretli: yapılmaz (kayıtta hep false)
  var it = (s.cfg.items || []).filter(function (x) { return Number(x.ep) === n; })[0];
  if (!it) return [];
  var referer = BASE + '/dizi/' + slug;
  var jar = s.jar;
  var r = await request('/api/video?slug=' + encodeURIComponent(slug) + '&ep=' + n + '&t=' + encodeURIComponent(String(it.t || '')) +
    '&g=0&dil=' + encodeURIComponent(String(s.cfg.aktifDil || 'tr')), { json: true, cookie: cookieHeader(jar), referer: referer });
  Object.assign(jar, cookiesOf(r.res));
  var d; try { d = JSON.parse(r.text); } catch (e) { d = null; }
  if (!d || d.error || !d.url) return [];
  var url = absolute(d.url);
  if (!url) return [];
  var headers = { 'Referer': referer, 'Origin': BASE };
  var cookie = cookieHeader(jar);
  // Çerez yalnızca sitenin kendi adresindeki videoya ve altyazıya gider.
  var own = ownHost(url);
  if (own && cookie) headers['Cookie'] = cookie;
  var subtitles = [];
  (Array.isArray(d.subs) ? d.subs : []).forEach(function (sub) {
    var su = absolute(sub && sub.url);
    if (!su) return;
    var lang = String((sub && sub.lang) || '').toLowerCase();
    subtitles.push({ url: su, lang: lang === 'tr' ? 'tur' : lang, headers: ownHost(su) ? headers : {} });
  });
  var mp4 = /\.(mp4|m4v)(\?|$)/i.test(url) || /[?&]t=s(&|$)/.test(url);
  return [{
    name: NAME, title: s.cfg.dublajMi ? 'Türkçe dublaj' : 'Altyazılı', quality: '', url: url,
    type: mp4 ? 'mp4' : 'hls', headers: headers, subtitles: subtitles
  }];
}

async function getSearch(text) {
  var q = String(text || '').trim().slice(0, 80);
  if (!q) return { items: [], hasMore: false, total: 0 };
  var r;
  try { r = await request('/ara?q=' + encodeURIComponent(q)); } catch (e) { return { items: [], hasMore: false, total: -1, debug: failLine(e) }; }
  var items = readCards(r.text);
  return { items: items, hasMore: false, total: items.length, debug: debugLine('sonuç ' + items.length) };
}

module.exports = { getFilters: getFilters, getCatalog: getCatalog, getEpisodes: getEpisodes, getPlay: getPlay, getSearch: getSearch };
