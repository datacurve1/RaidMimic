'use server';

// The player directory's opt-in (the guild lead, 2026-12-03): a signed-in player lists their OWN characters on
// https://raidmimic.com/players, one by one or all, with class and race only if they tick them, alone or together with
// one confirmed main. Nobody is ever listed by anything but this action. The player is the SIGNED-IN one, taken from the
// session, never from an argument; every write re-checks ownership here (web/lib/playerDirectory.ts planDirectory) and
// refuses a name another player lists. The pure rules are tested in test/player-directory.test.js.
import { revalidatePath } from 'next/cache';
import { supabaseServer } from '@/lib/supabase-server';
import { supabaseAdmin } from '@/lib/supabase';
import { discordIdOf } from '@/lib/lockout';
import { profileOf } from '@/lib/hubRegistry';
import { makeLimiter } from '@/lib/popRecitalSave';
import { SERVER, planDirectory, type DirectoryInput, type ExistingRow } from '@/lib/playerDirectory';
import { unlistAll } from '@/lib/playerDirectoryWrite';
import { ownedCandidates } from '@/lib/playerDirectoryOwned';

const allowed = makeLimiter(30, 10 * 60_000);
type Admin = ReturnType<typeof supabaseAdmin>;
type Result = { ok: boolean; error?: string };
const FAIL = 'Could not save that just now. Try again in a minute.';

async function openOwner(): Promise<{ error: string } | { admin: Admin; playerId: string; discordId: string }> {
  const { data: { user } } = await supabaseServer().auth.getUser();
  const discordId = discordIdOf(user);
  if (!user || !discordId) return { error: 'Sign in first.' };
  if (!allowed(discordId)) return { error: 'Too many changes. Wait a few minutes and try again.' };
  const admin = supabaseAdmin();
  const { displayName, avatarUrl } = profileOf(user);
  const { data: player, error } = await admin.from('hub_players')
    .upsert({ discord_id: discordId, display_name: displayName, avatar_url: avatarUrl, last_seen_at: new Date().toISOString() }, { onConflict: 'discord_id' })
    .select('player_id, deleted_at').single();
  if (error || !player) return { error: 'Raid Mimic accounts are not open yet.' };
  if (player.deleted_at) return { error: 'This account was deleted.' };
  return { admin, playerId: player.player_id as string, discordId };
}

/** The whole desired state of the signed-in player's listings. Anything not listed in `entries` as listed is removed. */
export async function saveDirectory(input: DirectoryInput): Promise<Result> {
  const s = await openOwner();
  if ('error' in s) return { ok: false, error: s.error };
  const { admin, playerId, discordId } = s;

  const owned = await ownedCandidates(admin, playerId, discordId);
  if (!owned) return { ok: false, error: FAIL };
  const wanted = (Array.isArray(input?.entries) ? input.entries : []).filter(e => e?.listed).map(e => String(e.name ?? '').toLowerCase());
  const [others, mine] = await Promise.all([
    wanted.length
      ? admin.from('player_directory').select('name_lc').eq('server', SERVER).in('name_lc', wanted).neq('player_id', playerId).limit(300)
      : Promise.resolve({ data: [], error: null }),
    admin.from('player_directory').select('name_lc, group_id, is_main').eq('player_id', playerId).limit(300),
  ]);
  if (others.error || mine.error) return { ok: false, error: FAIL };
  const existing = (mine.data ?? []) as ExistingRow[];

  const plan = planDirectory({
    input, ownedLcs: owned.keys(), heldByOther: (others.data ?? []).map(r => String(r.name_lc)), existing,
  });
  if (!plan.ok) return { ok: false, error: plan.error };

  // 1. The group: one per player, created only when they list together, dissolved when they do not.
  let groupId: string | null = null;
  const { data: g } = await admin.from('player_directory_groups').select('group_id').eq('player_id', playerId).maybeSingle();
  if (plan.together) {
    if (g) groupId = g.group_id as string;
    else {
      const ins = await admin.from('player_directory_groups').insert({ player_id: playerId }).select('group_id').single();
      if (ins.error || !ins.data) return { ok: false, error: FAIL };
      groupId = ins.data.group_id as string;
    }
  }
  // 2. Clear every main first, so moving the main never meets the one-main-per-group index.
  const clear = await admin.from('player_directory').update({ is_main: false }).eq('player_id', playerId).eq('is_main', true);
  if (clear.error) return { ok: false, error: FAIL };
  // 3. Remove what is no longer listed.
  if (plan.deleteLcs.length) {
    const del = await admin.from('player_directory').delete().eq('player_id', playerId).in('name_lc', plan.deleteLcs);
    if (del.error) return { ok: false, error: FAIL };
  }
  // 4. Write the listed rows: an update only of the player's own row, an insert for a new one (a race for a name fails on the key).
  const have = new Set(existing.map(r => r.name_lc));
  for (const r of plan.rows) {
    const fields = {
      name: owned.get(r.name_lc) ?? r.name, show_class: r.show_class, class: r.class, show_race: r.show_race, race: r.race,
      group_id: r.grouped ? groupId : null, is_main: r.is_main,
    };
    const w = have.has(r.name_lc)
      ? await admin.from('player_directory').update(fields).eq('player_id', playerId).eq('server', SERVER).eq('name_lc', r.name_lc)
      : await admin.from('player_directory').insert({ ...fields, server: SERVER, name_lc: r.name_lc, player_id: playerId });
    if (w.error) return { ok: false, error: FAIL };
  }
  // 5. Listed alone: no group row is left behind.
  if (!plan.together && g) {
    const dg = await admin.from('player_directory_groups').delete().eq('player_id', playerId);
    if (dg.error) return { ok: false, error: FAIL };
  }
  revalidatePath('/characters');
  return { ok: true };
}

/** Take every one of the signed-in player's characters out of the directory, at once. */
export async function removeAllListings(): Promise<Result> {
  const s = await openOwner();
  if ('error' in s) return { ok: false, error: s.error };
  const err = await unlistAll(s.admin, s.playerId);
  if (err) return { ok: false, error: FAIL };
  revalidatePath('/characters');
  return { ok: true };
}
