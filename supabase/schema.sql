-- =============================================================
-- Long Distance – databaseschema voor Supabase
-- Plak dit volledige bestand in: Supabase → SQL Editor → New query → Run
-- =============================================================

-- ---------- Tabellen ----------

-- Een "koppel": de gedeelde ruimte van jullie twee
create table if not exists public.couples (
  id           uuid primary key default gen_random_uuid(),
  name         text not null default 'The two of us' check (char_length(name) between 1 and 60),
  invite_code  text not null unique default upper(substr(md5(random()::text), 1, 6)),
  next_meeting timestamptz,
  created_at   timestamptz not null default now()
);

-- Wie hoort bij welk koppel (max. 2 personen, 1 koppel per persoon)
create table if not exists public.members (
  couple_id    uuid not null references public.couples(id) on delete cascade,
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  timezone     text not null default 'Europe/Brussels',
  created_at   timestamptz not null default now(),
  primary key (couple_id, user_id),
  unique (user_id)
);

-- Liefdesbriefjes / berichtjes
create table if not exists public.notes (
  id         bigint generated always as identity primary key,
  couple_id  uuid not null references public.couples(id) on delete cascade,
  author_id  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  content    text not null check (char_length(content) between 1 and 2000),
  created_at timestamptz not null default now()
);

-- "Ik denk aan je"-knop
create table if not exists public.pings (
  id         bigint generated always as identity primary key,
  couple_id  uuid not null references public.couples(id) on delete cascade,
  sender_id  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists notes_couple_idx on public.notes (couple_id, created_at desc);
create index if not exists pings_couple_idx on public.pings (couple_id, created_at desc);

-- ---------- Hulpfunctie ----------

-- Geeft het koppel van de ingelogde gebruiker terug
create or replace function public.my_couple_id()
returns uuid
language sql stable security definer
set search_path = public
as $$
  select couple_id from public.members where user_id = auth.uid()
$$;

-- ---------- Row Level Security ----------

alter table public.couples enable row level security;
alter table public.members enable row level security;
alter table public.notes   enable row level security;
alter table public.pings   enable row level security;

-- couples: alleen je eigen koppel zien en aanpassen
drop policy if exists "couples_select_own" on public.couples;
create policy "couples_select_own" on public.couples
  for select to authenticated using (id = public.my_couple_id());

drop policy if exists "couples_update_own" on public.couples;
create policy "couples_update_own" on public.couples
  for update to authenticated
  using (id = public.my_couple_id()) with check (id = public.my_couple_id());

-- members: je partner zien, alleen je eigen profiel aanpassen
drop policy if exists "members_select_own_couple" on public.members;
create policy "members_select_own_couple" on public.members
  for select to authenticated using (couple_id = public.my_couple_id());

drop policy if exists "members_update_self" on public.members;
create policy "members_update_self" on public.members
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and couple_id = public.my_couple_id());

-- notes: lezen en schrijven binnen je koppel, alleen eigen berichtjes verwijderen
drop policy if exists "notes_select_own_couple" on public.notes;
create policy "notes_select_own_couple" on public.notes
  for select to authenticated using (couple_id = public.my_couple_id());

drop policy if exists "notes_insert_own_couple" on public.notes;
create policy "notes_insert_own_couple" on public.notes
  for insert to authenticated
  with check (couple_id = public.my_couple_id() and author_id = auth.uid());

drop policy if exists "notes_delete_own" on public.notes;
create policy "notes_delete_own" on public.notes
  for delete to authenticated using (author_id = auth.uid());

-- pings: lezen en versturen binnen je koppel
drop policy if exists "pings_select_own_couple" on public.pings;
create policy "pings_select_own_couple" on public.pings
  for select to authenticated using (couple_id = public.my_couple_id());

drop policy if exists "pings_insert_own_couple" on public.pings;
create policy "pings_insert_own_couple" on public.pings
  for insert to authenticated
  with check (couple_id = public.my_couple_id() and sender_id = auth.uid());

-- Niemand mag via de API rechtstreeks koppels/leden aanmaken: dat gaat via de functies hieronder
revoke insert, delete on public.couples from anon, authenticated;
revoke insert, delete on public.members from anon, authenticated;
revoke all on public.couples, public.members, public.notes, public.pings from anon;

-- ---------- Functies om een koppel te maken / te joinen ----------

create or replace function public.create_couple(p_display_name text, p_timezone text)
returns public.couples
language plpgsql security definer
set search_path = public
as $$
declare
  c public.couples;
begin
  if auth.uid() is null then
    raise exception 'Not logged in';
  end if;
  if exists (select 1 from public.members where user_id = auth.uid()) then
    raise exception 'You are already part of a space';
  end if;

  insert into public.couples default values returning * into c;
  insert into public.members (couple_id, user_id, display_name, timezone)
    values (c.id, auth.uid(), trim(p_display_name), coalesce(nullif(p_timezone, ''), 'Europe/Brussels'));
  return c;
end;
$$;

create or replace function public.join_couple(p_code text, p_display_name text, p_timezone text)
returns public.couples
language plpgsql security definer
set search_path = public
as $$
declare
  c public.couples;
begin
  if auth.uid() is null then
    raise exception 'Not logged in';
  end if;
  if exists (select 1 from public.members where user_id = auth.uid()) then
    raise exception 'You are already part of a space';
  end if;

  select * into c from public.couples where invite_code = upper(trim(p_code)) for update;
  if not found then
    raise exception 'This code does not exist';
  end if;
  if (select count(*) from public.members where couple_id = c.id) >= 2 then
    raise exception 'This space is already full';
  end if;

  insert into public.members (couple_id, user_id, display_name, timezone)
    values (c.id, auth.uid(), trim(p_display_name), coalesce(nullif(p_timezone, ''), 'Europe/Brussels'));
  return c;
end;
$$;

revoke execute on function public.create_couple(text, text)       from public, anon;
revoke execute on function public.join_couple(text, text, text)   from public, anon;
revoke execute on function public.my_couple_id()                   from public, anon;
grant  execute on function public.create_couple(text, text)       to authenticated;
grant  execute on function public.join_couple(text, text, text)   to authenticated;
grant  execute on function public.my_couple_id()                   to authenticated;

-- ---------- "This or That" game ----------

-- Answers per person, per theme, per question (0 = swiped left, 1 = swiped right)
create table if not exists public.quiz_answers (
  couple_id  uuid not null references public.couples(id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  theme      text not null check (char_length(theme) between 1 and 40),
  question   smallint not null check (question between 0 and 99),
  answer     smallint not null check (answer in (0, 1)),
  created_at timestamptz not null default now(),
  primary key (couple_id, user_id, theme, question)
);

alter table public.quiz_answers enable row level security;

drop policy if exists "quiz_select_own_couple" on public.quiz_answers;
create policy "quiz_select_own_couple" on public.quiz_answers
  for select to authenticated using (couple_id = public.my_couple_id());

drop policy if exists "quiz_insert_self" on public.quiz_answers;
create policy "quiz_insert_self" on public.quiz_answers
  for insert to authenticated
  with check (couple_id = public.my_couple_id() and user_id = auth.uid());

drop policy if exists "quiz_update_self" on public.quiz_answers;
create policy "quiz_update_self" on public.quiz_answers
  for update to authenticated
  using (user_id = auth.uid())
  with check (couple_id = public.my_couple_id() and user_id = auth.uid());

drop policy if exists "quiz_delete_self" on public.quiz_answers;
create policy "quiz_delete_self" on public.quiz_answers
  for delete to authenticated using (user_id = auth.uid());

revoke all on public.quiz_answers from anon;

-- ---------- Realtime (live updates voor berichtjes en "ik denk aan je") ----------

do $$
begin
  begin
    alter publication supabase_realtime add table public.notes;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.pings;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.quiz_answers;
  exception when duplicate_object then null;
  end;
end $$;
