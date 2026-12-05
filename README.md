# Grafik Gepperta

Aplikacja webowa do grafiku zmian (RANO/POPOŁUDNIE, 3 gabinety). Czysty HTML/CSS/JS bez buildu + Supabase jako baza.

## Jak to działa
- **Odczyt jest publiczny** (każdy z linkiem). Lekarz wybiera „Wybierz lekarza” i widzi swój grafik.
- **Edycja tylko dla admina** (login + hasło). Konto admina musi być wpisane do tabeli `admins`.
- **Kopiowanie dni (admin):** na komputerze przeciągnij dzień na inny (widok Rok lub Miesiąc) i wybierz Kopiuj albo Przenieś. W szczegółach dnia przycisk „Kopiuj ten dzień na zakres dat” wkleja obsadę na dni robocze (bez weekendów i świąt). Kopiowana jest obsada 6 komórek; statusy (urlop, staż…) i komentarze zostają bez zmian.
- **Wnioski** lekarzy (staż, urlop, blokada…) trafiają do skrzynki jako oczekujące; admin zatwierdza, a status wpisuje się do grafiku. Formularz wymaga kodu zespołu (Panel admina → Kod zespołu).
- **Zamiana zmianami:** w zakładce Wnioski przełącznik „Zamiana zmianami”. Lekarz wybiera swoją zmianę, drugą osobę i jej zmianę (z listy przyszłych zmian), zaznacza, że zamiana jest uzgodniona, i wysyła. Admin w skrzynce widzi obie zmiany; po zatwierdzeniu osoby zamieniają się w grafiku (gabinety zostają), a aplikacja ostrzega o konfliktach (status, podwójna zmiana, weekend) i odmawia, jeśli grafik zmienił się od złożenia wniosku. Wymaga jednorazowo uruchomienia `supabase_migration_swap.sql`.

## Pliki
- `index.html`, `css/`, `js/` – aplikacja (hostowana jako GitHub Pages)
- `js/config.js` – adres projektu Supabase i klucz publiczny (anon, bezpieczny w repo dzięki RLS)
- `supabase_migration_swap.sql` – kolumny i funkcja `submit_swap_request` dla wniosków o zamianę (uruchom raz w SQL Editor)
- `supabase_schema.sql` – schemat bazy i polityki RLS (już zastosowane; uzupełnienie o `admins` jest w migracji `admin_allowlist`)
- `tools/import_excel.py` – import ze starego Excela do `data/seed.json`; `tools/upload_seed.py` – wgranie do bazy
- `.github/workflows/keepalive.yml` – co 3 dni budzi bazę, żeby darmowy projekt Supabase nie został wstrzymany

## Nowy admin (Supabase)
1. Authentication → Users → Add user → e-mail `twojlogin@grafik.local`, hasło, zaznacz *Auto Confirm User*.
2. SQL Editor: `insert into admins select id from auth.users where email = 'twojlogin@grafik.local';`
3. Authentication → Sign In / Providers → wyłącz *Allow new users to sign up*.
4. W aplikacji loguj się samym `twojlogin`.

## Publikacja na GitHub Pages
Repozytorium → Settings → Pages → Deploy from branch → `main` / root. Dodaj zmienne `SUPABASE_URL` i `SUPABASE_ANON_KEY` (Settings → Secrets and variables → Actions → Variables) dla zadania budzącego bazę.
Kopię zapasową danych warto robić osobno (Supabase → Database → Backups lub eksport CSV), nie w publicznym repo.

## Test lokalny
`python3 -m http.server 8000` w tym folderze, potem http://localhost:8000
