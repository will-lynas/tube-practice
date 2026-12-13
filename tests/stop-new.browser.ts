import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { createEmptyCard, fsrs, Rating } from 'ts-fsrs';
import * as f from './tube-browser.fixture.ts';

before(f.setup);
after(f.teardown);

const codes = { Bank: '940GZZLUBNK', Waterloo: '940GZZLUWLO' } as const;
const victoria = '940GZZLUVIC';
const chigwell = '940GZZLUCWL';
const yesterday = new Date('2026-05-02T12:00:00.000Z');
const newCard = createEmptyCard(yesterday);
const reviewed = fsrs().next(newCard, yesterday, Rating.Good).card;
const course = { 'tube-trainer:lines:v1': '["waterloo-city"]' };
const stop = (page: Page) => f.button(page, 'Give up for now');

for (const mode of ['name', 'find'] as const) {
  test(`${mode}: ending a new round from feedback returns only the untouched station to the pool`, async t => {
    const other = mode === 'name' ? 'find' : 'name';
    const otherRaw = JSON.stringify({ version: 1, cards: { [codes.Bank]: newCard, [codes.Waterloo]: newCard } }, null, 2);
    const raw = JSON.stringify({ version: 1, cards: { [victoria]: reviewed, [chigwell]: newCard },
      reviewLog: [yesterday.toISOString()], reviewCountries: { 0: victoria }, retryQueue: [victoria],
      metadata: { retained: true } });
    const touch = mode === 'find';
    const page = await f.open(t, { context: touch ? { ...f.phone, colorScheme: 'dark' } : undefined, legacy: {
      ...course, 'tube-trainer:mode:v1': mode, [f.progressKey(mode)]: raw, [f.progressKey(other)]: otherRaw,
    } });
    const start = f.button(page, 'Learn 2 stations');
    await start.waitFor();
    assert.equal(await stop(page).count(), 0);
    await start.click();
    await f.stage(page, 2).waitFor();
    await stop(page).waitFor();
    const target = mode === 'name' ? await page.locator('circle[data-target="true"]').getAttribute('data-code') : null;
    const prompt = mode === 'find' ? await f.heading(page, /^Find /).textContent() : null;
    const entry = Object.entries(codes).find(([name, code]) => code === target || `Find ${name}` === prompt);
    assert.ok(entry);
    const [answer, graded] = entry;
    const untouched = Object.values(codes).find(code => code !== graded);
    assert.ok(untouched);
    if (mode === 'name') await f.typeAnswer(page, answer);
    else {
      await f.pick(page, graded);
      await f.confirm(page).click();
    }
    await f.feedback(page, 'Correct', answer);
    assert.equal(await stop(page).isVisible(), true);
    const saved = await f.stored(page, mode);
    assert.ok(saved);
    const snapshot = f.readSnapshot(saved);
    assert.equal(snapshot.cards[graded].reps, 1);
    assert.equal(snapshot.cards[untouched].reps, 0);
    assert.deepEqual(snapshot.reviewCountries, { 0: victoria, 1: graded });

    if (touch) await stop(page).tap();
    else await stop(page).press('Enter');
    const learn = f.button(page, 'Learn 1 more');
    await learn.waitFor();
    assert.equal(await stop(page).count(), 0);
    const stopped = await f.stored(page, mode);
    assert.ok(stopped);
    const expected = JSON.parse(saved);
    delete expected.cards[untouched];
    assert.deepEqual(JSON.parse(stopped), expected, 'no schedule, history, metadata or out-of-course card changed');
    assert.equal(await f.stored(page, other), otherRaw);

    await f.reload(page);
    await learn.waitFor();
    assert.equal(await f.stored(page, mode), stopped);
    assert.equal(await stop(page).count(), 0);
    await learn.click();
    await f.stage(page, 1).waitFor();
    const resumed = await f.saved(page, mode);
    assert.equal(resumed.cards[untouched].reps, 0);
    assert.deepEqual(resumed.cards[graded], snapshot.cards[graded]);
    assert.deepEqual(resumed.reviewLog, snapshot.reviewLog);
    assert.equal(await f.stored(page, other), otherRaw);
  });
}

test('ending an unanswered new prompt preserves a review that became due in the meantime', async t => {
  const due = new Date('2026-05-04T12:00:00.000Z');
  const seed = { version: 1, cards: { [codes.Bank]: { ...reviewed, due } },
    reviewLog: [yesterday.toISOString()], reviewCountries: { 0: codes.Bank } };
  const page = await f.open(t, { legacy: { ...course, [f.progressKey('name')]: JSON.stringify(seed) } });
  await f.button(page, 'Learn 1 more').click();
  await f.stage(page, 1).waitFor();
  await f.highlight(page, 'target', codes.Waterloo);
  await f.answer(page).fill('Waterloo'); // Do not submit the typed answer.
  await page.clock.setFixedTime(due);
  await stop(page).click();

  const review = page.getByText('Review · 1 due', { exact: true });
  await review.waitFor();
  await f.highlight(page, 'target', codes.Bank);
  assert.equal(await stop(page).count(), 0);
  const stopped = await f.stored(page, 'name');
  assert.ok(stopped);
  assert.deepEqual(JSON.parse(stopped), JSON.parse(JSON.stringify(seed)));
  await f.reload(page);
  await review.waitFor();
  assert.equal(await f.stored(page, 'name'), stopped);

  await f.typeAnswer(page, 'Bank');
  await f.feedback(page, 'Correct', 'Bank');
  assert.equal(await stop(page).count(), 0, 'review feedback must not offer a new-round action');
  await f.next(page).click();
  await f.button(page, 'Learn 1 more').waitFor();
});

test('leaving the last new-card feedback keeps the completed batch without changing progress', async t => {
  const page = await f.open(t, { legacy: { ...course,
    [f.progressKey('name')]: JSON.stringify({ version: 1, cards: { [codes.Bank]: newCard } }),
  } });
  await f.stage(page, 1).waitFor();
  await f.typeAnswer(page, 'Bank');
  await f.feedback(page, 'Correct', 'Bank');
  const saved = await f.stored(page, 'name');
  await stop(page).click();
  await f.button(page, 'Learn 1 more').waitFor();
  assert.equal(await f.stored(page, 'name'), saved);
  assert.equal(await stop(page).count(), 0);
});

test('ending a batch after a clock correction still returns its unanswered slots', async t => {
  const page = await f.open(t, { legacy: course });
  await f.button(page, 'Learn 2 stations').click();
  await f.stage(page, 2).waitFor();
  await page.clock.setFixedTime(yesterday);
  await stop(page).click();
  await f.button(page, 'Learn 2 stations').waitFor();
  assert.deepEqual((await f.saved(page, 'name')).cards, {});
});
