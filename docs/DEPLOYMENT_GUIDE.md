# Panduan deploy
1. Pastikan branch `feature/ruang-bajet-5-redesign` lulus semakan pengguna (iPhone sebenar).
2. `node --test tests/*.test.mjs` mesti hijau.
3. Gabung ke `main` (PR) → GitHub Pages deploy automatik. Aset berversi `?v=<APP_VERSION>`; `sw.js` cache `ruang-bajet-shell-vN` — naikkan N setiap kali senarai/aset shell berubah.
4. Selepas deploy: buka pada telefon, Tetapan → Kosongkan cache jika perlu; semak versi dalam menu.
5. Pulih: `git revert` gabungan, atau tag `pre-v5` (kod sebelum 5.0). Data pengguna selamat: IndexedDB v2 hanya menambah stor; sandaran JSON boleh dipulihkan.
6. Firebase: peraturan `users/$uid` (README) tidak berubah; laluan baharu `users/{uid}/v2/ledger` di bawah peraturan sama.
