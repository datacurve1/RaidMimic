// GET /api/raid/ring-marks?zone=poearthb — the Rathe Council panel's refresh (the guild lead, 2026-12-06). Members only:
// signed in AND a current guild member, answered 401 / 403 like the site's other member routes. The rows are the bot's
// marks for the zone with no raider named (app/pop/raid/ringMarksLoad.ts); `ok: false` means the read failed, which the
// panel shows as "could not refresh" and keeps what it had.
import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase-server';
import { isGuildMember } from '@/lib/member';
import { isZoneShort } from '@/lib/zoneMap/source';
import { RING_ZONE } from '@/lib/ringMarks';
import { loadRingRows } from '@/app/pop/raid/ringMarksLoad';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const { data: { user } } = await supabaseServer().auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (!(await isGuildMember(user.id))) return NextResponse.json({ error: 'members only' }, { status: 403 });

  const zone = new URL(req.url).searchParams.get('zone') || RING_ZONE;
  if (!isZoneShort(zone)) return NextResponse.json({ error: 'invalid zone' }, { status: 400 });
  const { rows, ok, now } = await loadRingRows(zone);
  return NextResponse.json({ ok, zone, now, rows }, { headers: { 'Cache-Control': 'no-store' } });
}
