# Skema (IndexedDB `ruang-bajet`, VERSION 2; SCHEMA_VERSION 3)
Stor: expenses (komitmen), **ledger** (baharu, v5.0), settings, outbox, snapshots. Migrasi v1→v2 hanya menambah stor `ledger` (data lama tidak disentuh).
Ledger rekod: `{id, kind: income|expense|transfer|refund|adjustment, amountSen, date 'YYYY-MM-DD', category, method (tunai|bank|kad|ewallet), to?, status? (received|expected), sign? (±1), note, ref?, createdAt, updatedAt, deleted?}`.
Settings disegerakkan: incomeSen, targetSen, commute, openingSen, budgets `{overallSen, categories}`, reserve `{savings, extraSen}`.
Awan: `users/{uid}/v2/{expenses,ledger,settings,meta}`; LWW mengikut `updatedAt`; padam = tombstone. Sandaran lama tanpa `ledger` tidak menyentuh lejar semasa.
