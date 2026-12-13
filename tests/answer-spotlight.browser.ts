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
const shade = (page: Page) => page.locator('.county-map__answer-shade');
const captureDir = process.env.TUBE_SPOTLIGHT_CAPTURES;

async function capture(page: Page, name: string) {
  if (!captureDir) return;
  await mkdir(captureDir, { recursive: true });
  await page.screenshot({ path: join(captureDir, `${name}.png`) });
}

async function circularWindow(page: Page, grouped = false) {
  assert.equal(await shade(page).count(), 1, 'Only one dimmer');
  const paint = await shade(page).evaluate((node, grouped) => {
    if (!(node instanceof SVGPathElement)) throw new Error('Expected the shade to be an SVG path');
    const root = node.ownerSVGElement!;
    const target = root.querySelector<SVGCircleElement>('circle[data-target]')!;
    const keyline = root.querySelector<SVGPathElement>('[data-marker="target"] .county-map__keyline')!;
    const contour = keyline.getBoundingClientRect();
    const centre = grouped ? { x: contour.x + contour.width / 2, y: contour.y + contour.height / 2 }
      : new DOMPoint(target.cx.baseVal.value, target.cy.baseVal.value).matrixTransform(target.getScreenCTM()!);
    const matrix = node.getScreenCTM()!.inverse();
    const box = root.getBoundingClientRect();
    const paddedRadius = Math.hypot(contour.width / 2, contour.height / 2) + 6;
    const min = grouped ? Math.max(44, paddedRadius - 2) : 44;
    const max = grouped ? Math.max(56, paddedRadius + 5) : 56;
    const shaded = ({ x, y }: f.Point) => node.isPointInFill(new DOMPoint(x, y).matrixTransform(matrix));
    const inView = ({ x, y }: f.Point) => x > box.left && x < box.right && y > box.top && y < box.bottom;
    const rays = Array.from({ length: 8 }, (_, i) => {
      const angle = Math.PI * i / 4;
      const at = (r: number) => ({ x: centre.x + r * Math.cos(angle), y: centre.y + r * Math.sin(angle) });
      return { inside: at(min), outside: at(max) };
    }).filter(({ inside, outside }) => inView(inside) && inView(outside));
    const opacity = Number(getComputedStyle(node).fillOpacity);
    const pointerEvents = getComputedStyle(node).pointerEvents;
    return { centre: shaded({ x: centre.x + .5, y: centre.y + .5 }), rays: rays.map(({ inside, outside }) =>
      [shaded(inside), shaded(outside)]), opacity, pointerEvents };
  }, grouped);
  assert.equal(paint.centre, false, 'The map should be undimmed at the answer');
  assert.ok(paint.rays.length >= 2 && paint.rays.every(([inside, outside]) => !inside && outside),
    `Expected a round ~50 CSS px opening, with shade beyond: ${JSON.stringify(paint)}`);
  assert.ok(paint.opacity > .25 && paint.opacity < .65, 'The surroundings remain readable');
  assert.equal(paint.pointerEvents, 'none');
}

function deck(mode: f.Mode, ...codes: string[]) {
  const card = createEmptyCard(new Date(f.today.instant));
  return { 'tube-trainer:mode:v1': mode, [f.progressKey(mode)]: JSON.stringify({
    version: 1, cards: Object.fromEntries(codes.map(code => [code, card])),
  }) };
}

async function neutral(page: Page) {
  assert.equal(await shade(page).count(), 0, 'No dimming before grading');
}

async function spotlight(page: Page, name: string, grouped = false) {
  await f.noMapLabels(page, [name]);
  await circularWindow(page, grouped);
}

async function inFrame(page: Page) {
  const box = (await f.svg(page).boundingBox())!;
  for (const kind of ['target', 'guess'] as const) {
    const mark = (await outline(page, kind).boundingBox())!;
    assert.ok(mark && mark.x >= box.x && mark.y >= box.y && mark.x + mark.width <= box.x + box.width &&
      mark.y + mark.height <= box.y + box.height, `The ${kind} contour should fit in the frame`);
  }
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
  await capture(page, 'schematic-phone');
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
  await capture(page, 'schematic-desktop');
  await spotlight(page, 'Paddington', true);
  await inFrame(page);
  assert.equal(await outline(page, 'target').locator('xpath=../..').getAttribute('data-group'), '');
  await f.button(page, 'Zoom in').click();
  await spotlight(page, 'Paddington', true);
  const prior = await f.projection(page, paddington);
  await pan(page, 24, 19, prior);
  const after = await f.projection(page, paddington);
  assert.ok(Math.abs(after.x - prior.x - 24) < 1 && Math.abs(after.y - prior.y - 19) < 1, 'A drag starting in the opening still pans the map');
  await spotlight(page, 'Paddington', true);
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
  assert.ok((await f.projection(page, sevenSisters)).y < expanded.y - 20, 'A deliberate offscreen pan is not overridden');
  await f.button(page, 'Reset map view').click();
  await spotlight(page, 'Seven Sisters');
});

const localPdf = process.env.TUBE_SPOTLIGHT_PDF;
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
    await spotlight(page, scenario.name, scenario.file === 'paddington-group');
    await inFrame(page);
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
    await capture(page, scenario.file);
  });
}
