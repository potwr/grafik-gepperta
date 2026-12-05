-- Grafik Gepperta: wniosek o zamianę zmianami między dwoma lekarzami.
-- Uruchom w Supabase -> SQL Editor -> Run. Bezpieczny do ponownego uruchomienia.

alter table requests add column if not exists swap_doctor_id bigint references doctors(id) on update cascade;
alter table requests add column if not exists give_date date;   -- zmiana wnioskodawcy (doctor_id), którą oddaje
alter table requests add column if not exists give_slot text check (give_slot in ('morning','afternoon'));
alter table requests add column if not exists take_date date;   -- zmiana drugiej osoby (swap_doctor_id), którą przejmuje
alter table requests add column if not exists take_slot text check (take_slot in ('morning','afternoon'));

-- Zgłoszenie zamiany przez lekarza (bez konta, z kodem zespołu).
-- Serwer sprawdza, że obie zmiany naprawdę istnieją i należą do wskazanych osób.
create or replace function submit_swap_request(
  p_code text, p_doctor bigint, p_with bigint,
  p_give_date date, p_give_slot text, p_take_date date, p_take_slot text, p_note text
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_code is distinct from (select value from settings where key = 'team_code') then
    raise exception 'Nieprawidłowy kod zespołu';
  end if;
  if (select count(*) from requests where doctor_id = p_doctor and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Zbyt wiele wniosków, spróbuj jutro';
  end if;
  if p_doctor = p_with then
    raise exception 'Wybierz drugą osobę do zamiany';
  end if;
  if p_give_date <= current_date or p_take_date <= current_date then
    raise exception 'Zamiana dotyczy tylko przyszłych zmian';
  end if;
  if not exists (select 1 from shifts where date = p_give_date and slot = p_give_slot and doctor_id = p_doctor) then
    raise exception 'Twoja zmiana nie istnieje w grafiku';
  end if;
  if not exists (select 1 from shifts where date = p_take_date and slot = p_take_slot and doctor_id = p_with) then
    raise exception 'Zmiana drugiej osoby nie istnieje w grafiku';
  end if;
  insert into requests(doctor_id, type, date_from, date_to, note,
                       swap_doctor_id, give_date, give_slot, take_date, take_slot)
  values (p_doctor, 'Zamiana zmian', least(p_give_date, p_take_date), greatest(p_give_date, p_take_date),
          left(coalesce(p_note, ''), 500), p_with, p_give_date, p_give_slot, p_take_date, p_take_slot);
end $$;
revoke all on function submit_swap_request(text, bigint, bigint, date, text, date, text, text) from public;
grant execute on function submit_swap_request(text, bigint, bigint, date, text, date, text, text) to anon, authenticated;
