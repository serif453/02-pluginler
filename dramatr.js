/*
 * DramaTR Shorts plugini (02 IPTV, 2026-12-01, 1.0.0). Kısa dikey dizilerin (DramaBox, ReelShort, ShortMax... platformları)
 * Türkçe sitesi. Uygulamanın Shorts sekmesinde: liste ve filtreler, dizinin bölümleri ve bölümün videosu. Site ücretsiz ve
 * üyeliksiz izletiyor; giriş ya da ödeme isteyen bir şey aşılmaz.
 *
 * Kullanılan adresler (sitenin kendi oynatıcısının kullandıkları):
 *   /api/catalog?page=&per_page=&sort=views|recent&platform=&genre=&audio=dublaj|altyazi   → {ok, total, has_more, html}
 *   /dramaizle/<dizi>                                                                        → dizi sayfası (bölüm bağlantıları)
 *   /api/play?series=<dizi>&ep=<n>&subtitle_layout=2                                         → {sources:[{url,type}], subtitles}
 * Filtre seçenekleri: platformlar ana sayfanın platform çiplerinden, kategoriler /kategoriler sayfasından (dizi sayısıyla).
 * Türkçe dublajlı sürüm: site aynı diziyi ?version=tr ile ayırır (bölümler ve video ayrı). Uygulamaya giden dizi kimliği
 * bu durumda "<dizi>~tr" olur; bölüm sayfası ve /api/play buna göre istenir.
 * Site adresi değişirse yalnızca BASE değişir; eski adres yönlendiriyorsa kendiliğinden izlenir.
 */
var BASE = 'https://dramatr.com';
var origin = null;
var PER_PAGE = 24;
// Kategori sayılmayan etiketler (platform adları, dublaj/altyazı, "ücretsiz"...).
var NOT_GENRE = /^(ucretsiz|dublajli|altyazili|turkce-dublaj|turkce-altyazi|yerli|kisa-drama|dramatr|dramabox|reelshort|shortmax|netshort|flextv|dramawave|goodshort|freereels|dramapops|dramabite|shortwave|stardusttv|storyreel|vibeshort|moboreels|microdrama|meloshort|honeyreels|pinedrama|playlet|bonustv|dotdrama)$/;
var MIN_GENRE = 10;
var last = { status: 0, size: 0, host: '' };

function root() { return origin || BASE; }

/** "<dizi>~tr" → { slug, tr }. */
function edition(id) {
  var parts = String(id || '').split('~');
  return { slug: parts[0], tr: parts[1] === 'tr' };
}

/** Küçük harfle gelen platform adının ilk harfi büyük ("pinedrama" → "Pinedrama"). */
function nice(label) {
  return label && label === label.toLowerCase() ? label.charAt(0).toUpperCase() + label.slice(1) : label;
}

function decode(text) {
  return String(text || '')
    .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(parseInt(n, 10)); })
    .replace(/&#x([0-9a-f]+);/gi, function (_, n) { return String.fromCharCode(parseInt(n, 16)); })
    .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function plain(html) {
  return decode(String(html || '').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function absolute(url) {
  if (!url) return null;
  url = decode(url).trim();
  if (/^https?:\/\//i.test(url)) return url;
  if (url.indexOf('//') === 0) return 'https:' + url;
  try { return new URL(url, root() + '/').href; } catch (e) { return null; }
}

async function get(path, json) {
  var res = await fetch(root() + path, {
    headers: json
      ? { 'Accept': 'application/json', 'Referer': root() + '/' }
      : { 'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'tr-TR,tr;q=0.9' }
  });
  try { if (res.url) origin = new URL(res.url).origin; } catch (e) {}
  var text = await res.text();
  last.status = res.status;
  last.size = text.length;
  try { last.host = new URL(res.url || root()).hostname; } catch (e) { last.host = ''; }
  if (!json) return text;
  try { return JSON.parse(text); } catch (e) { return null; }
}

function debugLine(extra) {
  return 'kod ' + last.status + ' · ' + Math.round(last.size / 1024) + ' KB · ' + (last.host || '?') + (extra ? ' · ' + extra : '');
}

/** Ana sayfadaki platform çipleri: <a href="#platform-dramabox" class="platform-hub-chip" ...><img src=logo><span>DramaBox</span></a> */
function readPlatforms(html) {
  var out = [], seen = {}, m;
  var re = /href="#platform-([a-z0-9-]+)"[^>]*class="[^"]*platform-hub-chip[^"]*"[^>]*>([\s\S]*?)<\/a>/g;
  while ((m = re.exec(html))) {
    var value = m[1];
    if (seen[value] || value === 'dramatr') continue;
    var label = nice(plain((/<span[^>]*>([\s\S]*?)<\/span>/.exec(m[2]) || [])[1] || '') || value);
    var icon = absolute((/<img[^>]*src="([^"]+)"/.exec(m[2]) || [])[1]);
    seen[value] = true;
    out.push({ value: value, label: label, icon: icon });
  }
  return out;
}

/** /kategoriler: <a href=".../tur/romantik">Romantik 765 dizi</a>; dizi sayısına göre sıralı, küçükler ve etiketler atılır. */
function readGenres(html) {
  var out = [], seen = {}, m;
  var re = /<a[^>]*href="[^"]*\/tur\/([a-z0-9-]+)"[^>]*>([\s\S]*?)<\/a>/g;
  while ((m = re.exec(html))) {
    var value = m[1];
    if (seen[value] || NOT_GENRE.test(value)) continue;
    var text = plain(m[2]);
    var n = /(\d+)\s*dizi/i.exec(text);
    var count = n ? parseInt(n[1], 10) : 0;
    if (count < MIN_GENRE) continue;
    seen[value] = true;
    out.push({ value: value, label: text.replace(/\s*\d+\s*dizi\s*$/i, '').trim() || value, count: count });
  }
  out.sort(function (a, b) { return b.count - a.count; });
  return out.slice(0, 400).map(function (g) { return { value: g.value, label: g.label + ' (' + g.count + ')' }; });
}

async function getFilters() {
  var platforms = [], genres = [];
  try { platforms = readPlatforms(await get('/')); } catch (e) {}
  try { genres = readGenres(await get('/kategoriler')); } catch (e) {}
  var filters = [];
  if (platforms.length) filters.push({ id: 'platform', label: 'Platform', kind: 'single', options: platforms });
  if (genres.length) filters.push({ id: 'genre', label: 'Kategori', kind: 'single', options: genres });
  filters.push({ id: 'audio', label: 'Ses', kind: 'single', options: [{ value: 'dublaj', label: 'Dublajlı' }, { value: 'altyazi', label: 'Altyazılı' }] });
  return {
    filters: filters,
    sorts: [{ value: 'views', label: 'Popüler' }, { value: 'recent', label: 'Yeni eklenen' }],
    orders: []
  };
}

/** /api/catalog cevabındaki kartlar. */
function readCards(html) {
  var out = [], m, re = /<article[^>]*poster-card[\s\S]*?<\/article>/g;
  while ((m = re.exec(html))) {
    var card = m[0];
    var link = /\/dramaizle\/([A-Za-z0-9._-]+)(\?version=tr)?"/.exec(card);
    if (!link) continue;
    var id = link[1] + (link[2] ? '~tr' : '');
    var title = plain((/<h3[^>]*>([\s\S]*?)<\/h3>/.exec(card) || [])[1] || '') ||
      plain((/alt="([^"]*)"/.exec(card) || [])[1] || '').replace(/\s*dizi posteri.*$/i, '');
    var poster = absolute((/<img[^>]*src="([^"]+)"[^>]*class="[^"]*std-poster-img/.exec(card) || /<img[^>]*src="([^"]+)"/.exec(card) || [])[1]);
    var eps = /(\d+)\s*B[öo]l[üu]m/i.exec(plain((/std-card-meta[^>]*>([\s\S]*?)<\/span>/.exec(card) || [])[1] || ''));
    var badge = plain((/dubbed-badge[^>]*>([\s\S]*?)<\/span>/.exec(card) || [])[1] || '');
    var platform = nice(decode((/poster-card__badge--logo"[^>]*title="([^"]*)"/.exec(card) || [])[1] || ''));
    out.push({ id: id, title: title, poster: poster, episodes: eps ? parseInt(eps[1], 10) : 0, badge: badge, platform: platform });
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
  var sort = (query && query.sort) === 'recent' ? 'recent' : 'views';
  page = page || 1;
  var params = ['page=' + page, 'per_page=' + PER_PAGE, 'sort=' + sort];
  ['platform', 'genre', 'audio'].forEach(function (key) {
    var v = one(values, key);
    if (v) params.push(key + '=' + encodeURIComponent(v));
  });
  var data;
  try {
    data = await get('/api/catalog?' + params.join('&'), true);
  } catch (e) {
    return { items: [], hasMore: false, total: -1, debug: 'bağlantı: ' + String((e && e.message) || e).slice(0, 150) };
  }
  if (!data || !data.ok) return { items: [], hasMore: false, total: -1, debug: debugLine('cevap okunamadı') };
  var items = readCards(String(data.html || ''));
  var total = typeof data.total === 'number' ? data.total : -1;
  return { items: items, hasMore: !!data.has_more && items.length > 0, total: total, debug: debugLine('dizi ' + items.length + ' · toplam ' + total) };
}

function meta(html, name) {
  var re = new RegExp('<meta[^>]*(?:property|name)="' + name + '"[^>]*content="([^"]*)"', 'i');
  var m = re.exec(html) || new RegExp('<meta[^>]*content="([^"]*)"[^>]*(?:property|name)="' + name + '"', 'i').exec(html);
  return m ? decode(m[1]).trim() : '';
}

/** Dizi sayfası: bölüm bağlantıları /dramaizle/<dizi>-bolum-<n>, platform sayfanın gezinti satırında. */
async function getEpisodes(id) {
  var ed = edition(id), html;
  try {
    html = await get('/dramaizle/' + ed.slug + (ed.tr ? '?version=tr' : ''));
  } catch (e) {
    return { episodes: [], debug: 'bağlantı: ' + String((e && e.message) || e).slice(0, 150) };
  }
  var esc = ed.slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  var re = new RegExp('/dramaizle/' + esc + '-bolum-(\\d+)' + (ed.tr ? '\\?version=tr' : '') + '"', 'g'), m, seen = {}, episodes = [];
  while ((m = re.exec(html))) {
    var n = parseInt(m[1], 10);
    if (!seen[n]) { seen[n] = true; episodes.push({ number: n, title: 'Bölüm ' + n }); }
  }
  episodes.sort(function (a, b) { return a.number - b.number; });
  var platform = '', title = '';
  var crumbs = /"@type":"BreadcrumbList","itemListElement":(\[[\s\S]*?\])\}/.exec(html);
  if (crumbs) {
    try {
      var list = JSON.parse(crumbs[1]);
      list.forEach(function (c) { if (/[?&]platform=/.test(String(c.item || ''))) platform = nice(String(c.name || '')); });
      if (list.length) title = String(list[list.length - 1].name || '');
    } catch (e) {}
  }
  if (!title) title = plain((/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html) || [])[1] || '');
  title = title.replace(/\s*(Türkçe (Dublajlı|Altyazılı)\s*)?(Full HD )?(Full )?İzle\s*$/i, '').trim();
  return {
    title: title,
    poster: absolute(meta(html, 'og:image')),
    description: meta(html, 'description') || meta(html, 'og:description'),
    platform: platform,
    episodes: episodes,
    debug: debugLine('bölüm ' + episodes.length)
  };
}

/** Bölümün videosu: sitenin kendi oynatıcısının istediği /api/play. Türkçe ve İngilizce altyazı dosyası varsa onlar da. */
async function getPlay(id, episode) {
  var ed = edition(id);
  var data = await get('/api/play?series=' + encodeURIComponent(ed.slug) + '&ep=' + encodeURIComponent(episode) + '&subtitle_layout=2' +
    (ed.tr ? '&edition_routes=1&version=tr' : ''), true);
  if (!data || !data.ok) return [];
  var subtitles = (data.subtitles || []).filter(function (s) {
    return s && s.url && (s.lang === 'tr' || s.lang === 'en');
  }).map(function (s) { return { url: absolute(s.url), lang: s.lang === 'tr' ? 'tur' : 'eng' }; });
  return (data.sources || []).filter(function (s) { return s && (s.url || s.src); }).map(function (s) {
    var url = absolute(s.url || s.src);
    var hls = s.type === 'hls' || /\.m3u8(\?|$)/i.test(url);
    return {
      name: 'DramaTR',
      title: (data.platform ? data.platform + ' · ' : '') + 'Bölüm ' + episode,
      url: url,
      type: hls ? 'hls' : 'mp4',
      headers: { 'Referer': root() + '/' },
      subtitles: subtitles
    };
  });
}

module.exports = { getFilters: getFilters, getCatalog: getCatalog, getEpisodes: getEpisodes, getPlay: getPlay };
