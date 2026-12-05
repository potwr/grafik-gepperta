# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Existing codebase: plain HTML/CSS/JS, no build step, hosted on GitHub Pages, Supabase (Postgres + auth + RLS) as the database. Local test: `python3 -m http.server 8000`.

## Users

Doctors (including residents) of a medical practice, plus one or two admins who build the schedule. Doctors mostly check their own shifts and submit requests on a phone; admins edit and approve, typically on a computer.

## Product Purpose

A web schedule of doctor shifts: two slots per day (Rano / Popołudnie) across three rooms (Gabinet 1–3), with a 12-month year view, a month calendar and a per-doctor view. It replaces a shared Excel file: anyone can open it with a link, with no Excel to install. Success: a doctor finds their shifts in seconds, and the admin keeps the schedule and absences in one place.

## Positioning

Easier access than the old Excel workbook (a link, no software), plus capabilities a spreadsheet lacks, chiefly requests (staż, urlop, blokada…) that land in an admin inbox and, once approved, write their status into the schedule. Stated reasons are access and requests; quotas/history and substitution hierarchy exist in the data model but were not confirmed as selling points.

## Operating Context

- Replaces a legacy Excel schedule; its history was imported (`tools/import_excel.py`, `data/seed.json`).
- Statuses/absence types: Staż, Kurs, Urlop, ZUS ZLA, Odbiór dnia wolnego, Blokada, Inne. Holidays and day comments are shown in calendar cells.
- Admin tools: edit a day, copy or move days (drag on desktop), copy a day across a date range (working days only), approve or reject requests, team code, per-doctor quotas, history and adjustments.
- Doctors identify themselves with "Wybierz lekarza" and see their own schedule; "Tylko moje" dims days without their shifts.

## Capabilities and Constraints

- Reading is public (anyone with the link); editing only for admins (login + password, Supabase `admins` allowlist).
- Doctors submit requests with a team code that only the admin knows.
- All UI text is in Polish; mobile (phone) first, desktop calendar layout also supported.
- Theme switcher (auto / light / dark) exists and stays.
- Doctors are identified by initials and a per-doctor color pair (background/foreground) from the data.
- No build step or framework; the anon key is public by design (protected by RLS).

## Brand Commitments

Name: "Grafik Gepperta". No logo or brand identity assets exist in the repository; none were declared binding.

## Evidence on Hand

Real schedule data in `data/seed.json` and `supabase_seed.sql`. No testimonials, usage numbers or external references; do not fabricate any.

## Product Principles

1. Speed to "my shifts": a doctor on a phone reaches their own schedule with minimal taps.
2. Read is open, edit is guarded: public viewing stays frictionless; every change path is admin-only or goes through a request.
3. The schedule is the source of truth: statuses, requests and copies must always leave the grid consistent and legible.
4. Polish, plain language: labels are short, natural Polish; no jargon.
5. Stay light: no build, no dependencies beyond what the stack already carries.

## Accessibility & Inclusion

No product-specific standard was stated. Practical needs: legible at a glance on small screens and in both light and dark themes; the doctor color pairs carry meaning, so color should never be the only signal (initials are shown alongside).
