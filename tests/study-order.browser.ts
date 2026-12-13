import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { createEmptyCard, fsrs, Rating } from 'ts-fsrs';
import { button, feedback, findPrompt, highlight, link, next, open, pick, progressKey, recall, reload,
  setMode, setup, stage, start, stored, teardown, today, typeAnswer } from './tube-browser.fixture.ts';

before(setup);
after(teardown);

async function selectOnly(page: Page, line: string) {
  await button(page, 'Lines').click();
  const panel = page.getByRole('dialog');
  await panel.getByRole('button', { name: 'None', exact: true }).click();
  await panel.getByRole('checkbox', { name: line, exact: true }).check();
  await panel.getByRole('button', { name: 'Apply', exact: true }).click();
  await panel.waitFor({ state: 'hidden' });
}

const samples = [
  { line: 'DLR', mode: 'name', expected: ['940GZZLUBNK', '940GZZLUCYF', '940GZZLUSTD', '940GZZDLGRE', '940GZZLUCGT'] },
  { line: 'RB6', mode: 'find', expected: ['930GEMB', '930GLBR', '930GWMP', '930GTMP', '930GWMR'] },
] as const;

for (const { line, mode, expected } of samples) {
  test(`${line} alone enrols its useful stops first with flexible ordering in ${mode} mode`, async t => {
    const orders: string[][] = [];
    for (const draw of [0, 0.99]) {
      const page = await open(t, { draw });
      await selectOnly(page, line);
      if (mode === 'find') await setMode(page, mode);
      await start(page);
      await stage(page, 5).waitFor();
      if (mode === 'name') await recall(page);
      const bytes = await stored(page, mode);
      assert.ok(bytes);
      const codes = Object.keys(JSON.parse(bytes).cards);
      assert.deepEqual(new Set(codes), new Set(expected));
      assert.equal(await stored(page, mode === 'name' ? 'find' : 'name'), null);
      orders.push(codes);
    }
    assert.notDeepEqual(orders[0], orders[1]);
  });
}

const bank = '940GZZLUBNK';
const chigwell = '940GZZLUCWL';
const ruislipGardens = '940GZZLURSG';
const victoria = '940GZZLUVIC';
const offCourse = '910GRDNGSTN'; // Reading is not part of the default Tube course.
const enrolled = new Date('2026-04-20T12:00:00Z');
const fresh = createEmptyCard(enrolled);
const reviewed = { ...fsrs().next(fresh, enrolled, Rating.Good).card, due: new Date('2026-05-04T12:00:00Z') };

for (const mode of ['name', 'find'] as const) {
  test(`${mode}: replace only the attempted slot of an old local queue with a central station`, async t => {
    const seed = {
      version: 1,
      cards: {
        [chigwell]: fresh,
        [ruislipGardens]: fresh,
        [offCourse]: fresh,
        // Of the first band only Bank is still eligible. Keep a pending retry
        // and a future schedule in the same deck to check they stay intact.
        ...Object.fromEntries(['LVT', 'WLO', 'LNB', 'VIC', 'KSX', 'PAC', 'OXC', 'TCR', 'FCN', 'BND', 'EUS']
          .map(id => [`940GZZLU${id}`, reviewed])),
      },
      reviewLog: [enrolled.toISOString(), enrolled.toISOString()],
      reviewCountries: { 1: victoria },
      retryQueue: [victoria],
      metadata: { retained: 'legacy' },
    };
    const raw = JSON.stringify(seed);
    const other = mode === 'name' ? 'find' : 'name';
    const otherRaw = JSON.stringify({ version: 1, cards: { [bank]: fresh } });
    const page = await open(t, { legacy: {
      [progressKey(mode)]: raw, [progressKey(other)]: otherRaw, 'tube-trainer:mode:v1': mode,
    } });
    const storage = () => page.evaluate(() => ({ ...localStorage }));
    const expected = { [progressKey(mode)]: raw, [progressKey(other)]: otherRaw, 'tube-trainer:mode:v1': mode };
    async function prompt() {
      await stage(page, 2).waitFor();
      if (mode === 'name') await highlight(page, 'target', bank);
      else await findPrompt(page, 'Bank');
      assert.deepEqual(await storage(), expected, 'showing a projected lesson must not write progress or an intent');
    }
    await prompt();
    await link(page, 'Stats').click();
    await link(page, 'Practice').click();
    await prompt();
    await reload(page);
    await prompt();

    if (mode === 'name') await typeAnswer(page, 'Bank');
    else {
      await pick(page, bank);
      await button(page, 'Confirm').waitFor();
      assert.deepEqual(await storage(), expected, 'selecting an answer is not confirmation');
      await button(page, 'Confirm').click();
    }
    await feedback(page, 'Correct', 'Bank');
    const after = await stored(page, mode);
    assert.ok(after);
    const graded = JSON.parse(after);
    const untouched = JSON.parse(raw);
    delete untouched.cards[chigwell];
    assert.equal(graded.cards[bank].last_review, today.instant);
    assert.equal(graded.cards[bank].reps, 1);
    delete graded.cards[bank];
    assert.deepEqual(graded, { ...untouched, reviewLog: [...seed.reviewLog, today.instant],
      reviewCountries: { ...seed.reviewCountries, 2: bank } });
    assert.equal(await stored(page, other), otherRaw);
    await next(page).click();
    await stage(page, 1).waitFor();
    const currentPrompt = () => mode === 'name'
      ? page.locator('circle[data-target="true"]').getAttribute('data-code')
      : page.locator('#screen-title').textContent();
    const nextPrompt = await currentPrompt();
    assert.notEqual(nextPrompt, mode === 'name' ? ruislipGardens : 'Find Ruislip Gardens');
    await reload(page);
    await stage(page, 1).waitFor();
    assert.equal(await currentPrompt(), nextPrompt);
    assert.equal(await stored(page, mode), after);
  });
}

test('a queued central station moves ahead of a local slot without unenrolling either', async t => {
  const raw = JSON.stringify({ version: 1, cards: { [chigwell]: fresh, [victoria]: fresh } });
  const page = await open(t, { legacy: { [progressKey('name')]: raw } });
  await stage(page, 2).waitFor();
  await highlight(page, 'target', victoria);
  assert.equal(await stored(page, 'name'), raw);
  await typeAnswer(page, 'Victoria');
  await feedback(page, 'Correct', 'Victoria');
  const after = await stored(page, 'name');
  assert.ok(after);
  assert.deepEqual(Object.keys(JSON.parse(after).cards), [chigwell, victoria]);
  assert.deepEqual(JSON.parse(after).cards[chigwell], JSON.parse(raw).cards[chigwell]);
});
