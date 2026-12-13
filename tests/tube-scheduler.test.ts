import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEmptyCard, fsrs, Rating, State } from 'ts-fsrs';
import * as engine from '../src/engine.ts';
import type { Progress } from '../src/engine.ts';

const now = new Date('2026-01-01T12:00:00Z');
const empty: Progress = { version: 1, cards: {} };
const codes = ['940GZZLUCTN', '940GZZLUCTN', '940GZZLUGPK', '940GZZLUBNK', '940GZZLUHOH', '940GZZLUHAI', '940GZZLUSWK', '940GZZLUWSM'];
const firstFive = ['940GZZLUCTN', '940GZZLUGPK', '940GZZLUBNK', '940GZZLUHOH', '940GZZLUHAI'];

function card(state: Progress, code: string) {
  const result = state.cards[code];
  assert.ok(result, `Missing FSRS card for ${code}`);
  return result;
}

test('enrolls up to five unseen stations in order, due immediately (Flags parity)', () => {
  assert.equal(typeof engine.addFive, 'function', 'Enrollment not implemented');
  const first = engine.addFive(empty, codes, now);
  assert.deepEqual(engine.knownCodes(empty), []);
  assert.deepEqual(engine.getDue(empty, now), []);
  assert.equal(engine.nextDue(empty), null);
  assert.deepEqual(engine.knownCodes(first), firstFive);
  assert.deepEqual(engine.getDue(first, now), firstFive);
  assert.deepEqual(engine.getDue(first, new Date(+now - 1)), []);
  assert.deepEqual(engine.nextDue(first), now);
  assert.deepEqual(card(first, '940GZZLUCTN'), createEmptyCard(now));

  const later = new Date('2026-01-02T12:00:00Z');
  const second = engine.addFive(first, codes, later);
  assert.deepEqual(engine.knownCodes(second), [...firstFive, '940GZZLUSWK', '940GZZLUWSM']);
  assert.deepEqual(engine.getDue(second, now), firstFive);
  assert.deepEqual(engine.getDue(second, later), engine.knownCodes(second));
  assert.deepEqual(engine.addFive(second, codes, later), second);
  const allowed = new Set(['940GZZLUSWK', '940GZZLUWSM']);
  assert.deepEqual(engine.getDue(second, later, allowed), ['940GZZLUSWK', '940GZZLUWSM']);
  assert.deepEqual(engine.nextDue(second, allowed), later);
});

test('a correct first answer goes straight to review in two days', () => {
  const [code] = firstFive;
  const enrolled = engine.addFive(empty, [code], now);
  const updated = engine.recordAttempt(enrolled, code, true, now);
  const good = card(updated, code);
  assert.equal(good.state, State.Review);
  assert.equal(good.due.toISOString(), '2026-01-03T12:00:00.000Z');
  assert.deepEqual(engine.getDue(updated, new Date(+good.due - 1)), []);
  assert.deepEqual(engine.getDue(updated, good.due), [code]);
  assert.deepEqual(updated.reviewLog, [now.toISOString()]);
  assert.deepEqual(updated.reviewCountries, { 0: code });
  assert.strictEqual(engine.recordAttempt(updated, '940GZZLUSWK', false, now), updated);
});

test('Again always counts and schedules ten minutes; a due Good after a miss schedules one day', () => {
  const [code] = firstFive;
  const enrolled = engine.addFive(empty, [code], now);
  const missed = engine.recordAttempt(enrolled, code, false, now);
  const again = card(missed, code);
  assert.equal(again.state, State.Learning);
  assert.equal(again.due.toISOString(), '2026-01-01T12:10:00.000Z');
  assert.equal(missed.retryQueue, undefined);
  assert.deepEqual(engine.getDue(missed, new Date(+again.due - 1)), []);
  assert.deepEqual(engine.getDue(missed, again.due), [code]);
  const repeated = engine.recordAttempt(missed, code, false, again.due);
  assert.equal(card(repeated, code).due.toISOString(), '2026-01-01T12:20:00.000Z');
  assert.equal(card(repeated, code).reps, 2);
  assert.equal(repeated.retryQueue, undefined);
  const good = engine.recordAttempt(missed, code, true, again.due);
  assert.equal(card(good, code).state, State.Review);
  assert.equal(card(good, code).due.toISOString(), '2026-01-02T12:10:00.000Z');
  assert.equal(card(good, code).reps, 2);
  for (const updated of [repeated, good]) {
    assert.deepEqual(updated.reviewLog, [now.toISOString(), again.due.toISOString()]);
    assert.deepEqual(updated.reviewCountries, { 0: code, 1: code });
  }
});

const defaultScheduler = fsrs({ enable_fuzz: false });

test('legacy learning step 1 keeps its saved due time and starts a ten-minute step when missed', () => {
  const code = firstFive[0], untouched = firstFive[1];
  const legacy = defaultScheduler.next(createEmptyCard(now), now, Rating.Good).card;
  assert.equal(legacy.state, State.Learning);
  assert.equal(legacy.learning_steps, 1);
  assert.equal(legacy.due.toISOString(), '2026-01-01T12:10:00.000Z');
  const other = { ...legacy, due: new Date('2026-01-05T12:00:00Z') };
  const original: Progress = { version: 1, cards: { [code]: legacy, [untouched]: other }, retryQueue: [code, untouched],
    reviewLog: [now.toISOString()], reviewCountries: { 0: code } };
  const before = JSON.stringify(original);
  assert.deepEqual(engine.getDue(original, new Date(+legacy.due - 1)), []);
  assert.deepEqual(engine.nextDue(original), legacy.due);
  assert.deepEqual(engine.getDue(original, legacy.due), [code]);

  const missed = engine.recordAttempt(original, code, false, legacy.due);
  assert.equal(card(missed, code).state, State.Learning);
  assert.equal(card(missed, code).learning_steps, 0);
  assert.equal(card(missed, code).due.toISOString(), '2026-01-01T12:20:00.000Z');

  const right = engine.recordAttempt(original, code, true, legacy.due);
  assert.equal(card(right, code).state, State.Review);
  assert.equal(card(right, code).due.toISOString(), '2026-01-03T12:10:00.000Z');
  for (const updated of [missed, right]) {
    assert.equal(card(updated, code).reps, legacy.reps + 1);
    assert.deepEqual(card(updated, code).last_review, legacy.due);
    assert.strictEqual(card(updated, untouched), other);
    assert.deepEqual(updated.reviewLog, [now.toISOString(), legacy.due.toISOString()]);
    assert.deepEqual(updated.reviewCountries, { 0: code, 1: code });
  }
  assert.equal(JSON.stringify(original), before, 'Neither grade mutates the saved snapshot');
});

test('Review and Relearning grades match 90% retention with one ten-minute relearning step', () => {
  const code = firstFive[0];
  const learning = defaultScheduler.next(createEmptyCard(now), now, Rating.Good).card;
  const review = defaultScheduler.next(learning, learning.due, Rating.Good).card;
  const relearning = defaultScheduler.next(review, review.due, Rating.Again).card;
  const scheduler = fsrs({ enable_fuzz: false, request_retention: 0.9, learning_steps: ['10m'], relearning_steps: ['10m'] });
  assert.equal(review.state, State.Review);
  assert.equal(relearning.state, State.Relearning);
  for (const current of [review, relearning]) {
    for (const correct of [true, false]) {
      const state: Progress = { version: 1, cards: { [code]: current } };
      const expected = scheduler.next(current, current.due, correct ? Rating.Good : Rating.Again).card;
      assert.deepEqual(card(engine.recordAttempt(state, code, correct, current.due), code), expected);
      if (!correct) assert.equal(+expected.due - +current.due, 600_000);
    }
  }
});

test('heatmap counts every attempt but displays only the latest scheduled due for each reviewed station', () => {
  assert.equal(typeof engine.getHeatmapData, 'function', 'Calendar projection not implemented');
  const enrolled = engine.addFive(empty, firstFive, now);
  assert.deepEqual(engine.getHeatmapData(enrolled), { reviews: [], due: [] });
  const missed = engine.recordAttempt(enrolled, '940GZZLUCTN', false, now);
  const learnedAt = card(missed, '940GZZLUCTN').due;
  const reviewedGreenwich = engine.recordAttempt(missed, '940GZZLUGPK', true, now);
  const corrected = engine.recordAttempt(reviewedGreenwich, '940GZZLUCTN', true, learnedAt);
  const reviewTime = card(corrected, '940GZZLUCTN').due;
  const rescheduled = engine.recordAttempt(corrected, '940GZZLUCTN', true, reviewTime);
  assert.deepEqual(engine.getHeatmapData(rescheduled), {
    reviews: [{ at: now.toISOString() }, { at: now.toISOString() }, { at: learnedAt.toISOString() }, { at: reviewTime.toISOString() }],
    due: [{ at: card(rescheduled, '940GZZLUCTN').due }, { at: card(rescheduled, '940GZZLUGPK').due }],
  });
  assert.deepEqual(engine.getHeatmapData(rescheduled, new Set(['940GZZLUGPK'])), {
    reviews: [{ at: now.toISOString() }], due: [{ at: card(rescheduled, '940GZZLUGPK').due }],
  });
});

test('recall is absent for new cards and uses the Flags FSRS retrievability for reviewed cards', () => {
  assert.equal(typeof engine.getRecallNow, 'function', 'Recall projection not implemented');
  const enrolled = engine.addFive(empty, firstFive, now);
  const first = engine.recordAttempt(enrolled, '940GZZLUCTN', true, now);
  const graduated = engine.recordAttempt(first, '940GZZLUCTN', true, card(first, '940GZZLUCTN').due);
  const learned = card(graduated, '940GZZLUCTN');
  assert.equal(engine.getRecallNow(card(enrolled, '940GZZLUCTN'), now), null);
  assert.equal(engine.getRecallNow(learned, learned.due), fsrs({ enable_fuzz: false }).get_retrievability(learned, learned.due, false));
});
