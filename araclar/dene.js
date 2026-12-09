/*
 * Shorts pluginini gerçek siteye karşı dener (2026-12-09). Uygulamadaki gibi çalıştırır: süzgeçler, liste (1. ve 2. sayfa),
 * bir dizinin bölümleri, bir bölümün videosu ve arama. Videonun da açıldığına bakar: çalma listesini, ilk alt listeyi,
 * şifreleme anahtarını ve ilk parçayı pluginin verdiği başlıklarla ister.
 *
 * Çalıştırma: node araclar/dene.js shortizle                  (listedeki ilk dizi, 1. bölüm)
 *             node araclar/dene.js shortizle <dizi-kimliği> 3  (belirli dizi ve bölüm)
 * Sonuç terminalde ve kayitlar/dene-<plugin>-<zaman>.txt dosyasında; dosyayı sohbete yükle. Çerez değerleri dosyaya yazılmaz.
 * --olaylar: her bölümün sonucu stdout'a JSON satırı olarak (02 Plugin Aracı penceresi için); videonun başlıkları yalnızca
 * bu satırda, pencerenin önizlemesi için (dosyaya yazılmaz).
 */
'use strict';
var fs = require('fs');
var path = require('path');

var ROOT = path.join(__dirname, '..');
var BROWSER_AGENT = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
var TIMEOUT_MS = 30000;

var argv = process.argv.slice(2);
var olaylar = argv.indexOf('--olaylar') >= 0;
argv = argv.filter(function (a) { return a !== '--olaylar'; });
var name = argv[0];
var wantId = argv[1];
var wantEp = parseInt(argv[2], 10) || 1;
function emit(obj) { if (olaylar) process.stdout.write(JSON.stringify(obj) + '\n'); }
if (olaylar) console.log = function () { process.stderr.write(Array.prototype.join.call(arguments, ' ') + '\n'); };
if (!name) { console.error('Kullanım: node araclar/dene.js <plugin> [dizi-kimliği] [bölüm]'); process.exit(2); }
var file = path.join(ROOT, name.replace(/\.js$/, '') + '.js');
if (!fs.existsSync(file)) { console.error('Plugin yok: ' + file); process.exit(2); }

// Uygulamanın köprüsü gibi: pluginin kendi User-Agent'ı yoksa tarayıcı adı; her istek en çok 30 sn. İstekler sayılır.
var nativeFetch = globalThis.fetch;
var requests = 0;
globalThis.fetch = function (url, options) {
  requests++;
  options = Object.assign({}, options || {});
  var headers = new Headers(options.headers || {});
  if (!headers.has('user-agent')) headers.set('User-Agent', BROWSER_AGENT);
  options.headers = headers;
  if (!options.signal) options.signal = AbortSignal.timeout(TIMEOUT_MS);
  return nativeFetch(url, options);
};

var lines = [];
var section = null;
function out(s) { s = s === undefined ? '' : String(s); console.log(s); lines.push(s); if (section && s.trim()) section.satirlar.push(s.trim()); }
// Pencerede bir satır: süzgeçler, liste, bölümler, video, arama.
function begin(label) { section = { ad: label, satirlar: [], t: Date.now(), r: requests }; }
function end(ok) {
  if (!section) return;
  emit({ olay: 'adim', ad: section.ad, tamam: !!ok, sure: Number(((Date.now() - section.t) / 1000).toFixed(1)), istek: requests - section.r, satirlar: section.satirlar });
  section = null;
}
function hide(h) {
  var o = {};
  Object.keys(h || {}).forEach(function (k) { o[k] = /^(cookie|authorization)$/i.test(k) ? '[' + String(h[k]).length + ' harf, gizlendi]' : h[k]; });
  return o;
}
function short(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

async function step(label, fn) {
  var before = requests, t = Date.now();
  try {
    var r = await fn();
    out('[' + label + '] ' + ((Date.now() - t) / 1000).toFixed(1) + ' sn, ' + (requests - before) + ' istek');
    return r;
  } catch (e) {
    out('[' + label + '] HATA: ' + (e && e.message || e));
    return null;
  }
}

// Video: çalma listesi → ilk alt liste → anahtar ve ilk parça (pluginin başlıklarıyla, uygulamanın oynatıcısı gibi).
async function checkVideo(stream) {
  var headers = Object.assign({ 'User-Agent': BROWSER_AGENT }, stream.headers || {});
  async function get(u, range) {
    var h = Object.assign({}, headers);
    if (range) h['Range'] = 'bytes=0-65535';
    var res = await nativeFetch(u, { headers: h, signal: AbortSignal.timeout(TIMEOUT_MS) });
    var buf = Buffer.from(await res.arrayBuffer());
    return { status: res.status, type: res.headers.get('content-type') || '', body: buf };
  }
  function resolveUrl(base, rel) { return new URL(rel, base).href; }
  var r = await get(stream.url, stream.type !== 'hls');
  out('  video: ' + r.status + ', ' + r.type + ', ' + r.body.length + ' bayt');
  if (stream.type !== 'hls') return r.status >= 200 && r.status < 300;
  var text = r.body.toString('utf8');
  if (!/^#EXTM3U/.test(text)) { out('  çalma listesi değil: ' + short(text.replace(/\s+/g, ' '), 120)); return false; }
  var listUrl = stream.url;
  var variant = text.split('\n').map(function (l) { return l.trim(); }).filter(function (l) { return l && l[0] !== '#'; })[0];
  if (/#EXT-X-STREAM-INF/.test(text) && variant) {
    listUrl = resolveUrl(stream.url, variant);
    r = await get(listUrl);
    text = r.body.toString('utf8');
    out('  alt liste: ' + r.status + ', ' + (text.match(/#EXTINF/g) || []).length + ' parça');
  }
  var key = /#EXT-X-KEY:[^\n]*URI="([^"]+)"/.exec(text);
  if (key) {
    var k = await get(resolveUrl(listUrl, key[1]));
    out('  anahtar (' + (/METHOD=([A-Z0-9-]+)/.exec(key[0]) || [])[1] + '): ' + k.status + ', ' + k.body.length + ' bayt');
  }
  var map = /#EXT-X-MAP:URI="([^"]+)"/.exec(text);
  var seg = text.split('\n').map(function (l) { return l.trim(); }).filter(function (l) { return l && l[0] !== '#'; })[0];
  var firstUrl = map ? resolveUrl(listUrl, map[1]) : seg ? resolveUrl(listUrl, seg) : null;
  if (!firstUrl) { out('  parça bulunamadı'); return false; }
  var s = await get(firstUrl, true);
  out('  ilk parça: ' + s.status + ', ' + s.type + ', ' + s.body.length + ' bayt');
  return s.status >= 200 && s.status < 300 && s.body.length > 0;
}

(async function main() {
  var plugin = require(file);
  var ok = { filtre: false, liste: false, bolum: false, video: false, arama: false };
  out('Plugin: ' + name + ' · ' + new Date().toISOString());
  out();

  emit({ olay: 'basladi', plugin: name });
  begin('Süzgeçler');
  var filters = await step('süzgeçler', function () { return plugin.getFilters(); });
  if (filters) {
    (filters.filters || []).forEach(function (f) { out('  ' + f.id + ': ' + (f.options || []).length + ' seçenek (' + (f.options || []).slice(0, 4).map(function (o) { return o.label; }).join(', ') + '…)'); });
    out('  sıralama: ' + (filters.sorts || []).map(function (s) { return s.label; }).join(', ') + (filters.partial ? ' (eksik)' : ''));
    ok.filtre = (filters.filters || []).length > 0;
  }
  end(ok.filtre);
  begin('Liste');

  var first = await step('liste, 1. sayfa', function () { return plugin.getCatalog({ values: {} }, 1); });
  if (first) {
    out('  ' + (first.items || []).length + ' dizi, devamı ' + (first.hasMore ? 'var' : 'yok') + ' · ' + (first.debug || ''));
    (first.items || []).slice(0, 3).forEach(function (it) { out('  - ' + it.title + ' (' + it.id + ', ' + it.episodes + ' bölüm, afiş ' + (it.poster ? 'var' : 'yok') + ')'); });
    ok.liste = (first.items || []).length > 0;
    if (first.hasMore) {
      var second = await step('liste, 2. sayfa', function () { return plugin.getCatalog({ values: {} }, 2); });
      if (second) {
        var ids = {};
        (first.items || []).forEach(function (it) { ids[it.id] = true; });
        var fresh = (second.items || []).filter(function (it) { return !ids[it.id]; }).length;
        out('  ' + (second.items || []).length + ' dizi, ' + fresh + ' tanesi yeni · ' + (second.debug || ''));
      }
    }
  }
  // Her süzgecin ilk seçeneği ve her sıralama da bir kez denenir.
  if (filters) {
    for (var f of (filters.filters || [])) {
      var opt = (f.options || [])[0];
      if (!opt) continue;
      var values = {}; values[f.id] = opt.value;
      var r = await step('süzgeç ' + f.id + '=' + opt.label, function () { return plugin.getCatalog({ values: values }, 1); });
      if (r) out('  ' + (r.items || []).length + ' dizi, devamı ' + (r.hasMore ? 'var' : 'yok') + ' · ' + (r.debug || ''));
    }
    for (var s of (filters.sorts || []).slice(1)) {
      var rs = await step('sıralama ' + s.label, function () { return plugin.getCatalog({ values: {}, sort: s.value }, 1); });
      if (rs) out('  ' + (rs.items || []).length + ' dizi · ' + (rs.debug || ''));
    }
  }

  end(ok.liste);
  var id = wantId || (first && first.items && first.items[0] && first.items[0].id);
  var previews = [];
  begin('Bölümler');
  if (id) {
    var eps = await step('bölümler (' + id + ')', function () { return plugin.getEpisodes(id); });
    if (eps) {
      out('  ' + (eps.title || '?') + ': ' + (eps.episodes || []).length + ' bölüm, afiş ' + (eps.poster ? 'var' : 'yok') + ', konu ' + (eps.description ? 'var' : 'yok') + ' · ' + (eps.debug || ''));
      ok.bolum = (eps.episodes || []).length > 0;
    }
    end(ok.bolum);
    begin('Video');
    var play = await step('video (' + id + ', ' + wantEp + '. bölüm)', function () { return plugin.getPlay(id, wantEp); });
    var streams = Array.isArray(play) ? play : (play && play.streams) || [];
    if (play) out('  ' + streams.length + ' kaynak');
    for (var st of streams) {
      out('  * ' + (st.title || st.name) + ' · ' + st.type + ' · ' + short(st.url, 110));
      out('    başlıklar: ' + JSON.stringify(hide(st.headers)) + (st.subtitles && st.subtitles.length ? ' · altyazı ' + st.subtitles.length : ''));
      try { if (await checkVideo(st)) ok.video = true; } catch (e) { out('  video denetimi hata: ' + e.message); }
      previews.push({ url: st.url, type: st.type, title: st.title || st.name || '', headers: st.headers || {}, bolum: wantEp, dizi: id });
    }
    end(ok.video);
  } else {
    out('[bölümler] listede dizi yok, atlandı');
    end(false);
    begin('Video');
    end(false);
  }
  begin('Arama');

  var search = await step('arama ("aşk")', function () { return plugin.getSearch('aşk'); });
  if (search) {
    out('  ' + (search.items || []).length + ' sonuç · ' + (search.debug || ''));
    ok.arama = (search.items || []).length > 0;
  }
  end(ok.arama);

  out();
  out('Sonuç: ' + Object.keys(ok).map(function (k) { return k + ' ' + (ok[k] ? 'tamam' : 'YOK'); }).join(', '));
  var dir = path.join(ROOT, 'kayitlar');
  fs.mkdirSync(dir, { recursive: true });
  var report = path.join(dir, 'dene-' + name.replace(/\.js$/, '') + '-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '.txt');
  fs.writeFileSync(report, lines.join('\n') + '\n');
  console.log('\nRapor: ' + report);
  emit({ olay: 'bitti', sonuc: ok, rapor: report, metin: lines.join('\n'), video: previews });
  var code = Object.keys(ok).every(function (k) { return ok[k]; }) ? 0 : 1;
  process.stdout.write('', function () { process.exit(code); });
})();
