import { t } from './i18n.js?v=5.0.0-rc16';
// Eksport / import sandaran JSON.
import { SCHEMA_VERSION, normalizeExpense, fromLegacy } from './utils.js?v=5.0.0-rc16';
import { normalizeTx } from './finance.js?v=5.0.0-rc16';
import { exportData, markBackup } from './store.js?v=5.0.0-rc16';

const pad = n => String(n).padStart(2, '0');

export async function exportBackup() {
  const data = exportData();
  const d = new Date();
  const name = `ruang-bajet-sandaran-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
  downloadText(JSON.stringify(data, null, 2), name);
  await markBackup();
  return { name, count: data.expenses.length + (data.ledger?.length || 0) };
}

export function downloadText(text, name, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// Sahkan fail sandaran. Lontar Error dengan mesej mesra pengguna jika tak sah. Tidak menulis apa-apa.
export function parseBackup(text) {
  let obj;
  try { obj = JSON.parse(text); } catch { throw new Error(t('err.notJson')); }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error(t('err.badStructure'));

  // Format lama (v1) — tukar dahulu.
  if (obj.schemaVersion == null && obj.expenses && ('income' in obj || 'target' in obj)) {
    const conv = fromLegacy(obj);
    return { ...conv, meta: { schemaVersion: 1, exportedAt: null, appVersion: null, legacy: true } };
  }
  if (obj.app !== 'ruang-bajet') throw new Error(t('err.notBackup'));
  if (!Number.isInteger(obj.schemaVersion)) throw new Error(t('err.noSchema'));
  if (obj.schemaVersion > SCHEMA_VERSION) throw new Error(t('err.newerSchema', { v: obj.schemaVersion }));
  if (!Array.isArray(obj.expenses)) throw new Error(t('err.noRecords'));

  const expenses = obj.expenses.map(normalizeExpense);
  const bad = expenses.filter(e => !e).length;
  if (bad) throw new Error(t('err.badRecords', { n: bad }));
  const ids = new Set(expenses.map(e => e.id));
  if (ids.size !== expenses.length) throw new Error(t('err.dupIds'));

  const settings = (Array.isArray(obj.settings) ? obj.settings : [])
    .filter(r => r && typeof r.key === 'string' && typeof r.updatedAt === 'string' && r.value !== undefined);
  let ledger;
  if (obj.ledger !== undefined) {
    if (!Array.isArray(obj.ledger)) throw new Error(t('err.noRecords'));
    const l = obj.ledger.map(normalizeTx), badL = l.filter(x => !x).length;
    if (badL) throw new Error(t('err.badRecords', { n: badL }));
    if (new Set(l.map(x => x.id)).size !== l.length) throw new Error(t('err.dupIds'));
    ledger = l.filter(x => !x.deleted);
  }
  return {
    expenses: expenses.filter(e => !e.deleted), settings, ledger,
    meta: { schemaVersion: obj.schemaVersion, exportedAt: obj.exportedAt || null, appVersion: obj.appVersion || null, legacy: false },
  };
}
