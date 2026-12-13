import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { points, routes } from '../src/river.ts';

const chrome = process.env.CHROMIUM_PATH ?? [
  '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/chromium', chromium.executablePath(),
].find(existsSync);
const routeCoordinates = routes.map(({ stops }) => stops.map(stop => typeof stop === 'string' ? points[stop] : stop));

function luminance(color: string): number {
  const channels = color.match(/\d+/gu)?.map(Number);
  assert.equal(channels?.length, 3, color);
  return channels!.map(channel => {
    const s = channel / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }).reduce((sum, channel, i) => sum + channel * [0.2126, 0.7152, 0.0722][i], 0);
}

const contrast = (a: string, b: string) => {
  const [lo, hi] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (hi + 0.05) / (lo + 0.05);
};

test('Thames ribbon and quiet labels render in both palettes, beneath the in-water routes', { skip: !chrome }, async t => {
  const bundle = await build({
    entryPoints: [fileURLToPath(new URL('../src/river.ts', import.meta.url))],
    bundle: true, write: false, format: 'iife', globalName: 'RiverLayer',
  });
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1400, height: 610 }, colorScheme: 'light' });
  await page.setContent(`<meta name="color-scheme" content="light dark"><style>body{margin:0}</style>
    <svg viewBox="0 645 2200 650" width="1400" height="610"><g id="world"></g></svg>`);
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const initial = await page.evaluate(() => {
    const world = document.querySelector<SVGGElement>('#world')!;
    const layer = (window as Window & { RiverLayer?: { drawThames?: (group: SVGGElement) => void } }).RiverLayer;
    if (!layer?.drawThames) return false;
    layer.drawThames(world);
    return true;
  });
  assert.ok(initial, 'river.ts must export drawThames');

  const readings = async () => page.evaluate(() => {
    const world = document.querySelector<SVGGElement>('#world')!;
    const path = world.querySelector<SVGPathElement>('path[data-river="thames"]')!;
    const css = getComputedStyle(path);
    const labels = Array.from(world.querySelectorAll('text'));
    const cityBox = labels[1]?.getBBox();
    const casing = Array.from(world.querySelectorAll('path')).find(candidate => candidate !== path);
    return {
      groups: world.children.length, nodes: world.querySelectorAll('*').length,
      length: path.getTotalLength(), width: parseFloat(css.strokeWidth), join: css.strokeLinejoin,
      water: css.stroke, edge: casing ? getComputedStyle(casing).stroke : '',
      casingWidth: casing ? parseFloat(getComputedStyle(casing).strokeWidth) : 0,
      labelInk: labels[0] && getComputedStyle(labels[0]).fill,
      labels: labels.map(label => ({ text: label.textContent, geography: label.getAttribute('data-geography') })),
      cityLabel: cityBox && { left: cityBox.x, right: cityBox.x + cityBox.width },
      leaks: world.querySelector('[data-code], [data-line], title') !== null,
      nonInteractive: css.pointerEvents === 'none',
    };
  });
  const light = await readings();
  assert.equal(light.groups, 1);
  assert.ok(light.nodes <= 7);
  assert.ok(light.width >= 36);
  assert.ok(light.casingWidth > light.width && light.casingWidth - light.width <= 8);
  assert.equal(light.join, 'round');
  assert.ok(light.length > 2200);
  assert.ok(light.labels.length >= 2);
  for (const label of light.labels) assert.deepEqual(label, { text: 'River Thames', geography: 'river' });

  assert.equal(light.leaks, false);
  assert.equal(light.nonInteractive, true);

  await page.emulateMedia({ colorScheme: 'dark' });
  const dark = await readings();
  assert.notEqual(dark.water, light.water);
  assert.equal(dark.length, light.length);
  for (const { water, edge, labelInk } of [light, dark]) {
    assert.notEqual(water, edge);
    assert.ok(contrast(water, labelInk) >= 4.5, `${water} / ${labelInk}`);
  }

  const geometry = await page.evaluate(({ piers, corridors }) => {
    const path = document.querySelector<SVGPathElement>('[data-river="thames"]')!;
    const length = path.getTotalLength();
    const river = Array.from({ length: Math.ceil(length) + 1 }, (_, step) => path.getPointAtLength(Math.min(length, step)));
    const distance = (x: number, y: number) => river.reduce((best, p) => Math.min(best, Math.hypot(x - p.x, y - p.y)), Infinity);
    // Independently positioned atlas corridors from the brief, not the path definition.
    const guides = [[255, 1110], [428, 835], [710, 902], [840, 946], [1010, 841], [1236, 779],
      [1440, 811], [1530, 940], [1600, 1060], [1684, 955], [1740, 855], [1945, 1031]];
    const land = [];
    for (const stops of corridors) {
      for (let i = 1; i < stops.length; i++) {
        const [x, y] = stops[i - 1];
        const [nx, ny] = stops[i];
        const n = Math.ceil(Math.hypot(nx - x, ny - y) / 2);
        for (let step = 0; step <= n; step++) {
          const p = step / n;
          const tx = x + (nx - x) * p;
          const ty = y + (ny - y) * p;
          if (distance(tx, ty) > 20) land.push([tx, ty]);
        }
      }
    }
    return {
      land: land.slice(0, 5),
      offRiver: Object.entries(piers).filter(([, [x, y]]) => distance(x, y) > 20),
      missedGuides: guides.filter(([x, y]) => distance(x, y) > 16),
      westRailInWater: [[399, 864], [456, 807]].filter(([x, y]) => distance(x, y) < 27),
    };
  }, { piers: points, corridors: routeCoordinates });
  assert.deepEqual(geometry, { land: [], offRiver: [], missedGuides: [], westRailInWater: [] });
  assert.ok(light.cityLabel && light.cityLabel.left >= 1345 && light.cityLabel.right <= 1434,
    'City label must clear the Tower pier and Wapping–Rotherhithe rail crossing');
});
