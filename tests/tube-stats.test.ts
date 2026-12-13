import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmptyCard, fsrs, Rating } from 'ts-fsrs';
import { counties } from '../src/counties.ts';
import { getStats } from '../src/stats-data.ts';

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
