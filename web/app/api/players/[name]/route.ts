// GET /api/players/<name> — one listed character, or 404. An unlisted name, an unknown name and a malformed name all
// answer the same 404, so nothing here confirms that a name exists. See ../route.ts.
import { NAME_RX } from '@/lib/playerDirectory';
import { listedPlayer } from '@/lib/playerDirectoryDb';
import { guard, jsonResponse, notFound, preflight } from '@/lib/playerDirectoryHttp';

export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return preflight();
}

export async function GET(req: Request, { params }: { params: { name: string } }) {
  const limited = guard(req);
  if (limited) return limited;
  if (!NAME_RX.test(params.name)) return notFound();
  const player = await listedPlayer(params.name.toLowerCase());
  return player ? jsonResponse({ player }) : notFound();
}
