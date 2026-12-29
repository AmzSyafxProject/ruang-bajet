// Lapisan UI. Semua data melalui js/store.js — fail ini tidak menyentuh storan kewangan secara langsung.
import * as store from './js/store.js?v=5.0.0-rc31';
import * as sync from './js/sync.js?v=5.0.0-rc31';
import { exportBackup, parseBackup, downloadText } from './js/backup.js?v=5.0.0-rc31';
import * as F from './js/finance.js?v=5.0.0-rc31';
import * as P from './js/plans.js?v=5.0.0-rc31';
import * as R from './js/reports.js?v=5.0.0-rc31';
import * as C from './js/coach.js?v=5.0.0-rc31';
import * as S from './js/student.js?v=5.0.0-rc31';
import * as A from './js/accounts.js?v=5.0.0-rc31';
import * as CAP from './js/capture.js?v=5.0.0-rc31';
import {projectHealth,healthSeverity,actualBudgetAlert,financialScore} from './js/health.js?v=5.0.0-rc31';
import { fmt, toSen, senToInput, esc, debounce, fromLegacy, APP_VERSION } from './js/utils.js?v=5.0.0-rc31';
import { t, loadLang, setLang, getLang, applyI18n, fmtDate, fmtDateTimeL, monthYear, monthName, catLabel, CATEGORIES } from './js/i18n.js?v=5.0.0-rc31';

const $ = id => document.getElementById(id);
const ALL = '__all';
const ui = { filter: ALL, query: '', sort: 'added', editing: null, seen: null, pulse: null, replay: false, month: 0, h: { q: '', kind: 'all', sort: 'new' } };
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const prefGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
const prefSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* tiada storan */ } };
const getName = () => (prefGet('rb-name') ?? 'Amzar').trim() || 'Amzar';

// Nombor "naik" ke nilai baharu (render pertama terus; hormati prefers-reduced-motion).
function tween(el, to, f = fmt) {
  cancelAnimationFrame(el._raf);
  const from = ui.replay ? 0 : (el._displayed ?? to);
  el._v = to;
  if (from === to || reduceMotion.matches) { el._displayed = to; el.textContent = f(to); return; }
  const t0 = performance.now(), dur = 180;
  const step = now => {
    const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
    el._displayed = p < 1 ? from + (to - from) * e : to;
    el.textContent = f(el._displayed);
    if (p < 1) el._raf = requestAnimationFrame(step);
  };
  el._raf = requestAnimationFrame(step);
}
const sum = list => list.reduce((s, e) => s + e.amountSen, 0);
const setVal = (el, v) => { if (document.activeElement !== el) el.value = v; };
const commute = () => ({ ...store.DEFAULTS.commute, ...(store.getSetting('commute') || {}) });
const clamp01 = n => Math.max(0, Math.min(1, n));
const setP = (el, r) => el.style.setProperty('--p', clamp01(r));
const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();

// ---------- Tema ----------
const THEME_BG = { light: '#eff3fa', dark: '#0c1729' };
const sysDark = matchMedia('(prefers-color-scheme: dark)');
// Keep accidental gesture zoom off within the app, not at OS accessibility level.
// Safari may override viewport limits; permit intentional zoom via Settings.
function applyZoom(allow=prefGet('rb-zoom')==='1'){
 document.documentElement.dataset.zoom=allow?'allow':'lock';
 const meta=document.querySelector('meta[name=viewport]');
 meta.content='width=device-width, initial-scale=1, '+(allow?'':'maximum-scale=1, user-scalable=no, ')+'viewport-fit=cover';
 $('zoom-toggle').checked=allow;
}
$('zoom-toggle').onchange=e=>{prefSet('rb-zoom',e.target.checked?'1':'0');applyZoom(e.target.checked);};
applyZoom();
for(const ev of ['gesturestart','gesturechange','gestureend'])document.addEventListener(ev,e=>{
 if(document.documentElement.dataset.zoom==='lock'&&e.cancelable)e.preventDefault();
},{passive:false});

function applyTheme(pref = prefGet('rb-theme') || 'system') {
  if (!['light', 'dark', 'system'].includes(pref)) pref = 'system';
  const eff = pref === 'system' ? (sysDark.matches ? 'dark' : 'light') : pref;
  const h = document.documentElement;
  h.dataset.theme = eff; h.dataset.themePref = pref;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', THEME_BG[eff]);
  document.querySelectorAll('#theme-seg [data-theme-pref]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.themePref === pref)));
  $('settings-theme-current').textContent=t('set.'+pref);
}
sysDark.addEventListener?.('change', () => { if ((prefGet('rb-theme') || 'system') === 'system') applyTheme(); });
$('theme-seg').onclick = e => { const b = e.target.closest('[data-theme-pref]'); if (b) { prefSet('rb-theme', b.dataset.themePref); applyTheme(b.dataset.themePref); } };
$('lang-seg').onclick = e => { const b = e.target.closest('[data-lang]'); if (b && b.dataset.lang !== getLang()) setLang(b.dataset.lang).then(() => toast(t('toast.langChanged'), { kind: 'ok', ms: 2000 })); };
document.addEventListener('langchange', () => { fillCategorySelect(); setupSelects(); render(); renderStatus(); showBanner(); $('footer-note').textContent = t('footer.note'); markLang(); });
function markLang() { document.querySelectorAll('#lang-seg [data-lang]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.lang === getLang()))); $('settings-lang-current').textContent=getLang()==='ms'?'Bahasa Melayu':'English'; }
$('display-name').value = getName();
$('display-name').oninput = e => { prefSet('rb-name', e.target.value); renderHome(store.monthlyExpenses()); renderBank(); };

// ---------- Toast & dialog ----------
function toast(msg, { action, kind = 'info', ms = 4500 } = {}) {
  const el = document.createElement('div');
  el.className = `toast toast-${kind}`;
  el.innerHTML = `<span>${esc(msg)}</span>`;
  const close = () => el.remove();
  if (action) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = action.label;
    b.onclick = () => { close(); action.fn(); };
    el.appendChild(b);
  }
  $('toasts').appendChild(el);
  setTimeout(close, action ? 7000 : ms);
}
const fail = e => toast(t('err.saveFail', { msg: e?.message || t('err.unknown') }), { kind: 'error', ms: 7000 });
const guard = p => p.catch(fail);

let dialogResolve = null;
function ask({ title, body = '', eyebrow = t('dlg.confirm'), actions, validate }) {
  $('dialog-title').textContent = title;
  $('dialog-eyebrow').textContent = eyebrow;
  $('dialog-body').innerHTML = body;
  $('dialog-actions').innerHTML = actions.map((a, i) => `<button type="button" class="${a.kind || 'secondary-btn'}" data-i="${i}">${esc(a.label)}</button>`).join('');
  $('dialog').classList.add('open');
  $('dialog-actions').querySelector('button:last-child').focus();
  return new Promise(res => {
    dialogResolve = v => { $('dialog').classList.remove('open'); dialogResolve = null; res(v); };
    $('dialog-actions').onclick = e => {
      const b = e.target.closest('button');
      if (!b || !dialogResolve) return;
      const value = actions[+b.dataset.i].value;
      if (!validate || validate(value)) dialogResolve(value);
    };
  });
}
$('dialog').onclick = e => { if (e.target.id === 'dialog' && dialogResolve) dialogResolve(null); };
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (dialogResolve) dialogResolve(null); else if ($('tx-modal').classList.contains('open')) closeTx(); else closeModal();
});

// ---------- Status simpan ----------
function computeStatus() {
  const L = store.state.local, S = sync.status, pending = store.state.pending.size;
  if (!store.state.ready) return ['load', t('status.loading')];
  if (!store.state.storageOk) return ['err', t('status.noStorage')];
  if (L.state === 'saving') return ['busy', t('status.saving')];
  if (L.state === 'error') return ['err', t('status.saveFailed'), L.retry];
  if (!navigator.onLine) return ['warn', t('status.offline')];
  if (S.phase === 'syncing') return ['busy', t('status.syncing')];
  if (S.phase === 'error') return ['err', t('status.syncFailed'), sync.syncNow];
  if (pending) return ['warn', t('status.pending')];
  if (S.phase === 'idle') return ['ok', t('status.saved')];
  return ['ok', t('status.savedLocal')];
}
let retryFn = null;
function renderStatus() {
  const [kind, text, retry] = computeStatus();
  $('status-chip').dataset.kind = kind;
  $('saved-status').textContent = text;
  retryFn = retry || null;
  $('status-retry').hidden = !retryFn;
  $('sync-cluster').dataset.retry=String(!!retryFn);$('sync-cluster').dataset.kind=kind;
  $('sync-cluster').title=text;
}
$('status-retry').onclick = () => retryFn && Promise.resolve(retryFn()).catch(fail);

// ---------- Aktiviti (daripada rekod sebenar) ----------
function activity() {
  const out = [];
  for (const e of store.state.expenses.values()) {
    const created = Date.parse(e.createdAt), upd = Date.parse(e.updatedAt);
    const kind = e.deleted ? 'deleted' : Math.abs(upd - created) <= 1500 ? 'added' : 'updated';
    out.push({ id: e.id, name: e.name, category: e.category, amountSen: e.amountSen, kind, at: e.updatedAt });
  }
  return out;
}

// ---------- Render ----------
function render() {
  if (!store.state.ready) return;
  const list = store.monthlyExpenses();
  renderHome(list);
  renderDash(store.monthlyExpenses(ui.dm, true));
  renderTx();
  renderBudget();
  renderPlan();
  renderReport();
  renderRoutine(list);
  renderExpenses(list);
  renderTimeline(list);
  renderHistory();
  renderStatus();
  renderSettings();
  smartRender();
  partnerRender();
}

function renderHome(list) {
  const income = store.getSetting('incomeSen'), target = store.getSetting('targetSen');
  const total = sum(list), bal = income - total;
  const unpaid = list.filter(e => !e.paid);
  const pct = income > 0 ? bal / income * 100 : 0;
  const now = new Date();
  $('hero-eyebrow').textContent = t('home.eyebrow', { month: monthYear(now) });
  $('greeting').innerHTML = t('home.greeting', { name: esc(getName()) });

  tween($('balance'), bal);
  $('balance').style.color = bal < 0 ? '#FF8A80' : '';
  tween($('income-display'), income);
  tween($('expenses-display'), total);
  tween($('target-display'), target);
  tween($('unpaid-display'), sum(unpaid));
  $('balance-note').textContent = t('home.pctIncome', { pct: pct.toFixed(1) });
  setP($('balance-bar'), pct / 100);
  $('balance-progress').setAttribute('aria-valuenow', String(Math.round(clamp01(pct / 100) * 100)));
  $('target-note').textContent = t('home.afterSavings', { amt: fmt(bal - target) });
  $('expense-count').textContent = t('home.activeItems', { n: list.length });
  $('unpaid-count').textContent = t('home.unpaidItems', { n: unpaid.length });

  const byCat = {}; list.forEach(e => { byCat[e.category] = (byCat[e.category] || 0) + e.amountSen; });
  const top = Object.entries(byCat).sort((x, y) => y[1] - x[1])[0];
  $('top-cat').textContent = top ? catLabel(top[0]) : t('card.none');
  $('top-cat-note').textContent = top && total > 0 ? `${fmt(top[1])} · ${Math.round(top[1] / total * 100)}%` : '\u00a0';
  const big = [...list].sort((x, y) => y.amountSen - x.amountSen)[0];
  $('big-amt').textContent = big ? fmt(big.amountSen) : '—';
  $('big-name').textContent = big ? (big.dueDay ? `${big.name} · ${t('card.dueDay', { d: big.dueDay })}` : big.name) : '\u00a0';

  renderTrend(list, !!ui.replay);
  renderHealth(list, income, total, bal);
  renderBreakdown(list, total);
  renderUpcoming(list, now);
  renderSavings(target, bal);
  renderRecent();
}

// Graf lengkung: jumlah komitmen mengikut minggu tarikh bayar (tapis semua / belum bayar / selesai).
const trendUi = { f: 'all' };
function renderTrend(list, animate = false) {
  const anim = animate || !trendUi.done; trendUi.done = true;
  const el = $('trend');
  $('trend-chips').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.f === trendUi.f)));
  const rows = list.filter(e => trendUi.f === 'all' || (trendUi.f === 'paid') === !!e.paid);
  const wk = [0, 0, 0, 0, 0], lbl = ['1–7', '8–14', '15–21', '22–28', '29–31']; let nodate = 0;
  rows.forEach(e => { if (!e.dueDay) nodate += e.amountSen; else wk[Math.min(4, Math.floor((e.dueDay - 1) / 7))] += e.amountSen; });
  const max = Math.max(...wk);
  if (!rows.length || max <= 0) { el.innerHTML = `<p class="muted">${esc(t('trend.empty'))}</p>`; return; }
  const raw = max / 100 / 4, mag = 10 ** Math.floor(Math.log10(raw)), step = ([1, 2, 2.5, 5, 10].find(m => m * mag >= raw) || 10) * mag;
  const top = step * 4, W = 360, H = 230, L = 62, R = 18, T = 20, B = 40, pw = W - L - R, ph = H - T - B;
  const X = i => L + 16 + (pw - 32) * i / 4, Y = v => T + ph - ph * (v / 100) / top;
  const pts = wk.map((v, i) => [X(i), Y(v)]);
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], cx = (x1 - x0) / 2; d += ` C${x0 + cx},${y0} ${x1 - cx},${y1} ${x1},${y1}`; }
  const grid = [0, 1, 2, 3, 4].map(k => { const v = step * k, y = T + ph - ph * k / 4; return `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" class="tg"/><text x="${L - 8}" y="${y + 4}" text-anchor="end" class="ta">RM${v >= 1000 ? +(v / 1000).toFixed(1) + 'k' : v}</text>`; }).join('');
  const labels = lbl.map((s, i) => `<text x="${X(i)}" y="${H - 14}" text-anchor="middle" class="ta">${s}</text>`).join('');
  const dots = pts.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="8" class="td" style="--i:${i}"><title>${esc(lbl[i])}: ${esc(fmt(wk[i]))}</title></circle>`).join('');
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t('trend.title'))}" class="trend-svg${anim ? ' anim' : ''}"><defs><linearGradient id="tgrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--lime)" stop-opacity=".55"/><stop offset="1" stop-color="var(--lime)" stop-opacity=".05"/></linearGradient></defs>${grid}${labels}<path d="${d} L${X(4)},${T + ph} L${X(0)},${T + ph} Z" fill="url(#tgrad)"/><path d="${d}" class="tl2" pathLength="1"/>${dots}</svg>`
    + (nodate ? `<p class="fine">${esc(t('trend.nodate', { amt: fmt(nodate) }))}</p>` : '');
}
$('trend-chips').onclick = e => { const b = e.target.closest('button[data-f]'); if (!b) return; trendUi.f = b.dataset.f; renderTrend(store.monthlyExpenses(), true); };

function renderHealth(list, income, total, bal) {
  const savingsRatio = income > 0 ? Math.max(0, bal / income) : 0;
  const burdenRatio = income > 0 ? Math.min(1, total / income) : 0;
  const unpaidN = list.filter(e => !e.paid).length;
  const paidRatio = list.length ? (list.length - unpaidN) / list.length : 0;
  const score = Math.min(100, Math.round(savingsRatio * 40) + Math.round((1 - burdenRatio) * 40) + Math.round(paidRatio * 20));
  const hasData = income > 0 || list.length > 0;
  const grade = score >= 80 ? 'A' : score >= 60 ? 'B' : score >= 40 ? 'C' : 'D';
  const arc = $('health-arc');
  arc.style.strokeDashoffset = 251.2 - (hasData ? score : 0) / 100 * 251.2;
  arc.style.stroke = `var(--${score >= 80 ? 'positive' : score >= 60 ? 'warn' : score >= 40 ? 'accent' : 'danger'})`;
  if (hasData) tween($('health-score'), score, v => String(Math.round(v))); else { $('health-score')._v = 0; $('health-score').textContent = '–'; }
  const badge = $('health-grade-badge');
  badge.textContent = hasData ? grade : '–';
  badge.className = `health-grade ${hasData ? grade : 'none'}`;
  const bar = (id, ratio) => { setP($(id), ratio); $(`${id}-val`).textContent = `${Math.round(ratio * 100)}%`; };
  bar('hb-savings', savingsRatio); bar('hb-burden', burdenRatio); bar('hb-paid', paidRatio);

  const tips = [], p = r => Math.round(r * 100);
  if (!hasData) tips.push(['○', 'noData', {}]);
  else {
    if (savingsRatio < 0.1) tips.push(['💸', 'low', { pct: p(savingsRatio) }]);
    else if (savingsRatio >= 0.2) tips.push(['✦', 'good', { pct: p(savingsRatio) }]);
    if (burdenRatio > 0.7) tips.push(['⚠', 'high', { pct: p(burdenRatio) }]);
    if (paidRatio < 0.5 && list.length) tips.push(['○', 'unsettled', { n: unpaidN }]);
    else if (paidRatio === 1) tips.push(['✓', 'allSettled', { n: list.length }]);
    if (!tips.length) tips.push(['◆', 'solid', { score }]);
  }
  $('health-tips').innerHTML = tips.slice(0, 3).map(([icon, k, prm]) => `<div class="health-tip"><span aria-hidden="true">${icon}</span><p><b>${esc(t(`health.${k}.t`))}</b> — ${t(`health.${k}.m`, prm)}</p></div>`).join('');
}

function renderBreakdown(list, total) {
  const el = $('breakdown');
  if (!list.length || total <= 0) { el.innerHTML = `<p class="muted">${esc(t('breakdown.empty'))}</p>`; return; }
  const by = {};
  list.forEach(e => { by[e.category] = (by[e.category] || 0) + e.amountSen; });
  const rows = Object.entries(by).sort((a, b) => b[1] - a[1]);
  const col = i => `var(--c${(i % 6) + 1})`;
  el.innerHTML = `<div class="stack" role="img" aria-label="${esc(t('breakdown.title'))}">${rows.map(([c, v], i) => `<i style="flex:${v};background:${col(i)};animation-delay:${i * 60}ms" title="${esc(catLabel(c))}"></i>`).join('')}</div>
    <ul class="legend">${rows.map(([c, v], i) => `<li><span class="dot" style="background:${col(i)}"></span><span class="nm">${esc(catLabel(c))}</span><b>${fmt(v)}</b><span class="pct">${Math.round(v / total * 100)}%</span></li>`).join('')}</ul>`;
}

const dueDateIn = (y, m, day) => new Date(y, m, Math.min(day, daysIn(y, m)));
function renderUpcoming(list, now) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const items = list.filter(e => e.dueDay && !e.paid).map(e => ({ e, d: dueDateIn(today.getFullYear(), today.getMonth(), e.dueDay) }))
    .map(x => ({ ...x, diff: Math.round((x.d - today) / 864e5) })).sort((a, b) => a.diff - b.diff).slice(0, 5);
  $('upcoming-list').innerHTML = items.length ? items.map(({ e, d, diff }) => {
    const rel = diff < 0 ? t('sched.late', { n: -diff }) : diff === 0 ? t('sched.today') : diff === 1 ? t('sched.tomorrow') : t('sched.inDays', { n: diff });
    return `<li class="${diff < 0 ? 'od' : ''}"><span class="t">${esc(e.name)}</span><span class="s">${esc(fmtDate(d))} · ${esc(rel)}</span><span class="v">${fmt(e.amountSen)}</span></li>`;
  }).join('') : `<li><span class="empty">${esc(t('upcoming.empty'))}</span></li>`;
}

function renderSavings(target, bal) {
  const el = $('savings-body');
  if (target <= 0) { el.innerHTML = `<p class="muted">${esc(t('savings.set'))}</p>`; return; }
  const covered = clamp01(Math.max(0, bal) / target), remain = Math.max(0, target - Math.max(0, bal));
  el.innerHTML = `<div class="sv-fig">${Math.round(covered * 100)}%</div><div class="sv-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(covered * 100)}"><i style="--p:${covered}"></i></div>
    <div class="sv-rows"><div><span>${esc(t('savings.target'))}</span><b>${fmt(target)}</b></div><div><span>${esc(t('savings.balance'))}</span><b>${fmt(bal)}</b></div><div><span>${esc(remain ? t('savings.remaining') : t('savings.reached'))}</span><b>${remain ? fmt(remain) : '✓'}</b></div></div>`;
}

function renderRecent() {
  const rows = activity().sort((a, b) => b.at.localeCompare(a.at)).slice(0, 5);
  $('recent-list').innerHTML = rows.length ? rows.map(a => `<li><span class="t">${esc(a.name)}</span><span class="s">${esc(t(`act.${a.kind}`))} · ${esc(fmtDateTimeL(a.at))}</span><span class="v">${fmt(a.amountSen)}</span></li>`).join('')
    : `<li><span class="empty">${esc(t('recent.empty'))}</span></li>`;
}

// ---------- Rutin ----------
function renderRoutine(list) {
  const income = store.getSetting('incomeSen'), target = store.getSetting('targetSen'), bal = income - sum(list);
  const c = commute();
  setVal($('income-input'), senToInput(income)); setVal($('savings-target'), senToInput(target));
  setVal($('distance'), c.distance || ''); setVal($('days'), c.days || '');
  setVal($('efficiency'), c.efficiency || ''); setVal($('fuel-price'), senToInput(c.fuelPriceSen));
  $('round-trip').checked = !!c.roundTrip;
  const km = c.distance * (c.roundTrip ? 2 : 1);
  const daily = c.efficiency > 0 ? km / c.efficiency * c.fuelPriceSen : 0;
  $('commute-daily').textContent = fmt(Math.round(daily));
  $('commute-total').textContent = fmt(Math.round(daily * c.days));
  $('commute-roundel').innerHTML = `AXIA<br>${esc(c.distance || 0)}KM`;
  $('target-percent').textContent = `${bal > 0 ? Math.round(target / bal * 100) : 0}%`;

  const today = new Date(), t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const nextOf = day => { let d = dueDateIn(t0.getFullYear(), t0.getMonth(), day); if (d < t0) d = dueDateIn(t0.getFullYear(), t0.getMonth() + 1, day); return d; };
  const rows = [...list].sort((a, b) => (a.dueDay ?? 99) - (b.dueDay ?? 99));
  $('recurring-list').innerHTML = rows.length ? rows.map(e => `<li><span class="t">${esc(e.name)}</span>
    <span class="s">${esc(catLabel(e.category))} · ${esc(t('routine.freq'))} · ${e.dueDay ? esc(t('routine.next', { date: fmtDate(nextOf(e.dueDay)) })) : esc(t('routine.noDay'))}</span>
    <span class="v">${fmt(e.amountSen)}</span>
    <span class="ac"><span class="pill ${e.paid ? 'ok' : 'warn'}">${esc(e.paid ? t('commit.paid') : t('commit.unpaid'))}</span><button type="button" data-act="edit" data-id="${esc(e.id)}">${esc(t('common.edit'))}</button><button type="button" data-act="delete" data-id="${esc(e.id)}">${esc(t('common.delete'))}</button></span></li>`).join('')
    : `<li><span class="empty muted">${esc(t('routine.noRec'))}</span></li>`;
}

// ---------- Komitmen ----------
function renderExpenses(list) {
  const total = sum(list), unpaid = list.filter(e => !e.paid), bal = store.getSetting('incomeSen') - total;
  $('paid-count').textContent = list.length ? t('commit.paidCount', { paid: list.length - unpaid.length, total: list.length }) : ' ';
  const cats = [ALL, ...new Set(list.map(e => e.category))];
  if (!cats.includes(ui.filter)) ui.filter = ALL;
  $('category-summary').innerHTML = cats.map(cat =>
    `<button type="button" class="category-pill ${cat === ui.filter ? 'active' : ''}" aria-pressed="${cat === ui.filter}" data-cat="${esc(cat)}">${esc(cat === ALL ? t('cat.all') : catLabel(cat) + ' ' + fmt(sum(list.filter(e => e.category === cat))))}</button>`).join('');

  const q = ui.query.trim().toLowerCase();
  let rows = list.filter(e => (ui.filter === ALL || e.category === ui.filter) && (!q || e.name.toLowerCase().includes(q) || catLabel(e.category).toLowerCase().includes(q)));
  const sorters = {
    due: (a, b) => (a.dueDay ?? 99) - (b.dueDay ?? 99), amount: (a, b) => b.amountSen - a.amountSen,
    name: (a, b) => a.name.localeCompare(b.name, getLang()), unpaid: (a, b) => a.paid - b.paid || (a.dueDay ?? 99) - (b.dueDay ?? 99),
  };
  if (sorters[ui.sort]) rows = [...rows].sort(sorters[ui.sort]);

  const seen = ui.seen;
  $('expense-list').innerHTML = rows.map((e, i) => `<div class="expense-row${e.paid ? ' paid' : ''}${seen && !seen.has(e.id) ? ' row-new' : ''}${ui.pulse === e.id ? ' pulse' : ''}" style="--i:${Math.min(i, 12)}">
    <button type="button" class="tick-btn" data-act="tick" data-id="${esc(e.id)}" aria-pressed="${e.paid}" aria-label="${esc(e.paid ? t('commit.markUnpaid') : t('commit.markPaid'))}: ${esc(e.name)}">${e.paid ? '✓' : ''}</button>
    <span class="expense-name">${esc(e.name)}</span><span class="expense-category">${esc(catLabel(e.category))} <span class="mode-badge ${e.mode==='variable'?'variable':'fixed'}">${esc(t(e.mode==='variable'?'variable.variable':'variable.fixed'))}</span></span><span class="expense-amount">${e.estimated?'≈ ':''}${fmt(e.amountSen)}${e.mode==='variable'&&!e.paid?`<button type="button" class="amount-edit" data-act="amount" data-id="${esc(e.id)}">${esc(t(e.estimated?'variable.confirm':'variable.editMonth'))}</button>`:''}</span>
    <span class="row-actions"><button type="button" data-act="edit" data-id="${esc(e.id)}" aria-label="${esc(t('commit.editAria', { name: e.name }))}">✎</button><button type="button" data-act="delete" data-id="${esc(e.id)}" aria-label="${esc(t('commit.deleteAria', { name: e.name }))}">×</button></span></div>`).join('');
  ui.seen = new Set(list.map(e => e.id));

  const empty = $('expense-empty');
  empty.hidden = rows.length > 0;
  document.querySelector('.expense-table').hidden = rows.length === 0;
  if (!list.length) {
    empty.innerHTML = `<p class="empty-title">${esc(t('commit.emptyTitle'))}</p><p>${esc(t('commit.emptyBody'))}</p>
      <div class="btn-row"><button type="button" class="add-btn" data-act="add">${esc(t('commit.add'))}</button><button type="button" class="secondary-btn" data-act="seed">${esc(t('commit.seed'))}</button></div>`;
  } else if (!rows.length) {
    empty.innerHTML = `<p class="empty-title">${esc(t('commit.noMatchTitle'))}</p><p>${esc(t('commit.noMatchBody'))}</p><div class="btn-row"><button type="button" class="secondary-btn" data-act="clear">${esc(t('commit.clearFilters'))}</button></div>`;
  }
  const rt = $('receipt-total');
  const approx=n=>(list.some(e=>e.estimated)?'≈ ':'')+fmt(n);
  rt.hidden = !list.length;
  rt.innerHTML = `<div><dt>${esc(t('commit.totalLine', { n: list.length }))}</dt><dd>${approx(total)}</dd></div>
    <div><dt>${esc(t('commit.paid'))}</dt><dd>${fmt(total - sum(unpaid))}</dd></div>
    <div><dt>${esc(t('commit.unpaid'))}</dt><dd>${approx(sum(unpaid))}</dd></div>
    <div class="grand"><dt>${esc(t('commit.after'))}</dt><dd>${approx(bal)}</dd></div>`;
}

// ---------- Jadual (navigasi bulan) ----------
function renderTimeline(list) {
  const today = new Date(), ym=F.shiftMonth(THIS_YM(),ui.month),base=new Date(ym+'-01T00:00:00');
  list = store.monthlyExpenses(ym, true);
  const y = base.getFullYear(), m = base.getMonth(), dim = daysIn(y, m), cur = ui.month === 0;
  $('tl-month-label').textContent = monthYear(base);
  $('tl-desc').textContent = t(cur ? 'sched.desc' : 'sched.otherMonth');
  const mon = monthName(base, 'short');
  const dated = list.filter(e => e.dueDay).sort((a, b) => F.periodDue(ym,a.dueDay).localeCompare(F.periodDue(ym,b.dueDay)) || a.name.localeCompare(b.name));
  const rows = dated.map((e, idx) => {
    const due=F.periodDue(ym,e.dueDay),dueDate=new Date(due+'T00:00:00'),day=dueDate.getDate(),diff=F.dayDiff(due,F.dateStr(today));
    const status = e.paid ? 'paid' : !cur ? 'later' : diff < 0 ? 'overdue' : diff <= 3 ? 'soon' : diff <= 7 ? 'week' : 'later';
    const badge = e.paid ? t('sched.paid') : !cur ? '' : diff < 0 ? t('sched.late', { n: -diff }) : diff === 0 ? t('sched.today') : diff === 1 ? t('sched.tomorrow') : t('sched.inDays', { n: diff });
    return `<div class="tl-item tl-${status}" style="--i:${Math.min(idx, 12)}"><div class="tl-day"><span class="tl-day-num">${day}</span><span class="tl-month">${esc(monthName(dueDate,'short'))}</span></div><div class="tl-connector"><div class="tl-dot"></div><div class="tl-line"></div></div><div class="tl-content"><span class="tl-name">${esc(e.name)}</span><span class="tl-cat">${esc(catLabel(e.category))}${e.dueDay > dim ? ` · ${esc(t('sched.clamped'))}` : ''}</span><span class="tl-amt">${fmt(e.amountSen)}</span></div>${badge ? `<span class="tl-badge tl-badge-${status}">${esc(badge)}</span>` : ''}</div>`;
  }).join('');
  const undated = list.filter(e => !e.dueDay);
  const rest = undated.length ? `<div class="tl-nodate"><span class="tl-nodate-label">${esc(t('sched.noDate'))}</span>${undated.map(e => `<div class="tl-nodate-item"><span>${esc(e.name)}</span><span class="tl-amt">${fmt(e.amountSen)}</span></div>`).join('')}</div>` : '';
  $('timeline-list').innerHTML = rows + rest || `<div class="empty-state"><p class="empty-title">${esc(t('sched.emptyTitle'))}</p><p>${esc(t('sched.emptyBody'))}</p></div>`;
}
$('tl-prev').onclick = () => { ui.month--; renderTimeline(store.monthlyExpenses()); };
$('tl-next').onclick = () => { ui.month++; renderTimeline(store.monthlyExpenses()); };
$('tl-now').onclick = () => { ui.month = 0; renderTimeline(store.monthlyExpenses()); };

// ---------- Sejarah (Data) ----------
function renderHistory() {
  const h = ui.h, q = h.q.trim().toLowerCase();
  let rows = activity().filter(a => (h.kind === 'all' || a.kind === h.kind) && (!q || a.name.toLowerCase().includes(q) || catLabel(a.category).toLowerCase().includes(q)));
  rows.sort(h.sort === 'old' ? (a, b) => a.at.localeCompare(b.at) : h.sort === 'amount' ? (a, b) => b.amountSen - a.amountSen : (a, b) => b.at.localeCompare(a.at));
  $('hist-count').textContent = t('data.count', { n: rows.length });
  $('hist-list').innerHTML = rows.length ? rows.map(a => `<li><span class="t">${esc(a.name)}</span><span class="s"><span class="pill ${a.kind === 'deleted' ? 'err' : a.kind === 'added' ? 'ok' : 'warn'}">${esc(t(`act.${a.kind}`))}</span>${esc(catLabel(a.category))} · ${esc(fmtDateTimeL(a.at))}</span><span class="v">${fmt(a.amountSen)}</span></li>`).join('')
    : `<li><span class="muted">${esc(t('data.empty'))}</span></li>`;
}
$('hist-search').oninput = e => { ui.h.q = e.target.value; renderHistory(); };
$('hist-filter').onchange = e => { ui.h.kind = e.target.value; renderHistory(); };
$('hist-sort').onchange = e => { ui.h.sort = e.target.value; renderHistory(); };

// ---------- Tetapan ----------
const SYNC_KEY = { off: 'off', connecting: 'connecting', idle: 'idle', syncing: 'syncing', error: 'error', unavailable: 'unavailable' };
const renderSettings = debounce(async () => {
  const st = store.state;
  markLang(); applyTheme();
  const cloudState=!sync.status.email?'cloudLocal':(sync.status.error||['error','unavailable'].includes(sync.status.phase))?'cloudError':sync.status.phase==='idle'&&!st.pending.size?'cloudReady':'cloudPending';
  $('settings-cloud-current').textContent=t('settingsUI.'+cloudState);
  $('settings-cloud').dataset.connection=cloudState==='cloudReady'?'ready':cloudState==='cloudError'?'error':'idle';
  $('record-count').textContent = t('common.items', { n: store.monthlyExpenses().length });
  $('last-backup').textContent = fmtDateTimeL(st.settings.get('_lastBackupAt')?.value);
  const stamps = [...st.expenses.values(), ...[...st.settings.values()].filter(s => !s.key.startsWith('_'))].map(r => r.updatedAt).filter(Boolean).sort();
  $('last-save').textContent = fmtDateTimeL(stamps[stamps.length - 1]);
  $('acct-state').textContent = sync.status.email || t('acc.none');
  $('acct-form').hidden = !!sync.status.email; $('acct-out').hidden = !sync.status.email;
  $('sync-state').textContent = t(`sync.${SYNC_KEY[sync.status.phase] || 'off'}`);
  $('last-sync').textContent = fmtDateTimeL(st.settings.get('_lastSyncedAt')?.value);
  $('pending-count').textContent = t('set.pendingN', { n: st.pending.size });
  $('sync-error').textContent = sync.status.error ? `${t('syncErr.' + sync.explain(sync.status.error))} (${sync.status.error.code || sync.status.error.message || sync.status.error})` : t('sync.noError');
  $('app-version').textContent = APP_VERSION; $('settings-release').textContent='v'+APP_VERSION;
  if (!st.storageOk) { $('storage-state').textContent = t('set.unavailable'); return; }
  const info = await store.storageInfo();
  $('storage-state').textContent = info.persisted === true ? t('set.persisted') : info.persisted === false ? t('set.notPersisted') : t('set.available');
  $('storage-usage').textContent = info.usage != null ? `${(info.usage / 1024).toFixed(0)} KB` : '—';
  const snaps = await store.listSnapshots();
  $('snapshot-list').innerHTML = snaps.length ? snaps.map(s => `<li><div><b>${esc(s.reason && t(`reason.${s.reason}`) !== `reason.${s.reason}` ? t(`reason.${s.reason}`) : s.reason)}</b><span>${esc(fmtDateTimeL(s.createdAt))}${s.count != null ? ` · ${esc(t('set.snapCount', { n: s.count }))}` : ''}</span></div>
    <button type="button" class="secondary-btn" data-snap="${s.id}" data-act="${s.reason === 'data-lama-tak-terbaca' ? 'download' : 'restore'}">${esc(s.reason === 'data-lama-tak-terbaca' ? t('common.download') : t('common.restore'))}</button></li>`).join('')
    : `<li><span class="muted">${esc(t('set.snapEmpty'))}</span></li>`;
}, 120);

$('snapshot-list').onclick = async e => {
  const b = e.target.closest('button[data-snap]'); if (!b) return;
  const id = +b.dataset.snap;
  if (b.dataset.act === 'download') {
    const snap = await store.getSnapshot(id);
    if (snap) downloadText(snap.raw, 'ruang-bajet-data-lama.txt', 'text/plain');
    return;
  }
  const ok = await ask({ title: t('snap.restoreTitle'), body: t('snap.restoreBody'), actions: [{ label: t('common.cancel'), value: false }, { label: t('common.restore'), kind: 'add-btn', value: true }] });
  if (ok) store.restoreSnapshot(id).then(() => toast(t('snap.restored'), { kind: 'ok' })).catch(fail);
};
const doExport = () => exportBackup().then(r => toast(t('toast.exported', { n: r.count }), { kind: 'ok' })).catch(e => toast(t('err.exportFail', { msg: e.message }), { kind: 'error' }));
$('export-btn').onclick = doExport; $('set-export').onclick = doExport;
$('import-btn').onclick = $('set-import').onclick = () => $('import-file').click();
$('set-snapshot').onclick = () => store.createSnapshot().then(() => toast(t('snap.created'), { kind: 'ok' })).catch(fail);
$('import-file').onchange = async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let data;
  try { data = parseBackup(await file.text()); } catch (err) {
    return ask({ title: t('imp.cannot'), eyebrow: t('imp.eyebrow'), body: `<p>${esc(err.message)}</p><p>${esc(t('imp.nothing'))}</p>`, actions: [{ label: t('common.close'), kind: 'add-btn', value: null }] });
  }
  const { stats } = store.planMerge(data);
  const current = store.liveExpenses().length;
  const choice = await ask({
    title: t('imp.title'), eyebrow: t('imp.eyebrow'),
    body: `<dl class="kv"><div><dt>${esc(t('imp.file'))}</dt><dd>${esc(file.name)}</dd></div><div><dt>${esc(t('imp.exported'))}</dt><dd>${esc(fmtDateTimeL(data.meta.exportedAt))}</dd></div><div><dt>${esc(t('imp.schema'))}</dt><dd>v${data.meta.schemaVersion}${data.meta.legacy ? ' ' + esc(t('imp.legacy')) : ''}</dd></div><div><dt>${esc(t('imp.inFile'))}</dt><dd>${stats.total}</dd></div><div><dt>${esc(t('imp.current'))}</dt><dd>${current}</dd></div></dl>
      <p>${t('imp.mergePlan', { added: stats.added, updated: stats.updated, restored: stats.restored, dups: stats.duplicates, same: stats.unchanged })}</p>
      <p>${t('imp.replacePlan', { current, total: stats.total })}</p>`,
    actions: [{ label: t('common.cancel'), value: null }, { label: t('imp.replace'), kind: 'danger-btn', value: 'replace' }, { label: t('imp.merge'), kind: 'add-btn', value: 'merge' }],
  });
  if (choice === 'merge') {
    store.mergeImport(data).then(s => toast(t('imp.done', { added: s.added, updated: s.updated + s.restored, dups: s.duplicates }), { kind: 'ok', ms: 7000 })).catch(fail);
  } else if (choice === 'replace') {
    const sure = await ask({ title: t('imp.replaceTitle'), body: `<p>${esc(t('imp.replaceBody', { current, total: stats.total }))}</p>`, actions: [{ label: t('common.cancel'), value: false }, { label: t('imp.replaceYes'), kind: 'danger-btn', value: true }] });
    if (sure) store.replaceAll(data, 'pra-import-ganti').then(() => toast(t('imp.replaced', { n: stats.total }), { kind: 'ok' })).catch(fail);
  }
};
$('reset-btn').onclick = async () => {
  const ok = await ask({ title: t('reset.title'), body: t('reset.body'), actions: [{ label: t('common.cancel'), value: false }, { label: t('reset.yes'), kind: 'danger-btn', value: true }] });
  if (!ok) return;
  sync.hold.on = true; // henti sync supaya data lama tidak ditulis semula
  let cloudOk = true;
  try { await sync.wipeCloud(); } catch (e) { cloudOk = false; console.warn('[reset] awan', e); }
  try {
    await store.wipeAll();
    if (sync.status.email) await sync.signOutAccount().catch(() => {});
    ['rb-acct', 'rb-skip', 'rb-name'].forEach(k => { try { localStorage.removeItem(k); } catch { /* */ } });
    sessionStorage.setItem('rb-reset-msg', cloudOk ? 'ok' : 'cloud');
    location.hash = 'utama'; freshReload();
  } catch (e) { sync.hold.on = false; fail(e); }
};
// Muat semula paksa: buang Cache Storage + service worker, lalu buka URL berparameter supaya HTML/CSS/JS terkini diambil.
async function freshReload() {
  try {
    if ('caches' in window) await Promise.all((await caches.keys()).map(k => caches.delete(k)));
    if (navigator.serviceWorker) await Promise.all((await navigator.serviceWorker.getRegistrations()).map(r => r.unregister()));
  } catch (e) { console.warn('[cache]', e); }
  location.replace(`${location.pathname}?r=${Date.now()}${location.hash}`);
}
// Kosongkan cache: hanya Cache Storage + service worker. IndexedDB (rekod kewangan) tidak disentuh.
$('clear-cache').onclick = async () => {
  const ok = await ask({ title: t('cache.title'), body: t('cache.body'), actions: [{ label: t('common.cancel'), value: false }, { label: t('cache.yes'), kind: 'add-btn', value: true }] });
  if (!ok) return;
  await freshReload();
};
const loadSeed = msg => store.replaceAll(fromLegacy(store.SEED), 'pra-set-semula').then(() => { ui.filter = ALL; toast(msg, { kind: 'ok' }); }).catch(fail);
const acct = fn => async () => {
  const email = $('acct-email').value.trim(), pw = $('acct-pass').value;
  if (!email || pw.length < 6) return toast(t('acc.errFields'), { kind: 'error' });
  const btns = [$('acct-signup'), $('acct-signin')]; btns.forEach(b => { b.disabled = true; });
  try { await fn(email, pw); $('acct-pass').value = ''; prefSet('rb-acct', '1'); hideGate(); toast(t('acc.ok'), { kind: 'ok' }); }
  catch (e) { toast(t(`accErr.${sync.explainAuth(e)}`), { kind: 'error', ms: 9000 }); }
  finally { btns.forEach(b => { b.disabled = false; }); renderSettings(); }
};
$('acct-signup').onclick = acct(sync.signUp);
$('acct-signin').onclick = acct(sync.signIn);
$('acct-out').onclick = () => sync.signOutAccount().then(() => { try { localStorage.removeItem('rb-acct'); } catch { /* */ } renderSettings(); showGate(); }).catch(e => toast(t(`accErr.${sync.explainAuth(e)}`), { kind: 'error' }));
$('sync-btn').onclick = () => sync.syncNow().then(() => toast(sync.status.phase === 'idle' ? t('toast.syncOk') : t('toast.syncFail'), { kind: sync.status.phase === 'idle' ? 'ok' : 'error' }));

// ---------- Senarai komitmen ----------
$('category-summary').onclick = e => { const b = e.target.closest('[data-cat]'); if (b) { ui.filter = b.dataset.cat; renderExpenses(store.monthlyExpenses()); } };
$('expense-search').oninput = e => { ui.query = e.target.value; renderExpenses(store.monthlyExpenses()); };
$('expense-sort').onchange = e => { ui.sort = e.target.value; renderExpenses(store.monthlyExpenses()); };
$('expense-empty').onclick = e => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'add') openModal();
  if (act === 'seed') loadSeed(t('commit.seeded'));
  if (act === 'clear') { ui.filter = ALL; ui.query = ''; $('expense-search').value = ''; renderExpenses(store.monthlyExpenses()); }
};
function rowAction(b) {
  const id = b.dataset.id, rec = store.state.expenses.get(id);
  if (!rec) return;
  if (b.dataset.act === 'amount') { editMonthAmount(id); return; }
  if (b.dataset.act === 'tick') {
    const row=store.monthlyExpenses().find(x=>x.id===id);
    if(!row)return;
    if(row.estimated){editMonthAmount(id,true);return;}
    ui.pulse = id; setTimeout(() => { if (ui.pulse === id) ui.pulse = null; }, 900);
    guard(store.setBillPaid(id, !row.paid));
  }
  if (b.dataset.act === 'edit') openModal(id);
  if (b.dataset.act === 'delete') store.deleteExpense(id).then(() => toast(t('commit.deleted', { name: rec.name }), { action: { label: t('common.undo'), fn: () => guard(store.restoreExpense(id)) } })).catch(fail);
}
$('expense-list').onclick = e => { const b = e.target.closest('button[data-act]'); if (b) rowAction(b); };
$('recurring-list').onclick = e => { const b = e.target.closest('button[data-act]'); if (b) rowAction(b); };
document.querySelector('[data-act=add-rec]').onclick = () => openModal();

// ---------- Borang item ----------
function fillCategorySelect() {
  const sel = $('expense-category'), cur = sel.value;
  sel.innerHTML = CATEGORIES.map(c => `<option value="${esc(c)}">${esc(catLabel(c))}</option>`).join('');
  if (cur && ![...sel.options].some(o => o.value === cur)) sel.add(new Option(catLabel(cur), cur));
  if (cur) sel.value = cur;
}
function setupSelects() { /* <option data-i18n> sudah diterjemah oleh applyI18n */ }
function updateModeForm(){
  const variable=document.querySelector('input[name="bill-mode"]:checked')?.value==='variable';
  $('expense-amount-label').textContent=t(variable?'variable.estimate':'form.amount');
  $('bill-mode-hint').textContent=t(variable?'variable.templateNote':'variable.fixedNote');
}
document.querySelectorAll('input[name="bill-mode"]').forEach(el=>el.onchange=updateModeForm);
let monthAmountBusy=false;
$('dialog-body').addEventListener('input',e=>{
  if(e.target.id==='month-actual'&&F.parseBillAmount(e.target.value)!==null){
    $('month-actual-error').hidden=true;
    e.target.removeAttribute('aria-invalid');
  }
});
async function editMonthAmount(id, recordPaid=false,period=THIS_YM()){
  const ym=period,row=store.monthlyExpenses(ym).find(x=>x.id===id);
  if(monthAmountBusy||dialogResolve||!row||row.mode!=='variable'||row.paid)return;
  monthAmountBusy=true;
  let amountSen=null;
  try {
    const ok=await ask({
      title:t(recordPaid?'pay.markTitle':'variable.monthTitle'),eyebrow:ymLabel(ym),
      body:`<p><b>${esc(row.name)}</b></p><label>${esc(t('variable.actual'))}<input id="month-actual" type="text" inputmode="decimal" autocomplete="off" value="${(row.amountSen/100).toFixed(2)}" aria-describedby="month-actual-hint month-actual-error"></label><p class="fine" id="month-actual-hint">${esc(t(row.estimated?'variable.prefilled':'variable.monthNote'))}</p>${recordPaid?`<p class="fine">${esc(t('pay.markNote'))}</p>`:''}<p class="form-error" id="month-actual-error" role="alert" hidden></p>`,
      actions:[{label:t('common.cancel'),value:false},{label:t(recordPaid?'variable.confirmPaid':'common.save'),kind:'add-btn',value:true}],
      validate(value){
        if(!value)return true;
        amountSen=F.parseBillAmount($('month-actual').value);
        $('month-actual-error').hidden=amountSen!==null;
        if(amountSen===null){$('month-actual-error').textContent=t('variable.invalidAmount');$('month-actual').setAttribute('aria-invalid','true');$('month-actual').focus();return false;}
        return true;
      }
    });
    if(!ok)return;
    if(recordPaid){
      ui.pulse=id;setTimeout(()=>{if(ui.pulse===id)ui.pulse=null;},900);
      await store.setBillPaid(id,true,ym,amountSen);
      toast(t('pay.marked'),{kind:'ok',action:{label:t('common.undo'),fn:()=>guard(store.setBillPaid(id,false,ym))}});
    }else{
      await store.setBillMonthAmount(id,ym,amountSen);
      toast(t('variable.saved'),{kind:'ok'});
    }
  }catch(e){fail(e);}finally{monthAmountBusy=false;}
}
function openModal(id = null) {
  const rec = id ? store.state.expenses.get(id) : null;
  ui.editing = rec ? id : null;
  $('modal-title').textContent = t(rec ? 'form.titleEdit' : 'form.titleNew');
  $('expense-name').value = rec?.name ?? '';
  fillCategorySelect();
  const sel = $('expense-category'), cat = rec?.category ?? 'Lain-lain';
  if (![...sel.options].some(o => o.value === cat)) sel.add(new Option(catLabel(cat), cat));
  sel.value = cat;
  document.querySelector(`input[name="bill-mode"][value="${rec?.mode==='variable'?'variable':'fixed'}"]`).checked=true;
  updateModeForm();
  $('expense-amount').value = rec ? rec.amountSen / 100 : '';
  $('expense-dueday').value = rec?.dueDay ?? '';
  $('expense-error').hidden = true;
  $('expense-submit').disabled = false;
  $('modal').classList.add('open');
  $('expense-name').focus();
}
function closeModal() { $('modal').classList.remove('open'); }
$('expense-form').onsubmit = async e => {
  e.preventDefault();
  const btn = $('expense-submit');
  if (btn.disabled) return; // elak hantar berganda
  const err = msg => { $('expense-error').textContent = msg; $('expense-error').hidden = false; };
  const name = $('expense-name').value.trim();
  const amountRaw = $('expense-amount').value.trim(), dueRaw = $('expense-dueday').value.trim();
  const amount = Number(amountRaw), due = dueRaw === '' ? null : Number(dueRaw);
  if (!name) return err(t('form.errName'));
  if (amountRaw === '' || !Number.isFinite(amount) || amount < 0 || amount > 1e10) return err(t('form.errAmount'));
  if (due !== null && !(Number.isInteger(due) && due >= 1 && due <= 31)) return err(t('form.errDay'));
  const fields = { name, category: $('expense-category').value, amountSen: toSen(amount), dueDay: due, mode:document.querySelector('input[name="bill-mode"]:checked').value };
  // Elak pendua (nama + kategori + jumlah sama) — termasuk bayaran berulang.
  const key = f => `${f.name.toLowerCase()}|${f.category}|${f.amountSen}`;
  if (store.liveExpenses().some(x => x.id !== ui.editing && key(x) === key(fields))) return err(t('form.errDup'));
  btn.disabled = true; btn.textContent = t('form.saving');
  try {
    await (ui.editing ? store.updateExpense(ui.editing, fields) : store.addExpense(fields));
    closeModal();
    toast(t(ui.editing ? 'commit.itemUpdated' : 'commit.itemAdded'), { kind: 'ok', ms: 2500 });
  } catch (ex) { err(t('form.errSave', { msg: ex.message })); }
  finally { btn.disabled = false; btn.textContent = t('form.submit'); }
};
$('add-expense').onclick = () => openModal();
$('close-modal').onclick = closeModal;
$('cancel-modal').onclick = closeModal;
$('modal').onclick = e => { if (e.target.id === 'modal') closeModal(); };

// ---------- Halaman log masuk (gate) ----------
const gateEl = $('gate');
function showGate() { gateEl.hidden = false; document.body.classList.add('gate-open'); }
function hideGate() { gateEl.hidden = true; document.body.classList.remove('gate-open'); queueMicrotask(openQueuedBankSetup); }
const gateDo = fn => async () => {
  const email = $('g-email').value.trim(), pw = $('g-pass').value, err = $('gate-err');
  err.hidden = true;
  if (!email || pw.length < 6) { err.textContent = t('acc.errFields'); err.hidden = false; return; }
  const btns = [$('g-signin'), $('g-signup')]; btns.forEach(b => { b.disabled = true; });
  try { await fn(email, pw); $('g-pass').value = ''; prefSet('rb-acct', '1'); hideGate(); toast(t('acc.ok'), { kind: 'ok' }); }
  catch (e) { err.textContent = t(`accErr.${sync.explainAuth(e)}`); err.hidden = false; }
  finally { btns.forEach(b => { b.disabled = false; }); renderSettings(); }
};
$('g-signin').onclick = gateDo(sync.signIn);
$('g-signup').onclick = gateDo(sync.signUp);
$('g-skip').onclick = () => { prefSet('rb-skip', '1'); hideGate(); };
$('gate-form').onsubmit = e => { e.preventDefault(); $('g-signin').click(); };

// ---------- Edit angka terus dari Utama ----------
document.querySelectorAll('[data-edit]').forEach(b => {
  b.onclick = async () => {
    const key = b.dataset.edit, label = t(key === 'incomeSen' ? 'home.income' : 'home.target');
    const ok = await ask({ title: label, eyebrow: t('fig.eyebrow'),
      body: `<label>${esc(label)} (RM)<input id="fig-input" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(senToInput(store.getSetting(key)))}"></label><p class="fine">${esc(t('fig.hint'))}</p>`,
      actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), kind: 'add-btn', value: true }] });
    if (!ok) return;
    const v = Number($('fig-input').value);
    if (!Number.isFinite(v) || v < 0) return toast(t('form.errAmount'), { kind: 'error' });
    guard(store.setSetting(key, toSen(v))).then(() => toast(t('toast.figSaved'), { kind: 'ok', ms: 2000 }));
  };
});

// ---------- Tetapan rutin (auto-simpan dengan debounce) ----------
const savers = {};
const saveSetting = (key, read) => {
  savers[key] ||= debounce(() => { savers[key].dirty = false; guard(store.setSetting(key, read())); }, 450);
  savers[key].dirty = true;
  return savers[key];
};
const num = id => Math.max(0, Number($(id).value) || 0);
const readCommute = () => ({ distance: num('distance'), days: Math.min(31, Math.round(num('days'))), efficiency: num('efficiency'), fuelPriceSen: toSen(num('fuel-price')), roundTrip: $('round-trip').checked });
const bind = (id, key, read) => {
  $(id).addEventListener('input', () => saveSetting(key, read)());
  $(id).addEventListener('change', () => saveSetting(key, read).flush());
};
bind('income-input', 'incomeSen', () => toSen(num('income-input')));
bind('savings-target', 'targetSen', () => toSen(num('savings-target')));
['distance', 'days', 'efficiency', 'fuel-price', 'round-trip'].forEach(id => bind(id, 'commute', readCommute));
const flushAll = () => Object.values(savers).forEach(s => { if (s.dirty) s.flush(); });
addEventListener('pagehide', flushAll);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushAll(); });

// ---------- Navigasi (AppShell) ----------
const TABS = ['utama', 'akaun', 'transaksi', 'bajet', 'komitmen', 'rancang', 'laporan', 'jadual', 'rutin', 'data', 'tetapan'];
const nav = $('app-nav'), navInd = nav.querySelector('.nav-ind');
const navLinks = [...nav.querySelectorAll('a[data-tab]')];
const views = [...document.querySelectorAll('.view')];
let curTab = null;
function moveIndicator() {
  const a = navLinks.find(l => l.dataset.tab === curTab && l.offsetParent !== null);
  if (!a) { navInd.style.opacity = '0'; return; }
  navInd.style.opacity = '';
  navInd.style.setProperty('--x', `${a.offsetLeft}px`);
  navInd.style.setProperty('--w', `${a.offsetWidth}px`);
  if (!navInd.classList.contains('ready')) requestAnimationFrame(() => navInd.classList.add('ready'));
}
function replayHome() {
  const bars = ['balance-bar', 'hb-savings', 'hb-burden', 'hb-paid'].map($);
  const arc = $('health-arc'), all = [...bars, arc];
  all.forEach(el => { el.style.transition = 'none'; });
  arc.style.strokeDashoffset = 251.2;
  bars.forEach(el => el.style.setProperty('--p', 0));
  void arc.getBoundingClientRect();
  requestAnimationFrame(() => {
    all.forEach(el => { el.style.transition = ''; });
    if (curTab !== 'utama') return;
    ui.replay = true; renderHome(store.monthlyExpenses()); ui.replay = false;
  });
}
const TITLE_KEY = { akaun:'nav.accounts', utama: 'nav.home', transaksi: 'nav.transactions', bajet: 'nav.budget', rancang: 'nav.plan', laporan: 'nav.report', komitmen: 'nav.commitments', jadual: 'nav.schedule', rutin: 'nav.routine', data: 'nav.data', tetapan: 'nav.profile' };
function setTitle() { if (!curTab) return; const el = $('page-title'); el.textContent = t(TITLE_KEY[curTab]); el.classList.add('swap'); }
document.addEventListener('langchange', setTitle);
// Menu sisi (Data & Tetapan) + butang tambah
const drawer = $('drawer');
function drawerSet(open) { drawer.classList.toggle('open', open); drawer.setAttribute('aria-hidden', String(!open)); $('menu-btn').setAttribute('aria-expanded', String(open)); if (open) drawer.querySelector('a')?.focus(); else if (document.activeElement && drawer.contains(document.activeElement)) $('menu-btn').focus(); }
$('menu-btn').onclick = () => drawerSet(!drawer.classList.contains('open'));
drawer.addEventListener('click', e => { if (e.target.closest('[data-close]')) drawerSet(false); });
addEventListener('keydown', e => { if (e.key === 'Escape' && drawer.classList.contains('open')) drawerSet(false); });
$('top-add').onclick = () => (curTab === 'komitmen' ? openModal() : openTx());
$('nav-fab').onclick = () => openTx();
$('drawer-ver').textContent = `v${APP_VERSION}`;
function showTab(tab) {
  if (!TABS.includes(tab)) tab = 'utama';
  if (tab === curTab) return;
  const first = !curTab;
  curTab = tab; if (tab === 'rancang') renderPlan(); if (tab === 'laporan') renderReport();
  views.forEach(v => {
    const on = v.dataset.tab === tab;
    v.hidden = !on;
    v.classList.remove('entering');
    clearTimeout(v._t);
    if (on) { v.classList.add('entering'); v._t = setTimeout(() => v.classList.remove('entering'), 180); }
  });
  navLinks.forEach(a => (a.dataset.tab === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  $('settings-link').toggleAttribute('aria-current', tab === 'tetapan');
  setTitle();
  $('top-add').hidden = !['utama', 'akaun', 'transaksi', 'bajet', 'komitmen'].includes(tab);
  moveIndicator();
  window.scrollTo({ top: 0, behavior: 'instant' });
  if (tab === 'utama' && !first && store.state.ready) renderHomeCompact();
}
// Tahan & seret pada bar navigasi (gaya iOS): penunjuk kaca mengikut jari, lepas = pilih tab.
(() => {
  let drag = null, suppress = false;
  const linkAt = x => navLinks.find(l => l.offsetParent && x >= l.getBoundingClientRect().left && x <= l.getBoundingClientRect().right);
  const horizontal = () => matchMedia('(max-width:1023.98px)').matches;
  nav.addEventListener('pointerdown', e => {
    if (!horizontal() || !e.isPrimary || e.target.closest('.nav-fab') || (e.pointerType === 'mouse' && e.button !== 0)) return;
    drag = { x0: e.clientX, id: e.pointerId, on: false, timer: setTimeout(() => begin(), 180) };
  });
  function begin() {
    if (!drag || drag.on) return;
    drag.on = true; suppress = true;
    nav.setPointerCapture?.(drag.id);
    navInd.classList.add('dragging');
  }
  nav.addEventListener('pointermove', e => {
    if (!drag) return;
    if (!drag.on && Math.abs(e.clientX - drag.x0) > 6) begin();
    if (!drag.on) return;
    const nr = nav.getBoundingClientRect(), w = navInd.offsetWidth;
    const left = Math.max(4, Math.min(nr.width - w - 4, e.clientX - nr.left - w / 2));
    navInd.style.setProperty('--x', `${left}px`);
    const hov = linkAt(e.clientX);
    navLinks.forEach(l => l.toggleAttribute('data-hover', l === hov));
    drag.hov = hov;
  });
  const end = e => {
    if (!drag) return;
    clearTimeout(drag.timer);
    const d = drag; drag = null;
    navLinks.forEach(l => l.removeAttribute('data-hover'));
    if (!d.on) return;
    navInd.classList.remove('dragging');
    const target = e.type==='pointercancel'?null:(d.hov || linkAt(e.clientX) || {}).dataset?.tab;
    if (target && target !== curTab) location.hash = target; else moveIndicator();
    setTimeout(() => { suppress = false; }, 50);
  };
  nav.addEventListener('pointerup', end);
  nav.addEventListener('pointercancel', end);
  nav.addEventListener('click', e => { if (suppress) { e.preventDefault(); e.stopPropagation(); } }, true);
  nav.addEventListener('contextmenu', e => e.preventDefault());
  nav.addEventListener('dragstart', e => e.preventDefault());
})();
document.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => { location.hash = b.dataset.go; }; });
addEventListener('hashchange', () => { if(takeBankSetupHash()){openQueuedBankSetup();return;} showTab(location.hash.slice(1)); });
addEventListener('resize', moveIndicator);
if (document.fonts?.ready) document.fonts.ready.then(moveIndicator);
// Papan kekunci mobile: sorok nav supaya tidak menutup medan (tidak mengubah susun atur).
if (window.visualViewport) {
  const kb = () => {
    const open = visualViewport.height < innerHeight * 0.75 && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName || '');
    document.body.classList.toggle('kb-open', open);
  };
  visualViewport.addEventListener('resize', kb);
  document.addEventListener('focusout', () => setTimeout(kb, 80));
}

// ---------- Tarik untuk segar semula ----------
(() => {
  let startY = 0, pulling = false;
  const ind = $('ptr-indicator'), THRESHOLD = 72;
  document.addEventListener('touchstart', e => { startY = scrollY === 0 && !document.querySelector('.modal-backdrop.open') ? e.touches[0].clientY : 0; }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!startY) return;
    const dy = e.touches[0].clientY - startY;
    if (dy > 0 && scrollY === 0) {
      pulling = true;
      const p = Math.min(dy / THRESHOLD, 1);
      ind.style.transform = `translateX(-50%) translateY(${Math.min(dy * 0.45, 42)}px)`;
      ind.style.opacity = p;
      ind.querySelector('.ptr-arrow').style.transform = `rotate(${p * 180}deg)`;
    }
  }, { passive: true });
  document.addEventListener('touchend', async () => {
    if (!pulling) { startY = 0; return; }
    pulling = false; startY = 0;
    if (parseFloat(ind.style.opacity || 0) >= 0.9) {
      ind.classList.add('loading');
      await sync.syncNow();
      toast(sync.status.phase === 'idle' ? t('toast.ptrOk') : t('toast.ptrFail'), { kind: sync.status.phase === 'idle' ? 'ok' : 'info', ms: 2500 });
    }
    ind.style.transform = ''; ind.style.opacity = '0'; ind.classList.remove('loading');
  });
})();


// ═══ Ruang Bajet 5.0: lejar, dashboard sebenar, bajet, Safe-to-Spend ═══
const THIS_YM = () => F.periodMonth(F.dateStr());
Object.assign(ui, { dm: THIS_YM(), tm: THIS_YM(), bm: THIS_YM(), tq: '', tk: 'all', ts: 'new', txEditing: null, txKind: 'expense', txBusy: false });
const ymLabel = ym => { const [y, m] = ym.split('-').map(Number); return monthYear(new Date(y, m - 1, 1)); };
const tr = (k, fallback) => { const v = t(k); return v === k ? fallback : v; };
const catName = (kind, c) => (kind === 'income' ? tr(`src.${c}`, c) : tr(`lc.${c}`, c));
const KIND_ICON = { income: '↑', expense: '↓', transfer: '⇄', refund: '↺', adjustment: '±' };
const signed = x => (x.kind === 'income' || x.kind === 'refund' || (x.kind === 'adjustment' && x.sign > 0) ? '+' : x.kind === 'transfer' ? '' : '−');
const ledger = () => store.liveLedger();
const monthStep = (key, el, d) => { ui[key] = F.shiftMonth(ui[key], d); if(key==='dm')expandedBills=false; render(); };
[['dm', 'dm'], ['tm', 'tx'], ['bm', 'bud']].forEach(([key, p]) => { $(`${p}-prev`).onclick = () => monthStep(key, null, -1); $(`${p}-next`).onclick = () => monthStep(key, null, 1); });

let renderedMonth = THIS_YM(), renderedDay = F.dateStr();
function checkMonth() {
  const next = THIS_YM();
  const day = F.dateStr();
  if (next === renderedMonth && day === renderedDay) return;
  renderedDay = day;
  for (const k of ['dm','tm','bm','cm','rm']) if (ui[k] === renderedMonth) ui[k] = next;
  renderedMonth = next; render();
}
setInterval(checkMonth, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkMonth(); });
$('d-add-income').onclick = () => openTx(null, 'income');
let expandedBills = false, priorityBusy = false;
$('payday-edit').onclick = async () => {
  const p = store.getSetting('payday') || {};
  const ok = await ask({title:t('pay.editTitle'),eyebrow:t('pay.title'),body:`<div class="field-grid"><label>${esc(t('pay.dayField'))}<input id="payday-day" type="number" inputmode="numeric" min="1" max="31" step="1" value="${esc(p.day || '')}"></label><label>${esc(t('pay.amountField'))}<input id="payday-amount" type="number" inputmode="decimal" min="0" step=".01" value="${esc(senToInput(p.amountSen))}"></label></div><p class="fine">${esc(t('pay.editHint'))}</p>`,actions:[{label:t('common.cancel'),value:false},{label:t('common.save'),kind:'add-btn',value:true}]});
  if (!ok) return;
  const raw=$('payday-day').value.trim(), day=raw===''?0:Number(raw), amount=Number($('payday-amount').value || 0);
  if (!Number.isInteger(day)||day<0||day>31||!Number.isFinite(amount)||amount<0||amount>1e10) return toast(t('pay.invalid'),{kind:'error'});
  try { await store.setSetting('payday',{day,amountSen:toSen(amount)}); toast(t('toast.figSaved'),{kind:'ok'}); } catch(e){fail(e);}
};
$('salary-add').onclick = () => {
  const today=F.dateStr(), expected=ledger().filter(x=>x.kind==='income'&&x.category==='gaji'&&(x.status==='expected'||x.date>today)&&x.date>=F.periodRange(THIS_YM()).start).sort((a,b)=>a.date.localeCompare(b.date))[0];
  if(expected){openTx(expected.id);$('tx-status').value='received';$('tx-date').value=today;}
  else {openTx(null,'income');setTxKind('income','gaji');}
};
$('d-debt-link').onclick = () => {ui.pt='debts'; location.hash='rancang'; renderPlan();};
$('d-goal-link').onclick = () => {ui.pt='goals'; location.hash='rancang'; renderPlan();};
$('first-bill').onclick=()=>document.querySelector('.priority-panel').scrollIntoView({behavior:reduceMotion.matches?'instant':'smooth',block:'start'});
$('priority-toggle').onclick=()=>{expandedBills=!expandedBills;renderDash(store.monthlyExpenses(ui.dm,true));};
$('monthly-due').onclick=async e=>{
  const b=e.target.closest('button[data-priority-id]');
  if(!b||priorityBusy||ui.dm!==THIS_YM())return;
  const period=b.dataset.period||ui.dm;
  const rec=store.monthlyExpenses(period).find(x=>x.id===b.dataset.priorityId);
  if(!rec||rec.deleted||rec.paid)return;
  if(rec.estimated){await editMonthAmount(rec.id,true,period);return;}
  // Confirm explicit recording; no actual bank transfer is initiated.
  priorityBusy=true;
  try {
    const ok=await ask({title:t('pay.markTitle'),body:`<p>${esc(rec.name)} · <b>${fmt(rec.amountSen)}</b></p><p class="fine">${esc(t('pay.markNote'))}</p>`,actions:[{label:t('common.cancel'),value:false},{label:t('pay.mark'),kind:'add-btn',value:true}]});
    if(!ok)return;
    if(ui.dm!==THIS_YM())return;
    await store.setBillPaid(rec.id,true,period);
    toast(t('pay.marked'),{kind:'ok',action:{label:t('common.undo'),fn:()=>guard(store.setBillPaid(rec.id,false,period))}});
  }catch(x){fail(x);}finally{priorityBusy=false;}
};
function renderPayday(all,list,ym,today,current){
  const p=F.paydayInfo(all,store.getSetting('payday')?.day?store.getSetting('payday'):{day:28},today);
  const dateLabel=p.date?new Intl.DateTimeFormat(getLang()==='ms'?'ms-MY':'en-MY',{day:'numeric',month:'long',...(p.date.slice(0,4)!==today.slice(0,4)?{year:'numeric'}:{})}).format(new Date(p.date+'T00:00:00')):t('pay.noDate');
  $('payday-heading').textContent=dateLabel;
  $('payday-status').textContent=p.days===null?t('pay.setDate'):p.days<0?t('pay.late',{n:-p.days}):p.days===0?t('pay.today'):t('pay.days',{n:p.days});
  $('payday-status').dataset.late=String(p.days<0);
  $('payday-expected').textContent=p.amountSen===null?'—':fmt(p.amountSen);
  $('payday-received').textContent=fmt(p.receivedSen);
  $('payday-source').textContent=t(p.source==='ledger'?'pay.sourceLedger':p.source==='schedule'?'pay.sourcePlan':'pay.sourceNone');
  $('payday-card').hidden=false;
  $('d-view-all').hidden=!current;
  $('priority-totals').hidden=!current;
  $('priority-kicker').textContent=t(current?'pay.action':'pay.selected');
  $('priority-heading').textContent=t(current?'pay.priority':'pay.selectedTitle');
  $('pay-finances').hidden=false;
  $('sts-fold').hidden=!current;
  const pr=F.prioritizeBills(current?[...store.arrears(ym),...list]:list,ym,today,current?p.date:'',28);
  const first=pr.rows[0]; $('first-bill').hidden=!current||!first;
  $('first-bill-name').textContent=first?.name||'—'; $('first-bill-amount').textContent=first?(first.estimated?'≈ ':'')+fmt(first.amountSen):'—';
  $('priority-urgent').textContent=(pr.rows.some(b=>b.estimated&&['late','today'].includes(b.status))?'≈ ':'')+fmt(pr.overdueSen);
  $('priority-before-card').hidden=pr.beforePaySen===null;
  $('priority-before').textContent=pr.beforePaySen===null?'—':(pr.rows.some(b=>b.estimated&&b.date&&b.date<=p.date)?'≈ ':'')+fmt(pr.beforePaySen);
  const rows=expandedBills?pr.rows:pr.rows.slice(0,4);
  const toggle=$('priority-toggle');toggle.hidden=pr.rows.length<=4;
  toggle.textContent=expandedBills?t('pay.showLess'):t('pay.showMore',{n:pr.rows.length-4});
  $('monthly-due').innerHTML=rows.length?rows.map((b,i)=>{
    const tag=b.period&&b.period<ym?t('cycle.arrears')+' · '+ymLabel(b.period):current?t('pay.'+(b.status==='late'?'lateBill':b.status)):b.date?t('pay.scheduled'):t('pay.undated');
    const date=b.date?fmtDate(new Date(b.date+'T00:00:00')):t('pay.undated');
    return `<li class="priority-${current?b.status:'later'}"><span class="priority-order" aria-hidden="true">${String(i+1).padStart(2,'0')}</span><div class="due-info"><b>${esc(b.name)}</b><small>${b.date?esc(date)+' ':''}<span class="priority-tag">${esc(tag)}</span></small></div><div class="priority-amount"><strong>${b.estimated?'≈ ':''}${fmt(b.amountSen)}</strong>${current?`<button type="button" class="priority-paid${b.estimated?' estimate-action':''}" data-priority-id="${esc(b.id)}" data-period="${esc(b.period||ym)}" aria-label="${esc(t('pay.mark')+': '+b.name)}">${esc(t('pay.mark'))}</button>`:''}</div></li>`;
  }).join(''):`<li class="muted">${esc(t('month.noBills'))}</li>`;
}
function renderBillVisual(list,current){
  const fixed=list.filter(b=>b.mode!=='variable'),variable=list.filter(b=>b.mode==='variable'),pending=variable.filter(b=>b.estimated);
  const fs=sum(fixed),vs=sum(variable),total=fs+vs,ratio=total?fs/total*100:0;
  const chart=$('bill-visual');
  chart.style.setProperty('--fixed-pct',ratio);
  chart.style.setProperty('--variable-pct',total?100-ratio:0);
  tween($('bill-ring-count'),list.length,n=>String(Math.round(n)));
  tween($('bill-fixed-total'),fs);tween($('bill-variable-total'),vs,n=>(pending.length?'≈ ':'')+fmt(n));
  $('variable-manage').hidden=!current;
  $('bill-estimate-row').hidden=!pending.length;
  $('bill-estimate-note').hidden=!pending.length;
  $('bill-estimate-count').textContent=t('variable.pending',{n:pending.length});
  $('bill-estimate-total').textContent='≈ '+fmt(sum(pending));
  $('d-bills-left').closest('.month-hero').classList.toggle('has-estimates',!!pending.length);
}
let coachCut=10,coachFacts=null,coachSignature='',coachRunning=false;
function studentProfile(){return S.normalizeStudentProfile(store.getSetting('studentProfile'));}
function budgetProfile(ym=THIS_YM()){const r=F.periodRange(ym);return S.effectiveStudentProfile(studentProfile(),commute(),F.dayDiff(r.end,r.start)+1);}
const studentFields=['breakfast','lunch','dinner','transport','essential'];
$('student-edit').onclick=async()=>{
  if(dialogResolve)return;
  const p=studentProfile();
  let newProfile=null;
  const pending=ask({title:t('student.profileTitle'),body:`<label>${esc(t('student.profileMode'))}<select id="student-profile-mode">${['student','working','personal'].map(k=>`<option value="${k}" ${p.mode===k?'selected':''}>${esc(t('student.mode.'+k))}</option>`).join('')}</select></label><label>${esc(t('student.area'))}<input id="student-profile-area" type="text" maxlength="80" value="${esc(p.area)}"></label><label>${esc(t('student.budgetMode'))}<select id="student-budget-mode"><option value="auto" ${p.budgetMode==='auto'?'selected':''}>${esc(t('student.autoMode'))}</option><option value="manual" ${p.budgetMode==='manual'?'selected':''}>${esc(t('student.manualMode'))}</option></select></label><p class="fine">${esc(t('student.autoExplanation'))}</p><div class="student-form-grid" id="student-manual-fields" ${p.budgetMode==='manual'?'':'hidden'}>${studentFields.map(k=>`<label>${esc(t('student.'+k))} (RM)<input id="student-profile-${k}" type="text" inputmode="decimal" autocomplete="off" value="${(p[k+'Sen']/100).toFixed(2)}"></label>`).join('')}</div><p class="fine">${esc(t('student.transportNote'))}</p><p class="form-error" id="student-profile-error" role="alert" hidden></p>`,actions:[{label:t('common.cancel'),value:false},{label:t('common.save'),kind:'add-btn',value:true}],validate(value){
    if(!value)return true;
    const profile={...p,mode:$('student-profile-mode').value,area:$('student-profile-area').value.trim(),budgetMode:$('student-budget-mode').value};
    for(const k of profile.budgetMode==='manual'?studentFields:[]){
      const n=F.parseBillAmount($('student-profile-'+k).value);
      if(n===null||n>1e7){$('student-profile-error').hidden=false;$('student-profile-error').textContent=t('student.invalid');$('student-profile-'+k).focus();return false;}
      profile[k+'Sen']=n;
    }
    newProfile=S.normalizeStudentProfile(profile);return true;
  }});
  $('student-budget-mode').onchange=()=>$('student-manual-fields').hidden=$('student-budget-mode').value!=='manual';
  const ok=await pending;
  if(ok)try{await store.setSetting('studentProfile',newProfile);toast(t('student.saved'),{kind:'ok'});}catch(e){fail(e);}
};
$('student-setup-cash').onclick=()=>$('sts-setup').click();
$('student-setup-pay').onclick=()=>$('payday-edit').click();
function renderStudent(v){
  const p=v.bank?.budgetProfile||budgetProfile(),plan=S.studentPlan(p,v.dailySen,v.days),a=plan.allocation;
  if(v.bank&&a){a.food=Math.floor(v.bank.food/v.bank.days);a.transport=Math.floor(v.bank.transport/v.bank.days);a.essential=Math.floor(v.bank.essential/v.bank.days);a.surplus=Math.floor(v.bank.buffer/v.bank.days);plan.gapSen=Math.ceil((v.bank.targets.food-v.bank.food+v.bank.targets.transport-v.bank.transport+v.bank.targets.essential-v.bank.essential)/v.bank.days);}
  $('student-mode').textContent=t('student.modeLabel.'+p.mode)+' · '+t(p.budgetMode==='auto'?'student.autoMode':'student.manualMode');
  $('student-area').textContent=p.area||t('student.areaUnset');
  $('student-food-link').hidden=!p.area;
  if(p.area)$('student-food-link').href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent((p.mode==='student'?'kafeteria dan makanan bajet ':'makanan bajet ')+p.area);
  $('student-target').textContent=fmt(plan.targetSen);
  const cover=a?(plan.targetSen===0?100:Math.min(100,(a.food+a.transport+a.essential)/plan.targetSen*100)):0;
  $('student-coverage').textContent=a?Math.round(cover)+'%':'—';
  $('coach-panel').style.setProperty('--student-cover',cover);
  const state=!a?'pending':plan.gapSen>0?'short':'covered';
  $('student-status').dataset.state=state;$('student-status').textContent=t('student.state.'+state);
  const amt=(id,n)=>{if(n===null||n===undefined){cancelAnimationFrame($(id)._raf);delete $(id)._v;$(id).textContent='—';}else tween($(id),n,x=>(v.estimates?'≈ ':'')+fmt(x));};
  for(const [key,target] of [['food',plan.foodTarget],['transport',p.transportSen],['essential',p.essentialSen]]){
    amt('student-'+key,a?.[key]);$('student-'+key+'-target').textContent=t('student.target',{amt:fmt(target)});
  }
  amt('student-surplus',a?.surplus);
  const total=a?Math.max(a.food+a.transport+a.essential+a.surplus+plan.gapSen,plan.targetSen):0;
  for(const k of ['food','transport','essential','surplus'])$('seg-'+k).style.width=total?(a[k]/total*100)+'%':'0%';
  $('seg-gap').style.width=total?(plan.gapSen/total*100)+'%':'0%';
  const meals=a?S.affordableMeals(p,a.food):null;
  $('student-meal-note').textContent=t(a?'student.mealCap':'student.mealNote');
  ['breakfast','lunch','dinner'].forEach((k,i)=>{$('student-'+k).textContent=meals?fmt(meals[i]):'—';});
  $('student-food-reference').textContent=t('student.referenceNote',{amt:fmt(plan.foodTarget)});
  $('student-setup').hidden=!!a;$('student-setup-cash').hidden=v.hasCashData;$('student-setup-pay').hidden=!!v.days;
  let title,body;
  if(!a){title=t('student.needTitle');body=t(v.hasCashData?'student.needPay':'student.needCash');}
  else if(plan.gapSen>0){title=t('student.gapTitle',{amt:fmt(plan.gapSen)});body=t('student.gapBody');}
  else if(v.uncertain){title=t('student.confirmTitle',{n:v.uncertain});body=t('student.confirmBody');}
  else {title=t('student.coveredTitle');body=t(p.mode==='student'?'student.studentTip':'student.generalTip');}
  $('student-guidance').dataset.state=state;$('student-guide-title').textContent=title;$('student-guide').textContent=body;
  return {mode:p.mode,foodTargetRm:plan.foodTarget/100,foodAllocatedRm:a?a.food/100:null,transportAllocatedRm:a?a.transport/100:null,essentialAllocatedRm:a?a.essential/100:null,flexibleRm:a?a.surplus/100:null,dailyEssentialShortfallRm:plan.gapSen===null?null:plan.gapSen/100};
}

$('coach-cut').onclick=e=>{const b=e.target.closest('button[data-cut]');if(!b)return;coachCut=Number(b.dataset.cut);renderDash(store.monthlyExpenses(ui.dm,true));};
function renderCoach(all,list,today,safe,current,bank=null){
  $('coach-panel').hidden=!current;
  $('coach-panel').dataset.simple=String(!!bank?.simple);
  document.querySelector('#coach-panel .student-details summary').textContent=t(bank?.simple?'simple.tips':'student.details');
  if(!current)return;
  const p=F.paydayInfo(all,store.getSetting('payday')?.day?store.getSetting('payday'):{day:28},today),next=p.date?F.periodMonth(p.date):'';
  const nextBills=next&&next!==THIS_YM()?store.monthlyExpenses(next,true):[];
  const cashData=!!bank||store.state.settings.has('openingSen')||all.some(x=>F.isActual(x,today)&&x.kind!=='transfer');
  const v=C.budgetCoach({txs:all,bills:[...list,...store.arrears(THIS_YM())],nextBills,today,payday:p,safeSen:safe.safeSen,budgets:store.getSetting('budgets'),cutPct:coachCut,hasCashData:cashData,cycleDay:28});
  if(bank){v.bank=bank;v.dailySen=bank.simple?bank.dailyCap:Math.floor((bank.food+bank.transport+bank.essential+(bank.automatic?0:bank.buffer))/bank.days);v.days=bank.days;v.availableSen=bank.available-bank.commitments;v.nextDueSen=0;v.estimates=bank.estimated;v.uncertain=0;}
  $('coach-daily').previousElementSibling.textContent=t(bank?'bank.daily':'coach.daily');
  $('coach-daily').textContent=v.dailySen===null?'—':(v.estimates?'≈ ':'')+fmt(v.dailySen);
  $('coach-daily-note').textContent=!cashData?t('coach.needCash'):v.dailySen===null?t('coach.needPay'):t(bank?'bank.days':'coach.dailyNote',{n:v.days});
  const studentFacts=renderStudent(v);
  if(bank?.simple){studentFacts.foodTargetRm=null;studentFacts.foodAllocatedRm=bank.dailyCap/100;studentFacts.dailyEssentialShortfallRm=null;}
  const tips=[];
  if(v.uncertain)tips.push(['!','coach.confirmBills',{n:v.uncertain}]);
  if(v.urgentSen>0)tips.push(['!','coach.urgent',{amt:(v.estimates?'≈ ':'')+fmt(v.urgentSen)}]);
  if(!cashData)tips.push(['+','coach.record',{}]);
  else if(v.availableSen<0)tips.push(['!','coach.short',{amt:(v.estimates?'≈ ':'')+fmt(-v.availableSen)}]);
  if(v.nextDueSen>0)tips.push(['+','coach.nextDue',{amt:(v.estimates?'≈ ':'')+fmt(v.nextDueSen)}]);
  if(v.over)tips.push(['!','coach.over',{n:v.over}]);
  if(v.top)tips.push(['•','coach.top',{cat:catName('expense',v.top[0]),amt:fmt(v.top[1])}]);
  else tips.push(['+','coach.noSpending',{}]);
  if(v.discretionarySen>0)tips.push(['✓','coach.review',{}]);
  $('coach-tips').innerHTML=tips.map(([ic,k,p])=>`<li><i aria-hidden="true">${ic}</i><span>${esc(t(k,p))}</span></li>`).join('');
  tween($('coach-saving'),v.possibleSen);
  $('coach-saving-note').textContent=t('coach.base',{amt:fmt(v.discretionarySen)});
  $('coach-bar').style.width=v.discretionarySen?v.cut+'%':'0%';
  $('coach-cut').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.cut===coachCut)));
  // Never give the model free-text categories or transaction details. The numeric summary is authoritative.
  const facts={...studentFacts,dailyCapRm:v.dailySen===null?null:v.dailySen/100,days:v.days,estimated:v.estimates,unconfirmedBills:v.uncertain,urgentRm:v.urgentSen/100,shortfallRm:cashData?(bank?.simple?bank.shortfall:Math.max(0,-v.availableSen))/100:null,discretionaryRm:v.discretionarySen/100,simulatedReductionRm:v.possibleSen/100,cutPercent:v.cut,budgetLimitsExceeded:v.over,hasCashData:cashData};
  const signature=JSON.stringify([facts,getLang()]);
  if(signature!==coachSignature){coachSignature=signature;coachFacts=facts;$('coach-ai-result').hidden=true;$('coach-ai-result').textContent='';}
  $('coach-ai-btn').hidden=!globalThis.LanguageModel;
  if(!coachRunning)$('coach-ai-status').textContent=t(globalThis.LanguageModel?'coach.aiReady':'coach.aiUnavailable');
}
$('coach-ai-btn').onclick=async()=>{
  if(coachRunning||!coachFacts)return;
  const signature=coachSignature,lang=getLang();
  coachRunning=true;$('coach-ai-btn').disabled=true;$('coach-ai-status').textContent=t('coach.aiWorking');
  try{
    const result=await C.localAiSummary(globalThis.LanguageModel,coachFacts,lang);
    if(signature===coachSignature&&result){$('coach-ai-result').textContent=result;$('coach-ai-result').hidden=false;}
    $('coach-ai-status').textContent=t('coach.aiDone');
  }catch(e){$('coach-ai-status').textContent=t('coach.aiUnavailable');}
  finally{coachRunning=false;$('coach-ai-btn').disabled=false;}
};
const bankPlan=()=>A.normalizeBankPlan(store.getSetting('bankPlan'));
const bankTitles={bank:'main',maybank_savings:'saving',ryt:'food'};
const bankPurpose={bank:'mainPurpose',maybank_savings:'savingPurpose',ryt:'foodPurpose'};
const bankPriority={bank:['priorityMain','main'],ryt:['priorityFood','food'],maybank_savings:['prioritySaving','saving']};
function accountPlan(today=F.dateStr(),forceSimple=false){
  const plan=bankPlan();if(!plan)return null;
  const ym=F.periodMonth(today);
  const balances=A.accountBalances(ledger(),plan,today),res=store.getSetting('reserve')||{};
  const profile=budgetProfile(ym);
  const travelBy=F.categoryTotals(A.activeLedger(ledger(),plan).filter(x=>!x.ref?.startsWith('bill:')),ym,today,28);
  const travelSpentSen=(travelBy.petrol||0)+(travelBy.pengangkutan||0);
  const result=A.bankAllocation({plan,balances,profile,automatic:forceSimple||profile.budgetMode==='auto',simple:forceSimple||profile.budgetMode==='auto',travelSpentSen,today,bills:store.monthlyExpenses(ym,true),previousBills:store.arrears(ym),cycleDay:28,extraSen:res.extraSen||0,savingTargetSen:store.getSetting('targetSen')||0});
  return {plan,balances,...result};
}
function renderMoneyHealth(v){
  const h=projectHealth(v),el=$('money-health');el.hidden=!h;$('mh-fold').hidden=!h;
  if(!h)return;
  const prefix=h.estimated?'≈ ':'',amount=n=>prefix+fmt(n);
  const rounded=h.outPct===null?null:Math.round(h.outPct*10)/10;
  const fullRatio=rounded===null?'—':rounded.toLocaleString(getLang()==='ms'?'ms-MY':'en-MY',{maximumFractionDigits:1})+'%';
  const ratio=rounded!==null&&rounded>=1000?'>999%':fullRatio;
  $('mh-percent').textContent=ratio;
  $('mh-percent').title=fullRatio;$('mh-percent').setAttribute('aria-label',fullRatio);
  $('mh-ring').style.strokeDasharray=(h.outPct===null?0:Math.max(0,Math.min(100,h.outPct)))+' 100';
  $('mh-out').textContent=amount(h.spending);$('mh-left').textContent=amount(h.remaining);
  $('mh-savings').textContent=t('moneyHealth.protected',{amt:fmt(h.protectedSavings)});
  $('mh-title').textContent=t(h.simple?'simple.analysisTitle':'moneyHealth.title');
  $('mh-caption').textContent=t(h.simple?'simple.analysisCaption':'moneyHealth.outPct');
  $('mh-out-label').textContent=t(h.simple?'simple.reserved':'moneyHealth.out');
  $('mh-left-label').textContent=t(h.simple?'simple.poolLabel':'moneyHealth.left');
  $('mh-chart-note').textContent=t(h.simple?'simple.chartNote':'moneyHealth.chartNote');
  $('mh-note').textContent=t(h.simple?'simple.note':'moneyHealth.note');
  $('mh-alert').hidden=h.simple;
  const severity=h.simple?(h.remaining<0?'short':h.remaining===0?'empty':'positive'):healthSeverity(h);
  el.dataset.state=severity;
  const label=severity==='short'?'shortBig':severity==='empty'?'emptyBig':severity==='tight'?'tightBig':severity==='none'?'noCashBig':'positiveBig';
  $('mh-state').textContent=t(h.simple?(h.remaining<0?'moneyHealth.short':h.remaining===0?'moneyHealth.noCash':'simple.hasPool'):'moneyHealth.'+({short:'short',empty:'emptyPill',tight:'tightPill',none:'noCash',positive:'positive'})[severity]);
  $('mh-alert').dataset.severity=severity;
  $('mh-alert-title').textContent=t('moneyHealth.'+label);
  $('mh-alert-amount').textContent=severity==='none'?'—':amount(Math.abs(h.remaining));
  $('mh-alert-note').textContent=t('moneyHealth.'+(severity==='short'?'shortAction':severity==='empty'?'emptyAction':severity==='tight'?'tightAction':severity==='none'?'noCashNote':'positiveAction'));
  $('mh-summary').textContent=h.simple?t(h.remaining<0?'simple.short':'simple.analysisSummary',{amt:amount(Math.abs(h.remaining)),n:h.days}):h.remaining<0?t('moneyHealth.gap',{amt:amount(-h.remaining)}):h.available<=0?t('moneyHealth.noCashNote'):t('moneyHealth.remaining',{amt:amount(h.remaining),n:h.days});
  const categories=(h.simple?[['bills',h.bills,'#e9b54a'],['transport',h.transport,'#70a7ed'],['reserve',h.essential,'#dd91b1']]:[['bills',h.bills,'#e9b54a'],['food',h.food,'#a88cf5'],['transport',h.transport,'#70a7ed'],['essential',h.essential,'#dd91b1']]).filter(row=>row[1]>0);
  const denom=Math.max(h.spending,h.available,1);
  $('mh-breakbar').innerHTML=[...categories,['remaining',Math.max(0,h.remaining),'#36c6a1']].map(([key,n,color])=>'<i style="background:'+color+';width:'+Math.max(0,Math.min(100,n/denom*100))+'%"></i>').join('');
  $('mh-legend').innerHTML=[...categories,...(h.remaining>0?[[h.simple?'dailyLegend':'bufferLegend',h.remaining,'#36c6a1']]:[])].map(([key,n,color])=>'<span><i style="background:'+color+'"></i>'+esc(t('moneyHealth.'+key))+'</span>').join('');
  $('mh-breakdown').innerHTML=categories.map(([key,n,color])=>'<div><span><i style="background:'+color+'"></i>'+esc(t('moneyHealth.'+key))+'</span><b>'+esc(amount(n))+'</b></div>').join('');
  const W=560,H=190,L=55,R=12,T=12,B=24,min=Math.min(0,...h.points),max=Math.max(100,...h.points,h.available),span=max-min;
  const xx=i=>L+(W-L-R)*i/h.days,yy=n=>T+(H-T-B)*(max-n)/span;
  const path=h.points.map((n,i)=>(i?'L':'M')+xx(i).toFixed(1)+' '+yy(n).toFixed(1)).join(' ');
  const grid=Array.from({length:4},(_,i)=>{const n=Math.round(max-span*i/3);return '<line x1="'+L+'" x2="'+(W-R)+'" y1="'+yy(n)+'" y2="'+yy(n)+'" class="mh-gridline"/><text x="'+(L-5)+'" y="'+(yy(n)+4)+'" text-anchor="end">'+esc('RM'+Math.round(n/100))+'</text>';}).join('');
  const ticks=[0,Math.round(h.days/2),h.days].filter((v,i,a)=>a.indexOf(v)===i).map(i=>'<text x="'+xx(i)+'" y="'+(H-4)+'" text-anchor="'+(i===0?'start':i===h.days?'end':'middle')+'">'+esc(i===0?t('moneyHealth.today'):t('moneyHealth.day',{n:i}))+'</text>').join('');
  $('mh-chart').innerHTML='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+esc(t(h.simple?'simple.chartLabel':'moneyHealth.chartLabel',{amt:amount(h.remaining)}))+'"><defs><linearGradient id="mh-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#3dd1aa" stop-opacity=".3"/><stop offset="100%" stop-color="#3dd1aa" stop-opacity="0"/></linearGradient></defs>'+grid+'<path class="mh-area" fill="url(#mh-fill)" d="'+path+' L'+xx(h.days)+' '+(H-B)+' L'+xx(0)+' '+(H-B)+' Z"/><path class="mh-path" pathLength="100" d="'+path+'"/><circle cx="'+xx(h.days)+'" cy="'+yy(h.remaining)+'" r="4.5" class="mh-end"/>'+ticks+'</svg>';
}
// Home is a current-cash summary. Full calculations, reports and controls live
// in their owning categories. No changes to balances or budget calculations.
function timingText(days){
 return days===null?t('detail.noDate'):days<0?t('detail.overdue',{n:-days}):days===0?t('detail.today'):t('detail.inDays',{n:days});
}
// Wallet cards are a read-only view of the same recorded balances. Selecting a
// card never moves money or changes the budget, savings or transaction defaults.
let walletIndex=0,walletOnly=false,walletScrollTimer=null,walletWidth=0,walletTarget=null,walletTargetTimer=null;
const walletKeys=A.BANK_PRIORITY;
const walletTrack=$('wallet-track');
const walletName=k=>t('bank.'+bankTitles[k]);
function walletAlign(smooth=false){
 const card=$('wallet-card-'+walletKeys[walletIndex]);
 if(!walletTrack.clientWidth||!card)return;
 clearTimeout(walletTargetTimer);
 const animated=smooth&&!reduceMotion.matches;
 walletTarget=animated?walletIndex:null;
 walletTrack.scrollTo({left:card.offsetLeft,behavior:animated?'smooth':'auto'});
 // Mobile browsers can interrupt a smooth scroll during a resize / focus change.
 // Finish at the selected card if no manual swipe has superseded the animation.
 if(animated)walletTargetTimer=setTimeout(()=>{
  if(walletTarget===walletIndex){walletTarget=null;walletAlign(false);}
 },800);
}
function walletSelect(index,scroll=true){
 walletIndex=Math.max(0,Math.min(walletKeys.length-1,index));
 const key=walletKeys[walletIndex];
 $('wallet-counter').textContent=(walletIndex+1)+' / '+walletKeys.length;
 $('wallet-prev').disabled=walletIndex===0;$('wallet-next').disabled=walletIndex===walletKeys.length-1;
 for(const [i,k] of walletKeys.entries()){
  const dot=$('wallet-dots').querySelector('[data-wallet-dot="'+i+'"]');
  dot.setAttribute('aria-current',String(i===walletIndex));
  dot.setAttribute('aria-label',t('wallet.select',{name:walletName(k)}));
  $('wallet-card-'+k).classList.toggle('wallet-active',i===walletIndex);
 }
 $('wallet-activity-selected').textContent=walletName(key);
 $('wallet-activity-all').setAttribute('aria-pressed',String(!walletOnly));
 $('wallet-activity-selected').setAttribute('aria-pressed',String(walletOnly));
 if(scroll)walletAlign(true);
 renderHomeRecent();
}
$('wallet-prev').onclick=()=>walletSelect(walletIndex-1);
$('wallet-next').onclick=()=>walletSelect(walletIndex+1);
$('wallet-dots').onclick=e=>{const b=e.target.closest('[data-wallet-dot]');if(b)walletSelect(Number(b.dataset.walletDot));};
walletTrack.addEventListener('keydown',e=>{
 if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();walletSelect(walletIndex+(e.key==='ArrowRight'?1:-1));}
});
function walletCancelTarget(){walletTarget=null;clearTimeout(walletTargetTimer);}
walletTrack.addEventListener('pointerdown',walletCancelTarget,{passive:true});
walletTrack.addEventListener('touchstart',walletCancelTarget,{passive:true});
walletTrack.addEventListener('scroll',()=>{
 clearTimeout(walletScrollTimer);
 walletScrollTimer=setTimeout(()=>{
  if(!walletTrack.clientWidth)return;
  const x=walletTrack.scrollLeft;
  if(walletTarget!==null){
   if(Math.abs($('wallet-card-'+walletKeys[walletTarget]).offsetLeft-x)<3)walletCancelTarget();
   else return;
  }
  let nearest=0,d=Infinity;
  for(const [i,k] of walletKeys.entries()){
   const distance=Math.abs($('wallet-card-'+k).offsetLeft-x);if(distance<d){d=distance;nearest=i;}
  }
  if(nearest!==walletIndex)walletSelect(nearest,false);
 },120);
},{passive:true});
if(globalThis.ResizeObserver)new ResizeObserver(()=>{
 const w=walletTrack.clientWidth;if(w&&w!==walletWidth){walletWidth=w;walletAlign(false);}
}).observe(walletTrack);
$('wallet-activity-all').onclick=()=>{walletOnly=false;walletSelect(walletIndex,false);};
$('wallet-activity-selected').onclick=()=>{walletOnly=true;walletSelect(walletIndex,false);};
function renderHomeWallet(v,today){
 const visible=!!v,wasHidden=$('home-wallet').hidden;
 $('home-wallet').hidden=!visible;$('wallet-activity-filter').hidden=!visible;
 if(!visible){walletOnly=false;return;}
 const month=F.periodMonth(today),all=A.activeLedger(ledger(),v.plan);
 for(const k of walletKeys){
  const m=F.monthTotals(all.filter(x=>x.method===k),month,today,28);
  $('wallet-balance-'+k).textContent=fmt(v.balances[k]);
  $('wallet-income-'+k).textContent=fmt(m.incomeSen);
  $('wallet-expense-'+k).textContent=fmt(m.grossExpenseSen);
 }
 $('wallet-caption').textContent=t('wallet.caption',{month:ymLabel(month)});
 walletSelect(walletIndex,false);
 if(wasHidden)requestAnimationFrame(()=>walletAlign(false));
}
function renderHomeScore(v){
 // Shared with the partner page, based on the same simple allocation even
 // when an optional manual budget is selected.
 const el=$('home-health');el.hidden=!v;if(!v)return;
 const p=v.simple?v:accountPlan(F.dateStr(),true);
 const score=financialScore({available:p.available,bills:p.commitments,fuel:p.targets.transport,reserve:p.extraTarget,days:p.days});
 el.dataset.level=score.level;$('home-score-number').textContent=score.score;$('pulse-score-value').textContent=score.score+'/100';
 $('home-score-ring').style.strokeDashoffset=100-score.score;
 $('home-score-status').textContent=t('score.'+score.level);
 $('home-score-note').textContent=t('score.'+score.level+'Note',{amt:fmt(score.daily)});
 $('home-score-coverage').textContent=score.usedPct===null?'—':Math.round(score.usedPct)+'%';
 $('home-score-estimate').textContent=t('score.method',{amt:fmt(score.reference)});
}
function renderHomeCompact(){
 const v=accountPlan(),today=F.dateStr(),current=F.periodMonth(today),ym=v?.ym||current;
 $('home-period').textContent=t('clean.period',{month:ymLabel(ym)});
 const range=F.periodRange(ym);$('home-cycle').textContent=fmtDate(new Date(range.start+'T00:00:00'))+' – '+fmtDate(new Date(range.end+'T00:00:00'));
 $('setup-period').textContent=$('home-period').textContent;$('setup-cycle').textContent=$('home-cycle').textContent;
 $('home-arrears').hidden=!v?.previousDue;$('home-arrears-value').textContent=v?fmt(v.previousDue):'—';renderHomeScore(v);
 if(v)tween($('home-cash'),v.available,n=>fmt(Math.round(n)));else{cancelAnimationFrame($('home-cash')._raf);delete $('home-cash')._displayed;$('home-cash').textContent='—';}
 $('home-protected').hidden=!v;$('home-savings').textContent=v?fmt(v.protectedSavings):'—';
 $('home-budget-compact').hidden=!v;$('home-setup').hidden=!!v;
 renderHomeWallet(v,today);
 if(v){
  const daily=v.simple?v.dailyCap:v.foodPerDay,pool=v.simple?v.dailyPool:v.food;
  $('home-daily-label').textContent=t(v.simple?'clean.daily':'clean.mealDaily');
  $('home-pool-label').textContent=t(v.simple?'clean.pool':'clean.mealPool');
  tween($('home-daily'),daily,n=>'≈ '+fmt(Math.round(n)));$('home-pool').textContent='≈ '+fmt(pool);
  $('home-days').textContent=t('focus.daysLeft',{n:v.days});
  $('home-bills').textContent=(v.estimated?'≈ ':'')+fmt(v.commitments);
  $('home-fuel').textContent='≈ '+fmt(v.targets.transport);
  const reserve=v.simple?v.extraTarget:Math.max(0,store.getSetting('reserve')?.extraSen||0);
  $('home-extra-row').hidden=!reserve;$('home-extra').textContent=fmt(reserve);
  $('home-budget-meter').hidden=!v.simple;$('pulse-allocation').hidden=!v.simple;
  $('pulse-bills').textContent=(v.estimated?'≈ ':'')+fmt(v.commitments);$('pulse-fuel').textContent=fmt(v.targets.transport);$('pulse-pool').textContent='≈ '+fmt(pool);$('pulse-reserve-row').hidden=!reserve;$('pulse-reserve').textContent=fmt(reserve);
  if(v.simple){
   const denom=Math.max(1,v.available,v.commitments+v.targets.transport+reserve);
   for(const [id,n] of [['bills',v.commitments],['fuel',v.targets.transport],['reserve',reserve],['pool',v.dailyPool]])$('home-meter-'+id).style.width=Math.max(0,Math.min(100,n/denom*100))+'%';
  }
  $('home-short').hidden=!(v.shortfall||!daily);
  $('home-short').textContent=v.shortfall?t('clean.short',{amt:fmt(v.shortfall)}):t('clean.zero');
  $('home-money').dataset.state=v.shortfall||!daily?'short':'ok';
 }else $('home-money').dataset.state='unset';
 const ranked=F.prioritizeBills([...store.arrears(ym),...store.monthlyExpenses(ym,true)],ym,today,'',28).rows;
 const first=ranked[0]; const firstMonth=ym;
 $('home-next-bill').hidden=!first;$('home-next-empty').hidden=!!first;
 $('home-next-name').textContent=first?.name||'—';
 $('home-next-date').textContent=first?(first.date?fmtDate(new Date(first.date+'T00:00:00')):t('pay.undated')):'—';
 $('home-next-amount').textContent=first?(first.estimated?'≈ ':'')+fmt(first.amountSen):'—';
 const dueDate=first?.date?new Date(first.date+'T00:00:00'):null;
 $('home-next-mon').textContent=dueDate?new Intl.DateTimeFormat(getLang()==='ms'?'ms-MY':'en-MY',{month:'short'}).format(dueDate):'—';
 $('home-next-day').textContent=dueDate?String(dueDate.getDate()).padStart(2,'0'):'—';
 const dueDays=first?.date?Math.round((Date.parse(first.date+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000):null;
 const dueState=dueDays===null?'undated':dueDays<0?'late':dueDays===0?'today':'later';
 $('home-next-bill').dataset.due=dueState;
 $('home-next-status').textContent=timingText(dueDays);
 $('home-next-estimate').hidden=!first?.estimated;
 $('home-bills-link').dataset.month=firstMonth;
 const plans=P.normalizePlans(store.getSetting('plans'));
 const debts=plans.debts.map(d=>Math.max(0,P.debtRemaining({...d,payments:d.payments.filter(p=>p.date<=today)}))).filter(n=>n>0);
 $('home-debt').textContent=fmt(debts.reduce((sum,n)=>sum+n,0));
 $('home-debt-state').textContent=debts.length?t('pay.debtCount',{n:debts.length}):t('detail.noDebt');
 $('home-debt-link').dataset.clear=String(!debts.length);
 const p=F.paydayInfo(ledger(),store.getSetting('payday')?.day?store.getSetting('payday'):{day:28},today);
 $('home-payday-date').textContent=p.date?fmtDate(new Date(p.date+'T00:00:00')):'—';
 $('home-payday-state').textContent=p.date?timingText(p.days):t('detail.setPayday');
 $('home-payday-link').dataset.due=p.days===null?'undated':p.days<0?'late':p.days===0?'today':'later';
}
$('home-setup-btn').onclick=()=>$('bank-edit').click();
$('home-bills-link').onclick=()=>{
 ui.dm=$('home-bills-link').dataset.month||THIS_YM();expandedBills=false;
 $('commit-summary').open=true;location.hash='komitmen';render();
};
$('home-debt-link').onclick=()=>{ui.pt='debts';location.hash='rancang';renderPlan();};
$('home-payday-link').onclick=()=>{$('plan-income-fold').open=true;location.hash='rancang';};
$('smart-settings-link').onclick=()=>{$('smart-settings').open=true;location.hash='tetapan';};
function renderBank(){
  const v=accountPlan(), b=v?.balances;
  renderMoneyHealth(v);
  $('bank-edit').textContent=t(v?'bank.edit':'bank.setup');
  $('bank-period').textContent=v?t('bank.plan',{month:ymLabel(v.ym)})+' · '+t('bank.days',{n:v.days}):t('bank.notLinked');
  $('bank-total').textContent=v?fmt(v.total):'—';
  $('bank-allowance-block').hidden=!v||v.plan.month!==v.ym||!v.plan.allowanceSen;
  $('bank-allowance').textContent=v?fmt(v.plan.allowanceSen):'—';
  $('bank-spendable').textContent=v?fmt(v.available):'—';
  $('bank-spendable').classList.toggle('long-amount',!!v&&fmt(v.available).length>14);
  $('bank-intro').hidden=!!v;$('bank-details').hidden=!v||v.simple;$('bank-bar').hidden=!v;$('bank-transfer').hidden=!v;
  $('bank-grid').innerHTML=A.BANK_PRIORITY.map((k,i)=>{
    const logo=k==='ryt'?'<div class="bank-mark ryt"><img src="assets/ryt-bank.png" alt="Ryt Bank"></div>':'<div class="bank-mark maybank"><img src="assets/maybank.png" alt="Maybank"></div>';
    const actual=v?fmt(b[k]):'—';
    const subtitle=t('bank.'+bankPurpose[k])+(k==='maybank_savings'?' · '+t('bank.protected'):'');
    const [rank,rankClass]=bankPriority[k],badge='<span class="bank-priority-tag rank-'+rankClass+'"><b>'+String(i+1).padStart(2,'0')+'</b> '+esc(t('bank.'+rank))+'</span>';
    return '<div class="bank-account" data-bank="'+k+'" style="--i:'+i+'">'+badge+'<div class="bank-account-top">'+logo+'<div><b>'+esc(t('bank.'+bankTitles[k]))+'</b><small>'+esc(subtitle)+'</small></div></div><div class="bank-account-numbers"><div><span>'+esc(t('bank.actualMain'))+'</span><strong>'+esc(actual)+'</strong></div></div></div>';
  }).join('');
  $('profile-name').textContent=getName();
  $('profile-initials').textContent=getName().split(/\s+/).slice(0,2).map(s=>s[0]?.toUpperCase()).join('')||'RB';
  const profile=studentProfile();
  $('profile-location').textContent=t('student.mode.'+profile.mode)+(profile.area?' · '+profile.area:'');
  $('settings-cycle-month').textContent=ymLabel(THIS_YM());
  const rows=(v?A.activeLedger(ledger(),v.plan):ledger()).slice(0,5);
  $('bank-activity').innerHTML=rows.length?rows.map(x=>'<div class="account-activity-row"><span class="tx-badge k-'+x.kind+'">'+KIND_ICON[x.kind]+'</span><div><b>'+esc(x.note||catName(x.kind,x.category)||t('kind.'+x.kind))+'</b><small>'+esc(tr('pm.'+x.method,x.method)+(x.kind==='transfer'?' → '+tr('pm.'+x.to,x.to):''))+'</small></div><strong>'+esc(signed(x)+fmt(x.amountSen))+'</strong></div>').join(''):'<p class="muted">'+esc(t('tx.empty'))+'</p>';
  $('auto-budget').hidden=!v||!v.simple;
  if(v&&v.simple){
    const estimate=v.estimated?'≈ ':'';
    $('auto-budget').dataset.state=v.shortfall>0||v.dailyCap===0?'short':'covered';
    $('auto-budget-period').textContent=ymLabel(v.ym);
    $('simple-current').textContent=fmt(v.available);
    $('simple-bills').textContent=estimate+fmt(v.commitments);
    $('simple-after-bills').textContent=estimate+fmt(v.afterBills);
    $('simple-fuel').textContent='≈ '+fmt(v.targets.transport);
    $('simple-extra-row').hidden=!v.extraTarget;
    $('simple-extra').textContent=fmt(v.extraTarget);
    $('simple-alert').hidden=!(v.shortfall>0||v.dailyCap===0);
    $('simple-alert').textContent=v.shortfall>0?t('simple.shortBig',{amt:fmt(v.shortfall)}):t('simple.zeroBig');
    $('auto-food-total').textContent='≈ '+fmt(v.dailyPool);
    $('simple-divide').textContent=t('simple.divide',{n:v.days});
    $('auto-food').textContent='≈ '+fmt(v.dailyCap);
    $('auto-budget-note').textContent=v.shortfall>0?t('simple.short',{amt:fmt(v.shortfall)}):v.dailyCap===0?t('simple.zero'):t('simple.dailyNote');
    $('auto-return').hidden=!(v.rebalanceToMain||v.foodTopUp);
    $('auto-return').textContent=t(v.rebalanceToMain?'simple.toMain':'simple.toRyt',{amt:fmt(v.rebalanceToMain||v.foodTopUp)});
    $('simple-fuel-source').textContent=t(v.budgetProfile.transportSource==='route'?'simple.fuelRoute':'simple.fuelEstimate',{amt:fmt(v.budgetProfile.transportSen)})+(v.travelSpent>0?' '+t('simple.fuelPaid',{amt:fmt(v.travelSpent)}):'');
    const denom=Math.max(1,v.available,v.commitments+v.targets.transport+v.extraTarget);
    const segments=[['bills',v.commitments],['transport',v.targets.transport],['extra',v.extraTarget],['food',v.dailyPool]];
    for(const [id,n] of segments)$('auto-seg-'+id).style.width=(n/denom*100)+'%';
  }
  $('bank-gap-alert').hidden=!v||!v.mainGap||v.simple;
  if(!v)return;
  const prefix=v.estimated?'≈ ':'';
  $('bank-gap-alert').textContent=t('bank.mainGapNotice',{amt:prefix+fmt(v.mainGap)});
  $('bank-bill-gap-row').hidden=!v.billGap;
  for(const [id,amt] of [['commit',v.commitments],['transport',v.targets.transport],['other',v.essential],['buffer',v.buffer],['save-add',v.savings],['food-add',v.foodTopUp],['bill-gap',v.billGap],['food-budget',v.food],['main-required',v.mainRequired],['main-gap',v.mainGap],['food-day',v.foodPerDay],['food-gap',v.foodGap],['reserve',v.reserve]])$('bank-'+id).textContent=prefix+fmt(amt);
  const positiveTotal=A.BANKS.reduce((n,k)=>n+Math.max(0,b[k]),0);
  for(const [cls,k] of [['main','bank'],['food','ryt'],['saving','maybank_savings']])document.querySelector('.bank-seg-'+cls).style.width=(positiveTotal>0?Math.max(0,b[k])/positiveTotal*100:0)+'%';
  $('bank-advice').dataset.state=v.shortfall?'short':'covered';
  $('bank-advice-title').textContent=v.shortfall?t('bank.short',{amt:prefix+fmt(v.shortfall)}):t('bank.covered');
  $('bank-advice-note').textContent=t(v.shortfall?'bank.shortNote':'bank.coveredNote');
  const others=b.tunai+b.kad+b.ewallet;
  $('bank-extra-note').textContent=[v.previousDue?t('bank.previous',{amt:prefix+fmt(v.previousDue)}):'',v.estimated?t('bank.estimate'):'',others?t('bank.otherCash')+': '+fmt(others):''].filter(Boolean).join(' ');
}
$('profile-edit').onclick=()=>$('student-edit').click();
$('quick-expense').onclick=()=>openTx(null,'expense');
$('quick-income').onclick=()=>openTx(null,'income');
$('quick-transfer').onclick=()=>{openTx(null,'transfer');$('tx-method').value='bank';$('tx-to').value='ryt';};
$('bank-transfer').onclick=()=>{openTx(null,'transfer');$('tx-method').value='bank';$('tx-to').value='ryt';};
let queuedBankSetup=null;
function takeBankSetupHash(){
  if(!location.hash.startsWith('#setup='))return false;
  const raw=location.hash.slice(7);
  try{queuedBankSetup=A.parseBalanceCode(decodeURIComponent(raw));}catch{queuedBankSetup=null;}
  history.replaceState(null,'',location.pathname+location.search+'#akaun');
  if(!queuedBankSetup)toast(t('bank.prefillInvalid'),{kind:'error'});
  return true;
}
function openQueuedBankSetup(){
  if(!queuedBankSetup||!store.state.ready||dialogResolve||!gateEl.hidden)return;
  showTab('akaun');$('bank-edit').click();
}
function fillBankSetup(fields){
  if(!$('bank-month').querySelector('option[value="'+fields.month+'"]')){
    const opt=document.createElement('option');opt.value=fields.month;opt.textContent=ymLabel(fields.month);$('bank-month').append(opt);
  }
  $('bank-month').value=fields.month;$('bank-allowance-input').value=(fields.allowanceSen/100).toFixed(2);
  for(const k of A.BANKS)$('bank-in-'+k).value=(fields.opening[k]/100).toFixed(2);
  $('bank-error').hidden=true;$('bank-prefill-status').textContent=t('bank.prefillReady');$('bank-prefill-status').hidden=false;
}
$('bank-edit').onclick=async()=>{
  if(dialogResolve)return;
  const v=accountPlan(),today=F.dateStr(),current=F.periodMonth(today),prefill=queuedBankSetup;
  queuedBankSetup=null;
  const month=prefill?.month||current;
  const months=[...new Set([month,...Array.from({length:25},(_,i)=>F.shiftMonth(current,i-12))])].sort();
  const options=months.map(m=>'<option value="'+esc(m)+'" '+(m===month?'selected':'')+'>'+esc(ymLabel(m))+'</option>').join('');
  const field=(id,label,value)=>'<label>'+esc(label)+'<input type="text" inputmode="decimal" autocomplete="off" id="'+id+'" value="'+esc(value)+'"></label>';
  const codeUI='<details class="bank-prefill"><summary>'+esc(t('bank.prefill'))+'</summary><label>'+esc(t('bank.prefillLabel'))+'<input id="bank-prefill-code" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="150"></label><button type="button" id="bank-use-code" class="secondary-btn">'+esc(t('bank.prefillApply'))+'</button><p class="fine">'+esc(t('bank.prefillHint'))+'</p></details><p id="bank-prefill-status" class="fine bank-prefill-status" role="status" hidden></p>';
  let fields;
  const pending=ask({title:t('bank.start'),eyebrow:t('bank.title'),body:'<label>'+esc(t('bank.month'))+'<select id="bank-month">'+options+'</select></label>'+field('bank-allowance-input',t('bank.allowanceField'),v?.plan.allowanceSen?String(v.plan.allowanceSen/100):'')+'<p class="fine">'+esc(t('bank.balanceField'))+'</p>'+A.BANK_PRIORITY.map(k=>field('bank-in-'+k,t('bank.'+bankTitles[k]),v?String(Math.max(0,v.balances[k])/100):k==='bank'?'':'0')).join('')+codeUI+'<p class="fine">'+esc(t('bank.syncCheck'))+' '+esc(t('bank.resetNote'))+'</p><p class="form-error" id="bank-error" role="alert" hidden></p>',actions:[{label:t('common.cancel'),value:false},{label:t('bank.confirm'),value:true,kind:'add-btn'}],validate(yes){
    if(!yes)return true;
    const opening=Object.fromEntries(A.BANKS.map(k=>[k,F.parseBillAmount($('bank-in-'+k).value)]));
    const allowanceSen=F.parseBillAmount($('bank-allowance-input').value||'0'),m=$('bank-month').value;
    if(allowanceSen===null||!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)||Object.values(opening).some(x=>x===null)){$('bank-error').hidden=false;$('bank-error').textContent=t('bank.invalid');return false;}
    fields={month:m,allowanceSen,opening};return true;
  }});
  $('bank-use-code').onclick=()=>{const p=A.parseBalanceCode($('bank-prefill-code').value);if(!p){$('bank-error').hidden=false;$('bank-error').textContent=t('bank.prefillInvalid');return;}fillBankSetup(p);$('bank-prefill-code').value='';};
  if(prefill)fillBankSetup(prefill);
  const ok=await pending;
  if(ok)try{await store.resetBankBalances(fields);ui.dm=fields.month;render();toast(t('bank.success'),{kind:'ok'});}catch(e){fail(e);}
};
function renderDash(list) {
  const history=ledger(), bp=bankPlan(), all=bp?A.activeLedger(history,bp):history, today=F.dateStr(), ym=ui.dm;
  const current = ym === THIS_YM(), target = store.getSetting('targetSen'), plan = bp?.month===ym?bp.allowanceSen:store.getSetting('incomeSen');
  const mt = F.monthlyOverview(all, list, ym, today, bp?A.openingTotal(bp):store.getSetting('openingSen'), plan, target, store.getSetting('payday'),28);
  if(bp){
    const bank=accountPlan(today);
    mt.legacyPaidSen=list.filter(b=>b.paid&&!history.some(x=>!x.deleted&&x.ref==='bill:'+b.id+':'+ym)).reduce((n,b)=>n+b.amountSen,0);
    if(ym===bank.ym){mt.afterCommitmentsSen=bank.available-bank.commitments;mt.forecastSen=mt.afterCommitmentsSen;mt.afterTargetSen=mt.forecastSen-bank.savings;}
  }
  renderBank();
  renderHomeCompact();
  const cash = mt.cashSen, out = mt.outstandingSen, res = store.getSetting('reserve') || {};
  const estimates=list.some(b=>b.estimated);
  const plannedFmt=n=>(estimates?'≈ ':'')+fmt(n);
  renderBillVisual(list,current);
  $('d-plan-income').textContent = fmt(plan);
  tween($('d-total-bills'), mt.totalSen, plannedFmt);
  $('d-paid-bills').textContent = fmt(mt.paidSen);
  tween($('d-bills-left'), out, plannedFmt);
  $('commit-arrears').hidden=!current||!store.arrears(ym).length; $('commit-arrears-value').textContent=fmt(F.outstandingCommitments(store.arrears(ym)));
  $('d-bills-progress').style.width = (mt.totalSen ? Math.round(mt.paidSen / mt.totalSen * 100) : 0) + '%';
  tween($('d-after'), current ? mt.afterCommitmentsSen : mt.forecastSen, plannedFmt);
  $('d-after').dataset.neg = String((current ? mt.afterCommitmentsSen : mt.forecastSen) < 0);
  $('d-after-label').textContent = t(current ? 'month.afterCash' : 'month.forecast');
  $('d-forecast').textContent = plannedFmt(mt.forecastSen);
  $('d-after-target').textContent = plannedFmt(mt.afterTargetSen);
  const plans=P.normalizePlans(store.getSetting('plans'));
  $('d-goal-saved').textContent = fmt(plans.goals.reduce((n,g) => n + P.goalSaved({...g,entries:g.entries.filter(e=>e.date<=today)}),0));
  const debtRows=plans.debts.map(d=>({ ...d, balance:P.debtRemaining({...d,payments:d.payments.filter(p=>p.date<=today)}) })).filter(d=>d.balance>0);
  $('d-debt').textContent=fmt(debtRows.reduce((n,d)=>n+d.balance,0));
  $('d-debt-note').textContent=t('pay.debtCount',{n:debtRows.length});
  renderPayday(all,list,ym,today,current);
  $('d-current-note').hidden = current;
  document.querySelector('.legacy-details').hidden = false;
  $('d-legacy-note').hidden = !mt.legacyPaidSen;
  $('sts').hidden = !current;
  $('d-cash-card').hidden = false;
  $('d-add-income').hidden = !current;
  $('d-open-bills').hidden = !current;
  $('d-cash-current').hidden = false;
  $('d-goal-card').hidden = false;
  $('commit-month').textContent = ymLabel(THIS_YM());
  const planned = bp?Math.max(0,accountPlan(today).balances.maybank_savings):res.savings ? store.getSetting('targetSen') : 0, extra = res.extraSen || 0;
  const selectedBank=bp?accountPlan(today):null;
  const s = F.safeToSpend({ cashSen: selectedBank?selectedBank.total:cash, outstandingSen: selectedBank&&ym===selectedBank.ym?selectedBank.commitments:out, plannedSavingsSen: planned, reservedSen: extra });
  const bank=bp?accountPlan(today):null;
  const activeYm=bank?.ym||THIS_YM(),activeBills=store.monthlyExpenses(activeYm,true),activeOut=bank?bank.commitments:F.outstandingCommitments([...activeBills,...store.arrears(activeYm)]);
  const activeSafe=F.safeToSpend({cashSen:bank?bank.total:cash,outstandingSen:activeOut,plannedSavingsSen:planned,reservedSen:extra});
  renderCoach(all,activeBills,today,activeSafe,true,bank);
  $('sts').hidden=false;
  $('sts-fold').hidden=!!bank?.simple;
  $('dm-label').textContent = ymLabel(ym);
  tween($('d-available'), bank?.simple?bank.dailyPool:activeSafe.safeSen, plannedFmt); $('d-available').dataset.neg=String(bank?.simple?bank.shortfall>0:activeSafe.safeSen<0);
  $('sts-fig').textContent = plannedFmt(activeSafe.safeSen);
  $('sts-fig').dataset.neg = String(activeSafe.safeSen < 0);
  $('sts-cash').textContent = fmt(activeSafe.cashSen); $('sts-out').textContent = plannedFmt(activeSafe.outstandingSen);
  $('sts-sav').textContent = fmt(activeSafe.plannedSavingsSen); $('sts-res').textContent = fmt(activeSafe.reservedSen);
  $('sts-sav-row').hidden = !bp&&!res.savings; $('sts-res-row').hidden = !extra;
  $('sts-total').textContent = plannedFmt(activeSafe.safeSen); $('sts-warn').hidden = activeSafe.safeSen >= 0;
  $('d-cash').textContent = fmt(bank?bank.total:cash);
  const reportYm=ui.rm,reportBills=store.monthlyExpenses(reportYm,true),reportPlan=bp?.month===reportYm?bp.allowanceSen:store.getSetting('incomeSen');
  const rmt=F.monthlyOverview(all,reportBills,reportYm,today,bp?A.openingTotal(bp):store.getSetting('openingSen'),reportPlan,target,store.getSetting('payday'),28);
  if(bank&&reportYm===bank.ym){rmt.afterCommitmentsSen=bank.available-bank.commitments;rmt.forecastSen=rmt.afterCommitmentsSen;rmt.afterTargetSen=rmt.forecastSen-bank.savings;}
  const rf=n=>(reportBills.some(b=>b.estimated)?'≈ ':'')+fmt(n);
  $('report-extra-month').textContent=t('clean.reportMonth',{month:ymLabel(reportYm)});
  $('d-plan-income').textContent=fmt(reportPlan);$('d-forecast').textContent=rf(rmt.forecastSen);$('d-after-target').textContent=rf(rmt.afterTargetSen);
  $('d-add-income').hidden=reportYm!==THIS_YM();
  $('d-income').textContent=fmt(rmt.incomeSen);$('d-income-note').textContent=rmt.expectedIncomeSen?t('dash.incomeNote',{amt:fmt(rmt.expectedIncomeSen)}):t('month.actualOnly');
  $('d-expense').textContent=fmt(rmt.expenseSen);$('d-expense-note').textContent=rmt.refundSen?t('dash.expenseNote'):' ';
  $('d-out').textContent=rf(rmt.outstandingSen);$('d-out-note').textContent=t('dash.outNote',{n:reportBills.filter(e=>!e.paid).length});
  $('dash-empty').hidden=rmt.count>0||reportBills.length>0||reportPlan>0||!!bp||store.getSetting('openingSen')!==0;
  const homeTotals=F.monthTotals(all,activeYm,today,28),homeStatus=F.budgetStatus(store.getSetting('budgets'),F.categoryTotals(all,activeYm,today,28),homeTotals.expenseSen);
  const alert=actualBudgetAlert(homeStatus),alertEl=$('actual-budget-alert');alertEl.hidden=!alert;
  if(alert){
    const over=alert.state==='over',label=alert.key==='*'?t('bud.overall'):catName('expense',alert.key);
    alertEl.dataset.severity=over?'short':'tight';
    $('actual-alert-period').textContent=t('moneyHealth.actualLabel',{month:ymLabel(activeYm)});
    $('actual-alert-title').textContent=t(over?'moneyHealth.overBig':'moneyHealth.nearBig');
    $('actual-alert-amount').textContent=fmt(Math.abs(alert.remainSen));
    $('actual-alert-note').textContent=t(over?'moneyHealth.overNote':'moneyHealth.nearNote',{cat:label,pct:Math.round(alert.pct*100),amt:fmt(alert.spentSen)});
  }
  const st=F.budgetStatus(store.getSetting('budgets'),F.categoryTotals(all,reportYm,today,28),rmt.expenseSen);
  const rows=[st.overall,...st.cats.sort((x,y)=>y.pct-x.pct).slice(0,3)].filter(r=>r.limitSen>0);
  $('dash-budget-body').innerHTML=rows.length?rows.map(r=>budRow(r)).join(''):`<p class="muted">${esc(t('dash.budgetEmpty'))}</p>`;
  renderFlow(F.weeklyFlow(all,reportYm,today,28));
  renderHomeRecent();

}

function renderHomeRecent(){
  const today=F.dateStr(),plan=bankPlan(),all=plan?A.activeLedger(ledger(),plan):ledger();
  const key=walletKeys[walletIndex];
  const rec=all.filter(x=>F.isActual(x,today)&&(!walletOnly||x.method===key||(x.kind==='transfer'&&x.to===key))).slice(0,2);
  $('recent-tx').innerHTML=rec.length?rec.map(x=>{
    const kind=t('kind.'+x.kind);
    const title=x.note||(x.kind==='transfer'?kind:catName(x.kind,x.category)||kind);
    const account=x.kind==='transfer'?tr('pm.'+x.method,x.method)+' → '+tr('pm.'+x.to,x.to):tr('pm.'+x.method,x.method);
    const date=fmtDate(new Date(x.date+'T00:00:00'));
    return `<li class="home-activity-row k-${esc(x.kind)}"><span class="home-tx-icon" aria-hidden="true">${KIND_ICON[x.kind]}</span><div class="home-tx-copy"><b>${esc(title)}</b><small>${esc(account)} · ${esc(date)}</small></div><strong class="home-tx-value">${esc(signed(x)+fmt(x.amountSen))}</strong></li>`;
  }).join(''):`<li class="home-activity-empty"><span class="home-tx-icon" aria-hidden="true">↔</span><span>${esc(t(walletOnly?'wallet.emptyActivity':'detail.noActivity'))}</span></li>`;
}

function renderFlow(w) {
  const el = $('flow'), max = Math.max(1, ...w.map(x => Math.max(x.incomeSen, x.expenseSen)));
  if (w.every(x => x.incomeSen === 0 && x.expenseSen === 0)) { el.innerHTML = `<p class="muted">${esc(t('tx.empty'))}</p>`; return; }
  const W = 360, H = 200, L = 8, B = 30, T = 14, ph = H - B - T, gw = (W - L * 2) / 5;
  const bars = w.map((x, i) => {
    const hi = Math.max(0, ph * x.incomeSen / max), he = Math.max(0, ph * x.expenseSen / max), gx = L + gw * i + gw / 2;
    return `<rect x="${gx - 16}" y="${T + ph - hi}" width="14" height="${hi}" rx="4" class="fb-in"><title>${esc(t('tx.income'))}: ${esc(fmt(x.incomeSen))}</title></rect><rect x="${gx + 2}" y="${T + ph - he}" width="14" height="${he}" rx="4" class="fb-out"><title>${esc(t('tx.expense'))}: ${esc(fmt(x.expenseSen))}</title></rect><text x="${gx}" y="${H - 10}" text-anchor="middle" class="ta">${esc(t('dash.wk', { n: i + 1 }))}</text>`;
  }).join('');
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t('dash.flow'))}" class="trend-svg"><line x1="${L}" x2="${W - L}" y1="${T + ph}" y2="${T + ph}" class="tg"/>${bars}</svg><div class="legend-inline"><span><i class="dot-in"></i>${esc(t('tx.income'))}</span><span><i class="dot-out"></i>${esc(t('tx.expense'))}</span></div>`;
}

function budRow(r) {
  const name = r.key === '*' ? t('bud.overall') : catName('expense', r.key);
  const msg = r.state === 'over' ? t('bud.over', { amt: fmt(-r.remainSen) }) : r.state === 'warn' ? t('bud.warn') : t('bud.ok');
  return `<div class="bud-row st-${r.state}"><div class="bud-top"><b>${esc(name)}</b><span>${fmt(r.spentSen)} / ${fmt(r.limitSen)}</span></div><div class="bud-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, Math.round(r.pct * 100))}"><i style="width:${Math.min(100, r.pct * 100)}%"></i></div><div class="bud-bot"><span>${esc(msg)}</span><span>${esc(t('bud.used', { pct: Math.round(r.pct * 100) }))}</span></div></div>`;
}

function renderBudget() {
  const all = bankPlan()?A.activeLedger(ledger(),bankPlan()):ledger(), today = F.dateStr(), ym = ui.bm;
  $('bud-month').textContent = ymLabel(ym);
  const mt = F.monthTotals(all, ym, today,28), by = F.categoryTotals(all, ym, today,28), prev = F.categoryTotals(all, F.shiftMonth(ym, -1), today,28);
  const st = F.budgetStatus(store.getSetting('budgets'), by, mt.expenseSen);
  $('bud-overall').innerHTML = st.overall.limitSen > 0 ? budRow(st.overall) : `<p class="muted">${esc(t('bud.empty'))}</p>`;
  $('bud-list').innerHTML = st.cats.length ? st.cats.map(r => budRow(r) + `<p class="fine bud-prev">${esc(t('bud.prev', { amt: fmt(prev[r.key] || 0) }))}</p>`).join('') : (st.overall.limitSen > 0 ? '' : '');
  $('bud-list').parentElement.hidden = !st.cats.length;
}

// ---- Transaksi: senarai ----
function renderTx() {
  const all = ledger(), today = F.dateStr(), ym = ui.tm;
  $('tx-month').textContent = ymLabel(ym);
  const mt = F.monthTotals(all, ym, today,28);
  $('tx-s-in').textContent = fmt(mt.incomeSen); $('tx-s-out').textContent = fmt(mt.expenseSen); $('tx-s-net').textContent = fmt(mt.netSen);
  const flowMax=Math.max(1,mt.incomeSen,mt.expenseSen);
  $('tx-in-bar').style.width=(Math.max(0,mt.incomeSen)/flowMax*100)+'%';$('tx-out-bar').style.width=(Math.max(0,mt.expenseSen)/flowMax*100)+'%';
  const kindSel = $('tx-kind');
  if (!kindSel.options.length || kindSel.dataset.lang !== getLang()) { kindSel.innerHTML = ['all', ...F.KINDS].map(k => `<option value="${k}">${esc(t(`kind.${k}`))}</option>`).join(''); kindSel.dataset.lang = getLang(); kindSel.value = ui.tk; }
  const q = ui.tq.trim().toLowerCase();
  let rows = all.filter(x => F.periodMonth(x.date) === ym && (ui.tk === 'all' || x.kind === ui.tk)
    && (!q || `${x.note} ${catName(x.kind, x.category)} ${x.category}`.toLowerCase().includes(q)));
  const cmp = { new: (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0), old: (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0), amt: (a, b) => b.amountSen - a.amountSen }[ui.ts];
  rows = rows.slice().sort(cmp);
  const empty = $('tx-empty');
  if (!rows.length) {
    const none = !all.some(x => F.periodMonth(x.date) === ym);
    empty.hidden = false; empty.innerHTML = `<p class="empty-title">${esc(none ? t('tx.empty') : t('tx.noMatch'))}</p>${none ? `<p>${esc(t('tx.emptyHint'))}</p>` : ''}`;
    $('tx-list').innerHTML = ''; return;
  }
  empty.hidden = true;
  let last = '';
  $('tx-list').innerHTML = rows.map(x => {
    const head = ui.ts === 'amt' || x.date === last ? '' : `<h3 class="tx-day">${esc(fmtDate(new Date(`${x.date}T00:00:00`)))}</h3>`;
    last = x.date;
    const bill = x.ref?.startsWith('bill:');
    const future = x.date > today, exp = x.kind === 'income' && x.status === 'expected';
    const meta = [x.kind === 'transfer' ? `${tr(`pm.${x.method}`, x.method)} → ${tr(`pm.${x.to}`, x.to)}` : `${catName(x.kind, x.category)} · ${tr(`pm.${x.method}`, x.method)}`,
      A.isBeforeBaseline(x,bankPlan()) ? t('bank.old') : '', bill ? t('tx.billTag') : '', exp ? t('tx.expected') : '', future && !exp ? t('tx.futureNote') : ''].filter(Boolean).join(' · ');
    return `${head}<div class="tx-row${exp || future ? ' pending' : ''}"><span class="tx-badge k-${x.kind}" aria-hidden="true">${KIND_ICON[x.kind]}</span><div class="tx-main"><b>${esc(x.note || catName(x.kind, x.category) || t(`kind.${x.kind}`))}</b><span>${esc(meta)}</span></div><div class="tx-amt k-${x.kind}">${signed(x)}${fmt(x.amountSen)}</div><div class="tx-act">${exp ? `<button type="button" data-tx="recv" data-id="${esc(x.id)}">${esc(t('tx.markReceived'))}</button>` : ''}<button type="button" data-tx="edit" data-id="${esc(x.id)}" aria-label="${esc(t('common.edit'))}">✎</button>${bill ? '' : `<button type="button" data-tx="del" data-id="${esc(x.id)}" aria-label="${esc(t('common.delete'))}">×</button>`}</div></div>`;
  }).join('');
}
$('tx-search').oninput = e => { ui.tq = e.target.value; renderTx(); };
$('tx-kind').onchange = e => { ui.tk = e.target.value; renderTx(); };
$('tx-sort').onchange = e => { ui.ts = e.target.value; renderTx(); };
$('tx-list').onclick = e => {
  const b = e.target.closest('button[data-tx]'); if (!b) return;
  const id = b.dataset.id, rec = store.state.ledger.get(id); if (!rec) return;
  if (b.dataset.tx === 'edit') openTx(id);
  else if (b.dataset.tx === 'recv') guard(store.updateTx(id, { status: 'received', date: rec.date > F.dateStr() ? F.dateStr() : rec.date }));
  else if (b.dataset.tx === 'del') guard(store.deleteTx(id).then(() => toast(t('tx.deleted'), { kind: 'ok', action: { label: t('common.undo'), fn: () => guard(store.restoreTx(id)) } })));
};

// ---- Transaksi: borang ----
const txKinds = $('tx-kinds');
txKinds.innerHTML = F.KINDS.map(k => `<button type="button" role="radio" data-k="${k}" aria-checked="false">${esc(t(`kind.${k}`))}</button>`).join('');
const orderedMethods = () => bankPlan()?[...A.BANK_PRIORITY,...F.METHODS.filter(m=>!A.BANK_PRIORITY.includes(m))]:F.METHODS;
const methodOpts = () => orderedMethods().map(m => `<option value="${m}">${esc(tr(`pm.${m}`, m))}</option>`).join('');
function catOptions(kind, current) {
  const base = kind === 'income' ? F.INCOME_SOURCES : F.EXPENSE_CATS;
  const customs = [...new Set(ledger().filter(x => (x.kind === 'income') === (kind === 'income') && x.category && !base.includes(x.category) && ['income', 'expense', 'refund'].includes(x.kind)).map(x => x.category))];
  if (current && !base.includes(current) && !customs.includes(current)) customs.push(current);
  return [...base, ...customs].map(c => `<option value="${esc(c)}">${esc(catName(kind, c))}</option>`).join('') + (kind === 'income' ? '' : `<option value="__new">${esc(t('tx.custom'))}</option>`);
}
function setTxKind(k, keep) {
  ui.txKind = k;
  txKinds.querySelectorAll('button').forEach(b => { b.setAttribute('aria-checked', String(b.dataset.k === k)); b.textContent = t(`kind.${b.dataset.k}`); });
  const isInc = k === 'income', isTr = k === 'transfer', isAdj = k === 'adjustment';
  $('tx-cat-wrap').hidden = isTr || isAdj; $('tx-status-wrap').hidden = !isInc; $('tx-sign-wrap').hidden = !isAdj; $('tx-to-wrap').hidden = !isTr;
  $('tx-cat-label').textContent = isInc ? t('tx.source') : t('tx.category');
  $('tx-method-label').textContent = isTr ? t('tx.from') : t('tx.method');
  $('tx-cat').innerHTML = catOptions(k, keep); if (keep) $('tx-cat').value = keep;
  $('tx-custom-wrap').hidden = $('tx-cat').value !== '__new';
}
txKinds.onclick = e => { const b = e.target.closest('button[data-k]'); if (b) setTxKind(b.dataset.k); };
$('tx-cat').onchange = () => { if(bankPlan()&&!ui.txEditing&&ui.txKind==='expense')$('tx-method').value=$('tx-cat').value==='makanan'?'ryt':'bank'; $('tx-custom-wrap').hidden = $('tx-cat').value !== '__new'; if (!$('tx-custom-wrap').hidden) $('tx-custom').focus(); };
function openTx(id = null, kind = 'expense') {
  const rec = id ? store.state.ledger.get(id) : null;
  ui.txEditing = id; $('tx-error').hidden = true; ui.txBusy = false; $('tx-submit').disabled = false;
  $('tx-modal-title').textContent = rec ? t('tx.edit') : t('tx.new');
  $('tx-method').innerHTML = methodOpts(); $('tx-to').innerHTML = methodOpts();
  setTxKind(rec ? rec.kind : kind, rec && rec.kind !== 'transfer' && rec.kind !== 'adjustment' ? rec.category : '');
  $('tx-amount').value = rec ? String(rec.amountSen / 100) : '';
  $('tx-date').value = rec ? rec.date : F.dateStr();
  $('tx-method').value = rec ? rec.method : bankPlan()&&kind==='expense'&&$('tx-cat').value==='makanan'?'ryt':'bank'; $('tx-to').value = rec?.to || 'tunai';
  $('tx-status').value = rec?.status || 'received'; $('tx-sign').value = String(rec?.sign || 1);
  $('tx-note').value = rec?.note || ''; $('tx-custom').value = '';
  $('tx-modal').classList.add('open');
  setTimeout(() => $('tx-amount').focus(), 60);
}
const closeTx = () => $('tx-modal').classList.remove('open');
['tx-close', 'tx-cancel'].forEach(i => { $(i).onclick = closeTx; });
$('tx-modal').addEventListener('click', e => { if (e.target === $('tx-modal')) closeTx(); });
$('tx-form').onsubmit = async e => {
  e.preventDefault();
  if (ui.txBusy) return; // cegah hantaran berganda
  const err = m => { $('tx-error').textContent = m; $('tx-error').hidden = false; };
  const k = ui.txKind, amountSen = toSen($('tx-amount').value), date = $('tx-date').value;
  if (!(amountSen > 0)) return err(t('tx.errAmount'));
  if (!F.isDateStr(date)) return err(t('tx.errDate'));
  if (k === 'transfer' && $('tx-method').value === $('tx-to').value) return err(t('tx.errSame'));
  let category = $('tx-cat').value === '__new' ? $('tx-custom').value.trim() : $('tx-cat').value;
  if (!category && !['transfer', 'adjustment'].includes(k)) return err(t('tx.category'));
  const fields = { kind: k, amountSen, date, category: ['transfer', 'adjustment'].includes(k) ? '' : category, method: $('tx-method').value, note: $('tx-note').value, to: $('tx-to').value, status: $('tx-status').value, sign: Number($('tx-sign').value) };
  ui.txBusy = true; $('tx-submit').disabled = true;
  try {
    await (ui.txEditing ? store.updateTx(ui.txEditing, fields) : store.addTx(fields));
    closeTx(); toast(t('tx.added'), { kind: 'ok', ms: 2500 });
  } catch (x) { fail(x); } finally { ui.txBusy = false; $('tx-submit').disabled = false; }
};

// ---- Bajet: borang ----
$('bud-edit').onclick = () => {
  const b = store.getSetting('budgets') || { overallSen: 0, categories: {} };
  $('bud-overall-in').value = b.overallSen ? String(b.overallSen / 100) : '';
  $('bud-fields').innerHTML = F.EXPENSE_CATS.map(c => `<label><span>${esc(catName('expense', c))}</span><input data-cat="${c}" type="number" inputmode="decimal" min="0" step="0.01" value="${b.categories?.[c] ? b.categories[c] / 100 : ''}"></label>`).join('');
  $('bud-error').hidden = true; $('bud-modal').classList.add('open');
};
const closeBud = () => $('bud-modal').classList.remove('open');
['bud-close', 'bud-cancel'].forEach(i => { $(i).onclick = closeBud; });
$('bud-form').onsubmit = async e => {
  e.preventDefault();
  const categories = {};
  $('bud-fields').querySelectorAll('input').forEach(i => { const v = toSen(i.value); if (v > 0) categories[i.dataset.cat] = v; });
  try { await store.setSetting('budgets', { overallSen: Math.max(0, toSen($('bud-overall-in').value)), categories }); closeBud(); toast(t('bud.saved'), { kind: 'ok', ms: 2500 }); } catch (x) { fail(x); }
};

// ---- Safe-to-Spend: tetapan baki & dana ----
$('sts-setup').onclick = () => {
  const r = store.getSetting('reserve') || {};
  $('rs-opening').disabled=!!bankPlan(); $('rs-opening').value = bankPlan()?String(A.openingTotal(bankPlan())/100):store.getSetting('openingSen') ? String(store.getSetting('openingSen') / 100) : '';
  $('rs-savings').checked = !!r.savings; $('rs-extra').value = r.extraSen ? String(r.extraSen / 100) : '';
  $('rs-modal').classList.add('open');
};
const closeRs = () => $('rs-modal').classList.remove('open');
['rs-close', 'rs-cancel'].forEach(i => { $(i).onclick = closeRs; });
$('rs-form').onsubmit = async e => {
  e.preventDefault();
  try {
    if(!bankPlan())await store.setSetting('openingSen', toSen($('rs-opening').value));
    await store.setSetting('reserve', { savings: $('rs-savings').checked, extraSen: Math.max(0, toSen($('rs-extra').value)) });
    closeRs(); toast(t('sts.saved'), { kind: 'ok', ms: 2000 });
  } catch (x) { fail(x); }
};
document.addEventListener('langchange', () => { setTxKind(ui.txKind); $('tx-kind').dataset.lang = ''; });

// ═══ Fasa 2: Rancang (matlamat, hutang, langganan, kalendar) ═══
Object.assign(ui, { pt: 'goals', cm: THIS_YM(), plBusy: false });
const getPlans = () => P.normalizePlans(store.getSetting('plans'));
const savePlans = fn => { const p = getPlans(); fn(p); return store.setSetting('plans', p); };
const plUid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);
const PL_TABS = ['goals', 'debts', 'subs', 'cal'];
const plSeg = $('pl-seg');
plSeg.onclick = e => { const b = e.target.closest('button[data-p]'); if (b) { ui.pt = b.dataset.p; renderPlan(); } };

function bar(pct, cls = '') { const v = Math.round(pct * 100); return `<div class="bud-bar ${cls}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v}"><i style="width:${v}%"></i></div>`; }
const btn = (act, id, label, cls = '') => `<button type="button" class="pl-btn ${cls}" data-pa="${act}" data-id="${esc(id)}">${esc(label)}</button>`;

function renderPlan() {
  if (curTab !== 'rancang') return;
  plSeg.innerHTML = PL_TABS.map(k => `<button type="button" role="radio" data-p="${k}" aria-checked="${ui.pt === k}">${esc(t(`plan.${k === 'cal' ? 'cal' : k}`))}</button>`).join('');
  const p = getPlans(), today = F.dateStr(), body = $('pl-body');
  if (ui.pt === 'goals') {
    const rows = p.goals.slice().sort((a, b) => a.archived - b.archived).map(g => {
      const s = P.goalStatus(g, today);
      return `<article class="pl-card${g.archived ? ' arch' : ''}"><div class="bud-top"><b>${esc(g.name)}</b><span>${s.done ? esc(t('plan.done')) : fmt(s.savedSen) + ' / ' + fmt(g.targetSen)}</span></div>${bar(s.pct, s.done ? 'done' : '')}
        <div class="bud-bot"><span>${esc(t('plan.left'))}: ${fmt(s.remainSen)}${g.targetDate ? ' · ' + esc(fmtDate(new Date(`${g.targetDate}T00:00:00`))) : ''}</span><span>${Math.round(s.pct * 100)}%</span></div>
        ${s.overdue ? `<p class="fine warn-t">${esc(t('plan.overdue'))}</p>` : ''}${s.monthlyNeededSen && !g.archived ? `<p class="fine">${esc(t('plan.perMonth', { amt: fmt(s.monthlyNeededSen) }))}</p>` : ''}
        <div class="pl-acts">${g.archived ? '' : btn('g-dep', g.id, t('plan.deposit'), 'pri') + btn('g-wd', g.id, t('plan.withdraw'))}${btn('g-edit', g.id, t('plan.edit'))}${btn('g-arch', g.id, g.archived ? t('plan.unarchive') : t('plan.archive'))}${btn('g-del', g.id, t('plan.delete'), 'danger')}</div></article>`;
    });
    body.innerHTML = `<button type="button" class="add-btn pl-add" data-pa="g-new">${esc(t('plan.addGoal'))}</button><p class="fine">${esc(t('plan.goalNote'))}</p>${rows.join('') || `<p class="muted pl-empty">${esc(t('plan.emptyGoals'))}</p>`}`;
  } else if (ui.pt === 'debts') {
    const rows = p.debts.slice().sort((a, b) => a.archived - b.archived).map(d => {
      const s = P.debtStatus(d);
      return `<article class="pl-card${d.archived ? ' arch' : ''}"><div class="bud-top"><b>${esc(d.name)}</b><span>${s.cleared ? esc(t('plan.cleared')) : esc(t('plan.left')) + ' ' + fmt(s.remainSen)}</span></div>${bar(s.pct, s.cleared ? 'done' : '')}
        <div class="bud-bot"><span>${esc(t('plan.paidOf', { paid: fmt(s.paidSen), total: fmt(d.totalSen) }))}</span><span>${d.dueDay ? esc(t('plan.dueDay').replace(/ \(.*\)/, '')) + ' ' + d.dueDay : ''}</span></div>
        <div class="pl-acts">${s.cleared || d.archived ? '' : btn('d-pay', d.id, t('plan.pay'), 'pri')}${d.payments.length ? btn('d-undo', d.id, t('plan.undoPay')) : ''}${btn('d-edit', d.id, t('plan.edit'))}${btn('d-arch', d.id, d.archived ? t('plan.unarchive') : t('plan.archive'))}${btn('d-del', d.id, t('plan.delete'), 'danger')}</div></article>`;
    });
    body.innerHTML = `<button type="button" class="add-btn pl-add" data-pa="d-new">${esc(t('plan.addDebt'))}</button>${rows.join('') || `<p class="muted pl-empty">${esc(t('plan.emptyDebts'))}</p>`}`;
  } else if (ui.pt === 'subs') {
    const tot = P.subTotals(p.subs);
    const rows = p.subs.slice().sort((a, b) => (a.nextDate < b.nextDate ? -1 : 1)).map(s => `<article class="pl-card${s.active ? '' : ' arch'}"><div class="bud-top"><b>${esc(s.name)}</b><span>${fmt(s.amountSen)} / ${esc(t(`plan.${s.cycle}`))}</span></div>
        <div class="bud-bot"><span>${s.active ? esc(t('plan.next', { date: fmtDate(new Date(`${s.nextDate}T00:00:00`)) })) : esc(t('plan.paused'))}</span><span>${s.cycle === 'yearly' ? fmt(P.subMonthlySen(s)) + '/' + esc(t('plan.monthly').toLowerCase()) : ''}</span></div>
        <div class="pl-acts">${s.active ? btn('s-paid', s.id, t('plan.markPaid'), 'pri') : ''}${btn('s-toggle', s.id, s.active ? t('plan.pause') : t('plan.resume'))}${btn('s-edit', s.id, t('plan.edit'))}${btn('s-del', s.id, t('plan.delete'), 'danger')}</div></article>`);
    body.innerHTML = `<button type="button" class="add-btn pl-add" data-pa="s-new">${esc(t('plan.addSub'))}</button><p class="fine">${esc(t('plan.subNote'))}</p>${p.subs.length ? `<div class="pl-sum">${esc(t('plan.subSum', { n: tot.count, m: fmt(tot.monthlySen), y: fmt(tot.yearlySen) }))}</div>` : ''}${rows.join('') || `<p class="muted pl-empty">${esc(t('plan.emptySubs'))}</p>`}`;
  } else {
    const ym = ui.cm, ev = P.calendarEvents(ym, { commitments: store.monthlyExpenses(ym, true), plans: p, ledger: ledger(),cycleDay:28 });
    const out = ev.filter(e => ['commitment', 'sub'].includes(e.type) && !e.paid).reduce((a, e) => a + e.amountSen, 0);
    let last = '';
    const rows = ev.map(e => { const head = e.date === last ? '' : `<h3 class="tx-day">${esc(fmtDate(new Date(`${e.date}T00:00:00`)))}</h3>`; last = e.date;
      return `${head}<div class="tx-row cal-${e.type}${e.paid ? ' pending' : ''}"><span class="tx-badge" aria-hidden="true">${{ commitment: '▣', sub: '↻', debt: '◔', goal: '◎', income: '↑' }[e.type]}</span><div class="tx-main"><b>${esc(e.title)}</b><span>${esc(t(`plan.ev.${e.type}`))}${e.paid ? ' · ✓' : ''}</span></div><div class="tx-amt">${fmt(e.amountSen)}</div></div>`; }).join('');
    body.innerHTML = `<div class="month-nav"><button type="button" class="icon-btn" data-pa="c-prev" aria-label="‹">‹</button><span class="month-now">${esc(ymLabel(ym))}</span><button type="button" class="icon-btn" data-pa="c-next" aria-label="›">›</button></div><p class="fine">${esc(t('plan.calOut', { amt: fmt(out) }))}</p>${rows || `<p class="muted pl-empty">${esc(t('plan.emptyCal'))}</p>`}`;
  }
}

// ---- borang generik ----
let plSubmit = null;
function openPlanForm(title, fields, onSubmit) {
  $('pl-title').textContent = title; $('pl-error').hidden = true; plSubmit = onSubmit; ui.plBusy = false; $('pl-submit').disabled = false;
  $('pl-fields').innerHTML = fields.map(f => `<label class="fld"><span>${esc(f.label)}</span>${f.type === 'select' ? `<select id="plf-${f.id}">${f.options.map(o => `<option value="${esc(o[0])}"${o[0] === f.value ? ' selected' : ''}>${esc(o[1])}</option>`).join('')}</select>` : `<input id="plf-${f.id}" type="${f.type || 'text'}"${f.type === 'number' ? ' inputmode="decimal" step="0.01" min="0"' : ''}${f.type === 'day' ? '' : ''} value="${esc(f.value ?? '')}" maxlength="60" autocomplete="off">`}</label>`).join('') + (fields.note ? `<p class="fine">${esc(fields.note)}</p>` : '');
  $('pl-modal').classList.add('open'); setTimeout(() => $('pl-fields').querySelector('input,select')?.focus(), 60);
}
const closePl = () => $('pl-modal').classList.remove('open');
['pl-close', 'pl-cancel'].forEach(i => { $(i).onclick = closePl; });
$('pl-modal').addEventListener('click', e => { if (e.target === $('pl-modal')) closePl(); });
$('pl-form').onsubmit = async e => {
  e.preventDefault(); if (ui.plBusy || !plSubmit) return;
  const v = id => $(`plf-${id}`)?.value ?? '';
  const err = m => { $('pl-error').textContent = m; $('pl-error').hidden = false; };
  ui.plBusy = true; $('pl-submit').disabled = true;
  try { const m = await plSubmit(v); if (m) { err(m); return; } closePl(); toast(t('plan.saveOk'), { kind: 'ok', ms: 2000 }); }
  catch (x) { fail(x); } finally { ui.plBusy = false; $('pl-submit').disabled = false; }
};
const need = (name, amt) => (!name.trim() ? t('plan.errName') : !(amt > 0) ? t('plan.errAmount') : '');
const okDate = d => d === '' || F.isDateStr(d);
const methodOptions = () => orderedMethods().map(m => [m, tr(`pm.${m}`, m)]);

const PL = {
  'g-new': () => openPlanForm(t('plan.addGoal'), [{ id: 'n', label: t('plan.name') }, { id: 'a', label: t('plan.target') + ' (RM)', type: 'number' }, { id: 'd', label: t('plan.targetDate'), type: 'date' }], async v => {
    const amt = toSen(v('a')), e1 = need(v('n'), amt); if (e1) return e1; if (!okDate(v('d'))) return t('plan.errDate');
    await savePlans(p => p.goals.push({ id: plUid(), name: v('n').trim(), targetSen: amt, targetDate: v('d'), archived: false, entries: [] })); }),
  'g-edit': id => { const g = getPlans().goals.find(x => x.id === id); if (!g) return; openPlanForm(t('plan.edit'), [{ id: 'n', label: t('plan.name'), value: g.name }, { id: 'a', label: t('plan.target') + ' (RM)', type: 'number', value: g.targetSen / 100 }, { id: 'd', label: t('plan.targetDate'), type: 'date', value: g.targetDate }], async v => {
    const amt = toSen(v('a')), e1 = need(v('n'), amt); if (e1) return e1; if (!okDate(v('d'))) return t('plan.errDate');
    await savePlans(p => { const x = p.goals.find(y => y.id === id); if (x) Object.assign(x, { name: v('n').trim(), targetSen: amt, targetDate: v('d') }); }); }); },
  'g-dep': id => PL.gmove(id, 1), 'g-wd': id => PL.gmove(id, -1),
  gmove: (id, sign) => { const g = getPlans().goals.find(x => x.id === id); if (!g) return; openPlanForm(t(sign > 0 ? 'plan.deposit' : 'plan.withdraw') + ' · ' + g.name, [{ id: 'a', label: t('plan.amount'), type: 'number' }, { id: 'd', label: t('plan.date'), type: 'date', value: F.dateStr() }], async v => {
    const amt = toSen(v('a')); if (!(amt > 0)) return t('plan.errAmount'); if (!F.isDateStr(v('d'))) return t('plan.errDate');
    let bad = '';
    await savePlans(p => { const x = p.goals.find(y => y.id === id); if (!x) return; if (sign < 0 && !P.canWithdraw(x, amt)) { bad = t('plan.errWithdraw'); return; } x.entries.push({ id: plUid(), date: v('d'), amountSen: sign * amt }); });
    return bad; }); },
  'g-arch': id => guard(savePlans(p => { const x = p.goals.find(y => y.id === id); if (x) x.archived = !x.archived; })),
  'd-new': () => openPlanForm(t('plan.addDebt'), [{ id: 'n', label: t('plan.name') }, { id: 'a', label: t('plan.debtTotal'), type: 'number' }, { id: 'y', label: t('plan.dueDay'), type: 'number' }], async v => {
    const amt = toSen(v('a')), e1 = need(v('n'), amt); if (e1) return e1; const day = v('y') === '' ? 0 : Number(v('y')); if (day && !(Number.isInteger(day) && day >= 1 && day <= 31)) return t('plan.errDay');
    await savePlans(p => p.debts.push({ id: plUid(), name: v('n').trim(), totalSen: amt, dueDay: day, archived: false, payments: [] })); }),
  'd-edit': id => { const d = getPlans().debts.find(x => x.id === id); if (!d) return; openPlanForm(t('plan.edit'), [{ id: 'n', label: t('plan.name'), value: d.name }, { id: 'a', label: t('plan.debtTotal'), type: 'number', value: d.totalSen / 100 }, { id: 'y', label: t('plan.dueDay'), type: 'number', value: d.dueDay || '' }], async v => {
    const amt = toSen(v('a')), e1 = need(v('n'), amt); if (e1) return e1; const day = v('y') === '' ? 0 : Number(v('y')); if (day && !(Number.isInteger(day) && day >= 1 && day <= 31)) return t('plan.errDay');
    await savePlans(p => { const x = p.debts.find(y => y.id === id); if (x) Object.assign(x, { name: v('n').trim(), totalSen: amt, dueDay: day }); }); }); },
  'd-pay': id => { const d = getPlans().debts.find(x => x.id === id); if (!d) return; const f = [{ id: 'a', label: t('plan.amount'), type: 'number', value: P.debtRemaining(d) / 100 }, { id: 'd', label: t('plan.date'), type: 'date', value: F.dateStr() }, { id: 'm', label: t('plan.method'), type: 'select', options: methodOptions(), value: 'bank' }]; f.note = t('plan.payNote');
    openPlanForm(t('plan.pay') + ' · ' + d.name, f, async v => {
      const amt = toSen(v('a')); if (!(amt > 0)) return t('plan.errAmount'); if (amt > P.debtRemaining(d)) return t('plan.errAmount'); if (!F.isDateStr(v('d'))) return t('plan.errDate');
      const payId = plUid(), ref = `debt:${id}:${payId}`.slice(0, 80);
      const tx = await store.addTx({ kind: 'expense', amountSen: amt, date: v('d'), category: 'lain', method: v('m'), note: `${t('plan.ev.debt')}: ${d.name}`, ref });
      await savePlans(p => { const x = p.debts.find(y => y.id === id); if (x) x.payments.push({ id: payId, date: v('d'), amountSen: amt, txId: tx.id }); }); }); },
  'd-undo': async id => { const d = getPlans().debts.find(x => x.id === id), last = d?.payments[d.payments.length - 1]; if (!last) return;
    if (last.txId && store.state.ledger.get(last.txId)) await store.deleteTx(last.txId).catch(fail);
    guard(savePlans(p => { const x = p.debts.find(y => y.id === id); if (x) x.payments = x.payments.filter(y => y.id !== last.id); }).then(() => toast(t('plan.payUndone'), { kind: 'ok', ms: 2500 }))); },
  'd-arch': id => guard(savePlans(p => { const x = p.debts.find(y => y.id === id); if (x) x.archived = !x.archived; })),
  's-new': () => PL.sform(null),
  's-edit': id => PL.sform(id),
  sform: id => { const s = id ? getPlans().subs.find(x => x.id === id) : null; if (id && !s) return;
    openPlanForm(t(s ? 'plan.edit' : 'plan.addSub'), [{ id: 'n', label: t('plan.name'), value: s?.name }, { id: 'a', label: t('plan.subAmount'), type: 'number', value: s ? s.amountSen / 100 : '' }, { id: 'c', label: t('plan.cycle'), type: 'select', options: [['monthly', t('plan.monthly')], ['yearly', t('plan.yearly')]], value: s?.cycle || 'monthly' }, { id: 'd', label: t('plan.nextDate'), type: 'date', value: s?.nextDate || F.dateStr() }], async v => {
      const amt = toSen(v('a')), e1 = need(v('n'), amt); if (e1) return e1; if (!F.isDateStr(v('d'))) return t('plan.errDate');
      await savePlans(p => { if (s) { const x = p.subs.find(y => y.id === id); if (x) Object.assign(x, { name: v('n').trim(), amountSen: amt, cycle: v('c'), nextDate: v('d') }); } else p.subs.push({ id: plUid(), name: v('n').trim(), amountSen: amt, cycle: v('c'), nextDate: v('d'), active: true }); }); }); },
  's-toggle': id => guard(savePlans(p => { const x = p.subs.find(y => y.id === id); if (x) x.active = !x.active; })),
  's-paid': async id => { const s = getPlans().subs.find(x => x.id === id); if (!s) return;
    const ref = `sub:${id}:${s.nextDate}`; // idempotent: satu rekod setiap tarikh bayar
    try { if (!ledger().some(x => x.ref === ref)) await store.addTx({ kind: 'expense', amountSen: s.amountSen, date: s.nextDate <= F.dateStr() ? s.nextDate : F.dateStr(), category: 'langganan', method: 'bank', note: s.name, ref });
      await savePlans(p => { const x = p.subs.find(y => y.id === id); if (x && x.nextDate === s.nextDate) x.nextDate = P.advance(x.nextDate, x.cycle); }); toast(t('plan.payDone'), { kind: 'ok', ms: 2500 }); } catch (e) { fail(e); } },
  'c-prev': () => { ui.cm = F.shiftMonth(ui.cm, -1); renderPlan(); }, 'c-next': () => { ui.cm = F.shiftMonth(ui.cm, 1); renderPlan(); },
};
['g', 'd', 's'].forEach(k => { PL[`${k}-del`] = async id => {
  const list = k === 'g' ? 'goals' : k === 'd' ? 'debts' : 'subs', it = getPlans()[list].find(x => x.id === id); if (!it) return;
  const ok = await ask({ title: t('plan.confirmDel', { name: it.name }), body: `<p>${esc(t('plan.confirmDelBody'))}</p>`, actions: [{ label: t('common.cancel'), value: false }, { label: t('plan.delete'), kind: 'add-btn', value: true }] });
  if (ok) guard(savePlans(p => { p[list] = p[list].filter(x => x.id !== id); }).then(() => toast(t('plan.deleted'), { kind: 'ok', ms: 2000 }))); }; });
$('pl-body').onclick = e => { const b = e.target.closest('[data-pa]'); if (!b) return; const f = PL[b.dataset.pa]; if (f) f(b.dataset.id); };

// ═══ Fasa 3: Analitik & laporan ═══
Object.assign(ui, { rm: THIS_YM(), rn: 6 });
$('rp-prev').onclick = () => { ui.rm = F.shiftMonth(ui.rm, -1); render(); };
$('rp-next').onclick = () => { ui.rm = F.shiftMonth(ui.rm, 1); render(); };
$('rp-range').onclick = e => { const b = e.target.closest('button[data-n]'); if (b) { ui.rn = Number(b.dataset.n); renderReport(); } };
function renderReport() {
  if (curTab !== 'laporan') return;
  const all = ledger(), today = F.dateStr(), ym = ui.rm, ins = R.insights(all, ym, today,28);
  $('rp-month').textContent = ymLabel(ym);
  $('rp-stamp').textContent = `Ruang Bajet · ${ymLabel(ym)} · ${t('rep.generated')} ${fmtDate(new Date())}`;
  $('rp-range').innerHTML = [6, 12].map(n => `<button type="button" role="radio" data-n="${n}" aria-checked="${ui.rn === n}">${esc(t(`rep.m${n}`))}</button>`).join('');
  $('rp-sum').innerHTML = [['rep.income', fmt(ins.incomeSen)], ['rep.expense', fmt(ins.expenseSen)], ['rep.rate', ins.savingsRate === null ? '—' : `${Math.round(ins.savingsRate * 100)}%`]]
    .map(([k, v]) => `<div><span class="label">${esc(t(k))}</span><strong>${esc(v)}</strong></div>`).join('');
  $('rp-vs').textContent = ins.expenseChangePct === null ? (ins.savingsRate === null && !ins.count ? t('rep.noData') : t('rep.vsNA'))
    : `${t('rep.vsPrev')}: ${Math.abs(Math.round(ins.expenseChangePct * 100))}% ${t(ins.expenseChangePct >= 0 ? 'rep.up' : 'rep.down')}`;
  // trend
  const tr = R.monthlyTrend(all, ym, ui.rn, today,28), max = Math.max(1, ...tr.map(x => Math.max(x.incomeSen, x.expenseSen)));
  if (tr.every(x => !x.incomeSen && !x.expenseSen)) $('rp-trend').innerHTML = `<p class="muted">${esc(t('rep.noData'))}</p>`;
  else {
    const W = 360, H = 190, B = 26, T0 = 10, ph = H - B - T0, gw = (W - 12) / tr.length, bw = Math.max(4, Math.min(14, gw / 2 - 2));
    $('rp-trend').innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="trend-svg" role="img" aria-label="${esc(t('rep.trend'))}"><line x1="6" x2="${W - 6}" y1="${T0 + ph}" y2="${T0 + ph}" class="tg"/>${tr.map((x, i) => {
      const gx = 6 + gw * i + gw / 2, hi = ph * x.incomeSen / max, he = ph * x.expenseSen / max;
      return `<rect x="${gx - bw - 1}" y="${T0 + ph - hi}" width="${bw}" height="${hi}" rx="3" class="fb-in"><title>${esc(ymLabel(x.ym))} · ${esc(t('rep.income'))}: ${esc(fmt(x.incomeSen))}</title></rect><rect x="${gx + 1}" y="${T0 + ph - he}" width="${bw}" height="${he}" rx="3" class="fb-out"><title>${esc(ymLabel(x.ym))} · ${esc(t('rep.expense'))}: ${esc(fmt(x.expenseSen))}</title></rect>${ui.rn === 6 || i % 2 === 1 ? `<text x="${gx}" y="${H - 8}" text-anchor="middle" class="ta">${esc(x.ym.slice(5))}</text>` : ''}`;
    }).join('')}</svg><div class="legend-inline"><span><i class="dot-in"></i>${esc(t('rep.income'))}</span><span><i class="dot-out"></i>${esc(t('rep.expense'))}</span></div>`;
  }
  // kategori
  const cs = R.categoryShare(all, ym, today,28);
  $('rp-cats').innerHTML = cs.length ? cs.map(c => `<div class="bud-row"><div class="bud-top"><b>${esc(catName('expense', c.cat))}</b><span>${fmt(c.sen)} · ${Math.round(c.share * 100)}%</span></div>${bar(c.share)}</div>`).join('') : `<p class="muted">${esc(t('rep.noData'))}</p>`;
}
$('rp-csv-m').onclick = () => { downloadText(R.toCSV(R.inMonth(ledger(), ui.rm,28)), `ruang-bajet-${ui.rm}.csv`, 'text/csv;charset=utf-8'); toast(t('rep.exported'), { kind: 'ok', ms: 2000 }); };
$('rp-csv-a').onclick = () => { downloadText(R.toCSV(ledger()), `ruang-bajet-semua-${F.dateStr()}.csv`, 'text/csv;charset=utf-8'); toast(t('rep.exported'), { kind: 'ok', ms: 2000 }); };
$('rp-json').onclick = () => guard(exportBackup().then(() => toast(t('rep.exported'), { kind: 'ok', ms: 2000 })));
$('rp-print').onclick = () => window.print();

// ---------- Smart Sync: authenticated pending inbox ----------
let lastSmartPending=0,smartItems=[],smartDevices=[],smartOwner='',smartBusy=false,smartError='',smartLoaded=false;
const smartUid=()=>sync.status.email&&sync.status.uid?sync.status.uid:'';
const smartEnabled=()=>!!smartUid()&&prefGet('rb-smart-'+smartUid())==='1';
function smartOwnerCheck(){
 const uid=smartUid();if(uid!==smartOwner){if($('smart-pair-info')){$('smart-pair-info').value='';if(dialogResolve)dialogResolve(null);}smartOwner=uid;lastSmartPending=0;smartItems=[];smartDevices=[];smartError='';smartLoaded=false;}
 return uid;
}
function smartRender(){
 const uid=smartOwnerCheck(),on=smartEnabled();
 $('smart-count').textContent=on&&smartLoaded?String(smartItems.length):'—';
 const incoming=on&&smartLoaded?smartItems.length:0;if(incoming>lastSmartPending)$('smart-panel').open=true;lastSmartPending=incoming;
 $('smart-home-count').textContent=on&&smartLoaded?String(smartItems.length):'—';
 $('smart-home').dataset.state=on&&smartError?'error':on&&smartLoaded?'active':'off';
 $('smart-home').hidden=!(on&&smartLoaded&&smartItems.length>0);
 $('smart-pair').disabled=smartBusy||!uid;$('smart-refresh').disabled=smartBusy||!uid;
 $('smart-status').textContent=t(!uid?'smart.signIn':smartBusy?'smart.loading':smartError?'smart.error':!on?'smart.off':smartLoaded?'smart.ready':'smart.wait');
 $('smart-settings-status').textContent=$('smart-status').textContent;
 const smartLabel=!uid?'signIn':smartError?'attention':smartBusy?'checking':on&&smartLoaded?(smartDevices.length?'connected':'noDevices'):on?'checking':'disabled';
 $('settings-smart-current').textContent=t('settingsUI.'+smartLabel);
 $('smart-settings').dataset.connection=smartLabel==='connected'?'ready':smartLabel==='attention'?'error':'idle';
 $('smart-items').innerHTML=on&&smartLoaded?smartItems.length?smartItems.map(x=>{
  const exists=CAP.alreadyCaptured([...store.state.ledger.values()],x.id),dup=CAP.possibleDuplicate(ledger(),x),old=CAP.beforeBalance(x,bankPlan());
  const warning=old?'smart.beforeBaseline':exists?'smart.recordedAlready':dup?'smart.duplicate':'';
  return '<div class="smart-inbox-row"><div><b>'+esc(x.merchant)+'</b><small>'+esc(t('pm.'+x.account))+' · '+esc(x.date)+' · '+esc(t('smart.source.'+x.source))+'</small></div><strong>'+esc(fmt(x.amountSen))+'</strong>'+(warning?'<p class="smart-warning">'+esc(t(warning))+'</p>':'')+'<div class="smart-row-actions"><button class="secondary-btn" data-smart-action="dismiss" data-id="'+esc(x.id)+'" type="button">'+esc(t('smart.dismiss'))+'</button><button class="add-btn" data-smart-action="review" data-id="'+esc(x.id)+'" type="button" '+(old&&!exists?'disabled':'')+'>'+esc(t(exists?'smart.finish':'smart.review'))+'</button></div></div>';
 }).join(''):'<p class="fine">'+esc(t('smart.empty'))+'</p>':'';
 $('smart-device-list').innerHTML=on&&smartLoaded?smartDevices.length?smartDevices.map(d=>'<div class="smart-device-row"><div><b>'+esc(d.label)+'</b><small>'+esc(t('pm.'+d.account))+'</small></div><button class="secondary-btn" data-revoke="'+esc(d.id)+'" type="button">'+esc(t('smart.revoke'))+'</button></div>').join(''):'<p class="fine">'+esc(t('smart.noDevices'))+'</p>':'';
 if(smartBusy)document.querySelectorAll('[data-smart-action],[data-revoke]').forEach(b=>b.disabled=true);
}
async function smartRequest(path,uid,data){
 if(!uid||uid!==smartUid())throw Error('Smart Sync account');
 const token=await sync.captureIdentity(uid);
 const result=await CAP.requestCapture(path,token,data,AbortSignal.timeout(12000));
 if(uid!==smartUid())throw Error('Smart Sync account changed');return result;
}
async function smartPull(force=false){
 const uid=smartOwnerCheck();if(!uid||smartBusy||(!force&&!smartEnabled())||!navigator.onLine||document.visibilityState==='hidden')return;
 if(force)prefSet('rb-smart-'+uid,'1');
 smartBusy=true;smartError='';smartRender();
 try{const [r,d]=await Promise.all([smartRequest('inbox',uid),smartRequest('devices',uid)]);
  if(uid!==smartUid())return;
  smartItems=(Array.isArray(r.items)?r.items:[]).map(CAP.normalizeCapture).filter(Boolean);
  smartDevices=(Array.isArray(d.devices)?d.devices:[]).filter(x=>/^[a-f0-9]{64}$/.test(x.id)&&CAP.CAPTURE_ACCOUNTS.includes(x.account)).map(x=>({id:x.id,account:x.account,label:String(x.label||'iPhone').slice(0,40)}));smartLoaded=true;
 }catch{if(uid===smartUid())smartError='network';}
 finally{smartBusy=false;smartRender();}
}
$('smart-refresh').onclick=()=>smartPull(true);
$('smart-pair').onclick=async()=>{
 const uid=smartUid();if(!uid||smartBusy||dialogResolve)return;
 let account;
 const ok=await ask({title:t('smart.pair'),body:'<p class="fine">'+esc(t('smart.pairNote'))+'</p><label>'+esc(t('smart.account'))+'<select id="smart-account-choice">'+CAP.CAPTURE_ACCOUNTS.map(k=>'<option value="'+k+'">'+esc(t('pm.'+k))+'</option>').join('')+'</select></label>',actions:[{label:t('common.cancel'),value:false},{label:t('smart.generate'),value:true,kind:'add-btn'}],validate(v){if(v)account=$('smart-account-choice').value;return true;}});
 if(!ok||uid!==smartUid())return;
 smartBusy=true;smartRender();
 try{const r=await smartRequest('pair',uid,{account,label:'iPhone '+t('pm.'+account)});
  if(!/^[a-f0-9]{64}$/.test(r.key||''))throw Error('Pair');
  prefSet('rb-smart-'+uid,'1');
  const p=ask({title:t('smart.keyReady'),body:'<p class="fine">'+esc(t('smart.keyOnce'))+'</p><textarea id="smart-pair-info" readonly aria-label="'+esc(t('smart.keyReady'))+'"></textarea><button type="button" id="smart-copy" class="secondary-btn">'+esc(t('smart.copy'))+'</button><p class="fine">'+esc(t('smart.walletGuide'))+'</p>',actions:[{label:t('common.close'),value:true,kind:'add-btn'}]});
  const box=$('smart-pair-info');box.value='URL: '+CAP.CAPTURE_URL+'/v1/capture\nAuthorization: Bearer '+r.key+'\nMethod: POST\nContent-Type: application/json\n\nJSON fields:\namount_sen: rounded amount × 100\ncurrency: MYR\nmerchant: Merchant\nsource: wallet (or notification / receipt)\nevent_id: UUID\noccurred_at: ISO 8601 date';
  $('smart-copy').onclick=async()=>{try{await navigator.clipboard.writeText(box.value);toast(t('smart.copied'),{kind:'ok'});}catch{box.focus();box.select();}};
  await p;box.value='';$('dialog-body').innerHTML='';
 }catch{smartError='network';toast(t('smart.error'),{kind:'error'});}
 finally{smartBusy=false;smartRender();smartPull(true);}
};
$('smart-device-list').onclick=async e=>{
 const d=e.target.closest('[data-revoke]');if(!d||smartBusy||dialogResolve)return;const uid=smartUid();
 const ok=await ask({title:t('smart.revoke'),body:'<p>'+esc(t('smart.revokeNote'))+'</p>',actions:[{label:t('common.cancel'),value:false},{label:t('smart.revoke'),value:true,kind:'add-btn'}]});
 if(!ok||uid!==smartUid())return;smartBusy=true;smartRender();try{await smartRequest('revoke',uid,{id:d.dataset.revoke});}catch{smartError='network';}finally{smartBusy=false;smartPull(true);}
};
$('smart-items').onclick=async e=>{
 const b=e.target.closest('[data-smart-action]');if(!b||smartBusy||dialogResolve)return;const uid=smartUid(),item=smartItems.find(x=>x.id===b.dataset.id);if(!uid||!item)return;
 const exists=CAP.alreadyCaptured([...store.state.ledger.values()],item.id);
 if(b.dataset.smartAction==='dismiss'){
  const ok=await ask({title:t('smart.dismiss'),body:'<p>'+esc(t('smart.dismissNote'))+'</p>',actions:[{label:t('common.cancel'),value:false},{label:t('smart.dismiss'),value:true,kind:'add-btn'}]});
  if(!ok||uid!==smartUid())return;smartBusy=true;smartRender();
  try{await smartRequest('resolve',uid,{id:item.id,state:'dismissed'});}catch{smartError='network';}finally{smartBusy=false;smartPull(true);}return;
 }
 if(!exists&&CAP.beforeBalance(item,bankPlan())){toast(t('smart.beforeBaseline'),{kind:'error'});return;}
 let fields;
 if(!exists){
  const dup=CAP.possibleDuplicate(ledger(),item);
  const ok=await ask({title:t('smart.review'),body:'<p class="fine">'+esc(t(dup?'smart.duplicate':'smart.confirmNote'))+'</p><label>'+esc(t('tx.amount'))+'<input id="smart-amt" type="text" inputmode="decimal" value="'+esc(String(item.amountSen/100))+'"></label><label>'+esc(t('tx.category'))+'<select id="smart-cat"><option value="lain">'+esc(catName('expense','lain'))+'</option>'+F.EXPENSE_CATS.filter(c=>c!=='lain').map(c=>'<option value="'+esc(c)+'">'+esc(catName('expense',c))+'</option>').join('')+'</select></label><label>'+esc(t('tx.note'))+'<input id="smart-note" value="'+esc(item.merchant)+'" maxlength="100"></label><p class="fine">'+esc(t('pm.'+item.account))+' · '+esc(item.date)+'</p><label class="check-row"><input type="checkbox" id="smart-confirm-check"> '+esc(t('smart.confirmCheck'))+'</label><p class="form-error" id="smart-review-error" hidden>'+esc(t('smart.confirmRequired'))+'</p>',actions:[{label:t('common.cancel'),value:false},{label:t('common.save'),value:true,kind:'add-btn'}],validate(v){if(!v)return true;const amt=F.parseBillAmount($('smart-amt').value);if(!amt||!$('smart-confirm-check').checked||!F.isDateStr(item.date)||item.date>F.dateStr()){$('smart-review-error').hidden=false;return false;}fields={amountSen:amt,category:$('smart-cat').value,note:$('smart-note').value,date:item.date,method:item.account};return true;}});
  if(!ok||uid!==smartUid())return;
 }
 smartBusy=true;smartRender();
 try{
  // Only acknowledge the remote queue after the deterministic local entry is cloud-confirmed.
  if(!exists){await sync.syncNow();if(uid!==smartUid()||sync.status.phase!=='idle')throw Error('Cloud unavailable');await store.addCapturedExpense(item,fields);}
  await sync.syncNow();
  if(uid!==smartUid()||sync.status.phase!=='idle'||store.pendingItems().some(x=>x.path==='ledger/'+CAP.captureId(item.id)))throw Error('Cloud pending');
  await smartRequest('resolve',uid,{id:item.id,state:'recorded'});toast(t('smart.saved'),{kind:'ok'});
 }catch{toast(t('smart.retry'),{kind:'error'});}
 finally{smartBusy=false;smartPull(true);}
};
$('smart-receipt').onclick=async()=>{
 if(dialogResolve)return;let data;
 const ok=await ask({title:t('smart.receipt'),body:'<p class="fine">'+esc(t('smart.receiptNote'))+'</p><label>'+esc(t('smart.receiptText'))+'<textarea id="smart-receipt-text" rows="5"></textarea></label><label>'+esc(t('smart.account'))+'<select id="smart-receipt-account">'+CAP.CAPTURE_ACCOUNTS.map(k=>'<option value="'+k+'">'+esc(t('pm.'+k))+'</option>').join('')+'</select></label>',actions:[{label:t('common.cancel'),value:false},{label:t('smart.review'),value:true,kind:'add-btn'}],validate(v){if(v)data={amounts:CAP.receiptAmounts($('smart-receipt-text').value),account:$('smart-receipt-account').value};return true;}});
 $('dialog-body').innerHTML='';if(!ok)return;openTx(null,'expense');$('tx-method').value=data.account;if(data.amounts.length===1)$('tx-amount').value=String(data.amounts[0]/100);else toast(t('smart.receiptCheck'),{ms:5500});
};
setInterval(()=>{if(smartEnabled()&&document.visibilityState==='visible')smartPull();},60000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&smartEnabled())smartPull();});

// Partner sharing is explicit, read-only and restricted to aggregates. No bank or
// ledger access is granted by the private link. A revoked link cannot be recreated by sync.
let partnerOwner='',partnerShare=null,partnerBusy=false,partnerError=false,partnerLoaded=false,partnerLast='';
const partnerSnapshot=()=>{
 const v=accountPlan(F.dateStr(),true);if(!v)return null;
 return {month:v.ym,days:v.days,available:v.available,bills:v.commitments,fuel:v.targets.transport,reserve:v.extraTarget,savings:v.protectedSavings,estimated:!!v.estimated};
};
function partnerCheck(){
 const uid=smartUid();
 if(uid!==partnerOwner){partnerOwner=uid;partnerShare=null;partnerLoaded=false;partnerError=false;partnerLast='';}
 return uid;
}
function partnerSavedKey(uid){
 try{const k=JSON.parse(prefGet('rb-partner-'+uid)||'null');return k?.id===partnerShare?.id&&/^[a-f0-9]{64}$/.test(k?.key||'')?k.key:'';}catch{return '';}
}
function partnerRender(){
 const uid=partnerCheck(),s=partnerShare;
 $('partner-status').textContent=t(!uid?'partner.signIn':partnerBusy?'partner.loading':partnerError?'partner.error':s?'partner.active':partnerLoaded?'partner.off':'partner.loading');
 const partnerLabel=!uid?'signIn':partnerError?'attention':partnerBusy||!partnerLoaded?'checking':s?'private':'disabled';
 $('settings-partner-current').textContent=t('settingsUI.'+partnerLabel);
 $('settings-partner').dataset.connection=partnerLabel==='private'?'ready':partnerLabel==='attention'?'error':'idle';
 $('partner-time').textContent=s?.updated_at?t('partner.updated',{time:new Date(s.updated_at).toLocaleString(getLang()==='ms'?'ms-MY':'en-MY',{dateStyle:'short',timeStyle:'short'})}):'';
 $('partner-create').textContent=t(s?'partner.rotate':'partner.create');
 $('partner-create').disabled=!uid||partnerBusy||!partnerLoaded||!bankPlan();
 $('partner-copy').hidden=!s||!partnerSavedKey(uid);$('partner-copy').disabled=partnerBusy;
 $('partner-revoke').hidden=!s;$('partner-revoke').disabled=partnerBusy;
}
async function partnerPull(){
 const uid=partnerCheck();
 if(!uid||partnerBusy||!store.state.ready||sync.status.phase!=='idle'||store.pendingItems().length||!navigator.onLine)return;
 partnerBusy=true;partnerRender();
 try{
  const r=await smartRequest('partner/status',uid);if(uid!==smartUid())return;
  partnerShare=r.share;partnerLoaded=true;partnerError=false;
  if(!partnerShare){partnerLast='';prefSet('rb-partner-'+uid,'');return;}
  const snapshot=partnerSnapshot();if(!snapshot)return;
  const signature=JSON.stringify([partnerShare.id,snapshot]);
  if(signature!==partnerLast){
   if(sync.status.phase!=='idle'||store.pendingItems().length)return;
   const u=await smartRequest('partner/update',uid,{id:partnerShare.id,snapshot});
   if(uid===smartUid()){partnerShare.updated_at=u.updated_at;partnerLast=signature;}
  }
 }catch{if(uid===smartUid())partnerError=true;}
 finally{partnerBusy=false;partnerRender();}
}
function partnerLink(key){return new URL('preview/partner/#'+key,location.href).href;}
async function partnerShowLink(key){
 const p=ask({title:t('partner.link'),body:'<p class="fine">'+esc(t('partner.linkNote'))+'</p><textarea id="partner-link-value" readonly rows="3" aria-label="'+esc(t('partner.link'))+'"></textarea><button type="button" class="secondary-btn" id="partner-link-copy">'+esc(t('partner.copy'))+'</button>',actions:[{label:t('common.close'),value:true}]});
 const box=$('partner-link-value');box.value=partnerLink(key);
 $('partner-link-copy').onclick=async()=>{try{await navigator.clipboard.writeText(box.value);toast(t('partner.copied'),{kind:'ok'});}catch{box.focus();box.select();}};
 await p;box.value='';$('dialog-body').innerHTML='';
}
$('partner-create').onclick=async()=>{
 const uid=partnerCheck();if(!uid||partnerBusy||dialogResolve)return;
 const ok=await ask({title:t(partnerShare?'partner.rotate':'partner.create'),body:'<p>'+esc(t('partner.consent'))+'</p>'+ (partnerShare?'<p>'+esc(t('partner.rotateNote'))+'</p>':''),actions:[{label:t('common.cancel'),value:false},{label:t('partner.create'),value:true,kind:'add-btn'}]});
 if(!ok||uid!==smartUid())return;
 partnerBusy=true;partnerRender();
 try{
  await sync.syncNow();if(uid!==smartUid()||sync.status.phase!=='idle'||store.pendingItems().length)throw Error('Cloud pending');
  const snapshot=partnerSnapshot();if(!snapshot)throw Error('No balance');
  const r=await smartRequest('partner/create',uid,snapshot);
  partnerShare={id:r.id,updated_at:r.updated_at};partnerLast=JSON.stringify([r.id,snapshot]);partnerLoaded=true;partnerError=false;
  prefSet('rb-partner-'+uid,JSON.stringify({id:r.id,key:r.key}));
  await partnerShowLink(r.key);
 }catch{partnerError=true;toast(t('partner.error'),{kind:'error'});}
 finally{partnerBusy=false;partnerRender();}
};
$('partner-copy').onclick=()=>{const key=partnerSavedKey(partnerCheck());if(key&&!dialogResolve)partnerShowLink(key);};
$('partner-revoke').onclick=async()=>{
 const uid=partnerCheck(),id=partnerShare?.id;if(!uid||!id||partnerBusy||dialogResolve)return;
 const ok=await ask({title:t('partner.revoke'),body:'<p>'+esc(t('partner.revokeNote'))+'</p>',actions:[{label:t('common.cancel'),value:false},{label:t('partner.revoke'),value:true,kind:'add-btn'}]});
 if(!ok||uid!==smartUid())return;
 partnerBusy=true;partnerRender();
 try{await smartRequest('partner/revoke',uid,{id});partnerShare=null;partnerLast='';prefSet('rb-partner-'+uid,'');partnerError=false;}
 catch{partnerError=true;}
 finally{partnerBusy=false;partnerRender();partnerPull();}
};
setInterval(()=>{if(document.visibilityState==='visible')partnerPull();},60000);
// ---------- Permulaan ----------
// Store writes emit change then written. Render once; the second event remains available to cloud/broadcast listeners.
store.subscribe(type => { if(type==='status')renderStatus(); else if(type==='change')render(); });
sync.subscribe((type, detail) => {
  if (type === 'conflict') toast(t('toast.conflict', { n: detail }), { ms: 9000 });
  if (prefGet('rb-acct') === '1' && sync.status.uid && !sync.status.email && ['idle', 'error'].includes(sync.status.phase)) { try { localStorage.removeItem('rb-acct'); } catch { /* */ } showGate(); }
  renderStatus(); renderSettings(); smartRender();
  if(sync.status.phase==='idle'&&smartEnabled()&&!smartLoaded&&!smartBusy)smartPull();
  if(sync.status.phase==='idle')partnerPull();else partnerRender();
});
addEventListener('online', renderStatus);
addEventListener('offline', renderStatus);

let bc = null;
try { bc = new BroadcastChannel('ruang-bajet'); bc.onmessage = () => store.reload(); } catch { /* tak disokong */ }
store.subscribe(type => { if (type === 'written' && bc) bc.postMessage('written'); });

function showBanner() {
  const st = store.state, b = $('banner');
  const msgs = [];
  if (!st.storageOk) msgs.push(t('banner.noStorage', { msg: esc(st.fatal?.message || 'storage') }));
  if (st.legacyCorrupt) msgs.push(t('banner.legacyCorrupt'));
  b.hidden = !msgs.length;
  b.innerHTML = msgs.join('<br>');
}

applyTheme();
loadLang().catch(e => console.warn('[i18n]', e)).then(() => {
  applyI18n(); fillCategorySelect(); markLang();
  $('footer-note').textContent = t('footer.note');
  $('app-version').textContent = APP_VERSION; $('settings-release').textContent='v'+APP_VERSION;
  $('app-build').textContent = fmtDate(document.lastModified);
  return store.init();
}).then(() => {
  document.body.classList.remove('is-loading');
  showBanner();
  if(bankPlan()?.month>THIS_YM())ui.dm=bankPlan().month;
  takeBankSetupHash();
  showTab(location.hash.slice(1));
  render();
  $('splash')?.classList.add('hide');
  setTimeout(() => $('splash')?.remove(), 220);
  const msg = sessionStorage.getItem('rb-reset-msg');
  if (msg) { sessionStorage.removeItem('rb-reset-msg'); toast(t(msg === 'ok' ? 'reset.done' : 'reset.cloudFail'), { kind: msg === 'ok' ? 'ok' : 'error', ms: 9000 }); }
  if (prefGet('rb-acct') !== '1' && prefGet('rb-skip') !== '1') showGate();
  if (store.state.storageOk) sync.start();
  if(gateEl.hidden)openQueuedBankSetup();
});

if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(e => console.warn('[sw]', e)));
