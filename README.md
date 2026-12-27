# Ruang Bajet

Dashboard kewangan peribadi (HTML/CSS/JS tulen, tiada build step). Dihoskan di GitHub Pages; data pengguna **tidak** disimpan dalam repo ini.

## Seni bina data (v2)

```
UI (app.js) → js/store.js (state + pengesahan) → IndexedDB (storan utama)
                                              ├→ outbox → js/sync.js → Firebase RTDB (pilihan)
                                              ├→ snapshots (salinan pemulihan automatik)
                                              └→ js/backup.js (eksport / import JSON)
```

- **IndexedDB `ruang-bajet`** — stor `expenses`, `settings`, `outbox` (baris gilir sync), `snapshots`.
- Wang disimpan sebagai **integer sen**; setiap rekod ada `id` (UUID), `createdAt`, `updatedAt` (ISO 8601).
- "Disimpan" hanya dipapar selepas transaksi IndexedDB selesai (`oncomplete`) **dan** awan mengesahkan tulisan.
- Padam = *tombstone* (`deleted: true`) supaya boleh diundur dan disegerak.
- Data lama `localStorage["ruang-bajet"]` dimigrasi sekali dan **tidak dipadam**; salinan asal juga disimpan sebagai snapshot `pra-migrasi`.
- Firebase: data baharu di `users/{uid}/v2/…`; nod lama (`income`, `expenses`, …) dikekalkan sebagai salinan.

## Jalankan secara lokal

Perlu pelayan HTTP (ES modules & service worker tak berfungsi melalui `file://`):

```bash
python3 -m http.server 8080   # kemudian buka http://localhost:8080
```

## Deploy ke GitHub Pages

Push ke `main`. Settings → Pages → *Deploy from a branch* → `main` / root. Semua laluan adalah relatif, jadi berfungsi di `/ruang-bajet/`. Jika menambah fail JS baharu, masukkan ke senarai `SHELL` dalam `sw.js` dan naikkan nama `CACHE`.

## Firebase (pilihan)

App berfungsi penuh tanpa Firebase. Untuk sync: Authentication → **Anonymous** dihidupkan, dan Realtime Database Rules mesti menghadkan setiap pengguna kepada datanya sendiri:

```json
{ "rules": { "users": { "$uid": { ".read": "auth != null && auth.uid === $uid", ".write": "auth != null && auth.uid === $uid" } } } }
```

Jangan guna `".read": true` / `".write": true`.

**Had penting:** log masuk tanpa nama terikat pada satu pelayar. Mengosongkan data pelayar, atau membuka app dari pelayar/peranti lain, menghasilkan akaun awan baharu — data awan lama tak boleh dicapai lagi. Untuk pindah peranti guna **Eksport → Import**. Sync berbilang peranti sebenar memerlukan log masuk kekal (cth. Google Sign-In) — belum dilaksanakan.

## Sandaran & pemulihan

- **Eksport**: bahagian *Data* → *Eksport sandaran* → fail `ruang-bajet-sandaran-TARIKH.json`.
- **Import**: *Import sandaran* → pratonton → *Gabung* (tambah/kemas kini, langkau pendua) atau *Ganti semua* (perlu pengesahan; data semasa disimpan dahulu).
- **Salinan automatik**: dibuat sekali sehari dan sebelum import/set semula; tekan *Pulihkan* untuk kembali.

## Penyelesaian masalah

| Simptom | Punca / tindakan |
|---|---|
| "Storan tidak tersedia" | Mod Private/Incognito atau storan disekat. Guna tetingkap biasa. |
| "Gagal simpan" | Tulisan IndexedDB gagal (cth. kuota). Tekan *Cuba lagi*; eksport sandaran. |
| "Sync gagal" | Awan menolak/tak dapat dihubungi. Data selamat pada peranti; semak Rules di atas. |
| "Menunggu sync" berpanjangan | Firebase/CDN disekat rangkaian. App tetap berfungsi secara tempatan. |
| Data "hilang" di telefon | App di skrin utama (PWA) dan Safari/Chrome guna storan berasingan. Buka dari tempat yang sama, atau import sandaran. |
| Paparan lama selepas deploy | Tutup & buka semula app (service worker ambil versi baharu bila dalam talian). |

Versi sebelum naik taraf ditanda dengan git tag `pre-v2-audit`.


## v3.0 — UI/UX redesign (AppShell, tema, bahasa)

- **AppShell**: `<header>` (sticky) + `<main>` + `<nav id="app-nav">` sebagai anak terus `<body>`. Nav `position:fixed` di bawah (<1024px) atau sidebar tetap (≥1024px); tidak berada dalam elemen sticky/bertransform. Padding bawah + `env(safe-area-inset-bottom)` dikhaskan; nav disorok semasa papan kekunci mobile terbuka (`visualViewport`).
- **Tema**: Cerah / Gelap / Ikut sistem (`localStorage rb-theme`, dikenakan sebelum cat pertama oleh skrip kecil di `<head>`).
- **Bahasa**: `locales/ms.json` + `locales/en.json`, `js/i18n.js` (`t()`, `data-i18n`). Lalai BM, disimpan dalam `rb-lang`. Data kewangan & nilai kategori tidak diubah — hanya paparan diterjemah.
- **Tetapan** (`#tetapan`): penampilan, bahasa, nama paparan, storan (eksport/import/salinan pemulihan/kosongkan cache/set semula), sync, mengenai. "Kosongkan cache" hanya memadam Cache Storage + service worker, **bukan** IndexedDB.
- **Gerakan**: token `--motion-*`/`--ease-*`; peralihan halaman 250ms (10px menegak); `prefers-reduced-motion` dihormati.
- Zum/saiz teks tidak lagi dikunci; teks boleh dipilih (hanya butang/nav tak boleh dipilih).
- Ujian: `qa/` (Playwright, 158 semakan: 11 lebar skrin × 6 halaman, kestabilan nav, kebocoran bahasa, tema, gerakan, ketekalan data).

## v4.0 — gaya lime & hitam
Reka bentuk baharu: header (menu, tajuk, +), bar bawah 4 tab + butang + tengah, kad statistik berikon, graf lengkung komitmen mengikut minggu, menu sisi (Data & Tetapan), tema cerah/gelap. Logik data & sync tidak berubah.

## v5.0.0-rc5 — Ocean Ledger
- Dashboard mengutamakan jumlah komitmen, yang selesai & belum bayar, dan baki tunai selepas bil. Sasaran pendapatan berulang tidak dianggap wang diterima; unjuran dikira berasingan. Simpanan matlamat dipaparkan berasingan daripada sasaran.
- Status bulanan dibaca daripada rujukan lejar `bill:<id>:<YYYY-MM>`. Tiada pemadaman atau set semula rekod pada awal bulan; komitmen berulang muncul belum bayar pada bulan baharu. Bayaran terdahulu kekal dalam lejar. Jadual lama yang belum bayar diunjurkan daripada templat semasa (bukan snapshot bersejarah); ini dilabelkan pada dashboard. Bil pra-lejar menggunakan bulan kemas kini terakhir apabila tiada rujukan bayaran.
- Ikon aplikasi, favicon, PWA, tema cerah/gelap dan warna status diperbaharui. Versi cache shell dinaikkan; storan, tetapan dan sync asal dikekalkan.

## v5.0.0-rc6 — Payday plan
Hari gaji dan amaun pilihan disimpan sebagai jadual (bukan transaksi). Rekod gaji dijangka mengatasi jadual anggaran; gaji sebenar hanya dikira apabila diterima. Dashboard membezakan baki boleh belanja, hutang direkod, simpanan dan tunai. Senarai komitmen mengutamakan tarikh lewat/hari ini, kemudian tarikh sebelum/pada hari gaji; tindakan "Dah bayar" hanya merekod bayaran selepas pengesahan pengguna. Hutang penuh tidak dicampur dengan komitmen bulanan.

## v5.0.0-rc7 — Komitmen fleksibel
- Tetap: jumlah yang sama setiap bulan. Berubah: anggaran berulang dengan jumlah sebenar untuk bulan semasa.
- Jumlah bulan sebenar disimpan berasingan; penukaran templat berkuat kuasa pada bulan semasa dan seterusnya. Rekod bayaran lejar diutamakan untuk sejarah.
- Anggaran bulan belum disahkan menggunakan simbol ≈. Sahkan jumlah sebenar sebelum menanda bil berubah dibayar.
- Pecahan komitmen tetap dan berubah, graf cincin, peralihan halus serta sokongan reduced motion.
- Rekod lama tanpa jenis dianggap tetap; data lama yang tiada sejarah templat kekal anggaran berasaskan angka tersedia, bukan sejarah yang dibina semula.
- Pembantu Bajet: had belanja hingga gaji berdasarkan tunai yang direkod selepas komitmen dan dana, termasuk bil awal bulan berikutnya jika relevan; simulasi pengurangan 10/20/30% pada kategori belanja pilihan, semakan bil, kategori terbesar dan had bajet.
- Analisis matematik berjalan secara setempat dan percuma pada semua pelayar; pilihan ringkasan generatif menggunakan Prompt API model peranti jika pelayar/bahasa serasi (tiada kunci API atau penghantaran rekod kepada servis AI luar). Model sebenar tidak diuji dalam QA pelayar ini; model tidak serasi kekal dengan ringkasan analitik. Rujukan: https://developer.chrome.com/docs/ai/prompt-api

## v5.0.0-rc8 — Bahasa dan salinan paparan
- Teks antaramuka BM dan English diselaraskan dengan istilah kewangan yang ringkas dan profesional.
- Semua teks terjemahan bebas daripada tanda semikolon. Ringkasan AI turut ditapis untuk mengelakkannya.
- Tiada perubahan kepada formula, rekod kewangan, atau skema storan.

## v5.0.0-rc9 — Identiti visual Ruang Bajet
- Monogram RB berwarna putih dan mint pada latar navy. Logo vektor digunakan pada skrin log masuk, splash dan menu.
- Ikon skrin utama iOS 180×180, ikon PWA 192×192 dan 512×512 serta favicon diperbaharui. PNG pemasangan mempunyai latar penuh supaya tidak terpotong oleh bentuk ikon sistem.
- URL aset dan cache aplikasi dikemas kini. ID PWA, nama, skop dan rekod kewangan dikekalkan. Ikon shortcut sedia ada mungkin masih dicache oleh sistem.

## v5.0.0-rc10 — Pengesahan bayaran berubah
- Tick komitmen berubah yang belum disahkan membuka jumlah anggaran yang sudah diisi. Semak atau ubah jumlah, kemudian sahkan dan rekod bayaran dalam satu tindakan.
- Sokongan jumlah RM0 dan input perpuluhan koma/titik. Input tidak sah kekal dalam dialog supaya pengguna boleh membetulkannya.
- Pengesahan jumlah dan transaksi bayaran disimpan secara atomik dengan rujukan bulanan sedia ada. Anggaran bulan berikutnya serta sejarah tidak berubah.

## v5.0.0-rc11 — Mod Pelajar dan peruntukan harian
- Profil perbelanjaan boleh diubah (pelajar, bekerja, peribadi), termasuk kawasan belajar/bekerja dan sasaran harian untuk makanan, pengangkutan dan keperluan lain.
- Pelan visual di Utama mengira had harian daripada baki sebenar selepas komitmen, dana dan bil hingga gaji. Peruntukan mendahulukan makanan dan pengangkutan. Kekurangan dipaparkan jelas dan bukan cadangan mengurangkan keperluan asas.
- Sasaran makan dan kos permulaan ialah konfigurasi boleh ubah, bukan harga setempat yang disahkan. Tiada GPS atau API luar digunakan, tiada transaksi atau had bajet sedia ada ditukar secara automatik.
- Graf liputan, pecahan peruntukan dan kad makanan dianimasikan, termasuk sokongan reduced motion. Analisis serta simulasi penjimatan masih tersedia di bawah perincian.
