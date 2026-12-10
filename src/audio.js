import restVoice from './assets/komunikat-przerwa.mp3?inline';
import { getLang, tFor } from './i18n/core.js';
import { Capacitor } from '@capacitor/core';

// Sound, speech, vibration and system notifications, ported from the legacy script.
// Every function that makes noise takes the settings object so the sound/vibration toggles apply.

let audioCtx = null;
let activeUtterance = null;
let audioUnlocked = false;

export function getAudioContext() {
  try {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) audioCtx = new AudioContextClass();
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  } catch {
    return null;
  }
}

// Must run from a user gesture (iOS). Opens AudioContext and the speech queue.
export function unlockAudioAndSpeech() {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') ctx.resume();
    if ('speechSynthesis' in window && window.speechSynthesis.paused) window.speechSynthesis.resume();
    if (!audioUnlocked) {
      audioUnlocked = true;
      try {
        const buf = ctx ? ctx.createBuffer(1, 1, 22050) : null;
        if (buf && ctx) {
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.connect(ctx.destination);
          src.start(0);
        }
      } catch {
        // ignore: best-effort unlock
      }
      if ('speechSynthesis' in window) {
        const dummy = new SpeechSynthesisUtterance('​');
        dummy.volume = 0;
        dummy.lang = getLang() === 'en' ? 'en-US' : 'pl-PL';
        window.speechSynthesis.speak(dummy);
      }
    }
  } catch {
    // ignore
  }
}

export function playTone(settings, freq, duration, type = 'sine', gainVal = 0.35) {
  if (!settings.soundEnabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const executeTone = () => {
      try {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, ctx.currentTime);
        gain.gain.setValueAtTime(gainVal, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + duration);
      } catch {
        // ignore
      }
    };
    if (ctx.state === 'suspended') ctx.resume().then(executeTone).catch(() => {});
    else executeTone();
  } catch {
    // ignore
  }
}

export function vibrate(settings, pattern) {
  if (settings.vibrateEnabled && navigator.vibrate) {
    try {
      navigator.vibrate(pattern);
    } catch {
      // ignore
    }
  }
}

export function soundSetLogged(settings) {
  playTone(settings, 587.33, 0.08, 'triangle', 0.25);
  setTimeout(() => playTone(settings, 880, 0.12, 'sine', 0.25), 60);
  vibrate(settings, [40]);
}

export function soundTimerFinished(settings) {
  playTone(settings, 523.25, 0.2, 'sine', 0.35);
  setTimeout(() => playTone(settings, 659.25, 0.2, 'sine', 0.35), 180);
  setTimeout(() => playTone(settings, 783.99, 0.4, 'triangle', 0.4), 360);
  vibrate(settings, [300, 150, 300, 150, 450]);
}

export function speakVoiceNotification(settings, text) {
  if (!settings.soundEnabled) return;
  if (text === undefined) text = tFor(getLang())('audio.restOverShort');
  // The recorded clip is Polish; in English mode use the device voice instead.
  if (getLang() === 'pl' && text === 'Koniec przerwy! Czas na serię.') {
    try {
      const clip = new Audio(restVoice);
      const playback = clip.play();
      if (playback && typeof playback.catch === 'function') playback.catch(() => speakDeviceVoice(settings, text));
      return;
    } catch {
      // Use device speech if the browser cannot start the recording.
    }
  }
  speakDeviceVoice(settings, text);
}

function speakDeviceVoice(settings, text) {
  if (!settings.soundEnabled) return;
  try {
    if (!('speechSynthesis' in window)) return;
    const lang = getLang();
    const voicePrefix = lang === 'en' ? 'en' : 'pl';
    window.speechSynthesis.cancel();
    setTimeout(() => {
      try {
        window.speechSynthesis.resume();
        const utterance = new SpeechSynthesisUtterance(text);
        activeUtterance = utterance;
        utterance.lang = lang === 'en' ? 'en-US' : 'pl-PL';
        utterance.rate = 0.95;
        utterance.pitch = 1.0;
        utterance.volume = 1.0;
        const voices = window.speechSynthesis.getVoices();
        if (voices && voices.length > 0) {
          const matching = voices.filter(v => new RegExp(`^${voicePrefix}(?:[-_]|$)`, 'i').test(v.lang || ''));
          const voice = matching.find(v => v.localService && /enhanced|premium|natural|neural|ulepszon/i.test(v.name || ''))
            || matching.find(v => v.localService)
            || matching[0];
          if (voice) utterance.voice = voice;
        }
        utterance.onend = () => {
          activeUtterance = null;
        };
        utterance.onerror = () => {
          activeUtterance = null;
        };
        window.speechSynthesis.speak(utterance);
        setTimeout(() => {
          if (window.speechSynthesis && window.speechSynthesis.paused) window.speechSynthesis.resume();
        }, 80);
      } catch (error) {
        console.warn('SpeechSynthesis inner error:', error);
      }
    }, 50);
  } catch (error) {
    console.warn('SpeechSynthesis error:', error);
  }
}

export function testAudioAndSpeech(settings) {
  unlockAudioAndSpeech();
  soundTimerFinished(settings);
  setTimeout(() => speakVoiceNotification(settings, tFor(getLang())('audio.restOver')), 420);
}

// W apce natywnej (Capacitor) WebView Androida nie ma webowego Notification API —
// powiadomienia idą przez wtyczkę lokalnych powiadomień systemowych.
// Uwaga: Android ważność kanału pamięta z chwili jego utworzenia — nowy kanał
// gwarantuje najwyższą ważność (heads-up) także po aktualizacjach przez APK.
const NATIVE_NOTIFICATION_CHANNEL = 'timer_hi';
const LEGACY_NOTIFICATION_CHANNEL = 'timer';
const isNativeApp = () => Capacitor.isNativePlatform();

// Wtyczka Capacitor to Proxy z funkcją na KAŻDĄ własność, także „then” — jest
// więc „thenable”. Zwrócenie jej wprost z obietnicy sprawiało, że JS adoptował
// ją jak obietnicę, wołał w tle LocalNotifications.then() i cała sekwencja
// (kanał + zgoda) zawisała po cichu. Dlatego wraca opakowana w { plugin }.
function loadLocalNotifications() {
  return import('@capacitor/local-notifications').then(({ LocalNotifications }) => ({ plugin: LocalNotifications }));
}

// Prosi o zgodę, jeśli brak; zwraca stan zgody po ewentualnym dialogu
// (na Androidzie dopiero po odpowiedzi użytkownika) albo null przy błędzie.
export async function requestNotificationPermissionIfNeeded() {
  try {
    if (isNativeApp()) {
      const { plugin: LocalNotifications } = await loadLocalNotifications();
      try {
        await LocalNotifications.createChannel({
          id: NATIVE_NOTIFICATION_CHANNEL,
          name: 'Timer treningowy',
          importance: 5,
          vibration: true,
        });
      } catch {
        // Kanał już istnieje albo apka nie wymaga kanałów.
      }
      // Stary kanał mógł utknąć na niskiej ważności z wcześniejszych wersji.
      try {
        await LocalNotifications.deleteChannel({ id: LEGACY_NOTIFICATION_CHANNEL });
      } catch {
        // Brak API — kanał po prostu zostanie.
      }
      const state = await LocalNotifications.checkPermissions();
      if (state.display === 'granted') return 'granted';
      const after = await LocalNotifications.requestPermissions();
      return after.display || 'prompt';
    }
    if ('Notification' in window && Notification.permission === 'default') return await Notification.requestPermission();
    if ('Notification' in window) return Notification.permission;
  } catch {
    // ignore
  }
  return null;
}

// Aktualny stan zgody na powiadomienia systemowe: granted / denied / prompt.
export async function checkNotificationPermission() {
  try {
    if (isNativeApp()) {
      const { plugin: LocalNotifications } = await loadLocalNotifications();
      const state = await LocalNotifications.checkPermissions();
      return state.display || 'prompt';
    }
    if ('Notification' in window) return Notification.permission;
  } catch {
    // ignore
  }
  return 'denied';
}

// Gdy Android raz na stałe odmówił zgody, systemowy dialog się już nie pokaże —
// jedyna droga to ustawienia powiadomień aplikacji w systemie.
export function openSystemNotificationSettings() {
  try {
    if (isNativeApp()) {
      const bars = Capacitor.Plugins && Capacitor.Plugins.SystemBars;
      if (bars && typeof bars.openNotificationSettings === 'function') {
        bars.openNotificationSettings().catch(() => {});
      }
    }
  } catch {
    // ignore
  }
}

export function sendSystemNotification(title, body) {
  try {
    if (isNativeApp()) {
      const scheduleViaPlugin = () => {
        loadLocalNotifications()
          .then(({ plugin: LocalNotifications }) => LocalNotifications.schedule({
            // Powiadomienie bez harmonogramu pokazuje się natychmiast;
            // stałe id podmienia poprzednie (brak stosu powiadomień timera).
            notifications: [{ id: 1, title, body, channelId: NATIVE_NOTIFICATION_CHANNEL }],
          }))
          .catch(() => {});
      };
      // Preferuj natywny alert z full-screen intent: wybudza zablokowany
      // ekran (jak budzik) i daje pełny baner gdy ekran jest włączony.
      const bars = Capacitor.Plugins && Capacitor.Plugins.SystemBars;
      if (bars && typeof bars.showTimerAlert === 'function') {
        bars.showTimerAlert({ title, body }).catch(() => scheduleViaPlugin());
      } else {
        scheduleViaPlugin();
      }
      return;
    }
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    // System banners deliberately ignore the in-app audio mute setting. On phones,
    // showNotification() is the persistent notification API; it also works before
    // a newly registered worker has taken control of this page.
    const options = { body, icon: 'icon-192.png' };
    const persistentOptions = { ...options, badge: 'icon-192.png', vibrate: [200, 100, 200], tag: 'workout-timer', renotify: false };
    const showFallback = () => {
      try { new Notification(title, options); } catch { /* mobile fallback unavailable */ }
    };
    const serviceWorker = navigator.serviceWorker;
    if (serviceWorker) {
      const registration = typeof serviceWorker.getRegistration === 'function'
        ? serviceWorker.getRegistration()
        : serviceWorker.ready;
      registration
        .then(reg => {
          if (!reg || typeof reg.showNotification !== 'function') {
            showFallback();
            return undefined;
          }
          return reg.showNotification(title, persistentOptions);
        })
        .catch(showFallback);
      return;
    }
    showFallback();
  } catch {
    // ignore
  }
}

// W natywnej apce licznik odpoczynku tyka w WebView, a Android po kilku minutach
// w tle (Doze, oszczędzacz baterii, wygaszony ekran) WebView zamraża — JS wtedy
// nie działa i baner „koniec odpoczynku" przestawał się pokazywać. Dlatego przy
// starcie odpoczynku planujemy powiadomienie NATYWNIE: systemowy alarm (z allow-
// WhileIdle) pokaże baner o czasie, nawet gdy proces apki zostanie uśpiony lub
// ubity. Stały id podmienia poprzednie planowanie (jeden aktywny licznik).
const NATIVE_TIMER_SCHEDULED_ID = 2;

export function scheduleNativeTimerNotification(title, body, atMs) {
  if (!isNativeApp()) return;
  loadLocalNotifications()
    .then(({ plugin: LocalNotifications }) => LocalNotifications
      .cancel({ notifications: [{ id: NATIVE_TIMER_SCHEDULED_ID }] })
      .catch(() => {})
      .then(() => LocalNotifications.schedule({
        notifications: [{
          id: NATIVE_TIMER_SCHEDULED_ID,
          title,
          body,
          channelId: NATIVE_NOTIFICATION_CHANNEL,
          schedule: { at: new Date(atMs), allowWhileIdle: true },
        }],
      })))
    .catch(() => {});
}

export function cancelNativeTimerNotification() {
  if (!isNativeApp()) return;
  loadLocalNotifications()
    .then(({ plugin: LocalNotifications }) => LocalNotifications.cancel({ notifications: [{ id: NATIVE_TIMER_SCHEDULED_ID }] }))
    .catch(() => {});
}
