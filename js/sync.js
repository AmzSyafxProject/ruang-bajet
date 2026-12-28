// Sync awan PILIHAN (Firebase Realtime Database). Aplikasi berfungsi penuh tanpanya.
// Firebase dimuat secara dinamik: jika CDN gagal/luar talian, data tempatan tetap berjalan.
import * as store from './store.js?v=5.0.0-rc26';
import { withTimeout, now } from './utils.js?v=5.0.0-rc26';

const SDK = 'https://www.gstatic.com/firebasejs/10.14.1';
const config = {
  apiKey: 'AIzaSyD5lPwyOJKy08uqNF0udYVDKqnGuj9xnzY', authDomain: 'ruang-bajet.firebaseapp.com',
  databaseURL: 'https://ruang-bajet-default-rtdb.asia-southeast1.firebasedatabase.app', projectId: 'ruang-bajet',
  storageBucket: 'ruang-bajet.firebasestorage.app', messagingSenderId: '372842407002',
  appId: '1:372842407002:web:b0302b4f0c97e4b0f46463', measurementId: 'G-E2G6FRVTEN',
};
const TIMEOUT = 15000;
const BACKOFF = [5000, 15000, 60000];

// phase: 'off' | 'connecting' | 'idle' | 'syncing' | 'error' | 'unavailable'
export const status = { phase: 'off', error: null, uid: null, email: null, lastPullAt: 0 };
const listeners = new Set();
export const subscribe = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const set = (phase, error = null) => { status.phase = phase; status.error = error; listeners.forEach(fn => fn('status')); };
const notify = (type, detail) => listeners.forEach(fn => fn(type, detail));

let fb = null, authApi = null, authInst = null, database = null, userRef = null, starting = null, running = null, again = false, fails = 0, timer = null;

async function connect() {
  if (userRef) return;
  if (!starting) {
    starting = (async () => {
      set('connecting');
      const [app, auth, db] = await withTimeout(Promise.all([
        import(`${SDK}/firebase-app.js`), import(`${SDK}/firebase-auth.js`), import(`${SDK}/firebase-database.js`),
      ]), TIMEOUT, 'Muat Firebase');
      const fa = app.initializeApp(config);
      authApi = auth; authInst = auth.getAuth(fa); fb = db; database = db.getDatabase(fa);
      await withTimeout(Promise.resolve(authInst.authStateReady?.()), TIMEOUT, 'Sign-in'); // pulihkan sesi tersimpan (akaun e-mel kekal)
      const user = authInst.currentUser || (await withTimeout(auth.signInAnonymously(authInst), TIMEOUT, 'Sign-in')).user;
      attach(user);
      // Bila sambungan pulih, cuba hantar apa yang tertunggak.
      db.onValue(db.ref(database, '.info/connected'), snap => { if (snap.val() === true) schedule(0); });
    })().finally(() => { starting = null; });
  }
  await starting;
}

function attach(user) {
  status.uid = user.uid; status.email = user.email || null; status.lastPullAt = 0;
  userRef = fb.ref(database, `users/${user.uid}`);
  listeners.forEach(fn => fn('status'));
}

// Never expose an anonymous identity or a refresh token to Smart Sync.
export async function captureIdentity(expectedUid){
  const user=authInst?.currentUser;
  if(!user||user.isAnonymous||!user.email||user.uid!==expectedUid||status.uid!==expectedUid)throw Error('Smart Sync sign in');
  const idToken=await user.getIdToken();
  if(authInst?.currentUser?.uid!==expectedUid||status.uid!==expectedUid)throw Error('Smart Sync account changed');
  return idToken;
}

// Akaun e-mel: SATU identiti dikongsi semua peranti. Daftar = naik taraf akaun tanpa nama sedia ada (uid & data kekal).
export async function signUp(email, pw) {
  await connect();
  const u = authInst.currentUser;
  const cred = u && u.isAnonymous
    ? await withTimeout(authApi.linkWithCredential(u, authApi.EmailAuthProvider.credential(email, pw)), TIMEOUT, 'Sign-up')
    : await withTimeout(authApi.createUserWithEmailAndPassword(authInst, email, pw), TIMEOUT, 'Sign-up');
  attach(cred.user);
  return syncNow();
}
export async function signIn(email, pw) {
  await connect();
  const cred = await withTimeout(authApi.signInWithEmailAndPassword(authInst, email, pw), TIMEOUT, 'Sign-in');
  attach(cred.user);
  return syncNow(); // tarik data akaun -> gabung dengan data peranti -> tolak yang belum ada
}
export async function signOutAccount() {
  await connect();
  await authApi.signOut(authInst);
  attach((await withTimeout(authApi.signInAnonymously(authInst), TIMEOUT, 'Sign-in')).user);
}
export function explainAuth(e) {
  const c = String(e?.code || e?.message || '');
  if (/email-already-in-use|credential-already-in-use/.test(c)) return 'exists';
  if (/wrong-password|invalid-credential|user-not-found|invalid-login/.test(c)) return 'wrong';
  if (/weak-password/.test(c)) return 'weak';
  if (/invalid-email/.test(c)) return 'email';
  if (/operation-not-allowed|admin-restricted/.test(c)) return 'disabled';
  if (/too-many/.test(c)) return 'many';
  if (/network|timed out|tamat masa/i.test(c)) return 'net';
  return 'other';
}

// Tarik -> gabung -> tolak. Satu kitaran pada satu masa.
async function cycle() {
  await connect();
  set('syncing');
  const snap = await withTimeout(fb.get(userRef), TIMEOUT, 'Cloud read');
  const remote = snap.exists() ? snap.val() || {} : {};
  status.lastPullAt = Date.now();

  if (remote.v2) {
    const res = await store.mergeRemote(remote.v2.expenses, remote.v2.settings, remote.v2.ledger);
    if (res.conflicts) notify('conflict', res.conflicts);
  } else if (remote.expenses || remote.income != null) {
    // Data awan format lama: guna hanya jika peranti ini benar-benar kosong. Nod lama TIDAK dipadam.
    await store.adoptRemoteLegacy({ income: remote.income, target: remote.target, commute: remote.commute, expenses: remote.expenses });
  }

  const items = store.pendingItems();
  if (items.length) {
    const updates = { 'v2/meta': { schemaVersion: 3, updatedAt: now() } };
    for (const i of items) updates[`v2/${i.path}`] = i.value;
    // update() berbilang laluan: hanya menyentuh v2/*, medan lama kekal sebagai salinan pemulihan.
    await withTimeout(fb.update(userRef, updates), TIMEOUT, 'Cloud write'); // resolve = pelayan sahkan
    await store.markSynced(items);
  } else if (!store.state.settings.has('_lastSyncedAt') || remote.v2) {
    await store.markSynced([]);
  }
}

export const hold = { on: false }; // dihidupkan semasa set semula penuh supaya tiada kitaran sync menulis semula data
export function syncNow() {
  if (!store.state.storageOk || hold.on) return Promise.resolve();
  if (running) { again = true; return running; }
  clearTimeout(timer);
  running = (async () => {
    try {
      do { again = false; await cycle(); } while (again);
      fails = 0;
      set('idle');
    } catch (e) {
      console.warn('[sync]', e);
      // CDN / rangkaian tiada => "unavailable" (bukan ralat pengguna); selainnya ralat sync sebenar.
      const offline = !navigator.onLine;
      set(offline ? 'unavailable' : 'error', e);
      timer = setTimeout(syncNow, BACKOFF[Math.min(fails++, BACKOFF.length - 1)]);
    } finally { running = null; }
  })();
  return running;
}

export function schedule(ms = 900) {
  clearTimeout(timer);
  timer = setTimeout(syncNow, ms);
}

export function start() {
  store.subscribe(type => { if (type === 'written') schedule(); });
  addEventListener('online', () => schedule(0));
  addEventListener('offline', () => set(status.phase === 'idle' ? 'idle' : status.phase));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - status.lastPullAt > 60000) schedule(0);
  });
  schedule(0);
}

// Terjemah ralat Firebase kepada kunci i18n (syncErr.*) supaya punca sebenar jelas di Tetapan.
export function explain(e) {
  const c = String(e?.code || ''), m = String(e?.message || e || '').toLowerCase();
  if (/permission_denied|permission denied/.test(c + m)) return 'rules';
  if (/operation-not-allowed|admin-restricted|configuration-not-found/.test(c + m)) return 'auth';
  if (/api-key|invalid-api/.test(c + m)) return 'key';
  if (/network|timed out|tamat masa/.test(c + m)) return 'net';
  if (/failed to fetch|import|module/.test(m)) return 'sdk';
  return 'other';
}

// Padam SEMUA data akaun semasa di awan (users/<uid>). Hanya dipanggil selepas pengesahan jelas pengguna.
export async function wipeCloud() {
  hold.on = true; clearTimeout(timer);
  await connect();
  await withTimeout(fb.set(userRef, null), TIMEOUT, 'Cloud wipe');
}
