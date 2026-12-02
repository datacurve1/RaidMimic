// Guild Zeal builds: the list an officer edits on /admin/overlays and Mimic reads through the bot
// (overlay_tuning.zeal_builds). The rules mirror Mimic's cleanGuildBuilds (apps/mimic/zealUpdater.js), except that
// here a bad entry is REJECTED with a message, where Mimic quietly drops it.

export type ZealBuild = {
  id: string;
  label: string;
  repo: string;
  tag: string;
  prefix?: string;
  note?: string;
  hidden?: boolean;
};

export const ZEAL_BUILDS_MAX = 8;

const ID_RE = /^[A-Za-z0-9_-]{1,24}$/;
const REPO_RE = /^[A-Za-z0-9_.-]{1,64}\/[A-Za-z0-9_.-]{1,100}$/;
const TAG_RE = /^[A-Za-z0-9._-]{1,80}$/;

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export function cleanZealBuilds(list: unknown): { builds: ZealBuild[]; errors: string[] } {
  const errors: string[] = [];
  const builds: ZealBuild[] = [];
  if (!Array.isArray(list)) return { builds, errors: ['The builds list is not a list.'] };
  if (list.length > ZEAL_BUILDS_MAX) {
    errors.push(`At most ${ZEAL_BUILDS_MAX} builds (got ${list.length}).`);
  }
  const seen = new Set<string>();
  list.slice(0, ZEAL_BUILDS_MAX).forEach((raw, i) => {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const n = `Build ${i + 1}`;
    const id = str(r.id);
    const repo = str(r.repo);
    const tag = str(r.tag);
    let ok = true;
    if (!ID_RE.test(id)) { errors.push(`${n}: id must be 1-24 letters, digits, - or _.`); ok = false; }
    else if (seen.has(id)) { errors.push(`${n}: id "${id}" is used twice.`); ok = false; }
    else seen.add(id);
    if (!REPO_RE.test(repo)) { errors.push(`${n}: repo must look like owner/name.`); ok = false; }
    if (!TAG_RE.test(tag)) { errors.push(`${n}: release tag may use letters, digits, . _ - only (max 80).`); ok = false; }
    const label = str(r.label).slice(0, 120) || repo;
    const prefix = str(r.prefix).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16);
    const note = str(r.note).slice(0, 220);
    if (!ok) return;
    const b: ZealBuild = { id, label, repo, tag };
    if (prefix) b.prefix = prefix;
    if (note) b.note = note;
    if (r.hidden === true) b.hidden = true;
    builds.push(b);
  });
  return { builds, errors };
}
