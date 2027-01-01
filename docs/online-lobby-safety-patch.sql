-- Idempotent upgrade for an existing Bozor Supabase database.
-- Apply this in the Supabase SQL editor before deploying the matching client.

alter table public.rooms
  add column if not exists room_name text not null default 'Рынок',
  add column if not exists is_public boolean not null default true,
  add column if not exists updated_at timestamptz not null default now();
update public.rooms set room_name = 'Рынок' where room_name is null or btrim(room_name) = '';
update public.rooms set is_public = true where is_public is null;
alter table public.rooms alter column room_name set default 'Рынок', alter column room_name set not null;
alter table public.rooms alter column is_public set default true, alter column is_public set not null;
alter table public.players add column if not exists last_seen_at timestamptz;

create index if not exists rooms_public_updated_at_idx
  on public.rooms (updated_at desc)
  where is_public and phase <> 'finished';

create or replace function public.touch_room_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
drop trigger if exists rooms_touch_updated_at on public.rooms;
create trigger rooms_touch_updated_at before update on public.rooms
for each row execute function public.touch_room_updated_at();

create or replace function public.has_prohibited_text(input_text text)
returns boolean language plpgsql immutable strict set search_path = public as $$
declare
  normalized text;
  source_normalized text;
  term text;
  terms text[] := array[
    'бля', 'хуй', 'пизд', 'еба', 'ебл', 'сука', 'мудак', 'гандон', 'долбо',
    'ахмок', 'харомзода', 'сик', 'фохиш', 'ahmoq', 'haromzoda', 'sik', 'fohish', 'jalab',
    'fuck', 'shit', 'bitch', 'cunt', 'dick', 'asshole'
  ];
begin
  normalized := replace(replace(replace(normalize(input_text, NFKC), chr(8203), ''), chr(8204), ''), chr(8205), '');
  normalized := replace(normalized, chr(65279), '');
  normalized := lower(normalized);
  normalized := regexp_replace(normalized, '[‘’ʻʼ`´]', '', 'g');
  normalized := replace(replace(replace(replace(replace(replace(normalized, '０', 'o'), '３', 'e'), '１', 'i'), '！', 'i'), '＠', 'a'), '＄', 's');
  normalized := replace(replace(replace(replace(replace(replace(normalized, '0', 'o'), '3', 'e'), '1', 'i'), '!', 'i'), '@', 'a'), '$', 's');
  normalized := translate(normalized, 'аеорсхуkmнв', 'aeopcxykmhb');
  normalized := regexp_replace(normalized, '(^|[^[:alnum:]])scunthorpe([^[:alnum:]]|$)', ' ', 'g');
  source_normalized := normalized;
  normalized := regexp_replace(normalized, '[[:space:]._/-]+', '', 'g');
  normalized := regexp_replace(normalized, '(.)\1{2,}', '\1\1', 'g');
  foreach term in array terms loop
    term := translate(term, 'аеорсхуkmнв', 'aeopcxykmhb');
    if length(term) <= 3 then
      if source_normalized ~ ('(^|[^[:alnum:]])' || term || '($|[^[:alnum:]])') then return true; end if;
    elsif position(term in normalized) > 0 then
      return true;
    end if;
  end loop;
  return false;
end;
$$;

create or replace function public.validate_public_name(input_name text, maximum_length int)
returns void language plpgsql immutable set search_path = public as $$
declare cleaned text := btrim(coalesce(input_name, ''));
begin
  if char_length(cleaned) < 2 or char_length(cleaned) > maximum_length
     or char_length(regexp_replace(cleaned, '[^[:alnum:]]', '', 'g')) < 2 then
    raise exception using errcode = '22023', message = 'invalid_display_name';
  end if;
  if public.has_prohibited_text(cleaned) then
    raise exception using errcode = '22023', message = 'prohibited_language';
  end if;
end;
$$;

create or replace function public.validate_room_and_player_names()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_table_name = 'rooms' then
    new.room_name := btrim(new.room_name);
    perform public.validate_public_name(new.room_name, 40);
  elsif tg_table_name = 'players' then
    new.name := btrim(new.name);
    perform public.validate_public_name(new.name, 24);
  end if;
  return new;
end;
$$;
drop trigger if exists rooms_validate_public_name on public.rooms;
create trigger rooms_validate_public_name before insert or update of room_name on public.rooms
for each row execute function public.validate_room_and_player_names();
drop trigger if exists players_validate_public_name on public.players;
create trigger players_validate_public_name before insert or update of name on public.players
for each row execute function public.validate_room_and_player_names();

create or replace function public.validate_direct_message_body()
returns trigger language plpgsql set search_path = public as $$
begin
  new.body := btrim(new.body);
  if char_length(btrim(coalesce(new.body, ''))) < 1 or char_length(new.body) > 300 then
    raise exception using errcode = '22023', message = 'invalid_message_length';
  end if;
  if public.has_prohibited_text(new.body) then
    raise exception using errcode = '22023', message = 'prohibited_language';
  end if;
  return new;
end;
$$;
drop trigger if exists direct_messages_validate_body on public.direct_messages;
create trigger direct_messages_validate_body before insert or update of body on public.direct_messages
for each row execute function public.validate_direct_message_body();

create or replace function public.list_public_rooms()
returns table (
  room_code text, room_name text, city_id text, industry_id text, case_id text,
  current_round int, total_rounds int, phase text, firm_count int,
  human_players int, updated_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select r.room_code, r.room_name, r.city_id, r.industry_id, r.case_id,
         r.current_round, r.total_rounds, r.phase, r.firm_count,
         count(p.id)::int, coalesce(max(p.last_seen_at), r.updated_at)
  from public.rooms r
  left join public.players p on p.room_id = r.id
    and not p.is_bot and not p.is_bankrupt
    and p.last_seen_at >= now() - interval '90 seconds'
  where r.is_public and r.phase <> 'finished'
  group by r.id
  having count(p.id) > 0
  order by coalesce(max(p.last_seen_at), r.updated_at) desc
  limit 50;
$$;
revoke all on function public.list_public_rooms() from public;
grant execute on function public.list_public_rooms() to anon, authenticated;
