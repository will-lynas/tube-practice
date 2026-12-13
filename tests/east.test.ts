import assert from 'node:assert/strict';
import { test } from 'node:test';
import { points, routes } from '../src/east.ts';

// Snapshot of the TfL DLR inbound orderedLineRoutes station patterns. The outbound
// Westferry–Canary Wharf skip-stop pattern is not a separate schematic track.
const dlrPatterns = [
  'BEC GAL CYP BPK RAL PRE CUS RVC CGT EIN BLA POP WFE LIM SHA TWG',
  'LEW ELV DEP GRE CUT ISL MUD CLA SOQ HEQ CAN WIQ POP ALL LDP DEV BOW PUD STD',
  'LEW ELV DEP GRE CUT ISL MUD CLA SOQ HEQ CAN WIQ WFE LIM SHA BNK',
  'WLA KGV LCA PDK WSV CGT EIN BLA POP WFE LIM SHA BNK',
  'WLA KGV LCA PDK WSV CGT STL WHM ABR SHS STD SIT',
] as const;
const tubeCodes: Readonly<Record<string, string>> = {
  BNK: '940GZZLUBNK', CAN: '940GZZLUCYF', CGT: '940GZZLUCGT',
  STD: '940GZZLUSTD', WHM: '940GZZLUWHM',
};
const dlrCode = (suffix: string) => tubeCodes[suffix] ?? `940GZZDL${suffix}`;
const edge = (a: string, b: string) => [a, b].sort().join(' ');

const stationRuns = (line: string) => routes.filter(route => route.line === line)
  .map(({ stops }) => stops.filter((stop): stop is string => typeof stop === 'string'));
const edgesOf = (runs: readonly (readonly string[])[]) =>
  runs.flatMap(stations => stations.slice(1).map((code, i) => edge(stations[i], code)));

test('DLR schematic covers exactly the TfL station adjacencies, drawing shared track once', () => {
  const expected = new Set(edgesOf(dlrPatterns.map(pattern => pattern.split(' ').map(dlrCode))));
  const drawn = edgesOf(stationRuns('dlr'));
  assert.deepEqual(drawn.toSorted(), [...expected].sort());
});

test('Cable car is one direct link between the two distinct TfL terminals', () => {
  const cable = routes.filter(({ line }) => line === 'london-cable-car');
  assert.equal(cable.length, 1);
  assert.deepEqual([...cable[0].stops].sort(), ['940GZZALGWP', '940GZZALRDK']);
});

test('east points include every layer station except the five existing Tube complexes', () => {
  const external = new Set(Object.values(tubeCodes));
  const allStations = new Set(routes.flatMap(({ stops }) =>
    stops.filter((stop): stop is string => typeof stop === 'string' && !external.has(stop))));
  assert.deepEqual(Object.keys(points).sort(), [...allStations].sort());
  assert.deepEqual(points['940GZZDLSHA'], [1440, 744]);
  assert.deepEqual(points['940GZZDLPOP'], [1600, 795]);
  assert.deepEqual(points['940GZZDLGRE'], [1600, 1120]);
  assert.deepEqual(points['940GZZDLCUS'], [1955, 817]);
  assert.deepEqual(points['940GZZDLWLA'], [1904, 1120]);
  assert.deepEqual(points['940GZZDLLEW'], [1600, 1192]);
});

type Point = readonly [number, number];
const grid: Readonly<Record<string, Point>> = {
  '940GZZLUBNK': [1236, 694], '940GZZLUCYF': [1600, 876],
  '940GZZLUCGT': [1832, 817], '940GZZLUSTD': [1734, 489],
  '940GZZLUWHM': [1832, 642], '940GZZLUWPL': [1440, 642],
  '940GZZLUTWH': [1358, 732], '940GZZLUMED': [1610, 642], '940GZZLUALD': [1326, 688],
  '940GZZLUNGW': [1740, 909], '910GWOLWXR': [1955, 1080],
  '910GBARKRIV': [2030, 775], '940GZZLUCWR': [1440, 876],
};

const segmentDistance = (p: Point, a: Point, b: Point) => {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};

test('east guide tracks are nonempty, octilinear and clear of unrelated station centres', () => {
  const anchors = { ...grid, ...points };
  assert.ok(routes.length > 0);
  for (const { line, stops } of routes) {
    assert.ok(stops.length >= 2);
    for (let i = 1; i < stops.length; i++) {
      const from = stops[i - 1], to = stops[i];
      const a = typeof from === 'string' ? anchors[from] : from;
      const b = typeof to === 'string' ? anchors[to] : to;
      assert.ok(a && b, `${line}: unknown anchor between ${from} and ${to}`);
      const dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]);
      assert.ok((dx || dy) && (!dx || !dy || dx === dy), `${a} → ${b} is not octilinear`);
      for (const [other, p] of Object.entries(anchors)) {
        if (other !== from && other !== to) {
          assert.ok(segmentDistance(p, a, b) >= 12, `${a} → ${b} crowds ${other}`);
        }
      }
    }
  }
});

test('east markers fit the world and preserve spacing from each other and locked anchors', () => {
  assert.ok(Object.keys(points).length > 0);
  for (const [id, [x, y]] of Object.entries(points)) {
    assert.ok(x > 0 && x < 2200 && y > 0 && y < 1500, `${id} outside world`);
    for (const [other, [a, b]] of Object.entries({ ...grid, ...points })) {
      if (id !== other) assert.ok(Math.hypot(x - a, y - b) >= 23, `${id} crowds ${other}`);
    }
  }
});

test('DLR and cable terminals clear the Elizabeth line through Canary Wharf and the Royal Docks', () => {
  const elizabeth: readonly Point[] = [[1542, 744], [1542, 818], [1600, 876],
    [1680, 876], [1711, 845], [1927, 845], [1955, 817]];
  for (const [id, point] of Object.entries(points)) {
    if (id === '940GZZDLCUS') continue; // Shared Elizabeth–DLR stop.
    for (let i = 1; i < elizabeth.length; i++) {
      assert.ok(segmentDistance(point, elizabeth[i - 1], elizabeth[i]) >= 12,
        `Elizabeth line crowds ${id}`);
    }
  }
});
