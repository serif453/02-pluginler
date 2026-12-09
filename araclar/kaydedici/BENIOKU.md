# Plugin kaydedici

Yeni plugin yazarken en çok vakit alan iş, videonun gerçek adresini ve o adrese nasıl gelindiğini bulmak. Bu araç siteyi
gerçek bir tarayıcıda açar. Sen bir bölüm oynatırken sayfaları ve arka plandaki bütün istekleri kaydeder. Sonunda bir
özet ve sohbete yüklenecek bir `.zip` çıkarır. Plugini bu kayda bakarak yazıyoruz.

## Pencereli program: 02 Plugin Aracı

Aşağıdaki komutları yazmadan, tek pencereden kullanmak için. İki sekmesi var:

- **Kayıt:** site adresini yaz, "Kaydı başlat"a bas. Açılan tarayıcıda bölüm aç, videoyu birkaç saniye oynat, "Bitir"e bas.
  İstekler canlı listelenir; bitince "Dikkat" kutusu (şifreli cevap, imzalı istek, DRM, ödeme alanı), video adresleri ve
  adresin nereden geldiği görünür. "Dosyayı göster" sohbete yüklenecek `.zip`'in klasörünü açar.
- **Plugin dene:** plugini seç (dizi ve bölüm boş kalabilir), "Dene"ye bas. Beş adım (süzgeçler, liste, bölümler, video,
  arama) tek tek işaretlenir; video, pluginin verdiği adres ve başlıklarla pencerede oynar. "Raporu göster" `.txt`
  raporun klasörünü açar.

Kurmak için (bir kez; Node.js ve Chromium kurulu olmalı, aşağıdaki ilk komut):

```bash
cd ~/02-pluginler && git pull && sh araclar/arac/kur.sh
```

Sonra uygulama menüsünden **02 Plugin Aracı** açılır. Pencerenin sağ üstü depoda yeni değişiklik varsa söyler, "Güncelle"
indirir. Pencere kapanınca program birkaç saniye içinde kendiliğinden kapanır; süren kayıt önce kaydedilir (zip yazılır), süren deneme durdurulur. Program yalnızca bu bilgisayardan açılır
(127.0.0.1); başka cihaz bağlanamaz.

## Kurulum (bir kez, CachyOS)

```bash
sudo pacman -S --needed nodejs npm chromium
```

Depo laptopta yoksa:

```bash
git clone https://github.com/serif453/02-pluginler ~/02-pluginler
```

```bash
cd ~/02-pluginler/araclar/kaydedici && npm ci
```

Araç önce Google Chrome'u, yoksa sistemdeki Chromium'u kullanır. İkisi de video oynatabilir. Hiçbiri yoksa Playwright'ın
kendi tarayıcısını indirmek gerekir (`npx playwright install chromium`). O tarayıcı bazı videoları oynatamaz, ama kayıt yine
çıkar.

## Kullanım

```bash
cd ~/02-pluginler && git pull && node araclar/kaydedici/kaydet.js https://site.com
```

1. Açılan pencerede bir diziye gir, bir bölüm aç, videoyu **birkaç saniye oynat**. Reklam varsa geç.
2. Pencereyi kapat (ya da terminalde Ctrl+C).
3. Terminalde yazan `.zip` dosyasını sohbete yükle.

Pencere telefon görünümünde açılır, çünkü pluginler siteye telefon tarayıcısı gibi bağlanıyor. Site telefonda farklı
görünüyorsa ya da düzgün açılmıyorsa sonuna `--masaustu` ekle.

Seçenekler: `--masaustu`, `--sure 120` (120 saniye sonra kendiliğinden biter), `--cikti <klasör>`.

## Ne kaydedilir, ne kaydedilmez

- Kaydedilenler: sayfalar, sitenin yaptığı veri istekleri ve cevapları (HTML, JSON, JavaScript, `.m3u8`, altyazı),
  istek başlıkları, yüklenmiş sayfaların ve içlerindeki çerçevelerin (oynatıcı) son hâli.
- Kaydedilmeyenler: resimler, yazı tipleri, stil dosyaları, video parçaları. Bunların yalnızca adresi listede durur.
  Tek cevap en çok 3 MB, bütün kayıt en çok 80 MB.
- Silinenler: çerezler (`Cookie`, `Set-Cookie`), `Authorization` başlığı, formlardaki şifre alanları, IP adresi ve konum
  taşıyan başlıklar (`true-client-ip`, `cf-ipcity` vb.), cevaplardaki oturum anahtarları (`accessToken`, `token` vb.).
- **Sitede giriş yapma, şifre yazma.** Kayıt sohbete yükleniyor.
- Kayıtlar deponun `kayitlar/` klasörüne yazılır. Bu klasör depoya girmez (`.gitignore`).

## Özet dosyası (`ozet.md`)

- **Dikkat:** şifreli veri cevapları, imzalı istekler, lisans / DRM adresleri, ödeme ve kilit alanları. Plugin yazılabilir
  mi sorusuna hızlı bakış.
- **Video adresleri:** bulunan her `.m3u8`, `.mpd` ve `.mp4` adresi, hangi sayfanın istediği ve istek başlıkları
  (Referer, Origin…).
- **Nereden geldi:** adres hangi cevapta geçiyor, o cevabın adresi hangi cevapta geçiyor… Sayfadan videoya giden yol.
  Hiçbir cevapta geçmiyorsa adres sayfadaki JavaScript'te parçalardan kuruluyor ya da şifreli geliyor demektir.
- Sitenin yaptığı veri istekleri, açılan sayfalar ve çerçeveler, alan adları, başarısız istekler.

## Yazılan plugini denemek (`araclar/dene.js`)

Plugin yazılınca laptopta gerçek siteye karşı denenir (uygulamadaki gibi: süzgeçler, liste, bölümler, video, arama).
Video da denetlenir: çalma listesi, anahtar ve ilk parça pluginin verdiği başlıklarla istenir.

```bash
cd ~/02-pluginler && git pull && node araclar/dene.js shortizle
```

Belirli bir dizi ve bölüm: `node araclar/dene.js shortizle <dizi-kimliği> 3`. Sonuç terminalde ve `kayitlar/dene-….txt`
dosyasında; dosyayı sohbete yükle. Çerez değerleri dosyaya yazılmaz. Kurulum gerekmez (yalnızca Node).
