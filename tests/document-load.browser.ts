import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import type { Browser, BrowserContext, Page, Route } from 'playwright-core';
import type { PersonalMap } from '../src/personal-map.ts';

const publisher = 'https://content.tfl.gov.uk/standard-tube-map.pdf';
const website = 'https://tube.lynas.dev';
const personal = `${website}/#pdf=${encodeURIComponent(publisher)}`;
const loopback = 'http://127.0.0.1:8123';
const fixture = '%PDF-synthetic browser test fixture';
const fixtureSha = createHash('sha256').update(fixture).digest('hex');
const pinned = '5c6f71e2ef8dbc391a683044762de5b9618f306f05afc9dfbaf3ddcf240e0117';
const hex = (text: string) => text.match(/../g)?.map(byte => Number.parseInt(byte, 16)) ?? [];
let browser: Browser;
let script: string;
let html: string;

before(async () => {
  const result = await build({
    absWorkingDir: new URL('../', import.meta.url).pathname,
    stdin: {
      contents: `import './src/main.ts'; import { personalMap } from './src/personal-map.ts';
        Object.defineProperty(globalThis, 'testPersonalMap', { value: personalMap });`,
      resolveDir: new URL('../', import.meta.url).pathname,
    },
    bundle: true, format: 'esm', write: false,
    plugins: [{ name: 'synthetic-source-reader', setup(plugin) {
      plugin.onResolve({ filter: /^(?:\.\/)(?:pdf-view|annotations)\.ts$/ }, args => ({ path: args.path, namespace: 'fixture' }));
      plugin.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ loader: 'ts', contents: args.path === './pdf-view.ts' ? `
        export async function documentPaths(bytes: ArrayBuffer) {
          if (new TextDecoder().decode(bytes) !== ${JSON.stringify(fixture)}) throw new Error('test reader received wrong bytes');
          document.documentElement.dataset.reader = 'called';
          if (document.documentElement.dataset.parse === 'fail') throw new Error('test parser failure');
          if (document.documentElement.dataset.parse === 'stall') {
            await new Promise<void>(resolve => window.addEventListener('finish-test-parse', () => resolve(), { once: true }));
            document.documentElement.dataset.reader = 'finished';
          }
          return [['M 35 80 L 36 81','none','#000000',1,'',0,0,0]];
        }` : 'export const stops = {}; export const water = {};',
      }));
    } }],
  });
  assert.ok(result.outputFiles[0]);
  script = result.outputFiles[0].text;
  html = (await readFile(new URL('../index.html', import.meta.url), 'utf8'))
    .replace('./src/main.ts', '/test.js').replace(/<link[^>]*>/g, '');
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/google-chrome',
    headless: true,
  });
});
after(async () => { await browser?.close(); });

async function open(context: BrowserContext, source: (route: Route) => Promise<void>) {
  // Use native WebCrypto, remapping only the exact synthetic fixture's digest.
  // Every other response is still hashed and checked by the real loader.
  await context.addInitScript(({ expected, testDigest }) => {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) return;
    const digest = subtle.digest.bind(subtle);
    Object.defineProperty(subtle, 'digest', { value: async (...args: Parameters<SubtleCrypto['digest']>) => {
      const actual = await digest(...args);
      if (new Uint8Array(actual).every((byte, i) => byte === testDigest[i])) return Uint8Array.from(expected).buffer;
      return actual;
    }, configurable: true });
  }, { expected: hex(pinned), testDigest: hex(fixtureSha) });
  let requests = 0;
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.href === publisher) { requests++; return source(route); }
    if (url.origin !== website && url.origin !== loopback) return route.abort();
    if (url.pathname === '/test.js') return route.fulfill({ contentType: 'text/javascript', body: script });
    if (url.pathname === '/' || url.pathname === '/stats') return route.fulfill({ contentType: 'text/html', body: html });
    return route.fulfill({ status: 404 });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(6_000);
  return { page, requests: () => requests };
}

const fulfil = (route: Route, body = fixture) => route.fulfill({ contentType: 'application/pdf', body });
const booted = (page: Page) => page.locator('#trainer[data-screen="idle"] .county-map svg').waitFor();
const snapshot = () => (globalThis as typeof globalThis & { testPersonalMap: () => PersonalMap | undefined }).testPersonalMap();

test('a fresh visit defaults to TfL without a saved preference and rejects unrelated PDFs', async t => {
  const context = await browser.newContext();
  t.after(() => context.close());
  const { page, requests } = await open(context, fulfil);
  await page.goto(website);
  await booted(page);
  assert.equal(requests(), 1);
  assert.ok(await page.evaluate(snapshot));
  await page.goto(`${website}/?check#pdf=https://example.com/other.pdf`);
  await booted(page);
  assert.equal(requests(), 1);
  assert.equal(await page.evaluate(snapshot), undefined);
  await page.goto(personal);
  await booted(page);
  assert.ok(await page.evaluate(snapshot));
  await page.goto(`${website}/stats`);
  await page.getByRole('heading', { name: 'Stats', exact: true }).waitFor();
  await page.goto(website);
  await booted(page);
  assert.ok(await page.evaluate(snapshot));
});

test('following a study link in an already open Practice tab uses the chosen document', async t => {
  const context = await browser.newContext();
  t.after(() => context.close());
  const { page, requests } = await open(context, fulfil);
  await page.goto(`${website}/#pdf=invalid`);
  await booted(page);
  assert.equal(requests(), 0);
  await page.goto(personal);
  await page.waitForFunction(() => document.documentElement.dataset.reader === 'called');
  await booted(page);
  assert.ok(await page.evaluate(snapshot));
  assert.equal(requests(), 1);
});

test('website Practice checks the publisher and waits before its first map', async t => {
  const context = await browser.newContext();
  t.after(() => context.close());
  let release = () => {};
  const pending = new Promise<void>(resolve => { release = resolve; });
  try {
    const { page, requests } = await open(context, async route => { await pending; await fulfil(route); });
    const requested = page.waitForRequest(publisher).then(() => true, () => false);
    await page.goto(personal, { waitUntil: 'domcontentloaded' });
    assert.ok(await requested, 'publisher must be requested on website Practice');
    assert.equal(await page.locator('.county-map svg').count(), 0, 'must not flash the schematic while still deciding');
    assert.equal(await page.evaluate(snapshot), undefined);
    release();
    await page.locator('html[data-reader="called"]').waitFor({ state: 'attached' });
    await booted(page);
    assert.deepEqual(await page.evaluate(snapshot), {
      version: 1, viewBox: [30, 76, 989, 692], paths: [['M 35 80 L 36 81','none','#000000',1,'',0,0,0]], stops: {}, water: {},
    });
    assert.equal(requests(), 1);
  } finally { release(); }
});

test('verified network response is cached for offline reload; corrupt cache and new source cannot reach the reader', async t => {
  const context = await browser.newContext();
  t.after(() => context.close());
  let state: 'original' | 'offline' | 'new' = 'original';
  const { page, requests } = await open(context, async route => {
    assert.equal(await route.request().headerValue('referer'), null);
    if (state === 'offline') return route.abort('internetdisconnected');
    await fulfil(route, state === 'original' ? fixture : '%PDF-changed revision');
  });
  const ready = () => page.locator('html[data-reader="called"]').waitFor({ state: 'attached' });
  await page.goto(personal);
  await ready();
  const handle = await page.waitForFunction(async key => {
    const response = await caches.match(key);
    return response ? await response.text() : false;
  }, publisher);
  assert.equal(await handle.jsonValue(), fixture);

  state = 'offline';
  await page.reload();
  await ready();
  assert.equal(requests(), 1, 'offline repeat must use the verified cached source without a publisher request');

  const names = await page.evaluate(async () => caches.keys());
  assert.equal(names.length, 1);
  await page.evaluate(async ({ key, name }) => {
    await (await caches.open(name)).put(key, new Response('corrupt cache'));
  }, { key: publisher, name: names[0] });
  state = 'new';
  await page.reload();
  await booted(page);
  assert.equal(await page.locator('html').getAttribute('data-reader'), null);
  assert.equal(await page.evaluate(snapshot), undefined);
  assert.equal(requests(), 2);
  assert.notEqual(await page.evaluate(async key => (await caches.match(key))?.text(), publisher), '%PDF-changed revision');
});

test('a stalled reader drops to schematic at the deadline and cannot publish or cache a late result', async t => {
  const context = await browser.newContext();
  t.after(() => context.close());
  const { page } = await open(context, fulfil);
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => { document.documentElement.dataset.parse = 'stall'; });
  });
  await page.clock.install();
  await page.goto(personal);
  await page.locator('html[data-reader="called"]').waitFor({ state: 'attached' });
  assert.equal(await page.locator('.county-map svg').count(), 0);
  await page.clock.fastForward(4_001);
  await booted(page);
  await page.evaluate(() => window.dispatchEvent(new Event('finish-test-parse')));
  await page.locator('html[data-reader="finished"]').waitFor({ state: 'attached' });
  assert.equal(await page.evaluate(snapshot), undefined);
  assert.equal(await page.evaluate(async key => (await caches.match(key))?.text(), publisher), undefined);
});

test('stalled cache cannot delay a known offline error', async t => {
  const context = await browser.newContext();
  t.after(() => context.close());
  const { page, requests } = await open(context, route => route.abort('internetdisconnected'));
  await page.addInitScript(() => { CacheStorage.prototype.match = () => new Promise(() => {}); });
  await page.clock.install();
  await page.goto(personal);
  await page.clock.fastForward(300);
  await booted(page);
  assert.equal(requests(), 1);
  assert.equal(await page.evaluate(snapshot), undefined);
});

test('plain loopback never fetches; Stats retains the QA opt-in for the first Practice visit', async t => {
  const context = await browser.newContext();
  t.after(() => context.close());
  const { page, requests } = await open(context, fulfil);
  await page.goto(loopback);
  await booted(page);
  assert.equal(requests(), 0);
  await page.goto(`${loopback}/stats#map`);
  await page.getByRole('heading', { name: 'Stats', exact: true }).waitFor();
  assert.equal(requests(), 0);
  await page.getByRole('link', { name: 'Practice', exact: true }).click();
  await booted(page);
  assert.equal(requests(), 1);
  assert.ok(await page.evaluate(snapshot));
  await page.getByRole('link', { name: 'Stats', exact: true }).click();
  await page.getByRole('link', { name: 'Practice', exact: true }).click();
  await booted(page);
  assert.equal(requests(), 1);
});

test('unsupported WebCrypto falls back without trying the publisher or touching either deck', async t => {
  const context = await browser.newContext();
  t.after(() => context.close());
  const { page, requests } = await open(context, fulfil);
  const name = 'tube-trainer:progress:v1:name';
  const find = 'tube-trainer:progress:v1:find';
  const progress = ['{"version":1,"cards":{}}', '{ "version": 1, "cards": {} }'];
  await page.addInitScript(({ name, find, progress }) => {
    Object.defineProperty(globalThis.crypto, 'subtle', { value: undefined });
    localStorage.setItem(name, progress[0]);
    localStorage.setItem(find, progress[1]);
  }, { name, find, progress });
  await page.goto(personal);
  await booted(page);
  assert.equal(requests(), 0);
  assert.equal(await page.evaluate(snapshot), undefined);
  assert.deepEqual(await page.evaluate(keys => keys.map(key => localStorage.getItem(key)), [name, find]), progress);
});

test('reader errors fall back without saving a bad response; storage denial is nonfatal', async t => {
  const context = await browser.newContext();
  t.after(() => context.close());
  const { page, requests } = await open(context, fulfil);
  await page.addInitScript(() => {
    CacheStorage.prototype.match = () => Promise.reject(new Error('test read storage denial'));
    CacheStorage.prototype.open = () => Promise.reject(new Error('test write storage denial'));
    document.addEventListener('DOMContentLoaded', () => {
      if (location.search === '?parser-error') document.documentElement.dataset.parse = 'fail';
    });
  });
  await page.goto(personal.replace('/#', '/?parser-error#'));
  await booted(page);
  assert.equal(await page.locator('html').getAttribute('data-reader'), 'called');
  assert.equal(await page.evaluate(snapshot), undefined);
  assert.deepEqual(await page.evaluate(() => caches.keys()), []);
  await page.goto(personal);
  await booted(page);
  assert.ok(await page.evaluate(snapshot));
  assert.equal(requests(), 2);
});
