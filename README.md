# ReportersWatch

**System wspomagający anonimizację materiałów wideo i audio**

ReportersWatch to aplikacja webowa wspierająca przygotowanie materiałów do publikacji. Udostępnia przepływ importu, automatycznego przetwarzania, przeglądu wyników, ręcznej korekty, zatwierdzania i eksportu materiałów.

**Wersja beta**

Aktualna wersja projektu obsługuje lokalny przepływ plikowy obejmujący import, przetwarzanie, przegląd, korektę, akceptację i eksport materiałów. Funkcjonalność pseudonimizacji jest jednak ograniczona:

- **Pseudonimizacja twarzy** działa częściowo i nadal występują błędy.
- **Pseudonimizacja głosu i tekstu** nie działa poprawnie — próby ich przetwarzania kończą się błędami.

Wersja beta nie obejmuje transmisji RTSP na żywo ani nie potwierdza osiągnięcia docelowych progów jakości anonimizacji. Wyników przetwarzania nie należy traktować jako gwarancji skutecznej anonimizacji materiału.

**Najważniejsze funkcje**

1. Logowanie za pomocą hasła i kodu TOTP.
2. Import pliku i wybór zakresu anonimizacji.
3. Uruchamianie automatycznego przetwarzania materiału, z ograniczeniami opisanymi w sekcji „Wersja beta”.
4. Podgląd dostępnych wyników przetwarzania, wykrytych zdarzeń i nałożonych masek.
5. Ręczne dodawanie, przesuwanie i usuwanie dozwolonych masek.
6. Zatwierdzanie zmian i eksport materiału.
7. Kontrolowane odzyskiwanie oryginałów.
8. Zarządzanie retencją przez administratora oraz przegląd podstawowych statystyk.

## Dokumentacja

Dokumentacja projektu została podzielona na dwie części:

- [Instrukcja użytkownika](docs/USER_GUIDE.md) – instalacja, uruchomienie i obsługa aplikacji krok po kroku.
- [Dokumentacja techniczna](docs/TECH_DOC.md) – architektura systemu, wykorzystane technologie, komponenty i sposób działania aplikacji.