-- The guild's own Zeal builds (the guild lead, 2026-12-02: "don't hardcode the davehess/zeal into this"; earlier the
-- same day: "the zeal versions in settings are guild-to-guild settings or should be").
-- Which GitHub releases Mimic's Settings offers beside the official Zeal ones. Rides the same overlay_tuning row and
-- the agents' existing tuning poll, like class_sets, and for the same reason it is its own column: the /admin/overlays
-- knob save rebuilds `tuning` wholesale.
--
-- Shape: [{ "id": "test", "label": "...", "repo": "<owner>/<name>", "tag": "<release tag>", "prefix": "testall",
--           "note": "...", "hidden": false }, ...]  (Mimic validates each entry: zealUpdater.cleanGuildBuilds).
-- Empty = the guild offers none, and Settings shows only the official Stable and Beta choices.
ALTER TABLE public.overlay_tuning
  ADD COLUMN IF NOT EXISTS zeal_builds jsonb NOT NULL DEFAULT '[]'::jsonb;
