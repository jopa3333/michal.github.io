// ============================================================
// Kopia w chmurze — Google Drive przez Google Identity Services.
// Logowanie działa bez własnego serwera: token dostaje przeglądarka
// (implicit flow), zakres ograniczony do drive.file — apka widzi tylko
// pliki, które sama utworzyła ("trening2026_backup.json").
// ============================================================

export const DRIVE_FILE_NAME = 'trening2026_backup.json';
export const DRIVE_SCOPES = 'openid email profile https://www.googleapis.com/auth/drive.file';

// Identyfikator klienta OAuth tej aplikacji (Google Cloud Console → Credentials).
// To nie jest sekret — identyfikatory klienta stron WWW są jawne i widoczne
// w kodzie każdej aplikacji z „Zaloguj z Google". Logowanie i tak działa tylko
// z domen zarejestrowanych w „Authorized JavaScript origins".
export const CLIENT_ID = '219879683829-d1t3a48du6b9cpnrurbn0tbapeb0pqqp.apps.googleusercontent.com';

const GIS_SRC = 'https://accounts.google.com/gsi/client';
let gisPromise = null;

// Wczytuje bibliotekę Google Identity Services dopiero przy pierwszym
// logowaniu — startup apki zostaje lekki.
export function loadGis() {
  if (typeof window === 'undefined') return Promise.reject(new Error('Brak window'));
  if (window.google && window.google.accounts && window.google.accounts.oauth2) return Promise.resolve();
  if (gisPromise) return gisPromise;
  gisPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisPromise = null;
      reject(new Error('Nie udało się wczytać biblioteki Google'));
    };
    document.head.appendChild(script);
  });
  return gisPromise;
}

// Tokeny trzymane tylko w pamięci (nigdy w localStorage — to sekret).
// Ważą się ~1 h, odświeżenie wymaga kliknięcia "Kopia teraz" /
// cichego ponownego uzgodnienia przez zalogowaną sesję Google.
const tokenCache = new Map();

export function hasFreshToken(clientId, now = Date.now()) {
  const entry = tokenCache.get(clientId);
  return Boolean(entry && entry.expiresAt > now);
}

export function clearToken(clientId) {
  tokenCache.delete(clientId);
  if (isNativeApp()) {
    loadNativeAuth().then(({ plugin }) => plugin.signOut()).catch(() => {});
  }
}

// Prosi o token; przy zgodzie danej wcześniej (prompt: '') Google
// zwykle oddaje token bez żadnego okna (ciche odświeżenie).
// W apce natywnej (Capacitor) logowanie webowe nie wraca z karty
// przeglądarki do WebView — token bierzemy przez wtyczkę, która otwiera
// systemowy wybór konta Google.
import { Capacitor } from '@capacitor/core';

const isNativeApp = () => Capacitor.isNativePlatform();

// Każdy krok natywnego logowania ma deadline — gdyby wtyczka zawiesiła
// obietnicę (nie otwiera okna i nigdy nie odpowiada), apka po chwili
// pokaże komunikat z nazwą kroku zamiast wisieć w „Chwila..." bez końca.
function withStepTimeout(stepFactory, ms, label) {
  let timer = null;
  return Promise.race([
    stepFactory(),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`timeout_${label}`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

// UWAGA (bug „Chwila..." bez końca): obiekt wtyczki Capacitora odpowiada
// funkcją na KAŻDĄ własność, także „then" — jest więc „thenable". Zwrócenie
// go wprost z funkcji async sprawiało, że await zaadoptował go jak obietnicę,
// wołał w tle GoogleAuth.then() i całe logowanie ginęło po cichu. Dlatego
// wtyczka zawsze wraca opakowana w zwykły obiekt { plugin }.
let nativeAuthCache = null;

function loadNativeAuth() {
  if (!nativeAuthCache) {
    nativeAuthCache = (async () => {
      const { GoogleAuth } = await withStepTimeout(
        () => import('@codetrix-studio/capacitor-google-auth'), 10000, 'import');
      await withStepTimeout(() => GoogleAuth.initialize(), 10000, 'init');
      return { plugin: GoogleAuth };
    })();
    nativeAuthCache.catch(() => { nativeAuthCache = null; });
  }
  return nativeAuthCache;
}

async function requestNativeToken(clientId) {
  const { plugin: GoogleAuth } = await loadNativeAuth();
  let auth = null;
  try {
    // Ciche odświeżenie, gdy konto już zostało wybrane wcześniej.
    const refreshed = await withStepTimeout(() => GoogleAuth.refresh(), 10000, 'refresh');
    if (refreshed && refreshed.accessToken) auth = refreshed;
  } catch {
    // Niezalogowany — poniżej normalne okno wyboru konta.
  }
  if (!auth) {
    const user = await withStepTimeout(() => GoogleAuth.signIn(), 90000, 'signin');
    auth = user && user.authentication;
  }
  if (!auth || !auth.accessToken) throw new Error('token_error');
  // Natywna wtyczka nie podaje czasu życia tokena — zakładamy ostrożnie 50 min.
  tokenCache.set(clientId, { token: auth.accessToken, expiresAt: Date.now() + 50 * 60 * 1000 });
  return auth.accessToken;
}

export async function requestToken({ clientId, prompt = '' } = {}) {
  if (!clientId) throw new Error('Brak Client ID');
  if (hasFreshToken(clientId)) return tokenCache.get(clientId).token;
  if (isNativeApp()) return requestNativeToken(clientId);
  await loadGis();
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPES,
      prompt,
      callback: response => {
        if (response && response.access_token) {
          tokenCache.set(clientId, {
            token: response.access_token,
            expiresAt: Date.now() + ((Number(response.expires_in) || 3600) - 60) * 1000,
          });
          resolve(response.access_token);
        } else {
          reject(new Error((response && response.error) || 'token_error'));
        }
      },
      error_callback: error => reject(new Error((error && error.type) || 'token_error')),
    });
    client.requestAccessToken();
  });
}

// Kim jest zalogowany użytkownik (dla podpisu "Zalogowano jako...").
export async function fetchUserInfo(token, fetchFn = fetch) {
  const res = await fetchFn('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`userinfo ${res.status}`);
  const data = await res.json();
  return { email: data.email || '', name: data.name || '' };
}

function authHeaders(token) {
  return { Authorization: `Bearer ${token}` };
}

// Szuka pliku kopii na Dysku; null = jeszcze nie ma żadnej kopii.
export async function findBackupFile(token, fetchFn = fetch) {
  const query = `name = '${DRIVE_FILE_NAME}' and trashed = false`;
  const url =
    'https://www.googleapis.com/drive/v3/files' +
    `?q=${encodeURIComponent(query)}` +
    `&fields=${encodeURIComponent('files(id, name, modifiedTime)')}` +
    `&orderBy=${encodeURIComponent('modifiedTime desc')}` +
    '&pageSize=5';
  const res = await fetchFn(url, { headers: authHeaders(token) });
  if (!res.ok) throw new Error(`drive list ${res.status}`);
  const data = await res.json();
  const files = Array.isArray(data.files) ? data.files : [];
  return files.length ? { id: files[0].id, modifiedTime: files[0].modifiedTime } : null;
}

// Nowy plik: multipart; istniejący: nadpis (media PATCH).
export async function uploadBackupFile(token, { fileId = null, content }, fetchFn = fetch) {
  if (fileId) {
    const url = `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media`;
    const res = await fetchFn(url, {
      method: 'PATCH',
      headers: { ...authHeaders(token), 'Content-Type': 'application/json' },
      body: content,
    });
    if (!res.ok) throw new Error(`drive upload ${res.status}`);
    return res.json();
  }
  const boundary = `trening2026boundary${Date.now()}`;
  const metadata = JSON.stringify({ name: DRIVE_FILE_NAME, mimeType: 'application/json' });
  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    metadata,
    `--${boundary}`,
    'Content-Type: application/json',
    '',
    content,
    `--${boundary}--`,
  ].join('\r\n');
  const url = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id';
  const res = await fetchFn(url, {
    method: 'POST',
    headers: { ...authHeaders(token), 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
  if (!res.ok) throw new Error(`drive upload ${res.status}`);
  return res.json();
}

export async function downloadBackupFile(token, fileId, fetchFn = fetch) {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`;
  const res = await fetchFn(url, { headers: authHeaders(token) });
  if (!res.ok) throw new Error(`drive download ${res.status}`);
  const text = await res.text();
  return JSON.parse(text);
}
