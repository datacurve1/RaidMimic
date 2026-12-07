'use client';
// The Rathe Council, one row per spawn id (the guild lead, 2026-12-06: "capture these live to an artifact at the top of the
// poe B"). Every raider's Mimic posts what it learns (which clock point a councilman spawned on, mez or no mez, its tag, its
// ten-minute mez run) and the bot keeps it; this reads it back. Server render first, then a fetch every 10 s while the tab is
// visible, and a one-second tick for the countdowns and "last seen". `sample` shows a fixed set and never fetches.
import { useEffect, useRef, useState } from 'react';
import { RING_TTL_MS, RING_ZONE, agoText, clockText, isMezzed, mezLeftSeconds, type RingRow } from '@/lib/ringMarks';

const REFRESH_MS = 10 * 1000;

type Props = { initialRows: RingRow[]; initialOk: boolean; serverNow: number; sample?: boolean };

export default function RatheCouncilPanel({ initialRows, initialOk, serverNow, sample = false }: Props) {
  const [rows, setRows] = useState<RingRow[]>(initialRows);
  const [ok, setOk] = useState(initialOk);
  // The clock the rows are read against: the server's at first (so the first paint matches the server render), then this
  // browser's, shifted by how far it was from the server's when the rows arrived.
  const [now, setNow] = useState(serverNow);
  const skew = useRef(0);

  useEffect(() => {
    skew.current = serverNow - Date.now();
    setNow(Date.now() + skew.current);
    const tick = setInterval(() => setNow(Date.now() + skew.current), 1000);
    return () => clearInterval(tick);
  }, [serverNow]);

  useEffect(() => {
    if (sample) return;
    let stop = false;
    const pull = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch(`/api/raid/ring-marks?zone=${RING_ZONE}`, { cache: 'no-store' });
        if (!r.ok) throw new Error(String(r.status));
        const j = await r.json() as { ok: boolean; now: number; rows: RingRow[] };
        if (stop) return;
        if (j.ok) { setRows(j.rows); skew.current = j.now - Date.now(); }
        setOk(j.ok);
      } catch { if (!stop) setOk(false); }
    };
    const t = setInterval(pull, REFRESH_MS);
    const vis = () => { if (!document.hidden) void pull(); };
    document.addEventListener('visibilitychange', vis);
    return () => { stop = true; clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, [sample]);

  return (
    <section className="mt-3 rounded-lg border border-border bg-panel p-3" aria-label="Rathe Council spawn IDs">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-sm font-semibold text-gold">Rathe Council — spawn IDs</h2>
        <span className="text-xs text-dim">{sample ? 'Sample data' : 'Shared by every raider\'s Mimic · updates every 10 s'}</span>
        {!ok && !sample && <span className="text-xs text-orange">Could not refresh; showing the last answer.</span>}
      </div>
      {rows.length === 0 ? (
        <p className="mt-2 text-xs text-dim">No councilmen recorded in the last {RING_TTL_MS / 3600000} hours.</p>
      ) : (
        <ul className="mt-2 divide-y divide-border">
          {rows.map(r => <Row key={r.id} r={r} now={now} />)}
        </ul>
      )}
      <p className="mt-2 text-xs text-dim">Clock: 12 is north, counting clockwise, where the councilman spawned.</p>
    </section>
  );
}

function Row({ r, now }: { r: RingRow; now: number }) {
  const left = mezLeftSeconds(r, now);
  const mezzed = isMezzed(r, now);
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 py-1.5 text-sm">
      <span className="min-w-[5.5rem] font-mono tabular-nums text-text">{r.clock != null ? `${r.clock} o'clock` : 'No clock'}</span>
      <span className="min-w-[3.5rem] font-mono tabular-nums text-xs text-dim">ID {r.id}</span>
      <span className={`min-w-[4rem] text-xs font-semibold ${r.mez === true ? 'text-green' : r.mez === false ? 'text-red' : 'text-dim'}`}>
        {r.mez === true ? 'MEZ OK' : r.mez === false ? 'NO MEZ' : 'Unknown'}
      </span>
      <span className="min-w-[6rem] flex-1 truncate text-xs text-text">{r.tag ?? <span className="text-dim">no tag</span>}</span>
      <span className="min-w-[6.5rem] font-mono tabular-nums text-xs">
        {mezzed && left != null
          ? (left > 0 ? <span className={left <= 60 ? 'text-orange' : 'text-gold'}>Mezzed {clockText(left)}</span> : <span className="text-red">Wipe due</span>)
          : r.mez === false ? null : <span className="text-dim">Not mezzed</span>}
      </span>
      <span className="ml-auto text-xs tabular-nums text-dim">{agoText(now - r.seen_at)}</span>
    </li>
  );
}
