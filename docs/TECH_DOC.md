# ReportersWatch — dokumentacja techniczna

## 1. Architektura

ReportersWatch składa się z frontendowej aplikacji webowej, backendowego API, workera przetwarzającego multimedia oraz usług PostgreSQL i Redis.

```mermaid
flowchart LR
    U[Przeglądarka] --> WEB[Frontend React / Nginx]
    WEB --> API[Backend FastAPI]
    API --> DB[(PostgreSQL)]
    API --> Q[(Redis / RQ)]
    Q --> W[Worker]
    W --> MC[media_core]
    MC --> FF[FFmpeg / PyAV / lokalne adaptery]
    API --> STORE[(Szyfrowany magazyn plików)]
    W --> STORE
    API -.-> TMP[Tmpfs: pliki tymczasowe]
    W -.-> TMP
```

`PostgreSQL` przechowuje metadane, statusy i historię operacji. Oryginały i wersje robocze są przechowywane poza bazą w postaci zaszyfrowanej. Redis przechowuje kolejkę zadań; nie jest magazynem multimediów.

## 2. Technologie

| Obszar | Technologie |
|---|---|
| Frontend | React 19, TypeScript, Vite, Nginx |
| Backend API | Python 3.12, FastAPI, Pydantic, SQLAlchemy, Alembic |
| Baza danych | PostgreSQL 17 |
| Kolejka i worker | Redis 7.2, RQ |
| Przetwarzanie mediów | FFmpeg/FFprobe, PyAV, OpenCV, NumPy |
| OCR i ASR | Tesseract, Faster-Whisper (lokalny model `base`) |
| Bezpieczeństwo | TOTP, sesje cookie, CSRF, AES-256-GCM |
| Uruchomienie | Docker Compose |

## 3. Usługi uruchamiane przez Docker Compose

| Usługa | Odpowiedzialność |
|---|---|
| `web` | Serwuje frontend przez Nginx. |
| `api` | Obsługuje logowanie, import, zadania, korekty, akceptację, eksport, odzyskiwanie i retencję. |
| `worker` | Pobiera zadania z RQ i uruchamia pipeline multimedialny. |
| `db` | Przechowuje dane aplikacji i metadane zadań. |
| `redis` | Obsługuje kolejkę RQ. |

API i worker korzystają ze wspólnego wolumenu zaszyfrowanych plików oraz z oddzielnych katalogów tymczasowych `tmpfs`. Usługi bazy i kolejki nie są publikowane na portach hosta. Interfejs i API są domyślnie dostępne lokalnie na `127.0.0.1`.

## 4. Struktura repozytorium

| Katalog / plik | Zawartość |
|---|---|
| `frontend/` | Aplikacja React, widoki, edytor masek, testy UI i E2E. |
| `backend/src/reporterswatch_api/` | API, autoryzacja, modele, kolejka, worker, workflow, storage i retencja. |
| `backend/migrations/` | Migracje schematu bazy danych Alembic. |
| `media_core/src/media_core/` | Walidacja, pipeline audio/wideo, detekcja, OCR, ASR, tracking i korekty. |
| `contracts/` | Kontrakty OpenAPI i statusów. |
| `demo_data/` | Generatory, manifesty i syntetyczne materiały demonstracyjne. |
| `scripts/` | Konfiguracja środowiska, przygotowanie fixture i pakowanie wersji beta. |


## 5. Frontend

Frontend odpowiada za interfejs użytkownika, obsługę sesji, zarządzanie zadaniami oraz przegląd i edycję wyników anonimizacji.

### Główne komponenty

| Komponent | Funkcja |
|---|---|
| `main.tsx` | Punkt wejściowy aplikacji React: inicjalizuje renderowanie `App` i ładuje arkusze stylów oraz fonty. |
| `App.tsx` | Główny widok aplikacji, logowanie, zarządzanie sesją, nawigacja i dostęp zależny od roli. |
| `Dashboard.tsx` | Lista materiałów, wyszukiwanie, filtrowanie statusów, statystyki i ustawienia. |
| `ImportForm.tsx` | Import plików, wybór cech anonimizacji i profilu reportera oraz sprawdzanie dostępności adapterów. |
| `MaterialDetail.tsx` | Szczegóły zadania, historia statusów, aktualny etap przetwarzania i retencja. |
| `ActiveStage.tsx` | Informacja o aktualnym etapie i czasie przetwarzania. |
| `ReviewPanel.tsx` | Główny edytor materiałów: odtwarzanie, korekty masek, weryfikacja, akceptacja i eksport. |
| `ReviewTimeline.tsx` | Oś czasu zdarzeń, masek i transformacji oraz panel diagnostyczny wykryć. |
| `MaskSurface.tsx` | Wyświetlanie masek i obsługa ich edycji bezpośrednio na obrazie. |
| `EditorDialogs.tsx` | Okna dialogowe edycji i potwierdzania zmian wymagających uzasadnienia. |
| `NumberField.tsx` | Precyzyjna edycja wartości liczbowych i parametrów masek. |
| `RecoveryControl.tsx` | Kontrolowane odzyskiwanie oryginałów z ponownym TOTP. |
| `RetentionSettings.tsx` | Konfiguracja retencji przez administratora. |
| `OperationalStatistics.tsx` | Prezentacja statystyk przetwarzania. |
| `ThemeToggle.tsx` | Przełączanie motywu jasnego i ciemnego. |
| `EditorIcons.tsx` | Zestaw ikon SVG wykorzystywanych w edytorze, m.in. do wyboru i rysowania masek, cofania zmian, odtwarzania oraz obsługi narzędzi. |

### Moduły pomocnicze

| Moduł | Zastosowanie |
|---|---|
| `api.ts` | Komunikacja z backendem, obsługa sesji, żądań CSRF, importu i pobierania plików. |
| `generated/api.ts` | Typy TypeScript generowane na podstawie kontraktu OpenAPI. |
| `editorGeometry.ts` | Przeliczanie współrzędnych, rozmiarów i położenia masek. |
| `editorSession.ts` | Zarządzanie zmianami, historią edycji i korektami. |
| `editorShortcuts.ts` | Obsługa skrótów klawiszowych. |
| `editorLayout.tsx`, `editorLayoutState.ts` | Regulacja paneli, ich rozmieszczenia i zapamiętywanie układu edytora. |
| `timelineProjection.ts` | Grupowanie i odwzorowanie wykryć na osi czasu. |
| `materials.ts`, `features.ts` | Obsługa statusów zadań i nazw cech anonimizacji. |
| `theme.ts` | Zarządzanie motywem interfejsu. |

Style aplikacji są podzielone na pliki w `frontend/src/styles/`.

## 6. Backend

Backend jest aplikacją FastAPI. Główne moduły w `backend/src/reporterswatch_api/`:

| Moduł | Odpowiedzialność |
|---|---|
| `auth.py`, `security.py`, `http_safety.py` | Logowanie, TOTP, sesje, role, CSRF i zabezpieczenia HTTP. |
| `importer.py` | Walidacja importu i zapis zaszyfrowanego oryginału. |
| `models.py`, `schemas.py`, `database.py` | Modele SQLAlchemy, Data Transfer Object i połączenie z bazą. |
| `lifecycle.py`, `workflow.py` | Statusy zadań i reguły przejść między etapami. |
| `queueing.py`, `worker.py`, `worker_status.py` | Kolejka RQ, przetwarzanie i kontrola gotowości workera. |
| `editorial.py`, `manual_verification.py` | Korekty masek i ręczne rozstrzyganie chronionych fragmentów. |
| `preview.py`, `export_contract.py` | Chroniony podgląd i kontrakt eksportu. |
| `storage.py` | Odczyt i zapis zaszyfrowanych plików. |
| `retention.py` | Polityka retencji i sprzątanie wygasłych danych. |
| `diagnostics.py` | Stan usług i dostępność adapterów. |

### Modele danych

- `User` — konto, rola i dane uwierzytelnienia.
- `AuthSession` — aktywna sesja użytkownika.
- `LoginThrottle` — ograniczanie nieudanych prób logowania.
- `MediaJob` — zadanie, wybrane cechy, status, wersje, korekty i termin retencji.
- `AuditEvent` — zapis istotnych operacji i ich wyników.
- `RetentionPolicy` — globalna polityka czasu przechowywania.

Migracje schematu są utrzymywane w `backend/migrations/`.

### Role

| Rola | Uprawnienia w becie |
|---|---|
| `EDITOR` | Import, przegląd, korekta, akceptacja i eksport własnych zadań; odzyskiwanie własnych oryginałów. |
| `ADMIN` | Dostęp administracyjny do zadań, zmiana retencji oraz odzyskiwanie oryginałów. |
| `ORIGINAL_RECOVERY` | Dostęp do metadanych zadań i odzyskiwania oryginałów; bez operacji redakcyjnych i eksportu. |

Każde odzyskanie wymaga świeżego kodu TOTP, uzasadnienia i wpisu audytowego. `EDITOR` jest ograniczony do własnych zadań; `ADMIN` i `ORIGINAL_RECOVERY` mogą odzyskać oryginały wszystkich zadań.

## 7. Przetwarzanie audio i wideo

`media_core` jest niezależnym pakietem Python 3.12+ odpowiedzialnym za sprawdzanie poprawności i przetwarzanie plików audio i wideo. Nie obsługuje kolejek zadań, sesji, zarządzania kluczami, szyfrowania ani eksportu. Funkcje te realizuje moduł `Worker`.

### Sprawdzanie plików i przetwarzanie

Sprawdzanie poprawności pliku wejściowego realizuje `validate_file(Path, original_filename)`. Obejmuje ono kontrolę rozszerzenia, sygnatury, kontenera, kodeków, rozdzielczości i czasu trwania. `probe` służy wyłącznie do diagnostyki i nie zastępuje tego procesu.

Proces przetwarzania obejmuje:
- dekodowanie obrazu do formatu BGR i dźwięku do formatu PCM,
- wykrywanie i śledzenie obiektów,
- analizę obrazu i dźwięku,
- zasłanianie wykrytych obszarów i modyfikację dźwięku,
- kodowanie pliku wynikowego do formatu MP4 (H.264/AAC) lub MP3.

Przetwarzana jest tylko pierwsza ścieżka obrazu i pierwsza ścieżka dźwięku. Synchronizacja dźwięku odbywa się względem wspólnej osi czasu. Obsługiwane są znaczniki czasu PTS dla materiałów o stałej i zmiennej liczbie klatek (CFR/VFR) oraz obrót obrazu o 90° z uwzględnieniem zmienionego układu współrzędnych.

`OfflineMediaProcessor` zwraca wersję roboczą ze statusem `IN_REVIEW`, ścieżką pliku wynikowego i raportem `ReviewReport`. Parametry zadania przekazywane są przez `ProcessingRequest`, który zawiera wersję, opcjonalny profil reportera i zestaw ręcznych korekt obszarów zasłaniania.

### Moduły wykrywania i analizy

- **Wykrywanie twarzy:** `YuNetFaceDetector` wykorzystuje lokalny model ONNX, którego integralność jest sprawdzana za pomocą sumy SHA-256 podczas budowania obrazu. `HaarFaceDetector` jest podstawowym rozwiązaniem o ograniczonej skuteczności.
- **Zasłanianie obrazu:** automatycznie wykryte obszary są powiększane o margines 16 px. Obiekty, których śledzenia nie udało się jednoznacznie rozstrzygnąć, są zasłaniane w całości.
- **Wykrywanie tekstu i danych osobowych:** wykorzystuje Tesseract (`pol+eng`) oraz reguły wykrywania danych PII. Mechanizm nie gwarantuje wykrycia wszystkich danych osobowych.
- **Analiza mowy:** wykorzystuje Faster-Whisper `base` w trybie CPU INT8 oraz reguły wykrywania danych PII. Wykryte wypowiedzi są wyciszane z marginesem 80 ms. Dodatkowo stosowana jest zmiana wysokości dźwięku o około 3 półtony.

Pakiet udostępnia interfejsy `MediaProcessor`, `ReporterMatcher`, `Detector` i `AudioAnalyzer`. Jednostką czasu jest milisekunda (ms), a współrzędne obszarów wykrywania wyrażane są w pikselach (px). Klatki obrazu i próbki dźwięku PCM nie są zapisywane w formacie JSON.

Brak wymaganego modułu lub błąd przetwarzania uniemożliwia uzyskanie wyniku oznaczonego jako bezpieczny (`SAFE_BLOCKED` lub `FAILED`). `DemoMediaProcessor` zawsze zwraca status `SAFE_BLOCKED`. `UnavailablePlateDetector` i `UnavailableOCRAdapter` jawnie sygnalizują brak implementacji.

### Materiały testowe

Materiały `beta-demo.mp4`, `beta-demo.mov` i `beta-demo.mp3` zawierają syntetyczne dane testowe z ręcznymi oznaczeniami. Ich autentyczność jest weryfikowana na podstawie zgodności sumy SHA-256 z zaufanym manifestem. Nazwa pliku, rozszerzenie ani dane interfejsu użytkownika nie są podstawą weryfikacji.

Pliki testowe i manifest muszą być przechowywane razem. Nie należy generować ich ponownie podczas budowania obrazu Docker.

Oznaczenia `REPORTER`, `OTHER` i `UNCERTAIN` są ręcznymi etykietami testowymi, a nie wynikiem rozpoznawania biometrycznego. `demo-reporter` działa wyłącznie dla zweryfikowanego materiału testowego i przy użyciu `FixtureReporterMatcher`. Sama etykieta rozpoznawania mowy `REPORTER` nie uprawnia do zastosowania wyjątku.

### Limity i ograniczenia `media_core`

| Parametr | Wartość lub ograniczenie |
|---|---|
| Wersja Pythona | 3.12 lub nowsza |
| Kodeki obrazu | H.264, HEVC |
| Rozdzielczość obrazu | 720p–4K |
| Kodeki dźwięku | AAC, MP3 |
| Czas trwania pliku | Maks. 30 min |
| Liczba ścieżek | Maks. 8 |
| Zakres sprawdzania poprawności | Pierwsze 0,5 s każdej ścieżki |
| Limit czasu sprawdzania pliku i diagnostyki | 15 s |
| Limit czasu procesu FFmpeg | 60 s |
| Pamięć na klatki obrazu BGR | 128 MB na etap |
| Pamięć na skompresowane dane pośrednie | 128 MB na etap |
| Pamięć na próbki dźwięku PCM | 64 MB na etap |
| Margines zasłaniania obrazu | 16 px |
| Margines wyciszania dźwięku | 80 ms |
| Zmiana wysokości dźwięku | Około +3 półtony |

Dodatkowe ograniczenia:
- Przetwarzana jest tylko pierwsza ścieżka obrazu i pierwsza ścieżka dźwięku. Pozostałe są pomijane.
- Sprawdzanie poprawności nie obejmuje pełnego dekodowania pliku, więc nie gwarantuje wykrycia uszkodzeń w dalszej części nagrania.
- Napisy, znaczniki czasu i okładki MP3 są odrzucane. Niektóre warianty kontenera ISO BMFF mogą być nieobsługiwane.
- Obsługiwane są wyłącznie pliki lokalne. Źródła HTTP, RTSP i listy odtwarzania nie są obsługiwane.
- `HaarFaceDetector` ma ograniczoną skuteczność przy małych, zasłoniętych lub poruszających się twarzach.
- Wykrywanie tekstu i mowy nie gwarantuje identyfikacji wszystkich danych osobowych.
- Zasłanianie obrazu, wyciszanie i zmiana wysokości dźwięku nie gwarantują pełnej anonimizacji ani ochrony przed ponowną identyfikacją.
- `Worker` odpowiada za kontrolę czasu wykonania, zużycia pamięci i przestrzeni tymczasowej `tmpfs`. Po przekroczeniu limitów zadanie musi zostać przerwane, a częściowe wyniki i pliki tymczasowe usunięte.
- Spełnienie limitów pliku wejściowego nie gwarantuje zakończenia przetwarzania w ramach dostępnych zasobów.

## 8. Przepływ zadania i wersjonowanie

```mermaid
flowchart TD
    A[Import i walidacja] --> B[Szyfrowanie oryginału]
    B --> C[Redis / RQ]
    C --> D[Worker i media_core]
    D --> E[IN_REVIEW]
    E --> F[Korekta lub weryfikacja]
    F --> G[Nowa wersja i ponowne przetwarzanie]
    G --> E
    E --> H[Akceptacja konkretnej wersji]
    H --> I[APPROVED]
    I --> J[EXPORTED]
```

Każdy import tworzy osobny `MediaJob`. Worker obsługuje jedno zadanie plikowe naraz. Korekta zwiększa numer wersji, unieważnia wcześniejszą akceptację i uruchamia ponowne przetwarzanie z oryginału. Eksport jest możliwy tylko wtedy, gdy zatwierdzona wersja jest zgodna z bieżącą wersją zadania.

Statusy: `NEW`, `VALIDATING`, `QUEUED`, `PROCESSING`, `IN_REVIEW`, `APPROVED`, `EXPORTED`, `FAILED`, `SAFE_BLOCKED`, `EXPIRED`.

## 9. API

Pełny, interaktywny kontrakt jest dostępny pod `/docs`. Najważniejsze endpointy:

| Obszar | Endpointy |
|---|---|
| Diagnostyka | `GET /health`, `GET /ready`, `GET /adapters`, `GET /contract` |
| Uwierzytelnianie | `POST /auth/login`, `GET /auth/me`, `POST /auth/logout`, `GET /auth/test-mode` |
| Zadania | `GET /jobs`, `POST /jobs`, `GET /jobs/{job_id}`, `GET /jobs/{job_id}/review`, `GET /jobs/{job_id}/preview` |
| Korekty | `POST /jobs/{job_id}/corrections`, `POST /jobs/{job_id}/uncertainty/preview`, `POST /jobs/{job_id}/uncertainty/resolve` |
| Akceptacja i eksport | `POST /jobs/{job_id}/approve`, `POST /jobs/{job_id}/export` |
| Odzyskiwanie i retencja | `POST /jobs/{job_id}/recover`, `GET /settings/retention`, `PUT /settings/retention` |

Mutacje wymagają sesji, uprawnień i zabezpieczenia CSRF. Backend ponownie weryfikuje wersję zadania i uprawnienia — frontend nie jest jedyną barierą ochronną.

## 10. Bezpieczeństwo i retencja

- Logowanie wykorzystuje hasło i TOTP; sesja jest przechowywana w ciasteczku `HttpOnly`.
- Mutacje wymagają tokenu CSRF, a dostęp do zadań jest sprawdzany po stronie API.
- Oryginały i drafty są szyfrowane AES-256-GCM. Klucz pochodzi z lokalnej konfiguracji i nie jest przechowywany w wolumenie z plikami.
- Jawny tekst roboczy jest obsługiwany w katalogu tymczasowym `tmpfs`; do bazy trafiają metadane, nie pliki multimedialne.
- Odzyskanie oryginału wymaga ponownego MFA, uzasadnienia i audytu.
- Domyślna retencja wynosi 86 400 sekund (24 godziny). Administrator może ustawić od 5 do 604 800 sekund (5 sekund–7 dni). Nowa wartość dotyczy nowych importów.
- Po wygaśnięciu dostęp do materiału jest blokowany, a mechanizm retencji usuwa powiązane pliki i zapisuje wynik operacji.

### Ograniczenia konfiguracji

- nie zapewnia TLS;
- nie zapewnia produkcyjnego zarządzania kluczami ani ich rotacji;
- nie obejmuje kopii zapasowych;
- nie zapewnia pełnego zestawu zabezpieczeń wymaganych przy przetwarzaniu rzeczywistych materiałów osobowych.

## 11. Ograniczenia wersji beta

- **Import:** maksymalny rozmiar pliku wynosi 256 MB. Ograniczenia formatów, kodeków, rozdzielczości i czasu trwania określa sekcja 7.
- **Przetwarzanie:** system korzysta z jednego `Worker` i lokalnego schedulera. Nie zapewnia wysokiej dostępności ani skalowania poziomego.
- **Współbieżność:** Worker obsługuje jedno zadanie plikowe naraz (sekcja 8).

Ograniczenia przetwarzania mediów opisano w sekcji 7, a ograniczenia zabezpieczeń i konfiguracji — w sekcji 10.