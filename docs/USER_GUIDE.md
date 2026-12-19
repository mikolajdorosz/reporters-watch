# ReportersWatch — instrukcja użytkownika

## 1. Wymagania

- Git.
- Docker z Docker Compose v2 (Docker Desktop lub Docker Engine + Compose).
- Python 3.12 lub nowszy.
- (Opcjonalnie) FFmpeg dostępny w `PATH` — potrzebny do przygotowania plików demonstracyjnych.
- Połączenie z Internetem przy pierwszym pobieraniu obrazów, zależności i modeli.

## 2. Instalacja i uruchomienie

### 2.1. Pobierz repozytorium

```bash
git clone https://github.com/mikolajdorosz/reporters-watch.git
cd reporters-watch
```

### 2.2. Przygotuj pliki demonstracyjne (opcjonalne)

W paczce źródłowej nie ma binarnych plików `beta-demo.mp4`, `beta-demo.mov` i `beta-demo.mp3`. Wygeneruj je lokalnie.

Utwórz środowisko Pythona i je aktywuj:

**Windows PowerShell:**

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
```

**Linux / macOS:**

```bash
python3.12 -m venv .venv
source .venv/bin/activate
```

Następnie w obu przypadkach wykonaj:

```bash
python -m pip install --upgrade pip
python -m pip install -e "./media_core"
python demo_data/generate_beta.py
```

Generator korzysta z FFmpeg. Jeżeli program nie jest dostępny w `PATH`, ustaw zmienną `RW_FFMPEG` na ścieżkę do pliku wykonywalnego i ponów polecenie.

Nie zmieniaj ani nie przekodowuj wygenerowanych plików `beta-demo.*` po utworzeniu manifestów — aplikacja rozpoznaje fixture na podstawie sum SHA-256.

### 2.3. Przygotuj konfigurację

```bash
python scripts/configure_dev.py
```

Skrypt utworzy lokalny plik `.env` z hasłem bazy danych i kluczem szyfrującym oraz katalog `secrets/` z kontami demonstracyjnymi. Istniejące wartości są zachowywane.

### 2.4. Uruchom aplikację

```bash
docker compose up --build
```

| Usługa | Adres |
|---|---|
| Aplikacja webowa | <http://localhost:8081> |
| Dokumentacja API | <http://localhost:8001/docs> |

Aby zatrzymać aplikację:

```bash
docker compose down
```

### Zmiana portów

Jeśli port 8081 lub 8001 jest zajęty, zmień wartości w lokalnym pliku `.env`:

```dotenv
RW_WEB_PORT=8082
RW_API_PORT=8002
```

Następnie wykonaj:

```bash
docker compose down
docker compose up
```

## 3. Konta demonstracyjne

Dane kont znajdują się lokalnie w `secrets/demo-accounts.json`. Każde konto ma własne, losowo wygenerowane hasło i sekret TOTP.

1. Odczytaj `login` i `password` z pliku.
2. Dodaj `totp_secret` do aplikacji uwierzytelniającej.
3. Dla ręcznej konfiguracji wybierz SHA-1, 6 cyfr i okres 30 sekund.
4. Podczas logowania wpisz aktualny kod.

| Login | Rola | Zakres dostępu |
|---|---|---|
| `demo-editor` | `EDITOR` | Import, przegląd, korekta, akceptacja i eksport własnych zadań; odzyskiwanie własnych oryginałów. |
| `demo-admin` | `ADMIN` | Dostęp do zadań, funkcje administracyjne, zmiana retencji i odzyskiwanie oryginałów. |
| `demo-original_recovery` | `ORIGINAL_RECOVERY` | Podgląd metadanych i odzyskiwanie oryginałów; bez importu, korekt, akceptacji i eksportu. |

## 4. Obsługa aplikacji

### 4.1. Import materiału

1. Zaloguj się i wybierz **„Nowe zadanie”**.

![login.png](screenshots/login.png)

2. Przeciągnij jeden plik do pola importu albo wybierz go z dysku.
3. Zaznacz co najmniej jedną cechę: **Twarz**, **Tekst** lub **Głos**.
4. Sprawdź dostępność workera i adapterów. W razie potrzeby wybierz **„Odśwież dostępność funkcji”**.
5. Opcjonalnie wybierz profil reportera. W wersji demonstracyjnej jest to kontrolowany placeholder, a nie rozpoznawanie biometryczne.
6. Wybierz **„Rozpocznij anonimizację”**.

![new-task.png](screenshots/new-task.png)

**Obsługiwane wejścia:** MP4 (H.264/H.265 i AAC), MOV (H.264/H.265 i AAC) oraz MP3. MOV jest normalizowany do MP4; wynik MP3 pozostaje MP3.

**Limity:** do 256 MiB, maksymalnie 30 minut, wideo 720p–4K i jedno zadanie przetwarzania naraz.

### 4.2. Status zadania

| Status | Znaczenie |
|---|---|
| `NEW` / `VALIDATING` | Zadanie utworzone; trwa walidacja pliku. |
| `QUEUED` / `PROCESSING` | Zadanie czeka na workera lub jest przetwarzane. |
| `IN_REVIEW` | Wersja robocza jest gotowa do sprawdzenia. |
| `APPROVED` / `EXPORTED` | Bieżąca wersja została zatwierdzona / wyeksportowana. |
| `FAILED` | Przetwarzanie zakończyło się błędem. |
| `SAFE_BLOCKED` | System zablokował wynik, bo nie może potwierdzić bezpiecznego przetworzenia. |
| `EXPIRED` | Upłynął termin przechowywania materiału. |

![processing-task.png](screenshots/processing-task.png)

![my-tasks.png](screenshots/my-tasks.png)

### 4.3. Przegląd i korekta masek

Otwórz zadanie ze statusem `IN_REVIEW`. W widoku materiału dostępne są odtwarzacz, oś czasu, lista zdarzeń i narzędzia edycji.

- **Przejście do zdarzenia:** wybierz zdarzenie na osi czasu lub przesuń wskaźnik odtwarzania do wybranego momentu.
- **Przesunięcie maski:** wybierz narzędzie **„Zaznacz”**, kliknij maskę na obrazie i przeciągnij ją w nowe miejsce. Automatycznie utworzy się nowa lokalna maska - **bezpośrednia modyfikacja masek nie jest możliwa**.
- **Dodanie maski:** wybierz **„Rysuj”** i przeciągnij po obrazie, zaznaczając prostokątny obszar.
- **Usunięcie maski:** zaznacz zwykłą maskę i wybierz **„Usuń”**. Masek bezpieczeństwa nie można dowolnie wyłączyć. Usunięcie zostanie dodane jako zdarzenie i nie sprawi, że maska zniknie z osi czasu.
- **Precyzyjna korekta:** dla wybranej maski można zmienić współrzędne, czas początku i końca oraz dodać klatki kluczowe.
- **Cofnięcie zmian:** użyj **„Cofnij”**, **„Ponów”** lub **„Odrzuć”**.

Zmiany w edytorze są lokalne, dopóki nie wybierzesz **„Zapisz”**. Zapisanie korekt automatycznie wywołuje proces ponownego przetwarzania materiału w celu aplikacji dokonanych zmian.

![reviewing-task.png](screenshots/reviewing-task.png)

### 4.4. Weryfikacja chronionego fragmentu

Niektóre wykrycia są oznaczone jako niepewne lub objęte maską bezpieczeństwa.

1. Wybierz chroniony przedział na osi czasu lub w panelu zdarzeń i uruchom jego weryfikację.
2. W standardowym trybie podaj świeży kod TOTP.

![protected-frag.png](screenshots/protected-frag.png)

3. Obejrzyj udostępniony fragment oryginału. Długość odkrytego fragmentu jest ograniczony do maks. 30 sekund i odtwarzany bez dźwięku.

![uncovered-protected.png](screenshots/uncovered-protected.png)

4. Wróć do edytora i zaplanuj korektę materiału.
5. Wybierz **„Zapisz”**. Przy zmianie maski bezpieczeństwa podaj uzasadnienie i potwierdź, że obejrzałeś wskazany fragment.

![submitted-uncovered.png](screenshots/submitted-uncovered.png)

### 4.5. Zatwierdzenie i eksport

1. Obejrzyj aktualną wersję i upewnij się, że nie ma niezapisanych korekt.
2. Zaznacz pole **„Przejrzałem”** potwierdzające przejrzenie bieżącej wersji.**
3. Wybierz **„Zatwierdź”**.
4. Po zatwierdzeniu wybierz **„Eksportuj”**.

![submit-export.png](screenshots/submit-export.png)

### 4.6. Odzyskanie oryginału

1. Na etapie przetwarzania lub na etapie edycji wersji roboczej otwórz szczegóły zadania i wybierz kolejno **„...”** oraz **„Odzyskaj oryginał”**.
2. Wpisz uzasadnienie (10–500 znaków).
3. Podaj świeży, nieużyty kod TOTP.
4. Wybierz **„Potwierdź i pobierz oryginał”**.

![recovery.png](screenshots/recovery.png)

### 4.7. Retencja i statystyki

Domyślna retencja wynosi **24 godziny**. `ADMIN` może zmienić ją w sekcji **„Ustawienia”** na okres od **5 sekund do 7 dni**. Zmiana dotyczy nowych importów; nie zmienia terminów istniejących zadań.

![settings.png](screenshots/settings.png)

Widok **„Statystyki”** pokazuje m.in. liczbę zdarzeń i czas przetwarzania.

![stats.png](screenshots/stats.png)

## 5. Najczęstsze problemy

| Problem | Co sprawdzić |
|---|---|
| UI lub API nie odpowiada | Sprawdź `docker compose ps`, stan usług i zajętość portów 8081/8001. |
| Brak plików `beta-demo.*` | Uruchom ponownie `python demo_data/generate_beta.py`. |
| Worker lub adapter jest niedostępny | Poczekaj na gotowość kontenerów i odśwież dostępność w formularzu importu. |
| Zadanie ma status `SAFE_BLOCKED` | Sprawdź dostępność wymaganych adapterów i logi `docker compose logs worker`. Nie omijaj blokady. |
| Eksport jest niedostępny | Sprawdź, czy bieżąca wersja ma status `APPROVED` i nie ma niezapisanych korekt. |
| Materiał ma status `EXPIRED` | Upłynął termin retencji; materiału nie można już pobrać. |

## 6. Ograniczenia wersji beta

- Pseudonimizacja nie działa poprawnie: pseudonimizacja twarzy działa częściowo i wykazuje błędy, natomiast próby pseudonimizacji głosu i tekstu kończą się błędami przetwarzania.
- Brak obsługi transmisji RTSP na żywo.
- Rozpoznawanie osób i mówców opiera się na danych demonstracyjnych, nie biometrii.
- Brak produkcyjnego rozpoznawania reportera i detekcji tablic rejestracyjnych.