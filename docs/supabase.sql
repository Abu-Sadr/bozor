-- Bozor Stage 4 Supabase Schema, Realtime & Strict RLS
-- All monetary values are BIGINT (integer UZS). Zero riba / interest columns exist.

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  room_code text unique not null,
  room_name text not null default 'Рынок',
  is_public boolean not null default true,
  city_id text not null check (city_id in ('tashkent', 'samarkand', 'bukhara', 'fergana')),
  industry_id text not null default 'bakery',
  case_id text not null default 'free_market',
  firm_count int not null check (firm_count in (4, 6, 8, 10)),
  total_rounds int not null check (total_rounds in (5, 8, 12, 20)),
  current_round int not null default 1,
  phase text not null default 'lobby' check (phase in ('lobby', 'business', 'consumer', 'report', 'finished')),
  seed bigint not null,
  treasury_balance bigint not null default 100000000,
  mudaraba_pool_balance bigint not null default 0,
  sadaqa_pool_balance bigint not null default 25000000,
  state_snapshot jsonb,
  schema_version int not null default 1,
  state_version int not null default 0,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.rooms add column if not exists room_name text not null default 'Рынок';
alter table public.rooms add column if not exists is_public boolean not null default true;
alter table public.rooms add column if not exists updated_at timestamptz not null default now();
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

-- Defense in depth for names and private messages. The browser runs the same
-- checks, while these triggers also protect direct PostgREST/API writes.
create or replace function public.has_prohibited_text(input_text text)
returns boolean language plpgsql immutable strict set search_path = public
as $$
declare
  normalized text;
  source_normalized text;
  compact text;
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
  normalized := replace(normalized, '０', 'o');
  normalized := replace(normalized, '３', 'e');
  normalized := replace(normalized, '１', 'i');
  normalized := replace(normalized, '！', 'i');
  normalized := replace(normalized, '＠', 'a');
  normalized := replace(normalized, '＄', 's');
  normalized := replace(normalized, '0', 'o');
  normalized := replace(normalized, '3', 'e');
  normalized := replace(normalized, '1', 'i');
  normalized := replace(normalized, '!', 'i');
  normalized := replace(normalized, '@', 'a');
  normalized := replace(normalized, '$', 's');
  normalized := translate(normalized, 'аеорсхуkmнв', 'aeopcxykmhb');
  normalized := regexp_replace(normalized, '(^|[^[:alnum:]])scunthorpe([^[:alnum:]]|$)', ' ', 'g');
  source_normalized := normalized;
  normalized := regexp_replace(normalized, '[[:space:]._/-]+', '', 'g');
  normalized := regexp_replace(normalized, '(.)\1{2,}', '\1\1', 'g');
  compact := normalized;
  foreach term in array terms loop
    term := translate(term, 'аеорсхуkmнв', 'aeopcxykmhb');
    if length(term) <= 3 then
      if source_normalized ~ ('(^|[^[:alnum:]])' || term || '($|[^[:alnum:]])') then return true; end if;
    elsif position(term in compact) > 0 then
      return true;
    end if;
  end loop;
  return false;
end;
$$;

create or replace function public.validate_public_name(input_name text, maximum_length int)
returns void language plpgsql immutable set search_path = public
as $$
declare
  cleaned text := btrim(coalesce(input_name, ''));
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
returns trigger language plpgsql set search_path = public
as $$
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

create or replace function public.validate_direct_message_body()
returns trigger language plpgsql set search_path = public
as $$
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

alter table public.rooms
  add column if not exists state_version int not null default 0;

alter table public.rooms drop constraint if exists rooms_total_rounds_check;
alter table public.rooms
  add constraint rooms_total_rounds_check check (total_rounds in (5, 8, 12, 20));

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  auth_user_id uuid references auth.users(id),
  client_player_id text not null,
  name text not null,
  is_bot boolean not null default false,
  is_host boolean not null default false,
  personal_cash bigint not null default 0,
  mudaraba_fund_balance bigint not null default 0,
  sadaqa_given bigint not null default 0,
  trust_score int not null default 100,
  is_bankrupt boolean not null default false,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  unique (room_id, client_player_id)
);
alter table public.players add column if not exists last_seen_at timestamptz;

create unique index if not exists players_one_auth_user_per_room
  on public.players (room_id, auth_user_id)
  where auth_user_id is not null;

create table if not exists public.firms (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  client_firm_id text not null,
  owner_player_id uuid references public.players(id) on delete set null,
  name text not null,
  is_bot boolean not null default false,
  cash bigint not null default 50000000,
  inventory int not null default 0,
  capacity int not null default 12000,
  ad_stock bigint not null default 0,
  quality numeric(4,2) not null default 1.00,
  status text not null default 'active' check (status in ('active', 'bankrupt')),
  musharaka_shares jsonb not null default '[]'::jsonb,
  merged_into_firm_id text,
  unique (room_id, client_firm_id)
);

create table if not exists public.policies (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  round int not null,
  ruler_preset text not null,
  profit_tax_rate numeric(4,3) not null check (profit_tax_rate >= 0 and profit_tax_rate <= 0.6),
  sales_tax_rate numeric(4,3) not null default 0 check (sales_tax_rate >= 0 and sales_tax_rate <= 0.15),
  price_ceiling_enabled boolean not null default false,
  price_ceiling bigint,
  resident_subsidy bigint not null default 0,
  murabaha_markup_per_unit bigint not null default 300,
  mudaraba_bank_share numeric(4,3) not null default 0.300,
  unique (room_id, round)
);

create table if not exists public.decisions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  round int not null,
  player_id uuid not null references public.players(id) on delete cascade,
  price bigint not null,
  quantity int not null,
  advertising bigint not null default 0,
  quality numeric(4,2) not null default 1.00,
  declared_quality numeric(4,2) not null default 1.00,
  submitted_at timestamptz not null default now(),
  unique (room_id, round, player_id)
);

create table if not exists public.rounds (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  round int not null,
  macro_json jsonb not null,
  firm_reports_json jsonb not null,
  ledger_json jsonb not null,
  resolved_at timestamptz not null default now(),
  unique (room_id, round)
);

create table if not exists public.events (
  id bigserial primary key,
  room_id uuid not null references public.rooms(id) on delete cascade,
  round int not null,
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  round int not null,
  sender_id uuid not null references public.players(id) on delete cascade,
  recipient_id uuid not null references public.players(id) on delete cascade,
  client_message_id text,
  sender_client_id text,
  recipient_client_id text,
  body text not null check (char_length(body) <= 300),
  created_at timestamptz not null default now()
);

alter table public.direct_messages
  add column if not exists client_message_id text,
  add column if not exists sender_client_id text,
  add column if not exists recipient_client_id text;

drop trigger if exists players_validate_public_name on public.players;
create trigger players_validate_public_name before insert or update of name on public.players
for each row execute function public.validate_room_and_player_names();
drop trigger if exists direct_messages_validate_body on public.direct_messages;
create trigger direct_messages_validate_body before insert or update of body on public.direct_messages
for each row execute function public.validate_direct_message_body();

create unique index if not exists direct_messages_room_client_id
  on public.direct_messages (room_id, client_message_id);

create table if not exists public.deal_offers (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  kind text not null check (kind in ('musharaka', 'buyout', 'mudaraba_p2p')),
  from_player_id uuid not null references public.players(id) on delete cascade,
  from_firm_id text not null,
  to_player_id uuid not null references public.players(id) on delete cascade,
  to_firm_id text not null,
  round_created int not null,
  expires_round int not null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected', 'expired')),
  payload_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function public.has_prohibited_deal_terms(input_terms text)
returns boolean
language sql
immutable
strict
as $$
  select regexp_replace(
    regexp_replace(
      regexp_replace(
        input_terms,
        '(без|without|no)[[:space:]]+(риба|ссудн[а-яё]*[[:space:]]+процент|процентн[а-яё]*[[:space:]]+ставк|штраф[а-яё]*|пен[яиюей][а-яё]*|неустойк[а-яё]*|interest|late fees?|penalt(y|ies)|foiz stavkasi|kechikish uchun jarima|penya)([[:space:]]*(и|или|and|or|,)[[:space:]]*(риба|ссудн[а-яё]*[[:space:]]+процент|процентн[а-яё]*[[:space:]]+ставк|штраф[а-яё]*|пен[яиюей][а-яё]*|неустойк[а-яё]*|interest|late fees?|penalt(y|ies)|foiz stavkasi|kechikish uchun jarima|penya))*',
        ' ',
        'gi'
      ),
      '(не[[:space:]]+(предусматр[а-яё]*|примен[а-яё]*|начисл[а-яё]*|взыск[а-яё]*|допуск[а-яё]*)|not[[:space:]]+(applied|allowed|charged))[[:space:]]+(риба|ссудн[а-яё]*[[:space:]]+процент|процентн[а-яё]*[[:space:]]+ставк|штраф[а-яё]*|пен[яиюей][а-яё]*|неустойк[а-яё]*|interest|late fees?|penalt(y|ies)|foiz stavkasi|kechikish uchun jarima|penya)|(риба|ссудн[а-яё]*[[:space:]]+процент|процентн[а-яё]*[[:space:]]+ставк|штраф[а-яё]*|пен[яиюей][а-яё]*|неустойк[а-яё]*|interest|late fees?|penalt(y|ies)|foiz stavkasi|kechikish uchun jarima|penya)[[:space:]]+(не[[:space:]]+(применя[а-яё]*|начисля[а-яё]*|взыскива[а-яё]*)|not[[:space:]]+(applied|allowed|charged))',
      ' ',
      'gi'
    ),
    'interest[-[:space:]]+free',
    ' ',
    'gi'
  ) ~* '(риба|ссудн[а-яё]*[[:space:]]+процент|процентн[а-яё]*[[:space:]]+ставк|штраф[а-яё]*|пен[яиюей][а-яё]*|неустойк[а-яё]*|interest|late fees?|penalt(y|ies)|foiz stavkasi|kechikish uchun jarima|penya)';
$$;

create table if not exists public.deal_proposals (
  id text primary key,
  room_id uuid not null references public.rooms(id) on delete cascade,
  round int not null,
  from_player_id uuid not null references public.players(id) on delete cascade,
  from_firm_id text not null,
  to_player_id uuid not null references public.players(id) on delete cascade,
  to_firm_id text not null,
  kind text not null check (
    kind in ('merger', 'acquisition', 'mudaraba_partner', 'custom_agreement')
  ),
  terms_summary text not null check (
    char_length(terms_summary) between 1 and 500
    and not public.has_prohibited_deal_terms(terms_summary)
  ),
  amount bigint check (amount is null or amount >= 0),
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now(),
  check (from_firm_id <> to_firm_id)
);

-- Enable Realtime publications
alter table public.rooms replica identity full;
alter table public.direct_messages replica identity full;
alter table public.deal_offers replica identity full;
alter table public.deal_proposals replica identity full;

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise exception 'Supabase Realtime publication is missing';
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'rooms'
  ) then
    alter publication supabase_realtime add table public.rooms;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'direct_messages'
  ) then
    alter publication supabase_realtime add table public.direct_messages;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'deal_offers'
  ) then
    alter publication supabase_realtime add table public.deal_offers;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'deal_proposals'
  ) then
    alter publication supabase_realtime add table public.deal_proposals;
  end if;
end
$$;

-- Helper: check whether current auth.uid() belongs to a room
create or replace function public.is_room_member(target_room_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.players
    where room_id = target_room_id
      and auth_user_id = auth.uid()
  );
$$;
revoke all on function public.is_room_member(uuid) from public, anon;
grant execute on function public.is_room_member(uuid) to authenticated;

-- Enable RLS
alter table public.rooms enable row level security;
alter table public.players enable row level security;
alter table public.firms enable row level security;
alter table public.policies enable row level security;
alter table public.decisions enable row level security;
alter table public.rounds enable row level security;
alter table public.events enable row level security;
alter table public.direct_messages enable row level security;
alter table public.deal_offers enable row level security;
alter table public.deal_proposals enable row level security;

-- Note: direct_messages supports direct authenticated INSERT/SELECT and Edge Function writes.
-- deal_offers and deal_proposals are mutated exclusively by the `respond-deal` Edge Function (service_role)
-- and streamed to participants via Realtime SELECT policies.
revoke all on public.direct_messages from anon;
grant select, insert on public.direct_messages to authenticated;
revoke all on public.deal_offers from anon, authenticated;
grant select on public.deal_offers to authenticated;
revoke all on public.deal_proposals from anon, authenticated;
grant select on public.deal_proposals to authenticated;

-- Rooms / Players / Firms / Policies / Rounds / Events: SELECT for room members
drop policy if exists "rooms_select_member" on public.rooms;
create policy "rooms_select_member" on public.rooms
  for select using (public.is_room_member(id));

-- Public lobby metadata only; room state and player identities stay private.
create or replace function public.list_public_rooms()
returns table (
  room_code text, room_name text, city_id text, industry_id text, case_id text,
  current_round int, total_rounds int, phase text, firm_count int,
  human_players int, updated_at timestamptz
)
language sql stable security definer set search_path = public
as $$
  select r.room_code, r.room_name, r.city_id, r.industry_id, r.case_id,
         r.current_round, r.total_rounds, r.phase, r.firm_count,
         count(p.id)::int as human_players,
         coalesce(max(p.last_seen_at), r.updated_at) as updated_at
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

drop policy if exists "players_select_member" on public.players;
create policy "players_select_member" on public.players
  for select using (public.is_room_member(room_id));

drop policy if exists "firms_select_member" on public.firms;
create policy "firms_select_member" on public.firms
  for select using (public.is_room_member(room_id));

drop policy if exists "policies_select_member" on public.policies;
create policy "policies_select_member" on public.policies
  for select using (public.is_room_member(room_id));

drop policy if exists "rounds_select_member" on public.rounds;
create policy "rounds_select_member" on public.rounds
  for select using (public.is_room_member(room_id));

drop policy if exists "events_select_member" on public.events;
create policy "events_select_member" on public.events
  for select using (public.is_room_member(room_id));

-- Decisions: only owning player during business phase
drop policy if exists "decisions_select_member" on public.decisions;
create policy "decisions_select_member" on public.decisions
  for select using (public.is_room_member(room_id));

drop policy if exists "decisions_insert_own" on public.decisions;
create policy "decisions_insert_own" on public.decisions
  for insert with check (
    exists (
      select 1 from public.players p
      join public.rooms r on r.id = p.room_id
      where p.id = decisions.player_id
        and p.auth_user_id = auth.uid()
        and r.id = decisions.room_id
        and r.phase = 'business'
    )
  );

drop policy if exists "decisions_update_own" on public.decisions;
create policy "decisions_update_own" on public.decisions
  for update using (
    exists (
      select 1 from public.players p
      join public.rooms r on r.id = p.room_id
      where p.id = decisions.player_id
        and p.auth_user_id = auth.uid()
        and r.id = decisions.room_id
        and r.phase = 'business'
    )
  );

-- Direct Messages: visible and sendable ONLY by sender_id and recipient_id
drop policy if exists "dm_select_participants" on public.direct_messages;
create policy "dm_select_participants" on public.direct_messages
  for select using (
    exists (
      select 1 from public.players p
      where p.auth_user_id = auth.uid()
        and p.room_id = direct_messages.room_id
        and (p.id = direct_messages.sender_id or p.id = direct_messages.recipient_id)
    )
    and exists (
      select 1 from public.players sender
      join public.players recipient on recipient.room_id = sender.room_id
      where sender.id = direct_messages.sender_id
        and recipient.id = direct_messages.recipient_id
        and sender.room_id = direct_messages.room_id
    )
  );

drop policy if exists "dm_insert_sender" on public.direct_messages;
create policy "dm_insert_sender" on public.direct_messages
  for insert with check (
    exists (
      select 1 from public.players p
      where p.id = direct_messages.sender_id
        and p.auth_user_id = auth.uid()
        and p.room_id = direct_messages.room_id
    )
    and exists (
      select 1 from public.players recipient
      where recipient.id = direct_messages.recipient_id
        and recipient.room_id = direct_messages.room_id
    )
  );

-- Deal Offers: visible to sender/recipient; mutations enforced by respond-deal Edge Function (service_role)
drop policy if exists "offers_select_participants" on public.deal_offers;
create policy "offers_select_participants" on public.deal_offers
  for select using (
    exists (
      select 1 from public.players p
      where p.auth_user_id = auth.uid()
        and p.room_id = deal_offers.room_id
        and (p.id = deal_offers.from_player_id or p.id = deal_offers.to_player_id)
    )
  );

-- Deal Proposals: visible to sender/recipient; mutations enforced by respond-deal Edge Function (service_role)
drop policy if exists "proposals_select_participants" on public.deal_proposals;
create policy "proposals_select_participants" on public.deal_proposals
  for select using (
    exists (
      select 1 from public.players participant
      where participant.auth_user_id = auth.uid()
        and participant.room_id = deal_proposals.room_id
        and (participant.id = deal_proposals.from_player_id
          or participant.id = deal_proposals.to_player_id)
    )
  );
