// Server-side writes the directory shares between the opt-in actions and "Remove this character" (app/characters/actions.ts):
// a removed character must leave the public directory with it, and a group left with fewer than two listed members, or
// with no main, is dissolved (its members stay listed, alone). Service role, always keyed on the player id from the session.
import { supabaseAdmin } from '@/lib/supabase';
import { SERVER } from '@/lib/playerDirectory';

type Admin = ReturnType<typeof supabaseAdmin>;

/** Dissolve the player's group when it has fewer than two members or no main. Returns an error text or null. */
export async function dissolveGroupIfBroken(admin: Admin, playerId: string): Promise<string | null> {
  const { data: group } = await admin.from('player_directory_groups').select('group_id').eq('player_id', playerId).maybeSingle();
  if (!group) return null;
  const { data: rows, error } = await admin.from('player_directory').select('name_lc, is_main').eq('player_id', playerId).eq('group_id', group.group_id).limit(300);
  if (error) return error.message;
  const members = rows ?? [];
  if (members.length >= 2 && members.some(r => r.is_main)) return null;
  const a = await admin.from('player_directory').update({ group_id: null, is_main: false }).eq('player_id', playerId).eq('group_id', group.group_id);
  if (a.error) return a.error.message;
  const b = await admin.from('player_directory_groups').delete().eq('player_id', playerId);
  return b.error ? b.error.message : null;
}

/** Take one character out of the directory (a no-op when it was never listed), then repair its group. */
export async function unlistCharacter(admin: Admin, playerId: string, nameLc: string): Promise<string | null> {
  const del = await admin.from('player_directory').delete().eq('player_id', playerId).eq('server', SERVER).eq('name_lc', nameLc);
  if (del.error) return del.error.message;
  return dissolveGroupIfBroken(admin, playerId);
}

/** Take every one of the player's characters out of the directory. */
export async function unlistAll(admin: Admin, playerId: string): Promise<string | null> {
  const a = await admin.from('player_directory').delete().eq('player_id', playerId);
  if (a.error) return a.error.message;
  const b = await admin.from('player_directory_groups').delete().eq('player_id', playerId);
  return b.error ? b.error.message : null;
}
