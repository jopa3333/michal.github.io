# Poradnik Trecord — jak to wszystko działa i jak zgłaszać zmiany

Praktyczna ściąga dla właściciela projektu. Dla dewelopera/agenta: jednolite źródło to `src/`, PWA serwuje `trecord.pl`, apka Android to Capacitor (`android/`), budowana w GitHub Actions.

## 1. Jak to jest zbudowane

Jedno źródło kodu, dwa produkty:

- **PWA (apka web)** → działa na **trecord.pl** w przeglądarce i po „Dodaj do ekranu głównego". Zmiany wchodzą **automatycznie, w ~2 min po pushu** (workflow `deploy-pages.yml`).
- **Apka Android (Capacitor)** → ten sam kod spakowany do natywnej apki (`.apk` do testów z ręki, `.aab` do Google Play). Zmiany wchodzą **dopiero po przebudowaniu paczki** i zainstalowaniu nowej wersji.

Gałęzie w repo: `main` (żywa strona) i `android-app` (apka Android). „Push" zawsze znaczy: na żywą stronę. Apkę przebudowuje się na żądanie.

## 2. Za co odpowiada który plik

| Chcesz zmienić... | Plik |
|---|---|
| Zakładka Trening (przebieg, guziki serii, timer) | `src/components/WorkoutTab.jsx` |
| Pulpit Start (statystyki, odznaki, kontakt, konto Google) | `src/components/StartTab.jsx` |
| Zakładka Plan (lista ćwiczeń, Plany, Dodaj ćwiczenie) | `src/components/PlanTab.jsx` |
| Historia (wyniki, rekordy, wykresy) | `src/components/HistoryTab.jsx` |
| Ustawienia (sekcje, kopia, zarządzanie danymi) | `src/components/SettingsTab.jsx` |
| Okienka (kontakt, edycja ćwiczenia, import planu, osiągnięcia) | `src/components/Modals.jsx` |
| Tutorial / przewodnik | `src/components/Tutorial.jsx` |
| Dowolny tekst PL/EN | `src/i18n/*.js` (np. `workout.js`, `settings.js`) |
| Wygląd (kolory, odstępy, animacje) | `src/styles.css` |
| Baza ćwiczeń i gotowe plany | `src/data.js` |
| Obliczenia (progresja, rekordy, statystyki) | `src/logic.js` |
| Logowanie Google i kopia na Dysku | `src/gdrive.js` |
| Formularz kontaktowy (maile) | `src/contact.js` |
| Nawigacja, zakładki, cała „spina" apki | `src/App.jsx` |
| Konfiguracja budowania | `vite.config.js` |
| Ikony, manifest, polityka prywatności, powiązanie apki z domeną | `public/` |

## 3. Rytm zgłaszania zmian (workflow)

1. Opis po ludzku, co ma się zmienić (kilka rzeczy naraz — jak najbardziej).
2. Agent zmienia i daje **podgląd na OpenBot** do obejrzenia.
3. Po sprawdzeniu: „**ok, push**" → zmiana idzie na `trecord.pl`. Zgoda dotyczy tylko tej jednej zmiany; każda kolejna znów zaczyna się od podglądu.
4. Apka Android: „**przebuduj apkę**" → agent scala `main` do `android-app`, Actions buduje, agent podpisuje kluczem i daje świeży `.apk` (i `.aab` do sklepu).

Przykłady poleceń:

- „W Historii dodaj filtr po nazwie ćwiczenia. Jak podgląd ok, to push."
- „Zmień tekst powitania w tutorialu na krótszy."
- „Przebuduj apkę z tym co mamy i podaj nowy plik."

## 4. Czy zmiana wejdzie w PWA, w apkę, czy w oba?

| Rodzaj zmiany | trecord.pl (PWA) | Apka Android |
|---|---|---|
| Cokolwiek w kodzie apki (UI, teksty, logika) | od razu po pushu | dopiero po przebudowaniu apki |
| Ustawienia Google Cloud (logowanie, uprawnienia) | od razu | od razu (bez przebudowy) |
| `public/.well-known/assetlinks.json` (pełny ekran bez paska) | od razu | od razu |
| Reklamy (po wpięciu AdMob) | nie dotyczy | zmienia się zdalnie przez panel AdMob |

Zasada: **kod = wszędzie, ale apka wymaga przebudowania; konfiguracje Google = wszędzie od razu.**

## 5. Strategia rozwoju

- Rozwijaj normalnie na `main` (podgląd → ok → push), testuj na `trecord.pl` — to najszybsza pętla.
- Apkę przebudowuj **na żądanie**: przed testem na telefonie albo przed wydaniem nowej wersji do Play. Każda przebudowa bierze aktualny `main`, więc apka nie zostaje w tyle.
- Nowa wersja do sklepu = agent buduje i podpisuje `.aab`, właściciel klika upload w Play Console.

## 6. Zaplecze (serwer)

- Kod: `/home/ubuntu/podprojekt_silownia/michal.github.io`
- Klucz podpisujący apki + hasło: `/home/ubuntu/android-tools/keys` (backup u właściciela — **klucz jest bezcenny**, bez niego nie ma aktualizacji apki)
- Zbudowane paczki: `/home/ubuntu/android-tools/cap-build`
- Podgląd na OpenBot: trening-2026-poprawki… .openbot.site

## 7. Ważne konta i konfiguracje zewnętrzne

- **Google Cloud Console** — klient OAuth „Aplikacja Siłownia"; autoryzowane źródła: `https://trecord.pl` (web), `https://localhost` (apka Capacitor).
- **Google Play Console** — konto dewelopera (25 USD); wgrywanie `.aab`, Play App Signing włączony; odcisk SHA-256 z konsoli trzeba dopisać do `assetlinks.json`.
- **AdMob** — do wpięcia reklam w apce (ID aplikacji + jednostek reklamowych).
- **Web3Forms** — formularz kontaktowy wysyła na skrzynkę Trecorda (zgłoszenia lądują TYLKO tam; nadawca dostaje odpowiedź przez Reply).
