import { corners, lineDesign } from './layout-routes.ts';
import { stationPoints } from './layout-stations.ts';
import type { Point } from './layout-stations.ts';

export const viewBox: readonly [number, number, number, number] = [0, 0, 2200, 1500];
export const trackWidth = 5.2;
const lanePitch = 7.4;
const sourceCode = (suffix: string) => {
  if (suffix === 'SUST') return '940GZZBPSUST'; // Battersea Power Station
  if (suffix === 'UGST') return '940GZZNEUGST'; // Nine Elms
  return `940GZZLU${suffix}`;
};

type Line = keyof typeof lineDesign;
type Track = { readonly line: Line; readonly color: string; readonly d: string };
type RailEdge = Track & { readonly from: string; readonly to: string };
type Shape = { readonly code: string; readonly x: number; readonly y: number; readonly interchange: boolean };
type Span = { readonly from: string; readonly to: string; readonly lines: Set<Line>; before?: string; after?: string };
const spans = new Map<string, Span>();
const memberships = new Map<string, Set<Line>>();
const edgeKey = (a: string, b: string) => a < b ? `${a}-${b}` : `${b}-${a}`;
const coords = (code: string) => {
  const point = stationPoints[code];
  if (!point) throw Error(`Unplotted station: ${code}`);
  return point;
};

for (const line of Object.keys(lineDesign) as Line[]) {
  for (const trail of lineDesign[line].trails) {
    const nodes = trail.split(' ');
    for (const [i, to] of nodes.entries()) {
      const membership = memberships.get(to) ?? new Set<Line>();
      membership.add(line);
      memberships.set(to, membership);
      if (!i) continue;
      const from = nodes[i - 1];
      const key = edgeKey(from, to);
      const span = spans.get(key) ?? {from, to, lines: new Set<Line>(), before: nodes[i - 2], after: nodes[i + 1]};
      span.lines.add(line);
      spans.set(key, span);
    }
  }
}

export const shapes: readonly Shape[] = Object.entries(stationPoints).map(([id, [x, y]]) => ({
  code: sourceCode(id), x, y, interchange: (memberships.get(id)?.size ?? 0) > 1,
}));

const plus = (a: Point, b: Point, scale = 1): Point => [a[0] + b[0] * scale, a[1] + b[1] * scale];
const delta = (a: Point, b: Point): Point => [b[0] - a[0], b[1] - a[1]];
const magnitude = (p: Point) => Math.hypot(...p);
const unit = (p: Point): Point => { const length = magnitude(p); return [p[0] / length, p[1] / length]; };
const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1];
const normal = (u: Point): Point => [-u[1], u[0]];
const distanceToSegment = (p: Point, a: Point, b: Point): number => {
  const v = delta(a, b);
  const t = Math.max(0, Math.min(1, dot(delta(a, p), v) / dot(v, v)));
  return magnitude(delta(p, plus(a, v, t)));
};

function centreline({from, to, before, after}: Span): Point[] {
  const a = coords(from);
  const b = coords(to);
  const manual = corners[`${from}-${to}`] ?? corners[`${to}-${from}`]?.slice().reverse();
  if (manual) return [a, ...manual, b];
  const [dx, dy] = delta(a, b);
  const step = Math.min(Math.abs(dx), Math.abs(dy));
  if (step === 0 || Math.abs(dx) === Math.abs(dy)) return [a, b];
  // Try the same diagonal before, after or midway through the longer straight.
  const diagonal: Point = [Math.sign(dx) * step, Math.sign(dy) * step];
  const straight: Point = [dx - diagonal[0], dy - diagonal[1]];
  const options = [[a, plus(a, diagonal), b], [a, plus(a, straight), b]];
  if (magnitude(straight) > 27 && step > 11) {
    const mid = plus(a, straight, .5);
    options.push([a, mid, plus(mid, diagonal), b]);
  }
  const others = Object.entries(stationPoints).filter(([id]) => id !== from && id !== to).map(([, p]) => p);
  function score(path: Point[]) {
    const first = unit(delta(a, path[1]));
    const last = unit(delta(path[path.length - 2], b));
    let penalty = (path.length - 2) * 2;
    if (before && before !== to) penalty += 10 * (1 - dot(first, unit(delta(coords(before), a))));
    if (after && after !== from) penalty += 10 * (1 - dot(last, unit(delta(b, coords(after)))));
    for (let i = 1; i < path.length; i++) {
      for (const p of others) {
        const d = distanceToSegment(p, path[i - 1], path[i]);
        if (d < 21) penalty += (21 - d) ** 2;
      }
    }
    return penalty;
  }
  return options.map(path => ({path, score: score(path)})).sort((a, b) => a.score - b.score)[0].path;
}

// Offset the whole corridor, including its corners, instead of drawing several
// colours over the same centreline. Use a miter construction then round it.
function parallel(points: Point[], offset: number): Point[] {
  if (offset === 0) return points;
  const normals = points.slice(1).map((p, i) => normal(unit(delta(points[i], p))));
  return points.map((p, i) => {
    const prior = normals[i - 1];
    const next = normals[i];
    if (!prior || !next) return plus(p, prior ?? next, offset);
    const miter = plus(prior, next);
    return plus(p, miter, offset / Math.max(.45, 1 + dot(prior, next)));
  });
}

const pathPoint = (p: Point) => p.map(n => Number(n.toFixed(2))).join(' ');
function eased(points: Point[]): string {
  let d = `M${pathPoint(points[0])}`;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    const into = delta(p, points[i - 1]);
    const out = delta(p, points[i + 1]);
    const trim = Math.min(22, .41 * magnitude(into), .41 * magnitude(out));
    d += ` L${pathPoint(plus(p, unit(into), trim))} Q${pathPoint(p)} ${pathPoint(plus(p, unit(out), trim))}`;
  }
  return `${d} L${pathPoint(points[points.length - 1])}`;
}

// Audit metadata shares the actual rendered paths: a test can reconcile every
// edge to an open-data route and check the SVG endpoints, not just a side table.
export const railEdges: readonly RailEdge[] = [...spans.values()].flatMap(span => {
  const points = centreline(span).filter((p, i, all) => i === 0 || magnitude(delta(all[i - 1], p)) > .01);
  return [...span.lines].map((line, i) => ({
    line, color: lineDesign[line].color,
    from: sourceCode(span.from), to: sourceCode(span.to),
    d: eased(parallel(points, (i - (span.lines.size - 1) / 2) * lanePitch)),
  }));
});
export const tracks: readonly Track[] = railEdges;
