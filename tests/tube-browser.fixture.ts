import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { access, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import type { Browser, BrowserContextOptions, Locator, Page } from 'playwright-core';

export type Mode = 'name' | 'find';
type Input = 'click' | 'tap';
export type Point = { x: number; y: number };
export const stationCount = 272;
const clock = new Date('2026-05-03T12:00:00.000Z');
export const today = { instant: clock.toISOString(), day: clock.toISOString().slice(0, 10) } as const;
export const phone = { viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true } satisfies BrowserContextOptions;
export const progressKey = (mode: Mode) => `tube-trainer:progress:v1:${mode}`;

const mime: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.png': 'image/png', '.json': 'application/json', '.md': 'text/markdown',
  '.woff2': 'font/woff2', '.webp': 'image/webp',
};
let server: Server | undefined;
let browser: Browser | undefined;
let url: URL;

export async function setup() {
  if (process.env.TUBE_TEST_URL) {
    url = new URL(process.env.TUBE_TEST_URL);
    assert.ok(url.protocol === 'https:' || url.protocol === 'http:', 'TUBE_TEST_URL must be an HTTP(S) Practice URL');
  } else {
    const dist = fileURLToPath(new URL('../dist/', import.meta.url));
    await access(join(dist, 'index.html')).catch(cause => {
      throw new Error(`Missing static build at ${dist}; run npm run build or set TUBE_TEST_URL`, { cause });
    });
    const local = createServer(async (req, res) => {
      try {
        const path = decodeURIComponent(new URL(req.url ?? '/', 'http://127.0.0.1').pathname);
        const target = resolve(dist, /^\/(?:stats\/?)?$/.test(path) ? 'index.html' : `.${path}`);
        const rel = relative(dist, target);
        const contentType = mime[extname(target)];
        if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel) || !contentType) throw new Error('Not a site asset');
        const body = await readFile(target);
        res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-store' }).end(body);
      } catch {
        if (!res.headersSent) res.writeHead(404);
        res.end();
      }
    });
    server = local;
    await new Promise<void>((ready, fail) => {
      local.once('error', fail);
      local.listen(0, '127.0.0.1', ready);
    });
    const address = local.address();
    assert.ok(address && typeof address !== 'string');
    url = new URL(`http://127.0.0.1:${address.port}/`);
  }
  const systemChrome = '/usr/bin/google-chrome';
  try {
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH ?? (existsSync(systemChrome) ? systemChrome : undefined),
      headless: true,
      timeout: 10_000,
    });
  } catch (error) {
    await teardown();
    throw error;
  }
}

export async function teardown() {
  try { await browser?.close(); }
  finally {
    const local = server;
    if (local?.listening) await new Promise<void>((done, fail) => local.close(error => error ? fail(error) : done()));
  }
}

export async function open(t: TestContext, { context, draw = 0, legacy = {} }: {
  context?: BrowserContextOptions; draw?: number; legacy?: Record<string, string>;
} = {}) {
  assert.ok(browser, 'Browser suite setup must run first');
  const session = await browser.newContext({ viewport: { width: 1100, height: 850 }, locale: 'en-GB', timezoneId: 'UTC', ...context });
  const errors: string[] = [];
  t.after(async () => {
    await session.close();
    assert.deepEqual(errors, [], 'Uncaught JavaScript errors');
  });
  const page = await session.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(4_000);
  page.setDefaultNavigationTimeout(15_000);
  await page.clock.setFixedTime(clock);
  await page.addInitScript(value => { Math.random = () => value; }, draw);
  if (Object.keys(legacy).length) {
    await page.addInitScript(({ origin, legacy }) => {
      if (location.origin === origin) for (const [k, v] of Object.entries(legacy)) {
        if (localStorage.getItem(k) === null) localStorage.setItem(k, v);
      }
    }, { origin: url.origin, legacy });
  }
  const response = await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  assert.ok(response?.ok(), `Practice returned HTTP ${response?.status()} at ${url.href}`);
  assert.equal(new URL(page.url()).origin, url.origin, 'Use the canonical Practice origin in TUBE_TEST_URL');
  return page;
}

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
export const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { name, exact: typeof name === 'string' });
export const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true });
export const answer = (page: Page) => page.getByRole('combobox', { name: 'Station', exact: true });
export const suggestions = (page: Page) => page.getByRole('listbox', { name: 'Station suggestions', exact: true });
export const confirm = (page: Page) => button(page, 'Confirm');
export const next = (page: Page) => button(page, 'Next');
export const statsTable = (page: Page) => page.getByRole('table', { name: 'Stations', exact: true });
const switcher = (page: Page, mode: Mode) => button(page, mode === 'name' ? 'Name it' : 'Find it');
export const svg = (page: Page) => page.locator('.county-map svg[aria-label="Tube map"]');
export const stations = (page: Page) => svg(page).locator('circle[data-code]');
const isCode = (code: unknown): code is string => typeof code === 'string' &&
  /^(?:940GZZLU[A-Z0-9]{3}|940GZZNEUGST|940GZZBPSUST)$/.test(code);
export function station(page: Page, code: string) {
  assert.ok(isCode(code), `Invalid NaPTAN station code: ${code}`);
  return svg(page).locator(`circle[data-code="${code}"]`);
}
export const stage = (page: Page, count: number) => page.getByText(new RegExp(`^New\\s*[·:]\\s*${count} remaining$`, 'i'));

export async function visible(locator: Locator, because: string) {
  try { await locator.waitFor({ state: 'visible' }); }
  catch (cause) { throw new Error(because, { cause }); }
}

export async function focused(locator: Locator) {
  assert.ok(await locator.evaluate(el => el === document.activeElement), `${locator} must receive focus`);
}

export async function expectMode(page: Page, mode: Mode) {
  assert.equal(await switcher(page, mode).getAttribute('aria-pressed'), 'true');
  assert.equal(await switcher(page, mode === 'find' ? 'name' : 'find').getAttribute('aria-pressed'), 'false');
}

export async function setMode(page: Page, mode: Mode, input: Input = 'click') {
  await switcher(page, mode)[input]();
  await expectMode(page, mode);
}

export async function start(page: Page, input: Input = 'click') {
  await button(page, 'Learn 5 stations')[input]();
}

export async function recall(page: Page) {
  const input = answer(page);
  await visible(input, 'Name it must render a Station combobox');
  assert.equal(await input.getAttribute('placeholder'), 'Station name');
  assert.equal(await input.inputValue(), '');
  assert.equal(await input.getAttribute('aria-expanded'), 'false');
  await focused(input);
  return input;
}

export async function typeAnswer(page: Page, name: string) {
  await answer(page).fill(name);
  await page.keyboard.press('Enter');
}

export async function findPrompt(page: Page, name: string) {
  await visible(heading(page, `Find ${name}`), `Find it must visibly ask for ${name}`);
  assert.equal(await answer(page).count(), 0, 'Find it must not show a naming field');
}

export async function feedback(page: Page, outcome: 'Correct' | 'Not quite' | 'Skipped', name: string) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const title = heading(page, new RegExp(`^${outcome}: ${escaped}(?:$|\\s+You chose )`));
  await visible(title, `Missing ${outcome} feedback identifying ${name}`);
  await focused(next(page));
  return title;
}

export const stored = (page: Page, mode: Mode) => page.evaluate(key => localStorage.getItem(key), progressKey(mode));
export const storage = (page: Page) => page.evaluate(keys => keys.map(key => localStorage.getItem(key)), [progressKey('name'), progressKey('find')]);

export type Card = Readonly<Record<string, unknown> & { due: string; reps: number; last_review?: string }>;
export type Snapshot = {
  cards: Readonly<Record<string, Card>>;
  reviewLog: readonly string[];
  reviewCountries: Readonly<Record<string, string>>;
  retryQueue: readonly string[];
};
const record = (data: unknown): data is Record<string, unknown> => !!data && typeof data === 'object' && !Array.isArray(data);
const timestamp = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value));
const card = (data: unknown): data is Card => record(data) && timestamp(data.due) &&
  typeof data.reps === 'number' && Number.isInteger(data.reps) && data.reps >= 0 &&
  (data.last_review === undefined || timestamp(data.last_review));
const listOf = <T>(data: unknown, valid: (item: unknown) => item is T): data is T[] => Array.isArray(data) && data.every(valid);
export function readSnapshot(raw: string | null): Snapshot {
  if (raw === null) return { cards: {}, reviewLog: [], reviewCountries: {}, retryQueue: [] };
  const data: unknown = JSON.parse(raw);
  assert.ok(record(data) && data.version === 1 && record(data.cards), 'Missing v1 progress cards');
  const { reviewLog = [], reviewCountries = {}, retryQueue = [] } = data;
  assert.ok(listOf(reviewLog, timestamp), 'Invalid saved review timestamps');
  assert.ok(record(reviewCountries), 'Invalid saved review attribution');
  assert.ok(listOf(retryQueue, isCode), 'Invalid saved retry queue');
  return {
    cards: Object.fromEntries(Object.entries(data.cards).map(([key, value]) => {
      assert.ok(isCode(key) && card(value), `Invalid saved card: ${key}`);
      return [key, value] as const;
    })),
    reviewLog,
    reviewCountries: Object.fromEntries(Object.entries(reviewCountries).map(([index, value]) => {
      assert.ok(/^(0|[1-9]\d*)$/.test(index) && Number(index) < reviewLog.length && isCode(value),
        `Invalid saved review attribution at ${index}`);
      return [index, value] as const;
    })),
    retryQueue,
  };
}

export async function saved(page: Page, mode: Mode) {
  const raw = await stored(page, mode);
  assert.ok(raw, `Missing tube-trainer progress for ${mode} it`);
  return readSnapshot(raw);
}

export async function mapCodes(page: Page): Promise<string[]> {
  const codes = await stations(page).evaluateAll(async circles => {
    if (!circles.length) throw new Error('Expected rendered circles with data-code');
    // On the document, the artwork supplies station ink; the circles are hit
    // coordinates only. Sample the actual drawing, never those hit circles.
    const sheet = circles[0].closest<SVGSVGElement>('svg[data-personal-map]');
    let printed: ((x: number, y: number) => boolean) | undefined;
    if (sheet) {
      const source = sheet.querySelector<SVGGElement>('[data-personal-art]')!;
      if (!source.checkVisibility({ opacityProperty: true, visibilityProperty: true })) throw new Error('Hidden artwork');
      const clone = sheet.cloneNode(true) as SVGSVGElement;
      clone.querySelector('.county-map__world')!.removeAttribute('transform');
      clone.querySelectorAll('.county-map__highlights,.county-map__stations').forEach(node => node.remove());
      const { x, y, width, height } = sheet.viewBox.baseVal;
      const scale = 3;
      clone.setAttribute('width', String(width * scale));
      clone.setAttribute('height', String(height * scale));
      const image = new Image();
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`;
      await image.decode();
      const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(image, 0, 0);
      printed = (cx, cy) => {
        const area = ctx.getImageData(Math.round((cx-x)*scale)-11, Math.round((cy-y)*scale)-11, 22, 22).data;
        for (let i = 0; i < area.length; i += 4) {
          if (area[i+3] > 200 && Math.min(area[i], area[i+1], area[i+2]) < 160) return true;
        }
        return false;
      };
    }
    const centres = new Set<string>();
    return circles.map(circle => {
      if (!(circle instanceof SVGCircleElement)) throw new Error('Expected real SVG station circles');
      const code = circle.dataset.code ?? '';
      const matrix = circle.getScreenCTM();
      const { cx, cy } = circle;
      const centre = matrix && new DOMPoint(cx.baseVal.value, cy.baseVal.value).matrixTransform(matrix);
      const key = centre && `${centre.x},${centre.y}`;
      const { width, height } = circle.getBBox();
      const style = getComputedStyle(circle);
      const painted = printed ? printed(cx.baseVal.value, cy.baseVal.value) :
        (style.fill !== 'none' && style.fill !== 'transparent' && Number(style.fillOpacity) !== 0) ||
        (style.stroke !== 'none' && style.stroke !== 'transparent' && Number(style.strokeOpacity) !== 0);
      if (!key || !centre || !Number.isFinite(centre.x) || !Number.isFinite(centre.y) || centres.has(key) ||
          !circle.hasAttribute('cx') || !circle.hasAttribute('cy') || width <= 0 || height <= 0 ||
          style.display === 'none' || style.visibility !== 'visible' || Number(style.opacity) === 0 || !painted) {
        throw new Error(`Missing, duplicate or unpainted geometry for ${code}`);
      }
      centres.add(key);
      return code;
    });
  });
  assert.ok(codes.every(isCode), 'Map must use exact NaPTAN station IDs');
  assert.equal(new Set(codes).size, codes.length, 'Map must render one circle per station ID');
  return codes;
}

export async function noMapLabels(page: Page, names: readonly string[]) {
  const labels = await svg(page).evaluate(root => [root, ...root.querySelectorAll('title, desc, text, [aria-label], [aria-description], [title]')]
    .flatMap(el => [el.getAttribute('aria-label'), el.getAttribute('aria-description'), el.getAttribute('title'), el.textContent]).join('\n'));
  const accessible = await svg(page).ariaSnapshot();
  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    assert.doesNotMatch(`${labels}\n${accessible}`, new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'iu'),
      `The map must not disclose ${name} to the learner before grading`);
  }
}

export const markers = (page: Page) => stations(page).evaluateAll(elements => elements.flatMap(el => {
  const attributes = ['data-target', 'data-guess', 'data-selected'].flatMap(name => el.hasAttribute(name)
    ? [[name.slice(5), el.getAttribute(name)]] : []);
  return attributes.length ? [[el.getAttribute('data-code'), Object.fromEntries(attributes)]] : [];
}));

export async function highlight(page: Page, kind: 'target' | 'guess' | 'selected', code: string) {
  const marked = stations(page).and(page.locator(`[data-${kind}="true"]`));
  assert.deepEqual(await marked.evaluateAll(elements => elements.map(el => el.getAttribute('data-code'))), [code], `Expected ${kind} on ${code} only`);
}

export const projection = (page: Page, code: string) => station(page, code).evaluate(circle => {
  if (!(circle instanceof SVGCircleElement)) throw new Error('Expected a rendered SVG circle');
  const transform = circle.getScreenCTM();
  if (!transform) throw new Error('Missing station screen projection');
  const { x, y } = new DOMPoint(circle.cx.baseVal.value, circle.cy.baseVal.value).matrixTransform(transform);
  return { x, y, scale: Math.sqrt(Math.abs(transform.a * transform.d - transform.b * transform.c)) };
});
export const zoomScale = async (page: Page, code: string) => (await projection(page, code)).scale;

// A renderer may hit-test on the SVG background or on the marker itself. Only
// require the real centre to be exposed to the SVG, not any particular hit layer.
export async function hit(page: Page, code: string): Promise<Point> {
  return station(page, code).evaluate((circle, code) => {
    if (!(circle instanceof SVGCircleElement)) throw new Error('Expected a rendered SVG circle');
    const matrix = circle.getScreenCTM();
    if (!matrix) throw new Error(`No screen projection for ${code}`);
    const { x, y } = new DOMPoint(circle.cx.baseVal.value, circle.cy.baseVal.value).matrixTransform(matrix);
    if (!circle.ownerSVGElement?.contains(document.elementFromPoint(x, y))) {
      throw new Error(`Centre of ${code} is offscreen or obscured at (${x}, ${y})`);
    }
    return { x, y };
  }, code);
}

export async function pick(page: Page, code: string, input: Input = 'click') {
  const { x, y } = await hit(page, code);
  if (input === 'tap') await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

// Verify the gesture still ends on the intended station, even if a background
// hit surface rather than the station circle receives the pointer events.
export async function stillOver(page: Page, point: Point, code: string) {
  const nearest = await svg(page).evaluate((root, p) => {
    if (!root.contains(document.elementFromPoint(p.x, p.y))) return null;
    let distance = Infinity;
    let closest: string | null = null;
    for (const circle of root.querySelectorAll('circle[data-code]')) {
      if (!(circle instanceof SVGCircleElement)) continue;
      const matrix = circle.getScreenCTM();
      if (!matrix) continue;
      const { x, y } = new DOMPoint(circle.cx.baseVal.value, circle.cy.baseVal.value).matrixTransform(matrix);
      const d = Math.hypot(x - p.x, y - p.y);
      if (d < distance) { distance = d; closest = circle.dataset.code ?? null; }
    }
    return { closest, distance };
  }, point);
  assert.ok(nearest && nearest.distance < 3, `The fixed contact left the station centre for ${code}`);
  assert.equal(nearest.closest, code);
}

export async function pinchOut(page: Page, code: string) {
  const stationary = await hit(page, code);
  const move = await svg(page).evaluate((root, point) => {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const start = { x: point.x + 36 * dx, y: point.y + 36 * dy };
      const end = { x: point.x + 60 * dx, y: point.y + 60 * dy };
      if ([start, end].every(p => root.contains(document.elementFromPoint(p.x, p.y)))) return { start, end };
    }
    return null;
  }, stationary);
  assert.ok(move, `Not enough visible map around ${code} for a two-finger pinch`);
  const cdp = await page.context().newCDPSession(page);
  const fixed = { ...stationary, id: 1 };
  const at = Date.now() / 1000;
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [fixed, { ...move.start, id: 2 }], timestamp: at - 0.6 });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [fixed, { ...move.end, id: 2 }], timestamp: at - 0.3 });
    // CDP touchEnd lists contacts being released, not those that remain.
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ ...move.end, id: 2 }], timestamp: at - 0.1 });
    await stillOver(page, stationary, code);
  } finally {
    try { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: at }); }
    finally { await cdp.detach(); }
  }
}

export async function touchPan(page: Page, from: Point, to: Point) {
  const cdp = await page.context().newCDPSession(page);
  const at = Date.now() / 1000;
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from], timestamp: at - 0.5 });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to], timestamp: at - 0.2 });
  } finally {
    try { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: at }); }
    finally { await cdp.detach(); }
  }
}

export async function reload(page: Page) {
  const response = await page.reload({ waitUntil: 'domcontentloaded' });
  assert.ok(response?.ok(), `Reload failed: ${response?.status()} (${page.url()})`);
}
