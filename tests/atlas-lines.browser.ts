import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { createEmptyCard, Rating, fsrs } from 'ts-fsrs';
import { answer, button, focused, link, open, phone, progressKey, reload, setMode, setup, statsTable, storage, stored, suggestions, teardown, today, visible } from './tube-browser.fixture.ts';
import { codesFor, lines, tubeLines } from '../src/network.ts';

before(setup);
after(teardown);

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Lines', exact: true });
const action = (page: Page, name: string) => dialog(page).getByRole('button', { name, exact: true });
const checkbox = (page: Page, name: string) => dialog(page).getByRole('checkbox', { name, exact: true });
const selectedCount = (page: Page) => dialog(page).getByRole('status');
async function openLines(page: Page) {
  await visible(button(page, 'Lines'), 'Practice and Stats must have a Lines button');
  await button(page, 'Lines').click();
  await dialog(page).waitFor();
}
function locationsLabel(...ids: string[]) {
  const count = codesFor(new Set(ids)).size;
  return `${count} ${count === 1 ? 'location' : 'locations'} selected`;
}

async function applyLines(page: Page, ...ids: string[]) {
  await openLines(page);
  await action(page, 'None').click();
  for (const id of ids) await dialog(page).locator(`input[data-line-id="${id}"]`).check();
  await action(page, 'Apply').click();
  await dialog(page).waitFor({ state: 'hidden' });
}

test('mobile line picker previews its scope and only applies nonempty choices', async t => {
  const page = await open(t, { context: { ...phone, viewport: { width: 320, height: 520 } } });
  await openLines(page);
  assert.equal(await selectedCount(page).textContent(), locationsLabel(...tubeLines));
  assert.ok(await checkbox(page, 'Underground').isChecked());
  assert.equal(await checkbox(page, 'Underground').getAttribute('data-network'), 'Underground');
  assert.equal(await checkbox(page, 'DLR').isChecked(), false);
  assert.ok(await checkbox(page, 'DLR').evaluate(el => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return document.elementFromPoint(x + width / 2, y + height / 2) === el;
  }), 'DLR must be available without scrolling');
  for (const rect of [await dialog(page).boundingBox(), await action(page, 'Apply').boundingBox()]) {
    assert.ok(rect && rect.x >= 0 && rect.x + rect.width <= 320 && rect.y >= 0 && rect.y + rect.height <= 520);
  }
  await action(page, 'None').tap();
  assert.equal(await selectedCount(page).textContent(), '0 locations selected');
  assert.equal(await action(page, 'Apply').isEnabled(), false);
  await checkbox(page, 'Other rail').tap();
  assert.ok(await checkbox(page, 'DLR').isChecked());
  assert.equal(await selectedCount(page).textContent(), locationsLabel(...lines.filter(line => line.group === 'Other rail').map(line => line.id)));
  await checkbox(page, 'DLR').tap();
  assert.ok(await checkbox(page, 'Other rail').evaluate(input => input instanceof HTMLInputElement && input.indeterminate));
  await action(page, 'All').tap();
  assert.equal(await selectedCount(page).textContent(), locationsLabel(...lines.map(line => line.id)));
  await action(page, 'Tube only').tap();
  assert.equal(await selectedCount(page).textContent(), locationsLabel(...tubeLines));
  await action(page, 'None').tap();
  await checkbox(page, 'DLR').tap();
  await page.keyboard.press('Escape');
  await dialog(page).waitFor({ state: 'hidden' });
  await focused(button(page, 'Lines'));
  await openLines(page);
  assert.equal(await selectedCount(page).textContent(), locationsLabel(...tubeLines));
  await action(page, 'None').tap();
  await checkbox(page, 'DLR').tap();
  await action(page, 'Apply').tap();
  await dialog(page).waitFor({ state: 'hidden' });
  await focused(button(page, 'Lines'));
  await reload(page);
  await openLines(page);
  assert.equal(await selectedCount(page).textContent(), locationsLabel('dlr'));
  assert.ok(await checkbox(page, 'DLR').isChecked());
  assert.equal(await checkbox(page, 'Underground').isChecked(), false);
  await action(page, 'Cancel').tap();
  await page.getByRole('link', { name: 'Stats', exact: true }).tap();
  await statsTable(page).waitFor();
  assert.equal(await statsTable(page).locator('tbody tr').count(), codesFor(new Set(['dlr'])).size);
});

const now = new Date(today.instant);
const yesterday = new Date(+now - 86_400_000);
const scheduler = fsrs({ enable_fuzz: false });
const reviewed = { ...scheduler.next(createEmptyCard(yesterday), yesterday, Rating.Good).card, due: now };
const victoria = '940GZZLUVIC';
const lewisham = '940GZZDLLEW';
const mildmayHampstead = '910GWHMDSTD';
const tubeHampstead = '940GZZLUWHP';

test('typed shared names accept the scoped extra station and preserve its v1 attribution on reload', async t => {
  const nameDeck = JSON.stringify({ version: 1, cards: { [mildmayHampstead]: reviewed, [tubeHampstead]: reviewed } });
  const page = await open(t, { legacy: { [progressKey('name')]: nameDeck } });
  await applyLines(page, 'mildmay');
  const input = answer(page);
  await visible(input, 'The enrolled Overground station must hydrate in the existing deck');
  await input.fill('West Hampstead');
  assert.equal(await suggestions(page).getByRole('option').count(), 1);
  await input.press('Escape');
  await input.press('Enter');
  await page.getByRole('heading', { name: /^Correct: West Hampstead/ }).waitFor();
  const raw = await stored(page, 'name');
  assert.ok(raw);
  const result = JSON.parse(raw);
  assert.deepEqual(result.reviewCountries, { 0: mildmayHampstead });
  assert.deepEqual(result.cards[tubeHampstead], JSON.parse(nameDeck).cards[tubeHampstead]);
  await reload(page);
  await link(page, 'Stats').click();
  await statsTable(page).getByRole('rowheader', { name: /^West Hampstead/ }).waitFor();
  assert.deepEqual(await storage(page), [raw, null]);
});

test('switching lines discards old controls and isolates scheduled prompts and both calendars', async t => {
  const lewishamDue = new Date(+now + 86_400_000);
  const findDeck = JSON.stringify({
    version: 1, cards: { [victoria]: reviewed, [lewisham]: { ...reviewed, due: lewishamDue } },
    retryQueue: [lewisham], reviewLog: [today.instant, today.instant, today.instant], reviewCountries: { 0: victoria, 1: lewisham },
  });
  const page = await open(t, { legacy: { [progressKey('find')]: findDeck } });
  await setMode(page, 'find');
  await page.getByRole('heading', { name: 'Find Victoria', exact: true }).waitFor();
  const staleSkip = await button(page, 'Don’t know').elementHandle();
  assert.ok(staleSkip);
  await applyLines(page, 'dlr');
  await staleSkip.evaluate(el => { if (el instanceof HTMLButtonElement) el.click(); });
  await page.getByRole('heading', { name: 'No reviews due', exact: true }).waitFor();
  assert.equal(await page.locator('#trainer time').getAttribute('datetime'), lewishamDue.toISOString());
  assert.deepEqual(await storage(page), [null, findDeck]);

  await link(page, 'Stats').click();
  await statsTable(page).getByRole('rowheader', { name: 'Lewisham', exact: true }).waitFor();
  assert.equal(await statsTable(page).getByRole('rowheader', { name: 'Victoria', exact: true }).count(), 0);
  const tile = (calendar: string, day: string) => page.getByRole('grid', { name: calendar, exact: true }).locator(`button[data-date="${day}"]`);
  assert.match(await tile('Completed reviews', today.day).getAttribute('aria-label') ?? '', /\b1 attempt\b/i);
  assert.match(await tile('Reviews due', today.day).getAttribute('aria-label') ?? '', /\b0\b/);
  const tomorrow = lewishamDue.toISOString().slice(0, 10);
  assert.match(await tile('Reviews due', tomorrow).getAttribute('aria-label') ?? '', /\b1 card due\b/i);
  await applyLines(page, ...tubeLines);
  assert.match(await tile('Completed reviews', today.day).getAttribute('aria-label') ?? '', /\b2 attempts\b/i);
  assert.match(await tile('Reviews due', today.day).getAttribute('aria-label') ?? '', /\b1 card due\b/i);
  await applyLines(page, 'dlr');
  await page.clock.setFixedTime(lewishamDue);
  await link(page, 'Practice').click();
  await page.getByRole('heading', { name: 'Find Lewisham', exact: true }).waitFor();
  await page.getByText('Review · 1 due', { exact: true }).waitFor();
  assert.deepEqual(await storage(page), [null, findDeck]);
});

test('DLR onboarding never enrolls an inactive location or runs a detached Learn control', async t => {
  const page = await open(t);
  const oldLearn = await button(page, 'Learn 5 stations').elementHandle();
  assert.ok(oldLearn);
  await applyLines(page, 'dlr');
  await oldLearn.evaluate(el => { if (el instanceof HTMLButtonElement) el.click(); });
  assert.equal(await stored(page, 'name'), null);
  assert.equal(await page.evaluate(() => Object.keys(localStorage).some(key => key.startsWith('tube-trainer:pending:'))), false);

  const dlr = codesFor(new Set(['dlr']));
  const count = Math.min(5, dlr.size);
  await button(page, `Learn ${count} stations`).click();
  const input = answer(page);
  await input.waitFor();
  const raw = await stored(page, 'name');
  assert.ok(raw);
  const enrolled = Object.keys(JSON.parse(raw).cards);
  assert.equal(enrolled.length, count);
  assert.ok(enrolled.every(code => dlr.has(code)));
  await input.fill('Acton Town');
  assert.equal(await suggestions(page).count(), 0);
  await input.press('Enter');
  await page.getByText('Enter a full station name or choose a suggestion.', { exact: true }).waitFor();
  assert.deepEqual(await storage(page), [raw, null]);
});

test('a held progress lock prevents a scope commit until the original write settles', async t => {
  const page = await open(t);
  const key = progressKey('name');
  const holder = await page.context().newPage();
  await holder.route('**/__atlas-test-lock', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await holder.goto(new URL('/__atlas-test-lock', page.url()).href);
  await holder.evaluate(key => new Promise<void>(ready => {
    void navigator.locks.request(key, () => new Promise<void>(() => ready()));
  }), key);
  try {
    await button(page, 'Learn 5 stations').click();
    await page.waitForFunction(async key => (await navigator.locks.query()).pending?.some(lock => lock.name === key), key);
    await openLines(page);
    await action(page, 'None').click();
    // Use a disjoint scope so none of the first batch can remain active.
    await checkbox(page, 'RB6').check();
    assert.equal(await action(page, 'Apply').isEnabled(), false);
    assert.equal(await page.evaluate(() => localStorage.getItem('tube-trainer:lines:v1')), null);
  } finally { await holder.close(); }
  await action(page, 'Apply').click();
  await dialog(page).waitFor({ state: 'hidden' });
  const raw = await stored(page, 'name');
  assert.ok(raw);
  const enrolled = Object.keys(JSON.parse(raw).cards);
  assert.equal(enrolled.length, 5);
  assert.ok(enrolled.every(code => codesFor(new Set(tubeLines)).has(code)));
  assert.ok(enrolled.every(code => !codesFor(new Set(['rb6'])).has(code)));
  assert.equal(await answer(page).count(), 0, 'No prompt from the old scope may appear after Apply');
  assert.equal(await page.locator('#trainer').getAttribute('data-screen'), 'idle');
  assert.equal(await stored(page, 'name'), raw);
});
