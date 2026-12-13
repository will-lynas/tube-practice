import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { stops } from '../src/annotations.ts';
import type { PersonalMap } from '../src/personal-map.ts';
import { tubeFixture } from './tube-map-fixture.ts';

const central = '940GZZLUOXC';
const nearby = '940GZZLULSQ'; // Not Central.
const linked = '940GZZLUNHG';
const pier = '930GCAW'; // RB1, RB4 and RB6.
const otherPier = '930GNEL';
const ferry = '930GWWC';
const synthetic: PersonalMap = {
  version: 1, viewBox: [50, 80, 600, 400],
  paths: [
    ['M 0 120 H 220 V 240 H 0 Z', '#a81f68', 'none', 0, '', 0, 0, 0],
    ['M 100 130 H 190 V 190 H 100 Z M 125 147 H 167 V 173 H 125 Z', '#18246f', 'none', 0, '', 0, 0, 1],
    ['M 125 210 H 400 L 410 220', 'none', '#050a0f', 3, '12 6', 2, 1, 0],
  ],
  stops: { [central]: [[110, 150]], [nearby]: [[111, 150]], [linked]: [[410, 220], [380, 222]],
    [pier]: [[300, 385]], [otherPier]: [[450, 427]], [ferry]: [[475, 420]] },
  water: { rb1: 'M 300 385 L 450 427', rb4: 'M 300 385 Q 368 410 450 427', 'woolwich-ferry': 'M 475 420 V 450' },
};

let fixture: Awaited<ReturnType<typeof tubeFixture>>;
before(async () => { fixture = await tubeFixture(synthetic); });
after(async () => { await fixture?.close(); });

const paper = (page: Page) => page.locator('svg[data-personal-map]');

const screen = (page: Page, [x, y]: [number, number]) => paper(page).evaluate((svg, { x, y }) => {
  const world = svg.querySelector<SVGGElement>('.county-map__world')!;
  const projected = new DOMPoint(x, y).matrixTransform(world.getScreenCTM()!);
  return { x: projected.x, y: projected.y };
}, { x, y });

test('a station keeps its outline through preview, selection, recall and both results', async t => {
  const page = await fixture.open(t, { viewport: { width: 1100, height: 800 } });
  const read = (kind: string) => page.locator(`[data-marker=${kind}] .county-map__outline`).evaluate(el =>
    ({ d: el.getAttribute('d'), color: getComputedStyle(el).stroke, vector: getComputedStyle(el).vectorEffect }));
  await page.evaluate(() => window.tubeTest.mount({ pick: true }));
  await paper(page).focus();
  await page.keyboard.press('ArrowDown');
  const preview = await read('preview');
  await page.evaluate(code => window.tubeTest.select(code), central);
  const selected = await read('selection');
  await page.evaluate(target => window.tubeTest.mount({ target }), central);
  const prompt = await read('target');
  await page.evaluate(target => window.tubeTest.mount({ target, graded: true, outcome: 'correct' }), central);
  const correct = await read('target');
  await page.evaluate(([target, guess]) => window.tubeTest.mount({ target, guess, graded: true, outcome: 'incorrect' }), [linked, central]);
  const wrong = await read('guess');
  assert.deepEqual(preview, prompt);
  assert.deepEqual(selected, prompt);
  assert.equal(correct.d, prompt.d);
  assert.equal(wrong.d, prompt.d);
  assert.equal(prompt.vector, 'non-scaling-stroke');
  assert.match(prompt.d!, /A/);
  assert.equal(new Set([prompt.color, correct.color, wrong.color]).size, 3);
});

test('preserves imported paint order, paper and path properties in both palettes', async t => {
  const page = await fixture.open(t, { colorScheme: 'light', viewport: { width: 1100, height: 800 } });
  assert.equal(await paper(page).count(), 1, 'personal art is shown in place of the schematic');
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    assert.deepEqual(await paper(page).evaluate(svg => {
      const imported = [...svg.querySelectorAll<SVGPathElement>('[data-personal-art] > path')];
      const paint = imported.map(p => {
        const s = getComputedStyle(p);
        return [s.fill, s.stroke, s.strokeWidth, s.strokeDasharray, s.strokeLinecap, s.strokeLinejoin, s.fillRule];
      });
      const white = getComputedStyle(svg.querySelector('[data-personal-paper]')!).fill;
      const css = getComputedStyle(document.querySelector('.county-map__controls > button')!);
      const stations = [...svg.querySelectorAll('circle[data-code]')].map(dot =>
        [dot.getAttribute('cx'), dot.getAttribute('cy'), getComputedStyle(dot).fill, getComputedStyle(dot).stroke]);
      const anonymous = !svg.querySelector('title, desc, text, [data-marker], [data-station-mark], [aria-label]:not(svg)');
      return { geometry: imported.map(p => p.getAttribute('d')), paint, white, controls: css.color, stations, anonymous };
    }), {
      geometry: synthetic.paths.map(([d]) => d),
      paint: [
        ['rgb(168, 31, 104)', 'none', '0px', 'none', 'butt', 'miter', 'nonzero'],
        ['rgb(24, 36, 111)', 'none', '0px', 'none', 'butt', 'miter', 'evenodd'],
        ['none', 'rgb(5, 10, 15)', '3px', '12px, 6px', 'square', 'round', 'nonzero'],
      ],
      white: 'rgb(255, 255, 255)', controls: scheme === 'light' ? 'rgb(36, 74, 60)' : 'rgb(211, 235, 224)',
      stations: [['110', '150', 'none', 'none'], ['111', '150', 'none', 'none'], ['410', '220', 'none', 'none']], anonymous: true,
    });
  }
});

test('narrow scopes fit active anchors without changing context or selecting the wrong code', async t => {
  const page = await fixture.open(t);
  await page.evaluate(() => window.tubeTest.mount({ lines: ['central'], pick: true }));
  assert.notEqual(await paper(page).getAttribute('viewBox'), synthetic.viewBox.join(' '));
  const [x, y, w, h] = (await paper(page).getAttribute('viewBox'))!.split(' ').map(Number);
  for (const [ax, ay] of [...synthetic.stops[central], ...synthetic.stops[linked]]) {
    assert.ok(ax > x && ax < x + w && ay > y && ay < y + h, 'Primary and secondary active anchors fit');
  }
  assert.deepEqual(await paper(page).locator('[data-personal-art] > path').evaluateAll(paths => paths.map(path => path.getAttribute('d'))),
    synthetic.paths.map(([d]) => d));
  assert.equal(await paper(page).locator('circle[data-code]').count(), 2);
  assert.equal(await paper(page).locator(`circle[data-code="${nearby}"]`).count(), 0);
  const inactive = await screen(page, synthetic.stops[nearby][0]);
  await page.mouse.move(inactive.x, inactive.y);
  assert.equal(await paper(page).evaluate(svg => getComputedStyle(svg).cursor), 'grab');
  await page.mouse.click(inactive.x, inactive.y);
  assert.deepEqual(await page.evaluate(() => window.tubeTest.pickLog), [], 'Inactive centre must not pick its neighbour');
  const primary = await screen(page, synthetic.stops[central][0]);
  await page.mouse.move(primary.x, primary.y);
  assert.equal(await paper(page).evaluate(svg => getComputedStyle(svg).cursor), 'pointer');
  await page.mouse.click(primary.x, primary.y);
  const secondary = await screen(page, synthetic.stops[linked][1]);
  await page.mouse.click(secondary.x, secondary.y);
  assert.deepEqual(await page.evaluate(() => window.tubeTest.pickLog), [central, linked]);
  assert.equal(await paper(page).locator('[data-marker="selection"]').getAttribute('transform'), 'translate(380 222)');
  assert.equal(await paper(page).locator('circle[data-selected]').getAttribute('data-code'), linked);
  await assertGroup(page, 'selection', synthetic.stops[linked]);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  assert.equal(await paper(page).locator('[data-marker="preview"]').getAttribute('transform'), 'translate(410 220)');
  await assertGroup(page, 'preview', synthetic.stops[linked]);
  assert.deepEqual(await page.evaluate(() => window.tubeTest.pickLog), [central, linked]);
  await page.keyboard.press('Enter');
  assert.deepEqual(await page.evaluate(() => window.tubeTest.pickLog), [central, linked, linked]);
  assert.equal(await paper(page).locator('[data-marker="selection"]').getAttribute('transform'), 'translate(410 220)');
  await assertGroup(page, 'selection', synthetic.stops[linked]);
});

async function assertGroup(page: Page, kind: string, anchors: [number, number][], exclude: [number, number][] = []) {
  const marker = page.locator(`svg[aria-label="Tube map"] [data-marker="${kind}"]`);
  assert.equal(await marker.count(), 1);
  const outline = marker.locator('.county-map__outline');
  assert.equal(await outline.count(), 1);
  const result = await outline.evaluate((node, { anchors, exclude }) => {
    const path = node as SVGPathElement;
    const world = path.closest<SVGGElement>('.county-map__world')!;
    const toPath = path.getScreenCTM()!.inverse().multiply(world.getScreenCTM()!);
    const has = ([x, y]: [number, number]) => path.isPointInFill(new DOMPoint(x, y).matrixTransform(toPath));
    const style = getComputedStyle(path);
    return { includes: anchors.every(has), excludes: !exclude.some(has),
      contours: path.getAttribute('d')!.match(/M/gi)?.length, fill: style.fill, vector: style.vectorEffect };
  }, { anchors, exclude });
  assert.deepEqual(result, { includes: true, excludes: true, contours: 1, fill: 'none', vector: 'non-scaling-stroke' }, kind);
}

const clippedHighlights = (page: Page) => paper(page).locator('[data-marker] .county-map__keyline').evaluateAll(paths => paths.map(path => {
  const { left, right, top, bottom } = path.getBoundingClientRect();
  const svg = path.closest('svg')!.getBoundingClientRect();
  const margin = 4;
  return left < svg.left + margin || right > svg.right - margin || top < svg.top + margin || bottom > svg.bottom - margin;
}));

test('a secondary mark keeps its complete selection in view when zoomed on a phone', async t => {
  const page = await fixture.open(t, { hasTouch: true, isMobile: true, viewport: { width: 320, height: 680 } });
  await page.evaluate(() => window.tubeTest.mount({ pick: true, view: { scale: 8, x: 353, y: 222 } }));
  await page.waitForFunction(() => window.tubeTest.readView().scale > 1);
  const secondary = await screen(page, synthetic.stops[linked][1]);
  await page.touchscreen.tap(secondary.x, secondary.y);
  assert.deepEqual(await page.evaluate(() => window.tubeTest.pickLog), [linked]);
  assert.deepEqual(await clippedHighlights(page), [false]);
  await assertGroup(page, 'selection', synthetic.stops[linked]);
});

test('only supplements selected river routes and shows one glyph per visible pier', async t => {
  const page = await fixture.open(t, { colorScheme: 'dark', hasTouch: true, isMobile: true, viewport: { width: 390, height: 760 } });
  const water = paper(page).locator('[data-personal-water]');
  const piers = paper(page).locator('[data-personal-pier]');
  assert.equal(await water.count(), 0);
  assert.equal(await piers.count(), 0);
  await page.evaluate(() => window.tubeTest.mount({ lines: ['rb4', 'rb1'], pick: true }));
  assert.equal(await water.count(), 2);
  assert.equal(await piers.count(), 2, 'Shared pier is not drawn twice');
  assert.equal(await paper(page).locator('circle[data-code]').count(), 2);
  const route = paper(page).locator('[data-personal-water="rb4"]');
  assert.equal(await route.getAttribute('d'), synthetic.water.rb4);
  const styles = await route.evaluate(path => {
    const root = path.closest('svg')!;
    const art = root.querySelector('[data-personal-art]')!;
    const hit = root.querySelector('circle[data-code]')!;
    const s = getComputedStyle(path);
    return { aboveArt: Boolean(art.compareDocumentPosition(path) & Node.DOCUMENT_POSITION_FOLLOWING),
      belowHit: Boolean(path.compareDocumentPosition(hit) & Node.DOCUMENT_POSITION_FOLLOWING),
      dash: s.strokeDasharray, cap: s.strokeLinecap, stroke: s.stroke };
  });
  assert.deepEqual(styles, { aboveArt: true, belowHit: true, dash: '0.2px, 4px', cap: 'round', stroke: 'rgb(19, 93, 137)' });
  const where = await screen(page, synthetic.stops[pier][0]);
  await page.touchscreen.tap(where.x, where.y);
  assert.deepEqual(await page.evaluate(() => window.tubeTest.pickLog), [pier]);
});

test('clips path paint to the paper and keeps feedback legible without repainting a rail centre', async t => {
  const page = await fixture.open(t, { colorScheme: 'dark', deviceScaleFactor: 1 });
  const pixels = async (coordinates: [number, number][]) => {
    const points = await Promise.all(coordinates.map(point => screen(page, point)));
    const png = (await page.screenshot()).toString('base64');
    return page.evaluate(async ({ png, points }) => {
      const picture = await createImageBitmap(new Blob([Uint8Array.from(atob(png), c => c.charCodeAt(0))], { type: 'image/png' }));
      const canvas = new OffscreenCanvas(picture.width, picture.height).getContext('2d')!;
      canvas.drawImage(picture, 0, 0);
      return points.map(({ x, y }) => [...canvas.getImageData(Math.round(x), Math.round(y), 1, 1).data]);
    }, { png, points });
  };
  assert.deepEqual(await pixels([[45, 130], [55, 130], [110, 150], [147, 155], [480, 300]]), [
    [25, 34, 30, 255], [168, 31, 104, 255], [24, 36, 111, 255], [168, 31, 104, 255], [255, 255, 255, 255],
  ]);
  await page.evaluate(() => window.tubeTest.mount({ target: '940GZZLUOXC', guess: '940GZZLUNHG', graded: true }));
  await page.evaluate(() => window.tubeTest.readView());
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const marks = await paper(page).locator('[data-marker]').evaluateAll(markers => markers.map(marker => {
      const ink = getComputedStyle(marker.querySelector('.county-map__outline')!).stroke;
      const weights = [.2126, .7152, .0722];
      const luma = ink.match(/\d+/g)!.map(channel => Number(channel) / 255).reduce((sum, channel, i) =>
        sum + weights[i] * (channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4), 0);
      return { contrast: 1.05 / (luma + .05), hasIcon: Boolean(marker.querySelector('.county-map__icon')) };
    }));
    assert.equal(marks.length, 2);
    assert.ok(marks.every(mark => mark.contrast >= 4.5 && !mark.hasIcon), `White-paper contrast and clear centres in ${scheme}: ${JSON.stringify(marks)}`);
    const [opening, nearbyArtwork, mapContext] = await pixels([[110, 150], [120, 150], [260, 185]]);
    assert.deepEqual(opening, [24, 36, 111, 255], 'Feedback leaves the correct station artwork at its original brightness');
    assert.deepEqual(nearbyArtwork, opening, 'The opening also leaves nearby artwork fully bright, beyond the station outline');
    assert.ok(mapContext.slice(0, 3).every(value => value > 100 && value < 170), 'Feedback dims, but does not hide, the surrounding paper');
  }
});

test('phone recall frames a legible station with the unmodified overview still one reset away', async t => {
  const page = await fixture.open(t, { hasTouch: true, isMobile: true, viewport: { width: 320, height: 680 } });
  await page.evaluate(() => window.tubeTest.mount({ target: '940GZZLUNHG' }));
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const scale = await paper(page).locator('.county-map__world').evaluate(el => (el as SVGGElement).getScreenCTM()!.a);
  assert.ok(scale >= 1.1, `Six-point station marks would be only ${6 * scale}px wide`);
  await page.getByRole('button', { name: 'Reset map view' }).tap();
  assert.equal(await page.evaluate(() => window.tubeTest.readView().scale), 1);
});

test('phone feedback fits both complete groups rather than only their primary marks', async t => {
  const target = '940GZZLUEUS', guess = '940GZZLULVT';
  const targetMarks: [number, number][] = [[320, 300], [322, 320], [286, 310], [260, 300]];
  const guessMarks: [number, number][] = [[350, 300], [395, 280], [415, 300]];
  const groups = await tubeFixture({ ...synthetic, stops: { [target]: targetMarks, [guess]: guessMarks } });
  t.after(() => groups.close());
  const page = await groups.open(t, { hasTouch: true, isMobile: true, viewport: { width: 320, height: 680 } });
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 680 });
    await page.evaluate(({ target, guess }) => window.tubeTest.mount({ target, guess, graded: true,
      view: { scale: 8, x: 335, y: 300 } }), { target, guess });
    await page.waitForFunction(() => {
      const { scale } = window.tubeTest.readView();
      return scale > 1 && scale < 8; // Wait for framing, not the initial saved zoom.
    });
    assert.deepEqual(await clippedHighlights(page), [false, false], `Both painted contours fit at ${width}px`);
    await assertGroup(page, 'target', targetMarks, guessMarks);
    await assertGroup(page, 'guess', guessMarks, targetMarks);
    const aperture = await paper(page).locator('.county-map__answer-shade').evaluate((node, anchors) => {
      const shade = node as SVGPathElement;
      const contour = shade.ownerSVGElement!.querySelector('[data-marker="target"] .county-map__keyline')!.getBoundingClientRect();
      const matrix = shade.getScreenCTM()!.inverse().multiply(shade.ownerSVGElement!
        .querySelector<SVGGElement>('.county-map__world')!.getScreenCTM()!);
      return { width: contour.width, undimmed: anchors.every(([x, y]) => !shade.isPointInFill(new DOMPoint(x, y).matrixTransform(matrix))) };
    }, targetMarks);
    assert.ok(aperture.width > 100 && aperture.undimmed, 'A complete station group wider than 100 CSS px stays undimmed');
  }
});

test('Paddington highlights all four PDF marks and routes taps through the selected lines', async t => {
  const code = '940GZZLUPAC', other = '940GZZLUPAH';
  const anchors = [...stops[code], ...stops[other]];
  const groups = await tubeFixture({ ...synthetic, stops: { [code]: stops[code], [other]: stops[other],
    '940GZZLUWKA': stops['940GZZLUWKA'] } });
  t.after(() => groups.close());
  const page = await groups.open(t, { hasTouch: true, isMobile: true, viewport: { width: 320, height: 680 } });
  const scenarios: [string[], string, string[]][] = [
    [['bakerloo'], other, [code, code, code, code]],
    [['hammersmith-city'], code, [other, other, other, other]],
    [['bakerloo', 'hammersmith-city'], other, [code, code, code, other]],
  ];
  for (const [lines, target, picks] of scenarios) {
    await page.evaluate(({ lines, target }) => window.tubeTest.mount({ target, lines, pick: true }), { lines, target });
    assert.equal(await paper(page).locator('[data-marker="target"]').count(), 1, 'Either Paddington code can identify the target');
    await page.waitForFunction(() => document.querySelector<SVGGElement>('.county-map__world')!.style.getPropertyValue('--tube-glyph-scale'));
    await assertGroup(page, 'target', anchors, stops['940GZZLUWKA']);
    assert.deepEqual(await paper(page).locator(`circle:is([data-code="${code}"], [data-code="${other}"])`)
      .evaluateAll(dots => dots.map(dot => dot.getAttribute('data-code')).sort()), [...new Set(picks)].sort());
    for (const anchor of anchors) {
      const { x, y } = await screen(page, anchor);
      await page.touchscreen.tap(x, y);
      await assertGroup(page, 'selection', anchors);
    }
    assert.deepEqual(await page.evaluate(() => window.tubeTest.pickLog), picks);
  }
});

test('the fallback outlines both Paddington locations when both routes are active', async t => {
  const fallback = await tubeFixture();
  t.after(() => fallback.close());
  const page = await fallback.open(t);
  await page.evaluate(() => window.tubeTest.mount({ target: '940GZZLUPAH', guess: '940GZZLUPAC' }));
  await assertGroup(page, 'target', [[690, 551], [710, 587]]);
  assert.equal(await page.locator('[data-marker="guess"]').count(), 0);
  assert.equal(await page.locator('[data-marker] .county-map__icon').count(), 0);
});

test('wheel, drag and pinch do not pick on the personal sheet', async t => {
  const page = await fixture.open(t, { hasTouch: true, isMobile: true, viewport: { width: 390, height: 760 } });
  const read = () => page.evaluate(() => window.tubeTest.readView());
  const log = () => page.evaluate(() => window.tubeTest.pickLog);
  await page.evaluate(() => window.tubeTest.mount({ pick: true }));
  const coordinates = synthetic.stops[linked][1];
  const where = await screen(page, coordinates);
  await page.mouse.move(where.x, where.y);
  await page.mouse.down();
  await page.mouse.wheel(0, -160);
  await page.waitForFunction(() => window.tubeTest.readView().scale > 1);
  const afterWheel = await screen(page, coordinates);
  assert.ok(Math.hypot(afterWheel.x - where.x, afterWheel.y - where.y) < 2);
  await page.mouse.up();
  assert.deepEqual(await log(), []);
  const beforePan = await read();
  await page.mouse.move(where.x, where.y);
  await page.mouse.down();
  await page.mouse.move(where.x + 45, where.y + 25, { steps: 6 });
  await page.mouse.up();
  const panned = await read();
  assert.equal(panned.scale, beforePan.scale);
  assert.ok(Math.hypot(panned.x - beforePan.x, panned.y - beforePan.y) > 15);
  assert.deepEqual(await log(), []);

  await page.getByRole('button', { name: 'Reset map view' }).tap();
  assert.equal((await read()).scale, 1);
  const cdp = await page.context().newCDPSession(page);
  const stationary = { id: 1, x: Math.round(where.x), y: Math.round(where.y) };
  const other = { id: 2, x: stationary.x + 40, y: stationary.y };
  const moved = { ...other, x: other.x + 28 };
  const end = Date.now() / 1000;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [stationary, other], timestamp: end - .6 });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [stationary, moved], timestamp: end - .3 });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [moved], timestamp: end - .1 });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: end });
  const afterPinch = await screen(page, coordinates);
  assert.ok(Math.hypot(afterPinch.x - stationary.x, afterPinch.y - stationary.y) < 2);
  assert.ok((await read()).scale > 1);
  assert.deepEqual(await log(), []);
  await page.touchscreen.tap(afterPinch.x, afterPinch.y);
  assert.deepEqual(await log(), [linked]);
});

test('remounting 3,000 imported paths does not retain previous render trees', { timeout: 25_000 }, async t => {
  const paths = Array.from({ length: 3000 }, (_, i): PersonalMap['paths'][number] => {
    const x = 70 + i % 470, y = 110 + i % 350;
    const curves = Array.from({ length: 15 }, (_, j) => `C ${x + j} ${y} ${x + j + 1} ${y + 3} ${x + j + 2} ${y + 2}`);
    return [`M ${x} ${y} ${curves.join(' ')}`, 'none', '#34217f', 1, '', 1, 1, 0];
  });
  const heavy = await tubeFixture({ ...synthetic, paths });
  t.after(() => heavy.close());
  const page = await heavy.open(t);
  const cdp = await page.context().newCDPSession(page);
  const measure = async () => {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))));
    await cdp.send('HeapProfiler.collectGarbage');
    return cdp.send('Memory.getDOMCounters');
  };
  const start = await measure();
  const times = await page.evaluate(async () => {
    const times: number[] = [];
    for (let i = 0; i < 36; i++) {
      const started = performance.now();
      window.tubeTest.mount(i % 2 ? { lines: ['central'], pick: true } : {});
      times.push(performance.now() - started);
      if (i % 3 === 0) await new Promise(requestAnimationFrame);
    }
    return times.sort((a, b) => a - b);
  });
  const end = await measure();
  t.diagnostic(`36 remounts: median ${times[18].toFixed(1)} ms, p90 ${times[32].toFixed(1)} ms; DOM nodes after GC ${start.nodes} → ${end.nodes}`);
  assert.equal(await paper(page).locator('[data-personal-art] > path').count(), 3000);
  assert.ok(end.nodes - start.nodes < 1500, 'Even one stale render would add more than 3,000 nodes');
});

test('zoomed portrait maps use the height outside the fitted sheet for paint and touch', async t => {
  const page = await fixture.open(t, { hasTouch: true, isMobile: true, viewport: { width: 390, height: 760 } });
  await page.evaluate(() => window.tubeTest.mount({ pick: true, view: { scale: 2, x: 360, y: 350 } }));
  const where = await screen(page, synthetic.stops[linked][1]);
  const { top, frame } = await paper(page).evaluate(node => {
    const svg = node as SVGSVGElement;
    const frame = new DOMPoint(0, svg.viewBox.baseVal.y).matrixTransform(svg.getScreenCTM()!).y;
    return { top: svg.getBoundingClientRect().top, frame };
  });
  assert.ok(where.y > top && where.y < frame, 'Linked mark projects into the space above the fit');
  await page.touchscreen.tap(where.x, where.y);
  assert.deepEqual(await page.evaluate(() => window.tubeTest.pickLog), [linked]);
});