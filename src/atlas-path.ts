export type Point = readonly [x: number, y: number];
export const add = ([x, y]: Point, [u, v]: Point, scale = 1): Point => [x + u * scale, y + v * scale];
export const delta = ([x, y]: Point, [u, v]: Point): Point => [u - x, v - y];
export const dot = ([x, y]: Point, [u, v]: Point): number => x * u + y * v;
export const length = (p: Point): number => Math.hypot(...p);
export const unit = (p: Point): Point => { const n = length(p); return n ? [p[0] / n, p[1] / n] : [0, 0]; };
export const normal = ([x, y]: Point): Point => [-y, x];
export const nearby = (a: Point, b: Point): boolean => length(delta(a, b)) < .015;

interface Command { readonly to: Point; readonly via?: Point }
export interface RailPath {
  readonly vertices: readonly Point[];
  readonly start: Point;
  readonly finish: Point;
  readonly startTangent: Point;
  readonly finishTangent: Point;
}

// Geometry and the atlas router use absolute M/L/Q paths. Q's control point
// gives the tangent when a rounded bend itself reaches the station.
export function readRail(d: string): RailPath {
  const commands: Command[] = [...d.matchAll(/([MLQ])([^MLQ]+)/g)].map(([, verb, params]) => {
    const [x, y, u, v] = params.trim().split(/[\s,]+/).map(Number);
    return verb === 'Q' ? {via: [x, y], to: [u, v]} : {to: [x, y]};
  });
  const start = commands[0].to;
  const finish = commands[commands.length - 1].to;
  const forwards = commands.slice(1).flatMap(({via, to}) => via ? [via, to] : [to]);
  const backwards = commands.slice(1).flatMap(({via}, i) => via ? [commands[i].to, via] : [commands[i].to]).reverse();
  const away = (p: Point, rest: readonly Point[]) => unit(delta(p, rest.find(q => !nearby(p, q)) ?? p));
  return {vertices: [start, ...forwards], start, finish, startTangent: away(start, forwards), finishTangent: away(finish, backwards)};
}

export const railKey = (a: string, b: string): string => a < b ? `${a}:${b}` : `${b}:${a}`;

export function clean(points: readonly Point[]): Point[] {
  const kept: Point[] = [];
  for (const p of points) {
    if (kept.length && nearby(kept[kept.length - 1], p)) continue;
    while (kept.length > 1) {
      const prev = kept[kept.length - 1];
      const v = unit(delta(kept[kept.length - 2], prev));
      const w = delta(prev, p);
      if (dot(w, v) < 0 || Math.abs(dot(w, normal(v))) > .035) break;
      kept.pop();
    }
    kept.push(p);
  }
  return kept;
}

export function offsetRail(points: readonly Point[], offset: number): Point[] {
  if (!offset) return [...points];
  const normals = points.slice(1).map((p, i) => normal(unit(delta(points[i], p))));
  return points.map((p, i) => {
    const before = normals[i - 1], after = normals[i];
    return before && after ? add(p, add(before, after), offset / Math.max(.45, 1 + dot(before, after)))
      : add(p, before ?? after, offset);
  });
}

const coordinate = (p: Point) => p.map(n => Number(n.toFixed(2))).join(' ');
export function roundedRail(points: readonly Point[]): string {
  const path = [`M${coordinate(points[0])}`];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    const into = delta(p, points[i - 1]);
    const out = delta(p, points[i + 1]);
    const trim = Math.min(15, .41 * length(into), .41 * length(out));
    path.push(`L${coordinate(add(p, unit(into), trim))} Q${coordinate(p)} ${coordinate(add(p, unit(out), trim))}`);
  }
  return `${path.join(' ')} L${coordinate(points[points.length - 1])}`;
}
