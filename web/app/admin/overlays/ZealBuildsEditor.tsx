'use client';

import { useState } from 'react';
import type { ZealBuild } from './zealBuilds';

type Row = { id: string; label: string; repo: string; tag: string; prefix: string; note: string; hidden: boolean };

const blank = (): Row => ({ id: '', label: '', repo: '', tag: '', prefix: '', note: '', hidden: false });
const MAX = 8;

const input = 'w-full bg-bg border border-border rounded px-2 py-1.5 text-sm text-text';

export default function ZealBuildsEditor({
  initial,
  action,
}: {
  initial: ZealBuild[];
  action: (formData: FormData) => void | Promise<void>;
}) {
  const [rows, setRows] = useState<Row[]>(
    initial.map(b => ({ id: b.id, label: b.label, repo: b.repo, tag: b.tag, prefix: b.prefix ?? '', note: b.note ?? '', hidden: !!b.hidden })),
  );
  const set = (i: number, patch: Partial<Row>) => setRows(rs => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="builds" value={JSON.stringify(rows)} />
      {rows.length === 0 && (
        <p className="text-sm text-dim">No guild builds. Settings shows only Stable and Beta.</p>
      )}
      {rows.map((r, i) => (
        <div key={i} className="border border-border rounded p-3 space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-xs text-dim">Id
              <input className={input} value={r.id} maxLength={24} onChange={e => set(i, { id: e.target.value })} />
            </label>
            <label className="block text-xs text-dim">Label
              <input className={input} value={r.label} maxLength={120} onChange={e => set(i, { label: e.target.value })} />
            </label>
            <label className="block text-xs text-dim">Repo (owner/name)
              <input className={input} value={r.repo} maxLength={165} onChange={e => set(i, { repo: e.target.value })} />
            </label>
            <label className="block text-xs text-dim">Release tag
              <input className={input} value={r.tag} maxLength={80} onChange={e => set(i, { tag: e.target.value })} />
            </label>
            <label className="block text-xs text-dim">Prefix (optional)
              <input className={input} value={r.prefix} maxLength={16} onChange={e => set(i, { prefix: e.target.value })} />
            </label>
            <label className="block text-xs text-dim">Note (optional)
              <input className={input} value={r.note} maxLength={220} onChange={e => set(i, { note: e.target.value })} />
            </label>
          </div>
          <div className="flex items-center justify-between">
            <label className="inline-flex items-center gap-1.5 text-xs text-dim cursor-pointer">
              <input type="checkbox" className="accent-orange" checked={r.hidden} onChange={e => set(i, { hidden: e.target.checked })} />
              Hidden
            </label>
            <button
              type="button"
              aria-label={`Remove build ${i + 1}`}
              onClick={() => setRows(rs => rs.filter((_, j) => j !== i))}
              className="px-2 py-1 text-sm text-red hover:underline"
            >
              ✕
            </button>
          </div>
        </div>
      ))}
      <div className="flex items-center justify-between">
        <button
          type="button"
          disabled={rows.length >= MAX}
          onClick={() => setRows(rs => [...rs, blank()])}
          className="px-3 py-1.5 border border-border rounded text-sm text-text hover:bg-bg disabled:opacity-50"
        >
          Add build
        </button>
        <button type="submit" className="px-4 py-2 bg-orange/80 hover:bg-orange text-bg rounded text-sm font-semibold">
          Save Zeal builds
        </button>
      </div>
    </form>
  );
}
