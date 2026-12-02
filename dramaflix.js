/*
 * DramaFlix Shorts plugini (02 IPTV, 2026-12-02, 1.0.0).
 * 35 farklı kısa dizi platformunu (NetShort, DramaBox, ReelShort, ShortMax, DramaWave, PineDrama...) tek çatı altında
 * sunan DramaFlix'in Türkçe kataloğu. İlk 15 bölüm üyeliksiz açıktır; 16. bölüm ve sonrası için uygulama ayarlarından
 * WebView ile giriş yapıldığında SCRAPER_SETTINGS.cookie ve SCRAPER_SETTINGS.userAgent otomatik kullanılır.
 *
 * Kullanılan uç noktalar:
 *   /api/platforms?language=tr                                       → platform listesi
 *   /api/tags?language=TR&limit=40                                   → tür/etiket listesi
 *   /api/series?language=TR&limit=&offset=&platform=&genre=&dubbed=  → katalog ve filtreleme
 *   /api/series/suggest?q=&language=tr&limit=25                      → arama
 *   /api/series/<slug>                                               → dizi detayı ve bölüm kimlikleri
 *   /api/stream/<episodeId>                                          → HLS (.m3u8) akışı ve WebVTT (.vtt) altyazı
 */
var BASE = 'https://dramaflix.net';
var origin = null;
var last = { status: 0, size: 0, host: '' };

function root() { return origin || BASE; }

function abs(u) {
  u = String(u || '').trim();
  if (!u) return '';
  return /^https?:\/\//i.test(u) ? u : root() + (u.charAt(0) === '/' ? u : '/' + u);
}

function getSettings() {
  return (typeof SCRAPER_SETTINGS !== 'undefined' && SCRAPER_SETTINGS) ? SCRAPER_SETTINGS : {};
}

function extractBearer(cookie) {
  var m = /(?:^|;\s*)(?:token|access_token|auth_token|dfx_token|jwt)=([^;\s]+)/i.exec(String(cookie || ''));
  return m ? decodeURIComponent(m[1]) : '';
}

function buildHeaders(isJson, withAuth) {
  var s = getSettings();
  var h = {
    'Accept': isJson ? 'application/json' : 'text/html,application/xhtml+xml',
    'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
    'Referer': root() + '/'
  };
  if (s.userAgent) h['User-Agent'] = String(s.userAgent);
  if (withAuth && s.cookie) {
    h['Cookie'] = String(s.cookie);
    var bearer = extractBearer(s.cookie);
    if (bearer) h['Authorization'] = 'Bearer ' + bearer;
  }
  return h;
}

async function getJson(path, withAuth) {
  var res = await fetch(root() + path, {
    method: 'GET',
    headers: buildHeaders(true, withAuth)
  });
  try { if (res.url) origin = new URL(res.url).origin; } catch (e) {}
  var text = await res.text();
  last.status = res.status;
  last.size = text.length;
  try { last.host = new URL(res.url || root()).hostname; } catch (e) { last.host = ''; }
  var data = null;
  try { data = JSON.parse(text); } catch (e) {}
  return { status: res.status, ok: res.ok, data: data, text: text };
}

function debugLine(extra) {
  return 'kod ' + last.status + ' · ' + Math.round(last.size / 1024) + ' KB · ' + (last.host || '?') + (extra ? ' · ' + extra : '');
}

function isAuthError(res) {
  if (!res) return false;
  if (res.status === 401 || res.status === 403) return true;
  var d = res.data;
  if (d && typeof d === 'object') {
    if (d.detail === 'vip_required' || d.detail === 'unauthorized' || d.detail === 'not_authenticated') return true;
    if (d.reason === 'anonymous' || d.reason === 'expired' || d.reason === 'vip_required') return true;
  }
  return false;
}

function mapCard(it) {
  if (!it || !it.slug || it.adult) return null;
  var title = String(it.title || '').trim();
  var isDubbed = Boolean(it.dubbed) || /dublaj/i.test(title);
  return {
    id: String(it.slug),
    title: title,
    poster: it.cover_image ? abs(it.cover_image) : null,
    episodes: Number(it.total_episodes || it.source_total) || 0,
    badge: isDubbed ? 'Dublajlı' : 'Altyazılı',
    platform: String(it.platform || '')
  };
}

function one(values, key) {
  var v = values && values[key];
  if (Array.isArray(v)) v = v[0];
  return v ? String(v) : '';
}

async function getFilters() {
  var platforms = [];
  var genres = [];

  try {
    var results = await Promise.all([
      getJson('/api/platforms?language=tr', false),
      getJson('/api/tags?language=TR&limit=40', false)
    ]);

    var pList = (results[0] && results[0].data && Array.isArray(results[0].data.platforms))
      ? results[0].data.platforms : [];
    var nonAdult = pList.filter(function (p) { return p && !p.adult && p.slug && p.name; });
    var active = nonAdult.filter(function (p) { return typeof p.count !== 'number' || p.count > 0; });
    platforms = (active.length ? active : nonAdult).map(function (p) {
      var opt = { value: String(p.slug), label: String(p.name) };
      if (typeof p.count === 'number' && p.count > 0) opt.count = p.count;
      return opt;
    });

    var tList = (results[1] && results[1].data && Array.isArray(results[1].data.tags))
      ? results[1].data.tags : [];
    genres = tList.filter(function (t) { return t && t.slug && t.name; }).map(function (t) {
      var opt = { value: String(t.slug), label: String(t.name) };
      if (typeof t.count === 'number' && t.count > 0) opt.count = t.count;
      return opt;
    });
  } catch (e) {}

  var filters = [];
  if (platforms.length) filters.push({ id: 'platform', label: 'Platform', kind: 'single', options: platforms });
  if (genres.length) filters.push({ id: 'genre', label: 'Tür', kind: 'single', options: genres });
  filters.push({ id: 'audio', label: 'Ses', kind: 'single', options: [{ value: 'dublaj', label: 'Dublajlı' }] });

  return {
    filters: filters,
    sorts: [
      { value: 'popular', label: 'Popüler' },
      { value: 'new', label: 'Yeni eklenen' },
      { value: 'trending_week', label: 'Haftanın trendi' }
    ],
    orders: [],
    partial: !platforms.length
  };
}

async function getCatalog(query, page) {
  var values = (query && query.values) || {};
  var platform = one(values, 'platform');
  var genre = one(values, 'genre');
  var audio = one(values, 'audio');
  var sort = (query && query.sort) ? String(query.sort) : '';

  page = Math.max(1, parseInt(page, 10) || 1);
  var limit = 30;
  var offset = (page - 1) * limit;

  var params = [
    'language=TR',
    'limit=' + limit,
    'offset=' + offset
  ];
  if (platform) params.push('platform=' + encodeURIComponent(platform));
  if (genre) params.push('genre=' + encodeURIComponent(genre));
  if (audio === 'dublaj') params.push('dubbed=1');
  if (sort && sort !== 'new') params.push('sort=' + encodeURIComponent(sort));

  var res;
  try {
    res = await getJson('/api/series?' + params.join('&'), true);
  } catch (e) {
    return { items: [], hasMore: false, total: -1, debug: 'bağlantı: ' + String((e && e.message) || e).slice(0, 150) };
  }

  var rawList = (res && res.data && Array.isArray(res.data.series)) ? res.data.series : [];
  var items = rawList.map(mapCard).filter(Boolean);
  var total = (res && res.data && typeof res.data.total === 'number') ? res.data.total : -1;
  var hasMore = rawList.length > 0 && (total > 0 ? (offset + rawList.length) < total : rawList.length >= limit);

  return {
    items: items,
    hasMore: hasMore,
    total: total,
    debug: debugLine('dizi ' + items.length)
  };
}

async function getEpisodes(id) {
  var slug = String(id || '').trim();
  if (!slug) return { episodes: [], debug: 'kimlik' };

  var res;
  try {
    res = await getJson('/api/series/' + encodeURIComponent(slug), true);
  } catch (e) {
    return { episodes: [], debug: 'bağlantı: ' + String((e && e.message) || e).slice(0, 150) };
  }

  if (isAuthError(res)) return { authRequired: true };

  var data = res && res.data;
  var s = (data && data.series) || {};
  var rawEps = (data && Array.isArray(data.episodes)) ? data.episodes : [];
  var seen = {};
  var episodes = [];

  for (var i = 0; i < rawEps.length; i++) {
    var ep = rawEps[i];
    var n = Number(ep && ep.episode_number);
    if (n >= 1 && !seen[n]) {
      seen[n] = true;
      episodes.push({
        number: n,
        title: (ep.title && String(ep.title).trim()) ? String(ep.title).trim() : ('Bölüm ' + n)
      });
    }
  }
  episodes.sort(function (a, b) { return a.number - b.number; });

  return {
    title: s.title ? String(s.title) : '',
    poster: s.cover_image ? abs(s.cover_image) : null,
    description: s.description ? String(s.description) : '',
    platform: s.platform ? String(s.platform) : '',
    episodes: episodes,
    debug: debugLine('bölüm ' + episodes.length)
  };
}

function pickSubtitles(list) {
  var subs = (Array.isArray(list) ? list : []).filter(function (x) { return x && x.url; });
  if (!subs.length) return [];
  var tr = subs.filter(function (x) { return /^(tr|tur|turkish)$/i.test(String(x.lang || x.language || '')); })[0];
  var en = subs.filter(function (x) { return /^(en|eng|english)$/i.test(String(x.lang || x.language || '')); })[0];
  if (tr) return [{ url: abs(tr.url), lang: 'tur' }];
  if (en) return [{ url: abs(en.url), lang: 'eng' }];
  return [{ url: abs(subs[0].url), lang: String(subs[0].lang || subs[0].language || 'tur').toLowerCase() }];
}

async function getPlay(id, episode) {
  var slug = String(id || '').trim();
  var epNum = Number(episode);
  if (!slug || !(epNum >= 1)) return [];

  var detailRes = await getJson('/api/series/' + encodeURIComponent(slug), true);
  if (isAuthError(detailRes)) throw new Error('authRequired');

  var detailData = detailRes && detailRes.data;
  var epList = (detailData && Array.isArray(detailData.episodes)) ? detailData.episodes : [];
  var epObj = null;
  for (var i = 0; i < epList.length; i++) {
    if (Number(epList[i].episode_number) === epNum) {
      epObj = epList[i];
      break;
    }
  }
  if (!epObj || !epObj.id) return [];

  var streamRes = await getJson('/api/stream/' + encodeURIComponent(epObj.id), true);
  if (isAuthError(streamRes)) throw new Error('authRequired');

  var sd = streamRes && streamRes.data;
  if (!sd || (!sd.url && !(Array.isArray(sd.renditions) && sd.renditions.length))) return [];

  var rawQualities = (Array.isArray(sd.renditions) && sd.renditions.length)
    ? sd.renditions
    : [{ label: '', url: sd.url }];

  var subtitles = pickSubtitles((Array.isArray(sd.subtitles) && sd.subtitles.length) ? sd.subtitles : epObj.subtitles);
  var s = getSettings();
  var playHeaders = { 'Referer': root() + '/' };
  if (s.userAgent) playHeaders['User-Agent'] = String(s.userAgent);
  if (s.cookie) playHeaders['Cookie'] = String(s.cookie);

  return rawQualities.map(function (q) {
    var streamUrl = abs(q.url || sd.url);
    var label = String(q.label || q.quality || '');
    var streamType = (sd.type === 'mp4' || /\.mp4(\?|$)/i.test(streamUrl)) ? 'mp4' : 'hls';
    return {
      name: 'DramaFlix',
      title: label || 'Video',
      quality: label,
      url: streamUrl,
      type: streamType,
      headers: playHeaders,
      subtitles: subtitles
    };
  }).filter(function (x) { return /^https?:\/\//i.test(x.url); });
}

async function getSearch(text) {
  var q = String(text || '').trim().slice(0, 80);
  if (!q) return { items: [], hasMore: false, total: 0 };

  var res;
  try {
    res = await getJson('/api/series/suggest?q=' + encodeURIComponent(q) + '&language=tr&limit=25', true);
  } catch (e) {
    return { items: [], hasMore: false, total: -1, debug: 'bağlantı: ' + String((e && e.message) || e).slice(0, 150) };
  }

  var rawList = (res && res.data && Array.isArray(res.data.items)) ? res.data.items : [];
  var items = rawList.map(mapCard).filter(Boolean);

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
