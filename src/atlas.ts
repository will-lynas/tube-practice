import { railEdges, shapes, viewBox as canvas } from './geometry.ts';
import { codesFor, lines, tubeLines } from './network.ts';
import { readRail } from './atlas-path.ts';
import type { Point } from './atlas-path.ts';
import { extraDrafts, routeExtras } from './atlas-routes.ts';
import type { Layer, Leg } from './atlas-routes.ts';
import { stationSymbol } from './atlas-symbol.ts';
import type { Incidence } from './atlas-symbol.ts';
import * as east from './east.ts';
import * as north from './north.ts';
import * as south from './south.ts';
import * as west from './west.ts';
import * as river from './river.ts';

export interface AtlasShape {
  readonly code: string;
  readonly x: number;
  readonly y: number;
  readonly interchange: boolean;
}
export interface AtlasTrack {
  readonly line: string;
  readonly color: string;
  readonly d: string;
  readonly muted?: boolean;
  readonly style?: 'solid' | 'hollow' | 'dashed' | 'water' | 'cable';
}
export interface AtlasSymbol {
  readonly angle: number;
  readonly color: string;
  readonly kind: 'tick' | 'end' | 'ring' | 'pier';
  readonly span?: number;
}
export interface Atlas {
  readonly shapes: readonly AtlasShape[];
  readonly tracks: readonly AtlasTrack[];
  readonly viewBox: readonly [number, number, number, number];
  readonly symbols: ReadonlyMap<string, AtlasSymbol>;
}

const tube = new Set(tubeLines);
const network = new Map(lines.map(line => [line.id, line]));
const color = (line: string) => network.get(line)?.color ?? '#000000';
const isRiver = (line: string) => network.get(line)?.group === 'River';
const extraStyle = (line: string): NonNullable<AtlasTrack['style']> => isRiver(line) ? 'water'
  : line === 'london-cable-car' ? 'cable' : line === 'thameslink' ? 'dashed' : 'hollow';
const layers: readonly Layer[] = [east, north, south, west, river];
const anchors = new Map<string, Point>(shapes.map(({code, x, y}) => [code, [x, y]]));
for (const layer of layers) for (const [code, point] of Object.entries(layer.points)) {
  if (!anchors.has(code) && point.every(Number.isFinite)) anchors.set(code, point);
}
const memberships = new Map(lines.filter(({id}) => !tube.has(id)).map(({id, codes}) => [id, new Set(codes)]));
const drafts = extraDrafts(layers, anchors, memberships);
const tubeLegs = railEdges.map(edge => ({...edge, path: readRail(edge.d)}));

function index(edges: readonly Leg[]) {
  const incidents = new Map<string, Incidence[]>();
  const append = (code: string | undefined, entry: Incidence) => {
    if (!code) return;
    const entries = incidents.get(code) ?? [];
    entries.push(entry);
    incidents.set(code, entries);
  };
  for (const {from, to, line, path} of edges) {
    append(from, {neighbor: to, line, at: path.start, tangent: path.startTangent});
    append(to, {neighbor: from, line, at: path.finish, tangent: path.finishTangent});
  }
  return incidents;
}
const tubeIndex = index(tubeLegs);

function frame(edges: readonly Leg[], points: readonly Point[], local: boolean): Atlas['viewBox'] {
  const coords = [...edges.flatMap(edge => edge.path.vertices), ...points];
  if (!coords.length) return canvas;
  const xs = coords.map(([x]) => x), ys = coords.map(([, y]) => y);
  const x = Math.min(...xs), y = Math.min(...ys), u = Math.max(...xs), v = Math.max(...ys);
  // Fit actual rail bends as well as stops; a small service gets surrounding
  // muted Tube and geography rather than taking up only a corner of London.
  const padding = local ? Math.min(140, Math.max(70, Math.max(u - x, v - y) * .15)) : 42;
  const left = Math.floor(Math.min(x - 15, Math.max(canvas[0], x - padding)));
  const top = Math.floor(Math.min(y - 15, Math.max(canvas[1], y - padding)));
  const right = Math.ceil(Math.max(u + 15, Math.min(canvas[0] + canvas[2], u + padding)));
  const bottom = Math.ceil(Math.max(v + 15, Math.min(canvas[1] + canvas[3], v + padding)));
  return [left, top, right - left, bottom - top];
}
const tubeFrame = frame(tubeLegs, shapes.map(({x, y}) => [x, y]), false);

// Recreating quiz maps for new prompts should not re-route London each time.
let last: {key: string; diagram: Atlas} | undefined;

export function atlas(ids: ReadonlySet<string>): Atlas {
  const key = [...ids].filter(id => network.has(id)).sort().join(',');
  if (last?.key === key) return last.diagram;
  const selected = codesFor(ids);
  const tracks = railEdges.map(({line, color: fallback, d}) => ({line, color: network.get(line)?.color ?? fallback, d, muted: !ids.has(line)}));
  const requested = drafts.filter(({line}) => ids.has(line));
  const extras = requested.length ? routeExtras(requested, tubeLegs, anchors) : [];
  const extraIndex = index(extras);
  const symbols = new Map<string, AtlasSymbol>();
  const activeShapes: AtlasShape[] = [];
  for (const [code, [x, y]] of anchors) {
    if (!selected.has(code)) continue;
    const visible = [...tubeIndex.get(code) ?? [], ...extraIndex.get(code) ?? []];
    const active = visible.filter(({line}) => ids.has(line));
    if (!active.length) continue;
    const symbol = stationSymbol([x, y], visible, active, tube, color, isRiver);
    symbols.set(code, symbol);
    activeShapes.push({code, x, y, interchange: symbol.kind === 'ring'});
  }
  const noTube = !tubeLines.some(line => ids.has(line));
  const viewBox = extras.length ? frame(noTube ? extras : [...tubeLegs, ...extras], activeShapes.map(({x, y}) => [x, y]), noTube) : tubeFrame;
  const extraTracks = extras.map(({line, d}) => ({line, color: color(line), d, style: extraStyle(line)}));
  const diagram = {shapes: activeShapes, tracks: [...tracks, ...extraTracks], viewBox, symbols};
  last = {key, diagram};
  return diagram;
}
