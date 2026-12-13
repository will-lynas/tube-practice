import assert from 'node:assert/strict';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Locator, Page } from 'playwright-core';
import { createEmptyCard, fsrs, Rating } from 'ts-fsrs';
import { lines } from '../src/network.ts';
import * as f from './tube-browser.fixture.ts';

before(f.setup);
after(f.teardown);

const linesKey = 'tube-trainer:lines:v1';
const selection = ['bakerloo', 'circle', 'district', 'hammersmith-city', 'northern', 'waterloo-city', 'elizabeth', 'london-cable-car', 'rb1'];
const yesterday = new Date('2026-05-02T12:00:00Z');
const reviewed = fsrs().next(createEmptyCard(yesterday), yesterday, Rating.Good).card;
const tube = (codes: string) => codes.split(' ').map(code => `940GZZLU${code}`);
const snapshot = (learnt: string[], learning: string[]) => JSON.stringify({
  version: 1,
  cards: Object.fromEntries([...learnt.map(code => [code, { ...reviewed, scheduled_days: 14 }]),
    ...learning.map(code => [code, { ...reviewed, scheduled_days: 13 }])]),
  reviewLog: [yesterday.toISOString()], reviewCountries: { 0: '940GZZLUWLO' },
});
const name = snapshot(
  [...tube('WLO EMB BST CHX EAC OXC PAH PCC MYB KPK ALD BBN BKF BWT CST GTR HSC KSX BND'), '910GABWDXR', '930GCAW', '930GGNW', '930GNEL', '930GWMP'],
  [...tube('BNK WJN WYC ERC FCN LVT RYO WSP GHK HSK VIC'), '930GEMB'],
);
const find = snapshot(tube('BNK'), tube('WLO'));
const mixed = { [linesKey]: JSON.stringify(selection), [f.progressKey('name')]: name, [f.progressKey('find')]: find };
const byLine = (page: Page) => page.getByRole('table', { name: 'By line', exact: true });
const row = (table: Locator, name: string) => table.getByRole('row').filter({ has: table.page().getByRole('rowheader', { name, exact: true }) });
const rowNames = (table: Locator) => table.getByRole('rowheader').allTextContents();
const cells = (table: Locator, name: string) => row(table, name).getByRole('cell').allTextContents();
const summary = (page: Page) => page.locator('.stats-summary > div').evaluateAll(metrics => Object.fromEntries(
  metrics.map(metric => [metric.querySelector('dt')!.textContent, Number(metric.querySelector('dd')!.textContent)]),
));
const stages = ['Learnt', 'Learning', 'Not started'];

async function openStats(page: Page) {
  await f.link(page, 'Stats').click();
  await f.visible(byLine(page), 'Stats must show a native table comparing the selected lines');
  return byLine(page);
}

async function proportions(location: Locator, total: number, counts: number[]) {
  const bar = location.locator('.stats-progress__bar');
  assert.equal(await bar.getAttribute('aria-hidden'), 'true', 'The text cells already give the exact counts');
  const segments = await bar.evaluate(el => [...el.children].map(segment => ({
    status: (segment as HTMLElement).dataset.status,
    width: segment.getBoundingClientRect().width,
    barWidth: el.getBoundingClientRect().width,
    color: getComputedStyle(segment).backgroundColor,
  })));
  assert.deepEqual(segments.map(({ status }) => status), stages.filter((_, i) => counts[i] > 0));
  assert.equal(new Set(segments.map(({ color }) => color)).size, segments.length, 'Paint each present stage distinctly');
  for (const [j, count] of counts.filter(Boolean).entries()) {
    const { width, barWidth } = segments[j];
    assert.ok(barWidth > 0 && Math.abs(width - barWidth * count / total) < 1, JSON.stringify(segments[j]));
  }
}

test('Stats compares mixed line progress with shared headers and a unique overall summary', async t => {
  const page = await f.open(t, { legacy: mixed });
  const table = await openStats(page);
  assert.deepEqual(await table.getByRole('columnheader').allTextContents(), ['Line', ...stages]);
  const expected = [
    ['Bakerloo', '10/25', '2', '13'], ['Circle', '11/35', '8', '16'], ['District', '6/60', '3', '51'],
    ['Hammersmith & City', '5/29', '6', '18'], ['Northern', '5/52', '1', '46'], ['Waterloo & City', '1/2', '1', '0'],
    ['Elizabeth line', '3/41', '2', '36'], ['London Cable Car', '0/2', '0', '2'], ['RB1', '4/19', '1', '14'],
  ];
  assert.deepEqual(await rowNames(table), expected.map(([name]) => name));
  for (const [line, ...values] of expected) assert.deepEqual(await cells(table, line), values, line);
  assert.equal(await page.locator('.stats-summary').count(), 1);
  assert.deepEqual(await summary(page), { Total: 201, Learnt: 24, Learning: 12, 'Not started': 165, 'Due now': 36 });
  await proportions(row(table, 'Bakerloo'), 25, [10, 2, 13]);
  await proportions(row(table, 'London Cable Car'), 2, [0, 0, 2]);
  await proportions(row(table, 'Waterloo & City'), 2, [1, 1, 0]);
  assert.equal(await row(f.statsTable(page), 'Waterloo').count(), 1, 'Shared stops stay unique in Stations');
  assert.equal(await row(f.statsTable(page), 'Paddington').count(), 1, 'The combined scope still groups Paddington');
  const reviews = page.getByRole('grid', { name: 'Completed reviews' });
  assert.match(await reviews.locator('button[data-date="2026-05-02"]').getAttribute('aria-label') ?? '', /\b1 attempt\b/);
  assert.equal(await page.getByRole('grid', { name: 'Reviews due' }).count(), 1);
  assert.deepEqual(await f.storage(page), [name, find]);
});

test('switching modes and changing selected lines with the same station union updates only the appropriate Stats', async t => {
  const page = await f.open(t, { legacy: mixed });
  const table = await openStats(page);
  await f.setMode(page, 'find');
  await row(table, 'Bakerloo').getByRole('cell', { name: '0/25', exact: true }).waitFor();
  assert.deepEqual(await cells(table, 'Waterloo & City'), ['1/2', '1', '0']);
  assert.deepEqual(await cells(table, 'RB1'), ['0/19', '0', '19']);
  assert.deepEqual(await summary(page), { Total: 201, Learnt: 1, Learning: 1, 'Not started': 199, 'Due now': 2 });
  await f.setMode(page, 'name');
  await row(table, 'Bakerloo').getByRole('cell', { name: '10/25', exact: true }).waitFor();
  const before = await summary(page);
  const stationNames = await rowNames(f.statsTable(page));
  assert.equal(await row(table, 'RB4').count(), 0, 'RB1 already contains both RB4 piers, but RB4 is not selected');
  await f.button(page, 'Lines').click();
  const picker = page.getByRole('dialog', { name: 'Lines' });
  await picker.getByRole('checkbox', { name: 'Waterloo & City', exact: true }).uncheck();
  await picker.getByRole('checkbox', { name: 'RB4', exact: true }).check();
  await picker.getByRole('button', { name: 'Apply', exact: true }).click();
  await picker.waitFor({ state: 'hidden' });
  assert.equal(await row(table, 'Waterloo & City').count(), 0, 'Both stops are still selected via Northern');
  assert.deepEqual(await cells(table, 'RB4'), ['2/2', '0', '0']);
  await proportions(row(table, 'RB4'), 2, [2, 0, 0]);
  assert.deepEqual(await summary(page), before);
  assert.deepEqual(await rowNames(f.statsTable(page)), stationNames);
  assert.deepEqual(await f.storage(page), [name, find]);
});

test('the All picker preset shows 26 zero-progress services in a fresh mode', async t => {
  const page = await f.open(t);
  const table = await openStats(page);
  await f.button(page, 'Lines').click();
  const picker = page.getByRole('dialog', { name: 'Lines' });
  await picker.getByRole('button', { name: 'All', exact: true }).click();
  await picker.getByRole('button', { name: 'Apply', exact: true }).click();
  await picker.waitFor({ state: 'hidden' });
  assert.equal(await table.getByRole('rowheader').count(), 26);
  assert.deepEqual(await rowNames(table), lines.map(({ label }) => label));
  const values = await table.getByRole('cell').allTextContents();
  assert.equal(values.length, 26 * 3);
  for (let i = 0; i < values.length; i += 3) {
    assert.match(values[i + 2], /^[1-9]\d*$/);
    assert.deepEqual(values.slice(i, i + 2), [`0/${values[i + 2]}`, '0']);
  }
  assert.deepEqual(await cells(table, 'Thameslink'), ['0/65', '0', '65']);
  assert.deepEqual(await cells(table, 'Woolwich Ferry'), ['0/2', '0', '2']);
  assert.deepEqual(await summary(page), { Total: 536, Learnt: 0, Learning: 0, 'Not started': 536, 'Due now': 0 });
  await proportions(row(table, 'Thameslink'), 65, [0, 0, 65]);
  assert.deepEqual(await f.storage(page), [null, null]);
});

for (const { width, height, colorScheme } of [
  { width: 1100, height: 850, colorScheme: 'light' }, { width: 320, height: 760, colorScheme: 'dark' },
  { width: 1100, height: 850, colorScheme: 'dark' }, { width: 320, height: 760, colorScheme: 'light' },
] as const) test(`mixed line progress is legible and aligned at ${width}px in ${colorScheme} appearance`, async t => {
  const page = await f.open(t, { legacy: mixed, context: { viewport: { width, height }, colorScheme, isMobile: width === 320, hasTouch: width === 320 } });
  const table = await openStats(page);
  if (process.env.TUBE_LINE_STATS_CAPTURE_DIR) {
    await page.screenshot({ path: join(process.env.TUBE_LINE_STATS_CAPTURE_DIR, `tube-line-stats-${width}-${colorScheme}.png`) });
  }
  await proportions(row(table, 'Hammersmith & City'), 29, [5, 6, 18]);
  const geometry = await table.evaluate((el: HTMLTableElement) => {
    const bounds = (el: Element) => el.getBoundingClientRect();
    const table = bounds(el);
    const headings = [...el.tHead!.rows[0].cells].map(bounds);
    const range = document.createRange();
    const clippedHeadings = [...el.tHead!.rows[0].cells].flatMap((heading, i) => {
      range.selectNodeContents(heading.lastChild!);
      const text = range.getBoundingClientRect();
      return range.getClientRects().length === 1 && text.left >= headings[i].left - 1 && text.right <= headings[i].right + 1
        ? [] : [{ label: heading.textContent, width: text.width, columnWidth: headings[i].width }];
    });
    const rows = [...el.tBodies[0].rows].map(row => {
      const cells = [...row.cells];
      const label = cells[0].querySelector('.stats-lines__name')!;
      const bar = cells[0].querySelector('.stats-progress__bar')!;
      const swatch = cells[0].querySelector('.stats-lines__swatch')!;
      return {
        height: bounds(row).height,
        bar: [bounds(bar).left, bounds(bar).right],
        swatch: getComputedStyle(swatch).backgroundColor,
        outline: getComputedStyle(swatch).boxShadow,
        overlaps: cells.flatMap((cell, i) => {
          const value = i === 0 ? label : cell;
          range.selectNodeContents(value);
          const text = range.getBoundingClientRect();
          return text.left < headings[i].left - 1 || text.right > headings[i].right + 1 ? [value.textContent] : [];
        }),
      };
    });
    return { viewport: innerWidth, scroll: document.documentElement.scrollWidth, right: table.right, rows, clippedHeadings,
      aboveCalendars: table.bottom < bounds(document.querySelector('.stats-calendars')!).top,
      scheme: getComputedStyle(document.documentElement).colorScheme };
  });
  assert.equal(geometry.viewport, width);
  assert.equal(geometry.scheme, colorScheme);
  assert.ok(geometry.scroll <= width && geometry.right <= width, JSON.stringify(geometry));
  assert.deepEqual(geometry.clippedHeadings, [], 'Shared headings fit their columns without splitting words');
  assert.ok(geometry.aboveCalendars, 'Show line progress near the top, ahead of the calendars');
  assert.ok(geometry.rows.every(r => !r.overlaps.length && r.height <= (width === 320 ? 60 : 38)), JSON.stringify(geometry.rows));
  assert.ok(geometry.rows.every(r => r.bar[0] === geometry.rows[0].bar[0] && r.bar[1] === geometry.rows[0].bar[1]), 'Bars align to a common scale');
  assert.equal(geometry.rows[0].swatch, 'rgb(179, 99, 5)', 'Use the route’s identifier colour');
  assert.equal(geometry.rows[4].swatch, 'rgb(0, 0, 0)');
  assert.notEqual(geometry.rows[4].outline, 'none', 'The Northern line swatch has a visible edge in dark mode');
});
