/*
 * HDKore Shorts plugini (02 IPTV, 2026-12-02, 1.0.1). Türkçe altyazılı ve dublajlı kısa dikey diziler (NetShort,
 * DramaWave, MoboReels...). Üyeliksiz ve ücretsiz; site "ücretli" işaretli bir dizi verirse plugin onu göstermez.
 *
 * Kullanılan adresler (sitenin kendi sayfaları ve oynatıcısının adresleri):
 *   /api/v3/tvshow-list?is_ajax=1&per_page=&page=                   → yeni eklenenler {html, hasMore}
 *   /api/v3/weekly-popular-tvshows?...                               → haftanın en çok izlenenleri
 *   /api/v3/tvshow-dublaj-list?...                                   → dublajlılar
 *   /api/genre-content-list?type=tvshow&genre_id=&...                 → kategori
 *   /api/v3/search-preview?q=                                        → arama {items}
 *   /dizi/<slug>                                                     → dizi sayfası: ad, konu, bölüm sayısı, oynatıcı bileti
 *   /api/api-player/episode-url/<dizi no>/<bölüm>?pt=<bilet>         → {video_url, video_type, subtitle_url}
 * Dizi kimliği uygulamada sitenin dizi adresi (slug); harf, rakam, . _ - dışındaki her bayt ~XX yazılır (uygulama
 * kimlikte yalnızca bunlara izin verir; adreslerde "(dublajli)", ":" ve "," olabiliyor). Site adresi değişirse yalnızca BASE değişir.
 */
var BASE = 'https://hdkore1.com';
var PER_PAGE = 30;
var last = { status: 0, size: 0, host: '' };

// Sitenin "Kategoriler" sayfası (genre_id).
var GENRES = [
  ['20', 'CEO'], ['12', 'İntikam'], ['17', 'Gizli Kimlik'], ['14', 'Romantik Aşk'], ['25', 'Aile'], ['16', 'Aile Bağı'],
  ['11', 'Güçlülerin Dönüşü'], ['19', 'Savaş Lordu'], ['18', 'Sosyete Kızı'], ['15', 'Tek Gecelik Aşk'],
  ['13', 'Suçluları Cezalandırmak'], ['21', 'Aksiyon'], ['22', 'Macera'], ['26', 'Gizem'], ['24', 'Suç'],
  ['27', 'Korku'], ['23', 'Bilim Kurgu'], ['28', 'Spor'], ['9', 'K-Drama'], ['10', 'Dramalar']
];

function decode(text) {
  return String(text || '')
    .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(parseInt(n, 10)); })
    .replace(/&#x([0-9a-f]+);/gi, function (_, n) { return String.fromCharCode(parseInt(n, 16)); })
    .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function plain(h) { return decode(String(h || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(); }

async function get(path, json) {
  var res = await fetch(BASE + path, {
    headers: json
      ? { 'Accept': 'application/json', 'X-Requested-With': 'XMLHttpRequest' }
      : { 'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'tr-TR,tr;q=0.9' }
  });
  var text = await res.text();
  last.status = res.status; last.size = text.length;
  try { last.host = new URL(res.url || BASE).hostname; } catch (e) { last.host = ''; }
  if (!json) return text;
  try { return JSON.parse(text); } catch (e) { return null; }
}

function debugLine(extra) {
  return 'kod ' + last.status + ' · ' + Math.round(last.size / 1024) + ' KB · ' + (last.host || '?') + (extra ? ' · ' + extra : '');
}

function fail(e) { return 'bağlantı: ' + String((e && e.message) || e).slice(0, 150); }

/** "Kayıp Oğlum (Dublajlı)" → { title: "Kayıp Oğlum", dubbed: true } */
function cleanTitle(name) {
  var t = String(name || '').trim();
  var dubbed = /dubla[jy]/i.test(t);
  t = t.replace(/[\(\[]\s*dubla[jy]l?[ıi]?\s*[\)\]]/ig, ' ').replace(/^\s*dubla[jy]l?[ıi]?\s*[-:]?\s+/i, '')
    .replace(/\s+[-–]?\s*dubla[jy]l?[ıi]?\s*$/i, '').replace(/\s+/g, ' ').trim();
  return { title: t || String(name || '').trim(), dubbed: dubbed };
}

/** Sitenin dizi adresi → uygulama kimliği ("~XX" kaçışlı). */
function toId(slug) {
  var enc = encodeURIComponent(String(slug || '')).replace(/[!'()*]/g, function (c) { return '%' + c.charCodeAt(0).toString(16).toUpperCase(); });
  return enc.replace(/~/g, '%7E').replace(/%/g, '~');
}

function series(slug, name, poster, dubbed) {
  var c = cleanTitle(name);
  // Adında "dublaj" geçmeyen dizi de Türkçe sesli olabiliyor (DramaWave); emin olmadığımızda rozet konmaz.
  return { id: toId(slug), title: c.title, poster: poster || null, episodes: 0, badge: c.dubbed || dubbed ? 'Dublajlı' : '', platform: 'HDKore' };
}

/** Liste kartları: her kartta data-movie-data (JSON) var; ücretli işaretliler atlanır. */
function readCards(html, dubbed) {
  var out = [], seen = {}, m, re = /data-movie-data="([^"]+)"/g;
  while ((m = re.exec(String(html || '')))) {
    var d;
    try { d = JSON.parse(decode(m[1])); } catch (e) { continue; }
    if (!d || d.type !== 'tvshow' || !d.slug || seen[d.slug]) continue;
    if (d.is_pay_per_view || d.show_premium_badge) continue;
    if (/[\/?#\s]/.test(String(d.slug)) || toId(d.slug).length > 160) continue;
    seen[d.slug] = true;
    out.push(series(String(d.slug), d.name, d.poster_image ? String(d.poster_image) : null, dubbed));
  }
  return out;
}

async function getFilters() {
  return {
    filters: [
      { id: 'genre', label: 'Kategori', kind: 'single', options: GENRES.map(function (g) { return { value: g[0], label: g[1] }; }) },
      { id: 'audio', label: 'Ses', kind: 'single', options: [{ value: 'dublaj', label: 'Dublajlı' }] }
    ],
    sorts: [{ value: 'new', label: 'Yeni eklenen' }, { value: 'popular', label: 'Haftanın popülerleri' }],
    orders: []
  };
}

function one(values, key) { var v = values && values[key]; if (Array.isArray(v)) v = v[0]; return v ? String(v) : ''; }

async function getCatalog(query, page) {
  var values = (query && query.values) || {};
  var genre = one(values, 'genre'), audio = one(values, 'audio');
  page = page || 1;
  // Site süzgeçleri birleştirmiyor: kategori seçiliyse kategori, değilse dublajlı, değilse popüler ya da yeni.
  var path, dubList = false;
  if (/^\d+$/.test(genre)) path = '/api/genre-content-list?type=tvshow&genre_id=' + genre + '&';
  else if (audio === 'dublaj') { path = '/api/v3/tvshow-dublaj-list?'; dubList = true; }
  else if ((query && query.sort) === 'popular') path = '/api/v3/weekly-popular-tvshows?';
  else path = '/api/v3/tvshow-list?';
  var data;
  try {
    data = await get(path + 'is_ajax=1&per_page=' + PER_PAGE + '&page=' + page, true);
  } catch (e) {
    return { items: [], hasMore: false, total: -1, debug: fail(e) };
  }
  if (!data || !data.html) return { items: [], hasMore: false, total: -1, debug: debugLine('liste yok') };
  var items = readCards(data.html, dubList);
  return { items: items, hasMore: !!data.hasMore, total: -1, debug: debugLine('dizi ' + items.length) };
}

function meta(html, prop) {
  var re = new RegExp('<meta[^>]+(?:property|name)="' + prop + '"[^>]*content="([^"]*)"', 'i');
  return decode((re.exec(html) || [])[1] || '').trim();
}

/** Dizi sayfasındaki oynatıcı düğmesi: dizi numarası, bölüm sayısı, oynatıcı bileti. */
function readPlayer(html) {
  var tag = (/<button[^>]*id="toggle-api"[^>]*>/.exec(html) || [])[0] || '';
  var ent = (/data-entertainment-id="(\d+)"/.exec(tag) || [])[1];
  var total = parseInt((/data-total-eps="(\d+)"/.exec(tag) || [])[1] || '0', 10);
  var pt = (/data-api-pt="([^"]+)"/.exec(tag) || [])[1] || '';
  return ent && pt ? {
    ent: ent, total: total, pt: decode(pt),
    name: decode(decode((/data-content-name="([^"]*)"/.exec(tag) || [])[1] || '')),
    poster: decode((/data-content-poster="([^"]*)"/.exec(tag) || [])[1] || '')
  } : null;
}

function seriesPath(id) {
  var s = String(id || '');
  if (!/^[A-Za-z0-9._~-]{1,160}$/.test(s)) return null;
  var path = s.replace(/~([0-9A-Fa-f]{2})/g, '%$1');
  if (/~/.test(path) || /%2F|%3F|%23/i.test(path)) return null;
  return '/dizi/' + path;
}

async function getEpisodes(id) {
  var path = seriesPath(id);
  if (!path) return { episodes: [], debug: 'kimlik' };
  var html;
  try { html = await get(path); } catch (e) { return { episodes: [], debug: fail(e) }; }
  var p = readPlayer(html);
  var title = cleanTitle((p && p.name) || meta(html, 'og:title').replace(/\s+Full\s+[İI]zle[^]*$/i, '').replace(/\s*[-|–]\s*HD ?Kore[^]*$/i, ''));
  var episodes = [];
  // Bölüm sayısı oynatıcı düğmesinde; yoksa dizi yalnızca sitenin eski (gömülü) oynatıcısında, burada açılmaz.
  // Dizilerin yarısında sayı 0 (sitenin kendi oynatıcısı da yalnızca 1. bölümü gösteriyor). O zaman son bölüm
  // bölüm adresine sorularak bulunur: olmayan bölüm hata verir, dizi kilitlenmez (denendi). Uygulama bir çağrıda
  // en çok 12 istek veriyor: sayfa + en çok 10 deneme.
  var domMax = 0, dm, dre = /data-ep-number="(\d+)"/g, probes = 0;
  while ((dm = dre.exec(html))) domMax = Math.max(domMax, parseInt(dm[1], 10));
  var total = p ? Math.min(Math.max(p.total, domMax), 500) : 0;
  // 1.0.1: dizinin asıl platformu (NetShort, DramaWave...) listede ve sayfada yok; yalnızca bölüm adresinin cevabında.
  var platform = '';
  var exists = async function (n) {
    probes++;
    try {
      var d = await get('/api/api-player/episode-url/' + p.ent + '/' + n + '?pt=' + encodeURIComponent(p.pt), true);
      var code = d && (d.platform || (d.diag && d.diag.platform));
      if (code && !platform) platform = platformName(String(code));
      return !!(d && d.video_url && !d.error);
    } catch (e) { return false; }
  };
  if (p && p.total) await exists(1);
  if (p && !p.total) {
    var lo = Math.max(domMax, 1), hi = 0, guess = 80;
    while (!hi && probes < 10) {
      if (guess > 500) { hi = 501; break; }
      if (await exists(guess)) { lo = guess; guess *= 2; } else hi = guess;
    }
    while (hi && hi - lo > 1 && probes < 10) {
      var mid = Math.floor((lo + hi) / 2);
      if (await exists(mid)) lo = mid; else hi = mid;
    }
    total = Math.min(lo, 500);
  }
  for (var n = 1; n <= total; n++) episodes.push({ number: n, title: 'Bölüm ' + n });
  return {
    title: title.title,
    poster: meta(html, 'og:image') || (p && p.poster) || null,
    description: meta(html, 'og:description') || meta(html, 'description'),
    platform: platform || 'HDKore',
    episodes: episodes,
    debug: debugLine(!p ? 'oynatıcı yok' : p.total ? 'bölüm ' + total : 'son bölüm denenerek bulundu: ' + total + ' (' + probes + ' deneme)')
  };
}

var PLATFORMS = { netshort: 'NetShort', dramawave: 'DramaWave', moboreels: 'MoboReels', goodshort: 'GoodShort', dramabox: 'DramaBox', reelshort: 'ReelShort', shortmax: 'ShortMax', flextv: 'FlexTV' };

function platformName(code) {
  var c = code.toLowerCase().replace(/[^a-z0-9]/g, '');
  return PLATFORMS[c] || (c ? c.charAt(0).toUpperCase() + c.slice(1) : '');
}

/** Bölümün videosu: sitenin oynatıcısının bölüm adresi (bilet dizi sayfasından, her seferinde taze). */
async function getPlay(id, episode) {
  var path = seriesPath(id);
  var ep = parseInt(episode, 10);
  if (!path || !(ep >= 1)) return [];
  var p = readPlayer(await get(path));
  if (!p) return [];
  var data = await get('/api/api-player/episode-url/' + p.ent + '/' + ep + '?pt=' + encodeURIComponent(p.pt), true);
  if (!data || data.error || !data.video_url) return [];
  var url = String(data.video_url);
  if (!/^https?:\/\//i.test(url)) return [];
  var type = String(data.video_type || '').toLowerCase() === 'm3u8' || /\.m3u8(\?|$)/i.test(url) ? 'hls' : 'mp4';
  var subtitles = [];
  var sub = data.has_subtitle && data.subtitle_url ? String(data.subtitle_url) : '';
  // Sitenin aktarıcısından gelen altyazı başında boş satırla geliyor (oynatıcı okuyamaz); o diziler zaten dublajlı.
  if (/^https?:\/\//i.test(sub) && sub.indexOf('/api/api-player/relay') < 0) subtitles.push({ url: sub, lang: 'tur' });
  return [{ name: 'HDKore', title: 'Bölüm ' + ep, url: url, type: type, headers: {}, subtitles: subtitles }];
}

/** Arama: sitenin anlık araması (yalnızca sitenin kendi dizileri). */
async function getSearch(text) {
  var q = String(text || '').trim().slice(0, 80);
  if (!q) return { items: [], hasMore: false, total: 0 };
  var data;
  try { data = await get('/api/v3/search-preview?q=' + encodeURIComponent(q), true); } catch (e) {
    return { items: [], hasMore: false, total: -1, debug: fail(e) };
  }
  var items = ((data && data.items) || []).filter(function (it) {
    return it && it.type === 'tvshow' && it.source === 'local' && it.slug && !it.is_pay_per_view &&
      !/[\/?#\s]/.test(String(it.slug)) && toId(it.slug).length <= 160;
  }).map(function (it) { return series(String(it.slug), it.name, it.poster_image ? String(it.poster_image) : null, false); });
  return { items: items, hasMore: false, total: items.length, debug: debugLine('sonuç ' + items.length) };
}

module.exports = { getFilters: getFilters, getCatalog: getCatalog, getEpisodes: getEpisodes, getPlay: getPlay, getSearch: getSearch };
