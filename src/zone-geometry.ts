import { guides, labelGuides } from './zone-guides.ts';
import type { ZonePoint } from './zone-guides.ts';

export interface ZoneAnchor {
  readonly point: ZonePoint;
  readonly fare: string;
  /** Blank fare fields aren't meaningful for trams and piers. Opt in only at a
   * designated outside-fare rail terminus/branch with an independent edge. */
  readonly outside?: boolean;
}

export interface ZoneObstacle {
  readonly a: ZonePoint;
  readonly b: ZonePoint;
  readonly clearance: number;
}

const width = 2200;
const height = 1500;
const step = 5;
const pad = 10;
const cols = (width + pad * 2) / step + 1;
const rows = (height + pad * 2) / step + 1;
const segmentTolerance = 8;

function distanceSquared(x: number, y: number, a: ZonePoint, b: ZonePoint): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return (x - a[0] - t * dx) ** 2 + (y - a[1] - t * dy) ** 2;
}

function paintGuide(inside: Uint8Array, outline: readonly ZonePoint[]): void {
  for (let j = 0; j < rows; j++) {
    const y = j * step - pad;
    const crossings: number[] = [];
    for (let i = 0, k = outline.length - 1; i < outline.length; k = i++) {
      const a = outline[k], b = outline[i];
      if ((a[1] > y) !== (b[1] > y)) crossings.push((b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]);
    }
    crossings.sort((a, b) => a - b);
    for (let i = 0; i < crossings.length; i += 2) {
      const start = Math.max(0, Math.ceil((crossings[i] + pad) / step));
      const end = Math.min(cols, Math.ceil((crossings[i + 1] + pad) / step));
      if (end > start) inside.fill(1, j * cols + start, j * cols + end);
    }
  }
}

// A chamfer distance transform is linear in the raster, even when a guide
// outline has several lobes. It also favours the map's eight drawing directions.
function guideDistance(inside: Uint8Array): Float32Array {
  const distance = new Float32Array(inside.length).fill(cols * step);
  const diagonal = Math.SQRT2 * step;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i, value = inside[k];
      if ((i > 0 && value !== inside[k - 1]) || (i < cols - 1 && value !== inside[k + 1]) ||
          (j > 0 && value !== inside[k - cols]) || (j < rows - 1 && value !== inside[k + cols])) distance[k] = step / 2;
      if (i > 0) distance[k] = Math.min(distance[k], distance[k - 1] + step);
      if (j > 0) {
        distance[k] = Math.min(distance[k], distance[k - cols] + step);
        if (i > 0) distance[k] = Math.min(distance[k], distance[k - cols - 1] + diagonal);
        if (i < cols - 1) distance[k] = Math.min(distance[k], distance[k - cols + 1] + diagonal);
      }
    }
  }
  for (let j = rows - 1; j >= 0; j--) {
    for (let i = cols - 1; i >= 0; i--) {
      const k = j * cols + i;
      if (i < cols - 1) distance[k] = Math.min(distance[k], distance[k + 1] + step);
      if (j < rows - 1) {
        distance[k] = Math.min(distance[k], distance[k + cols] + step);
        if (i > 0) distance[k] = Math.min(distance[k], distance[k + cols - 1] + diagonal);
        if (i < cols - 1) distance[k] = Math.min(distance[k], distance[k + cols + 1] + diagonal);
      }
    }
  }
  return distance.map((v, i) => inside[i] ? v : -v);
}

function sample(map: Float32Array, x: number, y: number): number {
  const i = (x + pad) / step, j = (y + pad) / step;
  const a = Math.min(cols - 2, Math.max(0, Math.floor(i)));
  const b = Math.min(rows - 2, Math.max(0, Math.floor(j)));
  const dx = i - a, dy = j - b;
  const k = b * cols + a;
  return (map[k] * (1 - dx) + map[k + 1] * dx) * (1 - dy)
    + (map[k + cols] * (1 - dx) + map[k + cols + 1] * dx) * dy;
}

type Constraint = { point: ZonePoint; lower: number; upper: number };

function constraints(anchors: readonly ZoneAnchor[]): Constraint[] {
  return anchors.flatMap(({ point, fare, outside }) => {
    const match = /^([1-9])(?:[+/]([1-9]))?$/.exec(fare);
    if (match) {
      const a = Number(match[1]), b = Number(match[2] ?? match[1]);
      return [{ point, lower: Math.min(a, b), upper: Math.max(a, b) }];
    }
    return outside ? [{ point, lower: 10, upper: 10 }] : [];
  });
}

function visit(x: number, y: number, radius: number, fn: (index: number, d2: number) => void): void {
  const xStart = Math.max(1, Math.ceil((x - radius + pad) / step));
  const xEnd = Math.min(cols - 2, Math.floor((x + radius + pad) / step));
  const yStart = Math.max(1, Math.ceil((y - radius + pad) / step));
  const yEnd = Math.min(rows - 2, Math.floor((y + radius + pad) / step));
  for (let j = yStart; j <= yEnd; j++) {
    const dy = (j * step - pad - y) ** 2;
    for (let i = xStart; i <= xEnd; i++) {
      const d2 = (i * step - pad - x) ** 2 + dy;
      if (d2 < radius * radius) fn(j * cols + i, d2);
    }
  }
}

const influence = 125;
function smoothWeight(d2: number): number {
  const r = Math.sqrt(d2) / influence;
  return (1 - r) ** 4 * (1 + 4 * r);
}

function adjustedField(guide: Float32Array, previous: Float32Array, anchors: readonly Constraint[], n: number,
  neighbourWeights: readonly (readonly (readonly [index: number, weight: number])[])[]): Float32Array {
  const targets = anchors.map(a => ({ ...a, target: n >= a.upper ? segmentTolerance : n < a.lower ? -segmentTolerance : 0 }));
  const before = targets.map(({ point: [x, y] }) => sample(guide, x, y));
  const shifts = new Float32Array(anchors.length);
  // Relax compact, smooth displacements at the stations, then splat only the
  // nonzero solutions onto the lattice. Satisfied stations intervene only if a
  // nearby displacement would move the band through them.
  for (let pass = 0; pass < 9; pass++) {
    for (const [i, { target }] of targets.entries()) {
      let value = before[i] + shifts[i];
      for (const [j, w] of neighbourWeights[i]) value += shifts[j] * w;
      if (!target || target * value < Math.abs(target) * 13) {
        shifts[i] += ((target ? Math.sign(target) * 14 : 0) - value) * 0.8;
      }
    }
  }
  const field = guide.slice();
  for (const [i, { point: [x, y] }] of targets.entries()) {
    const shift = shifts[i];
    if (Math.abs(shift) >= 0.1) visit(x, y, influence, (k, d2) => { field[k] += shift * smoothWeight(d2); });
  }

  // Last-mile guarantees apply to an entire station glyph, not a zone inferred
  // from the closest rail segment. For a shared stop, the nearest grid edge
  // must change sign; its midpoint is at most step / sqrt(2) from the centre.
  for (const { point: [x, y], target } of targets) {
    if (target !== 0) {
      visit(x, y, segmentTolerance, (i, d2) => {
        const margin = segmentTolerance - Math.sqrt(d2);
        field[i] = target > 0 ? Math.max(field[i], margin) : Math.min(field[i], -margin);
      });
      continue;
    }
    const dx = sample(field, x + step, y) - sample(field, x - step, y);
    const dy = sample(field, x, y + step) - sample(field, x, y - step);
    const hor = Math.abs(dx) >= Math.abs(dy);
    const i = (hor ? Math.floor : Math.round)((x + pad) / step);
    const j = (hor ? Math.round : Math.floor)((y + pad) / step);
    if (i <= 0 || i >= cols - 2 || j <= 0 || j >= rows - 2) continue;
    const a = j * cols + i, b = a + (hor ? 1 : cols);
    const [high, low] = (hor ? dx : dy) >= 0 ? [b, a] : [a, b];
    field[high] = Math.max(field[high], 0.1);
    field[low] = Math.min(field[low], -0.1);
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      field[k] = i === 0 || j === 0 || i === cols - 1 || j === rows - 1 ? -1 : Math.max(field[k], previous[k]);
    }
  }
  return field;
}

const edgeCols = cols * 2;
const toPoint = (id: number): ZonePoint => [(id % edgeCols) * step / 2 - pad, Math.floor(id / edgeCols) * step / 2 - pad];

function contours(field: Float32Array): ZonePoint[][] {
  const edges = new Map<number, [number, number?]>();
  const connect = (a: number, b: number) => {
    const ab = edges.get(a), ba = edges.get(b);
    if (ab) ab[1] = b; else edges.set(a, [b]);
    if (ba) ba[1] = a; else edges.set(b, [a]);
  };
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const k = j * cols + i;
      const a = field[k], b = field[k + 1], c = field[k + cols + 1], d = field[k + cols];
      const mask = Number(a >= 0) | (Number(b >= 0) << 1) | (Number(c >= 0) << 2) | (Number(d >= 0) << 3);
      if (!mask || mask === 15) continue;
      const v = (j * edgeCols + i) * 2;
      const N = v + 1, W = v + edgeCols, E = W + 2, S = N + 2 * edgeCols;
      switch (mask) {
        case 1: case 14: connect(N, W); break;
        case 2: case 13: connect(N, E); break;
        case 3: case 12: connect(W, E); break;
        case 4: case 11: connect(E, S); break;
        case 6: case 9: connect(N, S); break;
        case 7: case 8: connect(W, S); break;
        // A monotonic centre test keeps diagonal saddles consistent between
        // successive contours. All emitted edges are H/V or exactly 45°.
        case 5: case 10:
          if ((a + b + c + d >= 0) === (mask === 5)) {
            connect(N, E); connect(W, S);
          } else {
            connect(N, W); connect(E, S);
          }
      }
    }
  }
  const seen = new Set<number>();
  const loops: ZonePoint[][] = [];
  for (const start of edges.keys()) {
    if (seen.has(start)) continue;
    const original: ZonePoint[] = [];
    let current = start, previous = -1;
    do {
      seen.add(current);
      original.push(toPoint(current));
      const adjacent = edges.get(current)!;
      [previous, current] = [current, adjacent[0] === previous ? adjacent[1]! : adjacent[0]];
    } while (current !== start);
    loops.push(original.filter((p, i) => {
      const a = original[(i + original.length - 1) % original.length], b = original[(i + 1) % original.length];
      return (p[0] - a[0]) * (b[1] - p[1]) !== (p[1] - a[1]) * (b[0] - p[0]);
    }));
  }
  return loops;
}

function contains(loop: readonly ZonePoint[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const [a, b] = loop[j], [c, d] = loop[i];
    if ((b > y) !== (d > y) && x < a + (c - a) * (y - b) / (d - b)) inside = !inside;
  }
  return inside;
}

const area = (loop: readonly ZonePoint[]) => Math.abs(loop.reduce((sum, [x, y], i) => {
  const [a, b] = loop[(i + 1) % loop.length];
  return sum + x * b - y * a;
}, 0)) / 2;

function polish(loops: ZonePoint[][], anchors: readonly Constraint[], zone: number): ZonePoint[][] {
  const tolerance = 11;
  return loops.flatMap(loop => {
    // Drop unforced contour islands and holes. The same guard protects tiny
    // fare outliers, including stations whose shared edge skirts a loop.
    if (area(loop) < 4200 && !anchors.some(({ point: [x, y], lower, upper }) => contains(loop, x, y) ||
      (lower <= zone && zone < upper && loop.some((p, i) => distanceSquared(x, y, p, loop[(i + 1) % loop.length]) < 5 ** 2)))) return [];

    // Replace short monotone runs with straight or chamfered shoulders. Keep
    // the original lattice close to station glyphs and shared fare edges.
    // Starting at a long run avoids splitting a staircase at the loop seam.
    let start = 0, longest = 0;
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i], b = loop[(i + 1) % loop.length];
      const d = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
      if (d > longest) { start = (i + 1) % loop.length; longest = d; }
    }
    const run = [...loop.slice(start), ...loop.slice(0, start)];
    const result = [run[0]];
    for (let i = 0; i < run.length - 1;) {
      const a = run[i];
      let end = i + 1;
      let corner: ZonePoint | undefined;
      let limit = i + 1, sx = 0, sy = 0;
      for (let j = i + 1; j < run.length && j <= i + 36; j++) {
        const x = Math.sign(run[j][0] - run[j - 1][0]), y = Math.sign(run[j][1] - run[j - 1][1]);
        if (x * sx < 0 || y * sy < 0) break;
        sx ||= x; sy ||= y;
        limit = j;
      }
      for (let j = limit; j >= i + 2; j--) {
        const b = run[j];
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const diagonal = Math.min(Math.abs(dx), Math.abs(dy));
        const straight = !diagonal || Math.abs(dx) === Math.abs(dy);
        if (!straight && j === i + 2) continue;
        const minX = Math.min(a[0], b[0]), maxX = Math.max(a[0], b[0]);
        const minY = Math.min(a[1], b[1]), maxY = Math.max(a[1], b[1]);
        const original = run.slice(i, j + 1);
        const options: ZonePoint[][] = straight ? [[a, b]] : [
          [a, [a[0] + Math.sign(dx) * diagonal, a[1] + Math.sign(dy) * diagonal], b],
          [a, [b[0] - Math.sign(dx) * diagonal, b[1] - Math.sign(dy) * diagonal], b],
        ];
        const candidate = options.find(path => {
          const toPath = path.length === 2 ? (x: number, y: number) => distanceSquared(x, y, a, b)
            : (x: number, y: number) => Math.min(distanceSquared(x, y, a, path[1]), distanceSquared(x, y, path[1], b));
          if (original.some(([x, y]) => toPath(x, y) > tolerance ** 2)) return false;
          if (path.length === 3 && original.slice(1).every((p, k) => distanceSquared(...path[1], original[k], p) > tolerance ** 2)) return false;
          const changed = [...original, ...path.slice(1, -1).reverse()];
          return anchors.every(({ point: [x, y], lower, upper }) => {
            if (x < minX - 6 || x > maxX + 6 || y < minY - 6 || y > maxY + 6) return true;
            if (contains(changed, x, y)) return false;
            const shared = lower <= zone && zone < upper;
            const within = shared ? 4 : 6;
            const oldDistance = original.slice(1).reduce((d, p, k) => Math.min(d, distanceSquared(x, y, original[k], p)), Infinity);
            const newDistance = toPath(x, y);
            return shared ? oldDistance > within ** 2 || newDistance <= within ** 2
              : newDistance >= Math.min(oldDistance, within ** 2);
          });
        });
        if (candidate) { end = j; corner = candidate.length === 3 ? candidate[1] : undefined; break; }
      }
      if (corner) result.push(corner);
      result.push(run[end]);
      i = end;
    }
    return [result];
  });
}

function positionLabels(fields: readonly Float32Array[], boundaries: readonly ZonePoint[][][],
  anchors: readonly ZoneAnchor[], obstacles: readonly ZoneObstacle[]): ZonePoint[][] {
  const allLabels: ZonePoint[] = [];
  return labelGuides.map((preferred, zone) => preferred.flatMap(([px, py]) => {
    let best: ZonePoint | undefined;
    let bestScore = -Infinity;
    for (const range of [130, 350]) {
      const nearby = anchors.filter(({ point: [x, y] }) => Math.abs(x - px) <= range + 60 && Math.abs(y - py) <= range + 60);
      const lanes = obstacles.filter(({ a, b, clearance }) =>
        Math.min(a[0], b[0]) - clearance <= px + range && Math.max(a[0], b[0]) + clearance >= px - range &&
        Math.min(a[1], b[1]) - clearance <= py + range && Math.max(a[1], b[1]) + clearance >= py - range);
      for (let y = Math.max(34, py - range); y <= Math.min(height - 34, py + range); y += 10) {
        for (let x = Math.max(35, px - range); x <= Math.min(width - 35, px + range); x += 10) {
          const toEdge = Math.min(sample(fields[zone], x, y), zone === 0 ? 50 : -sample(fields[zone - 1], x, y));
          if (toEdge < 12) continue;
          const moved = (px - x) ** 2 + (py - y) ** 2;
          let closest = 60 ** 2;
          for (const { point: [a, b] } of nearby) closest = Math.min(closest, (x - a) ** 2 + (y - b) ** 2);
          if (closest < 29 ** 2 || allLabels.some(p => (x - p[0]) ** 2 + (y - p[1]) ** 2 < 75 ** 2)) continue;
          const score = Math.sqrt(closest) * 0.25 + Math.min(toEdge, 43) * 0.7 - Math.sqrt(moved) * 0.47;
          if (score <= bestScore) continue;
          if (lanes.some(({ a, b, clearance }) => distanceSquared(x, y, a, b) < clearance ** 2)) continue;
          const safe = [zone, zone - 1].every(z => z < 0 || (
            boundaries[z].reduce((inside, loop) => inside !== contains(loop, x, y), false) === (z === zone) &&
            boundaries[z].every(loop => loop.every((p, i) => distanceSquared(x, y, p, loop[(i + 1) % loop.length]) >= 12 ** 2))));
          if (safe) { best = [x, y]; bestScore = score; }
        }
      }
      if (best) break;
    }
    if (!best) return [];
    allLabels.push(best);
    return [best];
  }));
}

export function fitZoneBands(anchors: readonly ZoneAnchor[]) {
  const limits = constraints(anchors);
  const neighbourWeights = limits.map(({ point: [x, y] }, i) => limits.flatMap(({ point: [a, b] }, j) => {
    const d2 = (x - a) ** 2 + (y - b) ** 2;
    return i !== j && d2 < influence ** 2 ? [[j, smoothWeight(d2)] as const] : [];
  }));
  const inside = new Uint8Array(rows * cols);
  const fields: Float32Array[] = [];
  const boundaries: ZonePoint[][][] = [];
  let previous: Float32Array = new Float32Array(inside.length).fill(-Infinity);
  for (const [i, outlines] of guides.entries()) {
    for (const outline of outlines) paintGuide(inside, outline);
    previous = adjustedField(guideDistance(inside), previous, limits, i + 1, neighbourWeights);
    fields.push(previous);
    boundaries.push(polish(contours(previous), limits, i + 1));
  }
  const placeLabels = (obstacles: readonly ZoneObstacle[]) => positionLabels(fields, boundaries, anchors, obstacles);
  return { boundaries, get labels() { return placeLabels([]); }, placeLabels };
}
