// GET /api/players/group/<group_id> — the listed members of one group a player chose to show together, with which one is
// main. The id is random and appears only in a listed character's own answer. Unknown or malformed id: 404.
import { isGroupId } from '@/lib/playerDirectory';
import { listedGroup } from '@/lib/playerDirectoryDb';
import { guard, jsonResponse, notFound, preflight } from '@/lib/playerDirectoryHttp';

export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return preflight();
}

export async function GET(req: Request, { params }: { params: { id: string } }) {
  const limited = guard(req);
  if (limited) return limited;
  if (!isGroupId(params.id)) return notFound();
  const group = await listedGroup(params.id.toLowerCase());
  return group ? jsonResponse({ group }) : notFound();
}
