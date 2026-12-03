// /players/<name>: one listed character in the public player directory (the guild lead, 2026-12-03). The card shows the
// name, the class and race only if the owner chose to show them, and for a character listed together the other listed
// characters of its group with which one is main. An unlisted name, an unknown name and a malformed name are the SAME 404,
// so nothing here confirms that a character exists. No player id, Discord name, avatar, guild or date reaches this page:
// the read goes through web/lib/playerDirectoryDb.ts and the serialiser in web/lib/playerDirectory.ts.
//
// New page, so it goes live with the [beta] tag. The tab and the Discord card share one title (lib/pageMeta.ts playerMeta).
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import { isRaidmimicHost } from '@/lib/raidmimicHost';
import { NAME_RX } from '@/lib/playerDirectory';
import { listedPlayer } from '@/lib/playerDirectoryDb';
import { pageMetadata } from '@/lib/pageMetaData';
import HostFrame from '@/components/RaidmimicFrame';

export async function generateMetadata({ params }: { params: { name: string } }): Promise<Metadata> {
  const m = await pageMetadata(`/players/${encodeURIComponent(params.name)}`);
  const onHost = isRaidmimicHost(headers().get('host'));
  return { title: onHost ? { absolute: `${m.title} · Raid Mimic` } : m.title, description: m.description, robots: { index: false, follow: false } };
}

export const dynamic = 'force-dynamic';

const CARD = 'rounded-lg border border-border bg-panel p-4';
const TAG = 'rounded border border-gold/50 px-2 py-0.5 text-xs text-gold';

export default async function PlayerPage({ params }: { params: { name: string } }) {
  if (!NAME_RX.test(params.name)) notFound();
  const player = await listedPlayer(params.name.toLowerCase());
  if (!player) notFound();
  const onHost = isRaidmimicHost(headers().get('host'));
  const line = [player.class, player.race].filter(Boolean).join(' · ');
  return (
    <HostFrame onHost={onHost}>
      <div className="mx-auto max-w-3xl px-1 py-2 pb-12">
        <p className="m-0 text-xs uppercase tracking-widest text-orange">[beta]</p>
        <div className={`${CARD} mt-2`}>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="m-0 text-2xl text-gold">{player.name}</h1>
            {player.main && <span className={TAG}>Main</span>}
          </div>
          <p className="mb-0 mt-1 text-sm text-text">{line || <span className="text-dim">Listed. Class and race are not shown.</span>}</p>
          <p className="mb-0 mt-1 text-xs text-dim">Project Quarm</p>
        </div>

        {player.group && (
          <section aria-label="Listed together" className="mt-6">
            <h2 className="text-lg text-text">Listed together</h2>
            <ul className={`${CARD} mt-2 list-none space-y-1 p-3`}>
              {player.group.members.map(m => {
                const here = m.name === player.name;
                const sub = [m.class, m.race].filter(Boolean).join(' · ');
                return (
                  <li key={m.name} className="m-0 flex min-h-11 flex-wrap items-baseline gap-x-3 gap-y-1">
                    {here
                      ? <span aria-current="page" className="text-base text-text">{m.name}</span>
                      : <Link href={`/players/${m.name}`} className="text-base text-blue">{m.name}</Link>}
                    {m.main && <span className={TAG}>Main</span>}
                    {sub && <span className="text-sm text-dim">{sub}</span>}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <p className="mt-6 text-xs text-dim">
          Listed by its owner. <Link href="/players" className="text-blue">Look up another name</Link>, or{' '}
          <Link href="/characters" className="text-blue">list your own characters</Link>.
        </p>
      </div>
    </HostFrame>
  );
}
