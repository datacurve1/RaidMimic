// Which characters the signed-in player may list, and what the opt-in block shows about them (server only). Keyed on the
// player id and Discord id from the session. Candidates are the player's hub_characters (not contested) plus, when they
// are a Wolf Pack member, the names Wolf Pack links to them (owned_character_names); deduped by name. Being a guild member
// lists nothing and publishes nothing: it only widens the pick-list the owner sees.
import { supabaseAdmin } from '@/lib/supabase';
import { GUILD_TAG } from '@/lib/guild';
import { SERVER, prefillOf, suggestMain, canonClass, canonRace, type DirRow } from '@/lib/playerDirectory';

type Admin = ReturnType<typeof supabaseAdmin>;

/** lower-case name -> the name's own spelling. null = could not read (a write must not go ahead on a guess). */
export async function ownedCandidates(admin: Admin, playerId: string, discordId: string): Promise<Map<string, string> | null> {
  const [hub, wolf] = await Promise.all([
    admin.from('hub_characters').select('name, name_lc').eq('player_id', playerId).neq('proof', 'contested').limit(400),
    admin.rpc('owned_character_names', { p_discord_id: discordId }),
  ]);
  if (hub.error) return null;
  const m = new Map<string, string>();
  for (const r of hub.data ?? []) {
    const name = String(r.name ?? '').slice(0, 24);
    if (/^[A-Za-z]{3,24}$/.test(name)) m.set(name.toLowerCase(), name);
  }
  // The Wolf Pack list is a bonus: when it cannot be read, the hub list alone is still safe to offer and to write against.
  const names = Array.isArray(wolf.data) ? wolf.data as unknown[] : [];
  for (const n of names) {
    const name = String(n ?? '');
    if (/^[A-Za-z]{3,24}$/.test(name) && !m.has(name.toLowerCase())) m.set(name.toLowerCase(), name);
  }
  return m;
}

export type Candidate = {
  name: string; listed: boolean;
  showClass: boolean; class: string; showRace: boolean; race: string;
  /** Pre-fills offered when the owner turns Show class / Show race on (from a non-anonymous /who sighting of this name only). */
  guessClass: string; guessRace: string;
};
export type DirectoryState = { candidates: Candidate[]; together: boolean; main: string | null; suggestedMain: string | null };

export async function loadDirectoryState(discordId: string): Promise<DirectoryState | null> {
  try {
    const admin = supabaseAdmin();
    const { data: player } = await admin.from('hub_players').select('player_id').eq('discord_id', discordId).is('deleted_at', null).maybeSingle();
    if (!player) return null;
    const playerId = player.player_id as string;
    const owned = await ownedCandidates(admin, playerId, discordId);
    if (!owned || owned.size === 0) return null;
    const lcs = [...owned.keys()];
    const [rows, who, known] = await Promise.all([
      admin.from('player_directory').select('name_lc, show_class, class, show_race, race, group_id, is_main').eq('player_id', playerId).eq('server', SERVER).limit(400),
      admin.rpc('who_directory_lookup', { p_keys: lcs.slice(0, 100) }).limit(100),   // one row per key: a prefill for the first 100 names
      admin.from('characters').select('name, main_name, main_name_override').eq('guild_id', GUILD_TAG).eq('discord_id', discordId).limit(200),
    ]);
    const mine = new Map<string, DirRow>();
    for (const r of (rows.data ?? []) as DirRow[]) mine.set(String(r.name_lc), r);
    const guess = new Map<string, { class: string | null; race: string | null }>();
    for (const w of (Array.isArray(who.data) ? who.data : []) as { character_key?: unknown }[]) {
      guess.set(String(w.character_key), prefillOf(w as Parameters<typeof prefillOf>[0]));
    }
    const candidates: Candidate[] = [...owned.entries()].sort((a, b) => a[1].localeCompare(b[1])).map(([lc, name]) => {
      const r = mine.get(lc);
      const g = guess.get(lc);
      return {
        name, listed: !!r,
        showClass: r?.show_class === true, class: (r?.show_class === true && canonClass(r.class)) || '',
        showRace: r?.show_race === true, race: (r?.show_race === true && canonRace(r.race)) || '',
        guessClass: g?.class ?? '', guessRace: g?.race ?? '',
      };
    });
    const grouped = [...mine.values()].some(r => typeof r.group_id === 'string');
    const mainRow = [...mine.entries()].find(([, r]) => r.is_main === true);
    const listedLcs = [...mine.keys()];
    const suggested = suggestMain(listedLcs.length ? listedLcs : lcs, (known.data ?? []) as { name: string; main_name?: string | null; main_name_override?: string | null }[]);
    return {
      candidates, together: grouped,
      main: mainRow ? owned.get(mainRow[0]) ?? null : null,
      suggestedMain: suggested ? owned.get(suggested) ?? null : null,
    };
  } catch {
    return null;
  }
}
