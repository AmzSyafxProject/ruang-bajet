# Semakan keselamatan (5.0.0-rc3)
Skop: kod klien sahaja. Peraturan Firebase dan penyedia auth tidak diubah oleh kerja ini (diurus pengguna).
| Kawalan | Status |
|---|---|
| XSS: semua teks pengguna melalui `esc()` sebelum `innerHTML` | Disemak pada kod baharu (transaksi, bajet, rancang, laporan) |
| XSS melalui sandaran import: `id` rekod dipaparkan dalam atribut HTML | **Dibaiki**: id mesti `[A-Za-z0-9_-]{1,64}` (lejar, komitmen, rancang) + `esc()` pada atribut; ujian unit |
| CSV formula injection (`= + - @`) | **Dibaiki**: awalan `'`; ujian unit + E2E |
| Data tidak sah/rosak daripada sandaran atau awan | `normalizeTx`, `normalizeExpense`, `normalizePlans` menolak/membuang rekod tidak sah |
| Kehilangan data | Tombstone (tiada pemadaman keras), snapshot, sandaran lama tidak menyentuh lejar |
| Duplikasi bayaran | `ref` idempoten (bil/hutang/langganan); butang hantar dikunci semasa menyimpan |
| Rahsia dalam repo | Kunci Firebase web ialah pengecam awam (bukan rahsia); keselamatan bergantung pada peraturan `users/$uid` (lihat README) |
| Auth | E-mel/kata laluan via Firebase; aplikasi tidak menyimpan kata laluan |
Belum dilakukan: ujian penembusan, CSP header (GitHub Pages tidak membenarkan header tersuai; boleh `<meta>` CSP — cadangan), audit pustaka Firebase CDN (versi tetap 10.14.1).
