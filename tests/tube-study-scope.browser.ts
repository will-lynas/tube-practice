import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createEmptyCard, fsrs, Rating } from 'ts-fsrs';
import { codesFor } from '../src/network.ts';
import * as f from './tube-browser.fixture.ts';

before(f.setup);
after(f.teardown);

const pac = '940GZZLUPAC';
const pah = '940GZZLUPAH';
const linesKey = 'tube-trainer:lines:v1';
const yesterday = new Date('2026-05-02T12:00:00Z');
const tomorrow = new Date('2026-05-04T12:00:00Z');
const reviewed = fsrs().next(createEmptyCard(yesterday), yesterday, Rating.Good).card;
const paddingtons = (page: Parameters<typeof f.statsTable>[0]) => f.statsTable(page).getByRole('row').filter({
  has: page.getByRole('rowheader', { name: /^Paddington\b/ }),
});

test('Circle has one fresh Paddington left to enrol, but keeps both raw locations', async t => {
  const cards = Object.fromEntries([...codesFor(new Set(['circle']))]
    .filter(code => code !== pac && code !== pah).map(code => [code, createEmptyCard(tomorrow)]));
  const page = await f.open(t, { legacy: {
    [linesKey]: '["circle"]', [f.progressKey('name')]: JSON.stringify({ version: 1, cards }),
  } });
  await f.svg(page).waitFor();
  const mapCodes = await f.mapCodes(page);
  assert.ok(mapCodes.includes(pac) && mapCodes.includes(pah));
  await f.button(page, 'Learn 1 more').click();
  await f.stage(page, 1).waitFor();
  const enrolled = await f.saved(page, 'name');
  assert.deepEqual(Object.keys(enrolled.cards).filter(code => !Object.hasOwn(cards, code)), [pac]);
  assert.deepEqual(enrolled.reviewLog, []);
});

test('a legacy PAH-only grade counts in Circle without enrolling PAC', async t => {
  const cards = Object.fromEntries([...codesFor(new Set(['circle']))]
    .filter(code => code !== pac).map(code => [code, code === pah ? { ...reviewed, due: tomorrow } : createEmptyCard(tomorrow)]));
  const raw = JSON.stringify({ version: 1, cards });
  const page = await f.open(t, { legacy: { [linesKey]: '["circle"]', [f.progressKey('name')]: raw } });
  await f.heading(page, 'No reviews due').waitFor({ state: 'attached' });
  assert.equal(await page.getByRole('button', { name: /^Learn\b/ }).count(), 0);
  await f.link(page, 'Stats').click();
  await f.statsTable(page).waitFor();
  assert.equal(await paddingtons(page).count(), 1);
  assert.equal(await paddingtons(page).getByRole('rowheader').textContent(), 'Paddington');
  assert.equal(await paddingtons(page).locator('time').getAttribute('datetime'), tomorrow.toISOString());
  assert.equal(await f.stored(page, 'name'), raw);
});

for (const [line, visible, stored] of [['Bakerloo', pac, pah], ['Hammersmith & City', pah, pac]] as const) {
  test(`${line} can review the existing sibling schedule without changing its storage key`, async t => {
    const lineId = line === 'Bakerloo' ? 'bakerloo' : 'hammersmith-city';
    const raw = JSON.stringify({ version: 1, cards: { [stored]: { ...reviewed, due: yesterday } },
      reviewLog: [yesterday.toISOString()], reviewCountries: { 0: stored } });
    const page = await f.open(t, { legacy: { [linesKey]: JSON.stringify([lineId]), [f.progressKey('name')]: raw } });
    await f.answer(page).waitFor();
    assert.deepEqual((await f.mapCodes(page)).filter(code => code === pac || code === pah), [visible]);
    await f.highlight(page, 'target', visible);
    assert.equal(await f.stored(page, 'name'), raw);
    await f.typeAnswer(page, 'Paddington');
    await f.heading(page, /^Correct: Paddington/).waitFor();
    const progress = await f.saved(page, 'name');
    assert.deepEqual(Object.keys(progress.cards), [stored]);
    assert.deepEqual(progress.reviewCountries, { 0: stored, 1: stored });
    const graded = await f.stored(page, 'name');
    await f.link(page, 'Stats').click();
    await f.statsTable(page).waitFor();
    assert.equal(await paddingtons(page).count(), 1);
    assert.equal(await paddingtons(page).locator('time').getAttribute('datetime'), progress.cards[stored].due);
    const picker = page.getByRole('dialog');
    await f.button(page, 'Lines').click();
    await picker.getByRole('checkbox', { name: 'Circle', exact: true }).check();
    await picker.getByRole('button', { name: 'Apply', exact: true }).click();
    await picker.waitFor({ state: 'hidden' });
    assert.equal(await paddingtons(page).getByRole('rowheader').textContent(), 'Paddington');
    assert.equal(await paddingtons(page).locator('time').getAttribute('datetime'), progress.cards[stored].due);
    assert.equal(await f.stored(page, 'name'), graded);
  });
}

test('both legacy Paddington schedules remain reviewable and all attempts stay in Stats', async t => {
  const raw = JSON.stringify({ version: 1, cards: {
    [pac]: { ...reviewed, due: yesterday }, [pah]: { ...reviewed, due: tomorrow },
  }, reviewLog: [yesterday.toISOString(), yesterday.toISOString(), yesterday.toISOString()],
  reviewCountries: { 0: pac, 1: pah, 2: pah }, retryQueue: [pah] });
  const page = await f.open(t, { legacy: { [linesKey]: '["circle"]', [f.progressKey('name')]: raw } });
  await f.answer(page).waitFor();
  await f.link(page, 'Stats').click();
  await f.statsTable(page).waitFor();
  assert.deepEqual((await paddingtons(page).locator('time').evaluateAll(times => times.map(time => time.getAttribute('datetime')))).sort(),
    [yesterday.toISOString(), tomorrow.toISOString()]);
  const reviews = page.getByRole('grid', { name: 'Completed reviews' });
  assert.match(await reviews.locator('button[data-date="2026-05-02"]').getAttribute('aria-label') ?? '', /\b3 attempts\b/);
  assert.equal(await f.stored(page, 'name'), raw);
  await f.link(page, 'Practice').click();
  await f.typeAnswer(page, 'Paddington');
  await f.heading(page, /^Correct: Paddington/).waitFor();
  await f.next(page).click();
  await f.heading(page, 'No reviews due').waitFor({ state: 'attached' });
  assert.equal((await f.saved(page, 'name')).cards[pah].due, tomorrow.toISOString());
  await page.clock.setFixedTime(tomorrow);
  await f.reload(page);
  await page.getByText('Review · 1 due', { exact: true }).waitFor();
  await f.highlight(page, 'target', pah);
  await f.typeAnswer(page, 'Paddington');
  await f.heading(page, /^Correct: Paddington/).waitFor();
  const result = await f.saved(page, 'name');
  assert.deepEqual(result.reviewCountries, { 0: pac, 1: pah, 2: pah, 3: pac, 4: pah });
  assert.equal(result.cards[pah].last_review, tomorrow.toISOString());
  assert.equal(result.cards[pah].reps, reviewed.reps + 1);
  assert.ok(Date.parse(result.cards[pah].due) > +tomorrow);
});
