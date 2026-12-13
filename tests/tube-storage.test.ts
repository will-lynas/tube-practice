import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import * as engine from '../src/engine.ts';
import { addFive, loadMode, recordAttempt, saveMode } from '../src/engine.ts';

const MODE_KEY = 'tube-trainer:mode:v1';
const NAME_KEY = 'tube-trainer:progress:v1:name';
const FIND_KEY = 'tube-trainer:progress:v1:find';
const now = new Date('2026-01-01T12:00:00Z');

class MemoryStorage implements Storage {
  readonly entries = new Map<string, string>();
  failReads = false;
  failWrites = false;
  failNextReadback = false;
  private readbackDenied = false;
  writes = 0;

  get length(): number { return this.entries.size; }
  clear(): void { this.entries.clear(); }
  key(index: number): string | null { return [...this.entries.keys()][index] ?? null; }
  removeItem(key: string): void { this.entries.delete(key); }
  getItem(key: string): string | null {
    if (this.failReads || this.readbackDenied) {
      this.readbackDenied = false;
      throw new Error('Storage read denied');
    }
    return this.entries.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    if (this.failWrites) throw new Error('Storage quota reached');
    this.writes++;
    this.entries.set(key, value);
    if (this.failNextReadback) {
      this.failNextReadback = false;
      this.readbackDenied = true;
    }
  }
}

function installStorage(t: TestContext): MemoryStorage {
  const storage = new MemoryStorage();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });
  return storage;
}

test('does not read or change the London Boroughs app keys on the same origin', async t => {
  const storage = installStorage(t);
  const boroughMode = 'borough-trainer:mode:v1';
  const boroughName = 'borough-trainer:progress:v1:name';
  const boroughData = '{"version":1,"cards":{},"extension":"Boroughs only"}';
  storage.entries.set(boroughMode, 'find');
  storage.entries.set(boroughName, boroughData);
  assert.equal(loadMode(), 'name');
  const current = engine.loadProgress('name');
  assert.deepEqual(current, { version: 1, cards: {} });
  assert.equal(saveMode('name'), true);
  assert.equal(await engine.saveProgress('name', current, addFive(current, ['940GZZLUCTN'], now)), true);
  assert.equal(storage.getItem(boroughMode), 'find');
  assert.equal(storage.getItem(boroughName), boroughData);
  assert.equal(storage.getItem(MODE_KEY), 'name');
  assert.deepEqual(engine.knownCodes(engine.loadProgress('name')), ['940GZZLUCTN']);
});

test('opens the station revision database under the same mode-specific Web Lock as progress', async t => {
  const storage = installStorage(t);
  const opened: Array<[string, number]> = [];
  let held: string[] = [];
  const original = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: {
    open(name: string, version: number) {
      opened.push([name, version]);
      const request = { error: new Error('test: revision database denied'), onerror: () => {} };
      void navigator.locks.query().then(snapshot => {
        held = (snapshot.held ?? []).flatMap(lock => lock.name ?? []);
        request.onerror();
      });
      return request;
    },
  } });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'indexedDB', original);
    else Reflect.deleteProperty(globalThis, 'indexedDB');
  });
  const current = engine.loadProgress('find');
  assert.equal(await engine.saveProgress('find', current, addFive(current, ['940GZZLUCTN'], now)), false);
  assert.deepEqual(opened, [['tube-trainer:revisions', 1]]);
  assert.deepEqual(held, [FIND_KEY]);
  assert.equal(storage.writes, 0);
});

test('opposite-mode enrolment and review recency defer peers without putting local stops first', t => {
  const storage = installStorage(t);
  const bank = '940GZZLUBNK', bond = '940GZZLUBND', victoria = '940GZZLUVIC';
  const oxford = '940GZZLUOXC', kingsCross = '940GZZLUKSX', brentCross = '940GZZLUBTX';
  const other = addFive(engine.loadProgress('find'), [bank, bond, '940GZZLUBEC', '940GZZLUEBY', '940GZZBPSUST'], now);
  const otherWithHistory = addFive(other, [victoria, '940GZZNEUGST', '940GZZLUUPK', '940GZZLUMDN', '940GZZLUHBT'], now);
  const bytes = JSON.stringify(recordAttempt(otherWithHistory, bank, true, now));
  storage.entries.set(FIND_KEY, bytes);
  const candidates = [brentCross, victoria, oxford, bank, bond, kingsCross];
  const low = engine.learningOrder(candidates, 'name', () => 0);
  const high = engine.learningOrder(candidates, 'name', () => 0.99);
  for (const order of [low, high]) {
    assert.deepEqual(new Set(order.slice(0, 2)), new Set([oxford, kingsCross]), 'unseen peers first');
    assert.equal(order[2], bond, 'formerly seen peer comes before recent ones');
    assert.deepEqual(new Set(order.slice(3, 5)), new Set([bank, victoria]), 'recent reviews and enrolments both count');
    assert.equal(order[5], brentCross, 'even recent core hubs before untouched local stations');
  }
  assert.notEqual(low[0], high[0]);
  assert.notEqual(low[3], high[3]);
  assert.equal(storage.getItem(FIND_KEY), bytes);
  assert.equal(storage.writes, 0);
});

test('a corrupt opposite deck falls back to the same shuffled order as an empty deck', t => {
  const storage = installStorage(t);
  const unseen = ['940GZZLUBTX', '940GZZLUBND', '940GZZLUBNK'];
  const empty = engine.learningOrder(unseen, 'find', () => 0.9);
  assert.deepEqual(empty, ['940GZZLUBNK', '940GZZLUBND', '940GZZLUBTX']);
  storage.entries.set(NAME_KEY, '{bad data');
  assert.deepEqual(engine.learningOrder(unseen, 'find', () => 0.9), empty);
  assert.equal(storage.getItem(NAME_KEY), '{bad data');
  assert.equal(storage.writes, 0);
});

test('loads the default mode without a write and persists only an explicit preference', (t) => {
  const storage = installStorage(t);
  assert.equal(loadMode(), 'name');
  assert.equal(storage.writes, 0);
  assert.equal(saveMode('find'), true);
  assert.equal(storage.getItem(MODE_KEY), 'find');
  assert.equal(loadMode(), 'find');
  assert.equal(saveMode('name'), true);
  assert.equal(loadMode(), 'name');
});

test('an unsupported mode preference defaults safely without overwriting its original bytes', t => {
  const storage = installStorage(t);
  const unknownMode = '{"version":2,"mode":"something-new"}';
  storage.entries.set(MODE_KEY, unknownMode);
  assert.equal(loadMode(), 'name');
  assert.equal(saveMode('find'), false);
  assert.equal(storage.getItem(MODE_KEY), unknownMode);
  assert.equal(storage.writes, 0);
});

test('unreadable progress throws and cannot be written through a cached snapshot', async t => {
  const storage = installStorage(t);
  const start = engine.loadProgress('name');
  storage.failReads = true;
  assert.throws(() => engine.loadProgress('name'), /read denied/);
  assert.equal(await engine.saveProgress('name', start, addFive(start, ['940GZZLUCTN'], now)), false);
  assert.equal(storage.writes, 0);
});

test('persists each mode in its own versioned key, rehydrating FSRS dates on reload', async (t) => {
  const storage = installStorage(t);
  assert.equal(typeof engine.loadProgress, 'function', 'Progress storage not implemented');
  const priorName = engine.loadProgress('name');
  const priorFind = engine.loadProgress('find');
  const enrolled = addFive(priorName, ['940GZZLUCTN', '940GZZLUGPK'], now);
  assert.deepEqual(engine.loadProgress('name'), priorName);
  assert.equal(storage.writes, 0);
  assert.equal(await engine.saveProgress('name', priorName, enrolled), true);
  const wrong = recordAttempt(enrolled, '940GZZLUCTN', false, now);
  assert.equal(await engine.saveProgress('name', enrolled, wrong), true);
  assert.equal(storage.writes, 2);
  assert.deepEqual(engine.loadProgress('find'), priorFind);
  assert.equal(storage.getItem(FIND_KEY), null);
  const nameBytes = storage.getItem(NAME_KEY);
  assert.ok(nameBytes);
  assert.ok(nameBytes.includes('"version":1'));
  const reloaded = engine.loadProgress('name');
  assert.deepEqual(reloaded, wrong);
  assert.ok(reloaded.cards['940GZZLUCTN']?.due instanceof Date);
  assert.ok(reloaded.cards['940GZZLUCTN']?.last_review instanceof Date);
  assert.notStrictEqual(reloaded.cards['940GZZLUCTN']?.due, wrong.cards['940GZZLUCTN']?.due);
  const find = addFive(priorFind, ['940GZZLUHOH', '940GZZBPSUST', '940GZZNEUGST', '940GZZLUHR4'], now);
  assert.equal(await engine.saveProgress('find', priorFind, find), true);
  assert.deepEqual(engine.loadProgress('find'), find);
  assert.equal(storage.getItem(NAME_KEY), nameBytes);
});

test('rejects malformed or unsupported progress without resetting or changing its exact bytes', async (t) => {
  const storage = installStorage(t);
  const empty = engine.loadProgress('name');
  const fresh = addFive(empty, ['940GZZLUCTN', '940GZZLUGPK'], now);
  const graded = recordAttempt(fresh, '940GZZLUCTN', false, now);
  const invalid = [
    '{',
    JSON.stringify({ ...graded, version: 2 }),
    JSON.stringify({ ...graded, cards: { ...graded.cards, '940GZZLUGPK': { ...graded.cards['940GZZLUGPK'], due: 'bad date' } } }),
    JSON.stringify({ ...graded, cards: { '940gzzluctn': graded.cards['940GZZLUCTN'] } }),
    JSON.stringify({ ...graded, cards: { 'camden': graded.cards['940GZZLUCTN'] } }),
    JSON.stringify({ ...graded, reviewLog: 'not an array' }),
    JSON.stringify({ ...graded, reviewLog: ['2026-02-31T12:00:00.000Z'] }),
    JSON.stringify({ ...graded, reviewCountries: { '01': '940GZZLUCTN' } }),
    JSON.stringify({ ...graded, reviewCountries: { 1: '940GZZLUCTN' } }),
    JSON.stringify({ ...graded, reviewCountries: { 0: '940gzzluctn' } }),
    JSON.stringify({ ...graded, retryQueue: ['940GZZLUCTN', '940GZZLUCTN'] }),
    JSON.stringify({ ...graded, retryQueue: ['940GZZLUGPK'] }),
    JSON.stringify({ ...graded, retryQueue: ['940GZZLUHOH'] }),
  ];
  for (const raw of invalid) {
    storage.entries.set(NAME_KEY, raw);
    assert.throws(() => engine.loadProgress('name'), `Accepted bad bytes: ${raw}`);
    assert.equal(await engine.saveProgress('name', empty, fresh), false);
    assert.equal(storage.getItem(NAME_KEY), raw);
    assert.deepEqual(engine.knownCodes(engine.loadProgress('find')), []);
  }
  assert.equal(storage.writes, 0);
});

test('a refused attempt save leaves the pre-grade state intact across reload and is safe to retry', async (t) => {
  const storage = installStorage(t);
  const empty = engine.loadProgress('name');
  const enrolled = addFive(empty, ['940GZZLUCTN'], now);
  assert.equal(await engine.saveProgress('name', empty, enrolled), true);
  const wrong = recordAttempt(enrolled, '940GZZLUCTN', false, now);
  const before = storage.getItem(NAME_KEY);
  storage.failWrites = true;
  assert.equal(await engine.saveProgress('name', enrolled, wrong), false);
  assert.equal(storage.getItem(NAME_KEY), before);
  assert.deepEqual(engine.loadProgress('name'), enrolled);
  storage.failWrites = false;
  assert.equal(await engine.saveProgress('name', enrolled, wrong), true);
  assert.equal(await engine.saveProgress('name', enrolled, wrong), false);
  assert.equal(storage.writes, 2);
  const reloaded = engine.loadProgress('name');
  assert.deepEqual(reloaded.reviewLog, [now.toISOString()]);
  assert.equal(reloaded.retryQueue, undefined);
  const due = reloaded.cards['940GZZLUCTN']?.due;
  assert.ok(due);
  assert.equal(+due - +now, 600_000);
  const corrected = recordAttempt(reloaded, '940GZZLUCTN', true, due);
  assert.equal(await engine.saveProgress('name', reloaded, corrected), true);
  const final = engine.loadProgress('name');
  assert.equal(final.cards['940GZZLUCTN']?.reps, 2);
  assert.deepEqual(final.reviewLog, [now.toISOString(), due.toISOString()]);
  assert.equal(final.retryQueue, undefined);
});

test('retry after denied write verification acknowledges the same durable grade without writing it again', async (t) => {
  const storage = installStorage(t);
  const empty = engine.loadProgress('name');
  const enrolled = addFive(empty, ['940GZZLUCTN'], now);
  assert.equal(await engine.saveProgress('name', empty, enrolled), true);
  const updated = recordAttempt(enrolled, '940GZZLUCTN', false, now);
  storage.failNextReadback = true;
  assert.equal(await engine.saveProgress('name', enrolled, updated), false);
  assert.deepEqual(engine.loadProgress('name'), updated);
  assert.equal(await engine.saveProgress('name', enrolled, updated), true);
  assert.equal(await engine.saveProgress('name', enrolled, updated), false);
  assert.equal(storage.writes, 2);
});

test('preserves unknown v1 fields on a no-op save and a real grade', async (t) => {
  const storage = installStorage(t);
  const source = engine.loadProgress('name');
  const enrolled = addFive(source, ['940GZZLUCTN'], now);
  const raw = JSON.stringify({
    ...enrolled, extension: { label: 'retain' },
    cards: { '940GZZLUCTN': { ...enrolled.cards['940GZZLUCTN'], extension: { label: 'retain card extension' } } },
  }, null, 2);
  storage.entries.set(NAME_KEY, raw);
  const previous = engine.loadProgress('name');
  assert.equal(await engine.saveProgress('name', previous, previous), true);
  assert.equal(storage.getItem(NAME_KEY), raw);
  assert.equal(storage.writes, 0);
  assert.deepEqual(engine.getHeatmapData(previous), { reviews: [], due: [] });
  const next = recordAttempt(previous, '940GZZLUCTN', true, now);
  assert.equal(await engine.saveProgress('name', previous, next), true);
  const saved = storage.getItem(NAME_KEY);
  assert.ok(saved);
  const hydrated = engine.loadProgress('name');
  assert.deepEqual(hydrated.reviewLog, [now.toISOString()]);
  const decoded: unknown = JSON.parse(saved);
  assert.ok(engine.isRecord(decoded) && engine.isRecord(decoded.cards) && engine.isRecord(decoded.cards['940GZZLUCTN']));
  assert.deepEqual(decoded.extension, { label: 'retain' });
  assert.deepEqual(decoded.cards['940GZZLUCTN'].extension, { label: 'retain card extension' });
});
