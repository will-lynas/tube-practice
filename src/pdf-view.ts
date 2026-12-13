import { AnnotationMode, getDocument, GlobalWorkerOptions, OPS, VerbosityLevel, version } from 'pdfjs-dist';
import type { PersonalPath, ZoneNumber } from './personal-map.ts';

type Matrix = readonly [number, number, number, number, number, number];
type Bounds = readonly [left: number, top: number, right: number, bottom: number];
type NumberArray = ArrayLike<number>;
type State = {
  matrix: Matrix;
  width: number;
  cap: number;
  join: number;
  dash: readonly number[];
  fill: string;
  stroke: string;
  fillAlpha: number;
  strokeAlpha: number;
};

const identity: Matrix = [1, 0, 0, 1, 0, 0];
const matrix = (v: NumberArray): Matrix => [v[0], v[1], v[2], v[3], v[4], v[5]];
function multiply([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix {
  return [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
}
const decimal = (n: number) => String(Math.round(n * 10000) / 10000);

// DrawOPS is the worker's compact path encoding, not the public PDF OPS table.
// This adapter is coupled to the exact pdfjs-dist version pinned in package.json.
const commands = ['M', 'L', 'C', 'Q', 'Z'] as const;
const operands = [2, 2, 6, 4, 0] as const;
function svgPath(data: Float32Array, [a, b, c, d, e, f]: Matrix): string {
  const tokens: string[] = [];
  for (let i = 0; i < data.length;) {
    const kind = data[i++];
    const command = commands[kind];
    const length = operands[kind];
    if (!command || i + length > data.length) throw new Error('Unsupported PDF path');
    tokens.push(command);
    for (let j = 0; j < length; j += 2) {
      const x = data[i++], y = data[i++];
      tokens.push(decimal(a * x + c * y + e), ' ', decimal(b * x + d * y + f));
      if (j + 2 < length) tokens.push(' ');
    }
    if (i < data.length) tokens.push(' ');
  }
  return tokens.join('');
}

function pageBounds([a, b, c, d, e, f]: Matrix, box: Float32Array): Bounds {
  const [x0, y0, x1, y1] = box;
  const [ax0, ax1] = a >= 0 ? [a * x0, a * x1] : [a * x1, a * x0];
  const [cy0, cy1] = c >= 0 ? [c * y0, c * y1] : [c * y1, c * y0];
  const [bx0, bx1] = b >= 0 ? [b * x0, b * x1] : [b * x1, b * x0];
  const [dy0, dy1] = d >= 0 ? [d * y0, d * y1] : [d * y1, d * y0];
  return [ax0 + cy0 + e, bx0 + dy0 + f, ax1 + cy1 + e, bx1 + dy1 + f];
}

function isMapInk([left, top, right, bottom]: Bounds, fill: string, stroke: string, dataLength: number): boolean {
  // Keep the entire stroke near a crop edge; the renderer applies the actual viewBox clip.
  if (right < 25 || left > 1024 || bottom < 71 || top > 773) return false;
  // These are page regions occupied by the key and publisher branding, not rail.
  if ((right <= 286 && top >= 618) || (left >= 865 && top >= 689)) return false;
  // White label panels have a light gray outline. Never remove white rings,
  // track cores, or wheelchair artwork, which are separate drawing operations.
  if (fill === '#ffffff' && stroke === '#d8d9da') return false;
  // Detached red intermodal logos use distinct complex paths. The same ink
  // is used for some station ticks: keep the simple rectangles and joins.
  if (fill === '#f63119' && stroke === 'none' &&
      (dataLength === 61 || dataLength === 62 || dataLength === 186) && right - left < 6 && bottom - top < 6) return false;
  return true;
}

// PDF.js approximates DeviceCMYK. Calibrate solid fills against a colour-managed
// reference render; apply only for the pinned sheet, after classifying the ink.
const rgb: Record<string, string> = {
  '#102a90': '#2a348e', '#2c2e35': '#231f20', '#f63119': '#e02826', '#ffcb35': '#ffcf01',
  '#137c3c': '#007940', '#11a7e0': '#009ddc', '#872054': '#871b55', '#5946a4': '#704c9f',
  '#f79cb3': '#ef9bad', '#70888e': '#7b868d', '#de89b2': '#d386a9', '#bd5d16': '#b06110',
  '#088ecc': '#0087c7', '#15b8ad': '#00afaa', '#70c047': '#76bd43', '#ff2e24': '#ed1b2f',
  '#b43983': '#b4387e', '#59c274': '#5bbd72', '#ffa32b': '#faa619', '#80d5bf': '#86cebc',
  '#ececed': '#e7e8e8', '#e2e2e3': '#dcddde', '#c6effc': '#c7eafb', '#e2eef8': '#e1e9f6',
};

/** Prepare the first page for display in memory. Caller verifies the source bytes and clips the view. */
export async function documentPaths(bytes: ArrayBuffer, zones?: ZoneNumber[]): Promise<PersonalPath[]> {
  GlobalWorkerOptions.workerSrc = new URL(`./pdf.worker.js?v=${version}`, import.meta.url).href;
  const task = getDocument({
    data: new Uint8Array(bytes.slice(0)), // PDF.js transfers its input to the worker.
    disableFontFace: true,
    useSystemFonts: false,
    disableWorkerRendering: true,
    useWasm: false,
    stopAtErrors: true,
    maxImageSize: 0,
    verbosity: VerbosityLevel.ERRORS,
  });
  try {
    const pdf = await task.promise;
    const page = await pdf.getPage(1);
    const view = page.getViewport({ scale: 1 });
    const viewport = matrix(view.transform);
    const mapPage = view.width === 1190.55 && view.height === 907.588 && page.rotate === 0;
    if (mapPage && zones) {
      for (const item of (await page.getTextContent()).items) {
        if (!('str' in item) || item.height !== 24.7811 || !/^(?:[1-9]|2\/3)$/.test(item.str)) continue;
        const [x, y] = view.convertToViewportPoint(item.transform[4], item.transform[5]);
        zones.push({ text: item.str, x: x + item.width / 2, y });
      }
    }
    const list = await page.getOperatorList({ annotationMode: AnnotationMode.DISABLE });
    const paths: PersonalPath[] = [];
    const saved: State[] = [];
    let state: State = { matrix: viewport, width: 1, cap: 0, join: 0, dash: [], fill: '#000000', stroke: '#000000', fillAlpha: 1, strokeAlpha: 1 };
    for (let i = 0; i < list.fnArray.length; i++) {
      const args: readonly unknown[] = list.argsArray[i] ?? [];
      switch (list.fnArray[i]) {
        case OPS.save:
        case OPS.beginGroup:
        case OPS.paintFormXObjectBegin:
          saved.push(state);
          state = { ...state };
          if (list.fnArray[i] === OPS.paintFormXObjectBegin) state.matrix = multiply(state.matrix, args[0] ? matrix(args[0] as NumberArray) : identity);
          break;
        case OPS.restore:
        case OPS.endGroup:
        case OPS.paintFormXObjectEnd:
          state = saved.pop() ?? state;
          break;
        case OPS.transform:
          state.matrix = multiply(state.matrix, matrix(args as readonly number[]));
          break;
        case OPS.setFillRGBColor: state.fill = args[0] as string; break;
        case OPS.setStrokeRGBColor: state.stroke = args[0] as string; break;
        case OPS.setLineWidth: state.width = args[0] as number; break;
        case OPS.setLineCap: state.cap = args[0] as number; break;
        case OPS.setLineJoin: state.join = args[0] as number; break;
        case OPS.setDash: state.dash = args[0] as number[]; break;
        case OPS.setGState:
          for (const [name, value] of args[0] as [string, unknown][]) {
            if (name === 'ca') state.fillAlpha = value as number;
            if (name === 'CA') state.strokeAlpha = value as number;
          }
          break;
        case OPS.constructPath: {
          const kind = args[0];
          const fill = (kind === OPS.fill || kind === OPS.eoFill || kind === OPS.fillStroke || kind === OPS.eoFillStroke || kind === OPS.closeFillStroke || kind === OPS.closeEOFillStroke) && state.fillAlpha === 1;
          const stroke = (kind === OPS.stroke || kind === OPS.closeStroke || kind === OPS.fillStroke || kind === OPS.eoFillStroke || kind === OPS.closeFillStroke || kind === OPS.closeEOFillStroke) && state.strokeAlpha === 1;
          if (!fill && !stroke) break;
          const data = (args[1] as readonly (Float32Array | null)[])[0];
          const box = args[2] as Float32Array | null;
          if (!data?.length || !box) break;
          const ink = fill ? state.fill : 'none';
          const outline = stroke ? state.stroke : 'none';
          if (mapPage && !isMapInk(pageBounds(state.matrix, box), ink, outline, data.length)) break;
          if (mapPage && outline === '#d8d9da' && !fill) {
            // Some name backplates are a separate white fill followed by the outline.
            if (paths.at(-1)?.[1] === '#ffffff' && paths.at(-1)?.[0] === svgPath(data, state.matrix)) paths.pop();
            continue;
          }
          const close = kind === OPS.closeStroke || kind === OPS.closeFillStroke || kind === OPS.closeEOFillStroke;
          const evenOdd = kind === OPS.eoFill || kind === OPS.eoFillStroke || kind === OPS.closeEOFillStroke;
          const [a, b] = state.matrix;
          const scale = Math.hypot(a, b);
          paths.push([
            svgPath(data, state.matrix) + (close ? ' Z' : ''), mapPage ? rgb[ink] ?? ink : ink,
            mapPage ? rgb[outline] ?? outline : outline,
            stroke ? state.width * scale : 0, stroke ? state.dash.map(n => decimal(n * scale)).join(' ') : '', state.cap, state.join, Number(evenOdd),
          ]);
          break;
        }
      }
    }
    if (!paths.length) throw new Error('No vector drawings in the PDF');
    return paths;
  } finally {
    await task.destroy();
  }
}
