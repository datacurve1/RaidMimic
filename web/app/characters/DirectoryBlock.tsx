'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveDirectory, removeAllListings } from './directoryActions';
import { EQ_CLASSES, EQ_RACES } from '@/lib/characterClass';
import type { Candidate } from '@/lib/playerDirectoryOwned';

// The player directory opt-in: off by default. Each character is listed only when its owner ticks it; class and race are
// shown only when ticked; characters can be shown together with one main the owner confirms, or each on its own.
// Everything shown back is plain text, and the server action re-checks every name against the signed-in player.
const SELECT = 'min-h-11 rounded border border-border bg-bg px-2 text-sm text-text focus:outline-none focus:ring-2 focus:ring-blue';
const CHECK = 'h-5 w-5 shrink-0 accent-blue';
const BTN = 'inline-flex min-h-11 items-center justify-center rounded border border-border bg-bg px-4 text-sm text-text hover:border-blue focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50';

export default function DirectoryBlock({ initial, together: t0, main: m0, suggestedMain }: {
  initial: Candidate[]; together: boolean; main: string | null; suggestedMain: string | null;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [rows, setRows] = useState<Candidate[]>(initial);
  const [together, setTogether] = useState(t0);
  const [main, setMain] = useState<string | null>(m0);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const listed = rows.filter(r => r.listed);
  const patch = (name: string, p: Partial<Candidate>) => setRows(rs => rs.map(r => (r.name === name ? { ...r, ...p } : r)));
  // The main must be one of the listed characters: the known main when it is among them, else the first.
  const mainOf = (list: Candidate[]) => (main && list.some(r => r.name === main) ? main : list.find(r => r.name === suggestedMain)?.name ?? list[0]?.name ?? null);

  function setAll(on: boolean) {
    setRows(rs => rs.map(r => ({ ...r, listed: on })));
    setNote(null);
  }
  function save() {
    const list = rows.filter(r => r.listed);
    const chosen = together ? mainOf(list) : null;
    start(async () => {
      const r = await saveDirectory({
        entries: rows.map(c => ({ name: c.name, listed: c.listed, showClass: c.showClass, class: c.class || null, showRace: c.showRace, race: c.race || null })),
        together, main: chosen,
      });
      setNote({ ok: r.ok, text: r.ok ? 'Saved. Your changes are live now.' : r.error ?? 'Could not save.' });
      if (r.ok) router.refresh();
    });
  }
  function removeAll() {
    start(async () => {
      const r = await removeAllListings();
      if (r.ok) { setRows(rs => rs.map(c => ({ ...c, listed: false }))); setTogether(false); setMain(null); }
      setNote({ ok: r.ok, text: r.ok ? 'All your characters are out of the directory.' : r.error ?? 'Could not remove them.' });
      if (r.ok) router.refresh();
    });
  }

  const current = together ? mainOf(listed) : null;
  return (
    <div className="rounded-lg border border-border bg-panel p-4">
      <p className="m-0 text-sm text-dim">
        Off by default. A character you list can be looked up by its exact name on the website, in Mimic&apos;s /who overlay and by bots.
        Nobody sees your Discord name or which account you are.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={BTN} disabled={busy} onClick={() => setAll(true)}>List all</button>
        <button type="button" className={BTN} disabled={busy} onClick={removeAll}>Remove all</button>
      </div>

      <ul className="m-0 mt-3 list-none space-y-2 p-0">
        {rows.map(r => (
          <li key={r.name} className="rounded border border-border bg-bg p-3">
            <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <input type="checkbox" className={CHECK} checked={r.listed} onChange={e => patch(r.name, { listed: e.target.checked })} />
              <span className="text-base text-text">{r.name}</span>
              <span className="text-xs text-dim">{r.listed ? 'Listed' : 'Not listed'}</span>
            </label>
            {r.listed && (
              <div className="mt-1 flex flex-wrap items-center gap-x-6 gap-y-2 pl-8">
                <span className="flex flex-wrap items-center gap-2">
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-text">
                    <input type="checkbox" className={CHECK} checked={r.showClass}
                      onChange={e => patch(r.name, { showClass: e.target.checked, class: e.target.checked && !r.class ? r.guessClass : r.class })} />
                    Show class
                  </label>
                  {r.showClass && (
                    <select aria-label={`${r.name} class`} className={SELECT} value={r.class} onChange={e => patch(r.name, { class: e.target.value })}>
                      <option value="">Pick…</option>
                      {EQ_CLASSES.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                  )}
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-text">
                    <input type="checkbox" className={CHECK} checked={r.showRace}
                      onChange={e => patch(r.name, { showRace: e.target.checked, race: e.target.checked && !r.race ? r.guessRace : r.race })} />
                    Show race
                  </label>
                  {r.showRace && (
                    <select aria-label={`${r.name} race`} className={SELECT} value={r.race} onChange={e => patch(r.name, { race: e.target.value })}>
                      <option value="">Pick…</option>
                      {EQ_RACES.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                  )}
                </span>
              </div>
            )}
          </li>
        ))}
      </ul>

      <div className="mt-4 border-t border-border pt-3">
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-text">
          <input type="checkbox" className={CHECK} checked={together} disabled={listed.length < 2} onChange={e => setTogether(e.target.checked)} />
          Show my listed characters together, with one main
        </label>
        <p className="m-0 pl-8 text-xs text-dim">
          {listed.length < 2 ? 'List at least two characters to use this. ' : ''}
          Off: each listed character stands alone and is linked to nothing.
        </p>
        {together && listed.length >= 2 && (
          <fieldset className="m-0 mt-2 border-0 p-0 pl-8">
            <legend className="text-sm text-text">Which one is your main?</legend>
            {listed.map(r => (
              <label key={r.name} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-text">
                <input type="radio" name="dir-main" className={CHECK} checked={current === r.name} onChange={() => setMain(r.name)} />
                {r.name}
              </label>
            ))}
          </fieldset>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" onClick={save} disabled={busy}
          className="inline-flex min-h-11 items-center justify-center rounded bg-blue px-5 text-sm font-medium text-bg hover:opacity-90 focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50">
          {busy ? 'Saving…' : 'Save'}
        </button>
        <span role="status" aria-live="polite" className={`text-sm ${note ? (note.ok ? 'text-green' : 'text-red') : 'text-dim'}`}>{note?.text}</span>
      </div>
    </div>
  );
}
