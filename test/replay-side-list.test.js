// test/replay-side-list.test.js: the replay's side list ("In zone (N)"): the pure list/group builder.
// Names are invented. Run: npx vitest run test/replay-side-list.test.js
import { describe, it, expect } from 'vitest';
import { buildSide, groupOf, groupTag, sideKey } from '../web/lib/replaySide.ts';

const R = (name, group, cls = 'Cleric') => ({ name, cls, group });
const crowd = [
  R('Zarrin', 2), R('Aldenmar', 1), R('Brackwyn', 2), R('Corvale', null), R('Nyssara', 0), R('Rethlan', 12), R('Dunmere', 1),
];

describe('group number', () => {
  it('shows G1-G12 and a dash for anything not known, never a guess', () => {
    expect(groupTag(1)).toBe('G1');
    expect(groupTag(12)).toBe('G12');
    for (const g of [null, undefined, 0, 13, -1, 2.5, NaN]) expect(groupTag(g)).toBe('—');
    expect(groupOf(0)).toBeNull();
  });
});

describe('buildSide', () => {
  it('list: one section, everyone A to Z', () => {
    const s = buildSide(crowd, 'list');
    expect(s).toHaveLength(1);
    expect(s[0].label).toBeNull();
    expect(s[0].raiders.map(r => r.name)).toEqual(['Aldenmar', 'Brackwyn', 'Corvale', 'Dunmere', 'Nyssara', 'Rethlan', 'Zarrin']);
  });
  it('groups: by group number, then name, unknown groups last under their own header', () => {
    const s = buildSide(crowd, 'groups');
    expect(s.map(x => x.label)).toEqual(['Group 1', 'Group 2', 'Group 12', 'No group']);
    expect(s[0].raiders.map(r => r.name)).toEqual(['Aldenmar', 'Dunmere']);
    expect(s[1].raiders.map(r => r.name)).toEqual(['Brackwyn', 'Zarrin']);
    expect(s[3].raiders.map(r => r.name)).toEqual(['Corvale', 'Nyssara']);
  });
  it('does not mutate its input and handles nobody', () => {
    const copy = crowd.map(r => ({ ...r }));
    buildSide(crowd, 'groups');
    expect(crowd).toEqual(copy);
    expect(buildSide([], 'list')).toEqual([]);
    expect(buildSide([], 'groups')).toEqual([]);
  });
  it('sideKey changes with a group change and not with order', () => {
    expect(sideKey([R('A', 1), R('B', 2)])).toBe(sideKey([R('B', 2), R('A', 1)]));
    expect(sideKey([R('A', 1)])).not.toBe(sideKey([R('A', 3)]));
  });
});
