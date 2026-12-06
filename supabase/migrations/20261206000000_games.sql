-- Public game state: readable by anyone with the code (players and spectators).
create table if not exists public.games (
  code text primary key,
  state jsonb not null,
  version integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Hidden state (deck order, player tokens). No policies, so only the service role can touch it.
create table if not exists public.game_secrets (
  code text primary key references public.games(code) on delete cascade,
  secret jsonb not null
);

alter table public.games enable row level security;
alter table public.game_secrets enable row level security;

drop policy if exists "Anyone can read games" on public.games;
create policy "Anyone can read games" on public.games for select using (true);

-- Atomic, version-checked update of both tables. Returns false on a conflict.
create or replace function public.update_game(p_code text, p_version integer, p_state jsonb, p_secret jsonb)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.games
     set state = p_state, version = p_version + 1, updated_at = now()
   where code = p_code and version = p_version;
  if not found then
    return false;
  end if;
  update public.game_secrets set secret = p_secret where code = p_code;
  return true;
end;
$$;

revoke all on function public.update_game(text, integer, jsonb, jsonb) from public, anon, authenticated;

-- Push row changes to subscribed browsers.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'games'
  ) then
    alter publication supabase_realtime add table public.games;
  end if;
end $$;

-- Heartbeats from players, so the server knows when a seat can be reclaimed.
create table if not exists public.game_presence (
  code text not null references public.games(code) on delete cascade,
  seat text not null check (seat in ('A', 'B')),
  last_seen timestamptz not null default now(),
  primary key (code, seat)
);
alter table public.game_presence enable row level security;
