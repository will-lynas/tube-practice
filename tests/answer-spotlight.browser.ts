import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { createEmptyCard } from 'ts-fsrs';
import * as f from './tube-browser.fixture.ts';

before(f.setup);
after(f.teardown);

const sevenSisters = '940GZZLUSVS', victoria = '940GZZLUVIC';
const paddington = '940GZZLUPAC', edgwareRoad = '940GZZLUERB';
const nineElms = '940GZZNEUGST', tottenhamHale = '940GZZLUTMH';
const outline = (page: Page, marker: 'target' | 'guess') => page.locator(`[data-marker="${marker}"] .county-map__outline`);
const reveal = (page: Page) => page.locator('.county-map__answer-label');
const shade = (page: Page) => page.locator('.county-map__answer-shade');

function deck(mode: f.Mode, ...codes: string[]) {
  const card = createEmptyCard(new Date(f.today.instant));
  return { 'tube-trainer:mode:v1': mode, [f.progressKey(mode)]: JSON.stringify({
    version: 1, cards: Object.fromEntries(codes.map(code => [code, card])),
  }) };
}

async function neutral(page: Page) {
  assert.equal(await reveal(page).count(), 0, 'No label before grading');
  assert.equal(await shade(page).count(), 0, 'No dimming before grading');
}

async function spotlight(page: Page, name: string) {
  const label = reveal(page);
  await f.visible(label, `Expected a map callout for ${name}`);
  assert.equal(await label.textContent(), name);
  assert.equal(await label.evaluate(node => getComputedStyle(node).pointerEvents), 'none');
  const paint = await shade(page).evaluate(node => {
    if (!(node instanceof SVGPathElement)) throw new Error('Expected the shade to be an SVG path');
    const root = node.ownerSVGElement!;
    const target = root.querySelector<SVGCircleElement>('circle[data-target]')!;
    const centre = new DOMPoint(target.cx.baseVal.value, target.cy.baseVal.value).matrixTransform(target.getScreenCTM()!);
    const matrix = node.getScreenCTM()!.inverse();
    const box = root.getBoundingClientRect();
    const shaded = (x: number, y: number) => node.isPointInFill(new DOMPoint(x, y).matrixTransform(matrix));
    const aroundCentre = [-.5, .5].flatMap(dx => [-.5, .5].map(dy => shaded(centre.x + dx, centre.y + dy)));
    return { centre: aroundCentre.some(Boolean), surround: shaded(box.left + 6, box.top + 6),
      opacity: Number(getComputedStyle(node).fillOpacity) };
  });
  assert.equal(paint.centre, false, 'The map should be undimmed at the answer');
  assert.equal(paint.surround, true, 'The shade should still cover the surrounding map');
  assert.ok(paint.opacity > .25 && paint.opacity < .65, 'The surroundings remain readable');
  const svg = (await f.svg(page).boundingBox())!, box = (await label.boundingBox())!;
  const target = (await outline(page, 'target').boundingBox())!;
  assert.ok(box.x + box.width + 3 <= target.x || target.x + target.width + 3 <= box.x ||
    box.y + box.height + 3 <= target.y || target.y + target.height + 3 <= box.y,
    `Callout touches the answer contour: ${JSON.stringify({ box, target })}`);
  assert.ok(box.x >= svg.x && box.y >= svg.y && box.x + box.width <= svg.x + svg.width && box.y + box.height <= svg.y + svg.height,
    'The compact callout must fit the map viewport');
}

async function withoutOverlap(page: Page) {
  const [answer, wrong] = await Promise.all([reveal(page).boundingBox(), outline(page, 'guess').boundingBox()]);
  assert.ok(answer && wrong);
  assert.ok(answer.x + answer.width + 3 <= wrong.x || wrong.x + wrong.width + 3 <= answer.x ||
    answer.y + answer.height + 3 <= wrong.y || wrong.y + wrong.height + 3 <= answer.y, 'The callout must not cover the wrong contour');
  const [correctPaint, wrongPaint] = await Promise.all([
    outline(page, 'target').evaluate(node => parseFloat(getComputedStyle(node).strokeWidth)),
    outline(page, 'guess').evaluate(node => parseFloat(getComputedStyle(node).strokeWidth)),
  ]);
  assert.ok(correctPaint > wrongPaint, 'Correct has a stronger contour than incorrect');
}

async function pan(page: Page, dx: number, dy: number, from?: f.Point) {
  const { x, y, width, height } = (await f.svg(page).boundingBox())!;
  const start = from ?? { x: x + width / 2, y: y + height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + dx, start.y + dy, { steps: 4 });
  await page.mouse.up();
}

async function fitNearTop(page: Page, target: string, wrong: string) {
  const box = (await f.svg(page).boundingBox())!;
  const a = await f.projection(page, target), b = await f.projection(page, wrong);
  // Match the supplied composition: the roughly diagonal pair occupies 90%
  // of the map height, with the answer near the top and the guess near bottom.
  const factor = box.height * .893 / (b.y - a.y);
  assert.ok(factor > 1);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  // Chrome's wheel input can scale the physical delta in high-DPR contexts.
  const desired = a.scale * factor;
  let current = a.scale;
  for (let i = 0; i < 10 && Math.abs(desired - current) > .003; i++) {
    await page.mouse.wheel(0, -Math.log(desired / current) / .0025);
    await page.waitForFunction(previous => document.querySelector<SVGGElement>('.county-map__world')!.getScreenCTM()!.a !== previous, current);
    current = (await f.projection(page, target)).scale;
  }
  assert.ok(Math.abs(desired - current) < .005, 'Recreate the reference zoom before grading');
  const zoomed = await f.projection(page, target);
  await pan(page, box.x + box.width * .69 - zoomed.x, box.y + box.height * .053 - zoomed.y);
}

test('Name it shows the spotlight on skip, not on the target prompt or after Next', async t => {
  const page = await f.open(t, { context: { ...f.phone, colorScheme: 'dark' }, legacy: deck('name', sevenSisters, victoria) });
  await f.recall(page);
  await f.highlight(page, 'target', sevenSisters);
  await f.noMapLabels(page, ['Seven Sisters']);
  await neutral(page);
  await f.button(page, 'Don’t know').tap();
  await f.feedback(page, 'Skipped', 'Seven Sisters');
  await spotlight(page, 'Seven Sisters');
  await f.next(page).tap();
  await f.recall(page);
  await f.highlight(page, 'target', victoria);
  await neutral(page);
});

test('Find it keeps selection neutral and anchors grouped feedback through zoom and pan', async t => {
  const page = await f.open(t, { context: { colorScheme: 'light' }, legacy: deck('find', paddington, victoria) });
  await f.findPrompt(page, 'Paddington');
  await f.pick(page, edgwareRoad);
  await f.highlight(page, 'selected', edgwareRoad);
  await neutral(page);
  await f.confirm(page).click();
  await f.feedback(page, 'Not quite', 'Paddington');
  await spotlight(page, 'Paddington');
  await withoutOverlap(page);
  assert.equal(await outline(page, 'target').locator('xpath=../..').getAttribute('data-group'), '');
  await f.button(page, 'Zoom in').click();
  await spotlight(page, 'Paddington');
  const before = (await reveal(page).boundingBox())!;
  const prior = await f.projection(page, paddington);
  await pan(page, 24, 19, { x: before.x + before.width / 2, y: before.y + before.height / 2 });
  const after = await f.projection(page, paddington);
  assert.ok(Math.abs(after.x - prior.x - 24) < 1 && Math.abs(after.y - prior.y - 19) < 1, 'A drag starting on the callout still pans the map');
  await spotlight(page, 'Paddington');
  await withoutOverlap(page);
  await f.next(page).click();
  await f.findPrompt(page, 'Victoria');
  await neutral(page);
  await f.button(page, 'Don’t know').click();
  await f.feedback(page, 'Skipped', 'Victoria');
  await spotlight(page, 'Victoria');
  assert.equal(await outline(page, 'guess').count(), 0);
});

test('Name it carries the existing disambiguator on a correct grade', async t => {
  const page = await f.open(t, { legacy: deck('name', '940GZZLUHSD') });
  await f.recall(page);
  await f.noMapLabels(page, ['Hammersmith']);
  await f.typeAnswer(page, 'Hammersmith (District/Piccadilly)');
  await f.feedback(page, 'Correct', 'Hammersmith (District/Piccadilly)');
  await spotlight(page, 'Hammersmith (District/Piccadilly)');
});

test('resizing keeps a visible answer in frame without locking the pan controls', async t => {
  const page = await f.open(t, { context: { viewport: { width: 320, height: 760 } }, legacy: deck('find', sevenSisters) });
  await f.findPrompt(page, 'Seven Sisters');
  await f.button(page, 'Don’t know').click();
  await f.feedback(page, 'Skipped', 'Seven Sisters');
  await f.button(page, 'Zoom in').click();
  const box = (await f.svg(page).boundingBox())!;
  const point = await f.projection(page, sevenSisters);
  await pan(page, box.x + box.width / 2 - point.x, box.y + 22 - point.y);
  await spotlight(page, 'Seven Sisters');

  await page.setViewportSize({ width: 1200, height: 650 });
  await spotlight(page, 'Seven Sisters');
  const expanded = (await f.svg(page).boundingBox())!;
  const projected = await f.projection(page, sevenSisters);
  assert.ok(projected.y >= expanded.y + 12, 'Resize should keep the contour above the clipping line');

  await pan(page, 0, expanded.y - projected.y - 30);
  assert.ok(!(await reveal(page).isVisible()), 'A deliberate offscreen pan is not overridden');
  await f.button(page, 'Reset map view').click();
  await spotlight(page, 'Seven Sisters');
});

const localPdf = process.env.TUBE_SPOTLIGHT_PDF;
const captureDir = process.env.TUBE_SPOTLIGHT_CAPTURES;
const publisher = 'https://content.tfl.gov.uk/standard-tube-map.pdf';
for (const scenario of [
  { file: 'seven-sisters-desktop', target: sevenSisters, name: 'Seven Sisters', guess: nineElms,
    context: { viewport: { width: 1399, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark' }, recreate: true },
  { file: 'seven-sisters-phone', target: sevenSisters, name: 'Seven Sisters', guess: nineElms,
    context: { ...f.phone, viewport: { width: 320, height: 660 }, deviceScaleFactor: 2, colorScheme: 'light' } },
  { file: 'paddington-group', target: paddington, name: 'Paddington', guess: edgwareRoad,
    context: { ...f.phone, deviceScaleFactor: 2, colorScheme: 'dark' } },
  { file: 'adjacent-seven-sisters', target: sevenSisters, name: 'Seven Sisters', guess: tottenhamHale,
    context: { ...f.phone, viewport: { width: 320, height: 660 }, deviceScaleFactor: 2, colorScheme: 'dark' } },
] as const) {
  test(`pinned TfL: ${scenario.file}`, { skip: !localPdf && 'Set TUBE_SPOTLIGHT_PDF to the pinned local PDF' }, async t => {
    const page = await f.open(t, { context: scenario.context, legacy: deck('find', scenario.target) });
    const pdf = await readFile(localPdf!);
    await page.route(publisher, route => route.fulfill({ contentType: 'application/pdf', body: pdf, headers: { 'Access-Control-Allow-Origin': '*' } }));
    const mapUrl = new URL(page.url());
    mapUrl.searchParams.set('spotlight', scenario.file);
    mapUrl.hash = 'map';
    await page.goto(mapUrl.href);
    // The local bytes pass the real loader, SHA check and PDF worker. No injected art.
    await page.locator('svg[data-personal-map]').waitFor({ timeout: 7_000 });
    await f.findPrompt(page, scenario.name);
    await neutral(page);
    if ('recreate' in scenario) {
      await fitNearTop(page, scenario.target, scenario.guess);
      await f.pick(page, scenario.guess);
    } else await f.pick(page, scenario.guess, 'tap');
    await neutral(page);
    if ('recreate' in scenario) await f.confirm(page).click();
    else await f.confirm(page).tap();
    await f.feedback(page, 'Not quite', scenario.name);
    await spotlight(page, scenario.name);
    await withoutOverlap(page);
    if (scenario.file === 'seven-sisters-phone') {
      const clearOpening = await outline(page, 'target').evaluate(node => {
        if (!(node instanceof SVGPathElement)) throw new Error('Expected the target contour');
        return node.getBBox().width * node.getScreenCTM()!.a - parseFloat(getComputedStyle(node).strokeWidth);
      });
      assert.ok(clearOpening >= 3, 'On a compact phone the aperture must visibly open, not collapse into the ring');
    }
    if ('recreate' in scenario) {
      const box = (await f.svg(page).boundingBox())!;
      const target = await f.projection(page, scenario.target), wrong = await f.projection(page, scenario.guess);
      assert.ok(Math.abs((target.y - box.y) / box.height - .053) < .01, 'Correct answer stays near the top edge');
      assert.ok(Math.abs((wrong.y - box.y) / box.height - .946) < .01, 'Wrong answer stays near the bottom edge');
    }
    if (captureDir) {
      await mkdir(captureDir, { recursive: true });
      await page.screenshot({ path: join(captureDir, `${scenario.file}.png`) });
    }
  });
}
