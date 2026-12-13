import { cp, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = new URL('../', import.meta.url);
const dist = new URL('dist/', root);
await rm(dist, { recursive: true, force: true });

const { metafile } = await build({
  absWorkingDir: fileURLToPath(root),
  entryPoints: ['src/main.ts', 'src/style.css'],
  outdir: 'dist/assets',
  entryNames: '[name]-[hash]',
  format: 'esm',
  bundle: true,
  splitting: true,
  minify: true,
  metafile: true,
});

let html = await readFile(new URL('index.html', root), 'utf8');
for (const [path, { entryPoint }] of Object.entries(metafile.outputs)) {
  if (!entryPoint) continue; // Shared and lazy chunks are referenced from bundled JavaScript.
  if (entryPoint !== 'src/main.ts' && entryPoint !== 'src/style.css') continue; // Dynamic import target.
  if (!html.includes(`"./${entryPoint}"`)) {
    throw new Error(`Missing HTML reference for ${entryPoint}`);
  }
  html = html.replace(`"./${entryPoint}"`, `"./${path.slice('dist/'.length)}"`);
}
await cp(new URL('./pdf.worker.min.mjs', import.meta.resolve('pdfjs-dist')), new URL('assets/pdf.worker.js', dist));
await writeFile(new URL('index.html', dist), html);
for (const path of ['MAP.md', 'LICENSE', 'LICENSES', 'ATTRIBUTIONS.md', 'favicon.ico', 'favicon.svg', 'apple-touch-icon.png']) {
  await cp(new URL(path, root), new URL(path, dist), { recursive: true });
}
