/*
 * Küçük ZIP yazıcı (dış paket yok). Kayıt klasörünü sohbete yüklenebilecek tek dosyaya çevirir.
 */
'use strict';
var fs = require('fs');
var path = require('path');
var zlib = require('zlib');

var CRC_TABLE = (function () {
  var table = new Uint32Array(256);
  for (var n = 0; n < 256; n++) {
    var c = n;
    for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  var c = 0xffffffff;
  for (var i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function listFiles(dir, base) {
  var out = [];
  fs.readdirSync(dir, { withFileTypes: true }).forEach(function (e) {
    var full = path.join(dir, e.name);
    var rel = base ? base + '/' + e.name : e.name;
    if (e.isDirectory()) out = out.concat(listFiles(full, rel));
    else if (e.isFile()) out.push({ full: full, rel: rel });
  });
  return out;
}

// dir klasörünü, içindekiler "<klasör adı>/..." altında olacak şekilde zipPath'e yazar.
function zipDir(dir, zipPath) {
  var root = path.basename(dir);
  var parts = [];
  var central = [];
  var offset = 0;
  listFiles(dir, root).forEach(function (f) {
    var data = fs.readFileSync(f.full);
    var packed = zlib.deflateRawSync(data, { level: 9 });
    var method = 8;
    if (packed.length >= data.length) { packed = data; method = 0; }
    var name = Buffer.from(f.rel, 'utf8');
    var crc = crc32(data);
    var local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);           // UTF-8 ad
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x21, 12);            // 1980-01-01
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    parts.push(local, name, packed);
    var cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(0x0800, 8);
    cen.writeUInt16LE(method, 10);
    cen.writeUInt16LE(0, 12);
    cen.writeUInt16LE(0x21, 14);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(packed.length, 20);
    cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(name.length, 28);
    cen.writeUInt32LE(offset, 42);
    central.push(cen, name);
    offset += local.length + name.length + packed.length;
  });
  var cenSize = central.reduce(function (s, b) { return s + b.length; }, 0);
  var end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(central.length / 2, 8);
  end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(cenSize, 12);
  end.writeUInt32LE(offset, 16);
  fs.writeFileSync(zipPath, Buffer.concat(parts.concat(central, [end])));
}

module.exports = { zipDir: zipDir };
