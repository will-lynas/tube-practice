import assert from 'node:assert/strict';
import test from 'node:test';
import type { Page } from 'playwright-core';
import { groups, lineCodes, lineIds, quizLocations, stationUnion } from './lines-oracle.ts';
import type { LineId } from './lines-oracle.ts';
import * as f from './tube-browser.fixture.ts';

// Run against local dist: node --test tests/lines-tour.browser.ts
const tube = groups.Underground;
const circles = (page: Page) => page.locator('svg circle[data-code]');
const openPicker = (page: Page) => f.button(page, 'Lines').click();
const action = (page: Page, name: string) => f.button(page, name).click();
const line = (page: Page, id: LineId) => page.locator(`input[data-line-id="${id}"]`);
const group = (page: Page, name: keyof typeof groups) => page.locator(`input[data-network="${name}"]`);
const networks = Object.keys(groups) as (keyof typeof groups)[];

async function assertMap(page: Page, selected: readonly LineId[]) {
  await circles(page).first().waitFor({ state: 'attached' });
  const actual = await circles(page).evaluateAll(nodes => nodes.map(node => node.getAttribute('data-code')).sort());
  const label = selected.join(', ');
  assert.equal(new Set(actual).size, actual.length, `${label}: duplicate interchange circle`);
  assert.deepEqual(actual, stationUnion(selected), `${label}: active station IDs`);
  const paths = await page.locator('svg path[data-line]').evaluateAll(nodes =>
    [...new Set(nodes.map(node => node.getAttribute('data-line')))].sort());
  assert.deepEqual(paths, [...selected].sort(), `${label}: active route paths`);
}

async function assertDraft(page: Page, selected: readonly LineId[]) {
  const inputs = await page.locator('input[data-line-id]').evaluateAll(nodes => nodes.map(node => {
    if (!(node instanceof HTMLInputElement) || node.type !== 'checkbox') throw new Error('Expected line checkbox');
    return [node.dataset.lineId, node.checked] as const;
  }));
  assert.deepEqual(inputs.map(([id]) => id).sort(), [...lineIds].sort(), 'exactly one checkbox per line');
  assert.deepEqual(inputs.filter(([, checked]) => checked).map(([id]) => id).sort(), [...selected].sort(), 'draft line ticks');
  for (const name of networks) {
    assert.equal(await group(page, name).isChecked(), groups[name].every(id => selected.includes(id)), `${name}: group tick`);
  }
}

async function apply(page: Page, selection: readonly LineId[]) {
  const control = f.button(page, 'Apply');
  await control.click();
  await control.waitFor({ state: 'hidden' });
  await assertMap(page, selection);
}

async function selectOnly(page: Page, id: LineId) {
  await openPicker(page);
  await action(page, 'None');
  await line(page, id).check();
  await assertDraft(page, [id]);
  await apply(page, [id]);
}

async function gradeFindPrompt(page: Page, course: 'waterloo-city' | 'dlr') {
  const prompt = f.heading(page, /^Find\s+/);
  const name = (await prompt.innerText()).replace(/^Find\s+/, '').trim();
  const code = quizLocations.get(name.toLowerCase().replace(/\s*\([^)]*\)$/, ''));
  assert.ok(code && lineCodes[course].includes(code), `${course}: non-course prompt ${name}`);
  const confirm = f.confirm(page);
  if (await confirm.isVisible()) assert.ok(await confirm.isDisabled(), 'Cannot confirm without a pick');

  const circle = circles(page).and(page.locator(`[data-code="${code}"]`));
  await circle.scrollIntoViewIfNeeded();
  const { x, y } = await circle.evaluate(marker => {
    if (!(marker instanceof SVGCircleElement)) throw new Error('Expected a real SVG circle');
    const matrix = marker.getScreenCTM();
    if (!matrix) throw new Error('No station screen projection');
    const p = new DOMPoint(marker.cx.baseVal.value, marker.cy.baseVal.value).matrixTransform(matrix);
    if (!marker.ownerSVGElement?.contains(document.elementFromPoint(p.x, p.y))) {
      throw new Error(`Station ${marker.dataset.code} centre is obscured at ${p.x}, ${p.y}`);
    }
    return { x: p.x, y: p.y };
  });
  await page.mouse.click(x, y);
  assert.equal(await prompt.innerText(), `Find ${name}`, 'A pick must not grade before Confirm');
  assert.equal(await f.next(page).count(), 0, 'No graded feedback before Confirm');
  await confirm.click();
  const outcome = await f.heading(page, /^Correct:/).innerText();
  assert.equal(outcome.trim(), `Correct: ${name}`);
  await f.next(page).press('Enter');
  return { code, name };
}

const learn = (page: Page) => page.getByRole('button', { name: /^Learn\b/ }).click();

// Names here are observed prompt/row data, not selectors. Read the semantic
// table so this works with either catalogue-wide or course-filtered Stats.
async function statsRow(page: Page, name: string) {
  const table = f.statsTable(page);
  await table.waitFor();
  const headers = await table.getByRole('columnheader').allTextContents();
  const statusColumn = headers.findIndex(text => text.trim() === 'Status');
  assert.ok(statusColumn >= 0, 'Expected a Status column in Stations');
  const rows = await table.getByRole('row').evaluateAll((rows, column) => rows.flatMap(row => {
    if (!(row instanceof HTMLTableRowElement)) return [];
    const label = row.querySelector('th[scope="row"], [role="rowheader"]')?.textContent?.trim();
    return label ? [{ label, status: row.cells[column]?.textContent?.trim(), due: row.querySelector('time')?.dateTime ?? null }] : [];
  }), statusColumn);
  const found = rows.filter(row => row.label === name);
  assert.equal(found.length, 1, `Expected one Stats row for answered prompt ${name}`);
  return found[0];
}

async function verifyGradeInStats(page: Page, name: string) {
  await f.link(page, 'Stats').click();
  await f.expectMode(page, 'find');
  const graded = await statsRow(page, name);
  assert.equal(graded.status, 'Learning');
  assert.ok(graded.due && Date.parse(graded.due) > Date.parse(f.today.instant), 'A correct grade must schedule a future review');
  await f.setMode(page, 'name');
  assert.deepEqual(await statsRow(page, name), { label: name, status: 'Not started', due: null }, 'Find it must not grade Name it');
  await f.setMode(page, 'find');
  assert.deepEqual(await statsRow(page, name), graded);
  await f.link(page, 'Practice').click();
  return graded;
}

test('London Station Practice Lines: TfL selections, persistence and real filtered grades', { timeout: 120_000 }, async t => {
  assert.ok(!process.env.TUBE_TEST_URL, 'The Lines tour only uses local dist');
  await f.setup();
  t.after(f.teardown);
  const page = await f.open(t, { context: { viewport: { width: 1440, height: 1100 } } });
  await circles(page).first().waitFor({ state: 'attached' });
  assert.equal(await circles(page).count(), 272, 'Baseline must render all and only the 272 Tube stations');
  assert.equal(await f.button(page, 'Lines').count(), 1, 'Expected one accessible Lines picker on the Tube baseline');
  await assertMap(page, tube);

  await openPicker(page);
  await assertDraft(page, tube);
  await action(page, 'None');
  await assertDraft(page, []);
  await line(page, 'rb4').check();
  await assertMap(page, tube); // Draft changes must not affect the active map.
  await action(page, 'Cancel');
  await assertMap(page, tube);
  await openPicker(page);
  await assertDraft(page, tube);
  await action(page, 'Cancel');

  for (const id of lineIds) await selectOnly(page, id);
  for (const name of networks) {
    await openPicker(page);
    await action(page, 'None');
    await group(page, name).check();
    await assertDraft(page, groups[name]);
    await group(page, name).uncheck();
    await assertDraft(page, []);
    await group(page, name).check();
    await apply(page, groups[name]);
  }
  await openPicker(page);
  await action(page, 'All');
  await assertDraft(page, lineIds);
  await apply(page, lineIds);
  await openPicker(page);
  await action(page, 'Tube only');
  await assertDraft(page, tube);
  await apply(page, tube);

  await f.setMode(page, 'find');
  await selectOnly(page, 'waterloo-city');
  await learn(page);
  const tubeFirst = await gradeFindPrompt(page, 'waterloo-city');
  const tubeSecond = await gradeFindPrompt(page, 'waterloo-city');
  assert.notEqual(tubeFirst.code, tubeSecond.code, 'The two Tube prompts must be distinct');
  const tubeGrade = await verifyGradeInStats(page, tubeFirst.name);

  await selectOnly(page, 'dlr');
  await f.reload(page);
  await assertMap(page, ['dlr']);
  await openPicker(page);
  await assertDraft(page, ['dlr']);
  await action(page, 'Cancel');
  await f.expectMode(page, 'find');
  await learn(page);
  const seen = new Set<string>();
  let dlrName: string | undefined;
  const tubeCodes = new Set(stationUnion(tube));
  // Complete one genuine Learn batch; only five DLR IDs are shared with Tube.
  for (let i = 0; i < 5; i++) {
    const { code, name } = await gradeFindPrompt(page, 'dlr');
    assert.ok(!seen.has(code), `DLR repeated a correct prompt: ${code}`);
    seen.add(code);
    if (!tubeCodes.has(code)) dlrName = name;
  }
  if (!dlrName) {
    await learn(page);
    const { code, name } = await gradeFindPrompt(page, 'dlr');
    assert.ok(!tubeCodes.has(code), 'Expected to grade a location that is genuinely DLR-only');
    dlrName = name;
  }
  await verifyGradeInStats(page, dlrName);

  await openPicker(page);
  await action(page, 'Tube only');
  await apply(page, tube);
  await f.reload(page);
  await assertMap(page, tube);
  await f.link(page, 'Stats').click();
  await f.expectMode(page, 'find');
  assert.deepEqual(await statsRow(page, tubeFirst.name), tubeGrade, 'Switching to DLR and back must not change Tube progress');
});
