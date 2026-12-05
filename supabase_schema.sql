-- Grafik Gepperta: schemat bazy (Supabase / Postgres)
-- Uruchom w Supabase -> SQL Editor -> Run. Bezpieczny do ponownego uruchomienia.

create table if not exists doctors (
  id            bigint generated always as identity primary key,
  initials      text not null unique,
  name          text not null,
  color_bg      text not null default '#EEEEEE',
  color_fg      text not null default '#000000',
  is_resident   boolean not null default false,
  hierarchy_pos int,                      -- kolejność zastępstw (null = poza listą)
  active        boolean not null default true,
  sort_order    int not null default 0
);

create table if not exists shifts (
  id         bigint generated always as identity primary key,
  date       date not null,
  slot       text not null check (slot in ('morning','afternoon')),
  room       int  not null check (room between 1 and 3),
  doctor_id  bigint not null references doctors(id) on update cascade,
  unique (date, slot, room)
);
create index if not exists shifts_date_idx   on shifts(date);
create index if not exists shifts_doctor_idx on shifts(doctor_id, date);

create table if not exists day_notes (
  date  date not null,
  kind  text not null check (kind in ('holiday','comment')),
  text  text not null,
  primary key (date, kind)
);

create table if not exists absences (
  id         bigint generated always as identity primary key,
  doctor_id  bigint not null references doctors(id) on update cascade,
  date       date not null,
  type       text not null,              -- Staż, Kurs, Urlop, ZUS ZLA, Odbiór dnia wolnego, Blokada, Inne
  note       text,
  unique (doctor_id, date)
);
create index if not exists absences_date_idx on absences(date);

create table if not exists quotas (
  doctor_id          bigint primary key references doctors(id) on update cascade,
  program_morning    int not null default 0,
  program_afternoon  int not null default 0,
  claimed_morning    int not null default 0,   -- "Do odbioru"
  claimed_afternoon  int not null default 0
);

create table if not exists history (            -- zliczenia z lat sprzed aplikacji
  id         bigint generated always as identity primary key,
  doctor_id  bigint not null references doctors(id) on update cascade,
  year       int not null,
  month      int not null,
  morning    int not null default 0,
  afternoon  int not null default 0
);

create table if not exists adjustments (        -- korekty
  id         bigint generated always as identity primary key,
  doctor_id  bigint not null references doctors(id) on update cascade,
  year       int not null,
  month      int,
  morning    int not null default 0,
  afternoon  int not null default 0,
  note       text
);

create table if not exists requests (
  id         bigint generated always as identity primary key,
  doctor_id  bigint not null references doctors(id),
  type       text not null,
  date_from  date not null,
  date_to    date not null,
  note       text,
  status     text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  check (date_to >= date_from)
);

create table if not exists settings (
  key   text primary key,
  value text not null
);
insert into settings(key, value) values ('team_code', 'ZMIEN-MNIE') on conflict do nothing;

-- ===== RLS =====
alter table doctors     enable row level security;
alter table shifts      enable row level security;
alter table day_notes   enable row level security;
alter table absences    enable row level security;
alter table quotas      enable row level security;
alter table history     enable row level security;
alter table adjustments enable row level security;
alter table requests    enable row level security;
alter table settings    enable row level security;

do $$
declare t text;
begin
  -- odczyt publiczny, zapis tylko zalogowany admin
  foreach t in array array['doctors','shifts','day_notes','absences','quotas','history','adjustments'] loop
    execute format('drop policy if exists "read all" on %I', t);
    execute format('create policy "read all" on %I for select to anon, authenticated using (true)', t);
    execute format('drop policy if exists "admin write" on %I', t);
    execute format('create policy "admin write" on %I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;

-- wnioski i ustawienia: tylko admin (wnioski anon dodaje przez funkcję poniżej)
drop policy if exists "admin all" on requests;
create policy "admin all" on requests for all to authenticated using (true) with check (true);
drop policy if exists "admin all" on settings;
create policy "admin all" on settings for all to authenticated using (true) with check (true);

-- ===== Zgłoszenie wniosku przez lekarza (bez konta, z kodem zespołu) =====
create or replace function submit_request(
  p_code text, p_doctor bigint, p_type text, p_from date, p_to date, p_note text
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_code is distinct from (select value from settings where key = 'team_code') then
    raise exception 'Nieprawidłowy kod zespołu';
  end if;
  if (select count(*) from requests where doctor_id = p_doctor and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Zbyt wiele wniosków, spróbuj jutro';
  end if;
  if p_to < p_from or p_to - p_from > 366 then
    raise exception 'Nieprawidłowy zakres dat';
  end if;
  insert into requests(doctor_id, type, date_from, date_to, note)
  values (p_doctor, left(p_type, 40), p_from, p_to, left(coalesce(p_note, ''), 500));
end $$;
revoke all on function submit_request(text, bigint, text, date, date, text) from public;
grant execute on function submit_request(text, bigint, text, date, date, text) to anon, authenticated;
