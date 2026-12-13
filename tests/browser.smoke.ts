import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import type { Locator, Page } from 'playwright-core';
import { createEmptyCard } from 'ts-fsrs';
import {
  answer, button, confirm, expectMode, feedback, findPrompt, focused, heading, highlight, hit,
  link, mapCodes, markers, next, noMapLabels, open, phone, pick, pinchOut, progressKey, projection,
  recall, reload, saved, setMode, setup, stage, start, stationCount, statsTable, stillOver, storage, stored,
  suggestions, svg, teardown, today, touchPan, typeAnswer, visible, zoomScale,
} from './tube-browser.fixture.ts';

// Test draw 0 supplies known prompts to the map/keyboard regressions below;
// the learning assertions separately check membership, shuffle and overlap.
const first = [
  ['940GZZLUBNK', 'Bank'], ['940GZZLUBND', 'Bond Street'], ['940GZZLUEUS', 'Euston'],
  ['940GZZLUFCN', 'Farringdon'], ['940GZZLUKSX', "King's Cross St Pancras"],
] as const;
const second = [
  ['940GZZLULVT', 'Liverpool Street'], ['940GZZLULNB', 'London Bridge'], ['940GZZLUOXC', 'Oxford Circus'],
  ['940GZZLUPAC', 'Paddington'], ['940GZZLUTCR', 'Tottenham Court Road'],
] as const;
const alphabetical = [
  ['940GZZLUACT', 'Acton Town'], ['940GZZLUALD', 'Aldgate'], ['940GZZLUADE', 'Aldgate East'],
  ['940GZZLUALP', 'Alperton'], ['940GZZLUAMS', 'Amersham'],
  ['940GZZLUAGL', 'Angel'], ['940GZZLUACY', 'Archway'], ['940GZZLUASG', 'Arnos Grove'],
  ['940GZZLUASL', 'Arsenal'], ['940GZZLUBST', 'Baker Street'],
] as const;
const westminster = '940GZZLUWSM';
const firstCodes = first.map(([code]) => code);
const secondCodes = second.map(([code]) => code);
const coreCodes = new Set<string>([...firstCodes, ...secondCodes, '940GZZLUVIC', '940GZZLUWLO']);
const advance = (page: Page) => page.keyboard.press('Enter');

async function selectedOption(input: Locator, list: Locator, index: number) {
  const option = list.getByRole('option').nth(index);
  assert.equal(await list.getByRole('option', { selected: true }).count(), 1);
  assert.equal(await option.getAttribute('aria-selected'), 'true');
  const id = await option.getAttribute('id');
  assert.ok(id?.trim());
  assert.equal(await input.getAttribute('aria-activedescendant'), id);
}

async function noSelection(page: Page) {
  const control = confirm(page);
  if (await control.isVisible()) assert.ok(await control.isDisabled(), 'Confirm must not be usable before a pick');
  assert.equal(await next(page).count(), 0, 'No feedback before a confirmed pick');
  assert.deepEqual(await markers(page), [], 'No selected, target or guess marks before a Find it pick');
}

async function tentative(page: Page, code: string) {
  const control = confirm(page);
  await visible(control, 'A station pick must offer Confirm without grading the answer');
  assert.ok(await control.isEnabled(), 'Confirm must become enabled after a pick');
  assert.equal(await next(page).count(), 0);
  assert.deepEqual(await markers(page), [[code, { selected: 'true' }]], 'Only the tentative pick may be marked');
  return control;
}

const row = (table: Locator, name: string) => table.getByRole('row').filter({
  has: table.page().getByRole('rowheader', { name, exact: true }),
});

test.before(setup);
test.after(teardown);

test('Tube contract: London Station Practice renders 272 neutral points and no answer labels', async t => {
  const page = await open(t);
  assert.equal(await page.title(), 'London Station Practice');
  await visible(svg(page), 'Practice must expose the accessible Tube map');
  await visible(link(page, 'Practice'), 'Missing Practice navigation');
  await visible(link(page, 'Stats'), 'Missing Stats navigation');
  await expectMode(page, 'name');
  assert.doesNotMatch(await page.locator('body').innerText(), /\b(?:boroughs?|count(?:y|ies))\b/i);
  const codes = await mapCodes(page);
  assert.equal(codes.length, stationCount);
  for (const code of [...firstCodes, ...secondCodes, westminster]) assert.ok(codes.includes(code), `Missing map point: ${code}`);
  await noMapLabels(page, [...first, ...second].map(([, name]) => name));
  assert.deepEqual(await markers(page), []);
  assert.deepEqual(await storage(page), [null, null]);

  await start(page);
  await recall(page);
  await stage(page, 5).waitFor();
  await heading(page, 'Which station is highlighted?').waitFor({ state: 'attached' });
  await noMapLabels(page, [first[0][1]]);
  assert.deepEqual(await markers(page), [[firstCodes[0], { target: 'true' }]]);
  assert.equal(await page.getByText(first[0][1], { exact: true }).count(), 0, 'Name it must not print its answer');
  const progress = await saved(page, 'name');
  assert.deepEqual(Object.keys(progress.cards), firstCodes);
  assert.deepEqual(progress.reviewLog, [], 'Enrolling five stations must not record a guess');
  assert.equal(await stored(page, 'find'), null);
});

test('Practice follows the map palette across theme changes, suggestions and reload', async t => {
  const page = await open(t);
  await start(page);
  const input = await recall(page);
  for (const colorScheme of ['dark', 'light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    if (colorScheme === 'light') await page.reload();
    await input.fill('Aldg');
    await visible(suggestions(page), 'Dropdown must be visible');
    const palette = await page.evaluate(() => {
      const style = (selector: string) => getComputedStyle(document.querySelector(selector)!);
      return { paper: style('html').backgroundColor, map: style('.county-map svg').backgroundColor,
        selection: style('[role=option][aria-selected=true]').backgroundColor, ink: style('[role=option][aria-selected=true]').color };
    });
    assert.equal(palette.paper, palette.map, 'Surround the diagram with the same canvas');
    const luminance = (color: string) => color.match(/\d+/g)!.slice(0, 3).map(Number).map(v => v / 255)
      .reduce((sum, v, i) => sum + [0.2126, 0.7152, 0.0722][i] * (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4), 0);
    const pair = [palette.ink, palette.selection].map(luminance).sort((a, b) => a - b);
    assert.ok((pair[1] + .05) / (pair[0] + .05) >= 4.5, 'Selected suggestion must stay readable');
  }
});

test('Name it fits the question, header and actions without scrolling on a laptop', async t => {
  const page = await open(t, { context: { viewport: { width: 1180, height: 800 } } });
  await start(page);
  await recall(page);
  const layout = await page.evaluate(() => ({
    scroll: scrollY, height: document.documentElement.scrollHeight, available: innerHeight,
    margin: innerHeight - document.querySelector('.controls')!.getBoundingClientRect().bottom,
  }));
  assert.ok(layout.scroll === 0 && layout.height <= layout.available && layout.margin >= 12, JSON.stringify(layout));
});

for (const viewport of [{ width: 320, height: 520 }, phone.viewport]) {
  test(`At ${viewport.width}px all station dots are separate with room to pinch and pan`, async t => {
    const page = await open(t, { context: { ...phone, viewport } });
    await setMode(page, 'find');
    await start(page);
    await findPrompt(page, first[0][1]);
    await page.waitForFunction(() => document.querySelector('circle[data-code]')?.getBoundingClientRect().width);
    const layout = await svg(page).evaluate(node => {
      const points = Array.from(node.querySelectorAll('circle[data-code]'), dot => {
        const box = dot.getBoundingClientRect();
        // A hit-only SVG circle has a nominal stroke-width of 1px even with no stroke.
        const style = getComputedStyle(dot);
        const stroke = style.stroke === 'none' ? 0 : parseFloat(style.strokeWidth);
        return { x: box.x + box.width / 2, y: box.y + box.height / 2, radius: (box.width + stroke) / 2 };
      });
      let gap = Infinity;
      for (const [i, a] of points.entries()) for (const b of points.slice(i + 1)) {
        gap = Math.min(gap, Math.hypot(a.x - b.x, a.y - b.y) - a.radius - b.radius);
      }
      const rect = node.getBoundingClientRect();
      return { count: points.length, gap, ratio: rect.height / rect.width,
        bottom: document.querySelector('.controls')!.getBoundingClientRect().bottom };
    });
    assert.equal(layout.count, stationCount);
    assert.ok(layout.gap > .25, `Overlapping station circles, minimum gap: ${layout.gap}`);
    assert.ok(layout.ratio >= .75, 'Give portrait screens more vertical space for zooming');
    assert.ok(layout.bottom <= viewport.height, 'Answer actions must stay in view');
  });
}

test('Name it keyboard: partial answer, arrow override, Escape and fresh Enter to advance', async t => {
  // Keep the keyboard sequence independent of obsolete local-first batches.
  const first = [['940GZZLUFCN', 'Farringdon'], alphabetical[1], alphabetical[2],
    ['940GZZLUEUS', 'Euston'], ['940GZZLUBNK', 'Bank']] as const;
  const page = await open(t, { legacy: { [progressKey('name')]: JSON.stringify({
    version: 1, cards: Object.fromEntries(first.map(([code]) => [code, createEmptyCard(new Date(today.instant))])),
  }) } });
  const input = await recall(page);
  await input.fill('Farringdo');
  const list = suggestions(page);
  await visible(list, 'A partial station name must open the suggestions list');
  assert.deepEqual(await list.getByRole('option').allTextContents(), [first[0][1]]);
  assert.equal(await input.getAttribute('aria-activedescendant'), null);
  await advance(page);
  await feedback(page, 'Correct', first[0][1]);
  await advance(page);
  await recall(page);
  await typeAnswer(page, first[1][1]);
  await feedback(page, 'Correct', first[1][1]);
  await advance(page);

  await recall(page);
  const before = await stored(page, 'name');
  await input.fill('Aldg');
  await visible(list, 'An ambiguous prefix must show matching stations');
  assert.deepEqual(await list.getByRole('option').allTextContents(), [first[1][1], first[2][1]]);
  const listId = await list.getAttribute('id');
  assert.ok(listId?.trim());
  assert.equal(await input.getAttribute('aria-controls'), listId);
  assert.equal(await input.getAttribute('aria-expanded'), 'true');
  assert.equal(await input.getAttribute('aria-autocomplete'), 'list');
  await selectedOption(input, list, 0);
  await page.keyboard.press('ArrowDown');
  await selectedOption(input, list, 1);
  await page.keyboard.press('ArrowUp');
  await selectedOption(input, list, 0);
  await page.keyboard.press('Escape');
  assert.equal(await input.getAttribute('aria-expanded'), 'false');
  assert.equal(await input.getAttribute('aria-activedescendant'), null);
  assert.equal(await list.isVisible(), false);
  await advance(page);
  assert.equal(await input.getAttribute('aria-invalid'), 'true');
  assert.equal(await stored(page, 'name'), before, 'Enter on a dismissed ambiguous prefix must not grade');
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowDown');
  await selectedOption(input, list, 0);
  await page.keyboard.press('ArrowDown');
  await selectedOption(input, list, 1);
  await focused(input);
  await page.keyboard.down('Enter');
  try {
    await feedback(page, 'Correct', first[2][1]);
    const graded = await stored(page, 'name');
    await page.keyboard.down('Enter');
    await feedback(page, 'Correct', first[2][1]);
    assert.equal(await stored(page, 'name'), graded, 'A held Enter must not submit or advance again');
  } finally { await page.keyboard.up('Enter'); }
  assert.equal((await saved(page, 'name')).reviewLog.length, 3);
  await advance(page);
  await recall(page);
  await stage(page, 2).waitFor();
  await highlight(page, 'target', first[3][0]);
});

test('a different draw randomizes learning without sacrificing unseen priority in the reverse direction', async t => {
  const page = await open(t, { draw: 0.5 });
  await setMode(page, 'find');
  await start(page);
  await stage(page, 5).waitFor();
  const find = Object.keys((await saved(page, 'find')).cards);
  assert.equal(find.length, 5);
  assert.notDeepEqual(find, firstCodes, 'A different draw must vary the first core cohort');
  const findBytes = await stored(page, 'find');
  await setMode(page, 'name');
  await start(page);
  await recall(page);
  const name = Object.keys((await saved(page, 'name')).cards);
  assert.equal(name.length, 5);
  assert.equal(new Set([...find, ...name]).size, 10, 'Name it must prefer stations not yet enrolled in Find it');
  assert.ok([...find, ...name].every(code => coreCodes.has(code)), 'Both modes must still start with core hubs');
  const rendered = new Set(await mapCodes(page));
  for (const code of [...find, ...name]) assert.ok(rendered.has(code), `Random enrollment selected missing point ${code}`);
  await highlight(page, 'target', name[0]);
  assert.equal(await stored(page, 'find'), findBytes);
});

test('switching and reload preserve independent progress and prefer unseen stations', async t => {
  const page = await open(t);
  await start(page);
  const input = await recall(page);
  const enrolled = await stored(page, 'name');
  await input.fill('Ban');
  await reload(page);
  await recall(page);
  await stage(page, 5).waitFor();
  await highlight(page, 'target', first[0][0]);
  assert.equal(await stored(page, 'name'), enrolled, 'Reloading a draft must not re-enrol or grade');
  await typeAnswer(page, first[0][1]);
  await feedback(page, 'Correct', first[0][1]);
  const nameBytes = await stored(page, 'name');
  assert.notEqual(nameBytes, enrolled);

  await setMode(page, 'find');
  assert.equal(await stored(page, 'find'), null);
  await start(page);
  await findPrompt(page, second[0][1]);
  await stage(page, 5).waitFor();
  assert.deepEqual(Object.keys((await saved(page, 'find')).cards), secondCodes, 'Defer all Name cards, even when not yet graded');
  await pick(page, second[0][0]);
  await (await tentative(page, second[0][0])).click();
  await feedback(page, 'Correct', second[0][1]);
  const findBytes = await stored(page, 'find');
  assert.equal(await stored(page, 'name'), nameBytes);
  assert.deepEqual((await saved(page, 'find')).reviewLog, [today.instant]);

  await reload(page); // Reload directly from feedback, without Next.
  await findPrompt(page, second[1][1]);
  await expectMode(page, 'find');
  await stage(page, 4).waitFor();
  await noSelection(page);
  assert.deepEqual(await storage(page), [nameBytes, findBytes]);
  await setMode(page, 'name');
  await recall(page);
  await stage(page, 4).waitFor();
  await highlight(page, 'target', first[1][0]);
  await typeAnswer(page, first[1][1]);
  await feedback(page, 'Correct', first[1][1]);
  assert.equal(await stored(page, 'find'), findBytes, 'Grading Name it must not write Find it progress');
});

test('Find it defers grading and answer reveal until Confirm, using the latest pick', async t => {
  const page = await open(t);
  await setMode(page, 'find');
  await start(page);
  const [target, name] = first[0];
  await findPrompt(page, name);
  await noMapLabels(page, [name]);
  await noSelection(page);
  const before = await stored(page, 'find');
  assert.deepEqual(Object.keys((await saved(page, 'find')).cards), firstCodes);

  const empty = await svg(page).evaluate(root => {
    const rect = root.getBoundingClientRect();
    const centres = [...root.querySelectorAll('circle[data-code]')].map(circle => {
      const marker = circle.getBoundingClientRect();
      return { x: marker.x + marker.width / 2, y: marker.y + marker.height / 2 };
    });
    for (let i = 1; i < 10; ++i) for (let j = 1; j < 10; ++j) {
      const x = rect.x + rect.width * i / 10;
      const y = rect.y + rect.height * j / 10;
      if (root.contains(document.elementFromPoint(x, y)) && centres.every(c => Math.hypot(x - c.x, y - c.y) > 30)) return { x, y };
    }
    return null;
  });
  assert.ok(empty, 'No empty map background to test');
  await page.mouse.click(empty.x, empty.y);
  await noSelection(page);

  await pick(page, westminster);
  await findPrompt(page, name);
  await tentative(page, westminster);
  assert.equal(await stored(page, 'find'), before, 'Picking the wrong station must not grade');
  await noMapLabels(page, [name]);

  await pick(page, target);
  await findPrompt(page, name);
  const control = await tentative(page, target);
  assert.equal(await stored(page, 'find'), before, 'Repicking the right station must not grade either');
  await control.click();
  await feedback(page, 'Correct', name);
  assert.deepEqual(await markers(page), [[target, { target: 'true' }]]);
  let progress = await saved(page, 'find');
  assert.deepEqual(progress.reviewLog, [today.instant]);
  assert.equal(progress.cards[target].reps, 1);

  await advance(page);
  const [nextTarget, nextName] = first[1];
  await findPrompt(page, nextName);
  await noSelection(page);
  const after = await stored(page, 'find');
  await pick(page, westminster);
  await findPrompt(page, nextName);
  assert.equal(await stored(page, 'find'), after);
  await (await tentative(page, westminster)).click();
  const wrong = await feedback(page, 'Not quite', nextName);
  assert.match(await wrong.innerText(), /You chose Westminster\./);
  await highlight(page, 'target', nextTarget);
  await highlight(page, 'guess', westminster);
  assert.equal((await markers(page)).length, 2);
  progress = await saved(page, 'find');
  assert.deepEqual(progress.reviewLog, [today.instant, today.instant]);
  assert.equal(progress.cards[nextTarget].reps, 1);
  assert.equal(await stored(page, 'name'), null);
});

test('Find it keyboard previews before selecting, confirms on fresh Enter, and clears on Escape', async t => {
  const page = await open(t);
  await setMode(page, 'find');
  await start(page);
  await findPrompt(page, first[0][1]);
  const before = await stored(page, 'find');
  await svg(page).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  assert.equal(await confirm(page).count(), 0, 'Arrow previews must not activate Confirm');
  assert.equal(await next(page).count(), 0);
  assert.equal(await stored(page, 'find'), before);
  await advance(page);
  await visible(confirm(page), 'A fresh Enter on a preview must select');
  assert.equal(await stored(page, 'find'), before);
  await page.keyboard.press('Escape');
  await noSelection(page);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.down('Enter');
  try {
    await visible(confirm(page), 'Enter must select the keyboard preview');
    await page.keyboard.down('Enter');
    assert.equal(await stored(page, 'find'), before, 'Held selection Enter must not grade');
    assert.equal(await next(page).count(), 0);
  } finally { await page.keyboard.up('Enter'); }
  await page.keyboard.down('Enter');
  try {
    await visible(next(page), 'Fresh Enter must confirm explicitly');
    await focused(next(page));
    await highlight(page, 'target', first[0][0]);
    const graded = await stored(page, 'find');
    await page.keyboard.down('Enter');
    assert.ok(await next(page).isVisible(), 'Holding Enter must leave feedback visible');
    assert.equal(await stored(page, 'find'), graded, 'Held confirmation Enter must not advance or grade again');
    assert.deepEqual((await saved(page, 'find')).reviewLog, [today.instant]);
  } finally { await page.keyboard.up('Enter'); }
  await advance(page);
  await findPrompt(page, first[1][1]);
  await noSelection(page);
});

test('wheel and Ctrl-wheel while pressing a station do not select on release', async t => {
  const page = await open(t);
  await setMode(page, 'find');
  await start(page);
  await findPrompt(page, first[0][1]);
  const before = await stored(page, 'find');
  for (const ctrl of [false, true]) {
    const code = westminster;
    const point = await hit(page, code);
    const scale = await zoomScale(page, code);
    if (ctrl) await page.keyboard.down('Control');
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    try {
      await page.mouse.wheel(0, -120);
      await page.waitForFunction(({ code, scale }) =>
        (document.querySelector<SVGCircleElement>(`circle[data-code="${code}"]`)?.getScreenCTM()?.a ?? 0) > scale,
        { code, scale });
      await stillOver(page, point, code);
    } finally {
      await page.mouse.up();
      if (ctrl) await page.keyboard.up('Control');
    }
    await noSelection(page);
    assert.equal(await stored(page, 'find'), before);
    await page.mouse.click(point.x, point.y);
    await tentative(page, code);
    await button(page, 'Cancel').click();
    await button(page, 'Reset map view').click();
  }
});

test('a native double-click on Cancel cannot skip the question', async t => {
  const page = await open(t);
  await setMode(page, 'find');
  await start(page);
  await findPrompt(page, first[0][1]);
  const before = await stored(page, 'find');
  await pick(page, westminster);
  await tentative(page, westminster);
  const cancel = await button(page, 'Cancel').boundingBox();
  assert.ok(cancel);
  // The left interior of Cancel overlaps the replacement Don't know button.
  const x = Math.ceil(cancel.x) + 2, y = Math.round(cancel.y + cancel.height / 2);
  await page.mouse.click(x, y);
  const skip = button(page, 'Don’t know');
  assert.ok(await skip.evaluate((el, pt) => document.elementFromPoint(pt.x, pt.y) === el, { x, y }), 'Second click must really land on Don’t know');
  await page.mouse.down({ clickCount: 2 });
  await page.mouse.up({ clickCount: 2 });
  await noSelection(page);
  await reload(page);
  assert.equal(await stored(page, 'find'), before);
  await findPrompt(page, first[0][1]);
  await skip.click();
  await feedback(page, 'Skipped', first[0][1]);
  assert.equal((await saved(page, 'find')).reviewLog.length, 1);
});

for (const input of ['mouse', 'touch'] as const) {
  test(`Find it: rapid same-position ${input} activation advances from Confirm to Next`, async t => {
    const touch = input === 'touch';
    const action = touch ? 'tap' : 'click';
    const page = await open(t, { context: touch ? phone : undefined });
    await setMode(page, 'find', action);
    await start(page, action);
    const [code, name] = first[0];
    await findPrompt(page, name);
    await pick(page, code, action);
    const control = await tentative(page, code);
    const point = await control.evaluate(el => {
      const { x, y, height } = el.getBoundingClientRect();
      const point = { x: Math.ceil(x) + 16, y: Math.round(y + height / 2) };
      if (document.elementFromPoint(point.x, point.y) !== el) throw new Error('Expected to hit Confirm');
      return point;
    });
    const key = progressKey('find');
    await page.evaluate(key => {
      const data = document.documentElement.dataset;
      data.actionClicks = '';
      data.findIntents = '0';
      data.findWrites = '0';
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (name.startsWith('tube-trainer:pending:')) data.findIntents = String(Number(data.findIntents) + 1);
        if (name === key) data.findWrites = String(Number(data.findWrites) + 1);
        setItem.call(this, name, value);
      };
      document.addEventListener('click', event => {
        if (event.isTrusted && event.target instanceof HTMLButtonElement) {
          data.actionClicks += `${event.target.textContent}:${event.detail};`;
        }
      }, true);
    }, key);
    const activate = async (clickCount: number) => {
      if (touch) await page.touchscreen.tap(point.x, point.y);
      else {
        if (clickCount === 1) await page.mouse.move(point.x, point.y);
        await page.mouse.down({ clickCount });
        await page.mouse.up({ clickCount });
      }
    };
    const hitLabel = () => page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('button')?.textContent, point);
    const html = page.locator('html');

    await activate(1);
    await page.waitForFunction(() => document.querySelector('#trainer')?.getAttribute('data-screen') === 'feedback');
    assert.equal(await hitLabel(), 'Next', 'Next must replace Confirm under the same point');
    await activate(2);
    const clicks = await html.getAttribute('data-action-clicks');
    t.diagnostic(`Trusted click sequence: ${clicks}`);
    assert.equal(clicks, 'Confirm:1;Next:2;');
    assert.equal(await hitLabel(), 'Don’t know', 'The second activation must advance; the same point now hits the skip button');
    await activate(3);
    const trailing = await html.getAttribute('data-action-clicks');
    t.diagnostic(`Trusted click sequence after trailing activation: ${trailing}`);
    assert.equal(trailing, 'Confirm:1;Next:2;Don’t know:3;');
    await page.evaluate(key => navigator.locks.request(key, () => undefined), key);
    await findPrompt(page, first[1][1]);
    await noSelection(page);
    assert.equal(await html.getAttribute('data-find-intents'), '1');
    assert.equal(await html.getAttribute('data-find-writes'), '1');
    const graded = await stored(page, 'find');
    const progress = await saved(page, 'find');
    assert.equal(progress.reviewLog.length, 1);
    assert.deepEqual(Object.values(progress.reviewCountries), [code]);
    await reload(page);
    await findPrompt(page, first[1][1]);
    await noSelection(page);
    assert.equal(await stored(page, 'find'), graded);
  });
}

test('a pending Find save ignores duplicate Confirm clicks without swallowing a fresh Next', async t => {
  const page = await open(t);
  await setMode(page, 'find');
  await start(page);
  await findPrompt(page, first[0][1]);
  const before = await stored(page, 'find');
  await pick(page, first[0][0]);
  const bounds = await (await tentative(page, first[0][0])).boundingBox();
  assert.ok(bounds);
  const point = { x: Math.ceil(bounds.x) + 16, y: Math.round(bounds.y + bounds.height / 2) };
  await page.evaluate(key => new Promise<void>(acquired => {
    void navigator.locks.request(key, () => new Promise<void>(release => {
      document.addEventListener('release-test-save-lock', () => release(), { once: true });
      acquired();
    }));
  }), progressKey('find'));
  try {
    await page.mouse.click(point.x, point.y);
    await page.mouse.click(point.x, point.y);
    assert.equal(await stored(page, 'find'), before, 'The held save cannot have reached durable progress');
    assert.equal(await next(page).count(), 0, 'Next must not exist before the save succeeds');
    assert.equal(await page.evaluate(() => Object.keys(localStorage)
      .filter(key => key.startsWith('tube-trainer:pending:')).length), 1, 'Only one save was started');
    await page.mouse.down();
  } finally {
    await page.evaluate(() => document.dispatchEvent(new Event('release-test-save-lock')));
  }
  await feedback(page, 'Correct', first[0][1]);
  assert.ok(await next(page).evaluate((el, { x, y }) => document.elementFromPoint(x, y) === el, point));
  await page.mouse.up();
  assert.equal(await next(page).isVisible(), true, 'A press begun on Confirm cannot activate Next on release');
  const graded = await stored(page, 'find');
  const progress = await saved(page, 'find');
  assert.equal(progress.reviewLog.length, 1);
  assert.deepEqual(Object.values(progress.reviewCountries), [first[0][0]]);
  await page.mouse.click(point.x, point.y);
  await findPrompt(page, first[1][1]);
  assert.equal(await stored(page, 'find'), graded);
});

test('phone: real pinch and pan never pick; tap then Confirm grades exactly once', async t => {
  const page = await open(t, { context: phone });
  // Enrol in Name it so Find it reaches unshared core hubs via real UI.
  await start(page, 'tap');
  await recall(page);
  await setMode(page, 'find', 'tap');
  await start(page, 'tap');
  const [code, name] = second[0];
  await findPrompt(page, name);
  const before = await stored(page, 'find');
  const fit = await zoomScale(page, code);
  await pinchOut(page, code);
  assert.ok(await zoomScale(page, code) > fit * 1.15, 'A native two-finger gesture must magnify the map');
  await noSelection(page);
  assert.equal(await stored(page, 'find'), before);
  await button(page, 'Reset map view').tap();
  assert.ok(Math.abs((await zoomScale(page, code)) / fit - 1) < 0.001, 'Reset must restore the full-map scale');
  await button(page, 'Zoom in').tap();
  const zoomed = await projection(page, code);
  assert.ok(zoomed.scale > fit * 1.05, 'Touch zoom button must change the SVG projection');
  const from = await hit(page, code);
  const to = { x: from.x + 32, y: from.y + 24 };
  assert.ok(await svg(page).evaluate((root, p) => root.contains(document.elementFromPoint(p.x, p.y)), to));
  await touchPan(page, from, to);
  const panned = await projection(page, code);
  assert.ok(Math.hypot(panned.x - zoomed.x, panned.y - zoomed.y) > 10, 'Native drag must pan the zoomed map');
  assert.ok(Math.abs(panned.scale / zoomed.scale - 1) < 0.001, 'Pan must not change zoom');
  await noSelection(page);
  assert.equal(await stored(page, 'find'), before);
  await button(page, 'Zoom out').tap();
  assert.ok(await zoomScale(page, code) < zoomed.scale, 'Zoom out must reduce scale');
  assert.ok(Math.abs((await zoomScale(page, code)) / fit - 1) < 0.001, 'Reversing one zoom step must restore the full map');
  assert.ok(await button(page, 'Reset map view').isDisabled(), 'The current view is already reset');

  await pick(page, code, 'tap');
  await findPrompt(page, name);
  assert.equal(await stored(page, 'find'), before, 'A native tap alone must not grade');
  const action = await tentative(page, code);
  await action.tap();
  await feedback(page, 'Correct', name);
  const progress = await saved(page, 'find');
  assert.deepEqual(progress.reviewLog, [today.instant]);
  assert.equal(progress.cards[code].reps, 1);
  await next(page).tap();
  await findPrompt(page, second[1][1]);
  await noSelection(page);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), phone.viewport.width);
});

test('Stats groups Paddington and shows actual attempts only in the mode that earned them', async t => {
  const page = await open(t);
  await start(page);
  await recall(page);
  await typeAnswer(page, first[0][1]);
  await feedback(page, 'Correct', first[0][1]);
  const progress = await saved(page, 'name');
  const nameBytes = await stored(page, 'name');
  const stats = link(page, 'Stats');
  await stats.click();
  const title = heading(page, 'Stats');
  await title.waitFor();
  await focused(title);
  assert.equal(await stats.getAttribute('aria-current'), 'page');
  const table = statsTable(page);
  await visible(table, 'Stats must show its accessible Stations table');
  await table.getByRole('columnheader', { name: 'Station', exact: true }).waitFor();
  const names = await table.getByRole('rowheader').allTextContents();
  assert.equal(names.length, stationCount - 1);
  assert.equal(new Set(names).size, stationCount - 1);
  assert.deepEqual(names.filter(name => /^Paddington\b/.test(name)), ['Paddington']);
  assert.deepEqual(names.slice(0, 10), alphabetical.map(([, name]) => name));
  const learned = row(table, first[0][1]);
  assert.match(await learned.innerText(), /\bLearning\b/i);
  assert.equal(await learned.locator('time').getAttribute('datetime'), progress.cards[first[0][0]].due);
  const unstarted = row(table, 'Westminster');
  assert.match(await unstarted.innerText(), /Not started/i);
  assert.equal(await unstarted.locator('time').count(), 0);
  const completed = page.getByRole('grid', { name: 'Completed reviews', exact: true });
  const tile = completed.locator(`button[data-date="${today.day}"]`);
  await tile.waitFor();
  assert.match(await tile.getAttribute('aria-label') ?? '', /\b1 attempt\b/i);

  await setMode(page, 'find');
  await title.waitFor();
  assert.match(await learned.innerText(), /Not started/i);
  assert.equal(await completed.count(), 0, 'Name it attempts must not appear in untouched Find it Stats');
  await reload(page); // The production host must also serve Stats directly.
  await title.waitFor();
  await expectMode(page, 'find');
  await setMode(page, 'name');
  assert.match(await learned.innerText(), /\bLearning\b/i);
  assert.deepEqual(await storage(page), [nameBytes, null], 'Stats navigation must not write progress');
  await link(page, 'Practice').click();
  await recall(page);
  await highlight(page, 'target', first[1][0]);
});

test('Tube storage ignores legacy Borough data and writes via its own Web Lock and IDB revision', async t => {
  const legacy = {
    'borough-trainer:mode:v1': 'find',
    'borough-trainer:progress:v1:name': JSON.stringify({ version: 1, cards: {} }),
    'borough-trainer:progress:v1:find': JSON.stringify({ version: 1, cards: {
      westminster: { due: today.instant, stability: 0, difficulty: 0, elapsed_days: 0, scheduled_days: 0,
        learning_steps: 0, reps: 0, lapses: 0, state: 0 },
    } }),
  };
  const page = await open(t, { legacy });
  await expectMode(page, 'name');
  assert.deepEqual(await storage(page), [null, null]);
  const key = progressKey('name');
  const holder = await page.context().newPage();
  // Hold a real origin-scoped lock without loading app code in the lock holder.
  await holder.route('**/__tube-test-lock', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await holder.goto(new URL('/__tube-test-lock', page.url()).href);
  await holder.evaluate(key => new Promise<void>(ready => {
    void navigator.locks.request(key, () => new Promise<void>(() => ready()));
  }), key);
  try {
    await start(page);
    await page.waitForFunction(async key => (await navigator.locks.query()).pending?.some(lock => lock.name === key), key);
    assert.equal(await stored(page, 'name'), null, 'Save must wait for the Tube progress lock');
  } finally { await holder.close(); }
  await recall(page);
  await typeAnswer(page, first[0][1]);
  await feedback(page, 'Correct', first[0][1]);
  await setMode(page, 'find');
  const raw = await stored(page, 'name');
  assert.ok(raw);
  const persisted = await page.evaluate(async ({ key, legacyKeys }) => {
    const databases = (await indexedDB.databases()).map(db => db.name).sort();
    if (!databases.includes('tube-trainer:revisions')) throw new Error('Tube revision database was not created by the game');
    const door = indexedDB.open('tube-trainer:revisions');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      door.onsuccess = () => resolve(door.result);
      door.onerror = () => reject(door.error);
    });
    try {
      const read = db.transaction('heads').objectStore('heads').get(key);
      const revision: unknown = await new Promise((resolve, reject) => {
        read.onsuccess = () => resolve(read.result);
        read.onerror = () => reject(read.error);
      });
      return { revision, databases, mode: localStorage.getItem('tube-trainer:mode:v1'),
        legacy: Object.fromEntries(legacyKeys.map(key => [key, localStorage.getItem(key)])) };
    } finally { db.close(); }
  }, { key, legacyKeys: Object.keys(legacy) });
  assert.deepEqual(persisted, { revision: createHash('sha256').update(raw).digest('base64'),
    databases: ['tube-trainer:revisions'], mode: 'find', legacy });
  await reload(page);
  await expectMode(page, 'find');
  assert.deepEqual(await storage(page), [raw, null]);
});
