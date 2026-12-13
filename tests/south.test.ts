import assert from 'node:assert/strict';
import { test } from 'node:test';
import networkFacts from '../source/network-facts.json' with { type: 'json' };
import sequenceFacts from '../source/route-sequences.json' with { type: 'json' };
import { points as east } from '../src/east.ts';
import { stationPoints as tube } from '../src/layout-stations.ts';
import { points as north } from '../src/north.ts';
import { points, routes } from '../src/south.ts';
import { points as west } from '../src/west.ts';

type Service = 'thameslink' | 'tram';
type Point = readonly [number, number];

const canonical: Readonly<Record<string, string>> = {
  '910GKNTSHTN': '940GZZLUKSH', '910GFNPK': '940GZZLUFPK', '910GSTPXBOX': '940GZZLUKSX',
  '910GFRNDNLT': '940GZZLUFCN', '910GBLFR': '940GZZLUBKF', '910GLNDNBDC': '940GZZLULNB',
  '910GELPHNAC': '940GZZLUEAC', '910GWIMBLDN': '940GZZLUWIM', '910GGNWH': '940GZZDLGRE',
  '910GWOLWCHA': '940GZZDLWLA', '910GABWD': '910GABWDXR',
  '940GZZCRWMB': '940GZZLUWIM', '940GZZCRMJT': '910GMITCHMJ', '940GZZCRWCR': '910GWCROYDN',
  '940GZZCRECR': '910GECROYDN',
};
const station = (id: string) => canonical[id] ?? id;
// Printed map corridors, independently transcribed as TfL sequence IDs. Destinations on
// arrows, through-only stops and occasional service variants are not printed station stops.
const thameslink = [
  '910GELTR 910GMLHB 910GHDON 910GBRENTX 910GCRKLWD 910GWHMPSTM 910GKNTSHTN 910GSTPXBOX',
  '910GNBARNET 910GOKLGHPK 910GNEWSGAT 910GFNPK 910GSTPXBOX',
  '910GSTPXBOX 910GFRNDNLT 910GCTMSLNK 910GBLFR',
  '910GBLFR 910GLNDNBDC 910GNORWDJ 910GECROYDN 910GSCROYDN 910GPURLEY 910GCOLSDNS',
  '910GLNDNBDC 910GDEPTFD 910GGNWH 910GMAZEH 910GWCOMBEP 910GCRLN 910GWOLWCHA 910GPLMS 910GABWD 910GSLADEGN 910GDARTFD',
  '910GLNDNBDC 910GPCKHMRY',
  '910GBLFR 910GELPHNAC 910GDENMRKH 910GPCKHMRY 910GNUNHEAD 910GCFPK 910GCATFORD 910GBELNGHM 910GBCKNHMH 910GRBRN 910GSHRTLND 910GBROMLYS 910GBICKLEY 910GSTMRYC 910GSWLY',
  '910GBICKLEY 910GPETSWD 910GORPNGTN',
  '910GELPHNAC 910GLBGHJN 910GHERNEH 910GTULSEH 910GSTRETHM 910GTOOTING 910GHYDNSRD 910GWIMBLDN 910GWIMLCHS 910GSMERTON 910GMORDENS 910GSHLIER 910GSUTTONC 910GWSUTTON 910GSUTTON 910GCRSHLTN 910GHKBG 910GMITCHMJ 910GESTFLDS 910GSTRETHM',
];

const stationsOn = (service: Service): Set<string> => new Set(routes.filter(route => route.line === service)
  .flatMap(route => route.stops.filter((stop): stop is string => typeof stop === 'string')));
const edge = (a: string, b: string) => [a, b].sort().join(' ');
const stationEdges = (service: Service): string[] => routes.filter(route => route.line === service).flatMap(route => {
  const stops = route.stops.filter((stop): stop is string => typeof stop === 'string');
  return stops.slice(1).map((current, i) => edge(stops[i], current));
});

test('Thameslink covers only the printed station set, with canonical interchange IDs', () => {
  const facts = new Set(networkFacts.rawRouteCodes.thameslink);
  const rawIds = new Set(thameslink.flatMap(sequence => sequence.split(' ')));
  for (const id of rawIds) assert.ok(facts.has(id), `Missing TfL service station ${id}`);
  assert.deepEqual(stationsOn('thameslink'), new Set([...rawIds].map(station)));
});

test('Thameslink connects the printed corridors without express or repeated station pairs', () => {
  const expected = thameslink.flatMap(sequence => {
    const stops = sequence.split(' ').map(station);
    return stops.slice(1).map((current, i) => edge(stops[i], current));
  });
  const lines = routes.filter(route => route.line === 'thameslink');
  const finsbury = lines.find(route => route.stops.includes('940GZZLUFPK'));
  const trunk = lines.find(route => route.stops.includes('940GZZLUKSX'));
  assert.ok(finsbury && trunk);
  const junction = finsbury.stops.at(-1);
  assert.ok(Array.isArray(junction));
  const trunkIndex = trunk.stops.findIndex(stop => typeof stop !== 'string' &&
    stop[0] === junction[0] && stop[1] === junction[1]);
  assert.ok(trunkIndex > 0);
  const before = trunk.stops[trunkIndex - 1];
  const after = trunk.stops[trunkIndex + 1];
  assert.ok(Array.isArray(before) && Array.isArray(after));
  assert.equal((junction[0] - before[0]) * (after[1] - junction[1]) -
    (junction[1] - before[1]) * (after[0] - junction[0]), 0, 'Join must survive rounded corners');
  const next = trunk.stops.slice(trunkIndex + 1).find((stop): stop is string => typeof stop === 'string');
  assert.equal(next, '940GZZLUKSX');
  assert.deepEqual([...stationEdges('thameslink'), edge('940GZZLUFPK', next)].sort(), [...new Set(expected)].sort());
});

const fixed: Readonly<Record<string, Point>> = {
  ...Object.fromEntries(['KSH', 'FPK', 'KSX', 'FCN', 'BKF', 'LNB', 'EAC', 'WIM'].map(id => [`940GZZLU${id}`, tube[id]])),
  '940GZZDLGRE': east['940GZZDLGRE'], '940GZZDLWLA': east['940GZZDLWLA'],
  '910GABWDXR': west['910GABWDXR'],
  '910GDENMRKH': north['910GDENMRKH'], '910GPCKHMRY': north['910GPCKHMRY'],
  '910GNORWDJ': north['910GNORWDJ'], '910GWCROYDN': north['910GWCROYDN'],
};

function checkGeometry(service: Service): void {
  const anchors = { ...fixed, ...points };
  const inService = [...stationsOn(service)];
  for (const [i, id] of inService.entries()) {
    const at = anchors[id];
    assert.ok(at, `Missing point ${id}`);
    for (const other of inService.slice(i + 1)) {
      const target = anchors[other];
      assert.ok(target, `Missing point ${other}`);
      assert.ok(Math.hypot(at[0] - target[0], at[1] - target[1]) >= 23, `Crowded stops ${id}, ${other}`);
    }
  }
  for (const route of routes.filter(route => route.line === service)) {
    const vertices = route.stops.map(stop => typeof stop === 'string' ? anchors[stop] : stop);
    for (const [i, [x, y]] of vertices.entries()) {
      assert.ok(x >= 0 && x <= 2200 && y >= 0 && y <= 1500, `Off canvas: ${x}, ${y}`);
      if (!i) continue;
      const [px, py] = vertices[i - 1];
      const dx = Math.abs(x - px);
      const dy = Math.abs(y - py);
      assert.ok((dx || dy) && (!dx || !dy || dx === dy), `Non-octilinear or zero edge ${px},${py} to ${x},${y}`);
    }
  }
}

test('Thameslink is octilinear within the new GRID and keeps locked stations fixed', () => {
  for (const id of Object.keys(fixed)) assert.ok(!Object.hasOwn(points, id), `Not owned: ${id}`);
  assert.deepEqual(points['910GWHMPSTM'], [749, 354]);
  assert.deepEqual(points['910GECROYDN'], [1510, 1325]);
  assert.deepEqual(points['910GMITCHMJ'], [1070, 1325]);
  checkGeometry('thameslink');
});

test('Tram covers the full two-way feed, including the Croydon loop and all termini', () => {
  assert.deepEqual(stationsOn('tram'), new Set(networkFacts.rawRouteCodes.tram.map(station)));
  assert.deepEqual([...stationsOn('tram')].filter(id => id.startsWith('940GZZLU')), ['940GZZLUWIM']);
});

test('Tram draws each corridor from the direction feeds once', () => {
  const edges = new Set<string>();
  for (const direction of ['inbound', 'outbound'] as const) {
    for (const stops of sequenceFacts.tram[direction].stopPointSequences) {
      const codes = stops.map(station);
      codes.slice(1).forEach((current, i) => edges.add(edge(codes[i], current)));
    }
  }
  assert.deepEqual(stationEdges('tram').sort(), [...edges].sort());
});

test('Tracks clear unrelated stations at dense Tube, Overground and southern crossings', () => {
  // Probe the live integration anchors, not a second copy of their coordinates.
  const context: Readonly<Record<string, Point>> = {
    ...Object.fromEntries(['CND', 'HCL', 'GGN', 'HTD', 'TBC', 'TBY', 'CAR', 'BOR'].map(id => [`940GZZLU${id}`, tube[id]])),
    ...Object.fromEntries(['910GHMPSTDH', '910GGOSPLOK', '910GCLDNNRB', '910GNEWXGTE', '910GBROCKLY',
      '910GHONROPK', '910GFORESTH', '910GSYDENHM', '910GPENEW', '910GANERLEY', '910GPCKHMQD']
      .map(id => [id, north[id]])),
  };
  const anchors = { ...fixed, ...context, ...points };
  for (const route of routes) {
    for (const [i, start] of route.stops.slice(0, -1).entries()) {
      const end = route.stops[i + 1];
      const [x, y] = typeof start === 'string' ? anchors[start] : start;
      const [u, v] = typeof end === 'string' ? anchors[end] : end;
      const dx = u - x;
      const dy = v - y;
      for (const [id, [px, py]] of Object.entries(anchors)) {
        if (id === start || id === end) continue;
        const fraction = Math.max(0, Math.min(1, ((px - x) * dx + (py - y) * dy) / (dx * dx + dy * dy)));
        assert.ok(Math.hypot(px - x - fraction * dx, py - y - fraction * dy) >= 12,
          `${route.line}: ${start} to ${end} crowds unrelated stop ${id}`);
      }
    }
  }
});

test('Tram is octilinear, meets Thameslink at exactly three anchors and runs clear of unrelated southern stations', () => {
  checkGeometry('tram');
  assert.deepEqual([...stationsOn('tram')].filter(id => stationsOn('thameslink').has(id)).sort(),
    ['910GECROYDN', '910GMITCHMJ', '940GZZLUWIM']);
  const allStations = new Set([...stationsOn('thameslink'), ...stationsOn('tram')]);
  assert.deepEqual(new Set(Object.keys(points)), new Set([...allStations].filter(id => !Object.hasOwn(fixed, id))));
  const anchors = { ...fixed, ...points };
  const southStations = [...allStations];
  for (const [i, id] of southStations.entries()) {
    const [x, y] = anchors[id];
    for (const other of southStations.slice(i + 1)) {
      const [ox, oy] = anchors[other];
      assert.ok(Math.hypot(x - ox, y - oy) >= 23, `Crowded stops ${id}, ${other}`);
    }
  }
});
