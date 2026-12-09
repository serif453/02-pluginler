/*
 * Plugin kaydedici (2026-12-09). Siteyi gerçek bir tarayıcıda açar; sen bir diziye girip bir bölümü oynatırken sayfaları ve
 * arka plandaki bütün istekleri kaydeder. Sonunda bir özet (video adresleri ve oraya giden yol) ve sohbete yüklenecek bir
 * .zip çıkarır. Plugini bu kayda bakarak yazıyoruz.
 *
 * Çalıştırma:  node araclar/kaydedici/kaydet.js https://site.com
 * Seçenekler:  --masaustu        telefon yerine masaüstü tarayıcısı gibi görün (varsayılan: telefon, pluginler gibi)
 *              --cikti <klasör>  kaydın yazılacağı yer (varsayılan: depo kökünde kayitlar/)
 *              --sure <saniye>   bu kadar saniye sonra kendiliğinden bitir
 *              --gorunmez        pencere açmadan (yalnızca deneme için)
 *              --olaylar         her olayı stdout'a JSON satırı olarak yazar (02 Plugin Aracı penceresi için)
 *
 * Bitirmek: tarayıcı penceresini kapat ya da terminalde Ctrl+C.
 * Kayıttan çerezler, Authorization başlığı ve formlardaki şifre alanları silinir. Kayıt klasörü depoya girmez (.gitignore).
 */
'use strict';
var fs = require('fs');
var path = require('path');
var zipDir = require('./zip').zipDir;

var MOBIL_UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
var GOVDE_SINIR = 3 * 1024 * 1024;      // tek cevap en çok 3 MB kaydedilir
var TOPLAM_SINIR = 80 * 1024 * 1024;    // bütün kayıt en çok 80 MB
var GONDERILEN_SINIR = 20000;           // POST gövdesinin kaydedilen kısmı

// ---- Seçenekler ----
var args = process.argv.slice(2);
var opts = { masaustu: false, cikti: null, sure: 0, gorunmez: false, olaylar: false, adres: null };
for (var i = 0; i < args.length; i++) {
  var a = args[i];
  if (a === '--masaustu') opts.masaustu = true;
  else if (a === '--gorunmez') opts.gorunmez = true;
  else if (a === '--olaylar') opts.olaylar = true;
  else if (a === '--cikti') opts.cikti = args[++i];
  else if (a === '--sure') opts.sure = Number(args[++i]) || 0;
  else if (!a.startsWith('--') && !opts.adres) opts.adres = a;
  else { console.error('Bilinmeyen seçenek: ' + a); process.exit(2); }
}
// Pencere (araclar/arac) olayları stdout'tan JSON satırı olarak okur; insan için yazılanlar o zaman stderr'e gider.
function emit(obj) { if (opts.olaylar) process.stdout.write(JSON.stringify(obj) + '\n'); }
if (opts.olaylar) console.log = function () { process.stderr.write(Array.prototype.join.call(arguments, ' ') + '\n'); };
if (!opts.adres) {
  console.error('Kullanım: node araclar/kaydedici/kaydet.js https://site.com [--masaustu] [--sure 120]');
  process.exit(2);
}
if (!/^https?:\/\//i.test(opts.adres)) opts.adres = 'https://' + opts.adres;
var startUrl;
try { startUrl = new URL(opts.adres); } catch (e) { console.error('Adres anlaşılamadı: ' + opts.adres); process.exit(2); }

function stamp(d) {
  function p(n) { return String(n).padStart(2, '0'); }
  return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
}
var startedAt = new Date();
var outRoot = opts.cikti ? path.resolve(opts.cikti) : path.join(__dirname, '..', '..', 'kayitlar');
var outDir = path.join(outRoot, startUrl.hostname.replace(/^www\./, '').replace(/[^a-z0-9.-]/gi, '_') + '-' + stamp(startedAt));
fs.mkdirSync(path.join(outDir, 'govdeler'), { recursive: true });
fs.mkdirSync(path.join(outDir, 'sayfalar'), { recursive: true });

// ---- Gizli bilgileri silme ----
var HIDDEN_REQ = ['cookie', 'authorization', 'proxy-authorization'];
var HIDDEN_RES = ['set-cookie'];
// IP adresi ve konum taşıyan başlıklar (ör. ağdaki bir Cloudflare katmanının eklediği true-client-ip, cf-ipcity) hiç yazılmaz.
var PRIVATE_HEADER = /^(true-client-ip|x-forwarded-for|x-real-ip|forwarded|x-client-ip|cf-connecting-ip(v6)?|cf-ip[a-z-]*|cf-region[a-z-]*|cf-postal-code|cf-metro-code|cf-timezone|x-geo[a-z-]*)$/i;
function cleanHeaders(h, hidden) {
  var out = {};
  Object.keys(h || {}).forEach(function (k) {
    if (PRIVATE_HEADER.test(k)) return;
    out[k] = hidden.indexOf(k.toLowerCase()) >= 0 ? '[silindi]' : h[k];
  });
  return out;
}
// Cevaplardaki oturum anahtarları (ör. misafir girişinin accessToken'ı) yazılmaz; yalnızca alanın varlığı kalır.
var TOKEN_FIELD = /("(?:[a-z]*_?)?(?:token|access_?token|refresh_?token|id_?token|session_?id|sessionid|secret|password)"\s*:\s*)"(?:[^"\\]|\\.)*"/gi;
// Karakter takımı yazmayan metin cevaplarını (ör. Next.js text/x-component) tarayıcı Windows-1252 sanıp çözüyor; UTF-8'e geri çevirir.
var CP1252 = { 0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88,
  0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94,
  0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F };
function fixCharset(body, contentType) {
  if (/charset=/i.test(contentType || '')) return body;
  var s = body.toString('utf8');
  if (!/[\u00C2-\u00F4][\u0080-\u00BF\u0152-\u2122]/.test(s)) return body;
  var bytes = new Uint8Array(s.length);
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c <= 0xFF) bytes[i] = c;
    else if (CP1252[c]) bytes[i] = CP1252[c];
    else return body;   // gerçek UTF-8 karakter var: dokunma
  }
  var fixed = Buffer.from(bytes);
  return fixed.toString('utf8').indexOf('\uFFFD') < 0 ? fixed : body;
}

function cleanBody(kind, body) {
  if (kind !== 'json' && kind !== 'html' && kind !== 'txt' && kind !== 'js') return body;
  var text = body.toString('utf8');
  var cleaned = text.replace(TOKEN_FIELD, '$1"[silindi]"');
  return cleaned === text ? body : Buffer.from(cleaned, 'utf8');
}
var SECRET_KEY = '(?:pass|sifre|şifre|parola|pwd|password)';
function cleanPost(s) {
  if (!s) return s;
  s = s.replace(new RegExp('((?:^|&)[^=&]*' + SECRET_KEY + '[^=&]*=)[^&]*', 'gi'), '$1[silindi]');
  s = s.replace(new RegExp('("[^"]*' + SECRET_KEY + '[^"]*"\\s*:\\s*)"(?:[^"\\\\]|\\\\.)*"', 'gi'), '$1"[silindi]"');
  if (s.length > GONDERILEN_SINIR) s = s.slice(0, GONDERILEN_SINIR) + '…[kısaltıldı]';
  return s;
}

// ---- Tür ayırma ----
function urlPath(u) { try { return new URL(u).pathname; } catch (e) { return u; } }
function isPlaylist(url, type) {
  return /\.(m3u8|mpd)$/i.test(urlPath(url)) || /mpegurl|dash\+xml/i.test(type || '');
}
function isVideoFile(url, type) {
  return /\.(mp4|webm|mkv|mov|m4v)$/i.test(urlPath(url)) || /^video\/(?!mp2t)/i.test(type || '');
}
function isSegment(url, type) {
  return /\.(ts|m4s|m4a|aac|cmfv|cmfa)$/i.test(urlPath(url)) || /^video\/mp2t/i.test(type || '');
}
function bodyKind(url, type) {
  var p = urlPath(url);
  if (isPlaylist(url, type)) return /mpd$|dash/i.test(p + type) ? 'mpd' : 'm3u8';
  if (/\.vtt$/i.test(p) || /text\/vtt/i.test(type)) return 'vtt';
  if (/\.srt$/i.test(p) || /subrip/i.test(type)) return 'srt';
  if (/html/i.test(type)) return 'html';
  if (/json/i.test(type)) return 'json';
  if (/javascript|ecmascript/i.test(type) || /\.m?js$/i.test(p)) return 'js';
  if (/xml/i.test(type)) return 'xml';
  if (/^text\/css/i.test(type) || /\.css$/i.test(p)) return 'css';
  if (/^text\//i.test(type)) return 'txt';
  return null;
}

// ---- Kayıt ----
var entries = [];
var byRequest = new WeakMap();
var pending = [];
var savedBytes = 0;
var pageNo = new WeakMap();
var pageCount = 0;
var openPages = 0;
var snapshots = [];      // { dosya, adres, sayfa, cerceve }
var snapshotNo = 0;
var finished = false;
var t0 = Date.now();

function onRequest(req) {
  var frameUrl = '';
  var page = null;
  var mainFrame = null;
  try {
    var fr = req.frame();
    frameUrl = fr.url();
    page = fr.page();
    mainFrame = fr === page.mainFrame();
  } catch (e) { /* işçi isteği */ }
  var e = {
    no: entries.length + 1,
    zaman: ((Date.now() - t0) / 1000).toFixed(1),
    yontem: req.method(),
    adres: req.url(),
    tur: req.resourceType(),
    sayfa: page && pageNo.has(page) ? pageNo.get(page) : null,
    cerceve: frameUrl,
    anaCerceve: mainFrame,
    yonlendiren: null,
    istekBasliklari: cleanHeaders(req.headers(), HIDDEN_REQ),
    gonderilen: cleanPost(req.postData()),
    durum: null,
    cevapBasliklari: null,
    icerikTuru: null,
    govde: null,
    govdeNotu: null,
    boyut: null,
    hata: null
  };
  var prev = req.redirectedFrom();
  if (prev && byRequest.has(prev)) e.yonlendiren = byRequest.get(prev).no;
  byRequest.set(req, e);
  entries.push(e);
  // Tam başlıklar (tarayıcının kendi eklediği Referer, Origin vb. dahil) sonradan gelir.
  pending.push(req.allHeaders().then(function (h) { e.istekBasliklari = cleanHeaders(h, HIDDEN_REQ); }, function () {}));
}

// Pencerede gösterilen tür adı.
function label(e) {
  var type = e.icerikTuru || '';
  if (isPlaylist(e.adres, type) || isVideoFile(e.adres, type)) return 'video';
  if (isSegment(e.adres, type)) return 'parça';
  if (/\.(vtt|srt)$/i.test(urlPath(e.adres)) || /vtt|subrip/i.test(type)) return 'altyazı';
  return { document: 'sayfa', xhr: 'veri', fetch: 'veri', script: 'betik', image: 'resim', media: 'medya', stylesheet: 'stil',
    font: 'yazı tipi', websocket: 'websocket' }[e.tur] || 'diğer';
}

function emitEntry(e) {
  emit({ olay: 'istek', no: e.no, tur: label(e), durum: e.durum, hata: e.hata, adres: e.adres, yontem: e.yontem, zaman: e.zaman });
}

function onResponse(res) {
  var e = byRequest.get(res.request());
  if (!e) return;
  e.durum = res.status();
  pending.push((async function () {
    var h = {};
    try { h = await res.allHeaders(); } catch (err) { h = res.headers(); }
    e.cevapBasliklari = cleanHeaders(h, HIDDEN_RES);
    var type = (h['content-type'] || '').split(';')[0].trim();
    e.icerikTuru = type;
    emitEntry(e);
    if (e.durum >= 300 && e.durum < 400) { e.govdeNotu = 'yönlendirme'; return; }
    var kind = bodyKind(e.adres, type);
    if (isSegment(e.adres, type) || isVideoFile(e.adres, type)) { e.govdeNotu = 'video parçası, kaydedilmedi'; return; }
    if (!kind) { e.govdeNotu = type ? 'kaydedilmedi (' + type + ')' : 'kaydedilmedi'; return; }
    if (kind === 'css') { e.govdeNotu = 'stil dosyası, kaydedilmedi'; return; }
    var len = Number(h['content-length'] || 0);
    if (len > GOVDE_SINIR) { e.govdeNotu = 'çok büyük (' + (len / 1048576).toFixed(1) + ' MB), kaydedilmedi'; return; }
    var body;
    try { body = await res.body(); } catch (err) { e.govdeNotu = 'alınamadı'; return; }
    e.boyut = body.length;
    if (body.length > GOVDE_SINIR) { e.govdeNotu = 'çok büyük (' + (body.length / 1048576).toFixed(1) + ' MB), kaydedilmedi'; return; }
    if (savedBytes + body.length > TOPLAM_SINIR) { e.govdeNotu = 'kayıt sınırı doldu, kaydedilmedi'; return; }
    savedBytes += body.length;
    var file = 'govdeler/' + String(e.no).padStart(4, '0') + '.' + kind;
    fs.writeFileSync(path.join(outDir, file), cleanBody(kind, fixCharset(body, h['content-type'])));
    e.govde = file;
  })().catch(function () {}));
}

function onFailed(req) {
  var e = byRequest.get(req);
  if (!e) return;
  var f = req.failure();
  e.hata = (f && f.errorText) || 'başarısız';
  emitEntry(e);
}

// Sayfa yüklenince görünen hâlini (JavaScript'in kurduğu hâliyle) ve içindeki çerçeveleri kaydeder.
async function snapshot(page, why) {
  if (finished) return;
  var frames;
  try { frames = page.frames(); } catch (e) { return; }
  for (var f of frames) {
    var url = f.url();
    if (!/^https?:/i.test(url)) continue;
    var html;
    try { html = await f.content(); } catch (e) { continue; }
    if (savedBytes + html.length > TOPLAM_SINIR) return;
    savedBytes += html.length;
    snapshotNo++;
    var host = '';
    try { host = new URL(url).hostname.replace(/[^a-z0-9.-]/gi, '_'); } catch (e) { /* boş */ }
    var file = 'sayfalar/' + String(snapshotNo).padStart(3, '0') + '-' + host + '.html';
    var head = '<!-- adres: ' + url.replace(/--/g, '%2D%2D') + ' | sayfa ' + pageNo.get(page) +
      (f === page.mainFrame() ? '' : ' (çerçeve)') + ' | ' + why + ' -->\n';
    fs.writeFileSync(path.join(outDir, file), head + html);
    snapshots.push({ dosya: file, adres: url, sayfa: pageNo.get(page), cerceve: f !== page.mainFrame() });
  }
}

function attachPage(page) {
  pageCount++;
  openPages++;
  pageNo.set(page, pageCount);
  console.log('  [sayfa ' + pageCount + '] açıldı');
  var timer = null;
  page.on('load', function () {
    clearTimeout(timer);
    // Sayfanın kendi betikleri listeyi doldursun diye biraz beklenir.
    timer = setTimeout(function () { pending.push(snapshot(page, 'yüklendi').catch(function () {})); }, 2500);
  });
  page.on('framenavigated', function (f) {
    if (f === page.mainFrame()) console.log('  [sayfa ' + pageNo.get(page) + '] ' + shorten(f.url(), 110));
  });
  page.on('close', function () {
    clearTimeout(timer);
    openPages--;
    if (openPages <= 0) finish('pencere kapatıldı');
  });
}

function shorten(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

// ---- Video adresinin nereden geldiğini bulma ----
var textCache = {};
function bodyText(file) {
  if (!(file in textCache)) {
    try { textCache[file] = fs.readFileSync(path.join(outDir, file), 'utf8'); } catch (e) { textCache[file] = ''; }
  }
  return textCache[file];
}

function needles(url) {
  var out = [];
  var u;
  try { u = new URL(url); } catch (e) { return [{ ad: 'tam adres', s: url }]; }
  function add(ad, s) { if (s && s.length >= 8 && !out.some(function (n) { return n.s === s; })) out.push({ ad: ad, s: s }); }
  add('tam adres', url);
  add('tam adres (kaçışlı)', url.replace(/\//g, '\\/'));
  add('tam adres (&amp;)', url.replace(/&/g, '&amp;'));
  add('sorgusuz adres', u.origin + u.pathname);
  add('sorgusuz adres (kaçışlı)', (u.origin + u.pathname).replace(/\//g, '\\/'));
  // Sayfalar adresi çoğu zaman sitenin adı olmadan yazar ("/api/bolum?id=7").
  add('yol', u.pathname + u.search);
  add('yol (kaçışlı)', (u.pathname + u.search).replace(/\//g, '\\/'));
  if (u.search) add('sorgusuz yol', u.pathname);
  var segs = u.pathname.split('/').filter(Boolean);
  var last = segs[segs.length - 1] || '';
  var generic = /^(index|master|playlist|video|manifest|chunklist|prog_index|stream|main|mono|media)[^/]*\.(m3u8|mpd|mp4)$/i;
  if (!generic.test(last)) add('dosya adı', last);
  // Adresteki uzun kimlikler (ör. /hls/8f3a9c.../): çoğu zaman bir API cevabından gelir.
  segs.forEach(function (s) { if (s.length >= 12 && /\d/.test(s) && /^[\w-]+$/.test(s)) add('adresteki kimlik', s); });
  return out;
}

// beforeNo'dan önceki kayıtlı cevaplarda ve sayfa görüntülerinde url'yi arar.
function findSources(url, beforeNo) {
  var hits = [];
  var ns = needles(url);
  entries.forEach(function (e) {
    if (!e.govde || e.no >= beforeNo || e.adres === url) return;
    var text = bodyText(e.govde);
    for (var n of ns) {
      var at = text.indexOf(n.s);
      if (at >= 0) {
        hits.push({ no: e.no, adres: e.adres, tur: e.tur, dosya: e.govde, eslesen: n.ad, kesit: excerpt(text, at, n.s.length) });
        break;
      }
    }
  });
  return hits;
}

function findInSnapshots(url) {
  var hits = [];
  var ns = needles(url);
  snapshots.forEach(function (s) {
    var text = bodyText(s.dosya);
    for (var n of ns) {
      var at = text.indexOf(n.s);
      if (at >= 0) { hits.push({ dosya: s.dosya, adres: s.adres, eslesen: n.ad, kesit: excerpt(text, at, n.s.length) }); break; }
    }
  });
  return hits;
}

function excerpt(text, at, len) {
  var a = Math.max(0, at - 120);
  var b = Math.min(text.length, at + len + 120);
  return (a > 0 ? '…' : '') + text.slice(a, b).replace(/\s+/g, ' ') + (b < text.length ? '…' : '');
}

// En olası yol: her adımda adresi geçen en son (en yakın) cevaba gider; en çok 5 adım.
function traceChain(entry) {
  var chain = [];
  var seen = {};
  var cur = entry;
  for (var step = 0; step < 5; step++) {
    var hits = findSources(cur.adres, cur.no).filter(function (h) { return !seen[h.no]; });
    if (!hits.length) break;
    var strong = hits.filter(function (h) { return /^tam adres|^sorgusuz|^yol/.test(h.eslesen); });
    var pick = (strong.length ? strong : hits)[(strong.length ? strong : hits).length - 1];
    seen[pick.no] = true;
    chain.push(pick);
    cur = entries[pick.no - 1];
  }
  return chain;
}

// Plugin yazılabilir mi kararını hızlandıran işaretler: şifreli API, imzalı istek, lisans / DRM, ödeme.
function warnings() {
  var out = [];
  var api = entries.filter(function (e) { return (e.tur === 'xhr' || e.tur === 'fetch') && e.govde; });
  var opaque = api.filter(function (e) {
    if (!/json|text\/plain/i.test(e.icerikTuru || '')) return false;
    var t = bodyText(e.govde).trim();
    return t.length >= 64 && /^[A-Za-z0-9+\/=\s]+$/.test(t);
  });
  if (opaque.length) {
    out.push('Veri cevaplarının ' + opaque.length + ' tanesi okunur JSON değil, şifreli ya da kodlanmış görünüyor (ör. istek ' +
      opaque.slice(0, 5).map(function (e) { return e.no; }).join(', ') + '). Sayfa bunları kendi JavaScript\'iyle çözüyor.');
  }
  var signed = {};
  entries.forEach(function (e) {
    Object.keys(e.istekBasliklari || {}).forEach(function (k) {
      if (/^x-(signature|sign|sig|hmac|nonce)$|^x-.*-sign(ature)?$/i.test(k)) signed[k] = (signed[k] || 0) + 1;
    });
  });
  var sk = Object.keys(signed);
  if (sk.length) out.push('İstekler imzalı: ' + sk.map(function (k) { return '`' + k + '` (' + signed[k] + ' istek)'; }).join(', ') + '. İmzayı sayfadaki bir anahtar üretiyor.');
  var drm = entries.filter(function (e) { return /widevine|playready|fairplay|\bdrm\b|\/licen[cs]e/i.test(urlPath(e.adres)); });
  if (drm.length) out.push('Lisans / DRM adresi istendi: ' + drm.slice(0, 3).map(function (e) { return '`' + shorten(e.adres, 100) + '`'; }).join(', ') + '. Oynatıcı lisansı da olabilir, DRM de: video listelerinde `#EXT-X-KEY` var mı bakılmalı.');
  var keyed = entries.filter(function (e) { return e.govde && /m3u8$/.test(e.govde) && /#EXT-X-KEY:(?!METHOD=NONE)/.test(bodyText(e.govde)); });
  if (keyed.length) {
    var methods = {};
    keyed.forEach(function (e) { (bodyText(e.govde).match(/#EXT-X-KEY:METHOD=([A-Z0-9-]+)/g) || []).forEach(function (m) { methods[m.split('=')[1]] = true; }); });
    var only128 = Object.keys(methods).every(function (m) { return m === 'AES-128' || m === 'NONE'; });
    out.push('Video listesinde şifreleme anahtarı var (`#EXT-X-KEY` ' + Object.keys(methods).join(', ') + ', istek ' + keyed.map(function (e) { return e.no; }).join(', ') + '). ' +
      (only128 ? 'Standart HLS AES-128: anahtar listede açık adresle veriliyor, oynatıcı kendisi alır; engel değil.'
               : 'AES-128 dışında bir yöntem: DRM ya da özel şifreleme olabilir, bakılmalı.'));
  }
  var pay = 0;
  entries.forEach(function (e) {
    if (!e.govde || !/js|json|html|txt/.test(e.govde)) return;
    var m = bodyText(e.govde).match(/\b(?:isPayUnlock|needPay|isVip|vipOnly|unlockEpisode\w*|coinPrice|payCoin\w*|isCharge\w*|chargeEpisode\w*)\b/g);
    if (m) pay += m.length;
  });
  if (pay) out.push('Sitenin kodunda ödeme / kilit alanları geçiyor (' + pay + ' kez: jeton, VIP, bölüm kilidi). Bölümlerin bir kısmı ücretli olabilir.');
  return out;
}

// ---- Özet ----
function writeSummary(reason) {
  var lines = [];
  function L(s) { lines.push(s === undefined ? '' : s); }
  var dur = ((Date.now() - t0) / 1000).toFixed(0);
  L('# Kayıt: ' + startUrl.hostname);
  L();
  L('- Başlangıç adresi: ' + startUrl.href);
  L('- Tarih: ' + startedAt.toISOString());
  L('- Tarayıcı: ' + browserName + ', ' + (opts.masaustu ? 'masaüstü görünümü' : 'telefon görünümü (pluginlerin kullandığı tarayıcı adıyla)'));
  L('- Süre: ' + dur + ' sn, bitiş: ' + reason);
  L('- İstek: ' + entries.length + ', kaydedilen cevap: ' + entries.filter(function (e) { return e.govde; }).length +
    ', sayfa görüntüsü: ' + snapshots.length + ', toplam ' + (savedBytes / 1048576).toFixed(1) + ' MB');
  L('- Ayrıntı: `kayit.json` (her istek), `govdeler/` (cevaplar, dosya adı = istek no), `sayfalar/` (yüklenmiş sayfalar ve çerçeveler)');
  L();

  var videos = [];
  var seenUrl = {};
  entries.forEach(function (e) {
    var type = e.icerikTuru || '';
    if (!(isPlaylist(e.adres, type) || isVideoFile(e.adres, type))) return;
    var key = e.adres.split('#')[0];
    if (seenUrl[key]) return;
    seenUrl[key] = true;
    videos.push(e);
  });
  // Sitenin kendi videoları önce, reklamlarınki sonra (açılır pencerelerdeki reklam videoları listeyi dolduruyordu).
  var siteRoot = startUrl.hostname.replace(/^www\./, '').split('.').slice(-2).join('.');
  function own(e) { try { var hn = new URL(e.adres).hostname; return hn === siteRoot || hn.slice(-siteRoot.length - 1) === '.' + siteRoot; } catch (x) { return false; } }
  videos.sort(function (a, b) { return Number(own(b)) - Number(own(a)) || a.no - b.no; });
  var segCount = entries.filter(function (e) { return isSegment(e.adres, e.icerikTuru); }).length;

  var warn = warnings();
  var videoList = [];
  if (warn.length) {
    L('## Dikkat');
    L();
    warn.forEach(function (w) { L('- ' + w); });
    L();
  }

  L('## Video adresleri');
  L();
  if (!videos.length) {
    L('Video adresi görülmedi' + (segCount ? ' (ama ' + segCount + ' video parçası istendi; çalma listesi başka adla gelmiş olabilir, `kayit.json`da `tur: media` olanlara bak)' : '') + '.');
    L('Bölümü açıp videoyu birkaç saniye oynattın mı? Video bir reklamın arkasındaysa reklamı geçmek gerekebilir.');
    L();
  }
  videos.forEach(function (v, idx) {
    var type = v.icerikTuru || '';
    var kind = isPlaylist(v.adres, type) ? (/mpd|dash/i.test(urlPath(v.adres) + type) ? 'DASH (.mpd)' : 'HLS (.m3u8)') : 'tek dosya (' + (type || urlPath(v.adres).split('.').pop()) + ')';
    L('### ' + (idx + 1) + '. ' + kind + ', istek ' + v.no);
    L();
    L('- Adres: `' + v.adres + '`');
    L('- Durum: ' + (v.durum || '-') + (v.hata ? ' (hata: ' + v.hata + ')' : '') + ', ' + v.zaman + '. saniye');
    if (v.cerceve) L('- İsteyen sayfa / çerçeve: `' + v.cerceve + '`');
    var h = v.istekBasliklari || {};
    var important = ['referer', 'origin', 'user-agent', 'authorization', 'cookie', 'range'].concat(
      Object.keys(h).filter(function (k) { return /^x-/i.test(k); }));
    important.forEach(function (k) {
      var key = Object.keys(h).find(function (x) { return x.toLowerCase() === k.toLowerCase(); });
      if (key) L('- İstek başlığı `' + key + '`: `' + shorten(h[key], 200) + '`');
    });
    if (v.yonlendiren) L('- Şu isteğin yönlendirmesiyle geldi: ' + v.yonlendiren + ' (`' + shorten(entries[v.yonlendiren - 1].adres, 150) + '`)');
    L();
    var chain = traceChain(v);
    videoList.push({ no: v.no, adres: v.adres, tur: kind, zincir: chain.map(function (c) { return { no: c.no, adres: c.adres, tur: c.tur, eslesen: c.eslesen }; }) });
    if (chain.length) {
      L('**Nereden geldi** (her adımda bir önceki adres hangi cevapta geçiyor):');
      L();
      chain.forEach(function (c, k) {
        L((k + 1) + '. İstek ' + c.no + ' (' + c.tur + ', ' + c.eslesen + ' geçiyor) `' + shorten(c.adres, 160) + '`, cevap `' + c.dosya + '`');
        L('   > ' + shorten(c.kesit, 300).replace(/`/g, "'"));
      });
    } else {
      L('**Nereden geldi:** önceki cevapların hiçbirinde geçmiyor. Adres büyük ihtimalle sayfadaki JavaScript\'te parçalardan kuruluyor ya da şifreli geliyor.');
    }
    var snap = findInSnapshots(v.adres);
    if (snap.length) {
      L();
      L('Yüklenmiş sayfalarda da geçiyor: ' + snap.slice(0, 5).map(function (s) { return '`' + s.dosya + '` (' + s.eslesen + ')'; }).join(', '));
    }
    L();
  });
  if (segCount) { L('Video parçası (.ts / .m4s) isteği: ' + segCount + ' (gövdeleri kaydedilmedi).'); L(); }

  L('## Sayfanın yaptığı veri istekleri (xhr / fetch)');
  L();
  var api = entries.filter(function (e) { return e.tur === 'xhr' || e.tur === 'fetch'; });
  if (!api.length) L('Yok.');
  api.slice(0, 150).forEach(function (e) {
    L('- ' + e.no + '. `' + e.yontem + ' ' + shorten(e.adres, 160) + '` → ' + (e.durum || e.hata || '-') +
      (e.icerikTuru ? ', ' + e.icerikTuru : '') + (e.govde ? ', `' + e.govde + '`' : e.govdeNotu ? ', ' + e.govdeNotu : ''));
  });
  if (api.length > 150) L('- … ' + (api.length - 150) + ' istek daha (`kayit.json`)');
  L();

  L('## Açılan sayfalar ve çerçeveler (document)');
  L();
  entries.filter(function (e) { return e.tur === 'document'; }).forEach(function (e) {
    L('- ' + e.no + '. ' + (e.sayfa ? 'sayfa ' + e.sayfa + ', ' : '') + (e.anaCerceve === false ? 'çerçeve, ' : '') +
      '`' + shorten(e.adres, 160) + '` → ' + (e.durum || e.hata || '-') + (e.govde ? ', `' + e.govde + '`' : ''));
  });
  L();

  L('## Alan adları');
  L();
  var hosts = {};
  entries.forEach(function (e) { try { var hn = new URL(e.adres).hostname; if (!hn) return; hosts[hn] = (hosts[hn] || 0) + 1; } catch (x) { /* data: vb. */ } });
  Object.keys(hosts).sort(function (a, b) { return hosts[b] - hosts[a]; }).forEach(function (hn) { L('- ' + hn + ': ' + hosts[hn]); });
  L();
  var failed = entries.filter(function (e) { return e.hata; });
  if (failed.length) {
    L('## Başarısız istekler: ' + failed.length);
    L();
    failed.slice(0, 40).forEach(function (e) { L('- ' + e.no + '. `' + shorten(e.adres, 140) + '`: ' + e.hata); });
    L();
  }
  fs.writeFileSync(path.join(outDir, 'ozet.md'), lines.join('\n'));
  return { videos: videos.length, segments: segCount, warn: warn, videoList: videoList, text: lines.join('\n') };
}

// ---- Başlatma ve bitirme ----
var browser = null;
var browserName = '';

async function launch() {
  var headless = opts.gorunmez;
  var tries = [
    { ad: 'Google Chrome', o: { channel: 'chrome' } },
    { ad: 'sistemdeki Chromium', o: { executablePath: '/usr/bin/chromium' }, varMi: '/usr/bin/chromium' },
    { ad: 'Playwright Chromium', o: {} }
  ];
  var lastErr = null;
  for (var t of tries) {
    if (t.varMi && !fs.existsSync(t.varMi)) continue;
    try {
      browser = await require('playwright').chromium.launch(Object.assign({ headless: headless, handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false }, t.o));   // Bitir/Ctrl+C: önce kayıt yazılsın (Playwright kendisi kapatmasın)
      browserName = t.ad;
      return;
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

async function finish(reason) {
  if (finished) return;
  finished = true;
  console.log('\nBitiriliyor (' + reason + '), cevaplar yazılıyor…');
  var wait = Promise.allSettled(pending.slice());
  await Promise.race([wait, new Promise(function (r) { setTimeout(r, 15000); })]);
  if (browser) { try { await browser.close(); } catch (e) { /* zaten kapalı */ } }
  fs.writeFileSync(path.join(outDir, 'kayit.json'), JSON.stringify({
    site: startUrl.href, tarih: startedAt.toISOString(), tarayici: browserName, gorunum: opts.masaustu ? 'masaustu' : 'telefon',
    istekler: entries, sayfaGoruntuleri: snapshots
  }, null, 1));
  var s = writeSummary(reason);
  var zipPath = outDir + '.zip';
  zipDir(outDir, zipPath);
  var zipMb = (fs.statSync(zipPath).size / 1048576).toFixed(1);
  console.log('');
  console.log('Bitti. ' + entries.length + ' istek, ' + s.videos + ' video adresi' + (s.segments ? ', ' + s.segments + ' video parçası' : '') + '.');
  console.log('Özet:   ' + path.join(outDir, 'ozet.md'));
  console.log('Sohbete yüklenecek dosya (' + zipMb + ' MB):');
  console.log('        ' + zipPath);
  if (!s.videos) console.log('Uyarı: video adresi görülmedi. Bölümü açıp videoyu birkaç saniye oynattığından emin ol.');
  emit({ olay: 'bitti', klasor: outDir, zip: zipPath, zipMb: Number(zipMb), istek: entries.length,
    cevap: entries.filter(function (e) { return e.govde; }).length, mb: Number((savedBytes / 1048576).toFixed(1)),
    dikkat: s.warn, videolar: s.videoList, parca: s.segments, ozet: s.text });
  // stdout boşalmadan çıkılmasın (borudaki son satır kaybolmasın).
  process.stdout.write('', function () { process.exit(0); });
}

(async function main() {
  try {
    await launch();
  } catch (e) {
    console.error('Tarayıcı açılamadı. Kurulum adımlarını yaptın mı? (araclar/kaydedici/BENIOKU.md)\n' + e.message.split('\n')[0]);
    emit({ olay: 'hata', mesaj: 'Tarayıcı açılamadı: ' + e.message.split('\n')[0] });
    process.exit(1);
  }
  var ctxOpts = { locale: 'tr-TR', timezoneId: 'Europe/Istanbul' };
  if (!opts.masaustu) {
    Object.assign(ctxOpts, { userAgent: MOBIL_UA, viewport: { width: 412, height: 860 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  }
  var context = await browser.newContext(ctxOpts);
  context.on('request', onRequest);
  context.on('response', onResponse);
  context.on('requestfailed', onFailed);
  context.on('page', attachPage);
  browser.on('disconnected', function () { finish('tarayıcı kapandı'); });
  process.on('SIGINT', function () {
    if (finished) process.exit(1);   // ikinci Ctrl+C: beklemeden çık
    finish('Ctrl+C');
  });
  if (opts.sure > 0) setTimeout(function () { finish(opts.sure + ' sn doldu'); }, opts.sure * 1000);

  emit({ olay: 'basladi', adres: startUrl.href, tarayici: browserName, gorunum: opts.masaustu ? 'masaustu' : 'telefon' });
  console.log('Kayıt başladı: ' + startUrl.href + ' (' + browserName + ', ' + (opts.masaustu ? 'masaüstü' : 'telefon') + ' görünümü)');
  console.log('Bir diziye gir, bir bölüm aç, videoyu birkaç saniye oynat. Bitince pencereyi kapat (ya da burada Ctrl+C).');
  console.log('Giriş yapma ve şifre yazma: kayıt sohbete yüklenecek.\n');
  var page = await context.newPage();
  try {
    await page.goto(startUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
  } catch (e) {
    console.log('  Uyarı: ilk sayfa tam açılmadı (' + e.message.split('\n')[0] + '). Pencerede devam edebilirsin.');
  }
})();
