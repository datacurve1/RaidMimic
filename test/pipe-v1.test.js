// test/pipe-v1.test.js — the raid-pipe/1 contract (docs/DESIGN-raid-pipe-v1.md): a third-party client's fights in and
// merged fights out, on a member session of the home guild.
//
//   1. utils/pipeV1.js, pure: every limit is tested on BOTH sides of its edge (a cap tested only with a small corpus
//      passes whether the cap exists or not), and the give-to-get maths including grace and present = 0.
//   2. the auth allowlists, through the real utils/mimicLink.js requireAgentAuth over a fake store: a guest and a hub or
//      player session are refused (403) before any handler runs; a member passes.
//   3. the handlers in index.js, sliced out (the `raid-pipe/1` block) and run with stubs: kill switch, scope, body cap,
//      boss mapping, idempotency inputs, the read gate, privacy of the answer, and no console.warn on an expected refusal.
//   4. the budgets, through the real _overBudget.
// Text assertions run on comment-stripped source.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRequire } from 'node:module';
import { Readable } from 'node:stream';
import { BOT_INDEX, readSource, sliceBlock, stripJs } from './_source-slice.js';

const nodeRequire = createRequire(BOT_INDEX);
const pipeV1 = nodeRequire('./utils/pipeV1');
const mimicLink = nodeRequire('./utils/mimicLink');
const supabase = nodeRequire('./utils/supabase');
const crypto = nodeRequire('node:crypto');
const { validateFightsBody, buildParsed, contributionVerdict, pipeConfig, LIMITS } = pipeV1;

const NOW = Date.UTC(2026, 10, 29, 12, 0, 0);
const iso = (ms) => new Date(ms).toISOString();
const DAY = 86400000;

// base-26 letters, so a generated name passes the name rule
const nm = (i, pre = 'Pl') => { let s = ''; let n = i; do { s = String.fromCharCode(97 + (n % 26)) + s; n = Math.floor(n / 26); } while (n > 0); return pre + s; };
const combatant = (over = {}) => ({ name: 'Aldenmar', is_pet: false, owner: null, class: 'Wizard', damage: 1000, hits: 10, max_hit: 300, ...over });
const fight = (over = {}) => ({
  client_fight_id: 'f-1', zone_short: 'tacvi', target: 'Lady Vox',
  started_at: iso(NOW - 3600_000), ended_at: iso(NOW - 3600_000 + 120_000), killed: true,
  combatants: [combatant()], healers: [{ name: 'Brackwyn', healing: 500 }], ...over,
});
const body = (over = {}) => ({
  schema: 'raid-pipe.fights/1', client: { name: 'some-client', version: '1.2.3' },
  uploader_character: 'Aldenmar', fights: [fight()], ...over,
});
const withDuration = (sec) => fight({ ended_at: iso(NOW - 3600_000 + sec * 1000) });
const reason = (f) => validateFightsBody(body({ fights: [f] }), NOW).fights[0];

// ── 1. validation ─────────────────────────────────────────────────────────────
describe('validateFightsBody: the envelope', () => {
  it('accepts the documented body and normalises it', () => {
    const v = validateFightsBody(body(), NOW);
    expect(v.ok).toBe(true);
    expect(v.client).toEqual({ name: 'some-client', version: '1.2.3' });
    expect(v.uploader_character).toBe('Aldenmar');
    expect(v.fights[0]).toMatchObject({ ok: true, client_fight_id: 'f-1' });
    expect(v.fights[0].fight).toMatchObject({ target: 'Lady Vox', zone_short: 'tacvi', duration: 120, killed: true });
  });
  it('rejects an unknown schema with 400 bad_schema, and a non-object body', () => {
    expect(validateFightsBody(body({ schema: 'raid-pipe.fights/2' }), NOW)).toMatchObject({ ok: false, error: { status: 400, code: 'bad_schema' } });
    expect(validateFightsBody(body({ schema: undefined }), NOW).error.code).toBe('bad_schema');
    for (const b of [null, [], 'x', 5]) expect(validateFightsBody(b, NOW)).toMatchObject({ ok: false, error: { status: 400, code: 'bad_body' } });
  });
  it('rejects an unknown top-level key, naming it', () => {
    expect(validateFightsBody(body({ extra: 1 }), NOW)).toMatchObject({ ok: false, error: { status: 400, code: 'unknown_key', detail: 'extra' } });
  });
  it('client name 1-40 of [A-Za-z0-9._-], version 1-40', () => {
    const bad = (client) => validateFightsBody(body({ client }), NOW).error?.code;
    expect(validateFightsBody(body({ client: { name: 'a'.repeat(40), version: 'v'.repeat(40) } }), NOW).ok).toBe(true);
    expect(bad({ name: 'a'.repeat(41), version: '1' })).toBe('bad_client');
    expect(bad({ name: '', version: '1' })).toBe('bad_client');
    expect(bad({ name: 'has space', version: '1' })).toBe('bad_client');
    expect(bad({ name: 'ok', version: 'v'.repeat(41) })).toBe('bad_client');
    expect(bad({ name: 'ok', version: '' })).toBe('bad_client');
    expect(bad(null)).toBe('bad_client');
  });
  it('uploader_character is letters, 3-24', () => {
    const code = (u) => validateFightsBody(body({ uploader_character: u }), NOW).error?.code;
    expect(code('Abc')).toBeUndefined();
    expect(code('A'.repeat(24))).toBeUndefined();
    expect(code('Ab')).toBe('bad_uploader');
    expect(code('A'.repeat(25))).toBe('bad_uploader');
    expect(code('Ab3c')).toBe('bad_uploader');
    expect(code(undefined)).toBe('bad_uploader');
  });
  it('at most 25 fights, and at least one', () => {
    const many = (n) => Array.from({ length: n }, (_, i) => fight({ client_fight_id: 'f-' + i }));
    expect(validateFightsBody(body({ fights: many(25) }), NOW).ok).toBe(true);
    expect(validateFightsBody(body({ fights: many(26) }), NOW)).toMatchObject({ ok: false, error: { status: 400, code: 'too_many_fights' } });
    expect(validateFightsBody(body({ fights: [] }), NOW).error.code).toBe('bad_fights');
    expect(validateFightsBody(body({ fights: 'x' }), NOW).error.code).toBe('bad_fights');
  });
});

describe('validateFightsBody: one fight at a time', () => {
  it('a bad fight rejects only itself; the others stay ok', () => {
    const v = validateFightsBody(body({ fights: [fight({ client_fight_id: 'good' }), fight({ client_fight_id: 'bad', target: '' })] }), NOW);
    expect(v.ok).toBe(true);
    expect(v.fights.map(f => [f.client_fight_id, f.ok, f.reason])).toEqual([['good', true, undefined], ['bad', false, 'bad_target']]);
  });
  it('at most 120 combatants and 120 healers per fight', () => {
    const cs = (n) => Array.from({ length: n }, (_, i) => combatant({ name: nm(i) }));
    const hs = (n) => Array.from({ length: n }, (_, i) => ({ name: nm(i, 'He'), healing: 1 }));
    expect(reason(fight({ combatants: cs(120) })).ok).toBe(true);
    expect(reason(fight({ combatants: cs(121) }))).toMatchObject({ ok: false, reason: 'too_many_combatants' });
    expect(reason(fight({ healers: hs(120) })).ok).toBe(true);
    expect(reason(fight({ healers: hs(121) }))).toMatchObject({ ok: false, reason: 'too_many_healers' });
    expect(reason(fight({ combatants: [] })).reason).toBe('bad_combatants');
  });
  it('duration 5 to 1800 seconds, both ends inclusive', () => {
    expect(reason(withDuration(5)).ok).toBe(true);
    expect(reason(withDuration(4.9)).reason).toBe('bad_duration');
    expect(reason(withDuration(1800)).ok).toBe(true);
    expect(reason(withDuration(1801)).reason).toBe('bad_duration');
    expect(reason(withDuration(-30)).reason).toBe('bad_duration');
  });
  it('started_at within the last 30 days', () => {
    const at = (ms) => fight({ started_at: iso(ms), ended_at: iso(ms + 60_000) });
    expect(reason(at(NOW - 30 * DAY)).ok).toBe(true);
    expect(reason(at(NOW - 30 * DAY - 1)).reason).toBe('too_old');
  });
  it('started_at and ended_at no more than 5 minutes ahead', () => {
    const at = (s, e) => fight({ started_at: iso(s), ended_at: iso(e) });
    const edge = NOW + 5 * 60_000;
    expect(reason(at(edge - 10_000, edge)).ok).toBe(true);
    expect(reason(at(edge - 10_000, edge + 1)).reason).toBe('in_future');
    expect(reason(at(edge + 1, edge + 20_000)).reason).toBe('in_future');
  });
  it('rejects times that are not ISO, and a bad or missing clock', () => {
    expect(reason(fight({ started_at: 'yesterday' })).reason).toBe('bad_time');
    expect(reason(fight({ started_at: 1700000000000 })).reason).toBe('bad_time');
    expect(reason(fight({ ended_at: undefined })).reason).toBe('bad_time');
  });
  it('numbers are whole, finite and at most 2e9', () => {
    const dmg = (damage) => reason(fight({ combatants: [combatant({ damage })] }));
    expect(dmg(2e9).ok).toBe(true);
    expect(dmg(2e9 + 1).reason).toBe('bad_number');
    expect(dmg(-1).reason).toBe('bad_number');
    expect(dmg(1.5).reason).toBe('bad_number');
    expect(dmg('10').reason).toBe('bad_number');
    // JSON can carry an overflow: 1e999 parses to Infinity
    expect(dmg(JSON.parse('1e999')).reason).toBe('bad_number');
    expect(reason(fight({ combatants: [combatant({ hits: 2e9 + 1 })] })).reason).toBe('bad_number');
    expect(reason(fight({ combatants: [combatant({ max_hit: -1 })] })).reason).toBe('bad_number');
    expect(reason(fight({ healers: [{ name: 'Brackwyn', healing: 2e9 + 1 }] })).reason).toBe('bad_number');
    expect(reason(fight({ healers: [{ name: 'Brackwyn', healing: 2e9 }] })).ok).toBe(true);
  });
  it('client_fight_id is 1-64 of [A-Za-z0-9._:-]', () => {
    expect(reason(fight({ client_fight_id: 'a'.repeat(64) })).ok).toBe(true);
    expect(reason(fight({ client_fight_id: 'a'.repeat(65) })).reason).toBe('bad_fight_id');
    expect(reason(fight({ client_fight_id: '' })).reason).toBe('bad_fight_id');
    expect(reason(fight({ client_fight_id: 'has space' })).reason).toBe('bad_fight_id');
    expect(reason(fight({ client_fight_id: 'a:b.c_d-9' })).ok).toBe(true);
  });
  it('target is 1-64 characters with no control characters', () => {
    expect(reason(fight({ target: 'x'.repeat(64) })).ok).toBe(true);
    expect(reason(fight({ target: 'x'.repeat(65) })).reason).toBe('bad_target');
    expect(reason(fight({ target: 'a\nb' })).reason).toBe('bad_target');
    expect(reason(fight({ target: 5 })).reason).toBe('bad_target');
  });
  it('zone_short is a short token or null', () => {
    expect(reason(fight({ zone_short: null })).fight.zone_short).toBeNull();
    expect(reason(fight({ zone_short: 'a'.repeat(33) })).reason).toBe('bad_zone');
    expect(reason(fight({ zone_short: 'tac vi' })).reason).toBe('bad_zone');
  });
  it('combatant names are letters, space, apostrophe and backtick, 1-40; killed is a boolean or null', () => {
    const one = (c) => reason(fight({ combatants: [combatant(c)] }));
    expect(one({ name: 'Aldenmar`s warder', is_pet: true, owner: 'Aldenmar' }).ok).toBe(true);
    expect(one({ name: 'A'.repeat(40) }).ok).toBe(true);
    expect(one({ name: 'A'.repeat(41) }).reason).toBe('bad_combatant');
    expect(one({ name: 'Ald3nmar' }).reason).toBe('bad_combatant');
    expect(one({ name: '' }).reason).toBe('bad_combatant');
    expect(one({ is_pet: 'no' }).reason).toBe('bad_combatant');
    expect(one({ owner: 'Bad1' }).reason).toBe('bad_combatant');
    expect(one({ class: 'Wiz4rd' }).reason).toBe('bad_combatant');
    expect(reason(fight({ killed: 'yes' })).reason).toBe('bad_killed');
    expect(reason(fight({ killed: null })).fight.killed).toBeNull();
  });
  it('a duplicate fight id, a duplicate combatant and a fight with no damage are refused', () => {
    const v = validateFightsBody(body({ fights: [fight(), fight()] }), NOW);
    expect(v.fights.map(f => f.ok)).toEqual([true, false]);
    expect(v.fights[1].reason).toBe('duplicate_fight_id');
    expect(reason(fight({ combatants: [combatant(), combatant({ name: 'aldenmar' })] })).reason).toBe('duplicate_combatant');
    expect(reason(fight({ combatants: [combatant({ damage: 0 })] })).reason).toBe('no_damage');
  });
});

describe('buildParsed', () => {
  it('folds a pet into its owner, drops an ownerless pet, ranks by damage and carries the provenance', () => {
    const v = validateFightsBody(body({ fights: [fight({ combatants: [
      combatant({ name: 'Aldenmar', damage: 1000, hits: 10, max_hit: 300 }),
      combatant({ name: 'Aldenmar`s warder', is_pet: true, owner: 'Aldenmar', damage: 500, hits: 5, max_hit: 400 }),
      combatant({ name: 'Corvale', class: 'Rogue', damage: 2000, hits: 20, max_hit: 900 }),
      combatant({ name: 'a stray pet', is_pet: true, owner: null, damage: 9999 }),
    ] })] }), NOW);
    const p = buildParsed(v.fights[0].fight, v.client);
    expect(p.players.map(x => [x.name, x.damage, x.rank])).toEqual([['Corvale', 2000, 1], ['Aldenmar', 1500, 2]]);
    expect(p.players[1]).toMatchObject({ directDamage: 1000, petDamage: 500, hasPets: true, hits: 15, maxHit: 400, dps: 13, duration: 120 });
    expect(p.players[0].class).toBe('Rogue');
    expect(p).toMatchObject({ bossName: 'Lady Vox', duration: 120, totalDamage: 3500, source: 'pipe_v1', clientFightId: 'f-1', client: { name: 'some-client', version: '1.2.3' } });
    expect(p.healers).toEqual([{ name: 'Brackwyn', healed: 500 }]);
  });
});

describe('pipeConfig', () => {
  it('defaults, reads the tuning keys and clamps junk', () => {
    // Dark by default: off until flag_pipe_on = 1, and flag_pipe_off wins over it.
    expect(pipeConfig({})).toEqual({ off: true, windowDays: 14, graceDays: 7, min: 0.5 });
    expect(pipeConfig({ flag_pipe_on: 1 })).toEqual({ off: false, windowDays: 14, graceDays: 7, min: 0.5 });
    expect(pipeConfig({ flag_pipe_on: 1, flag_pipe_off: 1, pipe_window_days: '30', pipe_grace_days: 0, pipe_min_contribution: '0.8' }))
      .toEqual({ off: true, windowDays: 30, graceDays: 0, min: 0.8 });
    expect(pipeConfig({ flag_pipe_on: 1, flag_pipe_off: 0 }).off).toBe(false);
    expect(pipeConfig({ flag_pipe_on: 0 }).off).toBe(true);
    expect(pipeConfig({ pipe_window_days: 'abc', pipe_min_contribution: 7 })).toMatchObject({ windowDays: 14, min: 1 });
    expect(pipeConfig({ pipe_window_days: 9999 }).windowDays).toBe(90);
    expect(pipeConfig(null).windowDays).toBe(14);
  });
});

// ── the give-to-get maths ─────────────────────────────────────────────────────
describe('contributionVerdict', () => {
  const base = { now: NOW, min: 0.5, graceDays: 7, firstAt: iso(NOW - 30 * DAY) };
  it('ratio = contributed / present; at the minimum is allowed, just under is not', () => {
    expect(contributionVerdict({ ...base, present: 10, contributed: 5 })).toMatchObject({ ratio: 0.5, allowed: true, grace: false });
    expect(contributionVerdict({ ...base, present: 100, contributed: 49 })).toMatchObject({ allowed: false });
    expect(contributionVerdict({ ...base, present: 10, contributed: 0 })).toMatchObject({ ratio: 0, allowed: false });
    expect(contributionVerdict({ ...base, present: 3, contributed: 3 }).ratio).toBe(1);
  });
  it('present = 0 means ratio 1 and allowed', () => {
    expect(contributionVerdict({ ...base, present: 0, contributed: 0 })).toMatchObject({ ratio: 1, allowed: true });
  });
  it('honours the min it is given', () => {
    expect(contributionVerdict({ ...base, present: 10, contributed: 7, min: 0.8 }).allowed).toBe(false);
    expect(contributionVerdict({ ...base, present: 10, contributed: 8, min: 0.8 }).allowed).toBe(true);
    expect(contributionVerdict({ ...base, present: 10, contributed: 0, min: 0 }).allowed).toBe(true);
  });
  it('grace: no contribution yet, or a first one younger than graceDays, always allows', () => {
    expect(contributionVerdict({ ...base, present: 10, contributed: 0, firstAt: null })).toMatchObject({ grace: true, allowed: true });
    expect(contributionVerdict({ ...base, present: 10, contributed: 0, firstAt: undefined }).allowed).toBe(true);
    expect(contributionVerdict({ ...base, present: 10, contributed: 0, firstAt: iso(NOW - 7 * DAY + 1) })).toMatchObject({ grace: true, allowed: true });
  });
  it('grace ends exactly at graceDays, and graceDays 0 turns it off for anyone who has contributed', () => {
    expect(contributionVerdict({ ...base, present: 10, contributed: 0, firstAt: iso(NOW - 7 * DAY) })).toMatchObject({ grace: false, allowed: false });
    expect(contributionVerdict({ ...base, present: 10, contributed: 0, firstAt: iso(NOW - 1000), graceDays: 0 }).allowed).toBe(false);
    expect(contributionVerdict({ ...base, present: 10, contributed: 0, firstAt: 'not a date' }).grace).toBe(true);
  });
  it('never reports more contributed than present', () => {
    expect(contributionVerdict({ ...base, present: 4, contributed: 9 }).ratio).toBe(1);
  });
});

// ── 2. the allowlists, through the real requireAgentAuth ─────────────────────
describe('requireAgentAuth and the pipe routes', () => {
  const MEMBER = '111111111111111111';
  const HUB_ID = '210000000000000001';
  const HUB = 'ironhide';
  const freshToken = () => 'wpms_' + crypto.randomBytes(32).toString('hex');
  const ROUTES = [['POST', '/api/agent/pipe/v1/fights'], ['GET', '/api/agent/pipe/v1/fights?since=2026-11-01T00:00:00Z&limit=5']];
  let sessionRow, saved;
  beforeEach(() => {
    saved = {};
    for (const k of ['isEnabled', 'select', 'update']) saved[k] = supabase[k];
    supabase.isEnabled = () => true;
    supabase.update = async () => [];
    vi.spyOn(console, 'log').mockImplementation(() => {});
    supabase.select = async (table) => {
      if (table === 'mimic_sessions') return [sessionRow];
      if (table === 'hub_guilds') return [{ guild_id: HUB, suspended_at: null, plan: 'managed' }];
      if (table === 'hub_players') return [{ discord_id: HUB_ID, player_id: 'p-1', display_name: 'Aldenmar', deleted_at: null }];
      if (table === 'hub_memberships') return [{ guild_id: HUB, player_id: 'p-1', role: 'owner', left_at: null }];
      if (table === 'wolfpack_members') return [{ nickname: 'Aldenmar', role_names: [] }];
      return [];
    };
  });
  afterEach(() => { for (const k of Object.keys(saved)) supabase[k] = saved[k]; vi.restoreAllMocks(); });
  function call(method, url) {
    const req = { method, url, headers: { authorization: `Bearer ${freshToken()}` }, socket: { remoteAddress: '203.0.113.9' } };
    const res = { status: null, body: null, writeHead(s) { this.status = s; }, end(b) { this.body = b; } };
    return mimicLink.requireAgentAuth(req, res).then((identity) => ({ identity, res, body: res.body ? JSON.parse(res.body) : null }));
  }

  it('a home-guild member session is let through on both routes', async () => {
    sessionRow = { user_id: null, discord_id: MEMBER, revoked_at: null };
    for (const [m, u] of ROUTES) {
      const r = await call(m, u);
      expect(r.res.status, `${m} ${u}`).toBeNull();
      expect(r.identity).toMatchObject({ discord_id: MEMBER });
      expect(r.identity.hub_guild).toBeUndefined();
    }
  });
  it('a guest session gets 403 on both routes: the routes are on no guest list', async () => {
    sessionRow = {
      user_id: null, discord_id: 'guest:7b2f0c1e-0000-4000-8000-000000000001', revoked_at: null,
      scope: 'guest', guest_label: 'Brackwyn of Another Guild', expires_at: new Date(Date.now() + 3600_000).toISOString(),
    };
    for (const [m, u] of ROUTES) {
      const r = await call(m, u);
      expect(r.identity).toBeNull();
      expect(r.res.status).toBe(403);
      expect(r.body.error).toBe('guest_scope');
    }
  });
  it('a hub-guild session (even on the paid plan) gets 403 pipe_scope', async () => {
    sessionRow = { user_id: 'u-1', discord_id: HUB_ID, revoked_at: null, guild_id: HUB };
    for (const [m, u] of ROUTES) {
      const r = await call(m, u);
      expect(r.identity).toBeNull();
      expect(r.res.status).toBe(403);
      expect(r.body).toEqual({ error: 'pipe_scope' });
    }
  });
  it('a player session (no guild) gets 403 pipe_scope', async () => {
    sessionRow = { user_id: 'u-1', discord_id: HUB_ID, revoked_at: null, guild_id: '~player', scope: 'player' };
    for (const [m, u] of ROUTES) {
      const r = await call(m, u);
      expect(r.identity).toBeNull();
      expect(r.res.status).toBe(403);
      expect(r.body).toEqual({ error: 'pipe_scope' });
    }
  });
  it('the routes are in no guest or hub allowlist, so nothing else widens them', () => {
    const all = [...mimicLink.GUEST_ALLOWED_ROUTES, ...mimicLink.PAID_HUB_ROUTES, ...mimicLink.FREE_ROUTES];
    for (const [m, p] of mimicLink.PIPE_ROUTES) expect(all.some(([am, ap]) => am === m && ap === p)).toBe(false);
    expect(mimicLink.PIPE_ROUTES).toHaveLength(2);
    expect(mimicLink.pipeRouteMatch('GET', '/api/agent/pipe/v1/fights?x=1')).toBe(true);
    expect(mimicLink.pipeRouteMatch('DELETE', '/api/agent/pipe/v1/fights')).toBe(false);
    expect(mimicLink.pipeRouteMatch('POST', '/api/agent/pipe/v1/fights2')).toBe(false);
  });
});

// ── 3. the handlers, sliced out of index.js ──────────────────────────────────
const SRC = readSource(BOT_INDEX);
const BLOCK = sliceBlock(SRC, '// ── raid-pipe/1 ──', '// ── end raid-pipe/1 ──');

function build(deps) {
  const names = Object.keys(deps);
  // eslint-disable-next-line no-new-func
  return new Function('deps', `const { ${names.join(', ')} } = deps;\n${BLOCK}\nreturn { _pipeFront, _handlePipeFightsPost, _handlePipeFightsGet };`)(deps);
}
const mockRes = () => ({
  status: null, headers: null, body: null,
  writeHead(s, h) { this.status = s; this.headers = h || {}; },
  end(b) { this.body = b; },
  json() { return this.body ? JSON.parse(this.body) : null; },
});
const postReq = (payload, extra = {}) => {
  const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const r = Readable.from([Buffer.from(text)]);
  r.method = 'POST'; r.url = '/api/agent/pipe/v1/fights'; r.headers = { authorization: 'Bearer x', ...extra };
  return r;
};
const getReq = (qs = '') => ({ method: 'GET', url: '/api/agent/pipe/v1/fights' + qs, headers: { host: 'bot', authorization: 'Bearer x' } });

// A home-guild member identity as requireAgentAuth builds it: no `scope` key at all.
const ME = { discord_id: '111111111111111111' };

function harness(over = {}) {
  const calls = { recordParse: [], resolve: [], auth: 0, budget: [] };
  const fakeSb = {
    isEnabled: () => true, guildId: () => 'wolfpack',
    select: async () => [],
    recordParse: vi.fn(async (a) => { calls.recordParse.push(a); return { encounterId: 'enc-1', contributionId: 'con-1', npcId: 7 }; }),
    ...(over.sb || {}),
  };
  const deps = {
    pipeV1,
    mimicLink: { requireAgentAuth: async (req, res) => { calls.auth++; if (over.identity === null) { res.writeHead(403, {}); res.end('{"error":"x"}'); return null; } return over.identity || ME; } },
    guildScoped: { forIdentity: () => null },
    _overlayTuningMap: async () => ({ flag_pipe_on: 1, ...(over.tune || {}) }),   // switched on, as a test of the live routes
    _overBudget: async (kind) => { calls.budget.push(kind); return false; },
    _characterOwnerDiscordId: async () => (over.ownerLookupFails ? undefined : over.ownerLookup === undefined ? ME.discord_id : over.ownerLookup),
    _callerMayActAs: async () => (over.mayActAs === undefined ? true : over.mayActAs),
    _trackUncuratedMobs: async () => true,
    _resolveBossForPersist: async (name, matchedId, sb, opts) => { calls.resolve.push({ name, matchedId, opts }); return over.resolved === undefined ? { internalId: 'lady_vox', registered: false } : over.resolved; },
    getBosses: () => [],
    _householdDiscordIds: async () => new Set([ME.discord_id]),
    _CHAR_NAME_RX: /^[A-Za-z]{2,24}$/,
    require: (p) => {
      if (p === './utils/supabase') return fakeSb;
      if (p === './commands/parse') return { findBossFromName: (n) => (/vox/i.test(n) ? { id: 'lady_vox' } : null) };
      throw new Error('unexpected require ' + p);
    },
  };
  return { ...build(deps), calls, fakeSb };
}

describe('POST handler', () => {
  let warn, err;
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    err = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('records a fight as pipe_v1 under the uploader character and the session account', async () => {
    const h = harness();
    const res = mockRes();
    await h._handlePipeFightsPost(postReq(body({ fights: [fight({ started_at: iso(Date.now() - 3600_000), ended_at: iso(Date.now() - 3600_000 + 120_000) })] })), res);
    expect(res.status).toBe(200);
    expect(res.json()).toEqual({ accepted: [{ client_fight_id: 'f-1', status: 'merged', encounter_id: 'enc-1' }] });
    const a = h.calls.recordParse[0];
    expect(a).toMatchObject({
      source: 'pipe_v1', contributorCharacter: 'Aldenmar', uploadedByDiscordId: ME.discord_id,
      bossInternalId: 'lady_vox', zoneShort: 'tacvi', agentVersion: null,
    });
    expect(a.parsed).toMatchObject({ source: 'pipe_v1', clientFightId: 'f-1', client: { name: 'some-client', version: '1.2.3' } });
    expect(warn).not.toHaveBeenCalled();
    expect(err).not.toHaveBeenCalled();
  });
  it('maps the boss through the agent upload\'s resolver and never lets the client register a new boss row', async () => {
    const h = harness();
    await h._handlePipeFightsPost(postReq(body({ fights: [fight({ started_at: iso(Date.now() - 3600_000), ended_at: iso(Date.now() - 3500_000) })] })), mockRes());
    expect(h.calls.resolve[0]).toMatchObject({ name: 'Lady Vox', matchedId: 'lady_vox', opts: { registerNew: false } });
  });
  it('an unmapped boss is unknown_boss, not an error', async () => {
    const h = harness({ resolved: null });
    const res = mockRes();
    await h._handlePipeFightsPost(postReq(body({ fights: [fight({ target: 'A Mystery', started_at: iso(Date.now() - 3600_000), ended_at: iso(Date.now() - 3500_000) })] })), res);
    expect(res.status).toBe(200);
    expect(res.json().accepted[0]).toEqual({ client_fight_id: 'f-1', status: 'unknown_boss', encounter_id: null, reason: 'no_match' });
    expect(h.fakeSb.recordParse).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });
  it('an invalid fight is rejected with its reason while a good one in the same body is recorded', async () => {
    const h = harness();
    const res = mockRes();
    const t = Date.now() - 3600_000;
    await h._handlePipeFightsPost(postReq(body({ fights: [
      fight({ client_fight_id: 'ok', started_at: iso(t), ended_at: iso(t + 60_000) }),
      fight({ client_fight_id: 'old', started_at: iso(Date.now() - 40 * DAY), ended_at: iso(Date.now() - 40 * DAY + 60_000) }),
    ] })), res);
    expect(res.json().accepted.map(a => [a.client_fight_id, a.status, a.reason])).toEqual([['ok', 'merged', undefined], ['old', 'rejected', 'too_old']]);
    expect(h.fakeSb.recordParse).toHaveBeenCalledTimes(1);
  });
  it('resending the same fight hands recordParse the same dedup key: encounter inputs, source and uploader character', async () => {
    const h = harness();
    const t = Date.now() - 3600_000;
    const b = body({ fights: [fight({ started_at: iso(t), ended_at: iso(t + 60_000) })] });
    await h._handlePipeFightsPost(postReq(b), mockRes());
    await h._handlePipeFightsPost(postReq(b), mockRes());
    const [one, two] = h.calls.recordParse;
    for (const k of ['bossInternalId', 'timestampMs', 'source', 'contributorCharacter', 'uploadedByDiscordId']) expect(two[k]).toEqual(one[k]);
    expect(two.parsed.duration).toBe(one.parsed.duration);
  });
  it('413 over 256 KB (declared and streamed), 400 on bad JSON, 400 on a bad envelope', async () => {
    expect(LIMITS.maxBodyBytes).toBe(262144);   // the documented 256 KB, not read back from the code under test
    const h = harness();
    let res = mockRes();
    await h._handlePipeFightsPost(postReq('{}', { 'content-length': String(LIMITS.maxBodyBytes + 1) }), res);
    expect(res.status).toBe(413);
    res = mockRes();
    await h._handlePipeFightsPost(postReq('x'.repeat(LIMITS.maxBodyBytes + 1)), res);
    expect(res.status).toBe(413);
    res = mockRes();
    await h._handlePipeFightsPost(postReq('x'.repeat(LIMITS.maxBodyBytes)), res);
    expect(res.status).toBe(400);   // exactly at the cap is read, then refused as JSON
    expect(res.json().error).toBe('bad_json');
    res = mockRes();
    await h._handlePipeFightsPost(postReq(body({ schema: 'nope' })), res);
    expect(res.status).toBe(400);
    expect(res.json().error).toBe('bad_schema');
    expect(h.fakeSb.recordParse).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });
  it('403 character_not_yours when the uploader character is not the caller\'s, 503 when the lookup fails', async () => {
    let h = harness({ mayActAs: false });
    let res = mockRes();
    await h._handlePipeFightsPost(postReq(body()), res);
    expect(res.status).toBe(403);
    expect(res.json().error).toBe('character_not_yours');
    expect(h.fakeSb.recordParse).not.toHaveBeenCalled();
    h = harness({ ownerLookup: null });   // an unlinked character is not a failed lookup
    res = mockRes();
    await h._handlePipeFightsPost(postReq(body()), res);
    expect(res.status).toBe(200);
    h = harness({ ownerLookupFails: true });
    res = mockRes();
    await h._handlePipeFightsPost(postReq(body()), res);
    expect(res.status).toBe(503);
    expect(res.json()).toMatchObject({ error: 'lookup_failed', retry: true });
  });
  it('a recordParse throw is a rejected fight and the one place a warning is allowed', async () => {
    const h = harness({ sb: { recordParse: async () => { throw new Error('db down'); } } });
    const res = mockRes();
    const t = Date.now() - 3600_000;
    await h._handlePipeFightsPost(postReq(body({ fights: [fight({ started_at: iso(t), ended_at: iso(t + 60_000) })] })), res);
    expect(res.json().accepted[0]).toMatchObject({ status: 'rejected', reason: 'error' });
    expect(warn).toHaveBeenCalled();
  });
});

describe('server-side kill switch and scope', () => {
  beforeEach(() => { vi.spyOn(console, 'log').mockImplementation(() => {}); });
  afterEach(() => vi.restoreAllMocks());
  it('flag_pipe_off = 1 answers 503 pipe_off on both routes, before the budget and before auth', async () => {
    const h = harness({ tune: { flag_pipe_off: 1 } });
    for (const [fn, req] of [[h._handlePipeFightsPost, postReq(body())], [h._handlePipeFightsGet, getReq()]]) {
      const res = mockRes();
      await fn(req, res);
      expect(res.status).toBe(503);
      expect(res.json()).toEqual({ error: 'pipe_off' });
    }
    expect(h.calls.auth).toBe(0);
    expect(h.calls.budget).toEqual([]);
    expect(h.fakeSb.recordParse).not.toHaveBeenCalled();
  });
  it('without flag_pipe_on the routes stay dark (503 pipe_off), before the budget and before auth', async () => {
    const h = harness({ tune: { flag_pipe_on: 0 } });
    const res = mockRes();
    await h._handlePipeFightsGet(getReq(), res);
    expect(res.status).toBe(503);
    expect(h.calls.budget).toEqual([]);
  });
  it('flag_pipe_off = 0 (or absent) leaves the routes on', async () => {
    const h = harness({ tune: { flag_pipe_off: 0 } });
    const res = mockRes();
    await h._handlePipeFightsGet(getReq(), res);
    expect(res.status).not.toBe(503);
    expect(h.calls.budget).toEqual(['pipe_fights_get']);
  });
  it('the handler itself refuses a hub or player identity, whatever the gate let through', async () => {
    for (const identity of [{ discord_id: '1', scope: 'member', hub_guild: 'ironhide' }, { discord_id: '1', scope: 'player' }, { discord_id: '1', scope: 'guest' }]) {
      const h = harness({ identity });
      const res = mockRes();
      await h._handlePipeFightsPost(postReq(body()), res);
      expect(res.status).toBe(403);
      expect(res.json()).toEqual({ error: 'pipe_scope' });
      const res2 = mockRes();
      await h._handlePipeFightsGet(getReq(), res2);
      expect(res2.status).toBe(403);
    }
  });
  it('a refused auth stops the handler with no further work', async () => {
    const h = harness({ identity: null });
    const res = mockRes();
    await h._handlePipeFightsPost(postReq(body()), res);
    expect(res.status).toBe(403);
    expect(h.fakeSb.recordParse).not.toHaveBeenCalled();
  });
});

// ── the read: gate, privacy, exclusions ──────────────────────────────────────
describe('GET handler', () => {
  const OTHER = '999999999999999999';
  const recent = (n) => iso(Date.now() - n * 3600_000);
  const enc = (id, hoursAgo, extra = {}) => ({
    id, started_at: recent(hoursAgo), ended_at: recent(hoursAgo - 0.1), duration_sec: 180, zone_short: 'tacvi',
    eqemu_npc_types: { name: '#Lady_Vox' }, ...extra,
  });
  function store({ encounters, mine, first, excluded = [] }) {
    return {
      select: async (table, q) => {
        if (table === 'characters') {
          if (q.includes('exclude_from_stats=eq.true')) return excluded.map(name => ({ name }));
          if (q.includes('discord_id=in')) return [{ name: 'Aldenmar' }];
          return [{ name: 'Aldenmar', class: 'Wizard' }, { name: 'Corvale', class: 'Rogue' }, { name: 'Nyssara', class: 'Cleric' }];
        }
        if (table === 'encounter_players') {
          if (q.includes('character_name=in')) return encounters.map(e => ({ encounter_id: e.id, encounters: e }));
          return encounters.flatMap(e => [
            { encounter_id: e.id, character_name: 'Corvale', total_damage: 5000 },
            { encounter_id: e.id, character_name: 'Aldenmar', total_damage: 3000 },
            { encounter_id: e.id, character_name: 'Nyssara', total_damage: 10 },
          ]);
        }
        if (table === 'contributions') {
          if (q.includes('order=created_at.asc')) return first ? [{ created_at: first }] : [];
          if (/select=encounter_id(&limit=\d+)?$/.test(q)) return mine.map(id => ({ encounter_id: id }));
          return encounters.flatMap(e => [
            { id: 'c1' + e.id, encounter_id: e.id, uploaded_by_discord_id: ME.discord_id, contributor_character: 'Aldenmar' },
            { id: 'c2' + e.id, encounter_id: e.id, uploaded_by_discord_id: OTHER, contributor_character: 'Corvale' },
            { id: 'c3' + e.id, encounter_id: e.id, uploaded_by_discord_id: OTHER, contributor_character: 'Corvale' },
          ]);
        }
        return [];
      },
    };
  }
  beforeEach(() => { vi.spyOn(console, 'log').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {}); });
  afterEach(() => vi.restoreAllMocks());

  const old = iso(Date.now() - 60 * DAY);
  it('403 contribute_more under the minimum, with the counts and what is required', async () => {
    const h = harness({ sb: store({ encounters: [enc('e1', 5), enc('e2', 6), enc('e3', 7), enc('e4', 8)], mine: ['e1'], first: old }) });
    const res = mockRes();
    await h._handlePipeFightsGet(getReq(), res);
    expect(res.status).toBe(403);
    expect(res.json()).toEqual({ error: 'contribute_more', contribution: { ratio: 0.25, present: 4, contributed: 1, required: 0.5, window_days: 14 } });
  });
  it('200 at the minimum: newest first, a distinct-uploader count, no account ids anywhere', async () => {
    const h = harness({ sb: store({ encounters: [enc('e1', 5), enc('e2', 6), enc('e3', 7), enc('e4', 8)], mine: ['e1', 'e2'], first: old }) });
    const res = mockRes();
    await h._handlePipeFightsGet(getReq(), res);
    expect(res.status).toBe(200);
    const out = res.json();
    expect(out.contribution).toEqual({ ratio: 0.5, present: 4, contributed: 2, required: 0.5, window_days: 14 });
    expect(out.fights.map(f => f.encounter_id)).toEqual(['e1', 'e2', 'e3', 'e4']);
    expect(out.fights[0]).toMatchObject({ target: 'Lady Vox', zone_short: 'tacvi', duration: 180, killed: true, uploaders: 2 });
    expect(out.fights[0].players).toEqual([
      { name: 'Corvale', damage: 5000, class: 'Rogue' }, { name: 'Aldenmar', damage: 3000, class: 'Wizard' }, { name: 'Nyssara', damage: 10, class: 'Cleric' },
    ]);
    expect(res.body).not.toContain(ME.discord_id);
    expect(res.body).not.toContain(OTHER);
    expect(res.body).not.toMatch(/discord|uploaded_by|contributor/i);
  });
  it('leaves exclude_from_stats characters out of the players list', async () => {
    const h = harness({ sb: store({ encounters: [enc('e1', 5)], mine: ['e1'], first: old, excluded: ['corvale'] }) });
    const res = mockRes();
    await h._handlePipeFightsGet(getReq(), res);
    expect(res.json().fights[0].players.map(p => p.name)).toEqual(['Aldenmar', 'Nyssara']);
  });
  it('grace lets a new contributor read; no contribution at all also reads; present 0 reads', async () => {
    let h = harness({ sb: store({ encounters: [enc('e1', 5), enc('e2', 6)], mine: [], first: iso(Date.now() - 2 * DAY) }) });
    let res = mockRes();
    await h._handlePipeFightsGet(getReq(), res);
    expect(res.status).toBe(200);
    h = harness({ sb: store({ encounters: [enc('e1', 5)], mine: [], first: null }) });
    res = mockRes();
    await h._handlePipeFightsGet(getReq(), res);
    expect(res.status).toBe(200);
    h = harness({ sb: store({ encounters: [], mine: [], first: old }) });
    res = mockRes();
    await h._handlePipeFightsGet(getReq(), res);
    expect(res.status).toBe(200);
    expect(res.json()).toEqual({ contribution: { ratio: 1, present: 0, contributed: 0, required: 0.5, window_days: 14 }, fights: [] });
  });
  it('the tuning keys move the gate: a higher minimum refuses, a longer grace allows', async () => {
    const sb = store({ encounters: [enc('e1', 5), enc('e2', 6)], mine: ['e1'], first: old });
    let res = mockRes();
    await harness({ sb, tune: { pipe_min_contribution: 0.9 } })._handlePipeFightsGet(getReq(), res);
    expect(res.status).toBe(403);
    expect(res.json().contribution.required).toBe(0.9);
    res = mockRes();
    await harness({ sb, tune: { pipe_min_contribution: 0.9, pipe_grace_days: 90 } })._handlePipeFightsGet(getReq(), res);
    expect(res.status).toBe(200);
    res = mockRes();
    await harness({ sb, tune: { pipe_window_days: 30 } })._handlePipeFightsGet(getReq(), res);
    expect(res.json().contribution.window_days).toBe(30);
  });
  it('since and limit narrow the list; a bad since is a 400', async () => {
    const sb = store({ encounters: [enc('e1', 5), enc('e2', 6), enc('e3', 7)], mine: ['e1', 'e2', 'e3'], first: old });
    let res = mockRes();
    await harness({ sb })._handlePipeFightsGet(getReq('?limit=2'), res);
    expect(res.json().fights.map(f => f.encounter_id)).toEqual(['e1', 'e2']);
    res = mockRes();
    await harness({ sb })._handlePipeFightsGet(getReq('?since=' + encodeURIComponent(recent(6.5))), res);
    expect(res.json().fights.map(f => f.encounter_id)).toEqual(['e1', 'e2']);
    res = mockRes();
    await harness({ sb })._handlePipeFightsGet(getReq('?since=soon'), res);
    expect(res.status).toBe(400);
    res = mockRes();
    await harness({ sb })._handlePipeFightsGet(getReq('?limit=9999'), res);
    expect(res.status).toBe(200);
  });
  it('a failed read is a retryable 503, never an empty "present 0" pass', async () => {
    const h = harness({ sb: { select: async (table) => (table === 'characters' ? [{ name: 'Aldenmar' }] : null) } });
    const res = mockRes();
    await h._handlePipeFightsGet(getReq(), res);
    expect(res.status).toBe(503);
    expect(res.json()).toMatchObject({ error: 'lookup_failed', retry: true });
  });
  it('a refusal logs with console.log and never warns', async () => {
    const log = console.log; const warn = console.warn;
    const h = harness({ sb: store({ encounters: [enc('e1', 5), enc('e2', 6)], mine: [], first: old }) });
    await h._handlePipeFightsGet(getReq(), mockRes());
    expect(warn).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalled();
  });
});

// ── wiring ───────────────────────────────────────────────────────────────────
describe('wiring in index.js', () => {
  const code = stripJs(SRC);
  it('routes both verbs of the path to the two handlers', () => {
    expect(code).toMatch(/req\.url\.split\('\?'\)\[0\] === '\/api\/agent\/pipe\/v1\/fights'/);
    expect(code).toMatch(/req\.method === 'POST' \? _handlePipeFightsPost : _handlePipeFightsGet/);
  });
  it('the front checks the kill switch, then the budget, then auth, then the scope', () => {
    const front = stripJs(sliceBlock(SRC, 'async function _pipeFront', '\nasync function _pipeReadBody'));
    const at = (s) => front.indexOf(s);
    expect(at('cfg.off')).toBeGreaterThan(-1);
    expect(at('cfg.off')).toBeLessThan(at('_overBudget('));
    expect(at('_overBudget(')).toBeLessThan(at('requireAgentAuth'));
    expect(at('requireAgentAuth')).toBeLessThan(at("'pipe_scope'"));
  });
  it('the pipe handlers never post to Discord, move a timer or call a kill path', () => {
    const b = stripJs(BLOCK);
    for (const bad of ['client.', 'postKillUpdate', 'recordKill', '_hailKill', 'appendParseToSession', 'registerNew: true']) expect(b).not.toContain(bad);
  });
});

// ── 4. the budgets ───────────────────────────────────────────────────────────
describe('pipe budgets (real _overBudget)', () => {
  const block = sliceBlock(SRC, 'const _BUDGET_WINDOW_MS = 60_000;', '// GC stale budget buckets');
  const harnessSrc = `
    let __tune = {};
    function __setTune(t) { __tune = t || {}; }
    async function _overlayTuningMap() { return __tune; }
  ` + block + `\n  return { _overBudget, _BUDGET_DEFAULTS, _budgetBuckets, __setTune };`;
  // eslint-disable-next-line no-new-func
  const { _overBudget, _BUDGET_DEFAULTS, _budgetBuckets, __setTune } = new Function('clientIp', 'setInterval', harnessSrc)(() => '203.0.113.9', () => ({ unref() {} }));
  const req = (t = 'wpms_a') => ({ headers: { authorization: 'Bearer ' + t } });
  beforeEach(() => { __setTune({}); for (const k of [..._budgetBuckets.keys()]) _budgetBuckets.delete(k); });
  afterEach(() => vi.restoreAllMocks());

  it('the defaults are 30 a minute to post and 60 to read, both enforced', () => {
    expect(_BUDGET_DEFAULTS.pipe_fights_post).toMatchObject({ perMin: 30, enforce: true });
    expect(_BUDGET_DEFAULTS.pipe_fights_get).toMatchObject({ perMin: 60, enforce: true });
  });
  for (const [kind, n] of [['pipe_fights_post', 30], ['pipe_fights_get', 60]]) {
    it(`${kind}: request ${n} passes, ${n + 1} is a 429 with Retry-After, with no enforce flag set, and logs to stdout`, async () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {});
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const mk = () => ({ status: null, headers: null, body: null, writeHead(s, h) { this.status = s; this.headers = h; }, end(b) { this.body = b; } });
      for (let i = 0; i < n; i++) expect(await _overBudget(kind, req(), mk())).toBe(false);
      const res = mk();
      expect(await _overBudget(kind, req(), res)).toBe(true);
      expect(res.status).toBe(429);
      expect(Number(res.headers['Retry-After'])).toBeGreaterThanOrEqual(1);
      expect(JSON.parse(res.body)).toMatchObject({ error: 'rate_limited', kind });
      expect(warn).not.toHaveBeenCalled();
      expect(log.mock.calls.some(c => String(c[0]).includes(`[budget] ${kind}`))).toBe(true);
    });
  }
  it('budget_<kind>_per_min overrides the default, and a different session has its own bucket', async () => {
    __setTune({ budget_pipe_fights_post_per_min: 2 });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const mk = () => ({ writeHead() {}, end() {} });
    expect(await _overBudget('pipe_fights_post', req('t1'), mk())).toBe(false);
    expect(await _overBudget('pipe_fights_post', req('t1'), mk())).toBe(false);
    expect(await _overBudget('pipe_fights_post', req('t1'), mk())).toBe(true);
    expect(await _overBudget('pipe_fights_post', req('t2'), mk())).toBe(false);
  });
  it('the existing durable kinds still log-only without their enforce flag (the change is opt-in per kind)', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    __setTune({ budget_chat_per_min: 1 });
    const mk = () => ({ writeHead() {}, end() {} });
    expect(await _overBudget('chat', req(), mk())).toBe(false);
    expect(await _overBudget('chat', req(), mk())).toBe(false);
  });
});
