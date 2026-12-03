# TikTok Scraper

CLI Node.js untuk mencari video TikTok dan mengambil detail video, termasuk URL video langsung, URL musik, cover, statistik, dan varian kualitas.

Tidak memakai browser automation dan tidak memakai layanan downloader pihak ketiga. Request ditandatangani dengan kode signing asli dari APK TikTok (`X-Argus`, `X-Gorgon`, `X-Ladon`, `X-Khronos`), dijalankan lewat `app_process64`.

## Kebutuhan

- Android arm64 (Termux, root, atau shell `adb`) dengan `/system/bin/app_process64`.
- Node.js 18 atau lebih baru.
- Tidak butuh APK TikTok terpisah; aset signer sudah ada di folder `signer/`.

Script ini tidak bisa jalan di Linux/Windows biasa karena membutuhkan runtime Android dan `app_process64`.

## Clone dan jalankan

```bash
git clone https://github.com/DedeHmdn/tiktok-scraper.git
cd tiktok-scraper

node tiktok.js search "cat" --count 20
node tiktok.js video 7693554214580096286
```

Tidak ada `npm install`; semua dependensi memakai modul bawaan Node.

## Contoh

```bash
# Cari 20 video
node tiktok.js search "funny cat" --count 20

# Search tanpa sumber musik
node tiktok.js search "cat" --count 10 --no-music

# Detail video dari ID
node tiktok.js video 7693554214580096286

# Detail video dari URL
node tiktok.js video "https://www.tiktok.com/@austin.rutland/video/7693554214580096286"

# URL pendek
node tiktok.js video "https://vt.tiktok.com/ZSxxxxxxx/"
```

Argumen pertama boleh langsung keyword atau URL/ID:

```bash
node tiktok.js "cat"
node tiktok.js 7693554214580096286
```

## Output

JSON rapi 2 spasi ditulis ke stdout. Log diagnostik ditulis ke stderr, jadi stdout aman untuk di-pipe:

```bash
node tiktok.js search "cat" --count 5 > hasil.json
```

Struktur search:

```json
{
  "ok": true,
  "platform": "tiktok",
  "kind": "search",
  "query": "cat",
  "count": 5,
  "videos": [],
  "hashtags": [],
  "music": [],
  "stats": {}
}
```

Struktur video:

```json
{
  "ok": true,
  "platform": "tiktok",
  "kind": "video",
  "requested_ids": ["7693554214580096286"],
  "count": 1,
  "videos": [
    {
      "id": "7693554214580096286",
      "desc": "...",
      "author": {},
      "statistics": {},
      "duration_ms": 17601,
      "duration_sec": 17.601,
      "hashtags": [],
      "video": {
        "direct_url": "https://...",
        "qualities": [],
        "cover": {}
      },
      "music": {
        "title": "...",
        "author": "...",
        "play_url": "https://..."
      }
    }
  ]
}
```

Field penting:

- `video.direct_url` — URL MP4 tanpa watermark.
- `video.qualities` — varian bitrate/codec/height.
- `video.cover.url` — cover format browser-friendly (JPEG/WebP bila tersedia).
- `music.play_url` — URL audio langsung.
- `statistics` — play, like, comment, share, collect, dan lainnya.

URL CDN bersifat sementara dan akan expired. Ambil ulang JSON jika URL sudah tidak bisa dipakai.

## Opsi

```text
-n, --count <n>       jumlah video (default 20)
    --hashtags <n>    maksimum sumber hashtag (default 2)
    --music <n>       maksimum sumber musik (default 1)
    --no-music        lewati musik
    --max-calls <n>   batas request untuk search (default 6)
    --compact         JSON satu baris
-h, --help            bantuan
```

Environment opsional:

```text
TT_TIMEOUT_MS         timeout request native (default 120000)
TT_SEC_DIR            folder signer (default ./signer)
TT_DEX                dex harness native (default signer/classes.dex)
TT_APK                APK signer (default signer/base.apk)
TT_WORK_DIR           folder runtime (default $TMPDIR/tiktok-signer)
TT_DEBUG=1            log URL request ke stderr
```

## Cara kerja

1. `tiktok.js` menyusun parameter request seperti aplikasi TikTok Android versi 48.0.4.
2. URL dikirim ke `app_process64` dengan harness `signer/classes.dex`.
3. Harness memuat kode signing dari `signer/base.apk` dan library native `signer/lib/`.
4. Header `X-Argus`, `X-Gorgon`, `X-Ladon`, dan `X-Khronos` dihasilkan oleh kode asli TikTok.
5. Response API dinormalisasi menjadi JSON.

Endpoint pencarian video berbasis keyword sedang diblokir Orcas oleh TikTok (response kosong). Karena itu pencarian memakai endpoint resmi yang masih bekerja:

- `challenge/search` untuk menemukan hashtag yang cocok.
- `challenge/fresh/aweme` untuk mengambil video dari hashtag.
- `music/search` dan `music/fresh/aweme` sebagai sumber tambahan.

Hasil tetap berasal dari API TikTok sendiri, bukan pihak ketiga.

## Troubleshooting

**`app_process64: not found`**

Script harus dijalankan di Android, bukan Linux desktop. Di Termux biasa, `app_process64` tidak tersedia; gunakan root atau `adb shell`.

**`429 ratelimit triggered`**

TikTok membatasi per host. Script otomatis mencoba host lain. Jika semua host kena, tunggu beberapa menit atau ganti identitas di `signer/current.env`.

**Response kosong / Orcas**

Endpoint keyword-video memang diblokir. Search memakai fallback hashtag/music. Jika hashtag juga kosong, coba keyword lain atau tunggu rate limit selesai.

**`dlopen failed`**

Pastikan file di `signer/lib/` lengkap. Script menyalinnya otomatis ke `$TMPDIR/tiktok-signer/lib` sebelum request.

**Video URL 403/expired**

URL CDN punya tanda tangan dan waktu kedaluwarsa. Jalankan ulang perintah untuk mendapatkan URL baru.

## Struktur repo

```text
tiktok.js            CLI utama
signer/base.apk      APK minimal berisi dex signing TikTok
signer/classes.dex   harness app_process64
signer/cert.der      sertifikat package TikTok
signer/lib/          library native signing (arm64-v8a)
signer/current.env   identitas perangkat terdaftar
signer/ApiFetch.java sumber harness (untuk rebuild)
```

## Catatan

Aset di `signer/` diekstrak dari TikTok Android 48.0.4 untuk keperluan interoperabilitas dan pembelajaran. Proyek ini tidak berafiliasi dengan TikTok. Gunakan sesuai hukum dan ketentuan layanan yang berlaku.
