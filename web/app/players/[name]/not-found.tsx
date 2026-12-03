// The one 404 for /players/<name>: an unlisted name, an unknown name and a malformed name all land here, with the same words,
// so the page cannot be used to learn whether a character exists.
import { headers } from 'next/headers';
import { isRaidmimicHost } from '@/lib/raidmimicHost';
import HostFrame from '@/components/RaidmimicFrame';
import SearchBox from '../SearchBox';

export default function PlayerNotFound() {
  const onHost = isRaidmimicHost(headers().get('host'));
  return (
    <HostFrame onHost={onHost}>
      <div className="mx-auto max-w-3xl px-1 py-2 pb-12">
        <h1 className="text-2xl text-gold">Not in the directory</h1>
        <p className="mt-1 text-sm text-dim">No listed character has that name. Check the spelling, or its owner has not listed it.</p>
        <div className="mt-4"><SearchBox /></div>
      </div>
    </HostFrame>
  );
}
