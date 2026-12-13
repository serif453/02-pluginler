/*
 * Drama Dizilerim 1 Shorts plugini (02 IPTV, 2026-12-13, 1.0.4). dramadizilerim1.com: 30+ kısa dizi platformu (DramaWave,
 * ReelShort, DramaBox, NetShort, FlickReels...) Türkçe altyazılı / dublajlı. Ücretsiz, üyeliksiz; VIP yalnızca reklamsız.
 * Eski dramadizilerim.net'ten (dramadizilerim.js) farklı yapı: Next.js, video için bilet / iş kanıtı yok.
 * Plugin kaydediciyle (araclar/kaydedici) çıkarıldı; bulut makinesinden siteye erişilemiyor, laptopta denenecek.
 *
 *   /populer, /yeni-cikanlar, /trendler, /tum-diziler, /p/<platform>, /kategori/<tür>, /turkce-dublaj-drama (?page=N)
 *   /diziler?q=                → arama (sitenin SearchAction'ı)
 *   /izle/<slug>               → sayfanın Next.js verisinde bölüm listesi: her bölümün kimliği (uuid), ?s=&e=
 *   /api/playback?episodeId=   → {kind:"hls", url, captions:[{language,url}]}
 * Video dizi1.dramadizilerim1.com üzerinden düz HLS (fMP4, şifresiz; kayıtta çerez ve özel başlık istemedi).
 * Dizi kimliği = sitenin slug'ı.
 */
var BASE = 'https://dramadizilerim1.com';
var NAME = 'Drama Dizilerim 1';
var last = { status: 0, size: 0, host: '' };

function decode(text) {
  return String(text || '')
    .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(parseInt(n, 10)); })
    .replace(/&#x([0-9a-f]+);/gi, function (_, n) { return String.fromCharCode(parseInt(n, 16)); })
    .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function plain(html) { return decode(String(html || '').replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(); }

function debugLine(extra) {
  return 'kod ' + last.status + ' · ' + Math.round(last.size / 1024) + ' KB · ' + (last.host || '?') + (extra ? ' · ' + extra : '');
}

function failLine(e) { return 'bağlantı: ' + String((e && e.message) || e).slice(0, 150); }

async function request(path, opts) {
  opts = opts || {};
  var headers = {
    'Accept-Language': 'tr-TR,tr;q=0.9',
    'Accept': opts.json ? 'application/json' : 'text/html,application/xhtml+xml',
    'Referer': opts.referer || BASE + '/'
  };
  var res = await fetch(/^https?:/i.test(path) ? path : BASE + path, { method: 'GET', headers: headers });
  var text = await res.text();
  last.status = res.status; last.size = text.length;
  try { last.host = new URL(res.url || BASE).hostname; } catch (e) { last.host = ''; }
  return { res: res, text: text };
}

function slugOf(id) { var s = String(id || ''); return /^[a-z0-9-]{1,160}$/.test(s) ? s : ''; }

function absolute(u) {
  u = decode(String(u || ''));
  if (/^https?:\/\//i.test(u)) return u;
  if (u.charAt(0) === '/' && u.charAt(1) !== '/') return BASE + u;
  return '';
}

function ownHost(u) {
  try { var h = new URL(u).hostname.toLowerCase(); return h === 'dramadizilerim1.com' || /\.dramadizilerim1\.com$/.test(h); } catch (e) { return false; }
}

/** Next.js sayfa verisi: self.__next_f.push([1,"..."]) parçaları birleştirilir (kaçışlar çözülmüş düz metin). */
function flightText(html) {
  var out = '', re = /self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g, m;
  while ((m = re.exec(String(html || '')))) { try { out += JSON.parse(m[1]); } catch (e) {} }
  return out;
}

/** Sayfadaki dizi kartları: içinde afiş olan /dizi/<slug> bağlantıları (sıra korunur, aynı dizi bir kez). */
function readCards(html) {
  var out = [], seen = {};
  var re = /<a\b[^>]*\bhref="\/dizi\/([a-z0-9-]+)"[^>]*>([\s\S]*?)<\/a>/g, m;
  while ((m = re.exec(String(html || '')))) {
    var slug = m[1], inner = m[2];
    if (seen[slug] || inner.indexOf('<img') < 0) continue;
    var img = /<img\b[^>]*>/.exec(inner)[0];
    var src = /\bsrc="([^"]+)"/.exec(img), alt = /\balt="([^"]*)"/.exec(img);
    var head = /<h[2-4][^>]*>([\s\S]*?)<\/h[2-4]>/.exec(inner);
    var title = (head && plain(head[1])) || (alt ? decode(alt[1]).replace(/\s*dizi afişi\s*$/i, '') : '') || slug.replace(/-/g, ' ');
    var info = /<p[^>]*>([\s\S]*?)<\/p>/.exec(inner);
    var text = plain(info ? info[1] : inner);
    var count = /(\d+)\s*bölüm/i.exec(text);
    var platform = info ? text.split(/[·\/]/)[0].replace(/\d+\s*bölüm/i, '').trim() : '';
    seen[slug] = true;
    out.push({
      id: slug,
      title: title,
      poster: src ? absolute(src[1]) || null : null,
      episodes: count ? Number(count[1]) : 0,
      badge: /dublaj/i.test(title + ' ' + slug + ' ' + text) ? 'Dublajlı' : 'Altyazılı',
      platform: platform.length <= 30 ? platform : ''
    });
  }
  return out;
}

function hasNext(html, pageNo) {
  return new RegExp('[?&](?:amp;)?page=' + (pageNo + 1) + '\\b').test(String(html || ''));
}

var SORTS = [
  { value: 'populer', label: 'Popüler', path: '/populer' },
  { value: 'yeni', label: 'Yeni çıkanlar', path: '/yeni-cikanlar' },
  { value: 'trend', label: 'Trendler', path: '/trendler' },
  { value: 'tum', label: 'Tüm diziler', path: '/tum-diziler' }
];

/** Bağlantı listesi: href="/<önek>/<anahtar>" → {value, label}; aynı anahtarın en kısa adı (emoji ve süssüz olanı) alınır. */
function readLinks(html, prefix) {
  var map = {}, re = new RegExp('href="/' + prefix + '/([a-z0-9-]{1,60})"[^>]*>([\\s\\S]{0,400}?)</a>', 'g'), m;
  while ((m = re.exec(String(html || '')))) {
    var label = plain(m[2]).replace(/^[^0-9A-Za-zÇĞİÖŞÜçğıöşü]+/, '').trim();
    label = label.replace(/^[A-Z]{2}\s+(?=[A-ZÇĞİÖŞÜ][a-zçğıöşü])/, '');   // önündeki platform rozeti (ör. "DR DramaRush")
    if (label.length < 3) continue;   // yalnızca rozet (ör. "DR")
    if (!map[m[1]] || label.length < map[m[1]].length) map[m[1]] = label;
  }
  return Object.keys(map).map(function (k) { return { value: k, label: map[k] }; })
    .sort(function (a, b) { return a.label.localeCompare(b.label, 'tr'); });
}

async function getFilters() {
  var html = '';
  try { html = (await request('/')).text; } catch (e) {}
  var plats = readLinks(html, 'p'), cats = readLinks(html, 'kategori');
  var filters = [];
  if (plats.length) filters.push({ id: 'platform', label: 'Platform', kind: 'single', options: plats });
  if (cats.length) filters.push({ id: 'genre', label: 'Tür', kind: 'single', options: cats });
  filters.push({ id: 'audio', label: 'Ses', kind: 'single', options: [{ value: 'dublaj', label: 'Türkçe dublaj' }] });
  return {
    filters: filters,
    sorts: SORTS.map(function (s) { return { value: s.value, label: s.label }; }),
    orders: [],
    partial: !plats.length || !cats.length
  };
}

function one(values, key) { var v = values && values[key]; if (Array.isArray(v)) v = v[0]; return v ? String(v) : ''; }

function safeValue(v) { return /^[a-z0-9-]{1,60}$/.test(v) ? v : ''; }

async function getCatalog(query, pageNo) {
  var values = (query && query.values) || {};
  var platform = safeValue(one(values, 'platform')), genre = safeValue(one(values, 'genre'));
  var dub = one(values, 'audio') === 'dublaj';
  var sort = String((query && query.sort) || 'populer');
  pageNo = Math.max(1, parseInt(pageNo, 10) || 1);
  // Site tek süzgeçli sayfalar veriyor: platform > tür > dublaj > sıralama.
  var path = platform ? '/p/' + platform
    : genre ? '/kategori/' + genre
    : dub ? '/turkce-dublaj-drama'
    : (SORTS.filter(function (s) { return s.value === sort; })[0] || SORTS[0]).path;
  if (pageNo > 1) path += '?page=' + pageNo;
  var r;
  try { r = await request(path); } catch (e) { return { items: [], hasMore: false, total: -1, debug: failLine(e) }; }
  if (!r.res.ok) return { items: [], hasMore: false, total: -1, debug: debugLine() };
  var items = readCards(r.text);
  return { items: items, hasMore: items.length > 0 && hasNext(r.text, pageNo), total: -1, debug: debugLine('dizi ' + items.length) };
}

/** İzleme sayfasındaki bölümler, sırayla: [{id, season, number}]. İlk bölümün bağlantısında ?s=&e= yok (1. sezon 1. bölüm). */
function episodesOf(flight, slug) {
  // Bölüm bağlantısı: "$L28","<uuid ya da legacy-<onaltılık>> (ShortMax gibi eski platformlar)",{...,"href":"/izle/<slug>?s=1&e=2",...}. İzleme sayfasında href ilk alan, dizi
  // sayfasında (/dizi/) önce prefetch / className geliyor. Bağlantının dizi adı bu dizinin adı olmayabilir (yönlendirme);
  // öyleyse en çok bölümü olan ad alınır.
  var groups = {}, seen = {};
  var re = /"\$L[0-9a-z]+","([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|legacy-[0-9a-f]{16,96}|mola-ep-[0-9a-f]{16,96})",\{(?:"[A-Za-z-]+":(?:false|true|null|"[^"]*"),)*"href":"\/izle\/([a-z0-9-]+)(?:\?s=(\d+)&e=(\d+))?"/g, m;
  while ((m = re.exec(flight))) {
    if (seen[m[1]]) continue;
    seen[m[1]] = true;
    (groups[m[2]] = groups[m[2]] || []).push({ id: m[1], watch: m[2], season: Number(m[3] || 1), number: Number(m[4] || 1) });
  }
  var out = groups[slug];
  if (!out) Object.keys(groups).forEach(function (k) { if (!out || groups[k].length > out.length) out = groups[k]; });
  out = out || [];
  out.sort(function (a, b) { return a.season - b.season || a.number - b.number; });
  return out;
}

function field(flight, key) {
  var m = new RegExp('"' + key + '":"((?:[^"\\\\]|\\\\.){1,2000})"').exec(flight);
  if (!m) return '';
  try { return JSON.parse('"' + m[1] + '"'); } catch (e) { return m[1]; }
}

/** Bu dizinin oynatıcı verisi (sayfada başka dizilerin "title" / "poster" alanları da var: bildirimler, öneriler). */
function seriesMeta(flight, slug, html) {
  var i = flight.indexOf('"titleSlug":"' + slug + '"');
  var own = i >= 0 ? flight.slice(i, i + 4000) : '';
  var title = field(own, 'title').replace(/\s+—\s+\d+\.\s*bölüm\s*$/i, '');
  if (!title) {
    var og = /<meta property="og:title" content="([^"]*)"/.exec(html);
    title = og ? decode(og[1]).split(/\s+[|–—]\s+/)[0] : '';
  }
  var d = new RegExp('/(?:dizi|izle)/' + slug + '(?:#[a-z]+)?","inLanguage":"[a-z]+","description":"((?:[^"\\\\]|\\\\.){1,4000})"').exec(flight);
  var description = '';
  if (d) { try { description = JSON.parse('"' + d[1] + '"'); } catch (e) { description = d[1]; } }
  if (!description) {
    var md = /<meta name="description" content="([^"]*)"/.exec(html);
    description = md ? decode(md[1]) : '';
  }
  var ogi = /<meta property="og:image" content="([^"]*)"/.exec(html);
  return { title: title, poster: field(own, 'poster') || (ogi ? decode(ogi[1]) : null), description: description };
}

function pathOf(res, fallback) { try { return new URL(res.url).pathname; } catch (e) { return fallback; } }

/** Önce izleme sayfası; bölüm bulunamazsa dizi sayfası (/dizi/). note: hangi sayfaların açıldığı (rapor için). */
async function watchData(slug) {
  var r = await request('/izle/' + slug, { referer: BASE + '/dizi/' + slug });
  var note = '/izle → ' + r.res.status + ' ' + pathOf(r.res, '/izle/' + slug);
  var flight = r.res.ok ? flightText(r.text) : '';
  var w = { flight: flight, episodes: episodesOf(flight, slug), html: r.res.ok ? r.text : '', note: note };
  if (w.episodes.length) return w;
  var d = await request('/dizi/' + slug);
  w.note += ' · /dizi → ' + d.res.status + ' ' + pathOf(d.res, '/dizi/' + slug);
  if (!d.res.ok) return w;
  var f2 = flightText(d.text);
  var eps = episodesOf(f2, slug);
  w.note += ' · bölüm ' + eps.length;
  if (!eps.length) return w;
  return { flight: f2 + flight, episodes: eps, html: d.text, note: w.note };
}

async function getEpisodes(id) {
  var slug = slugOf(id);
  if (!slug) return { episodes: [], debug: 'kimlik' };
  var w;
  try { w = await watchData(slug); } catch (e) { return { episodes: [], debug: failLine(e) }; }
  if (!w) return { episodes: [], debug: debugLine('sayfa yok') };
  var seasons = {};
  w.episodes.forEach(function (e) { seasons[e.season] = true; });
  var multi = Object.keys(seasons).length > 1;
  var meta = seriesMeta(w.flight, (w.episodes[0] && w.episodes[0].watch) || slug, w.html);
  return {
    title: meta.title,
    poster: meta.poster,
    description: meta.description,
    // Birden çok sezonda bölümler sırayla numaralanır (getPlay aynı sırayı kullanır).
    episodes: w.episodes.map(function (e, i) {
      return { number: multi ? i + 1 : e.number, title: multi ? 'S' + e.season + ' · Bölüm ' + e.number : 'Bölüm ' + e.number, duration: 0 };
    }),
    debug: debugLine('bölüm ' + w.episodes.length + (w.episodes.length && w.episodes[0].watch === slug ? '' : ' · ' + w.note))
  };
}

async function getPlay(id, episode) {
  var slug = slugOf(id), n = parseInt(episode, 10);
  if (!slug || !(n >= 1)) return [];
  var w = await watchData(slug);
  if (!w || !w.episodes.length) return [];
  var seasons = {};
  w.episodes.forEach(function (e) { seasons[e.season] = true; });
  var ep = Object.keys(seasons).length > 1 ? w.episodes[n - 1]
    : w.episodes.filter(function (e) { return e.number === n; })[0];
  if (!ep) return [];
  var referer = BASE + '/izle/' + (ep.watch || slug) + (ep.season === 1 && ep.number === 1 ? '' : '?s=' + ep.season + '&e=' + ep.number);
  var r = await request('/api/playback?episodeId=' + encodeURIComponent(ep.id), { json: true, referer: referer });
  var d; try { d = JSON.parse(r.text); } catch (e) { d = null; }
  if (!d || !d.success || !d.url) return [];
  var url = absolute(d.url);
  if (!url || ['hls', 'mp4'].indexOf(d.kind) < 0) return [];
  var headers = { 'Referer': BASE + '/', 'Origin': BASE };
  var subtitles = [];
  (Array.isArray(d.captions) ? d.captions : []).forEach(function (c) {
    var lang = String((c && c.language) || '');
    var su = absolute(c && c.url);
    if (!su || !ownHost(su)) return;
    if (lang === 'tr') subtitles.unshift({ url: su, lang: 'tur', headers: headers });
    else if (lang === 'en') subtitles.push({ url: su, lang: 'eng', headers: headers });
  });
  return [{
    name: NAME, title: /dublaj/.test(slug) ? 'Türkçe dublaj' : 'Altyazılı', quality: '', url: url,
    type: d.kind === 'mp4' ? 'mp4' : 'hls',
    headers: headers, subtitles: subtitles
  }];
}

async function getSearch(text) {
  var q = String(text || '').trim().slice(0, 80);
  if (!q) return { items: [], hasMore: false, total: 0 };
  var r;
  try { r = await request('/diziler?q=' + encodeURIComponent(q)); } catch (e) { return { items: [], hasMore: false, total: -1, debug: failLine(e) }; }
  var items = readCards(r.text);
  return { items: items, hasMore: false, total: items.length, debug: debugLine('sonuç ' + items.length) };
}

module.exports = { getFilters: getFilters, getCatalog: getCatalog, getEpisodes: getEpisodes, getPlay: getPlay, getSearch: getSearch };
