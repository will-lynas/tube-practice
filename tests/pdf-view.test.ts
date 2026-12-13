import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';

// A real PDF with no source artwork or fonts. The single line is at y=100
// from the bottom of a 240-point page; it should be at y=140 in the viewer.
function fixture(contents: string): string {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 240] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${contents.length} >>\nstream\n${contents}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object, i) => {
    const offset = pdf.length;
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  return `${pdf}xref\n0 6\n0000000000 65535 f \n${offsets.map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
}

const mapFixture = process.env.PDF_VIEWER_FIXTURE === 'tfl';

test('reads and paints a PDF vector with a real same-origin Chrome worker, without painting text', async t => {
  const { outputFiles } = await build({
    absWorkingDir: new URL('../', import.meta.url).pathname,
    stdin: {
      contents: `import { documentPaths } from './pdf-view.ts';\nexport { documentPaths };`,
      resolveDir: new URL('../src', import.meta.url).pathname,
    },
    bundle: true, format: 'esm', write: false,
  });
  const worker = await readFile(new URL('./pdf.worker.min.mjs', import.meta.resolve('pdfjs-dist')));
  const source = mapFixture ? await readFile(new URL('../../standard-tube-map.pdf', import.meta.url)) : undefined;
  const requests: string[] = [];
  const server = createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname;
    requests.push(path);
    if (path === '/stats') response.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><title>Fixture</title>');
    else if (path === '/assets/test.js') response.writeHead(200, { 'Content-Type': 'text/javascript' }).end(outputFiles[0].contents);
    else if (path === '/assets/pdf.worker.js') response.writeHead(200, { 'Content-Type': 'text/javascript' }).end(worker);
    else if (path === '/fixture.pdf' && source) response.writeHead(200, { 'Content-Type': 'application/pdf' }).end(source);
    else response.writeHead(404).end();
  });
  await new Promise<void>((ready, fail) => server.once('error', fail).listen(0, '127.0.0.1', ready));
  t.after(() => new Promise<void>((ready, fail) => server.close(error => error ? fail(error) : ready())));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/google-chrome', headless: true });
  try {
    const page = await browser.newPage();
    const errors: string[] = [];
    const workers: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('worker', worker => workers.push(new URL(worker.url()).pathname));
    await page.goto(`http://127.0.0.1:${address.port}/stats`);
    const { paths, size, remaining } = await page.evaluate(async pdf => {
      const moduleUrl = '/assets/test.js';
      const { documentPaths }: typeof import('../src/pdf-view.ts') = await import(moduleUrl);
      const bytes = new TextEncoder().encode(pdf).buffer;
      const size = bytes.byteLength;
      const paths = await documentPaths(bytes);
      return { paths, size, remaining: bytes.byteLength };
    }, fixture('q 1 0 0 1 5 0 cm 1 0 0 RG 2 w 1 J 2 j [3 4] 0 d 40 100 m 90 100 l S Q\nBT /F1 10 Tf 50 90 Td (Do not draw me) Tj ET'));
    assert.deepEqual(paths, [['M45 140 L95 140', 'none', '#ff0000', 2, '3 4', 1, 2, 0]]);
    assert.equal(remaining, size, 'must not transfer the caller’s bytes, which may be cached after parsing');
    assert.deepEqual(workers, ['/assets/pdf.worker.js'], 'must use a real same-origin Worker, not PDF.js fake worker');
    assert.deepEqual(requests.filter(path => path.startsWith('/assets/')), ['/assets/test.js', '/assets/pdf.worker.js']);
    if (source) await t.test('renders the private source fixture offline', async () => {
      const capture = process.env.PDF_VIEWER_CAPTURE === '1';
      if (capture) await page.setViewportSize({ width: 3956, height: 2768 });
      const external: string[] = [];
      await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === new URL(page.url()).origin) return route.continue();
        external.push(url.href);
        return route.abort();
      });
      const { count, time, samples, digits } = await page.evaluate(async () => {
        const moduleUrl = '/assets/test.js';
        const { documentPaths }: typeof import('../src/pdf-view.ts') = await import(moduleUrl);
        const bytes = await (await fetch('/fixture.pdf')).arrayBuffer();
        const start = performance.now();
        const zones: { text: string; x: number; y: number }[] = [];
        const vectors = await documentPaths(bytes, zones);
        const create = (tag: string) => document.createElementNS('http://www.w3.org/2000/svg', tag);
        document.documentElement.style.cssText = 'background:#fff;margin:0';
        document.body.style.cssText = 'margin:0';
        const svg = create('svg');
        svg.setAttribute('viewBox', '30 76 989 692');
        svg.style.cssText = 'display:block;width:100vw;height:100vh';
        for (const [d, fill, stroke, width, dash, cap, join, evenOdd] of vectors) {
          const path = create('path');
          path.setAttribute('d', d);
          path.setAttribute('fill', fill);
          path.setAttribute('stroke', stroke);
          path.setAttribute('stroke-width', String(width));
          if (dash) path.setAttribute('stroke-dasharray', dash);
          path.setAttribute('stroke-linecap', ['butt', 'round', 'square'][cap]);
          path.setAttribute('stroke-linejoin', ['miter', 'round', 'bevel'][join]);
          if (evenOdd) path.setAttribute('fill-rule', 'evenodd');
          svg.append(path);
        }
        document.body.replaceChildren(svg);
        const time = performance.now() - start;
        // Rasterize the same SVG independently of viewport screenshot size.
        const copy = svg.cloneNode(true) as SVGSVGElement;
        copy.removeAttribute('style');
        copy.setAttribute('width', '3956');
        copy.setAttribute('height', '2768');
        const raster = new Image();
        const object = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }));
        raster.src = object;
        try {
          await raster.decode();
          const canvas = document.createElement('canvas');
          canvas.width = 3956;
          canvas.height = 2768;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('No Chrome 2D context');
          ctx.drawImage(raster, 0, 0);
          const probes = [[563.5, 348.25], [595.5, 369.75], [613.5, 372.75], [572, 362.5], [59, 638], [900, 712]];
          const samples = probes.map(([x, y]) => [...ctx.getImageData((x - 30) * 4, (y - 76) * 4, 1, 1).data]);
          return { count: vectors.length, time, samples, digits: zones.map(zone => zone.text) };
        } finally {
          URL.revokeObjectURL(object);
        }
      });
      assert.equal(await page.locator('text,image').count(), 0);
      if (capture) await page.screenshot({ path: new URL('../qa-viewer.png', import.meta.url).pathname });
      assert.deepEqual(samples, [
        [35, 31, 32, 255], [42, 52, 142, 255], [224, 40, 38, 255], // Calibrated against the reference raster.
        [255, 255, 255, 255], [255, 255, 255, 255], [231, 232, 232, 255], // Detached symbol, key and publisher logo absent.
      ]);
      assert.equal(digits.length, 59);
      assert.deepEqual(new Set(digits), new Set(['1', '2', '2/3', '3', '4', '5', '6', '7', '8', '9']));
      assert.deepEqual(external, [], 'fixture must not require external decoders, fonts or workers');
      t.diagnostic(`Private fixture: ${count} paths, ${Math.round(time)} ms parse and DOM setup`);
    });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
