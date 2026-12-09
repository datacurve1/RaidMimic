-- The inputs build-zone.js reads, as read-only queries on the eqemu_* mirror (read docs/eqemu-catalog-cheatsheet.md first).
-- Each query returns ONE json value, {"cols": [...], "rows": [[...], ...]}, which is exactly what the matching file in
-- scripts/route-planner/data/<zone>/ holds. From the Supabase SQL editor or the MCP execute_sql, copy the single cell into the file;
-- with psql: psql "$DATABASE_URL" -At -f one-query.sql > data/<zone>/spawns.json
-- Replace :zone with the short name ('poearthb'), :zone_id with its eqemu_zone.zone_id.
-- A database that cannot be reached from where you work is fine: these files are committed, so a rebuild needs no database.

-- spawns.json: every enabled spawn point with the npc it spawns (spawnentry), and the catalog row's fields
select json_build_object('cols', json_build_array('spawn2','x','y','z','heading','respawn','pathgrid','npc','chance','name','level','hp','body','raid','rare'),
  'rows', json_agg(json_build_array(s.id, s.x, s.y, s.z, s.heading, s.respawntime, s.pathgrid, e.npc_id, e.chance, n.name, n.level, n.hp, n.bodytype, n.raid_target, n.rare_spawn) order by e.npc_id, s.id))
from eqemu_spawn2 s join eqemu_spawnentry e on e.spawngroup_id = s.spawngroup_id join eqemu_npc_types n on n.id = e.npc_id
where s.zone_short = :zone and s.enabled;

-- zone.json
select json_build_object('cols', json_build_array('zone_id','short_name','long_name','safe_x','safe_y','safe_z','expansion'),
  'rows', json_build_array(json_build_array(zone_id, short_name, long_name, safe_x, safe_y, safe_z, expansion)))
from eqemu_zone where short_name = :zone;

-- doors.json (the doors of a zone carry version NULL here; a zone with versions: filter to the one the raid zones into)
select json_build_object('cols', json_build_array('id','doorid','name','x','y','z','heading','opentype','lockpick','keyitem','triggerdoor','triggertype','dest_zone','dest_x','dest_y','dest_z','size','incline'),
  'rows', coalesce(json_agg(json_build_array(id, doorid, name, pos_x, pos_y, pos_z, heading, opentype, lockpick, keyitem, triggerdoor, triggertype, dest_zone, dest_x, dest_y, dest_z, size, incline) order by doorid), '[]'::json))
from eqemu_doors where zone = :zone;

-- zone_points.json (target_short: the short name of the zone it leads to)
select json_build_object('cols', json_build_array('number','x','y','z','target_zone_id','target_x','target_y','target_z','target_short'),
  'rows', coalesce(json_agg(json_build_array(p.number, p.x, p.y, p.z, p.target_zone_id, p.target_x, p.target_y, p.target_z, t.short_name) order by p.number), '[]'::json))
from eqemu_zone_points p left join eqemu_zone t on t.zone_id = p.target_zone_id where p.zone = :zone;

-- npcs.json: npcs the scripts spawn that have no spawn point of their own (their ids are in curation.json "scripted")
select json_build_object('cols', json_build_array('id','name','level','hp','body'),
  'rows', json_agg(json_build_array(id, name, level, hp, bodytype) order by id))
from eqemu_npc_types where id in (/* the npc ids the scripts name */ 0);

-- grids.json: the grids as they are ({"<grid id>": {"pts": [[x,y,z,pause],...], "type": n, "type2": n}}). Absent when the zone has none.
select grids from eqemu_zone_grids where zone_short = :zone;

-- A spawn point row only appears when it is enabled AND has a spawnentry. Spawn points that the zone's scripts own outright
-- (no spawn2 row at all, e.g. a unique_spawn) are not in any of these tables: they go in curation.json "scripted" by hand, from the
-- script, with the file and line that says where.
