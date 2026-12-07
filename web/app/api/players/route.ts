// GET /api/players?names=a,b,c — the public player directory, for bots and the /who overlay (the guild lead, 2026-12-03).
// Up to 80 names, letters only. Returns only the characters their owner chose to list, and only what the owner chose to
// show; an unlisted name is simply absent, so no name can be confirmed to exist. No sign-in, CORS open, cached for
// seconds. Shape: web/lib/playerDirectory.ts (PublicPlayer). Documented on https://raidmimic.com/players.
import { parseNames } from '@/lib/playerDirectory';
import { listedPlayers } from '@/lib/playerDirectoryDb';
import { guard, jsonResponse, preflight } from '@/lib/playerDirectoryHttp';

export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return preflight();
}

export async function GET(req: Request) {
  const limited = guard(req);
  if (limited) return limited;
  const parsed = parseNames(new URL(req.url).searchParams.get('names'));
  if (!parsed.ok) return jsonResponse({ error: 'names: up to 80 character names, letters only, separated by commas' }, 400);
  return jsonResponse({ players: await listedPlayers(parsed.names) });
}
