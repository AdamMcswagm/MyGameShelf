create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (char_length(username) between 3 and 32),
  role text not null default 'user' check (role in ('user', 'admin')),
  must_change_password boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index if not exists profiles_username_lower_idx on public.profiles (lower(username));

create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null,
  publisher text not null default '',
  genre text not null default '',
  min_players integer not null default 1 check (min_players > 0),
  max_players integer not null default 4 check (max_players >= min_players),
  min_minutes integer not null default 30 check (min_minutes > 0),
  max_minutes integer not null default 60 check (max_minutes >= min_minutes),
  year_published integer,
  description text not null default '',
  image_url text,
  barcode text,
  location text not null default 'Unassigned',
  created_at timestamptz not null default now()
);

create index if not exists games_user_created_idx on public.games (user_id, created_at desc);
create index if not exists games_title_search_idx on public.games using gin (to_tsvector('english', title || ' ' || publisher || ' ' || genre));

create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.games enable row level security;
alter table public.app_settings enable row level security;

create policy "Users can read their own profile" on public.profiles
  for select using (auth.uid() = id);
create policy "Users can update their own username" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);
create policy "Users can manage their own games" on public.games
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Anyone can read the public site title" on public.app_settings
  for select using (key = 'site');

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (username) on public.profiles to authenticated;
grant select, insert, update, delete on public.games to authenticated;
grant select on public.app_settings to anon, authenticated;
grant all privileges on public.profiles to service_role;
grant all privileges on public.games to service_role;
grant all privileges on public.app_settings to service_role;

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  requested_username text;
begin
  requested_username := lower(coalesce(new.raw_user_meta_data ->> 'username', split_part(new.email, '@', 1)));
  insert into public.profiles (id, username)
  values (new.id, requested_username);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.create_profile_for_new_user();

insert into public.app_settings (key, value)
values ('site', '{"app_title":"MyGameShelf"}'::jsonb)
on conflict (key) do nothing;