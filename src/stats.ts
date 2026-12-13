import { getHeatmapData } from './engine.ts';
import type { Progress } from './engine.ts';
import { renderHeatmap } from './heatmap.ts';
import type { ActivateCalendar, ClearCalendar } from './heatmap.ts';
import { completedCalendar, dueCalendar } from './review-calendar-data.ts';
import { getLineStats, getStats, statuses } from './stats-data.ts';
import { counties } from './counties.ts';
import { codesFor } from './network.ts';
import { studyCodes } from './study-scope.ts';

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string | number | null, className?: string) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = String(text);
  if (className) node.className = className;
  return node;
}

const progressStages = [...statuses].reverse();
const learntDescription = 'Last scheduled interval was at least 14 days';
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const difficultyFormat = new Intl.NumberFormat(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const percentFormat = new Intl.NumberFormat(undefined, { style: 'percent' });

function countyTable(rows: ReturnType<typeof getStats>['rows']) {
  const table = element('table', null, 'stats-table stats-table--counties');
  table.createCaption().textContent = 'Stations';
  const headings = table.createTHead().insertRow();
  for (const label of ['Station', 'Status', 'Difficulty', 'Recall now', 'Next review']) {
    const header = element('th', label);
    header.scope = 'col';
    headings.append(header);
  }
  const body = table.createTBody();
  const entries = rows.map(({ county, status, due, difficulty, recall }) => {
    const row = body.insertRow();
    const heading = element('th', county.name);
    heading.scope = 'row';
    row.append(heading);
    const stage = element('span', status, 'stats-status');
    stage.dataset.status = status;
    if (status === 'Learnt') stage.title = learntDescription;
    row.insertCell().append(stage);
    row.insertCell().textContent = difficulty === null ? '—' : difficultyFormat.format(difficulty);
    row.insertCell().textContent = recall === null ? '—' : percentFormat.format(recall);
    const next = row.insertCell();
    if (due) {
      const time = element('time', dateFormat.format(due));
      time.dateTime = due.toISOString();
      next.append(time);
    } else next.textContent = '—';
    return { row, difficulty, recall };
  });

  let activeSort: { header: HTMLTableCellElement; arrow: HTMLSpanElement } | undefined;
  for (const [index, key, description] of [
    [2, 'difficulty', 'Estimated difficulty: 1 is easiest, 10 is hardest.'],
    [3, 'recall', 'Estimated chance of remembering this station now.'],
  ] as const) {
    const header = headings.cells[index];
    const button = element('button', header.textContent, 'stats-sort');
    const arrow = element('span', '↕');
    arrow.setAttribute('aria-hidden', 'true');
    button.append(arrow);
    button.type = 'button';
    button.title = description;
    button.setAttribute('aria-description', description);
    button.addEventListener('click', () => {
      const ascending = header.getAttribute('aria-sort') !== 'ascending';
      if (activeSort && activeSort.header !== header) {
        activeSort.header.removeAttribute('aria-sort');
        activeSort.arrow.textContent = '↕';
      }
      header.setAttribute('aria-sort', ascending ? 'ascending' : 'descending');
      arrow.textContent = ascending ? '↑' : '↓';
      activeSort = { header, arrow };
      const sorted = [...entries].sort((a, b) => {
        const left = a[key], right = b[key];
        if (left === null) return right === null ? 0 : 1;
        if (right === null) return -1;
        return ascending ? left - right : right - left;
      });
      body.append(...sorted.map(entry => entry.row));
    });
    header.replaceChildren(button);
  }
  return table;
}

function progressBar({ counts, total }: Pick<ReturnType<typeof getStats>, 'counts' | 'total'>) {
  const bar = element('div', null, 'stats-progress__bar');
  bar.setAttribute('aria-hidden', 'true');
  for (const status of progressStages) {
    const count = counts[status];
    if (!count) continue;
    const segment = element('span', null, 'stats-progress__segment');
    segment.dataset.status = status;
    segment.style.inlineSize = `${100 * count / total}%`;
    bar.append(segment);
  }
  return bar;
}

function lineTable(stationsByLine: ReturnType<typeof getLineStats>) {
  const table = element('table', null, 'stats-table stats-lines');
  table.createCaption().textContent = 'By line';
  const headings = table.createTHead().insertRow();
  for (const label of ['Line', ...progressStages]) {
    const header = element('th');
    header.scope = 'col';
    if (label !== 'Line') {
      const swatch = element('span', null, 'stats-progress__segment stats-lines__stage-swatch');
      swatch.dataset.status = label;
      swatch.setAttribute('aria-hidden', 'true');
      header.append(swatch);
    }
    header.append(label);
    headings.append(header);
  }
  const body = table.createTBody();
  for (const stats of stationsByLine) {
    const { line, total, counts } = stats;
    const row = body.insertRow();
    const heading = element('th');
    heading.scope = 'row';
    const route = element('div', null, 'stats-lines__route');
    const label = element('span', null, 'stats-lines__label');
    const swatch = element('span', null, 'stats-lines__swatch');
    swatch.style.setProperty('--route-color', line.color);
    swatch.setAttribute('aria-hidden', 'true');
    label.append(swatch, element('span', line.label, 'stats-lines__name'));
    route.append(label, progressBar(stats));
    heading.append(route);
    row.append(heading);
    row.insertCell().textContent = `${counts.Learnt}/${total}`;
    row.insertCell().textContent = String(counts.Learning);
    row.insertCell().textContent = String(counts['Not started']);
  }
  return table;
}

function progressBreakdown(scoped: ReturnType<typeof getStats>, tubeOnly: boolean, stationsByLine: ReturnType<typeof getLineStats>) {
  const { counts, total, dueNow } = scoped;
  const section = element('section', null, 'stats-progress');
  const overall = element('div', null, 'stats-progress__scope');
  const heading = element('h3', tubeOnly ? 'All stations' : 'Selected locations');
  heading.id = 'stats-progress-title';
  section.setAttribute('aria-labelledby', heading.id);
  const summary = element('dl', null, 'stats-summary');
  const metrics = [['Total', total], ...progressStages.map(status => [status, counts[status]] as const), ['Due now', dueNow]] as const;
  for (const [label, value] of metrics) {
    const metric = element('div');
    const name = element('dt', label);
    if (label === 'Learnt') name.title = learntDescription;
    metric.append(name, element('dd', value));
    summary.append(metric);
  }
  overall.append(heading, progressBar(scoped), summary);
  section.append(overall, lineTable(stationsByLine));
  return section;
}

export function renderStats(state: Progress, selectedLines: ReadonlySet<string>) {
  const now = new Date();
  const scope = codesFor(selectedLines);
  const scoped = getStats(state, now, scope);
  const content = element('div', null, 'stats-content');
  const credits = element('footer', null, 'stats-credits');
  const link = element('a', 'Map credits');
  link.href = '/MAP.md';
  credits.append(element('span', 'Powered by TfL Open Data'), ' · ', link);
  const calendars = element('div', null, 'stats-calendars');
  // Raw codes retain both halves' history even when there is only one Stats row;
  // include an out-of-scope sibling only when its saved schedule is projected.
  const allowed = new Set([...scope, ...studyCodes(scope, state.cards)]);
  // Keep old, unattributed Tube history in the full Tube scope only.
  const fullTube = counties.every(({ code }) => scope.has(code));
  const { reviews, due } = getHeatmapData(state, allowed, { includeUnassigned: fullTube });
  const byLine = getLineStats(state, selectedLines, now);
  content.append(progressBreakdown(scoped, fullTube && scope.size === counties.length, byLine), calendars, credits, countyTable(scoped.rows));
  return { content, renderCalendar: () => {
    if (calendars.childElementCount) return;
    let clearActive: ClearCalendar | undefined;
    const activate: ActivateCalendar = clear => {
      if (clearActive !== clear) clearActive?.();
      clearActive = clear;
    };
    renderHeatmap(calendars, completedCalendar(reviews, now), activate);
    renderHeatmap(calendars, dueCalendar(due, now), activate);
  } };
}
