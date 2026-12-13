import assert from 'node:assert/strict';
import { test } from 'node:test';
import facts from '../source/network-facts.json' with { type: 'json' };
import lockedGrid from '../source/route-zone-anchors.json' with { type: 'json' };
import { fitZoneBands } from '../src/zone-geometry.ts';
import type { ZonePoint } from '../src/zone-guides.ts';
import { stationPoints } from '../src/layout-stations.ts';
import { points as east } from '../src/east.ts';
import { points as north } from '../src/north.ts';
import { points as south } from '../src/south.ts';
import { points as west } from '../src/west.ts';

// Original TfL fare fields, independently of the app's fareZones lookup.
const fares: Readonly<Record<string, string | undefined>> = { ...facts.surfaceZoneFields, ...facts.tubeZones };
const tubeCode = (suffix: string) => suffix === 'SUST' ? '940GZZBPSUST' :
  suffix === 'UGST' ? '940GZZNEUGST' : `940GZZLU${suffix}`;

type Positioned = { code: string; point: ZonePoint; fare: string };

function includes(poly: readonly ZonePoint[], p: ZonePoint): boolean {
  const [x, y] = p;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[j];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

function edgeDistance(poly: readonly ZonePoint[], [x, y]: ZonePoint): number {
  let best = Infinity;
  for (const [i, [ax, ay]] of poly.entries()) {
    const [bx, by] = poly[(i + 1) % poly.length];
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}

function visibleZone(boundaries: ReturnType<typeof fitZoneBands>['boundaries'], point: ZonePoint): number {
  return boundaries.findIndex(loops => loops.reduce((inside, poly) => inside !== includes(poly, point), false)) + 1;
}

function fitErrors(anchors: readonly Positioned[], boundaries: ReturnType<typeof fitZoneBands>['boundaries']): string[] {
  const issues: string[] = [];
  for (const { code, point, fare } of anchors) {
    const visible = visibleZone(boundaries, point);
    const [lower, upper] = fare.split(/[+/]/).map(Number);
    const distance = lower && upper ? Math.min(...boundaries[lower - 1].map(poly => edgeDistance(poly, point))) : undefined;
    if ((upper ? (visible !== lower && visible !== upper) : visible !== lower) || (distance !== undefined && distance > 4)) {
      issues.push(`${code} @${point}: wanted ${fare || 'outside'}, visible ${visible}, shared edge ${distance?.toFixed(2) ?? 'n/a'}`);
    }
  }
  return issues;
}

// Snapshot of the original GRID.md measurements with numbered fare facts. The
// full-network checks below instead use the current station positions.
const gridAnchors = Object.entries(lockedGrid).map(([code, [x, y]]): Positioned => {
  const fare = fares[code];
  assert(fare, `missing locked GRID fare for ${code}`);
  return { code, point: [x, y], fare };
});
const outside: Positioned & { outside: true } = { code: '910GSHENFLD', point: [2160, 244], fare: '', outside: true };
let cachedGrid: ReturnType<typeof fitZoneBands> | undefined;
const gridFit = () => cachedGrid ??= fitZoneBands([...gridAnchors, outside]);

test('places the locked GRID rail stops in their factual bands or on their shared boundary', () => {
  const tube = gridAnchors.filter(row => row.code.startsWith('940GZZLU'));
  assert(tube.length >= 75, `only ${tube.length} locked Tube anchors matched`);
  assert(gridAnchors.length - tube.length >= 15, 'expected extra-network anchors');
  assert.deepEqual(fitErrors(gridAnchors, gridFit().boundaries), []);
});

test('leaves separately charged rail stations outside the numbered bands', () => {
  assert.equal(visibleZone(gridFit().boundaries, outside.point), 0);
});

test('positions each digit within its band and clear of the nearest station', () => {
  const { boundaries, labels } = gridFit();
  for (const [i, points] of labels.entries()) {
    assert(points.length > 0, `band ${i + 1} has no numbers`);
    for (const point of points) {
      assert.equal(visibleZone(boundaries, point), i + 1, `${i + 1} at ${point}`);
      assert(gridAnchors.every(({ point: p }) => Math.hypot(p[0] - point[0], p[1] - point[1]) >= 29), `${i + 1} at ${point} is too close to a station`);
    }
  }
});

let merged: ReturnType<typeof fitZoneBands> | undefined;
let mergedAnchors: Positioned[];
function mergedFit() {
  if (!merged) {
    const positions = [...Object.entries(stationPoints).map(([id, point]) => [tubeCode(id), point] as const),
      ...[east, north, south, west].flatMap(layer => Object.entries(layer))];
    mergedAnchors = positions.flatMap(([code, point]) => {
      const fare = fares[code];
      return fare ? [{ code, point, fare }] : [];
    });
    const unnumbered = positions.filter(([code]) => ['910GSHENFLD', '910GWATFJDC', '910GIVER', '910GRDNGSTN'].includes(code))
      .map(([code, point]) => ({ code, point, fare: '', outside: true }));
    merged = fitZoneBands([...mergedAnchors, ...unnumbered]);
  }
  return merged;
}

test('fits every Tube station and all mapped extra stations with an inbound fare fact', () => {
  const { boundaries } = mergedFit();
  assert.equal(mergedAnchors.filter(({ code }) => code.startsWith('940GZZLU') || code === '940GZZBPSUST' || code === '940GZZNEUGST').length, 272);
  assert(mergedAnchors.length >= 440, `covered only ${mergedAnchors.length} mapped fare facts`);
  assert.deepEqual(fitErrors(mergedAnchors, boundaries), []);
});

test('prioritises broad bands over tiny detached flecks at full-network density', () => {
  const { boundaries } = mergedFit();
  const tiny = boundaries.flat().filter(loop => {
    const twiceArea = loop.reduce((sum, [x, y], i) => {
      const [a, b] = loop[(i + 1) % loop.length];
      return sum + x * b - y * a;
    }, 0);
    return Math.abs(twiceArea) < 400;
  });
  assert(tiny.length < 36, `${tiny.length} disconnected loops smaller than 200 map units²`);
});

test('uses only horizontal, vertical and diagonal contour segments', () => {
  for (const loops of gridFit().boundaries) {
    for (const loop of loops) {
      for (const [[x1, y1], [x2, y2]] of loop.map((p, i) => [p, loop[(i + 1) % loop.length]])) {
        assert(x1 === x2 || y1 === y2 || Math.abs(x1 - x2) === Math.abs(y1 - y2));
      }
    }
  }
});
