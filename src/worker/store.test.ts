import { beforeEach, expect, test } from 'vitest';
import type { Change } from '../shared/history';
import { createStore, type Store } from './store';
import { testDatabase } from './testing';

const admin = { sourceId: null, name: 'Admin' };
const ball = (runs: number): Change[] => [
  { type: 'event', innings: 1, team: 'a', event: { type: 'ball', runs } },
];
let store: Store;
let id: number;

beforeEach(async () => {
  store = createStore(testDatabase());
  await store.saveTeam(null, { name: 'Reds', group: 'A', squad: ['Rohit Sharma'] });
  await store.saveTeam(null, { name: 'Blues', group: 'A', squad: [] });
  const fixture = {
    stage: 'group' as const,
    group: 'A',
    teamA: 1,
    teamB: 2,
    overs: 20,
    startsAt: null,
  };
  id = Number((await store.saveFixture(null, { ...fixture, streamA: null, streamB: null })).id);
});

test('changes are kept and worked out again', async () => {
  await store.change(id, admin, () => ball(4));
  await store.change(id, admin, () => ball(2));
  await store.change(id, admin, () => [{ type: 'undo' }]);
  expect((await store.match(id))?.innings[0]).toMatchObject({ team: 'Reds', runs: 4, balls: 1 });
  expect((await store.matches())[0]?.innings[0]).toMatchObject({ runs: 4, card: null });
  expect((await store.history(id)).map(({ change }) => change.type)).toEqual([
    'undo',
    'event',
    'event',
  ]);
});

test('two changes at the same moment both count', async () => {
  await Promise.all([1, 2, 3, 4].map((runs) => store.change(id, admin, () => ball(runs))));
  expect((await store.match(id))?.innings[0]).toMatchObject({ runs: 10, balls: 4 });
});

test('the same request sent twice counts once', async () => {
  const send = () => store.change(id, admin, () => ball(4), { requestId: 'tap-1' });
  await send();
  expect((await send()).innings[0]).toMatchObject({ runs: 4, balls: 1 });
});

test('a refused change leaves nothing behind', async () => {
  const wrong: Change = {
    type: 'event',
    innings: 2,
    team: 'a',
    event: { type: 'ball', runs: 0 },
  };
  await expect(store.change(id, admin, () => [wrong])).rejects.toThrow('first innings');
  await expect(store.change(id, admin, () => [{ type: 'undo' }])).rejects.toThrow('nothing');
  expect(await store.history(id)).toEqual([]);
});

test('renaming a team updates its matches, and the squad spells the names', async () => {
  const event = { type: 'ball', runs: 6, batter: 'R. SHARMA', bowler: 'Z' } as const;
  await store.change(id, admin, () => [{ type: 'event', innings: 1, team: 'a', event }]);
  await store.saveTeam(1, { name: 'Scarlets', group: 'A', squad: ['Rohit Sharma'] });
  const match = await store.match(id);
  expect(match?.teams).toEqual(['Scarlets', 'Blues']);
  expect(match?.innings[0]?.card?.batting[0]).toMatchObject({ name: 'Rohit Sharma', sixes: 1 });
});

test('confirming does not make an old score look new', async () => {
  const before = await store.change(id, admin, () => ball(1));
  await new Promise((done) => setTimeout(done, 5));
  const after = await store.change(id, admin, () => [{ type: 'confirm', value: true }]);
  expect(after.updatedAt).toBe(before.updatedAt);
  expect(await store.confirmedMatches()).toHaveLength(1);
});
