-- NO DROP items do not count toward loot value (the guild lead, 2026-12-06: "no drop doesn't count towards value either").
-- The bot's buildLootValue (Mimic's Who looted what) already leaves them out; these are the website's /admin/loot totals,
-- which sum in SQL. loot_value_rows.nodrop is plain polarity (true = NO DROP). Rows still list with their ND mark and unit
-- price; only the sums (and the "top item" a total is credited to) leave NO DROP out, exactly as DKP-awarded rows already are.
-- Function bodies only, same signatures: idempotent, no data touched.

create or replace function public.loot_value_by_looter_v3(p_guild_id text, p_since timestamp with time zone)
 returns table(looter_character text, items bigint, value_cp bigint, nodrop_items bigint, dkp_items bigint, top_item text)
 language sql
 stable
 set search_path to 'public'
as $function$
  select
    (array_agg(r.looter_character order by r.looted_at desc))[1],
    count(*)::bigint,
    coalesce(sum(r.price) filter (where not r.dkp and not coalesce(r.nodrop, false)), 0)::bigint,
    (count(*) filter (where r.nodrop))::bigint,
    (count(*) filter (where r.dkp))::bigint,
    (array_agg(r.item_name order by r.price desc, r.looted_at desc)
       filter (where r.price is not null and not r.dkp and not coalesce(r.nodrop, false)))[1]
  from loot_value_rows(p_guild_id, p_since) r
  group by r.looter_lower
  order by coalesce(sum(r.price) filter (where not r.dkp and not coalesce(r.nodrop, false)), 0) desc, count(*) desc, r.looter_lower
$function$;

create or replace function public.loot_value_grouped(p_guild_id text, p_since timestamp with time zone, p_sort text default 'total'::text, p_limit integer default 50, p_offset integer default 0)
 returns table(looter_character text, item_name text, looted bigint, dkp_count bigint, unit_cp bigint, total_cp bigint, nodrop boolean, zone text, last_looted_at timestamp with time zone, total_groups bigint)
 language sql
 stable
 set search_path to 'public'
as $function$
  with g as (
    select
      (array_agg(r.looter_character order by r.looted_at desc))[1] as looter_character,
      r.looter_lower,
      r.item_name,
      count(*)::bigint                                   as looted,
      (count(*) filter (where r.dkp))::bigint            as dkp_count,
      max(r.price)::bigint                               as unit_cp,
      coalesce(sum(r.price) filter (where not r.dkp and not coalesce(r.nodrop, false)), 0)::bigint as total_cp,
      bool_or(r.nodrop)                                  as nodrop,
      (array_agg(r.zone order by r.looted_at desc))[1]   as zone,
      max(r.looted_at)                                   as last_looted_at
    from loot_value_rows(p_guild_id, p_since) r
    group by r.looter_lower, r.item_name
  )
  select g.looter_character, g.item_name, g.looted, g.dkp_count, g.unit_cp, g.total_cp, g.nodrop, g.zone,
         g.last_looted_at, count(*) over ()::bigint
  from g
  order by
    case when p_sort = 'unit'   then g.unit_cp end desc nulls last,
    case when p_sort = 'count'  then g.looted end desc,
    case when p_sort = 'recent' then g.last_looted_at end desc,
    case when p_sort = 'looter' then g.looter_lower end asc,
    case when p_sort = 'item'   then g.item_name end asc,
    g.total_cp desc, g.unit_cp desc nulls last, g.looted desc, g.looter_lower, g.item_name
  limit least(greatest(coalesce(p_limit, 50), 1), 200)
  offset greatest(coalesce(p_offset, 0), 0)
$function$;
