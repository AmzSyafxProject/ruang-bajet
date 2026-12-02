# Formula kewangan (js/finance.js — fungsi tulen, integer sen)
- **Rekod sebenar**: tidak dipadam, tarikh ≤ hari ini, dan bukan pendapatan "dijangka".
- **Baki tunai** = baki permulaan + pendapatan − perbelanjaan + bayaran balik ± pelarasan. Pindahan = 0 (antara akaun sahaja).
- **Perbelanjaan bersih** = perbelanjaan kasar − bayaran balik (kategori tidak jatuh bawah 0).
- **Komitmen belum bayar** = jumlah komitmen yang belum ditanda bayar. Bil yang dibayar menjadi rekod lejar (`ref: bill:<id>:<YYYY-MM>`) — tidak dikira dua kali.
- **Safe-to-Spend** = baki tunai − komitmen belum bayar − simpanan dirancang − dana simpanan tambahan. Pendapatan dijangka TIDAK dimasukkan. Boleh negatif (amaran dipaparkan).
- **Bajet**: ok < 80%, amaran ≥ 80%, melebihi > 100%.
- Minggu: hari 1–7, 8–14, 15–21, 22–28, 29+.
Had diketahui: bil yang ditanda bayar sebelum v5.0 tiada rekod lejar (tidak diisi semula untuk elak angka rekaan).
