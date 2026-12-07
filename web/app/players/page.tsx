// /players: the public player directory on raidmimic.com (the guild lead, 2026-12-03: "a public player directory ... that
// people can opt into with their characters and make it easy for people to look them up in the who overlay or on the
// website ... accessible as an endpoint for any bots"). Public, no sign-in, exact-name lookup only: there is no list, no
// prefix search and no sitemap. Only characters their owner chose to list exist here, with what the owner chose to show.
// An unlisted name and an unknown name look the same (see [name]/page.tsx).
//
// New page, so it goes live with the [beta] tag. Server-rendered, no client script. Words: web/lib/pageMeta.ts '/players'.
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import { isRaidmimicHost } from '@/lib/raidmimicHost';
import { NAME_RX } from '@/lib/playerDirectory';
import HostFrame from '@/components/RaidmimicFrame';
import SearchBox from './SearchBox';

const TITLE = '[beta] Player directory';
const DESCRIPTION = 'Look up a Project Quarm character by exact name on Raid Mimic. Only characters their owner chose to list appear, with what the owner chose to show.';

export function generateMetadata(): Metadata {
  const onHost = isRaidmimicHost(headers().get('host'));
  return {
    title: onHost ? { absolute: `${TITLE} · Raid Mimic` } : TITLE,
    description: DESCRIPTION,
    robots: { index: false, follow: false },
  };
}

export const dynamic = 'force-dynamic';

const CARD = 'rounded-lg border border-border bg-panel p-4';
const CODE = 'block overflow-x-auto whitespace-pre rounded border border-border bg-bg p-3 font-mono text-xs text-text';

const EXAMPLE = `{
  "player": {
    "name": "Brackwyn",
    "server": "quarm",
    "class": "Cleric",
    "race": null,
    "main": false,
    "group": {
      "id": "0b5f0a3e-1111-4222-8333-444455556666",
      "main": "Aldenmar",
      "members": [
        { "name": "Aldenmar", "class": "Warrior", "main": true },
        { "name": "Brackwyn", "class": "Cleric" }
      ]
    }
  }
}`;

export default function PlayersPage({ searchParams }: { searchParams?: { name?: string } }) {
  const raw = String(searchParams?.name ?? '').trim();
  if (raw && NAME_RX.test(raw)) redirect(`/players/${raw}`);
  const onHost = isRaidmimicHost(headers().get('host'));
  return (
    <HostFrame onHost={onHost}>
      <div className="mx-auto max-w-3xl px-1 py-2 pb-12">
        <p className="m-0 text-xs uppercase tracking-widest text-orange">[beta]</p>
        <h1 className="text-2xl text-gold">Player directory</h1>
        <p className="mt-1 text-sm text-dim">Look up a character by its exact name. Only characters their owner listed are here.</p>

        <div className="mt-4"><SearchBox value={raw} /></div>
        {raw && !NAME_RX.test(raw) && <p role="alert" className="mt-2 text-sm text-red">Letters only, 3 to 24.</p>}

        <section aria-label="How it works" className="mt-6">
          <h2 className="text-lg text-text">How it works</h2>
          <ul className={`${CARD} mt-2 list-none space-y-2 text-sm text-text`}>
            <li className="m-0">Nobody is listed by default. A player lists their own characters on <Link href="/characters" className="text-blue">My characters</Link>, one by one or all.</li>
            <li className="m-0">A listing shows the name, and the class and race only if the player chose to. Players can list characters together and mark one as their main.</li>
            <li className="m-0">Removal is immediate. There is no list of everyone and no search by part of a name.</li>
          </ul>
        </section>

        <section aria-label="For bot authors" className="mt-6">
          <h2 className="text-lg text-text">For bot authors</h2>
          <div className={`${CARD} mt-2 space-y-3 text-sm text-text`}>
            <p className="m-0">Free, no key, open to any origin. Up to 60 calls a minute per address, answers cached for about a minute. Names are exact, letters only.</p>
            <ul className="m-0 list-none space-y-1 p-0">
              <li className="m-0"><code className="text-gold">GET /api/players?names=Aldenmar,Brackwyn</code> up to 80 names; unlisted names are simply absent.</li>
              <li className="m-0"><code className="text-gold">GET /api/players/Brackwyn</code> one character, or 404.</li>
              <li className="m-0"><code className="text-gold">GET /api/players/group/&lt;id&gt;</code> the listed members of one group, or 404.</li>
            </ul>
            <p className="m-0 text-dim">
              <code>class</code> and <code>race</code> are <code>null</code> unless the owner showed them. <code>group</code> is <code>null</code> for a
              character listed alone; otherwise it lists the other listed characters, sorted by name, and says which is main. An unlisted
              name and an unknown name both answer 404.
            </p>
            <pre className={CODE}>{`curl https://raidmimic.com/api/players/Brackwyn\n\n${EXAMPLE}`}</pre>
          </div>
        </section>
      </div>
    </HostFrame>
  );
}
