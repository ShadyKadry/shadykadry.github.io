import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeStates, syncPlan, baseStore, same } from '../js/merge.js';

const base = { updatedAt: 10, settings: { theme: 'auto', goal: 3 }, items: [{ id: 'a', n: 1 }, { id: 'b', n: 1 }, { id: 'c', n: 1 }], days: { d1: { mood: 3 } }, active: null };
const edit = (at, change) => { const s = structuredClone(base); change(s); s.updatedAt = at; return s; };

test('changes from both devices are kept, whichever is newer', () => {
  const phone = edit(20, (s) => { s.days.d2 = { mood: 5 }; s.items[0].n = 2; s.items.push({ id: 'p', n: 1 }); });
  const laptop = edit(30, (s) => { s.items = s.items.filter((x) => x.id !== 'b'); s.items.push({ id: 'l', n: 1 }); s.settings.goal = 4; });
  assert.equal(syncPlan(base, laptop, phone), 'merge');
  for (const m of [mergeStates(base, laptop, phone, 40), mergeStates(base, phone, laptop, 40)]) {
    assert.deepEqual(m.days, { d1: { mood: 3 }, d2: { mood: 5 } });
    assert.deepEqual(m.items.map((x) => x.id).sort(), ['a', 'c', 'l', 'p'], 'added on both sides, deleted on one');
    assert.equal(m.items.find((x) => x.id === 'a').n, 2);
    assert.deepEqual(m.settings, { theme: 'auto', goal: 4 });
    assert.equal(m.updatedAt, 40);
  }
});

test('the same field changed twice: the newer wins; an edit beats a deletion', () => {
  const older = edit(20, (s) => { s.days.d1.mood = 1; s.items[1].n = 9; });
  const newer = edit(30, (s) => { s.days.d1.mood = 5; s.items.splice(1, 1); });
  const m = mergeStates(base, older, newer);
  assert.equal(m.days.d1.mood, 5);
  assert.equal(m.items.find((x) => x.id === 'b').n, 9);
  assert.ok(m.updatedAt > 30);
});

test('two different workouts or exams in progress are never mixed', () => {
  const a = edit(20, (s) => { s.active = { id: 'w1', sets: [1], note: 'x' }; });
  const b = edit(30, (s) => { s.active = { id: 'w2', sets: [2] }; });
  assert.deepEqual(mergeStates(base, a, b).active, { id: 'w2', sets: [2] });
});

test('lists without ids are kept whole, from the side that changed them', () => {
  const b0 = { updatedAt: 1, tags: ['x'], w: [{ id: 1, sets: [{ r: 5 }] }] };
  const l = { updatedAt: 2, tags: ['x', 'y'], w: [{ id: 1, sets: [{ r: 5 }] }] };
  const r = { updatedAt: 3, tags: ['x'], w: [{ id: 1, sets: [{ r: 5 }, { r: 6 }] }] };
  const m = mergeStates(b0, l, r);
  assert.deepEqual(m.tags, ['x', 'y']);
  assert.deepEqual(m.w[0].sets, [{ r: 5 }, { r: 6 }]);
});

test('syncPlan', () => {
  const at = (n, x = {}) => ({ updatedAt: n, ...x });
  assert.equal(syncPlan(null, at(1), null), 'push');
  assert.equal(syncPlan(at(5), at(5), at(5)), 'same');
  assert.equal(syncPlan(at(5), at(5), at(9)), 'pull');
  assert.equal(syncPlan(at(5), at(9), at(5)), 'push');
  assert.equal(syncPlan(at(5), at(7), at(9)), 'merge');
  assert.equal(syncPlan(at(5), at(5), at(3)), 'same', 'an old answer is not a change');
  assert.equal(syncPlan(null, at(7), at(9)), 'pull', 'no base yet: newer wins');
  assert.equal(syncPlan(at(9), at(5), at(9)), 'pull', 'a base from another tab never lets old data win');
  assert.equal(syncPlan(at(5), at(7, { settings: { examId: 'a' } }), at(9, { settings: { examId: 'b' } })), 'pull', 'different exams are not mixed');
});

test('baseStore keeps its own copy, per page, and survives a broken store', async () => {
  const m = new Map();
  let broken = false;
  const store = {
    get: async (k) => { if (broken) throw new Error('no'); return structuredClone(m.get(k)); },
    set: async (k, v) => { if (broken) throw new Error('full'); m.set(k, structuredClone(v)); },
  };
  const open = async (legacy = null) => { const b = baseStore('x.json', store, legacy); await b.ready; return b; };
  const tab = await open();
  const other = await open();
  const doc = { updatedAt: 1, list: [1] };
  await tab.set(doc);
  doc.list.push(2);
  assert.deepEqual(tab.get().list, [1]);
  assert.equal(other.get(), null, 'a tab that is still open keeps its own');
  assert.deepEqual((await open()).get().list, [1]);
  await tab.set({ updatedAt: 2 }, false);
  assert.equal(tab.get().updatedAt, 2);
  assert.equal((await open()).get().updatedAt, 1, 'the data was not saved, so the stored base stays');
  broken = true;
  await tab.set({ updatedAt: 2 });
  assert.equal(tab.get().updatedAt, 2);
  assert.equal((await open()).get(), null);
  assert.ok(same({ a: 1, b: undefined }, { a: 1 }));
});

test('baseStore takes over the copy the first version kept in localStorage', async () => {
  const m = new Map();
  const store = { get: async (k) => m.get(k), set: async (k, v) => { m.set(k, v); } };
  const old = new Map([['x.json:base', '{"updatedAt":4}']]);
  const legacy = { getItem: (k) => old.get(k) ?? null, removeItem: (k) => old.delete(k) };
  const b = baseStore('x.json', store, legacy);
  await b.ready;
  assert.equal(b.get().updatedAt, 4);
  assert.equal(m.get('x.json').updatedAt, 4);
  assert.equal(old.size, 0, 'the room is free again');
});

test('two devices through the gist: both changes arrive on both', async () => {
  const { syncOnce } = await import('../js/sync.js');
  let file = JSON.stringify(base);
  const gh = async (url, init) => {
    if (init?.method === 'PATCH') file = JSON.parse(init.body).files['x.json'].content;
    return { ok: true, json: async () => ({ files: { 'x.json': { content: file } } }) };
  };
  const config = { token: 't', gistId: 'g' };
  const device = (state) => ({ state, base: structuredClone(base) });
  const round = async (d) => {
    const r = await syncOnce('x.json', config, d.state, gh, { base: d.base });
    if (r.remote) d.state = structuredClone(r.remote);
    d.base = structuredClone(r.base);
    return r.action;
  };
  const phone = device(edit(20, (s) => { s.days.d2 = { mood: 5 }; }));
  const laptop = device(edit(30, (s) => { s.items.push({ id: 'l', n: 1 }); }));
  assert.equal(await round(phone), 'push');
  assert.equal(await round(laptop), 'merge');
  assert.equal(await round(laptop), 'push');
  assert.equal(await round(phone), 'pull');
  assert.deepEqual(phone.state, laptop.state);
  assert.deepEqual(phone.state.days.d2, { mood: 5 });
  assert.ok(phone.state.items.some((x) => x.id === 'l'));
  assert.equal(await round(phone), 'same');
  assert.equal(await round(laptop), 'same');
  const now = laptop.base.updatedAt;
  file = JSON.stringify(base); // an old answer from GitHub
  assert.equal(await round(laptop), 'same');
  assert.equal(laptop.base.updatedAt, now);
});
