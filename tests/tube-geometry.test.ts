import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { atlas } from '../src/atlas.ts';
import * as geometry from '../src/geometry.ts';
import { lines as networkLines } from '../src/network.ts';

const lines = ['bakerloo', 'central', 'circle', 'district', 'hammersmith-city', 'jubilee', 'metropolitan', 'northern', 'piccadilly', 'victoria', 'waterloo-city'] as const;
const localSource = fileURLToPath(new URL('../source/', import.meta.url));
const source = process.env.TUBE_SOURCE_DIR ?? (existsSync(resolve(localSource, 'bakerloo-inbound.json')) ? localSource : fileURLToPath(new URL('../../source/', import.meta.url)));
const key = (line: string, a: string, b: string) => [line, ...[a, b].sort()].join(':');
type Snapshot = {
  orderedLineRoutes: { naptanIds: string[] }[];
  stopPointSequences: { stopPoint: { id: string; name: string }[] }[];
};
const expectedStations = new Map<string, Set<string>>();
const orderedEdges = new Set<string>();
const stopSequenceEdges = new Set<string>();
for (const line of lines) {
  const addStation = (code: string) => {
    const membership = expectedStations.get(code) ?? new Set<string>();
    membership.add(line);
    expectedStations.set(code, membership);
  };
  const addRoute = (ids: string[], edges: Set<string>) => ids.forEach((id, i) => {
    addStation(id);
    if (i > 0) edges.add(key(line, ids[i - 1], id));
  });
  for (const dir of ['inbound', 'outbound']) {
    const data: Snapshot = JSON.parse(readFileSync(resolve(source, `${line}-${dir}.json`), 'utf8'));
    for (const route of data.orderedLineRoutes) addRoute(route.naptanIds, orderedEdges);
    for (const sequence of data.stopPointSequences) addRoute(sequence.stopPoint.map(({ id }) => id), stopSequenceEdges);
  }
}

test('plots one point per source station and rings all 81 multi-line stations', () => {
  assert.equal(geometry.shapes.length, 272);
  const actual = new Set(geometry.shapes.map(s => s.code));
  assert.deepEqual(actual, new Set(expectedStations.keys()));
  for (const {code, interchange} of geometry.shapes) {
    assert.match(code, /^(940GZZLU[A-Z0-9]{3}|940GZZBPSUST|940GZZNEUGST)$/);
    assert.equal(interchange, expectedStations.get(code)!.size > 1, code);
  }
  assert.equal(geometry.shapes.filter(s => s.interchange).length, 81);
});

test('covers every real source edge and has no invented edges, including directional branches', () => {
  assert.deepEqual(orderedEdges, stopSequenceEdges, 'the two TfL route encodings must agree');
  assert.equal(orderedEdges.size, 379);
  assert.equal(geometry.railEdges.length, orderedEdges.size);
  assert.deepEqual(new Set(geometry.railEdges.map(e => key(e.line, e.from, e.to))), orderedEdges);
  assert.deepEqual(new Set(geometry.tracks.map(e => e.line)), new Set(lines));
  assert.deepEqual(geometry.tracks, geometry.railEdges);
  for (const e of geometry.railEdges) assert.match(e.color, /^#[0-9a-f]{6}$/i);
});

test('gives every station a finite, padded and individually selectable point', () => {
  const [x0, y0, w, h] = geometry.viewBox;
  const pad = 12;
  const stations = geometry.shapes;
  for (let i = 0; i < stations.length; i++) {
    const a = stations[i];
    assert.ok(a.x > x0 + pad && a.x < x0 + w - pad && a.y > y0 + pad && a.y < y0 + h - pad, a.code);
    for (const b of stations.slice(i + 1))
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 19, `station clearance: ${a.code} / ${b.code}`);
  }
});

type Point = readonly [number, number];
const distance = ([x, y]: Point, [u, v]: Point) => Math.hypot(x - u, y - v);
const stations = new Map(geometry.shapes.map(s => [s.code, [s.x, s.y] as Point]));

test('registers the atlas world and its shared interchanges exactly', () => {
  assert.deepEqual(geometry.viewBox, [0, 0, 2200, 1500]);
  const anchors: Readonly<Record<string, Point>> = {
    HOH:[478,306], UXB:[96,205], RYL:[346,248], NKP:[530,306], WYP:[646,306], FYR:[791,451],
    HAW:[560,244], KEN:[560,278], SKT:[560,337], NWY:[560,366], WYC:[560,395], SGP:[560,424],
    HSN:[560,453], WJN:[560,482], KSL:[560,513], QPS:[592,545], STM:[646,160], WHP:[749,430],
    EGW:[715,155], CTN:[995,450], HBT:[1100,110], KSH:[1066,379],
    WRP:[224,155], NAN:[444,652], ECM:[370,714], ACT:[370,758], EBY:[272,652], WTA:[340,652],
    WCY:[541,652], SBC:[589,652], NHG:[710,652], TNG:[456,758], HSD:[598,758], ECT:[710,758],
    HSC:[548,728], KOY:[637,706], WBN:[710,807], FBY:[710,842], PSG:[710,877], PYB:[710,938], WIM:[710,1070],
    GBY:[456,807], KWG:[399,864], RMD:[358,905], HNX:[196,932], HRC:[136,992], HR4:[185,1041], HR5:[78,1041],
    PAH:[690,551], PAC:[710,587], ERC:[765,566], BST:[842,566], KSX:[1092,566], FCN:[1142,616],
    MGT:[1225,642], LVT:[1280,642], TWH:[1358,732], MMT:[1280,732], BKF:[1150,796], EMB:[1010,806],
    WSM:[936,806], VIC:[858,806], GTR:[750,806], HSK:[710,710], BNK:[1236,694], EUS:[995,519],
    BND:[845,673], OXC:[919,673], TCR:[995,673], HBN:[1082,673], GPK:[858,726], CHX:[995,755],
    WWL:[1480,319], BLR:[1401,319], TMH:[1335,319], SVS:[1262,319], FPK:[1190,391], HAI:[1190,461],
    PCO:[858,886], VXL:[890,995], SKW:[970,1075], BXN:[1020,1125], CKS:[1226,113],
    WLO:[1010,876], LNB:[1236,816], EAC:[1093,961], KNG:[1010,1000], SUST:[799,986], UGST:[942,986], MDN:[778,1267],
    SWK:[1126,876], BMY:[1340,876], CWR:[1440,876], CYF:[1600,876], NGW:[1740,909], CGT:[1832,817],
    WHM:[1832,642], STD:[1734,489], WPL:[1440,642], MED:[1610,642], BKG:[1952,642], UPM:[2148,446],
    BLG:[1520,600], LYS:[1734,361], WOF:[1734,201], EPG:[1790,67],
  };
  for (const [id, point] of Object.entries(anchors)) {
    const code = id === 'SUST' ? '940GZZBPSUST' : id === 'UGST' ? '940GZZNEUGST' : `940GZZLU${id}`;
    assert.deepEqual(stations.get(code), point, id);
  }
});

test('keeps printed-map trunks level and the Morden arm on one long diagonal', () => {
  const point = (suffix: string) => stations.get(`940GZZLU${suffix}`)!;
  const y = (id: string) => point(id)[1];
  const x = (id: string) => point(id)[0];
  for (const id of 'HAW KEN SKT NWY WYC SGP HSN WJN KSL'.split(' ')) assert.equal(x(id), 560, id);
  for (const id of 'GHK SBM WLA LRD'.split(' ')) assert.equal(x(id), x('WLA'), id);
  for (const id of 'NAN EAN WCY SBC HPK NHG'.split(' ')) assert.equal(y(id), 652, id);
  for (const id of 'VIC SJP WSM EMB TMP'.split(' ')) assert.equal(y(id), 806, id);
  for (const id of 'WPL SGN MED BWR BBB WHM PLW UPK EHM BKG'.split(' ')) assert.equal(y(id), 642, id);
  for (const id of 'SKW CPN CPC CPS BLM TBC TBY CSD SWN MDN'.split(' ')) assert.equal(x(id) + y(id), 2045, id);
});

// Flatten the actual drawn SVG, not the router's underlying control polygon.
function polyline(d: string): Point[] {
  const result: Point[] = [];
  for (const [, cmd, args] of d.matchAll(/([MLQ])([^MLQ]+)/g)) {
    const values = args.trim().split(/\s+/).map(Number);
    assert.ok(values.every(Number.isFinite), d);
    assert.equal(values.length, cmd === 'Q' ? 4 : 2, d);
    if (cmd === 'Q') {
      const [x0, y0] = result[result.length - 1];
      const [x1, y1, x2, y2] = values;
      for (let i = 1; i <= 16; i++) {
        const t = i / 16;
        const u = 1 - t;
        result.push([u*u*x0 + 2*u*t*x1 + t*t*x2, u*u*y0 + 2*u*t*y1 + t*t*y2]);
      }
    } else result.push([values[0], values[1]]);
  }
  return result;
}

function segmentDistance([x, y]: Point, a: Point, b: Point) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  if (dx === 0 && dy === 0) return distance([x, y], a);
  const projection = ((x - a[0]) * dx + (y - a[1]) * dy) / (dx*dx + dy*dy);
  const t = Math.max(0, Math.min(1, projection));
  return Math.hypot(a[0] + t*dx - x, a[1] + t*dy - y);
}

const allServices = new Set(networkLines.map(({id}) => id));

function combinedCentre(code: string): Point {
  const station = atlas(allServices).shapes.find(shape => shape.code === code);
  assert.ok(station, code);
  return [station.x, station.y];
}

function combinedStationClearance(code: string, line: string) {
  const tracks = atlas(allServices).tracks.filter(track => track.line === line);
  assert.ok(tracks.length, line);
  const centre = combinedCentre(code);
  return Math.min(...tracks.flatMap(({d}) => {
    const path = polyline(d);
    return path.slice(1).map((b, i) => segmentDistance(centre, path[i], b));
  }));
}

for (const [station, code, line] of [
  ['Brondesbury', '910GBRBY', 'metropolitan'],
  ['Edgware Road (Bakerloo)', '940GZZLUERB', 'elizabeth'],
  ['Regent’s Park', '940GZZLURGP', 'elizabeth'],
  ['Acton Main Line', '910GACTONML', 'central'],
  ['Westbourne Park', '940GZZLUWSP', 'elizabeth'],
  ['Leyton', '940GZZLULYN', 'suffragette'],
  ['Gospel Oak', '910GGOSPLOK', 'northern'],
  ['Caledonian Road & Barnsbury', '910GCLDNNRB', 'piccadilly'],
] as const) {
  test(`${station} clears ${line} rails in the combined diagram`, () => {
    const clearance = combinedStationClearance(code, line);
    assert.ok(clearance >= 13.5, `${station}/${line}: ${clearance.toFixed(2)}`);
  });
}

for (const [tube, overground] of [
  ['940GZZLUBZP', '910GGOSPLOK'],
  ['940GZZLUCAR', '910GCLDNNRB'],
  ['940GZZLUHWY', '910GCLDNNRB'],
] as const) {
  test(`${tube} and ${overground} have at least 20 units between centres`, () => {
    const gap = distance(combinedCentre(tube), combinedCentre(overground));
    assert.ok(gap >= 20, `${tube}/${overground}: ${gap.toFixed(2)}`);
  });
}

test('keeps rails octilinear, including the tangent through each rounded corner', () => {
  const octilinear = (a: Point, b: Point) => {
    const dx = Math.abs(b[0] - a[0]);
    const dy = Math.abs(b[1] - a[1]);
    return Math.min(dx, dy, Math.abs(dx - dy)) < .025;
  };
  for (const {d, line, from, to} of geometry.railEdges) {
    let previous: Point | undefined;
    for (const [, cmd, args] of d.matchAll(/([MLQ])([^MLQ]+)/g)) {
      const [x, y, u, v] = args.trim().split(/\s+/).map(Number);
      const next: Point = [x, y];
      if (previous) assert.ok(octilinear(previous, next), `${line} ${from}–${to}: ${d}`);
      if (cmd === 'Q') assert.ok(octilinear(next, [u, v]), `${line} ${from}–${to}: ${d}`);
      previous = cmd === 'Q' ? [u, v] : next;
    }
  }
});

test('keeps bends of 90° or more away from ordinary station ticks', () => {
  const sharp: string[] = [];
  for (const {code, interchange} of geometry.shapes) {
    if (interchange) continue;
    const rails = geometry.railEdges.filter(e => e.from === code || e.to === code);
    if (rails.length !== 2) continue; // fork or terminus
    const [a, b] = rails.map(e => {
      const vertices: Point[] = [];
      for (const [, args] of e.d.matchAll(/[MLQ]([^MLQ]+)/g)) {
        const v = args.trim().split(/\s+/).map(Number);
        for (let i = 0; i < v.length; i += 2) vertices.push([v[i], v[i + 1]]);
      }
      if (e.to === code) vertices.reverse();
      const start = vertices[0];
      const next = vertices.find(p => distance(start, p) > .02)!;
      return Math.atan2(next[1] - start[1], next[0] - start[0]);
    });
    if (Math.cos(a - b) >= -.5) sharp.push(code);
  }
  assert.deepEqual(sharp, []);
});

test('draws each rail to its own station centres and clears every unrelated dot', () => {
  const [x0, y0, w, h] = geometry.viewBox;
  const violations: string[] = [];
  for (const {d, line, from, to} of geometry.railEdges) {
    const path = polyline(d);
    assert.ok(path.length >= 2, d);
    // Outermost rail in a 3-line bundle lies a single lane pitch from the dot.
    assert.ok(distance(path[0], stations.get(from)!) <= 7.5, `${line} at ${from}`);
    assert.ok(distance(path[path.length - 1], stations.get(to)!) <= 7.5, `${line} at ${to}`);
    assert.ok(path.every(([x, y]) => x > x0 && x < x0 + w && y > y0 && y < y0 + h), d);
    for (const [code, p] of stations) {
      if (code === from || code === to) continue;
      let closest = Infinity;
      for (let i = 1; i < path.length; i++) closest = Math.min(closest, segmentDistance(p, path[i - 1], path[i]));
      // 13.5 clears the 5.2-wide stroke and leaves space around even a large ring.
      if (closest < 13.5) violations.push(`${line} ${from}–${to} near ${code}: ${closest.toFixed(2)}`);
    }
  }
  assert.deepEqual(violations, []);
});

test('keeps co-located lines in distinct coloured lanes with positive gutter', () => {
  const bundles = new Map<string, typeof geometry.railEdges[number][]>();
  for (const rail of geometry.railEdges) {
    const id = key('', rail.from, rail.to);
    const list = bundles.get(id) ?? [];
    list.push(rail);
    bundles.set(id, list);
  }
  for (const [id, rails] of bundles) {
    assert.equal(new Set(rails.map(rail => rail.color)).size, rails.length, id);
    const paths = rails.map(rail => polyline(rail.d));
    for (let i = 0; i < paths.length; i++) for (const b of paths.slice(i + 1)) {
      const a = paths[i];
      for (const p of a) for (let j = 1; j < b.length; j++) {
        assert.ok(segmentDistance(p, b[j - 1], b[j]) > geometry.trackWidth, id);
      }
    }
  }
});

test('does not hide one rail behind another outside a common station', () => {
  const segments = geometry.railEdges.flatMap(edge => {
    const result: { edge: typeof edge; a: Point; b: Point; length: number }[] = [];
    let last: Point | undefined;
    for (const [, cmd, args] of edge.d.matchAll(/([MLQ])([^MLQ]+)/g)) {
      const numbers = args.trim().split(/\s+/).map(Number);
      const next: Point = [numbers.at(-2)!, numbers.at(-1)!];
      if (cmd === 'L' && last && distance(last, next) >= 12) result.push({edge, a: last, b: next, length: distance(last, next)});
      last = next;
    }
    return result;
  });
  const covered: string[] = [];
  for (const [i, {edge, a, b, length}] of segments.entries()) {
    const dx = (b[0] - a[0]) / length;
    const dy = (b[1] - a[1]) / length;
    for (let j = i + 1; j < segments.length; j++) {
      const other = segments[j];
      if (other.edge === edge) continue;
      const ap = [other.a[0] - a[0], other.a[1] - a[1]];
      const bp = [other.b[0] - a[0], other.b[1] - a[1]];
      if (Math.max(Math.abs(ap[0] * dy - ap[1] * dx), Math.abs(bp[0] * dy - bp[1] * dx)) > .1) continue;
      const ends = [ap[0] * dx + ap[1] * dy, bp[0] * dx + bp[1] * dy];
      const overlap = Math.min(length, Math.max(...ends)) - Math.max(0, Math.min(...ends));
      if (overlap >= 12) covered.push(`${edge.line} ${edge.from}–${edge.to} / ${other.edge.line} ${other.edge.from}–${other.edge.to}`);
    }
  }
  assert.deepEqual(covered, []);
});

test('makes every rail colour readable on the practice canvas', () => {
  const luminance = (hex: string) => {
    const channels = [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
      .map(s => s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4);
    return .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2];
  };
  const palette = new Map(geometry.railEdges.map(t => [t.line, t.color]));
  assert.equal(new Set(palette.values()).size, lines.length);
  for (const [line, color] of palette) {
    assert.ok((luminance('#f7f7f4') + .05) / (luminance(color) + .05) >= 3, line);
  }
});
