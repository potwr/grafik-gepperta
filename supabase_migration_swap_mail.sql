-- Powiadomienie e-mail (Resend) o nowym wniosku: dla wniosku o zamianę zmian pokazuje drugą osobę i obie zmiany.
-- Zmienia tylko treść; pozostałe wnioski wyglądają jak dotąd. Wymaga najpierw supabase_migration_swap.sql.
create or replace function notify_new_request() returns trigger
language plpgsql security definer set search_path = public, extensions, vault as $fn$
declare
  v_key text; v_to text; v_ini text; v_name text; v_bg text; v_fg text;
  v_range text; v_txt text; v_html text; v_note text; v_type text;
  v_other_ini text; v_swap_txt text := ''; v_swap_html text := ''; v_subject text;
  v_url constant text := 'https://potwr.github.io/grafik-gepperta/#/requests';
begin
  begin
    select decrypted_secret into v_key from vault.decrypted_secrets where name = 'resend_api_key';
    select decrypted_secret into v_to  from vault.decrypted_secrets where name = 'notify_email';
    if v_key is null or v_to is null then return new; end if;

    select initials, name, color_bg, color_fg into v_ini, v_name, v_bg, v_fg from doctors where id = new.doctor_id;
    v_ini := coalesce(v_ini, '?'); v_name := coalesce(v_name, 'Nieznany lekarz');
    v_bg := coalesce(v_bg, '#d8f0ec'); v_fg := coalesce(v_fg, '#0f766e');
    v_range := case when new.date_from = new.date_to then to_char(new.date_from, 'DD.MM.YYYY')
                    else to_char(new.date_from, 'DD.MM.YYYY') || ' – ' || to_char(new.date_to, 'DD.MM.YYYY') end;
    v_subject := 'Nowy wniosek: ' || v_ini || ' | ' || new.type;

    -- zamiana zmian: kto z kim i które zmiany (zakres dat nic tu nie mówi, więc go pomijamy)
    if new.swap_doctor_id is not null then
      select initials into v_other_ini from doctors where id = new.swap_doctor_id;
      v_other_ini := coalesce(v_other_ini, '?');
      v_range := '';
      v_subject := 'Nowy wniosek: ' || v_ini || ' ⇄ ' || v_other_ini || ' | ' || new.type;
      declare
        v_give text; v_take text; v_gr int; v_tr int;
      begin
        select room into v_gr from shifts where date = new.give_date and slot = new.give_slot and doctor_id = new.doctor_id limit 1;
        select room into v_tr from shifts where date = new.take_date and slot = new.take_slot and doctor_id = new.swap_doctor_id limit 1;
        v_give := to_char(new.give_date, 'DD.MM.YYYY') || ', ' || case new.give_slot when 'morning' then 'Rano' else 'Popołudnie' end
                  || coalesce(', Gabinet ' || v_gr, '');
        v_take := to_char(new.take_date, 'DD.MM.YYYY') || ', ' || case new.take_slot when 'morning' then 'Rano' else 'Popołudnie' end
                  || coalesce(', Gabinet ' || v_tr, '');
        v_swap_txt := E'\n\n' || v_ini || ' oddaje: ' || v_give || E'\n' || v_other_ini || ' oddaje: ' || v_take;
        v_swap_html :=
          '<div style="background:#eef2f2;border-radius:10px;padding:12px 14px;margin:0 0 20px;font-size:14px;line-height:1.7;color:#14201f;">'
          || '<div style="font-size:12px;font-weight:700;color:#5d6b6a;text-transform:uppercase;letter-spacing:.05em;margin-bottom:4px;">Zamiana zmian</div>'
          || '<b>' || replace(replace(replace(v_ini, '&', '&amp;'), '<', '&lt;'), '>', '&gt;') || '</b> oddaje: ' || v_give || '<br>'
          || '<b>' || replace(replace(replace(v_other_ini, '&', '&amp;'), '<', '&lt;'), '>', '&gt;') || '</b> oddaje: ' || v_take
          || '</div>';
      end;
    end if;

    v_txt := v_name || ' | ' || new.type || case when v_range <> '' then ' | ' || v_range else '' end
             || v_swap_txt
             || case when coalesce(new.note, '') <> '' then E'\n\nUwagi: ' || new.note else '' end
             || E'\n\nRozpatrz wniosek: ' || v_url;

    -- wartości od użytkownika trafiają do HTML-a tylko po zamianie znaków specjalnych
    v_type := replace(replace(replace(new.type, '&', '&amp;'), '<', '&lt;'), '>', '&gt;');
    v_note := replace(replace(replace(coalesce(new.note, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;');
    v_name := replace(replace(replace(v_name, '&', '&amp;'), '<', '&lt;'), '>', '&gt;');
    v_ini  := replace(replace(replace(v_ini,  '&', '&amp;'), '<', '&lt;'), '>', '&gt;');

    v_html :=
      '<!doctype html><html lang="pl"><body style="margin:0;padding:0;background:#f4f6f6;">'
      || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f6;padding:24px 12px;"><tr><td align="center">'
      || '<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="width:100%;max-width:480px;font-family:-apple-system,BlinkMacSystemFont,''Segoe UI'',Roboto,Helvetica,Arial,sans-serif;color:#14201f;">'
      -- nagłówek
      || '<tr><td style="background:#0f766e;border-radius:14px 14px 0 0;padding:18px 24px;color:#ffffff;font-size:13px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;">Grafik Gepperta</td></tr>'
      -- karta
      || '<tr><td style="background:#ffffff;border:1px solid #dbe3e2;border-top:0;border-radius:0 0 14px 14px;padding:24px;">'
      || '<div style="font-size:20px;font-weight:700;line-height:1.3;margin:0 0 20px;">Nowy wniosek do rozpatrzenia</div>'
      || '<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:0 0 20px;"><tr>'
      || '<td width="64" valign="top"><div style="width:56px;height:56px;line-height:56px;text-align:center;border-radius:12px;font-size:20px;font-weight:800;background:' || v_bg || ';color:' || v_fg || ';">' || v_ini || '</div></td>'
      || '<td valign="top" style="padding-left:14px;"><div style="font-size:17px;font-weight:700;">' || v_name || '</div>'
      || '<div style="font-size:15px;color:#5d6b6a;margin-top:2px;">' || v_type
         || case when v_range <> '' then ' <span style="color:#b6c2c1;">|</span> ' || v_range else '' end || '</div></td>'
      || '</tr></table>'
      || v_swap_html
      || case when v_note <> '' then
           '<div style="background:#eef2f2;border-radius:10px;padding:12px 14px;margin:0 0 20px;font-size:14px;line-height:1.5;color:#14201f;"><div style="font-size:12px;font-weight:700;color:#5d6b6a;text-transform:uppercase;letter-spacing:.05em;margin-bottom:4px;">Uwagi</div>' || v_note || '</div>'
         else '' end
      || '<a href="' || v_url || '" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:12px 22px;border-radius:10px;">Otwórz skrzynkę</a>'
      || '</td></tr>'
      || '<tr><td style="padding:14px 8px;font-size:12px;color:#5d6b6a;text-align:center;">To automatyczne powiadomienie o nowym wniosku w grafiku.</td></tr>'
      || '</table></td></tr></table></body></html>';

    perform net.http_post(
      url := 'https://api.resend.com/emails',
      headers := jsonb_build_object('Authorization', 'Bearer ' || v_key, 'Content-Type', 'application/json'),
      body := jsonb_build_object(
        'from', 'Grafik Gepperta <onboarding@resend.dev>',
        'to', jsonb_build_array(v_to),
        'subject', v_subject,
        'html', v_html,
        'text', v_txt)
    );
  exception when others then
    null;
  end;
  return new;
end $fn$;
