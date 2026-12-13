import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import type { BrowserContextOptions } from 'playwright-core';
import type { MapOptions, MapView } from '../src/map.ts';
import type { PersonalMap } from '../src/personal-map.ts';

export interface Station { code: string; x: number; y: number; interchange: boolean }
export interface Track { line: string; color: string; d: string }
interface Scenario extends Pick<MapOptions, 'target' | 'guess' | 'view' | 'graded'> {
  pick?: boolean;
  outcome?: 'correct' | 'incorrect';
  lines?: readonly string[];
}

declare global {
  interface Window {
    tubeTest: {
      mount(scenario?: Scenario): void;
      pickLog: string[];
      readView(): MapView;
      select(code?: string): void;
      shapes: readonly Station[];
      tracks: readonly Track[];
      atlasTracks: readonly Track[];
      trackWidth: number;
      viewBox: readonly [number, number, number, number];
    };
  }
}

function injectFixture(
  createMap: typeof import('../src/map.ts').createMap,
  shapes: readonly Station[], tracks: readonly Track[], atlasTracks: readonly Track[], trackWidth: number,
  viewBox: readonly [number, number, number, number],
) {
  const trainer = document.querySelector<HTMLElement>('#trainer')!;
  let map: ReturnType<typeof createMap>;
  window.tubeTest = { shapes, tracks, atlasTracks, trackWidth, viewBox, pickLog: [],
    readView() { return map.getView(); }, select(code) { map.setSelection(code); }, mount };
  function mount({ pick, outcome, lines, ...options }: Scenario = {}) {
    window.tubeTest.pickLog.length = 0;
    const selection = lines ? { lines: new Set(lines) } : {};
    map = createMap({ ...options, ...selection, ...(pick ? {
      onPick(code: string) {
        window.tubeTest.pickLog.push(code);
        map.setSelection(code);
        map.svg.focus({ preventScroll: true });
      },
      onPreview() { map.setSelection(); },
    } : {}) });
    trainer.replaceChildren(map.element);
    if (outcome) {
      const result = document.createElement('span');
      result.hidden = true;
      result.className = 'result';
      result.dataset.outcome = outcome;
      trainer.append(result);
    }
  }
  mount();
}

const chromePaths = [
  '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/chromium', '/snap/bin/chromium',
];
const html = `<!doctype html><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/map.css">
<style>body { margin: 0 } #trainer { height: min(85svh, 620px) }</style>
<main id="trainer"></main><script type="module" src="/map.js"></script>`;

export async function tubeFixture(personal?: PersonalMap) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const [{ outputFiles }, css] = await Promise.all([
    build({
      stdin: {
        resolveDir: root, loader: 'ts', contents: `
import { createMap } from './src/map.ts';
import { shapes, tracks, trackWidth, viewBox } from './src/geometry.ts';
import { atlas } from './src/atlas.ts';
import { tubeLines } from './src/network.ts';
(${injectFixture.toString()})(createMap, shapes, tracks, atlas(new Set(tubeLines)).tracks, trackWidth, viewBox);`,
      },
      bundle: true, write: false, format: 'esm',
      plugins: personal ? [{
        name: 'synthetic-personal-map',
        setup(build) {
          build.onResolve({ filter: /^\.\/personal-map\.ts$/ }, () => ({ path: 'personal', namespace: 'test-map' }));
          build.onLoad({ filter: /^personal$/, namespace: 'test-map' }, () => ({
            contents: `const data = ${JSON.stringify(personal)}; export const personalMap = () => data;`,
          }));
        },
      }] : [],
    }),
    readFile(new URL('../src/map.css', import.meta.url)),
  ]);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH ?? chromePaths.find(path => existsSync(path)), headless: true,
  });
  const server = createServer((request, response) => {
    switch (request.url) {
      case '/': response.writeHead(200, { 'Content-Type': 'text/html' }).end(html); break;
      case '/map.js': response.writeHead(200, { 'Content-Type': 'text/javascript' }).end(outputFiles[0].contents); break;
      case '/map.css': response.writeHead(200, { 'Content-Type': 'text/css' }).end(css); break;
      default: response.writeHead(404).end();
    }
  });
  try {
    await new Promise<void>((ready, fail) => {
      server.once('error', fail);
      server.listen(0, '127.0.0.1', ready);
    });
  } catch (error) {
    await browser.close();
    throw error;
  }
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  return {
    async close() {
      try { await browser.close(); }
      finally { await new Promise<void>((done, fail) => server.close(error => error ? fail(error) : done())); }
    },
    async open(t: TestContext, options?: BrowserContextOptions) {
      const page = await browser.newPage({ viewport: { width: 1100, height: 800 }, ...options });
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      t.after(async () => { await page.context().close(); assert.deepEqual(errors, [], 'Browser errors'); });
      await page.goto(origin);
      await page.waitForFunction(() => !!window.tubeTest);
      return page;
    },
  };
}
