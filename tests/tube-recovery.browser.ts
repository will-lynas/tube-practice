import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium, type Browser, type Page } from 'playwright-core';
import { createEmptyCard } from 'ts-fsrs';

const testUrl = process.env.TUBE_TEST_URL;
const origin = new URL('/', testUrl ?? 'https://tube.test/').href;
const key = (mode = 'name') => `tube-trainer:progress:v1:${mode}`;
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const stored = (page: Page, mode = 'name') => page.evaluate(k => localStorage.getItem(k), key(mode));
const assets = new Map<string, { contentType: string; body: string | Buffer }>();
let browser: Browser;

before(async () => {
  if (!testUrl) {
    const root = new URL('../', import.meta.url);
    assets.set(origin, { contentType: 'text/html', body: await readFile(new URL('index.html', root)) });
    const bundle = await build({ absWorkingDir: fileURLToPath(root), entryPoints: ['src/main.ts', 'src/style.css'],
      bundle: true, minify: true, format: 'esm', write: false, outdir: 'dist' });
    for (const asset of bundle.outputFiles) {
      const script = asset.path.endsWith('.js');
      assets.set(origin + (script ? 'src/main.ts' : 'src/style.css'),
        { contentType: script ? 'text/javascript' : 'text/css', body: asset.text });
    }
  }
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/google-chrome' });
});
after(async () => { await browser?.close(); });

async function open(t: TestContext, seed: Readonly<Record<string, string>> = {}) {
  const context = await browser.newContext();
  t.after(() => context.close());
  context.setDefaultTimeout(3000);
  context.setDefaultNavigationTimeout(15_000);
  await context.addInitScript(entries => {
    Math.random = () => 0;
    if (sessionStorage.getItem('test-seeded') !== null) return;
    for (const [k, value] of entries) localStorage.setItem(k, value);
    sessionStorage.setItem('test-seeded', 'true');
  }, Object.entries(seed));
  if (!testUrl) {
    await context.route(origin + '**', route => route.fulfill(assets.get(route.request().url()) ?? { body: '' }));
  }
  await context.route(origin + 'holder', route => route.fulfill({ contentType: 'text/html', body: '' }));
  const page = await context.newPage();
  await page.goto(origin);
  return page;
}

const stationDeck = (code: string) => JSON.stringify({
  version: 1, cards: { [code]: createEmptyCard(new Date('2026-01-01T00:00:00Z')) },
});

// Legacy single-code fixtures retain whichever physical ID was enrolled.
const paddingtonFixtures = [
  ['940GZZLUPAC', '940GZZLUPAH', 'Paddington (Hammersmith & City)', 'bakerloo'],
  ['940GZZLUPAH', '940GZZLUPAC', 'Paddington (Bakerloo/District)', 'hammersmith-city'],
] as const;

async function pickStation(page: Page, code: string) {
  const marker = page.locator(`circle[data-code="${code}"]`).first();
  await marker.scrollIntoViewIfNeeded();
  const { x, y } = await marker.evaluate(dot => {
    if (!(dot instanceof SVGCircleElement)) throw new Error('Expected station circle');
    const matrix = dot.getScreenCTM();
    if (!matrix) throw new Error('Expected station screen projection');
    const p = new DOMPoint(dot.cx.baseVal.value, dot.cy.baseVal.value).matrixTransform(matrix);
    return { x: p.x, y: p.y };
  });
  await page.mouse.click(x, y);
}

async function assertSingleGrade(page: Page, code: string, mode: string, correct: boolean) {
  const raw = await stored(page, mode);
  assert.ok(raw);
  const state = JSON.parse(raw);
  assert.deepEqual(Object.keys(state.cards), [code]);
  assert.equal(state.cards[code].reps, 1);
  assert.deepEqual(state.reviewLog, [state.cards[code].last_review]);
  assert.deepEqual(state.reviewCountries, { 0: code });
  assert.equal(Date.parse(state.cards[code].due) - Date.parse(state.cards[code].last_review), correct ? 172_800_000 : 600_000);
  assert.equal(state.retryQueue, undefined);
  await page.reload();
  await page.locator('#trainer[data-screen]').waitFor();
  assert.equal(await stored(page, mode), raw);
}

for (const [code, other] of paddingtonFixtures) {
  test(`Paddington legacy single-code fixtures: Find ${code} accepts the other physical location`, async t => {
    const mode = 'find';
    const initial = stationDeck(code);
    const page = await open(t, { 'tube-trainer:mode:v1': mode, [key(mode)]: initial });
    const heading = page.locator('#screen-title');
    await heading.waitFor();
    const prompt = await heading.innerText();
    await pickStation(page, other);
    assert.equal(await stored(page, mode), initial);
    await button(page, 'Confirm').click();
    await page.locator('#trainer[data-screen="feedback"]').waitFor();
    assert.equal(await heading.innerText(), 'Correct: Paddington');
    assert.equal(prompt, 'Find Paddington');
    await assertSingleGrade(page, code, mode, true);
  });
}

for (const [code, , alias, line] of paddingtonFixtures) {
  for (const scoped of [false, true]) {
    test(`Paddington legacy single-code fixtures: Name ${code} accepts ${scoped ? 'the other line’s alias' : 'the bare name'}`, async t => {
      const initial = stationDeck(code);
      const page = await open(t, {
        [key()]: initial,
        ...(scoped ? { 'tube-trainer:lines:v1': JSON.stringify([line]) } : {}),
      });
      const input = page.getByRole('combobox', { name: 'Station' });
      const list = page.getByRole('listbox', { name: 'Station suggestions' });
      await input.fill('Paddignton');
      assert.deepEqual(await list.getByRole('option').allTextContents(), ['Paddington']);
      await input.press('Enter');
      assert.equal(await stored(page), initial, 'A typo-only suggestion must not auto-submit');
      await input.fill(scoped ? alias : 'Paddington');
      assert.deepEqual(await list.getByRole('option').allTextContents(), ['Paddington']);
      if (scoped) await button(page, 'Submit').click();
      else await input.press('Enter');
      await page.getByRole('heading', { name: 'Correct: Paddington', exact: true }).waitFor();
      await assertSingleGrade(page, code, 'name', true);
    });
  }
}

test('Find it still grades Paddington as a wrong alternative to Edgware Road', async t => {
  const mode = 'find';
  const code = '940GZZLUERB';
  const initial = stationDeck(code);
  const page = await open(t, { 'tube-trainer:mode:v1': mode, [key(mode)]: initial });
  await pickStation(page, paddingtonFixtures[0][0]);
  assert.equal(await stored(page, mode), initial);
  await button(page, 'Confirm').click();
  await page.getByRole('heading', { name: /^Not quite: Edgware Road/ }).waitFor();
  await page.getByText('You chose Paddington.', { exact: true }).waitFor();
  await assertSingleGrade(page, code, mode, false);
});

test('London Station Practice ignores old pending operations on the same origin', async t => {
  const legacyProgress = '{"version":1,"cards":{}}';
  const legacy = {
    'borough-trainer:mode:v1': 'find',
    'borough-trainer:progress:v1:name': legacyProgress,
    'borough-trainer:pending:legacy': JSON.stringify({ version: 1, mode: 'name', before: null, after: legacyProgress }),
  };
  const page = await open(t, legacy);
  await button(page, 'Learn 5 stations').waitFor();
  assert.equal(await page.title(), 'London Station Practice');
  assert.equal(await button(page, 'Name it').getAttribute('aria-pressed'), 'true');
  await button(page, 'Learn 5 stations').click();
  await page.getByRole('combobox', { name: 'Station', exact: true }).waitFor();
  assert.ok(await stored(page));
  for (const [k, value] of Object.entries(legacy)) {
    assert.equal(await page.evaluate(name => localStorage.getItem(name), k), value);
  }
  await page.getByRole('link', { name: 'Stats' }).click();
  assert.equal(await page.title(), 'Stats | London Station Practice');
  await page.getByRole('table', { name: 'Stations', exact: true }).waitFor();
  assert.equal(await page.getByRole('link', { name: 'Map credits' }).getAttribute('href'), '/MAP.md');
  await page.getByText('Powered by TfL Open Data', { exact: true }).waitFor();
});

for (const [name, first, second] of [
  ['Hammersmith', '940GZZLUHSC', '940GZZLUHSD'],
  ['Edgware Road', '940GZZLUERB', '940GZZLUERC'],
] as const) {
  for (const [code, action] of [[first, 'Enter'], [second, 'Submit']] as const) {
    test(`bare ${name} is accepted for ${code} with ${action}, with no default suggestion`, async t => {
      const page = await open(t, { [key()]: stationDeck(code) });
      const input = page.getByRole('combobox', { name: 'Station' });
      await input.fill(name);
      const list = page.getByRole('listbox', { name: 'Station suggestions' });
      assert.equal(await list.getByRole('option').count(), 2);
      assert.equal(await input.getAttribute('aria-activedescendant'), null);
      assert.equal(await list.getByRole('option', { selected: true }).count(), 0);
      if (action === 'Enter') await input.press('Enter');
      else await button(page, 'Submit').click();
      await page.getByRole('heading', { name: new RegExp(`^Correct: ${name}`) }).waitFor();
      const raw = await stored(page);
      assert.ok(raw);
      assert.deepEqual(JSON.parse(raw).reviewCountries, { 0: code });
      assert.equal(JSON.parse(raw).retryQueue, undefined);
    });
  }
}

test('arrow navigation followed by Enter grades the exact qualified suggestion', async t => {
  const code = '940GZZLUERB';
  const page = await open(t, { [key()]: stationDeck(code) });
  const input = page.getByRole('combobox');
  await input.fill('Edgware Road');
  await input.press('ArrowDown');
  await input.press('ArrowDown');
  const chosen = page.getByRole('option', { selected: true });
  assert.doesNotMatch((await chosen.textContent()) ?? '', /Bakerloo/i);
  assert.equal(await input.getAttribute('aria-activedescendant'), await chosen.getAttribute('id'));
  await input.press('Enter');
  await page.getByRole('heading', { name: /^Not quite: Edgware Road/ }).waitFor();
  await assertSingleGrade(page, code, 'name', false);
});

test('clicking the other qualified suggestion is not credited as the bare name', async t => {
  const code = '940GZZLUHSC';
  const page = await open(t, { [key()]: stationDeck(code) });
  await page.getByRole('combobox').fill('Hammersmith');
  await page.getByRole('option', { name: /^Hammersmith.*(District|Dist|Piccadilly)/i }).click();
  await page.getByRole('heading', { name: /^Not quite: Hammersmith/ }).waitFor();
  await assertSingleGrade(page, code, 'name', false);
});

async function hold(page: Page, mode: string) {
  const holder = await page.context().newPage();
  await holder.goto(origin + 'holder');
  await holder.evaluate(k => new Promise<void>(ready => {
    void navigator.locks.request(k, () => new Promise<void>(() => ready()));
  }), key(mode));
  return holder;
}

for (const mode of ['name', 'find']) for (const interrupt of ['reload', 'close']) {
  test(`${mode}: ${interrupt} under a held lock recovers enrollment and one grade before restoring practice`, async t => {
    let page = await open(t);
    if (mode === 'find') await button(page, 'Find it').click();
    for (const action of ['Learn 5 stations', 'Don’t know']) {
      const holder = await hold(page, mode);
      const previous = await stored(page, mode);
      await button(page, action).click();
      if (interrupt === 'close') {
        await page.close();
        page = await holder.context().newPage();
        await page.goto(origin);
      } else await page.reload();
      await holder.waitForFunction(async k => (await navigator.locks.query()).pending?.some(lock => lock.name === k), key(mode));
      assert.equal(await stored(page, mode), previous);
      assert.equal(await page.locator('#trainer').getAttribute('data-screen'), null);
      await holder.close();
      await page.getByText(`New · ${previous ? 4 : 5} remaining`).waitFor();
    }
    const raw = await stored(page, mode);
    assert.ok(raw);
    const state = JSON.parse(raw);
    const [target] = Object.keys(state.cards);
    assert.equal(state.cards[target].reps, 1);
    assert.deepEqual(state.reviewLog, [state.cards[target].last_review]);
    assert.deepEqual(state.reviewCountries, { 0: target });
    assert.equal(Date.parse(state.cards[target].due) - Date.parse(state.cards[target].last_review), 600_000);
    assert.equal(state.retryQueue, undefined);
    await page.reload();
    await page.getByText('New · 4 remaining').waitFor();
    assert.equal(await stored(page, mode), raw);
  });
}

test('a closed stale tab cannot replace another tab’s winning grade on startup', async t => {
  const winner = await open(t);
  await button(winner, 'Learn 5 stations').click();
  await winner.getByRole('combobox').fill('Bank');
  const stale = await winner.context().newPage();
  await stale.goto(origin);
  await stale.getByRole('combobox').waitFor();
  const holder = await hold(winner, 'name');
  await button(winner, 'Submit').click();
  const versions = await button(stale, 'Don’t know').evaluate(control => {
    if (!(control instanceof HTMLButtonElement)) throw new Error('Expected button');
    control.click(); // Inspect in the same task, before any async continuation.
    return Object.keys(localStorage).filter(k => k.startsWith('tube-trainer:pending:'))
      .map(k => JSON.parse(localStorage.getItem(k)!).version);
  });
  assert.deepEqual(versions, [1, 1]);
  await stale.close();
  await holder.close();
  await winner.getByText('Correct: Bank', { exact: true }).waitFor();
  const raw = await stored(winner);
  assert.ok(raw);
  await winner.reload();
  await winner.getByText('New · 4 remaining').waitFor();
  assert.equal(await stored(winner), raw);
  assert.equal(JSON.parse(raw).reviewLog.length, 1);
  assert.equal(JSON.parse(raw).retryQueue, undefined);
});

test('abort after the primary write: reload repairs the revision without rewriting, and the next grade saves', async t => {
  const page = await open(t);
  await button(page, 'Learn 5 stations').click();
  await page.getByRole('combobox').waitFor();
  await page.evaluate(k => {
    const { setItem } = Storage.prototype;
    Storage.prototype.setItem = function (name, value) {
      setItem.call(this, name, value);
      if (name === k) throw new Error('Abort the active revision transaction after the write');
    };
  }, key());
  await button(page, 'Don’t know').click();
  await page.getByText('Couldn’t save progress').waitFor();
  const first = await stored(page);
  assert.ok(first);
  assert.equal(JSON.parse(first).reviewLog.length, 1);
  await page.addInitScript(k => {
    const { setItem } = Storage.prototype;
    Storage.prototype.setItem = function (name, value) {
      if (name === k) document.documentElement.dataset.writes = String(Number(document.documentElement.dataset.writes ?? 0) + 1);
      setItem.call(this, name, value);
    };
  }, key());
  await page.reload();
  await page.getByText('New · 4 remaining').waitFor();
  assert.equal(await stored(page), first);
  assert.equal(await page.locator('html').getAttribute('data-writes'), null);
  await button(page, 'Don’t know').click();
  await page.getByText('Skipped: Bond Street', { exact: true }).waitFor();
  assert.equal(await page.locator('html').getAttribute('data-writes'), '1');
  const second = await stored(page);
  assert.ok(second);
  const [firstCode, nextCode] = Object.keys(JSON.parse(first).cards);
  assert.deepEqual(JSON.parse(second).reviewCountries, { 0: firstCode, 1: nextCode });
  assert.equal(JSON.parse(second).reviewLog.length, 2);
});

test('a refused intent readback blocks the grade; retry verifies the same intent', async t => {
  const page = await open(t);
  await button(page, 'Learn 5 stations').click();
  await page.getByRole('combobox').waitFor();
  const before = await stored(page);
  await page.evaluate(() => {
    const { getItem } = Storage.prototype;
    Storage.prototype.getItem = function (k) {
      const value = getItem.call(this, k);
      if (!k.startsWith('tube-trainer:pending:') || !value) return value;
      Storage.prototype.getItem = getItem;
      return 'bad readback';
    };
  });
  await button(page, 'Don’t know').click();
  await page.getByText('Couldn’t save progress').waitFor();
  assert.equal(await stored(page), before);
  const pending = () => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('tube-trainer:pending:')));
  assert.equal((await pending()).length, 1);
  await button(page, 'Try again').click();
  await page.getByText('Skipped: Bank', { exact: true }).waitFor();
  assert.deepEqual(await pending(), []);
});

for (const phase of ['save', 'startup']) for (const target of ['intent', 'progress']) {
  test(`${phase} rechecks ${target} under lock and preserves unsupported bytes`, async t => {
    const page = await open(t);
    const holder = await hold(page, 'name');
    await button(page, 'Learn 5 stations').click();
    if (phase === 'startup') await page.reload();
    await holder.waitForFunction(async k => (await navigator.locks.query()).pending?.some(lock => lock.name === k), key());
    const before = await page.evaluate(({ target, primary }) => {
      const intent = Object.keys(localStorage).find(k => k.startsWith('tube-trainer:pending:'))!;
      localStorage.setItem(target === 'intent' ? intent : primary, '{"version":2}');
      return { ...localStorage };
    }, { target, primary: key() });
    await holder.close();
    await page.getByText(phase === 'startup' ? 'Couldn’t load progress' : 'Couldn’t save progress').waitFor();
    assert.deepEqual(await page.evaluate(() => ({ ...localStorage })), before);
  });
}

test('Name startup recovery blocks only Name while Find learns, saves and shows Stats', async t => {
  const page = await open(t);
  const nameHolder = await hold(page, 'name');
  await button(page, 'Learn 5 stations').click();
  await nameHolder.waitForFunction(async k => (await navigator.locks.query()).pending?.some(lock => lock.name === k), key());
  const bad = await nameHolder.evaluate(primary => {
    const id = Object.keys(localStorage).find(k => k.startsWith('tube-trainer:pending:'))!;
    const bytes = localStorage.getItem(id)!;
    const intent = JSON.parse(bytes);
    if (intent.version !== 1 || intent.mode !== 'name' || intent.before !== null) throw new Error('Expected Name enrollment intent');
    const unsupported = '{"version":2}';
    localStorage.setItem(primary, unsupported);
    return { id, bytes, unsupported };
  }, key());
  await nameHolder.close();
  await page.getByText('Couldn’t save progress').waitFor();
  await button(page, 'Find it').click();
  await page.reload();
  await button(page, 'Learn 5 stations').click();
  await page.getByText('New · 5 remaining').waitFor();
  const find = await stored(page, 'find');
  assert.ok(find);
  assert.equal(Object.keys(JSON.parse(find).cards).length, 5);
  await page.reload();
  await page.getByText('New · 5 remaining').waitFor();
  assert.equal(await stored(page, 'find'), find);
  const stats = page.getByRole('link', { name: 'Stats' });
  const practice = page.getByRole('link', { name: 'Practice' });
  await stats.click();
  await page.getByRole('heading', { name: 'Stats', exact: true }).waitFor();
  await button(page, 'Name it').click();
  const error = page.getByRole('heading', { name: 'Couldn’t load progress' });
  await error.waitFor();
  await practice.click();
  await error.waitFor();
  await page.goBack();
  await error.waitFor();
  await button(page, 'Try again').click();
  await error.waitFor();
  assert.equal(await page.locator('#trainer').getAttribute('data-screen'), 'error');
  assert.deepEqual(await page.evaluate(({ primary, id }) => [localStorage.getItem(primary), localStorage.getItem(id)],
    { primary: key(), id: bad.id }), [bad.unsupported, bad.bytes]);

  await button(page, 'Find it').click();
  await page.getByRole('heading', { name: 'Stats', exact: true }).waitFor();
  await practice.click();
  const findHolder = await hold(page, 'find');
  await button(page, 'Don’t know').click();
  await findHolder.waitForFunction(async k => (await navigator.locks.query()).pending?.some(lock => lock.name === k), key('find'));

  await button(page, 'Name it').click();
  await error.waitFor();
  const repair = await hold(page, 'name');
  await button(page, 'Try again').click();
  await repair.waitForFunction(async k => (await navigator.locks.query()).pending?.some(lock => lock.name === k), key());
  assert.equal(await page.locator('#trainer').getAttribute('data-screen'), null);
  await stats.click();
  assert.equal(await page.locator('#trainer').getAttribute('data-screen'), null);
  await button(page, 'Find it').click();
  await page.getByRole('heading', { name: 'Stats', exact: true }).waitFor();
  await practice.click();
  await repair.evaluate(primary => localStorage.removeItem(primary), key());
  await repair.close();
  await findHolder.waitForFunction(id => localStorage.getItem(id) === null, bad.id);
  await page.getByText('New · 5 remaining').waitFor();
  assert.equal(await button(page, 'Find it').getAttribute('aria-pressed'), 'true');
  assert.equal(await findHolder.evaluate(async k => (await navigator.locks.query()).pending?.filter(lock => lock.name === k).length,
    key('find')), 1);
  await findHolder.close();
  await page.getByText('Skipped: Bank', { exact: true }).waitFor();
  const graded = await stored(page, 'find');
  assert.ok(graded);
  assert.equal(JSON.parse(graded).reviewLog.length, 1);
  await button(page, 'Name it').click();
  await page.getByRole('combobox').waitFor();
  assert.equal(await stored(page), JSON.parse(bad.bytes).after);
});

for (const [label, invalid] of [['unknown mode', '{"version":1,"mode":"future","before":null,"after":"{}"}'],
  ['malformed JSON', '{']] as const) {
  test(`${label} in a pending save blocks both modes without discarding data`, async t => {
    const page = await open(t);
    const holder = await hold(page, 'name');
    await button(page, 'Learn 5 stations').click();
    const before = await page.evaluate(bytes => {
      localStorage.setItem('tube-trainer:pending:unattributable', bytes);
      return { ...localStorage };
    }, invalid);
    await page.reload();
    const error = page.getByRole('heading', { name: 'Couldn’t load progress' });
    await error.waitFor();
    await button(page, 'Find it').click();
    await error.waitFor();
    await page.getByRole('link', { name: 'Stats' }).click();
    await error.waitFor();
    await holder.close();
    assert.deepEqual(await page.evaluate(() => ({ ...localStorage })), { ...before, 'tube-trainer:mode:v1': 'find' });
  });
}
