-- Mimic overlay settings (Map first), stored per Discord account with optional per-character overrides.
-- Read and written only by the bot (service_role) through GET/PUT /api/agent/settings; no anon/authenticated policy.
CREATE TABLE IF NOT EXISTS public.mimic_settings (
  guild_id       text        NOT NULL,
  discord_id     text        NOT NULL,
  character_name text        NOT NULL DEFAULT '',
  kind           text        NOT NULL,
  data           jsonb       NOT NULL,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, discord_id, character_name, kind)
);

ALTER TABLE public.mimic_settings ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.mimic_settings IS
  'Mimic overlay settings per Discord account. character_name = '''' is the account level; a named row overrides it for that EQ character. kind is the overlay (map).';
