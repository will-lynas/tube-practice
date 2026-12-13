import assert from 'node:assert/strict';
import { test } from 'node:test';
import { atlas } from '../src/atlas.ts';
import { readRail } from '../src/atlas-path.ts';
import { stationPoints } from '../src/layout-stations.ts';
import { fareZones, lines } from '../src/network.ts';
import * as east from '../src/east.ts';
import * as north from '../src/north.ts';
import * as south from '../src/south.ts';
import * as west from '../src/west.ts';
import * as river from '../src/river.ts';
import { fitZoneBands } from '../src/zone-geometry.ts';

const outside = new Set([
  '910GRDNGSTN', '910GTWYFORD', '910GMDNHEAD', '910GTAPLOW', '910GBNHAM',
  '910GSLOUGH', '910GLANGLEY', '910GIVER', '910GSHENFLD', '910GWATFJDC',
]);
const anchors = [...Object.entries(stationPoints).map(([id, point]) => [
  id === 'SUST' ? '940GZZBPSUST' : id === 'UGST' ? '940GZZNEUGST' : `940GZZLU${id}`, point,
] as const), ...[east, north, south, west, river].flatMap(({ points }) => Object.entries(points))]
  .map(([code, point]) => ({ point, fare: fareZones[code] ?? '', outside: outside.has(code) }));
const fit = fitZoneBands(anchors);

test('full-map contours favor long octilinear runs over stair steps', () => {
  const vertices = fit.boundaries.flat(2).length;
  assert(vertices < 1300, `${vertices} vertices in the full-map outlines`);
});

test('east and northwest shared fares lie on broad zone 2 and 3 edges, not flecks', () => {
  for (const [i, loops] of fit.boundaries.slice(1, 3).entries()) for (const loop of loops) {
    const twiceArea = loop.reduce((sum, [x, y], j) => {
      const [a, b] = loop[(j + 1) % loop.length];
      return sum + x * b - y * a;
    }, 0);
    assert(Math.abs(twiceArea) >= 8400, `tiny detached contour in zone ${i + 2} near ${loop[0]}`);
  }
});

test('full-map labels clear the actual routed rail lanes', () => {
  const rails = atlas(new Set(lines.map(({ id }) => id))).tracks.flatMap(({ d }) => {
    const { vertices } = readRail(d);
    return vertices.slice(1).map((b, i) => ({ a: vertices[i], b, clearance: 27 }));
  });
  const labels = fit.placeLabels(rails);
  assert(labels.every(points => points.length > 0), 'all nine zones should still have a label');
  for (const [i, points] of labels.entries()) for (const [x, y] of points) {
    for (const { a, b, clearance } of rails) {
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      assert(Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy) >= clearance, `zone ${i + 1} at ${x},${y} overlaps a lane`);
    }
  }
});
