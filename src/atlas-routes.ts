import { add, clean, delta, dot, length, nearby, normal, offsetRail, railKey, readRail, roundedRail, unit } from './atlas-path.ts';
import type { Point, RailPath } from './atlas-path.ts';

export interface Layer {
  readonly points: Readonly<Record<string, Point>>;
  readonly routes: readonly { readonly line: string; readonly stops: readonly (string | Point)[] }[];
}
export interface Leg {
  readonly line: string;
  readonly from?: string;
  readonly to?: string;
  readonly path: RailPath;
  readonly d: string;
}
interface Draft extends Pick<Leg, 'line' | 'from' | 'to'> {
  readonly through: readonly Point[];
  readonly before?: Point;
  readonly after?: Point;
}
interface Knot { readonly at: Point; readonly code?: string }
const lanePitch = 9;
const key = (leg: Draft) => railKey(leg.from ?? leg.through[0].join(','), leg.to ?? leg.through[leg.through.length - 1].join(','));

function splitLegs(
  layer: Layer, anchors: ReadonlyMap<string, Point>, available: ReadonlyMap<string, ReadonlySet<string>>,
): Draft[] {
  const drafts: Draft[] = [];
  for (const {line, stops} of layer.routes) {
    const membership = available.get(line);
    if (!membership) continue;
    let chunk: Knot[] = [];
    let gap = false;
    function flush() {
      let start = 0;
      for (let end = 1; end < chunk.length; end++) {
        if (!chunk[end].code && end !== chunk.length - 1) continue;
        const from = chunk[start].code;
        const to = chunk[end].code;
        if ((from || to) && from !== to) {
          drafts.push({line, from, to, through: chunk.slice(start, end + 1).map(knot => knot.at),
            before: chunk[start - 1]?.at, after: chunk[end + 1]?.at});
        }
        start = end;
      }
      chunk = [];
    }
    for (const stop of stops) {
      if (typeof stop !== 'string') {
        if (!gap && stop.every(Number.isFinite)) chunk.push({at: stop});
        continue;
      }
      const at = anchors.get(stop);
      if (!membership.has(stop) || !at) {
        // Missing coordinates or membership are not permission to connect
        // the adjacent stations across an unauthorised or unknown station.
        while (chunk.length && !chunk[chunk.length - 1].code) chunk.pop();
        flush();
        gap = true;
      } else {
        chunk.push({code: stop, at});
        gap = false;
      }
    }
    flush();
  }
  return drafts;
}

function directOptions(a: Point, b: Point): Point[][] {
  const [dx, dy] = delta(a, b);
  const step = Math.min(Math.abs(dx), Math.abs(dy));
  if (step < .001 || Math.abs(Math.abs(dx) - Math.abs(dy)) < .001) return [[a, b]];
  const diagonal: Point = [Math.sign(dx) * step, Math.sign(dy) * step];
  const straight: Point = [dx - diagonal[0], dy - diagonal[1]];
  const middle = add(a, straight, .5);
  const zig = [[a, add(a, diagonal), b], [a, add(a, straight), b]];
  if (step >= 12 && length(straight) >= 24) zig.push([a, middle, add(middle, diagonal), b]);
  return zig;
}

interface Segment {
  readonly a: Point;
  readonly b: Point;
  readonly dir: Point;
  readonly extent: number;
  readonly min: Point;
  readonly max: Point;
}
function segments(points: readonly Point[]): Segment[] {
  return points.slice(1).flatMap((b, i) => {
    const a = points[i];
    const ab = delta(a, b);
    const extent = length(ab);
    return extent < .015 ? [] : [{a, b, dir: unit(ab), extent,
      min: [Math.min(a[0], b[0]), Math.min(a[1], b[1])], max: [Math.max(a[0], b[0]), Math.max(a[1], b[1])]}];
  });
}
function stationDistance(p: Point, s: Segment): number {
  const along = Math.max(0, Math.min(s.extent, dot(delta(s.a, p), s.dir)));
  return length(delta(p, add(s.a, s.dir, along)));
}
function overlap(a: Segment, b: Segment): number {
  const margin = 10;
  if (a.max[0] + margin < b.min[0] || b.max[0] + margin < a.min[0]
    || a.max[1] + margin < b.min[1] || b.max[1] + margin < a.min[1]
    || Math.abs(dot(a.dir, b.dir)) < .98) return 0;
  const u = dot(delta(a.a, b.a), a.dir), v = dot(delta(a.a, b.b), a.dir);
  const start = Math.max(0, Math.min(u, v)), end = Math.min(a.extent, Math.max(u, v));
  if (end - start < 7) return 0;
  const d = stationDistance(add(a.a, a.dir, (start + end) / 2), b);
  return Math.max(0, (end - start) * (1 - d / margin) * 2.8);
}

function interpolate(a: Point, b: Point, others: readonly Point[], rails: readonly Segment[], before?: Point, after?: Point): Point[] {
  const routeOptions = directOptions(a, b);
  const [dx, dy] = delta(a, b);
  const dir: Point = Math.abs(dx) >= Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
  const advance = Math.max(Math.abs(dx), Math.abs(dy));
  const outer = normal(dir);
  const lo = [Math.min(a[0], b[0]) - 56, Math.min(a[1], b[1]) - 56];
  const hi = [Math.max(a[0], b[0]) + 56, Math.max(a[1], b[1]) + 56];
  const closeStations = others.filter(([x, y]) => x >= lo[0] && x <= hi[0] && y >= lo[1] && y <= hi[1]);
  const closeRails = rails.filter(({min, max}) => max[0] >= lo[0] && min[0] <= hi[0] && max[1] >= lo[1] && min[1] <= hi[1]);
  function score(points: readonly Point[]) {
    const parts = segments(points);
    let cost = parts.length * 3 + parts.reduce((sum, part) => sum + part.extent, 0) * .075;
    if (before && parts.length) cost += 6 * (1 - dot(unit(delta(before, a)), parts[0].dir));
    if (after && parts.length) cost += 6 * (1 - dot(unit(delta(b, after)), parts[parts.length - 1].dir));
    for (const p of closeStations) {
      let nearest = 17;
      for (const part of parts) nearest = Math.min(nearest, stationDistance(p, part));
      cost += 1.15 * (17 - nearest) ** 2;
    }
    for (const part of parts) for (const rail of closeRails) cost += overlap(part, rail);
    return cost;
  }
  let best = routeOptions[0];
  let bestCost = score(best);
  const consider = (points: Point[]) => {
    const candidate = clean(points);
    const cost = score(candidate);
    if (cost < bestCost - .001) { best = candidate; bestCost = cost; }
  };
  for (const candidate of routeOptions.slice(1)) consider(candidate);
  // When the obvious bends would cut through a station or lie on another
  // rail, try short octilinear shoulders on both sides of the corridor.
  if (advance > 32 && bestCost > length(delta(a, b)) * .075 + 22) {
    const lead = Math.min(12, advance * .12);
    for (const side of [-1, 1]) for (const reach of [18, 30]) {
      const step = Math.min(reach, (advance - 2 * lead) / 2.2);
      const start = add(a, dir, lead), end = add(b, dir, -lead);
      const u = add(add(start, dir, step), outer, side * step);
      const v = add(add(end, dir, -step), outer, side * step);
      for (const middle of directOptions(u, v)) consider([a, start, ...middle, end, b]);
    }
  }
  return best;
}

/** Compile named edges from all independent layers before selecting corridors. */
export function extraDrafts(layers: readonly Layer[], anchors: ReadonlyMap<string, Point>, available: ReadonlyMap<string, ReadonlySet<string>>): readonly Draft[] {
  const unique = new Map<string, Draft>();
  for (const layer of layers) for (const draft of splitLegs(layer, anchors, available)) {
    const id = `${draft.line}:${key(draft)}`;
    const existing = unique.get(id);
    // Reverse branch variants should not produce a second stroke. Prefer the
    // version with deliberate bend waypoints over its implicit duplicate.
    if (!existing || draft.through.length > existing.through.length) unique.set(id, draft);
  }
  return [...unique.values()];
}

export function routeExtras(drafts: readonly Draft[], tube: readonly Leg[], anchors: ReadonlyMap<string, Point>): Leg[] {
  const tubeByPair = new Map<string, Leg[]>();
  const obstacles = tube.flatMap(({path}) => segments(path.vertices));
  for (const edge of tube) {
    if (!edge.from || !edge.to) continue;
    const id = railKey(edge.from, edge.to);
    const bundle = tubeByPair.get(id) ?? [];
    bundle.push(edge);
    tubeByPair.set(id, bundle);
  }
  const bundles = new Map<string, Draft[]>();
  for (const draft of drafts) {
    const id = key(draft);
    const bundle = bundles.get(id) ?? [];
    bundle.push(draft);
    bundles.set(id, bundle);
  }
  const ordered = [...bundles.entries()].sort(([, a], [, b]) => Math.max(...b.map(d => d.through.length)) - Math.max(...a.map(d => d.through.length)));
  const result: Leg[] = [];
  for (const [id, bundle] of ordered) {
    const draft = bundle.reduce((best, candidate) => candidate.through.length > best.through.length ? candidate : best);
    const shared = tubeByPair.get(id);
    let centerline: Point[];
    // Pier routes already follow the Thames. Sending them around nearby
    // rail platforms can put a boat on dry land at a crossing.
    const water = draft.from?.startsWith('930G') && draft.to?.startsWith('930G');
    if (water) {
      centerline = clean(draft.through);
    } else if (shared) {
      const oriented = shared.map(edge => edge.from === draft.from ? edge.path.vertices : edge.path.vertices.slice().reverse()).map(clean);
      // Follow the *actual* outer Tube lane, then put the extras outside it.
      // The draft's travel order keeps left/right consistent at shared stops.
      const start = oriented[0][0];
      const across = normal(unit(delta(start, oriented[0][1])));
      const outer = (path: readonly Point[]) => dot(delta(start, path[0]), across);
      centerline = oriented.reduce((best, lane) => outer(lane) > outer(best) ? lane : best);
    } else {
      const others = [...anchors].filter(([code]) => code !== draft.from && code !== draft.to).map(([, p]) => p);
      // Collinear authored knots still constrain detours, even if they can
      // be omitted from the final path when both sides remain straight.
      const route = draft.through.filter((p, i, all) => i === 0 || !nearby(p, all[i - 1]));
      centerline = route.flatMap((p, i) => i === 0 ? [p]
        : interpolate(route[i - 1], p, others, obstacles, route[i - 2] ?? draft.before, route[i + 1] ?? draft.after).slice(1));
      centerline = clean(centerline);
    }
    if (centerline.length < 2) continue;
    for (const [i, edge] of bundle.entries()) {
      const offset = (water ? 5 : lanePitch) * (shared ? i + 1 : i - (bundle.length - 1) / 2);
      const opposite = draft.from !== edge.from || draft.to !== edge.to;
      const lane = clean(offsetRail(centerline, offset));
      const d = roundedRail(opposite ? lane.slice().reverse() : lane);
      const path = readRail(d);
      result.push({line: edge.line, from: edge.from, to: edge.to, d, path});
      obstacles.push(...segments(path.vertices));
    }
  }
  return result;
}
