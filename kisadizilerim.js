/*
 * Kısa Dizilerim Shorts plugini (02 IPTV, 2026-12-15, 1.0.5). Kısa dikey dizilerin (ReelShort, DramaBox, ShortMax...
 * platformları) Türkçe sitesi. Ücretsiz ve üyeliksiz; bütün bölümler açık (site: "ilk bölümden finale kadar ücretsiz").
 * Her bölüm birden çok kalite verir (1080p / 720p / 480p), bu yüzden oynatıcıda gerçek kalite seçimi olur.
 *
 * Kullanılan adresler (sitenin kendi sayfaları ve oynatıcısının adresleri):
 *   /tum-diziler?page= · /p/<platform>?page= · /kategori/<tür>?page=  (&sort=new, &dublaj=1)   → dizi kartları (HTML)
 *   /dizi/<platform>/<slug>--<bookId>                                                           → dizi sayfası (bölümler, konu)
 *   /api/stream/<platform>/<bookId>/<bölüm>                                                      → {stream:{url, qualities:[{label,url}]}}
 *   /api/cover/<platform>/<bookId>                                                               → afiş (sitenin kendi sunucusu)
 *   /api/search?q=&live=0                                                                        → {results:[...]}
 * Dizi kimliği uygulamada "<platform>~<slug>--<bookId>" (eğik çizgi plugin kimliğinde olamaz, ~ ile ayrılır).
 * Site adresi değişirse yalnızca BASE değişir.
 */
var BASE = 'https://kisadizilerim.com';
var origin = null;
var last = { status: 0, size: 0, host: '' };

var CATEGORIES = [
  ['milyarder-ceo', 'Milyarder & CEO'], ['intikam', 'İntikam'], ['gizli-kimlik', 'Gizli Kimlik'],
  ['bosanma-pismanlik', 'Boşanma & Pişmanlık'], ['kurt-adam-alfa', 'Kurt Adam & Alfa'], ['mafya-suc', 'Mafya & Suç'],
  ['yeniden-dogus', 'Yeniden Doğuş'], ['kontrat-evliligi', 'Kontrat Evliliği'], ['ihanet-aldatma', 'İhanet & Aldatma'],
  ['romantik-ask', 'Romantik Aşk'], ['tarih-saray', 'Tarihi & Saray'], ['guclu-kadin', 'Güçlü Kadın']
];

function root() { return origin || BASE; }

function decode(text) {
  return String(text || '')
    .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(parseInt(n, 10)); })
    .replace(/&#x([0-9a-f]+);/gi, function (_, n) { return String.fromCharCode(parseInt(n, 16)); })
    .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function plain(h) { return decode(String(h || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(); }

async function get(path, json) {
  var res = await fetch(root() + path, {
    headers: json ? { 'Accept': 'application/json' } : { 'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'tr-TR,tr;q=0.9' }
  });
  try { if (res.url) origin = new URL(res.url).origin; } catch (e) {}
  var text = await res.text();
  last.status = res.status; last.size = text.length;
  try { last.host = new URL(res.url || root()).hostname; } catch (e) { last.host = ''; }
  if (!json) return text;
  try { return JSON.parse(text); } catch (e) { return null; }
}

function debugLine(extra) {
  return 'kod ' + last.status + ' · ' + Math.round(last.size / 1024) + ' KB · ' + (last.host || '?') + (extra ? ' · ' + extra : '');
}

/**
 * Platformlar sayfasındaki liste: slug, ad ve sitenin verdiği dizi sayısı (dramaCount). 1.0.3: sayı gerçeğe yakın çıktı
 * (ReelShort sayfa sayfa sayıldı: ~13.600, site 13.390 diyor), artık alınıyor; önceden "şişirilmiş" sanılıp alınmıyordu.
 */
function readPlatforms(html) {
  var out = [], seen = {}, m, re = /"slug":"([a-z0-9-]+)","name":"([^"]{1,40})"/g;
  var data = html.replace(/\\"/g, '"');
  while ((m = re.exec(data))) {
    if (seen[m[1]]) continue;
    seen[m[1]] = true;
    var rest = data.slice(re.lastIndex, re.lastIndex + 600);
    var cm = /"dramaCount":(\d+)/.exec(rest.split('"slug":')[0]);
    var item = { value: m[1], label: decode(m[2]).replace(/\s*\(.*\)\s*$/, '').trim() };
    if (cm) item.count = parseInt(cm[1], 10);
    out.push(item);
  }
  if (out.length) return out;
  re = /href="\/p\/([a-z0-9-]+)"/g;
  while ((m = re.exec(html))) { if (!seen[m[1]]) { seen[m[1]] = true; out.push({ value: m[1], label: m[1] }); } }
  return out;
}

async function getFilters() {
  // 1.0.2: platform sayfası bir kez gelmezse bir daha denenir; yine gelmezse cevap "eksik" (partial) işaretlenir, uygulama
  // bu süzgeçleri hafızaya almaz (önce bir gün boyunca platformsuz kalıyordu).
  var platforms = [];
  for (var tryNo = 0; tryNo < 2 && !platforms.length; tryNo++) {
    try { platforms = readPlatforms(await get('/platformlar')); } catch (e) {}
  }
  var filters = [];
  if (platforms.length) filters.push({ id: 'platform', label: 'Platform', kind: 'single', options: platforms });
  filters.push({ id: 'genre', label: 'Kategori', kind: 'single', options: CATEGORIES.map(function (c) { return { value: c[0], label: c[1] }; }) });
  filters.push({ id: 'audio', label: 'Ses', kind: 'single', options: [{ value: 'dublaj', label: 'Dublajlı' }] });
  return { filters: filters, sorts: [{ value: 'popular', label: 'Popüler' }, { value: 'new', label: 'Yeni eklenen' }], orders: [], partial: !platforms.length };
}

/** Dizi kartları: her kart /dizi/<platform>/<slug>--<bookId>, başlık h3, platform ve ses rozeti span, "N Bölüm" metni. */
function readCards(html) {
  var out = [], seen = {}, m, re = /<a[^>]*href="\/dizi\/([a-z0-9-]+)\/([A-Za-z0-9-]+--[A-Za-z0-9-]+)"[\s\S]*?<\/a>/g;
  while ((m = re.exec(html))) {
    var platform = m[1], slug = m[2], id = platform + '~' + slug;
    if (seen[id]) continue;
    seen[id] = true;
    var card = m[0];
    var bookId = slug.split('--').pop();
    var title = plain((/<h[23][^>]*>([\s\S]*?)<\/h[23]>/.exec(card) || [])[1] || '') ||
      plain((/alt="([^"]*?)(?: kısa dizi afişi)?"/.exec(card) || [])[1] || '');
    var spans = [], sm, sre = /<span[^>]*>([^<]{1,30})<\/span>/g;
    while ((sm = sre.exec(card))) spans.push(plain(sm[1]));
    var badge = spans.filter(function (s) { return /^(Dublaj|Altyaz)/i.test(s); }).map(function (s) { return /dublaj/i.test(s) ? 'Dublajlı' : 'Altyazılı'; })[0] || '';
    var platformName = spans.filter(function (s) { return !/^(Dublaj|Altyaz|Bölüm|\d)/i.test(s); })[0] || platform;
    var eps = /(\d+)\s*B[öo]l[üu]m/i.exec(plain(card));
    out.push({
      id: id, title: title,
      poster: root() + '/api/cover/' + platform + '/' + bookId,
      episodes: eps ? parseInt(eps[1], 10) : 0,
      badge: badge, platform: platformName
    });
  }
  return out;
}

function one(values, key) { var v = values && values[key]; if (Array.isArray(v)) v = v[0]; return v ? String(v) : ''; }

async function getCatalog(query, page) {
  var values = (query && query.values) || {};
  var platform = one(values, 'platform'), genre = one(values, 'genre'), audio = one(values, 'audio');
  page = page || 1;
  // Süzgeç yokken /tum-diziler bütün listeyi tek sayfada (4 MB) verir; plugin cevap sınırını aşar. Onun yerine /populer
  // (en çok 120 dizi, tek sayfa). Platform ya da kategori seçilince o sayfalar normal sayfalanır (24-72 dizi).
  var html, path, paged;
  if (platform) { path = '/p/' + encodeURIComponent(platform); paged = true; }
  else if (genre) { path = '/kategori/' + encodeURIComponent(genre); paged = true; }
  else { path = '/populer'; paged = false; }
  var params = [];
  if (paged) {
    params.push('page=' + page);
    if ((query && query.sort) === 'new') params.push('sort=new');
    if (audio === 'dublaj') params.push('dublaj=1');
  }
  try {
    html = await get(path + (params.length ? '?' + params.join('&') : ''));
  } catch (e) {
    return { items: [], hasMore: false, total: -1, debug: 'bağlantı: ' + String((e && e.message) || e).slice(0, 150) };
  }
  var items = readCards(html);
  var hasMore = paged && items.length > 0 && html.indexOf('page=' + (page + 1)) >= 0;
  return { items: items, hasMore: hasMore, total: -1, debug: debugLine('dizi ' + items.length) };
}

/** "<platform>~<slug>--<bookId>" → { platform, slug, bookId }. */
function parseId(id) {
  var i = String(id || '').indexOf('~');
  if (i < 0) return null;
  var platform = id.slice(0, i), slug = id.slice(i + 1);
  return { platform: platform, slug: slug, bookId: slug.split('--').pop() };
}

/** Dizi sayfasındaki bölüm listesi. */
function readEpisodes(data) {
  var episodes = [], m, re = /\{"index":(\d+),"id":"([^"]*)","title":"([^"]*)"[^}]*\}/g, seen = {};
  while ((m = re.exec(data))) {
    var n = parseInt(m[1], 10);
    if (n >= 1 && !seen[n]) { seen[n] = true; episodes.push({ number: n, title: plain(m[3]) || ('Bölüm ' + n) }); }
  }
  return episodes.sort(function (a, b) { return a.number - b.number; });
}

/** Sayfa başlığındaki bölüm sayısı: "DEMİR BABA Türkçe İzle (70 Bölüm) — ReelShort". Yoksa 0. */
function episodeCount(data) {
  var m = /<title>[^<]*\((\d+) Bölüm\)/.exec(data);
  var n = m ? parseInt(m[1], 10) : 0;
  return n <= 2000 ? n : 0;
}

async function getEpisodes(id) {
  var p = parseId(id);
  if (!p) return { episodes: [], debug: 'kimlik' };
  var path = '/dizi/' + p.platform + '/' + p.slug, start = Date.now(), data, episodes, note = '';
  try {
    data = (await get(path)).replace(/\\"/g, '"');
  } catch (e) {
    return { episodes: [], debug: 'bağlantı: ' + String((e && e.message) || e).slice(0, 150) };
  }
  episodes = readEpisodes(data);
  // 1.0.5: site arada bir dizi sayfasını bölüm listesi olmadan veriyor: bir kez daha istenir (ilki çok sürmediyse),
  // yine yoksa bölümler sayfada yazan sayıdan kurulur (video adresi yalnızca bölüm numarasını ister).
  if (!episodes.length && last.status === 200 && Date.now() - start < 12000) {
    try {
      if (typeof bekle === 'function') await bekle(1000);
      var again = (await get(path)).replace(/\\"/g, '"');
      var found = readEpisodes(again);
      if (found.length) { data = again; episodes = found; note = ' (2. istekte)'; }
    } catch (e) {}
  }
  if (!episodes.length) {
    var count = episodeCount(data);
    for (var i = 1; i <= count; i++) episodes.push({ number: i, title: i + '. Bölüm' });
    if (count) note = ' (sayıdan)';
  }
  var title = (/"title":"([^"]+)"/.exec(data) || [])[1];
  var platformName = (/"platformName":"([^"]+)"/.exec(data) || [])[1];
  var desc = (/"description":"([^"]*)"/.exec(data) || [])[1];
  return {
    title: title ? decode(title) : '',
    poster: root() + '/api/cover/' + p.platform + '/' + p.bookId,
    description: desc ? decode(desc) : '',
    platform: platformName ? decode(platformName) : p.platform,
    episodes: episodes,
    debug: debugLine('bölüm ' + episodes.length + note)
  };
}

/** Bölümün videosu: /api/stream her çözünürlüğü ayrı m3u8 verir; her biri ayrı kaynak (oynatıcı Kalite'de listeler). */
async function getPlay(id, episode) {
  var p = parseId(id);
  if (!p) return [];
  var data = await get('/api/stream/' + p.platform + '/' + encodeURIComponent(p.bookId) + '/' + encodeURIComponent(episode), true);
  if (!data || !data.ok || !data.stream) return [];
  var s = data.stream;
  var qualities = Array.isArray(s.qualities) && s.qualities.length ? s.qualities : (s.url ? [{ label: '', url: s.url }] : []);
  function abs(u) { u = String(u || ''); return /^https?:\/\//i.test(u) ? u : root() + (u.charAt(0) === '/' ? u : '/' + u); }
  // 1.0.4: bazı platformlarda (MyDrama) altyazı ayrı dosya (WebVTT): Türkçe varsa o, yoksa İngilizce. Uygulama Türkçeyi "tur"la tanır.
  var subs = (Array.isArray(s.subtitles) ? s.subtitles : []).filter(function (x) { return x && x.url; });
  var tr = subs.filter(function (x) { return /^(tr|tur|turkish)$/i.test(String(x.lang || '')); })[0];
  var en = subs.filter(function (x) { return /^(en|eng|english)$/i.test(String(x.lang || '')); })[0];
  var subtitles = tr ? [{ url: abs(tr.url), lang: 'tur' }] : en ? [{ url: abs(en.url), lang: 'eng' }] : [];
  return qualities.map(function (q) {
    return { name: 'Kısa Dizilerim', title: q.label || 'Video', quality: q.label || '', url: abs(q.url), type: 'hls', headers: { 'Referer': root() + '/' }, subtitles: subtitles };
  }).filter(function (x) { return /^https?:\/\//i.test(x.url); });
}

/** Arama: sitenin canlı araması. */
async function getSearch(text) {
  var q = String(text || '').trim().slice(0, 80);
  if (!q) return { items: [], hasMore: false, total: 0 };
  var data;
  try {
    data = await get('/api/search?q=' + encodeURIComponent(q) + '&live=0', true);
  } catch (e) {
    return { items: [], hasMore: false, total: -1, debug: 'bağlantı: ' + String((e && e.message) || e).slice(0, 150) };
  }
  var results = (data && (data.results || data.items)) || [];
  var items = results.map(function (it) {
    var platform = String(it.platformSlug || ''), bookId = String(it.bookId || '');
    var slug = '';
    var mm = /\/dizi\/[a-z0-9-]+\/([A-Za-z0-9-]+--[A-Za-z0-9-]+)/.exec(String(it.url || ''));
    if (mm) slug = mm[1]; else if (bookId) slug = bookId;
    if (!platform || !slug || !/^[a-z0-9-]+$/.test(platform) || !/^[A-Za-z0-9-]+$/.test(slug)) return null;
    return {
      id: platform + '~' + slug,
      title: decode(String(it.title || '')),
      poster: bookId ? root() + '/api/cover/' + platform + '/' + bookId : (it.cover || null),
      episodes: Number(it.episodeCount) || 0,
      badge: it.isDubbed ? 'Dublajlı' : 'Altyazılı',
      platform: decode(String(it.platformName || platform))
    };
  }).filter(Boolean);
  return { items: items, hasMore: false, total: items.length, debug: debugLine('sonuç ' + items.length) };
}

module.exports = { getFilters: getFilters, getCatalog: getCatalog, getEpisodes: getEpisodes, getPlay: getPlay, getSearch: getSearch };
