// The Rathe Council's marks for the raid-night page and its refresh route. Server-only.
//
// One `bot_kv` row per zone, `ring_marks:<zone>`, written by the bot (utils/ringMarks.js, batched every few seconds). The
// panel asks every 10 s and several members may have the page open, so a read is held for 5 s in this process: ten viewers
// cost two reads, not a hundred. A failed read is held for 5 s too and reported as such, never as "no councilmen".
import { supabaseAdmin } from '@/lib/supabase';
import { GUILD_TAG } from '@/lib/guild';
import { isZoneShort } from '@/lib/zoneMap/source';
import { liveRingRows, type RingRow } from '@/lib/ringMarks';

const HOLD_MS = 5 * 1000;
const memo = new Map<string, { at: number; value: unknown; ok: boolean }>();

export async function loadRingRows(zone: string): Promise<{ rows: RingRow[]; ok: boolean; now: number }> {
  const now = Date.now();
  if (!isZoneShort(zone)) return { rows: [], ok: false, now };
  const held = memo.get(zone);
  if (held && now - held.at < HOLD_MS) return { rows: held.ok ? liveRingRows(held.value, now) : [], ok: held.ok, now };
  let value: unknown = null;
  let ok = true;
  try {
    const { data, error } = await supabaseAdmin().from('bot_kv').select('value')
      .eq('guild_id', GUILD_TAG).eq('key', `ring_marks:${zone}`).maybeSingle();
    if (error) throw new Error(error.message);
    value = (data as { value: unknown } | null)?.value ?? null;
  } catch (e) {
    console.log(`[ring-marks] ${zone} unavailable: ${e instanceof Error ? e.message : String(e)}`);   // stdout: an expected outage is not an error line
    ok = false;
  }
  memo.set(zone, { at: now, value, ok });
  return { rows: ok ? liveRingRows(value, now) : [], ok, now };
}
