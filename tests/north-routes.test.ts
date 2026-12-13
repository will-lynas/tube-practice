import assert from 'node:assert/strict';
import test from 'node:test';
import facts from '../source/route-sequences.json' with { type: 'json' };
import { points as east } from '../src/east.ts';
import { stationPoints as tube } from '../src/layout-stations.ts';
import { points, routes } from '../src/north.ts';

// TfL sometimes assigns a different location ID by direction, or gives rail its
// own ID at a shared map station. Neither means an extra stop on the schematic.
const canonical: Readonly<Record<string, string>> = {
  '910GRICHMND': '940GZZLURMD', '910GKEWGRDN': '940GZZLUKWG',
  '910GGNRSBRY': '940GZZLUGBY', '910GWLSDJHL': '940GZZLUWJN',
  '910GSHPDSB': '940GZZLUSBC', '910GKENOLYM': '940GZZLUKOY',
  '910GWBRMPTN': '940GZZLUWBN', '910GCLPHMJC': '910GCLPHMJ1',
  '910GHGHI': '940GZZLUHAI', '910GSTFD': '940GZZLUSTD',
  '910GWCHAPEL': '940GZZLUWPL', '910GSHADWEL': '940GZZDLSHA',
  '910GCNDAW': '940GZZLUCWR', '910GLIVST': '940GZZLULVT',
  '910GSEVNSIS': '940GZZLUSVS', '910GWLTWCEN': '940GZZLUWWL',
  '910GBLCHSRD': '940GZZLUBLR', '910GBARKING': '940GZZLUBKG',
};

const lines = ['mildmay', 'windrush', 'weaver', 'suffragette'] as const;
const shared: Readonly<Record<string, readonly [number, number]>> = {
  ...Object.fromEntries(['RMD', 'KWG', 'GBY', 'WJN', 'SBC', 'KOY', 'WBN', 'HAI', 'STD', 'WPL',
    'CWR', 'LVT', 'SVS', 'WWL', 'BLR', 'BKG'].map(id => [`940GZZLU${id}`, tube[id]])),
  '940GZZDLSHA': east['940GZZDLSHA'],
};

const canonicalCode = (code: string) => canonical[code] ?? code;
const station = (stop: string | readonly [number, number]): stop is string => typeof stop === 'string';
const edges = (stops: readonly string[]) => stops.slice(1).map((stop, i) => [stops[i], stop].sort().join(':'));

for (const line of lines) {
  test(`${line} draws every TfL station adjacency once, including branches`, () => {
    const drawnRoutes = routes.filter((route) => route.line === line);
    const drawnEdges = drawnRoutes.flatMap((route) => edges(route.stops.filter(station)));
    assert.equal(drawnEdges.length, new Set(drawnEdges).size, 'shared corridors must not be drawn twice');
    for (const { stops } of drawnRoutes) {
      assert.equal(typeof stops[0], 'string', 'a branch starts at a station');
      assert.equal(typeof stops.at(-1), 'string', 'a branch ends at a station');
    }
    // The local TfL projection keeps sequence IDs and ordered route IDs separate.
    for (const direction of ['inbound', 'outbound'] as const) {
      const { stopPointSequences, orderedLineRoutes } = facts[line][direction];
      const sequenceEdges = stopPointSequences.flatMap(stops => edges(stops.map(canonicalCode)));
      const orderedEdges = orderedLineRoutes.flatMap(stops => edges(stops.map(canonicalCode)));
      assert.deepEqual(new Set(drawnEdges), new Set(sequenceEdges), `${direction}: stop point sequences`);
      assert.deepEqual(new Set(drawnEdges), new Set(orderedEdges), `${direction}: ordered line routes`);
    }
  });
}

test('only owned locations have coordinates in this layer', () => {
  assert.deepEqual(new Set(routes.map(({ line }) => line)), new Set(lines));
  const drawn = new Set(routes.flatMap(({ stops }) => stops.filter(station)));
  assert.deepEqual(new Set(Object.keys(points)), new Set([...drawn].filter((code) => !(code in shared))));
});

test('shared geometry retains the exact master-grid anchors', () => {
  const anchors = {
    '910GCLPHMJ1': [788, 1046], '910GWHMDSTD': [749, 393], '910GGOSPLOK': [967, 377],
    '910GCNNB': [1252, 461], '910GHACKNYC': [1500, 489], '910GHAKNYNM': [1500, 450],
    '910GBTHNLGR': [1500, 555], '910GBARKRIV': [2030, 775], '910GSURREYQ': [1440, 935],
    '910GNORWDJ': [1440, 1192], '910GWCROYDN': [1440, 1242], '910GDENMRKH': [1180, 1032],
    '910GPCKHMRY': [1280, 1032],
  };
  for (const [code, anchor] of Object.entries(anchors)) assert.deepEqual(points[code], anchor, code);
});

test('route vertices form an in-bounds octilinear schematic', () => {
  const all = { ...shared, ...points };
  for (const { line, stops } of routes) {
    const vertices = stops.map((stop) => typeof stop === 'string' ? all[stop] : stop);
    for (const [i, vertex] of vertices.entries()) {
      assert.ok(vertex, `${line}: unknown ${stops[i]}`);
      const [x, y] = vertex;
      assert.ok(Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x <= 2200 && y >= 0 && y <= 1500);
      if (i === 0) continue;
      const [x0, y0] = vertices[i - 1];
      const dx = Math.abs(x - x0), dy = Math.abs(y - y0);
      assert.ok((dx === 0 || dy === 0 || dx === dy) && dx + dy > 0, `${line}: ${x0},${y0} → ${x},${y}`);
    }
  }
});

test('station centres stay distinct and tracks clear other station marks', () => {
  const all = { ...shared, ...points };
  const entries = Object.entries(all);
  for (const [i, [code, [x, y]]] of entries.entries()) {
    for (const [other, [a, b]] of entries.slice(i + 1)) {
      assert.ok(Math.hypot(x - a, y - b) >= 17, `${code} is too close to ${other}`);
    }
  }
  // Nearby Tube-only stations have no route reference in this layer, but a
  // crossing must not read as an interchange with any of them.
  const neighbours = Object.entries({
    'Kensal Green': tube.KSL, "Queen's Park": tube.QPS,
    'Hammersmith (Circle / H&C)': tube.HSC, 'Turnham Green': tube.TNG,
    'Finchley Road': tube.FYR, 'Camden Town': tube.CTN, 'Kentish Town': tube.KSH,
    'Finsbury Park': tube.FPK, 'Cockfosters': tube.CKS,
    'Gloucester Road': tube.GTR, 'Stockwell': tube.SKW, 'Bethnal Green (Central)': tube.BLG,
  });
  const marks = [
    ...entries.map(([code, xy]) => ({ code, xy, clearance: 12 })),
    ...neighbours.map(([code, xy]) => ({ code, xy, clearance: 16 })),
  ];
  for (const { line, stops } of routes) {
    for (let i = 1; i < stops.length; i++) {
      const a = stops[i - 1], b = stops[i];
      const [x0, y0] = typeof a === 'string' ? all[a] : a;
      const [x1, y1] = typeof b === 'string' ? all[b] : b;
      const dx = x1 - x0, dy = y1 - y0;
      for (const { code, xy: [x, y], clearance } of marks) {
        if (code === a || code === b) continue;
        const t = ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy);
        if (t <= 0 || t >= 1) continue;
        assert.ok(Math.hypot(x - x0 - t * dx, y - y0 - t * dy) >= clearance, `${line} at ${x0},${y0} → ${x1},${y1} runs too close to ${code}`);
      }
    }
  }
});
