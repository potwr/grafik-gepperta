---
name: Grafik Gepperta
description: Spokojna tablica dyżurna dla lekarzy — chłodny teal, białe karty, kolor tylko tam, gdzie niesie informację.
colors:
  teal: "#0f766e"
  teal-soft: "#d8f0ec"
  on-teal: "#ffffff"
  canvas: "#f4f6f6"
  surface: "#ffffff"
  surface-sunken: "#eef2f2"
  weekend: "#e9eded"
  holiday: "#fde4e1"
  ink: "#14201f"
  ink-muted: "#5d6b6a"
  hairline: "#dbe3e2"
  amber: "#b45309"
  amber-soft: "#fdecc8"
  alert-red: "#b91c1c"
  teal-night: "#2dd4bf"
  teal-night-soft: "#123b36"
  canvas-night: "#0e1515"
  surface-night: "#172121"
  surface-sunken-night: "#1f2c2c"
  weekend-night: "#1b2626"
  holiday-night: "#3b1f1d"
  ink-night: "#e8f0ef"
  ink-muted-night: "#93a5a3"
  hairline-night: "#2a3a3a"
  amber-night: "#f5b657"
  amber-soft-night: "#3a2c10"
  alert-red-night: "#f87171"
typography:
  headline:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "1.35rem"
    fontWeight: 700
    lineHeight: 1.4
  title:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "1.1rem"
    fontWeight: 700
    lineHeight: 1.4
  body:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.4
  day-number:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "1.4rem"
    fontWeight: 800
    lineHeight: 1
  label:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "0.74rem"
    fontWeight: 700
    letterSpacing: "0.06em"
rounded:
  xs: "3px"
  sm: "8px"
  md: "10px"
  lg: "14px"
  sheet: "18px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
components:
  button:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "8px 14px"
    height: "44px"
  button-primary:
    backgroundColor: "{colors.teal}"
    textColor: "{colors.on-teal}"
    rounded: "{rounded.md}"
    padding: "8px 14px"
    height: "44px"
  pill:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "6px 14px"
    height: "40px"
  chip-toggle-on:
    backgroundColor: "{colors.teal-soft}"
    textColor: "{colors.teal}"
    rounded: "{rounded.pill}"
    padding: "4px 12px"
    height: "34px"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "10px"
  shift-cell:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.ink-muted}"
    rounded: "{rounded.sm}"
    height: "34px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "10px 12px"
    height: "44px"
---

# Design System: Grafik Gepperta

## Overview

**Creative North Star: "Tablica dyżurna"**

Wygląd ma być jak dobrze prowadzona tablica zmian na korytarzu przychodni: spokojna, czytelna z daleka i bez ozdób. Tło jest chłodne i prawie bezbarwne, karty białe, a jedyny akcent (ciemny teal) wskazuje „to jest aktywne / to jest moje”. Kolor nie dekoruje, tylko informuje: kolorowe inicjały lekarzy, żółtawe statusy nieobecności, czerwone święta.

Gęstość jest umiarkowana i zależy od ekranu: na telefonie karty dni i duże pola dotyku (44 px), na komputerze kalendarz Pn–Nd i szeroki widok roczny z trzema miesiącami w rzędzie. Przyjazny, dotykowy charakter: miękkie rogi, płaskie powierzchnie, cień tylko jako subtelne tchnienie. Brak własnych fontów: systemowy krój dla szybkości i natywnego wyglądu.

**Key Characteristics:**
- Neutralna, chłodna podstawa; teal jako jedyny akcent interfejsu.
- Kolory lekarzy pochodzą z danych (para tło/tekst per lekarz), nie z palety systemu.
- Jasny, ciemny i automatyczny motyw — pełne, równoprawne zestawy zmiennych.
- Duże cele dotykowe, tekst zawsze towarzyszy kolorowi (inicjały, etykiety statusów).

## Colors

Chłodna szarozielona podstawa z jednym tealowym akcentem; ciepłe barwy (bursztyn, czerwień) zarezerwowane dla stanów szczególnych.

### Primary
- **Szpitalny Teal** (#0f766e; nocą #2dd4bf): aktywna zakładka, główny przycisk, „Dziś”, zaznaczony miesiąc, skupienie (focus ring 3px), własne wartości „moje”.
- **Mgła Tealowa** (#d8f0ec; nocą #123b36): tło zaznaczonych chipów, banerów informacyjnych, wybranej opcji listy i celu upuszczenia.

### Secondary
- **Bursztyn Nieobecności** (#b45309 na #fdecc8; nocą #f5b657 na #3a2c10): statusy (urlop, staż, kurs…), komentarze dnia, ostrzeżenia.

### Tertiary
- **Alarm Czerwony** (#b91c1c; nocą #f87171): nazwy świąt, wartości ujemne, znaczek liczby oczekujących wniosków, działania niszczące.

### Neutral
- **Chłodna Kartka** (#f4f6f6; nocą #0e1515): tło strony.
- **Biała Karta** (#ffffff; nocą #172121): karty dni, miesiące, okna, pola.
- **Zagłębienie** (#eef2f2; nocą #1f2c2c): puste komórki zmian, pigułki, wiersze listy.
- **Weekend** (#e9eded; nocą #1b2626) i **Święto** (#fde4e1; nocą #3b1f1d): tła dni.
- **Atrament** (#14201f; nocą #e8f0ef) i **Przygaszony** (#5d6b6a; nocą #93a5a3): tekst główny i drugorzędny.
- **Włos** (#dbe3e2; nocą #2a3a3a): wszystkie obramowania 1px.

### Named Rules
**The Colour-Is-Data Rule.** Kolor ma znaczenie tylko wtedy, gdy mówi o lekarzu, statusie lub dniu specjalnym. Żadnych dekoracyjnych gradientów ani akcentów „dla ożywienia”.
**The Never-Alone Rule.** Kolor lekarza nigdy nie występuje bez inicjałów; status nieobecności nigdy bez etykiety.

## Typography

**Display / Body Font:** systemowy stos (system-ui, -apple-system, Segoe UI, Roboto, sans-serif)

**Character:** Neutralny, natywny krój, w którym hierarchię tworzy grubość (700–800) i wielkość, nie zmiana kroju. Cyfry tabelaryczne w tabelach.

### Hierarchy
- **Headline** (700, 1.35rem, 1.4): tytuł widoku i miesiąca.
- **Title** (700, 1.1rem): nagłówki okien i kart (np. „Nowy wniosek grafikowy”).
- **Day number** (800, 1.4rem, 1; większy w widoku rocznym na desktopie ~1.05rem w komórce): numer dnia — najmocniejszy element karty.
- **Body** (400, 1rem, 1.4): formularze, listy.
- **Label** (700, .62–.78rem, uppercase, tracking .06em): dni tygodnia, nagłówki kolumn, etykiety sekcji.
- **Inicjały** (800, .56–.85rem zależnie od szerokości, tracking −.03em): oznaczenia lekarzy w komórkach.

### Named Rules
**The Weight-Not-Face Rule.** Hierarchię budują grubość i rozmiar, nigdy drugi krój.

## Layout

Kolumna `main` do 1100 px; widok roczny zajmuje pełną szerokość (padding 28 px od 1200 px). Miesiące w widoku rocznym: 1 kolumna na telefonie, 2 od 700 px, 3 od 1500 px; komórki dni rosną (54 → 68 → 78 px) razem z szerokością. Widok miesiąca na komputerze (≥900 px) to siatka Pn–Nd, na telefonie lista kart (min. 290 px). Rytm odstępów: 4 / 8 / 12 / 16 px. Stała dolna nawigacja na telefonie (64 px + safe area); lepki górny pasek i pasek wyboru miesiąca. Okna (dialog) wysuwają się od dołu na telefonie i centrują od 700 px.

## Elevation & Depth

Płaski z tonalnymi warstwami: głębię daje różnica tła (strona → karta → zagłębienie) i włosowe obramowanie. Cień jest ledwie wyczuwalny i tylko w trybie jasnym; w ciemnym znika zupełnie.

### Shadow Vocabulary
- **Tchnienie** (`0 1px 2px rgba(10,30,30,.06), 0 4px 14px rgba(10,30,30,.05)`): karty dni, miesiące, lista wyboru w nagłówku.
- **Lista rozwijana** (`0 10px 30px rgba(10,30,30,.22)`): rozwinięta lista „Pokaż”.
- **Okno** (`0 -8px 40px rgba(0,0,0,.3)`): dialog z nakładką rgba(8,20,20,.55).

### Named Rules
**The Flat-At-Rest Rule.** Nic nie unosi się bez powodu; cień służy odseparowaniu nakładek, nie dekoracji.

## Shapes

Miękka, spójna rodzina zaokrągleń: 14 px karty i miesiące, 10 px przyciski i pola, 8 px komórki zmian, 3–5 px inicjały i chipy statusów, 18 px okna, pełna pigułka (999 px) dla przełączników i chipów miesięcy. Wszystkie obramowania 1 px w kolorze Włosa. „Moja” komórka dostaje wewnętrzny kontur 2 px w kolorze tekstu; dziś — kontur 2 px w tealu.

## Components

### Buttons
- **Shape:** zaokrąglone 10 px, min. wysokość 44 px (mała odmiana 34 px).
- **Default:** biała powierzchnia, obramowanie Włos, tekst 600.
- **Primary:** Szpitalny Teal z białym (nocą ciemnym) tekstem, bez obramowania.
- **Danger:** tekst Alarm Czerwony na białym.
- **Focus:** zawsze wyraźny pierścień 3 px teal, odsunięty o 2 px.

### Pills & Chips
- **Pigułka** (nagłówek: „Wybierz lekarza”): 40 px, tło Zagłębienie; po ustawieniu — Mgła Tealowa z tealowym tekstem.
- **Przełącznik** („Tylko moje”): 34 px; włączony = Mgła Tealowa, `aria-pressed`.
- **Chip miesiąca:** 40 px; bieżący = obramowanie teal, wybrany = pełny teal.

### Cards / Containers
- **Karta dnia:** 14 px, biała, obramowanie Włos, Tchnienie, padding 10 px; weekend i święto zmieniają tło; dziś — kontur teal; „nie moje” przygaszone do 35% krycia.
- **Komórka zmiany:** 8 px, 34 px wysokości, tło/tekst lekarza z danych, inicjały 800; pusta = Zagłębienie; edytowalna pusta = obramowana, tealowy tekst; nieobecny = przekreślony i 55% krycia.
- **Miesiąc roczny:** karta z siatką Pn–Pt, trzy „pipsy” inicjałów pod numerem dnia, nazwy świąt w komórce od 700 px.

### Inputs / Fields
- **Style:** białe, obramowanie Włos, 10 px, 44 px wysokości, etykieta nad polem (600, .9rem).
- **Focus:** pierścień teal. Własna lista wyboru zastępuje natywny select w formularzach i widoku rocznym.

### Navigation
- Dolny pasek zakładek (ikona + etykieta .72rem, aktywna teal, znaczek czerwony z liczbą wniosków); górny lepki pasek z tytułem, pigułką tożsamości, przełącznikiem motywu i przyciskiem admina (okrągły 40 px).

### Okno (sheet)
Dialog od dołu, 18 px górne rogi, nagłówek z krawędzią, przewijane ciało, odstęp na safe area.

## Do's and Don'ts

### Do:
- **Do** używać zmiennych `--accent`, `--surface`, `--line` itd. i utrzymywać pełny zestaw dla motywu jasnego i ciemnego.
- **Do** utrzymać cele dotyku ≥ 44 px (34 px tylko dla wariantu „small”).
- **Do** pokazywać inicjały lub etykietę zawsze razem z kolorem.
- **Do** stosować `font-variant-numeric: tabular-nums` w tabelach z liczbami.
- **Do** przestrzegać `prefers-reduced-motion` — przejścia są krótkie (.15–.2 s) i opcjonalne.

### Don't:
- **Don't** dodawać nowych akcentów obok tealu; ciepłe barwy są tylko dla nieobecności, ostrzeżeń i świąt.
- **Don't** dodawać gradientów, dekoracyjnych cieni ani drugiego kroju pisma.
- **Don't** przenosić kolorów lekarzy do tokenów systemu — pochodzą z danych.
- **Don't** używać samego koloru do przekazania stanu (kolor lekarza bez inicjałów, nieobecność bez etykiety).
- **Don't** wprowadzać frameworka ani kroku budowania ze względu na wygląd (patrz PRODUCT.md).
