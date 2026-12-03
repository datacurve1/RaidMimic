// Public reads of the player directory (server only). Every read selects PUBLIC_COLUMNS (no player_id) and joins
// hub_players only to drop a player whose account was deleted (deleted_at is set; the account row is anonymised, not
// removed, so the cascade never fires). An unlisted name and an unknown name both come back as nothing.
import { supabaseAdmin } from '@/lib/supabase';
import { PUBLIC_COLUMNS, SERVER, serializePlayers, serializeGroup, type DirRow, type PublicGroup, type PublicPlayer } from '@/lib/playerDirectory';

const SELECT = `${PUBLIC_COLUMNS}, hub_players!inner(deleted_at)`;

async function groupRowsOf(groupIds: string[]): Promise<DirRow[]> {
  if (!groupIds.length) return [];
  const { data, error } = await supabaseAdmin().from('player_directory').select(SELECT)
    .eq('server', SERVER).in('group_id', groupIds).is('hub_players.deleted_at', null).limit(400);
  return error ? [] : (data ?? []) as unknown as DirRow[];
}

/** The listed characters among `lcs` (lower-case, already validated), sorted by name. Fails soft to none. */
export async function listedPlayers(lcs: string[]): Promise<PublicPlayer[]> {
  if (!lcs.length) return [];
  try {
    const { data, error } = await supabaseAdmin().from('player_directory').select(SELECT)
      .eq('server', SERVER).in('name_lc', lcs).is('hub_players.deleted_at', null).limit(200);
    if (error || !data?.length) return [];
    const rows = data as unknown as DirRow[];
    const gids = [...new Set(rows.map(r => r.group_id).filter((g): g is string => typeof g === 'string'))];
    return serializePlayers(rows, await groupRowsOf(gids));
  } catch {
    return [];
  }
}

export async function listedPlayer(lc: string): Promise<PublicPlayer | null> {
  return (await listedPlayers([lc]))[0] ?? null;
}

export async function listedGroup(groupId: string): Promise<PublicGroup | null> {
  try {
    return serializeGroup(groupId, await groupRowsOf([groupId]));
  } catch {
    return null;
  }
}
