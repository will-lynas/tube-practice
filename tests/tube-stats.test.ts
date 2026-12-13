import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmptyCard, fsrs, Rating } from 'ts-fsrs';
import { counties } from '../src/counties.ts';
import { getLineStats, getStats } from '../src/stats-data.ts';
import { codesFor, lines } from '../src/network.ts';

const now = new Date('2026-05-03T12:00:00Z');

test('London statuses and due-now count use only the supplied mode snapshot and catalogued stations', () => {
  const yesterday = new Date('2026-05-02T12:00:00Z');
  const tomorrow = new Date('2026-05-04T12:00:00Z');
  const scheduler = fsrs({ enable_fuzz: false });
  const reviewed = scheduler.next(createEmptyCard(yesterday), yesterday, Rating.Good).card;
  const state = { cards: {
    '940GZZLUCTN': { ...reviewed, difficulty: 4.04, scheduled_days: 14, due: now },
    '940GZZLUGPK': { ...reviewed, difficulty: 4.01, scheduled_days: 13, due: tomorrow },
    '940GZZLUHOH': createEmptyCard(yesterday),
    '940GZZLUBNK': { ...reviewed, stability: 1e-10, difficulty: 11, last_review: now, due: tomorrow },
    '940GZZLUXYZ': { ...reviewed, due: yesterday },
  } };
  const before = JSON.stringify(state);
  const stats = getStats(state, now);
  assert.equal(stats.total, 271);
  assert.deepEqual(stats.counts, { 'Not started': 268, Learning: 2, Learnt: 1 });
  assert.equal(stats.dueNow, 1);
  const expectedNames = [...counties.filter(({ name }) => !name.startsWith('Paddington (')).map(({ name }) => name), 'Paddington'];
  assert.deepEqual(stats.rows.map(({ county }) => county.name), expectedNames.sort((a, b) => a.localeCompare(b, 'en')));
  const rows = new Map(stats.rows.map(row => [row.county.code, row]));
  assert.deepEqual([rows.get('940GZZLUCTN')?.status, rows.get('940GZZLUGPK')?.status], ['Learnt', 'Learning']);
  assert.deepEqual([rows.get('940GZZLUHOH')?.status, rows.get('940GZZLUHOH')?.due, rows.get('940GZZLUHOH')?.difficulty, rows.get('940GZZLUHOH')?.recall], ['Not started', null, null, null]);
  assert.equal(rows.get('940GZZLUCTN')?.due, now);
  assert.equal(rows.get('940GZZLUCTN')?.difficulty, 4.04);
  assert.equal(rows.get('940GZZLUCTN')?.recall, scheduler.get_retrievability(state.cards['940GZZLUCTN'], now, false));
  assert.equal(rows.get('940GZZLUBNK')?.difficulty, null);
  assert.equal(rows.get('940GZZLUBNK')?.recall, null);
  assert.equal(getStats({ cards: {} }, now).dueNow, 0);
  assert.equal(JSON.stringify(state), before);
});

const reviewed = fsrs().next(createEmptyCard(now), now, Rating.Good).card;
const pac = '940GZZLUPAC';
const pah = '940GZZLUPAH';

test('selected lines count a shared interchange individually but the overall scope counts it once', () => {
  const selected = new Set(['waterloo-city', 'bakerloo', 'northern']);
  const state = { cards: {
    '940GZZLUWLO': { ...reviewed, scheduled_days: 14 },
    '940GZZLUBNK': { ...reviewed, scheduled_days: 13 },
    '940GZZLUEMB': { ...createEmptyCard(now), scheduled_days: 14 },
    '940GZZLUPIC': { ...reviewed, scheduled_days: 60 },
  } };
  const before = JSON.stringify(state);
  const results = getLineStats(state, selected, now);
  assert.deepEqual(results.map(({ line, total, counts }) => [line.id, total, counts.Learnt, counts.Learning, counts['Not started']]), [
    ['bakerloo', 25, 1, 0, 24], ['northern', 52, 1, 1, 50], ['waterloo-city', 2, 1, 1, 0],
  ]);
  assert.deepEqual(getStats(state, now, codesFor(selected)).counts, { 'Not started': 71, Learning: 1, Learnt: 1 });
  assert.equal(JSON.stringify(state), before);
});

test('line stats use the same projected and independent Paddington schedules as the station table', () => {
  const selected = new Set(['bakerloo', 'circle', 'hammersmith-city']);
  const projected = { cards: { [pah]: { ...reviewed, scheduled_days: 14 } } };
  const legacy = { cards: { ...projected.cards, [pac]: { ...reviewed, scheduled_days: 13 } } };
  const collect = (state: typeof projected) => getLineStats(state, selected, now)
    .map(({ line, total, counts }) => [line.id, total, counts.Learnt, counts.Learning, counts['Not started']]);
  assert.deepEqual(collect(projected), [
    ['bakerloo', 25, 1, 0, 24], ['circle', 35, 1, 0, 34], ['hammersmith-city', 29, 1, 0, 28],
  ]);
  assert.deepEqual(collect(legacy), [
    ['bakerloo', 25, 0, 1, 24], ['circle', 36, 1, 1, 34], ['hammersmith-city', 29, 1, 0, 28],
  ]);
});

test('all 26 selected services retain their own fresh progress totals', () => {
  const selected = new Set(lines.map(({ id }) => id));
  const results = getLineStats({ cards: {} }, selected, now);
  assert.deepEqual(results.map(({ line }) => line.id), [...selected]);
  assert.equal(results.length, 26);
  assert.deepEqual(results.map(({ total }) => total), [
    25, 49, 35, 60, 29, 27, 35, 52, 53, 16, 2, 3, 19, 28, 13, 25, 29, 41, 45, 65, 39, 2, 19, 2, 24, 2,
  ]);
  for (const { counts, total } of results) assert.deepEqual(counts, { 'Not started': total, Learning: 0, Learnt: 0 });
  assert.deepEqual(getLineStats({ cards: {} }, new Set(), now), []);
});
