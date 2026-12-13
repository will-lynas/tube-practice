import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { createEmptyCard, fsrs, Rating, State } from 'ts-fsrs';
import * as f from './tube-browser.fixture.ts';

before(f.setup);
after(f.teardown);

const bank = '940GZZLUBNK', name = 'Bank';
const now = new Date(f.today.instant);
const tenMinutesLater = '2026-05-03T12:10:00.000Z';
const review = (page: Page) => page.getByText('Review · 1 due', { exact: true });

async function correct(page: Page, mode: f.Mode) {
  if (mode === 'find') {
    await f.findPrompt(page, name);
    await f.pick(page, bank);
    await f.confirm(page).click();
  } else {
    await f.answer(page).waitFor();
    await f.typeAnswer(page, name);
  }
  await f.feedback(page, 'Correct', name);
}

async function noReviews(page: Page, due: string) {
  await f.heading(page, 'No reviews due').waitFor({ state: 'attached' });
  assert.equal(await page.locator('time').getAttribute('datetime'), due);
  assert.equal(await f.answer(page).count(), 0);
  assert.equal(await f.heading(page, /^Find /).count(), 0);
  assert.equal(await page.getByText(/^Retry ·/).count(), 0);
}

for (const mode of ['name', 'find'] as const) {
  const seed = { 'tube-trainer:mode:v1': mode,
    [f.progressKey(mode)]: JSON.stringify({ version: 1, cards: { [bank]: createEmptyCard(now) } }) };
  const other = mode === 'name' ? 'find' : 'name';
  test(`${mode}: first correct answer stays out of Practice for two days`, async t => {
    const page = await f.open(t, { legacy: seed });
    await correct(page, mode);
    const { cards, reviewLog, reviewCountries } = await f.saved(page, mode);
    assert.equal(cards[bank].due, '2026-05-05T12:00:00.000Z');
    assert.equal(cards[bank].state, State.Review);
    assert.equal(cards[bank].reps, 1);
    assert.deepEqual(reviewLog, [f.today.instant]);
    assert.deepEqual(reviewCountries, { 0: bank });
    assert.equal(await f.stored(page, other), null);
    await page.clock.setFixedTime(new Date(tenMinutesLater));
    await f.next(page).click();
    await noReviews(page, cards[bank].due);
  });

  test(`${mode}: ${mode === 'name' ? 'miss' : 'skip'} is graded and excluded until its ten-minute due time`, async t => {
    const page = await f.open(t, { legacy: seed });
    if (mode === 'name') {
      await f.answer(page).waitFor();
      await f.typeAnswer(page, 'Victoria');
      await f.feedback(page, 'Not quite', name);
    } else {
      await f.findPrompt(page, name);
      await f.button(page, 'Don’t know').click();
      await f.feedback(page, 'Skipped', name);
    }
    const missedBytes = await f.stored(page, mode);
    assert.ok(missedBytes);
    assert.equal(JSON.parse(missedBytes).retryQueue, undefined);
    const missed = f.readSnapshot(missedBytes);
    assert.equal(missed.cards[bank].due, tenMinutesLater);
    assert.equal(missed.cards[bank].state, State.Learning);
    assert.equal(missed.cards[bank].reps, 1);
    assert.deepEqual(missed.reviewLog, [f.today.instant]);
    await f.next(page).click();
    await noReviews(page, tenMinutesLater);
    await page.clock.setFixedTime(new Date('2026-05-03T12:09:59.999Z'));
    await f.reload(page);
    await noReviews(page, tenMinutesLater);
    assert.equal(await f.stored(page, mode), missedBytes);

    await page.clock.setFixedTime(new Date(tenMinutesLater));
    await f.reload(page);
    await review(page).waitFor();
    await correct(page, mode);
    const updated = await f.saved(page, mode);
    assert.equal(updated.cards[bank].due, '2026-05-04T12:10:00.000Z');
    assert.equal(updated.cards[bank].state, State.Review);
    assert.equal(updated.cards[bank].reps, 2);
    assert.deepEqual(updated.reviewLog, [f.today.instant, tenMinutesLater]);
    assert.deepEqual(updated.reviewCountries, { 0: bank, 1: bank });
    assert.equal(await f.stored(page, other), null);
  });
}

test('legacy due cards join the same random review pool as other due cards', async t => {
  const victoria = '940GZZLUVIC', westminster = '940GZZLUWSM';
  const then = new Date('2026-05-02T12:00:00.000Z');
  const reviewed = fsrs().next(createEmptyCard(then), then, Rating.Good).card;
  const raw = JSON.stringify({ version: 1, cards: {
    [bank]: { ...reviewed, due: now }, [victoria]: { ...reviewed, due: now },
    [westminster]: { ...reviewed, due: new Date(+now + 1) },
  }, retryQueue: [victoria, westminster] });
  for (const [draw, expected] of [[0, 'Bank'], [0.99, 'Victoria']] as const) {
    const page = await f.open(t, { draw, legacy: { 'tube-trainer:mode:v1': 'find', [f.progressKey('find')]: raw } });
    await f.findPrompt(page, expected);
    await page.getByText('Review · 2 due', { exact: true }).waitFor();
    assert.equal(await f.stored(page, 'find'), raw);
  }
});

test('legacy pending grade replays byte-for-byte; an old queued learning card becomes eligible only when due', async t => {
  const previous = '2026-05-03T11:51:00.000Z';
  const due = '2026-05-03T12:01:00.000Z';
  const then = new Date(previous);
  const original = createEmptyCard(then);
  const legacy = fsrs({ enable_fuzz: false }).next(original, then, Rating.Good).card;
  assert.equal(legacy.learning_steps, 1);
  assert.equal(legacy.due.toISOString(), due);
  const before = JSON.stringify({ version: 1, cards: { [bank]: original }, extension: { retained: true } }, null, 2);
  const recorded = JSON.stringify({ version: 1, cards: { [bank]: legacy }, retryQueue: [bank],
    reviewLog: [previous], reviewCountries: { 0: bank }, extension: { retained: true } }, null, 2);
  const pending = 'tube-trainer:pending:legacy-first-recall';
  const page = await f.open(t, { legacy: {
    'tube-trainer:mode:v1': 'find', [f.progressKey('find')]: before, [f.progressKey('name')]: recorded,
  } });
  await page.evaluate(([key, bytes]) => localStorage.setItem(key, bytes),
    [pending, JSON.stringify({ version: 1, mode: 'find', before, after: recorded })]);
  await f.reload(page);
  await noReviews(page, due);
  assert.deepEqual(await f.storage(page), [recorded, recorded]);
  assert.equal(await page.evaluate(key => localStorage.getItem(key), pending), null);

  await page.clock.setFixedTime(new Date(due));
  await f.reload(page);
  await f.findPrompt(page, name);
  await review(page).waitFor();
  assert.deepEqual(await f.storage(page), [recorded, recorded]);
  await f.button(page, 'Don’t know').click();
  await f.feedback(page, 'Skipped', name);
  const raw = await f.stored(page, 'find');
  assert.ok(raw);
  const missed = f.readSnapshot(raw);
  assert.equal(missed.cards[bank].due, '2026-05-03T12:11:00.000Z');
  assert.equal(missed.cards[bank].state, State.Learning);
  assert.equal(missed.cards[bank].learning_steps, 0);
  assert.equal(missed.cards[bank].reps, 2);
  assert.deepEqual(missed.reviewLog, [previous, due]);
  assert.deepEqual(missed.reviewCountries, { 0: bank, 1: bank });
  assert.deepEqual(JSON.parse(raw).extension, { retained: true });
  await f.reload(page);
  await noReviews(page, missed.cards[bank].due);
  assert.deepEqual(await f.storage(page), [recorded, raw]);
});
