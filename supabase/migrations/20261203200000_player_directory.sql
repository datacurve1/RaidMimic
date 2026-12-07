-- 20261203200000_player_directory.sql
-- The public player directory on raidmimic.com (the guild lead, 2026-12-03): a player lists their OWN characters by an
-- explicit action, and bots and the /who overlay can look a name up. Platform-level (hub_players), not guild-scoped.
--
-- Two tables, service role only (RLS on, no policies, every grant revoked): the web server code is the only reader and
-- the only writer, and it serialises through web/lib/playerDirectory.ts, which never emits player_id.
--
--   player_directory_groups  one row per player who lists characters TOGETHER. group_id is random (never a Discord id,
--                            player id or main_name). One group per player, so a group can never join two people.
--   player_directory         one row per listed character: name, server, optional class and race the owner ticked,
--                            the group it is shown with (or none) and whether it is that group's main.
--
-- A character the owner lists ALONE has group_id null and is linked to nothing. listed_day is a date, not a timestamp:
-- a bulk opt-in must not let anyone cluster alts by the second.
-- Removal is a DELETE, immediate. Account deletion: rows go with hub_players on delete cascade; member_self_delete only
-- ANONYMISES the hub_players row, so every public read also joins hub_players and drops a row whose deleted_at is set.
-- Follow-up (not here): member_self_delete / self_delete_hub_sync should also delete from these two tables. Redefining a
-- function full of DELETEs hangs the MCP apply, so it goes in as a SQL Editor paste.
-- Needs Postgres 15 or newer (ON DELETE SET NULL with a column list), which every Supabase project is.

create table if not exists public.player_directory_groups (
  group_id     uuid  primary key default gen_random_uuid(),
  player_id    uuid  not null references public.hub_players (player_id) on delete cascade,
  created_day  date  not null default current_date,
  unique (group_id, player_id)
);
create unique index if not exists player_directory_groups_one_per_player
  on public.player_directory_groups (player_id);

create table if not exists public.player_directory (
  server      text    not null default 'quarm' check (server ~ '^[a-z0-9_-]{1,24}$'),
  name_lc     text    not null check (name_lc ~ '^[a-z]{3,24}$'),
  name        text    not null check (char_length(name) between 3 and 24 and lower(name) = name_lc),
  player_id   uuid    not null references public.hub_players (player_id) on delete cascade,
  show_class  boolean not null default false,
  class       text    check (class is null or char_length(class) <= 24),
  show_race   boolean not null default false,
  race        text    check (race is null or char_length(race) <= 24),
  group_id    uuid,
  is_main     boolean not null default false,
  listed_day  date    not null default current_date,
  primary key (server, name_lc),
  check (show_class or class is null),
  check (show_race or race is null),
  -- the group must belong to the SAME player as the row: one person's characters can never be linked to another's
  constraint player_directory_group_owner foreign key (group_id, player_id)
    references public.player_directory_groups (group_id, player_id) on delete set null (group_id)
);
create unique index if not exists player_directory_one_main on public.player_directory (group_id) where is_main;
create index if not exists player_directory_group  on public.player_directory (group_id) where group_id is not null;
create index if not exists player_directory_player on public.player_directory (player_id);

alter table public.player_directory_groups enable row level security;   -- no policies: service role only
alter table public.player_directory        enable row level security;   -- no policies: service role only
revoke all on public.player_directory_groups from anon, authenticated;
revoke all on public.player_directory        from anon, authenticated;

comment on table public.player_directory is 'Public player directory: opt-in per character; served only through web server code, never with player_id.';
comment on table public.player_directory_groups is 'One group per player who lists characters together; group_id is random and is the only thing the public sees of it.';
