/*
 * 02 Plugin Aracı (2026-12-09): kaydedicinin ve plugin denemesinin penceresi. Menüdeki simge bunu çalıştırır.
 *
 * Yalnızca bu bilgisayarda açık bir sayfa sunar (127.0.0.1, sabit kapı 47231) ve onu uygulama penceresi olarak açar
 * (Chromium / Chrome --app, yoksa varsayılan tarayıcı). Kayıt ve deneme ayrı işlemde çalışır (kaydet.js, dene.js
 * --olaylar), sonuçları pencereye canlı gider.
 *
 * Güvenlik: sayfa her açılışta değişen bir anahtar taşır; anahtarsız istek ve başka adres adıyla gelen istek (DNS
 * rebinding) reddedilir, yani başka bir site bu sunucuyu kullanamaz. Video önizlemesi yalnızca son denemenin verdiği
 * videonun sunucularına aracılık eder (pluginin Referer / Origin / Cookie başlıklarıyla); başlıklar yalnızca bellekte.
 * Pencere kapanınca (1 dakika ses gelmezse) ve çalışan iş yoksa sunucu kendiliğinden kapanır.
 */
'use strict';
var http = require('http');
var fs = require('fs');
var path = require('path');
var crypto = require('crypto');
var cp = require('child_process');

var PORT = 47231;
var ROOT = path.join(__dirname, '..', '..');
var KAYITLAR = path.join(ROOT, 'kayitlar');
var KAYDET = path.join(ROOT, 'araclar', 'kaydedici', 'kaydet.js');
var DENE = path.join(ROOT, 'araclar', 'dene.js');
var BROWSER_AGENT = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
var TOKEN = crypto.randomBytes(24).toString('hex');
var URL_SELF = 'http://127.0.0.1:' + PORT + '/';

// ---- Olaylar (pencereye canlı) ----
var listeners = new Set();
var history = { kayit: [], dene: [] };   // pencere yeniden açılırsa son işin olayları
function broadcast(kind, obj) {
  obj.kaynak = kind;
  history[kind].push(obj);
  if (history[kind].length > 5000) history[kind].splice(0, history[kind].length - 5000);
  var line = 'data: ' + JSON.stringify(obj) + '\n\n';
  listeners.forEach(function (res) { res.write(line); });
}

// ---- İşler ----
var jobs = { kayit: null, dene: null };
function run(kind, script, args) {
  history[kind] = [];
  var child = cp.spawn(process.execPath, [script].concat(args), { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  jobs[kind] = child;
  var buf = '';
  child.stdout.on('data', function (d) {
    buf += d.toString('utf8');
    var i;
    while ((i = buf.indexOf('\n')) >= 0) {
      var line = buf.slice(0, i); buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      var obj; try { obj = JSON.parse(line); } catch (e) { continue; }
      if (kind === 'dene' && obj.olay === 'bitti') {
        setPreview(obj.video || []);
        // Pencereye başlıkların yalnızca adları gider; değerler sunucuda kalır.
        obj.video = (obj.video || []).map(function (v, n) { return { no: n, title: v.title, type: v.type, dizi: v.dizi, bolum: v.bolum, basliklar: Object.keys(v.headers || {}) }; });
      }
      broadcast(kind, obj);
    }
  });
  var err = '';
  child.stderr.on('data', function (d) { err = (err + d.toString('utf8')).slice(-4000); });
  child.on('exit', function (code) {
    jobs[kind] = null;
    broadcast(kind, { olay: 'cikti', kod: code, son: err.split('\n').filter(Boolean).slice(-6).join('\n') });
  });
}

// ---- Video önizlemesi (pluginin başlıklarıyla aracılık) ----
var preview = { streams: [], hosts: new Set() };
function setPreview(list) {
  preview.streams = list.filter(function (v) { return /^https?:\/\//i.test(v.url || ''); });
  preview.hosts = new Set();
  preview.streams.forEach(function (v) { try { preview.hosts.add(new URL(v.url).host); } catch (e) {} });
}

function proxyUrl(u, n) { return '/api/vekil?a=' + TOKEN + '&n=' + n + '&u=' + encodeURIComponent(u); }

function rewritePlaylist(text, base, n) {
  function abs(x) { try { var u = new URL(x, base); preview.hosts.add(u.host); return proxyUrl(u.href, n); } catch (e) { return x; } }
  return text.split('\n').map(function (line) {
    var t = line.trim();
    if (!t) return line;
    if (t[0] === '#') return line.replace(/URI="([^"]+)"/g, function (_, u) { return 'URI="' + abs(u) + '"'; });
    return abs(t);
  }).join('\n');
}

async function vekil(req, res, q) {
  var n = parseInt(q.get('n'), 10) || 0;
  var stream = preview.streams[n];
  var target = q.get('u');
  if (target === '__ILK__' && stream) target = stream.url;
  if (!stream || !target) return send(res, 404, 'Önizlenecek video yok');
  var u;
  try { u = new URL(target); } catch (e) { return send(res, 400, 'Adres'); }
  if (!/^https?:$/.test(u.protocol) || !preview.hosts.has(u.host)) return send(res, 403, 'Bu adres önizlemede yok');
  var headers = Object.assign({ 'User-Agent': BROWSER_AGENT }, stream.headers || {});
  if (req.headers.range) headers['Range'] = req.headers.range;
  var up;
  try { up = await fetch(u.href, { headers: headers, signal: AbortSignal.timeout(30000) }); } catch (e) { return send(res, 502, 'Video sunucusu: ' + e.message); }
  var type = up.headers.get('content-type') || '';
  var buf = Buffer.from(await up.arrayBuffer());
  var text = null;
  if (/mpegurl/i.test(type) || /\.m3u8(\?|$)/i.test(u.pathname) || buf.slice(0, 7).toString() === '#EXTM3U') {
    text = rewritePlaylist(buf.toString('utf8'), up.url || u.href, n);
    res.writeHead(up.status, { 'Content-Type': 'application/vnd.apple.mpegurl', 'Cache-Control': 'no-store' });
    return res.end(text);
  }
  var out = { 'Content-Type': type || 'application/octet-stream', 'Cache-Control': 'no-store' };
  ['content-range', 'accept-ranges'].forEach(function (h) { var v = up.headers.get(h); if (v) out[h] = v; });
  res.writeHead(up.status, out);
  res.end(buf);
}

// ---- Yardımcılar ----
function send(res, code, body, type) {
  res.writeHead(code, { 'Content-Type': type || 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}
function json(res, obj) { send(res, 200, JSON.stringify(obj), 'application/json; charset=utf-8'); }
function readBody(req) {
  return new Promise(function (ok) {
    var b = '';
    req.on('data', function (d) { b += d; if (b.length > 100000) req.destroy(); });
    req.on('end', function () { try { ok(JSON.parse(b || '{}')); } catch (e) { ok({}); } });
  });
}
function openPath(p) {
  try { cp.spawn('xdg-open', [p], { detached: true, stdio: 'ignore' }).unref(); return true; } catch (e) { return false; }
}
function insideKayitlar(p) {
  var r = path.resolve(p);
  return r === KAYITLAR || r.indexOf(KAYITLAR + path.sep) === 0;
}

function plugins() {
  var manifest = {};
  try { manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8')); } catch (e) {}
  var byFile = {};
  (manifest.scrapers || []).forEach(function (s) { byFile[s.filename] = s; });
  return fs.readdirSync(ROOT).filter(function (f) { return /\.js$/.test(f); }).map(function (f) {
    var m = byFile[f];
    return { dosya: f, ad: m ? m.name : f.replace(/\.js$/, ''), tur: m ? (m.supportedTypes || []).join(',') : 'manifestte değil' };
  }).filter(function (p) { return p.tur !== 'catalog'; })   // katalog pluginleri günlük denetimde (denetim/denetle.js)
    .sort(function (a, b) { return a.ad.localeCompare(b.ad, 'tr'); });
}

function gitStatus() {
  return new Promise(function (ok) {
    cp.execFile('git', ['-C', ROOT, 'fetch', '-q', 'origin'], { timeout: 15000 }, function () {
      cp.execFile('git', ['-C', ROOT, 'rev-list', '--count', 'HEAD..@{u}'], function (e, out) {
        ok(e ? { durum: 'bilinmiyor' } : { durum: Number(out.trim()) > 0 ? 'güncelleme var' : 'güncel', eksik: Number(out.trim()) || 0 });
      });
    });
  });
}

// ---- Pencere kapanınca program da kapanır ----
// Pencere kapanırken haber verir (/api/kapat); birkaç saniye içinde yeniden bağlanmazsa (sayfa yenilemesi değilse) süren
// kayıt düzgün bitirilir (zip yazılır), deneme durdurulur ve program kapanır. Haber gelmezse yedek: 30 sn sessizlik.
var lastPing = Date.now() + 60000;   // ilk açılışa 90 sn
var everConnected = false, closing = false;
function shutdown() {
  if (closing) return;
  closing = true;
  if (jobs.dene) jobs.dene.kill('SIGTERM');
  if (!jobs.kayit) return process.exit(0);
  jobs.kayit.on('exit', function () { process.exit(0); });
  jobs.kayit.kill('SIGINT');
  setTimeout(function () { process.exit(0); }, 30000).unref();
}
function closeIfGone(ms) {
  setTimeout(function () { if (listeners.size === 0) shutdown(); }, ms);
}
setInterval(function () {
  if (Date.now() - lastPing > 30000 && listeners.size === 0 && !jobs.kayit && !jobs.dene) shutdown();
}, 5000).unref();

// ---- Sunucu ----
var page = fs.readFileSync(path.join(__dirname, 'arayuz.html'), 'utf8');
var hlsPath = null;
try { hlsPath = require.resolve('hls.js/dist/hls.min.js', { paths: [path.join(ROOT, 'araclar', 'kaydedici')] }); } catch (e) {}

var server = http.createServer(async function (req, res) {
  // Yalnızca bu bilgisayardan ve kendi adıyla gelen istek.
  var host = String(req.headers.host || '');
  if (host !== '127.0.0.1:' + PORT && host !== 'localhost:' + PORT) return send(res, 403, 'Yasak');
  var u = new URL(req.url, URL_SELF);
  var q = u.searchParams;
  if (req.method === 'GET' && (u.pathname === '/' || u.pathname === '/index.html')) {
    return send(res, 200, page.replace('__ANAHTAR__', TOKEN), 'text/html; charset=utf-8');
  }
  if (req.method === 'GET' && u.pathname === '/hls.min.js') {
    if (!hlsPath) return send(res, 404, 'hls.js kurulu değil (araclar/kaydedici içinde npm ci)');
    return send(res, 200, fs.readFileSync(hlsPath), 'text/javascript');
  }
  var key = req.headers['x-anahtar'] || q.get('a');
  if (key !== TOKEN) return send(res, 403, 'Anahtar');

  if (u.pathname === '/api/olaylar') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'Connection': 'keep-alive' });
    res.write('retry: 2000\n\n');
    history.kayit.concat(history.dene).forEach(function (o) { res.write('data: ' + JSON.stringify(o) + '\n\n'); });
    listeners.add(res);
    everConnected = true;
    res.on('close', function () { listeners.delete(res); lastPing = Date.now(); });
    return;
  }
  if (u.pathname === '/api/vekil') return vekil(req, res, q);
  if (u.pathname === '/api/kapat') { send(res, 204, ''); closeIfGone(4000); return; }
  if (req.method !== 'POST') return send(res, 405, 'Yöntem');
  var body = await readBody(req);
  lastPing = Date.now();

  switch (u.pathname) {
    case '/api/nabiz':
      return json(res, { tamam: true, kayit: !!jobs.kayit, dene: !!jobs.dene });
    case '/api/durum':
      return json(res, { git: await gitStatus(), pluginler: plugins(), kayit: !!jobs.kayit, dene: !!jobs.dene });
    case '/api/guncelle':
      return cp.execFile('git', ['-C', ROOT, 'pull', '--ff-only', '-q'], { timeout: 60000 }, function (e, o, er) {
        json(res, e ? { tamam: false, mesaj: String(er || e.message).slice(0, 300) } : { tamam: true });
      });
    case '/api/kayit/basla': {
      if (jobs.kayit) return json(res, { tamam: false, mesaj: 'Kayıt zaten sürüyor' });
      var adres = String(body.adres || '').trim();
      if (!/^(https?:\/\/)?[^\s/]+\.[^\s]+$/i.test(adres) || adres.length > 2000) return json(res, { tamam: false, mesaj: 'Adres anlaşılamadı' });
      var args = [adres, '--olaylar'];
      if (process.env.ARAC_GORUNMEZ === '1') args.push('--gorunmez', '--sure', '12');   // yalnızca bulut denemesi için
      if (body.masaustu) args.push('--masaustu');
      run('kayit', KAYDET, args);
      return json(res, { tamam: true });
    }
    case '/api/kayit/bitir':
      if (jobs.kayit) jobs.kayit.kill('SIGINT');
      return json(res, { tamam: true });
    case '/api/kayit/istek': {
      // Kayıt bitince bir isteğin ayrıntısı (kayit.json ve cevabın başı).
      var dir = String(body.klasor || '');
      if (!insideKayitlar(dir)) return json(res, { tamam: false });
      var data;
      try { data = JSON.parse(fs.readFileSync(path.join(dir, 'kayit.json'), 'utf8')); } catch (e) { return json(res, { tamam: false, mesaj: 'Kayıt dosyası yok' }); }
      var e = (data.istekler || [])[(parseInt(body.no, 10) || 0) - 1];
      if (!e) return json(res, { tamam: false });
      var govde = null;
      if (e.govde) { try { govde = fs.readFileSync(path.join(dir, e.govde), 'utf8').slice(0, 20000); } catch (x) {} }
      return json(res, { tamam: true, istek: e, govde: govde });
    }
    case '/api/dene/basla': {
      if (jobs.dene) return json(res, { tamam: false, mesaj: 'Deneme zaten sürüyor' });
      var f = String(body.plugin || '');
      if (!plugins().some(function (p) { return p.dosya === f; })) return json(res, { tamam: false, mesaj: 'Plugin yok' });
      var a = [f, '--olaylar'];
      var dizi = String(body.dizi || '').trim();
      if (dizi) {
        if (!/^[A-Za-z0-9._~-]{1,160}$/.test(dizi)) return json(res, { tamam: false, mesaj: 'Dizi kimliği geçersiz' });
        a.push(dizi, String(Math.max(1, parseInt(body.bolum, 10) || 1)));
      }
      setPreview([]);
      run('dene', DENE, a);
      return json(res, { tamam: true });
    }
    case '/api/goster': {
      // Klasörü dosya yöneticisinde açar (yalnızca kayitlar/ altı).
      var p = String(body.yol || '');
      if (!insideKayitlar(p)) return json(res, { tamam: false });
      var target = fs.existsSync(p) && fs.statSync(p).isDirectory() ? p : path.dirname(p);
      return json(res, { tamam: openPath(target) });
    }
  }
  send(res, 404, 'Yok');
});

function openWindow() {
  var dataDir = path.join(process.env.HOME || ROOT, '.config', '02-plugin-araci');
  var tries = ['chromium', 'google-chrome-stable', 'google-chrome', 'brave'];
  (function next(i) {
    if (i >= tries.length) { openPath(URL_SELF); return; }
    var child = cp.spawn(tries[i], ['--app=' + URL_SELF, '--user-data-dir=' + dataDir, '--window-size=1320,860', '--no-first-run',
      // Pencere sınıfı: KDE görev çubuğu pencereyi menüdeki "02 Plugin Aracı" kaydıyla eşleştirsin (StartupWMClass).
      '--class=02-plugin-araci', '--name=02-plugin-araci'], { detached: true, stdio: 'ignore' });
    child.on('error', function () { next(i + 1); });
    // Pencerenin tarayıcısı kapanınca (ve sayfa bağlı değilse) program da kapanır.
    child.on('exit', function () { if (everConnected) closeIfGone(3000); });
  })(0);
}

server.on('error', function (e) {
  if (e.code === 'EADDRINUSE') { openWindow(); setTimeout(function () { process.exit(0); }, 500); return; }   // zaten açık: pencereyi aç
  console.error(e.message);
  process.exit(1);
});
server.listen(PORT, '127.0.0.1', function () {
  console.log('02 Plugin Aracı: ' + URL_SELF);
  if (process.argv.indexOf('--pencere-acma') < 0) openWindow();
});
