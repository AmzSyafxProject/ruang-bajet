# Skema (IndexedDB `ruang-bajet`, VERSION 2; SCHEMA_VERSION 3)
Stor: expenses (komitmen), **ledger** (baharu, v5.0), settings, outbox, snapshots. Migrasi v1→v2 hanya menambah stor `ledger` (data lama tidak disentuh).
Ledger rekod: `{id, kind: income|expense|transfer|refund|adjustment, amountSen, date 'YYYY-MM-DD', category, method (tunai|bank|kad|ewallet), to?, status? (received|expected), sign? (±1), note, ref?, createdAt, updatedAt, deleted?}`.
Settings disegerakkan: incomeSen, targetSen, commute, openingSen, budgets `{overallSen, categories}`, reserve `{savings, extraSen}`.
Awan: `users/{uid}/v2/{expenses,ledger,settings,meta}`; LWW mengikut `updatedAt`; padam = tombstone. Sandaran lama tanpa `ledger` tidak menyentuh lejar semasa.

## Rancang (Fasa 2, v5.0.0-rc2)
Disimpan sebagai satu tetapan disegerakkan `plans` = `{goals[], debts[], subs[]}` (tiada perubahan skema IndexedDB; sentiasa dinormalisasi semasa dibaca, termasuk daripada sandaran). Had diketahui: sync ialah LWW pada keseluruhan `plans` — suntingan serentak di dua peranti, yang terkini menang.
- goal `{id,name,targetSen,targetDate,archived,entries[{id,date,amountSen±}]}`: simpanan = jumlah entri (tidak mengubah baki tunai); tarik balik tidak boleh melebihi simpanan.
- debt `{id,name,totalSen,dueDay,archived,payments[{id,date,amountSen,txId}]}`: setiap bayaran mencipta SATU perbelanjaan lejar `ref: debt:<id>:<payId>` (baki hutang = jumlah − bayaran; tiada kiraan berganda). Batal bayaran terakhir memadam (tombstone) rekod lejar itu.
- sub `{id,name,amountSen,cycle,nextDate,active}`: "Dibayar" mencipta perbelanjaan `ref: sub:<id>:<tarikh>` (idempoten) lalu memajukan tarikh. Langganan tidak dimasukkan dalam Safe-to-Spend; elak rekod dua kali jika sudah ada dalam Komitmen.
- Kalendar: gabungan komitmen, langganan, hutang (hari bayar), sasaran matlamat, pendapatan dijangka. "Dijangka keluar" = komitmen + langganan belum dibayar sahaja.
