-- MemoSpace — optional Supabase Postgres RLS reference
--
-- IMPORTANT: MemoSpace's notes currently live in MySQL (see docker-compose.yml).
-- MySQL has no Postgres row-level security, so these policies are NOT applied
-- to the running application. They are prepared for a future migration of note
-- data to Supabase Postgres and can be applied in the Supabase SQL Editor once
-- that schema exists. Never treat them as protecting the MySQL tables.
--
-- Assumes a notes table keyed to Supabase Auth users:
--   notes(id, user_id uuid references auth.users(id) on delete cascade, ...)
-- and server-side writes use a JWT whose `sub` equals auth.uid().

alter table public.notes enable row level security;

create policy "Users can read their own notes"
  on public.notes
  for select
  using (auth.uid() = user_id);

create policy "Users can create their own notes"
  on public.notes
  for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own notes"
  on public.notes
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete their own notes"
  on public.notes
  for delete
  using (auth.uid() = user_id);

-- Optional profile mirror table if you later mirror public.users into Supabase.
-- create table public.profiles (
--   id uuid primary key references auth.users(id) on delete cascade,
--   name text,
--   email text,
--   avatar_url text,
--   updated_at timestamptz default now()
-- );
-- alter table public.profiles enable row level security;
-- create policy "Users read own profile" on public.profiles
--   for select using (auth.uid() = id);
-- create policy "Users update own profile" on public.profiles
--   for update using (auth.uid() = id) with check (auth.uid() = id);
-- create policy "Users insert own profile" on public.profiles
--   for insert with check (auth.uid() = id);
