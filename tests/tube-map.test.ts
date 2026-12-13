import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { tubeFixture } from './tube-map-fixture.ts';

let fixture: Awaited<ReturnType<typeof tubeFixture>>;
before(async () => { fixture = await tubeFixture(); });
after(async () => { await fixture?.close(); });

test('draws the complete Tube on the geometry centres above anonymous geography', async t => {
  const page = await fixture.open(t);
  assert.equal(await page.locator('.county-map svg').getAttribute('aria-label'), 'Tube map');
  const render = await page.evaluate(() => {
    const svg = document.querySelector('.county-map svg')!;
    const { shapes, tracks, atlasTracks, trackWidth } = window.tubeTest;
    const byCode = new Map(Array.from(svg.querySelectorAll<SVGCircleElement>('circle[data-code]'), circle => [circle.dataset.code, circle]));
    const paths = Array.from(svg.querySelectorAll<SVGPathElement>('path[data-line]'));
    const expectedPath = (track: typeof tracks[number]) => paths.find(path =>
      path.dataset.line === track.line && path.getAttribute('d') === track.d);
    const dots = shapes.map(shape => {
      const circle = byCode.get(shape.code)!;
      const style = getComputedStyle(circle);
      return { x: Number(circle.getAttribute('cx')), y: Number(circle.getAttribute('cy')), fill: style.fill,
        ring: circle.matches('[data-interchange]'),
        strokeWidth: parseFloat(style.strokeWidth), neutral: !circle.matches('[data-target], [data-selected], [data-guess]') };
    });
    const zones = [...svg.querySelectorAll('path[data-zone]')];
    const river = svg.querySelector('path[data-river="thames"]');
    const text = [...svg.querySelectorAll('text')];
    const decorativeStyles = new Set<Node>([...svg.querySelectorAll('.tube-fare-bands > style, [data-geography-layer="thames"] > style')]
      .filter(node => node instanceof SVGStyleElement));
    const textNodes = document.createTreeWalker(svg, NodeFilter.SHOW_TEXT);
    let onlyMapWords = true;
    for (let node = textNodes.nextNode(); node; node = textNodes.nextNode()) {
      // A stylesheet's source is not an SVG label. Do not ignore other hidden text.
      if (node.textContent?.trim() && !decorativeStyles.has(node.parentNode!) &&
        !text.some(label => label.contains(node))) onlyMapWords = false;
    }
    return {
      count: svg.querySelectorAll('circle[data-code]').length,
      unique: byCode.size,
      centres: dots.every((dot, i) => dot.x === shapes[i].x && dot.y === shapes[i].y),
      stationFills: dots.every(dot => dot.fill !== 'none' && (dot.fill === 'rgb(255, 255, 255)') === dot.ring),
      allNeutral: dots.every(dot => dot.neutral),
      distinctInterchanges: Math.min(...dots.filter(dot => dot.ring).map(dot => dot.strokeWidth)) >
        Math.max(...dots.filter(dot => !dot.ring).map(dot => dot.strokeWidth)),
      correctTracks: paths.length === tracks.length && tracks.every(track => !!expectedPath(track)) &&
        atlasTracks.length === tracks.length && atlasTracks.every(track => expectedPath(track)?.getAttribute('stroke') === track.color),
      roundedRails: tracks.every(track => {
        const path = expectedPath(track)!;
        const style = getComputedStyle(path);
        return style.strokeLinecap === 'round' && style.strokeLinejoin === 'round' &&
          Number(path.getAttribute('stroke-width')) === trackWidth && parseFloat(style.strokeWidth) + .001 >= trackWidth;
      }),
      backdropsInOrder: zones.length > 0 && Boolean(river) && zones.every(zone => /^[1-9]$/.test(zone.getAttribute('data-zone') ?? '') &&
        Boolean(zone.compareDocumentPosition(river!) & Node.DOCUMENT_POSITION_FOLLOWING)) &&
        paths.every(path => Boolean(river!.compareDocumentPosition(path) & Node.DOCUMENT_POSITION_FOLLOWING)),
      onlyGeographyText: onlyMapWords && !svg.querySelector('title, desc, [aria-label]:not(svg)') &&
        text.some(node => node.matches('[data-geography="zone"]')) && text.some(node => node.matches('[data-geography="river"]')) &&
        text.every(node => node.matches('[data-geography="zone"]') ? /^[1-9]$/.test(node.textContent ?? '') :
          node.matches('[data-geography="river"]') && node.textContent === 'River Thames'),
    };
  });
  assert.deepEqual(render, { count: 272, unique: 272, centres: true, stationFills: true, allNeutral: true,
    distinctInterchanges: true, correctTracks: true, roundedRails: true, backdropsInOrder: true, onlyGeographyText: true });
});

test('coloured stop marks are perpendicular to their rail, clearly visible at desktop fit', async t => {
  const page = await fixture.open(t, { viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
  await page.waitForFunction(() => !!document.querySelector('[data-station-mark="tick"]'), null, { timeout: 1_000 });
  const marks = await page.evaluate(() => {
    const fit = (node: SVGGraphicsElement) => Math.hypot(node.getScreenCTM()!.a, node.getScreenCTM()!.b);
    return [...document.querySelectorAll<SVGCircleElement>('circle[data-code]')].map(dot => {
      const { symbol } = dot.dataset;
      const mark = dot.parentElement!.querySelector<SVGLineElement>(`[data-station-mark="${symbol}"]`);
      const style = getComputedStyle(dot);
      if (!mark) return { symbol, paint: style.fill, dotWidth: dot.getBoundingClientRect().width };
      const markStyle = getComputedStyle(mark);
      return { symbol, paint: style.fill, line: markStyle.stroke, tip: mark.y2.baseVal.value, foot: mark.y1.baseVal.value,
        xDelta: mark.x1.baseVal.value - mark.x2.baseVal.value,
        width: parseFloat(markStyle.strokeWidth), cap: markStyle.strokeLinecap, dotWidth: dot.getBoundingClientRect().width,
        height: Math.abs(mark.y1.baseVal.value - mark.y2.baseVal.value) * fit(mark) };
    });
  });
  assert.ok(marks.every(mark => mark.paint !== 'none' && mark.dotWidth > 0));
  for (const kind of ['tick', 'end']) {
    const glyphs = marks.filter(mark => mark.symbol === kind);
    assert.ok(glyphs.length > 10, `Expected many ${kind} stations`);
    assert.ok(glyphs.every(mark => mark.line === mark.paint && mark.xDelta === 0 && mark.cap === 'butt' &&
      mark.tip! < 0 && (kind === 'end' ? mark.foot === -mark.tip! : mark.foot === 0)));
    const visiblyPainted = glyphs.filter(mark => mark.width! >= 1.65 && mark.height! >= 4);
    assert.ok(visiblyPainted.length / glyphs.length >= .9, `${kind}: ${visiblyPainted.length}/${glyphs.length} have a readable desktop mark`);
  }
  assert.ok(marks.some(mark => mark.symbol === 'ring'));
  const capsule = page.locator('[data-station-mark="capsule"]').first();
  assert.ok(await capsule.count(), 'An interchange spanning parallel rails must not be a round dot');
  const shell = await capsule.evaluate(line => {
    const casing = getComputedStyle(line), inset = getComputedStyle(line.nextElementSibling!);
    return { cap: casing.strokeLinecap, outer: casing.stroke, inner: inset.stroke,
      border: (parseFloat(casing.strokeWidth) - parseFloat(inset.strokeWidth)) / 2 };
  });
  assert.equal(shell.cap, 'round');
  assert.equal(shell.inner, 'rgb(255, 255, 255)');
  assert.notEqual(shell.outer, shell.inner);
  assert.ok(shell.border >= 1, 'The capsule must have a substantial dark border at fit');
});

test('only active stations and paths receive answer or line identity in a mixed selection', async t => {
  const page = await fixture.open(t, { colorScheme: 'light' });
  const inactive = '940GZZLUCSM'; // Chesham remains visible on muted Metropolitan context.
  await page.evaluate(() => window.tubeTest.mount({ lines: ['central'], target: '940GZZLUCSM', pick: true }));
  assert.equal(await page.locator('circle[data-code="940GZZLUCSM"], [data-marker="target"], path[data-line="metropolitan"]').count(), 0);
  assert.ok(await page.locator('path[data-context]').count() > 0);
  const point = await page.evaluate(code => {
    const shape = window.tubeTest.shapes.find(shape => shape.code === code)!;
    const context = document.querySelector<SVGPathElement>('path[data-context]')!;
    const { x, y } = new DOMPoint(shape.x, shape.y).matrixTransform(context.getScreenCTM()!);
    return { x, y, hit: document.elementFromPoint(x, y)?.tagName };
  }, inactive);
  assert.equal(point.hit, 'svg', 'Muted context must not consume pointer events');
  await page.mouse.click(point.x, point.y);
  assert.deepEqual(await pickLog(page), []);
  await page.evaluate(code => window.tubeTest.select(code), inactive);
  assert.equal(await selected(page).count(), 0);
  const firstActive = await page.evaluate(() => Array.from(document.querySelectorAll<SVGCircleElement>('circle[data-code]'))
    .sort((a, b) => a.cy.baseVal.value - b.cy.baseVal.value || a.cx.baseVal.value - b.cx.baseVal.value)[0].dataset.code);
  await map(page).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  assert.deepEqual(await pickLog(page), [firstActive]);

  await page.evaluate(() => window.tubeTest.mount({ lines: [], pick: true }));
  await map(page).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  assert.deepEqual(await pickLog(page), []);
  assert.equal(await page.locator('circle[data-code], path[data-line], [data-marker]').count(), 0);
});

test('dark rail and station-colour contrast survives a very dark source line', async t => {
  const page = await fixture.open(t, { colorScheme: 'dark' });
  await page.evaluate(() => window.tubeTest.mount({ lines: ['northern'] }));
  const contrast = await page.evaluate(() => {
    const canvas = document.createElement('canvas').getContext('2d')!;
    const luma = (paint: string) => {
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = paint;
      canvas.fillRect(0, 0, 1, 1);
      return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3).map(value => value / 255)
        .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
        .reduce((sum, value, i) => sum + value * [.2126, .7152, .0722][i], 0);
    };
    const rail = luma(getComputedStyle(document.querySelector('path[data-line="northern"]')!).stroke);
    const tick = luma(getComputedStyle(document.querySelector('circle[data-symbol="tick"]')!).fill);
    const surfaces = ['#303944', ...Array.from(document.querySelectorAll('path[data-zone]'), node => getComputedStyle(node).fill)];
    const background = Math.max(...surfaces.map(luma));
    return { tracks: (rail + .05) / (background + .05), ticks: (tick + .05) / (background + .05) };
  });
  assert.ok(contrast.tracks >= 3, `Dark rail contrast: ${contrast.tracks}`);
  assert.ok(contrast.ticks >= 3, `Dark tick contrast: ${contrast.ticks}`);
});

test('a clipped background avoids rail strokes and preserves the yellow Circle line', async t => {
  const page = await fixture.open(t, { viewport: { width: 1390, height: 949 }, colorScheme: 'light' });
  await page.waitForSelector('text[data-geography="zone"]');
  const { collisions, circle } = await page.evaluate(() => {
    const rails = [...document.querySelectorAll<SVGPathElement>('path[data-line]')];
    const labels = [...document.querySelectorAll<SVGTextElement>('text[data-geography="zone"]')].map(e => e.getBBox());
    const collisions = rails.filter(path => {
      const length = path.getTotalLength();
      for (let at = 0; at < length; at += 2) {
        const { x, y } = path.getPointAtLength(at);
        if (labels.some(box => x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height)) return true;
      }
      return false;
    }).map(path => path.dataset.line);
    const canvas = document.createElement('canvas').getContext('2d')!;
    canvas.fillStyle = getComputedStyle(document.querySelector('path[data-line="circle"]')!).stroke;
    canvas.fillRect(0, 0, 1, 1);
    return { collisions, circle: [...canvas.getImageData(0, 0, 1, 1).data] };
  });
  assert.deepEqual({ collisions, circle }, { collisions: [], circle: [255, 211, 0, 255] });
});

test('desktop track weights keep the DLR and Tram double rails distinct on zone grey', async t => {
  const page = await fixture.open(t, { viewport: { width: 1390, height: 949 }, colorScheme: 'light' });
  await page.evaluate(() => window.tubeTest.mount({ lines: ['central', 'dlr', 'tram'] }));
  await page.waitForFunction(() => !!document.querySelector<SVGGElement>('.county-map__world')?.style.getPropertyValue('--tube-glyph-scale'));
  const rails = await page.evaluate(() => {
    const canvas = document.createElement('canvas').getContext('2d')!;
    const luma = (paint: string) => {
      canvas.fillStyle = paint;
      canvas.fillRect(0, 0, 1, 1);
      return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3).map(value => value / 255)
        .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
        .reduce((sum, value, i) => sum + value * [.2126, .7152, .0722][i], 0);
    };
    const zone = luma(getComputedStyle(document.querySelector('.tube-fare-bands .shaded')!).fill);
    return ['central', 'dlr', 'tram'].map(line => {
      const path = document.querySelector<SVGPathElement>(`path[data-line="${line}"]`)!;
      const fill = getComputedStyle(path);
      const stripe = path.parentElement!.parentElement!.querySelector('[data-track-inset]');
      const scale = path.getScreenCTM()!.a;
      const width = parseFloat(fill.strokeWidth) * scale;
      const inset = stripe && line !== 'central' ? parseFloat(getComputedStyle(stripe).strokeWidth) * scale : 0;
      return { line, width, inset, stroke: fill.stroke, contrast: (zone + .05) / (luma(fill.stroke) + .05) };
    });
  });
  assert.ok(rails[0].width >= 2.75, `Solid desktop rail: ${rails[0].width}px`);
  for (const { line, width, inset, contrast } of rails.slice(1)) {
    assert.ok(inset >= 1.25 && (width - inset) / 2 >= .9, `${line}: ${width}px outer / ${inset}px inner`);
    assert.ok(contrast >= 3, `${line}: ${contrast}:1 against the local grey`);
  }
  assert.notEqual(rails[1].stroke, rails[2].stroke);
});

test('extra services use distinguishable paths and dedicated piers at the atlas fit', async t => {
  const page = await fixture.open(t, { colorScheme: 'light' });
  await page.evaluate(() => window.tubeTest.mount({ lines: ['elizabeth', 'thameslink', 'woolwich-ferry', 'london-cable-car'], pick: true }));
  assert.equal(await map(page).getAttribute('viewBox'), '0 0 2200 1500');
  assert.deepEqual(await readView(page), { x: 1100, y: 750, scale: 1 });
  assert.equal(await page.locator('circle[data-code="910GACTONML"]').count(), 1);
  const hollow = page.locator('path[data-line="elizabeth"]').first();
  const stripe = page.locator('path[data-track-inset]').first();
  const width = (selector: typeof hollow) => selector.evaluate(node => parseFloat(getComputedStyle(node).strokeWidth));
  assert.ok(await width(stripe) > 0 && await width(stripe) < await width(hollow));
  assert.equal(await stripe.getAttribute('data-line'), null);
  const dashPattern = (line: string) => page.locator(`path[data-line="${line}"]`).first().evaluate(path => getComputedStyle(path).strokeDasharray);
  assert.notEqual(await dashPattern('thameslink'), 'none');
  assert.notEqual(await dashPattern('thameslink'), await dashPattern('london-cable-car'));
  assert.notEqual(await dashPattern('thameslink'), await dashPattern('woolwich-ferry'));
  for (const code of ['930GWWC', '930GWWS']) {
    const dot = page.locator(`circle[data-code="${code}"][data-symbol="pier"]`);
    assert.equal(await dot.count(), 1);
    assert.equal(await dot.locator('..').locator('[data-station-mark="pier"]').count(), 1);
    const { x, y } = (await stationPositions(page)).find(point => point.code === code)!;
    await page.mouse.click(x, y);
    assert.equal(await selected(page).getAttribute('data-code'), code);
  }
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.getByRole('button', { name: 'Reset map view' }).click();
  assert.deepEqual(await readView(page), { x: 1100, y: 750, scale: 1 });
});

test('a local DLR view clips the Thames to its actual viewBox without cutting digits', async t => {
  const page = await fixture.open(t, { viewport: { width: 1390, height: 949 }, colorScheme: 'light' });
  await page.evaluate(() => window.tubeTest.mount({ lines: ['dlr'], pick: true }));
  const probe = await page.evaluate(() => {
    const svg = document.querySelector<SVGSVGElement>('.county-map svg')!;
    const frame = svg.viewBox.baseVal;
    const river = svg.querySelector<SVGPathElement>('[data-river="thames"]')!;
    const mouth = river.getPointAtLength(river.getTotalLength());
    const projected = new DOMPoint(frame.x + frame.width, mouth.y).matrixTransform(svg.getScreenCTM()!);
    // Temporarily make the decorative water hittable to test its actual painted clip.
    river.style.pointerEvents = 'visiblePainted';
    const hitsRiver = (x: number) => document.elementFromPoint(x, projected.y) === river;
    const hits = { inside: hitsRiver(projected.x - 3), outside: hitsRiver(projected.x + 3) };
    river.style.removeProperty('pointer-events');
    const labels = [...svg.querySelectorAll<SVGTextElement>('[data-geography="zone"]')];
    const index = labels.findIndex(label => {
      const { x, y } = label.getBBox();
      return x > frame.x + frame.width * .15 && x < frame.x + frame.width * .7 &&
        y > frame.y + frame.height * .15 && y < frame.y + frame.height * .85;
    });
    const label = labels[index];
    const { x, y, width, height } = label.getBBox();
    return { hits, index, visible: getComputedStyle(label).visibility, x: x + width / 2 + frame.width / 4, y: y + height / 2 };
  });
  assert.deepEqual(probe.hits, { inside: true, outside: false }, 'The Thames should continue to the map frame, not end in a gutter');
  assert.equal(probe.visible, 'visible');
  await page.evaluate(({ x, y }) => window.tubeTest.mount({ lines: ['dlr'], pick: true, view: { x, y, scale: 2 } }), probe);
  const label = page.locator('[data-geography="zone"]').nth(probe.index);
  await page.waitForFunction(index => getComputedStyle(document.querySelectorAll('[data-geography="zone"]')[index]).visibility === 'hidden',
    probe.index, { timeout: 1_500 });
  await page.getByRole('button', { name: 'Reset map view' }).click();
  assert.equal(await label.evaluate(node => getComputedStyle(node).visibility), 'visible');
  const greenwich = (await stationPositions(page)).find(point => point.code === '940GZZDLGRE')!;
  await page.mouse.click(greenwich.x, greenwich.y);
  assert.deepEqual(await pickLog(page), [greenwich.code], 'A DLR landmark stays visible and selectable');
});

test('real walking and linked interchanges draw only when both endpoint stations are present', async t => {
  const page = await fixture.open(t, { colorScheme: 'light' });
  const walking = page.locator('[data-connection="walk"]');
  const linked = page.locator('[data-connection="linked"]');
  assert.deepEqual(await walking.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-stations')).sort()), [
    '940GZZLUERB 940GZZLUERC', '940GZZLUHSC 940GZZLUHSD', '940GZZLUPAC 940GZZLUPAH',
  ]);
  assert.ok((await walking.evaluateAll(nodes => nodes.map(node => getComputedStyle(node).strokeDasharray !== 'none' &&
    getComputedStyle(node).pointerEvents === 'none' && !node.hasAttribute('data-line')))).every(Boolean));
  assert.equal(await linked.getAttribute('data-stations'), '940GZZLUBNK 940GZZLUMMT');
  assert.equal(await linked.locator('path').count(), 2);
  await page.evaluate(() => window.tubeTest.mount({ lines: ['central'] }));
  assert.equal(await linked.count(), 0);
  assert.equal(await walking.count(), 0);
});

const phone = { viewport: { width: 390, height: 740 }, isMobile: true, hasTouch: true } as const;
const selected = (page: Page) => page.locator('circle[data-selected="true"]');
const pickLog = (page: Page) => page.evaluate(() => window.tubeTest.pickLog);
test('zoomed DLR feedback fits both markers inside the letterboxed clip', async t => {
  const page = await fixture.open(t, { viewport: { width: 1390, height: 949 } });
  await page.evaluate(() => window.tubeTest.mount({ lines: ['dlr'] }));
  const zoom = page.getByRole('button', { name: 'Zoom in' });
  await zoom.click();
  await zoom.click();
  assert.ok((await readView(page)).scale > 2);
  await page.evaluate(() => window.tubeTest.mount({ lines: ['dlr'], view: window.tubeTest.readView(),
    target: '940GZZDLGAL', guess: '940GZZLUBNK', reveal: 'Gallions Reach' }));
  const label = page.locator('.county-map__answer-label');
  await label.waitFor({ state: 'visible' });
  assert.equal(await label.textContent(), 'Gallions Reach');
  assert.ok((await readView(page)).scale > 1, 'Feedback should still be zoomed');

  const { gutter, markers } = await map(page).evaluate(node => {
    const svg = node as unknown as SVGSVGElement;
    const world = svg.querySelector('.county-map__world')!;
    const clip = world.parentElement!.getAttribute('clip-path')!.slice(4, -1);
    const frame = svg.querySelector<SVGRectElement>(`${clip} rect`)!;
    const matrix = svg.getScreenCTM()!;
    const left = new DOMPoint(frame.x.baseVal.value, 0).matrixTransform(matrix).x;
    const right = new DOMPoint(frame.x.baseVal.value + frame.width.baseVal.value, 0).matrixTransform(matrix).x;
    const markers = ['target', 'guess'].map(kind => {
      const outline = world.querySelector<SVGPathElement>(`[data-marker="${kind}"] .county-map__outline`)!;
      const { left: markLeft, right: markRight } = outline.getBoundingClientRect();
      const point = outline.getPointAtLength(outline.getTotalLength() / 4).matrixTransform(outline.getScreenCTM()!);
      // Probe the painted stroke: getBoundingClientRect alone ignores SVG clips.
      outline.style.pointerEvents = 'stroke';
      const painted = document.elementFromPoint(point.x, point.y) === outline;
      outline.style.removeProperty('pointer-events');
      return { kind, painted, clipped: markLeft < left || markRight > right };
    });
    return { gutter: left - svg.getBoundingClientRect().left, markers };
  });
  assert.ok(gutter > 100, 'The DLR viewBox is narrower than its SVG surface');
  assert.deepEqual(markers, [
    { kind: 'target', painted: true, clipped: false }, { kind: 'guess', painted: true, clipped: false },
  ]);
});

const readView = (page: Page) => page.evaluate(() => window.tubeTest.readView());
const map = (page: Page) => page.getByRole('group', { name: 'Tube map', exact: true });

async function stationPositions(page: Page) {
  return page.locator('circle[data-code]').evaluateAll(nodes => nodes.map(node => {
    const circle = node as SVGCircleElement;
    const { x, y } = new DOMPoint(circle.cx.baseVal.value, circle.cy.baseVal.value).matrixTransform(circle.getScreenCTM()!);
    return { x, y, code: circle.dataset.code! };
  }));
}

test('touch selects the nearest station outside the visible dot but ignores empty space', async t => {
  const page = await fixture.open(t, phone);
  await page.evaluate(() => window.tubeTest.mount({ pick: true }));
  const points = await stationPositions(page);
  const bounds = (await page.locator('.county-map svg').boundingBox())!;
  const rank = (x: number, y: number) => points.map(point => ({ ...point, distance: Math.hypot(x - point.x, y - point.y) }))
    .sort((a, b) => a.distance - b.distance);
  let probe: { x: number; y: number; code: string } | undefined;
  for (const point of points) {
    for (const [dx, dy] of [[9, 0], [0, 9], [-9, 0], [0, -9]]) {
      const x = Math.round(point.x + dx), y = Math.round(point.y + dy);
      const [first, second] = rank(x, y);
      if (first.distance >= 7 && first.distance <= 12 && second.distance > first.distance + 1 &&
        x > bounds.x && x < bounds.x + bounds.width && y > bounds.y && y < bounds.y + bounds.height) {
        probe = { x, y, code: first.code };
        break;
      }
    }
    if (probe) break;
  }
  assert.ok(probe, 'There must be room to test a tap near but not on a station');
  await page.touchscreen.tap(probe.x, probe.y);
  assert.equal(await selected(page).getAttribute('data-code', { timeout: 500 }).catch(() => null), probe.code);
  const empty = Array.from({ length: 19 }, (_, i) => ({ x: Math.round(bounds.x + bounds.width * (i + 1) / 20), y: Math.round(bounds.y + 3) }))
    .find(point => rank(point.x, point.y)[0].distance > 20);
  assert.ok(empty, 'The map must leave empty space');
  await page.touchscreen.tap(empty.x, empty.y);
  assert.deepEqual(await pickLog(page), [probe.code]);
});

test('each of the 272 centres can be selected independently of drawing order', async t => {
  const page = await fixture.open(t);
  await page.evaluate(() => window.tubeTest.mount({ pick: true }));
  const points = await stationPositions(page);
  assert.equal(points.length, 272);
  for (const { x, y } of points) await page.mouse.click(x, y);
  assert.deepEqual(await pickLog(page), points.map(point => point.code));
});

const marker = (page: Page, kind: string) => page.locator(`[data-marker="${kind}"]`);

async function closestPair(page: Page) {
  return page.evaluate(() => {
    const { shapes } = window.tubeTest;
    let target = shapes[0], guess = shapes[1], best = Infinity;
    for (let i = 0; i < shapes.length; i++) {
      for (let j = i + 1; j < shapes.length; j++) {
        const a = shapes[i], b = shapes[j], distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (distance < best) { target = a; guess = b; best = distance; }
      }
    }
    return { target: target.code, guess: guess.code };
  });
}

test('a tentative centre does not paint over a neighbouring station in a 320px overview', async t => {
  const page = await fixture.open(t, { ...phone, viewport: { width: 320, height: 520 } });
  const pair = await closestPair(page);
  await page.evaluate(code => window.tubeTest.select(code), pair.target);
  const selectedDisk = await selected(page).evaluate(node => {
    const disk = node.getBoundingClientRect();
    return disk.width / 2 + parseFloat(getComputedStyle(node).strokeWidth) / 2;
  });
  const points = await stationPositions(page);
  const a = points.find(point => point.code === pair.target)!, b = points.find(point => point.code === pair.guess)!;
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) - selectedDisk > .6, 'The adjacent anchor needs visible space');
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`adjacent markers are distinct and legible in ${colorScheme}`, async t => {
    const page = await fixture.open(t, { ...phone, colorScheme });
    const pair = await closestPair(page);
    await page.evaluate(({ target }) => window.tubeTest.mount({ target }), pair);
    assert.equal(await page.locator('circle[data-target="true"]').getAttribute('data-code'), pair.target);
    assert.equal(await marker(page, 'target').count(), 1, 'A target needs a separate high-contrast halo');
    const paint = (kind: string) => marker(page, kind).evaluate(node => {
      const path = node.querySelector<SVGGeometryElement>('path:last-of-type')!;
      const style = getComputedStyle(path);
      const bounds = node.getBoundingClientRect();
      const canvas = getComputedStyle(document.querySelector('.county-map svg')!).backgroundColor;
      const keyline = getComputedStyle(node.querySelector('.county-map__keyline')!).stroke;
      return { stroke: style.stroke, keyline, path: path.getAttribute('d'), pointerEvents: style.pointerEvents,
        width: bounds.width, canvas, x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
    });
    const target = await paint('target');
    assert.ok(target.width >= 18 && target.width < 28, 'Halo should be visible at phone fit without dominating the map');
    assert.equal(target.pointerEvents, 'none');
    assert.equal(target.canvas, colorScheme === 'light' ? 'rgb(247, 247, 244)' : 'rgb(25, 34, 30)');
    assert.equal(await page.locator('.county-map').evaluate(node => getComputedStyle(node).backgroundColor), target.canvas);
    assert.equal(await page.locator('.county-map__answer').count(), 0, 'A prompt is not a graded result');
    const contrast = (a: string, b: string) => {
      const luminance = (color: string) => color.match(/\d+/g)!.slice(0, 3).map(Number).map(value => value / 255)
        .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
        .reduce((sum, value, i) => sum + value * [.2126, .7152, .0722][i], 0);
      const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (values[0] + .05) / (values[1] + .05);
    };
    assert.ok(contrast(target.stroke, target.canvas) >= 3);
    const dot = page.locator('circle[data-target="true"]');
    await page.waitForFunction(() => document.querySelector('circle[data-target="true"]')!.getBoundingClientRect().width >= 6,
      null, { timeout: 1_500 });
    const promptView = await readView(page);
    assert.ok(promptView.scale > 1 && promptView.scale < 1.65, 'A crowded target should need less than one manual zoom step');
    const positions = await stationPositions(page);
    const a = positions.find(point => point.code === pair.target)!, b = positions.find(point => point.code === pair.guess)!;
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 4.28, 'The neighbour must leave room for the visible target');
    assert.equal(await dot.evaluate(node => getComputedStyle(node).fill), target.stroke);
    await page.getByRole('button', { name: 'Reset map view' }).tap();
    assert.equal((await readView(page)).scale, 1, 'Prompt framing must not fight a deliberate reset');

    await page.evaluate(({ target }) => window.tubeTest.mount({ target, reveal: 'Correct station' }), pair);
    const correct = await paint('target');
    assert.notEqual(correct.stroke, target.stroke, 'A correct answer should look graded');
    assert.equal(await page.locator('.county-map__answer-label').textContent(), 'Correct station');
    assert.equal(await marker(page, 'target').locator('.county-map__icon').count(), 0, 'Keep the actual station symbol clear');

    await page.evaluate(pair => window.tubeTest.mount({ ...pair, reveal: 'Correct station' }), pair);
    await page.waitForFunction(({ target, guess }) => {
      const locate = (code: string) => document.querySelector<SVGCircleElement>(`circle[data-code="${code}"]`)!;
      const at = (circle: SVGCircleElement) => new DOMPoint(circle.cx.baseVal.value, circle.cy.baseVal.value).matrixTransform(circle.getScreenCTM()!);
      const a = at(locate(target)), b = at(locate(guess));
      return Math.hypot(a.x - b.x, a.y - b.y) >= 26;
    }, pair, { timeout: 1_500 });
    assert.equal(await page.locator('circle[data-guess="true"]').getAttribute('data-code'), pair.guess);
    const wrong = await paint('guess');
    assert.equal(wrong.path, correct.path, 'Feedback uses the same rounded halo, not a square');
    assert.notEqual(wrong.stroke, correct.stroke);
    assert.ok(contrast(wrong.stroke, wrong.keyline) >= 3);
    assert.ok(await marker(page, 'guess').locator('[data-glyph="cross"]').isVisible());
    assert.equal(wrong.pointerEvents, 'none');
    const svg = (await page.locator('.county-map svg').boundingBox())!;
    for (const mark of [await paint('target'), wrong]) {
      assert.ok(mark.x >= svg.x + 10 && mark.x <= svg.x + svg.width - 10);
      assert.ok(mark.y >= svg.y + 10 && mark.y <= svg.y + svg.height - 10);
    }
    const controls = (await page.locator('.county-map__controls').boundingBox())!;
    assert.ok(controls.y >= svg.y + svg.height, 'Zoom controls must be outside the network viewport');

    await page.evaluate(view => window.tubeTest.mount({ pick: true, view }), promptView);
    const point = (await stationPositions(page)).find(point => point.code === pair.guess)!;
    await page.touchscreen.tap(point.x, point.y);
    assert.equal(await selected(page).getAttribute('data-code'), pair.guess);
    const tentative = await paint('selection');
    assert.equal(tentative.path, target.path);
    assert.equal(tentative.path, wrong.path);
    assert.ok(contrast(tentative.stroke, tentative.canvas) >= 3);
    assert.ok((await selected(page).boundingBox())!.width >= 6);
    assert.deepEqual(await readView(page), promptView, 'Picking a station must not move the camera');
    assert.equal(tentative.pointerEvents, 'none');
    assert.equal(await page.locator('circle[data-target], circle[data-guess]').count(), 0);
  });
}

async function centreStation(page: Page) {
  const bounds = (await map(page).boundingBox())!;
  const distance = (point: { x: number; y: number }) =>
    Math.hypot(point.x - bounds.x - bounds.width / 2, point.y - bounds.y - bounds.height / 2);
  return (await stationPositions(page)).sort((a, b) => distance(a) - distance(b))[0];
}

test('zoom controls report the active camera while repeated wheel and pan never pick', async t => {
  const page = await fixture.open(t);
  await page.evaluate(() => window.tubeTest.mount({ pick: true }));
  const reset = page.getByRole('button', { name: 'Reset map view' });
  const zoomOut = page.getByRole('button', { name: 'Zoom out' });
  assert.equal(await reset.getAttribute('aria-disabled'), 'true', 'Reset must reflect fit versus active zoom');
  assert.equal(await zoomOut.getAttribute('aria-disabled'), 'true');
  const anchor = await centreStation(page);
  await page.mouse.move(anchor.x, anchor.y);
  await page.mouse.down();
  let scale = 1;
  for (let n = 0; n < 4; n++) {
    await page.mouse.wheel(0, -100);
    await page.waitForFunction(previous => window.tubeTest.readView().scale > previous, scale);
    scale = (await readView(page)).scale;
  }
  const after = (await stationPositions(page)).find(point => point.code === anchor.code)!;
  assert.ok(Math.hypot(anchor.x - after.x, anchor.y - after.y) < 3, 'Wheel zoom must stay anchored at its station');
  await page.mouse.up();
  assert.deepEqual(await pickLog(page), []);
  assert.equal(await reset.getAttribute('aria-disabled'), 'false');
  assert.equal(await zoomOut.getAttribute('aria-disabled'), 'false');
  await page.mouse.click(after.x, after.y);
  assert.equal(await selected(page).getAttribute('data-code'), anchor.code);
  const markerWidth = (await marker(page, 'selection').boundingBox())!.width;
  await page.keyboard.press('+');
  assert.ok((await readView(page)).scale > scale);
  assert.ok(Math.abs((await marker(page, 'selection').boundingBox())!.width - markerWidth) < 1);
  const beforePan = await readView(page);
  await page.mouse.move(after.x, after.y);
  await page.mouse.down();
  await page.mouse.move(after.x + 45, after.y + 25, { steps: 6 });
  await page.mouse.up();
  const panned = await readView(page);
  assert.equal(panned.scale, beforePan.scale);
  assert.ok(Math.hypot(panned.x - beforePan.x, panned.y - beforePan.y) > 15);
  assert.deepEqual(await pickLog(page), [anchor.code]);
  await reset.click();
  assert.equal((await readView(page)).scale, 1);
  assert.equal(await selected(page).getAttribute('data-code'), anchor.code);
});

test('two successive two-finger zooms consume both releases and leave fresh taps working', async t => {
  const page = await fixture.open(t, phone);
  await page.evaluate(() => window.tubeTest.mount({ pick: true }));
  const cdp = await page.context().newCDPSession(page);
  const anchor = await centreStation(page);
  const stationary = { id: 1, x: Math.round(anchor.x), y: Math.round(anchor.y) };
  const second = { id: 2, x: stationary.x + 38, y: stationary.y };
  const moved = { ...second, x: second.x + 24 };
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: typeof stationary[], timestamp: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints, timestamp });
  const epoch = Date.now() / 1000 - 1.5;
  for (let i = 0; i < 2; i++) {
    const start = epoch + i * .8;
    const before = (await readView(page)).scale;
    await touch('touchStart', [stationary, second], start);
    await touch('touchMove', [stationary, moved], start + .3);
    await touch('touchEnd', [moved], start + .5);
    await touch('touchEnd', [], start + .6);
    const after = (await stationPositions(page)).find(point => point.code === anchor.code)!;
    assert.ok(Math.hypot(after.x - stationary.x, after.y - stationary.y) < 3, 'Stationary contact remains on its station');
    assert.ok((await readView(page)).scale > before);
    assert.deepEqual(await pickLog(page), []);
  }
  const zoomIn = page.getByRole('button', { name: 'Zoom in' });
  const beforeControl = (await readView(page)).scale;
  await zoomIn.tap();
  const tappedScale = (await readView(page)).scale;
  assert.ok(tappedScale > beforeControl);
  const afterControl = (await stationPositions(page)).find(point => point.code === anchor.code)!;
  await page.touchscreen.tap(afterControl.x, afterControl.y);
  await page.touchscreen.tap(afterControl.x, afterControl.y);
  assert.equal(await selected(page).getAttribute('data-code'), anchor.code);
  assert.equal((await readView(page)).scale, tappedScale);
  assert.equal(await page.locator('circle[data-target], circle[data-guess]').count(), 0, 'Double tap remains tentative');
});

test('keyboard preview is separate from tentative selection and held Enter does not repick', async t => {
  const page = await fixture.open(t);
  await page.evaluate(() => window.tubeTest.mount({ pick: true }));
  await map(page).focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await marker(page, 'preview').count(), 1);
  assert.equal(await selected(page).count(), 0);
  assert.deepEqual(await pickLog(page), []);
  await page.keyboard.press('Shift+Enter');
  assert.deepEqual(await pickLog(page), []);
  await page.keyboard.press('Escape');
  assert.equal(await marker(page, 'preview').count(), 0);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  assert.equal((await pickLog(page)).length, 1);
  assert.equal(await selected(page).count(), 1);
  await page.keyboard.press('ArrowRight');
  assert.equal(await selected(page).count(), 0);
  assert.equal((await pickLog(page)).length, 1);
});
