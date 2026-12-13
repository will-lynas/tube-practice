import assert from 'node:assert/strict';
import { test } from 'node:test';
import { points, routes } from '../src/river.ts';
import { shapes } from '../src/geometry.ts';
import { codesFor } from '../src/network.ts';

// TfL /Line/{id}/Route/Sequence/outbound, longest regular route in orderedLineRoutes.
// This fixed oracle remains usable after integration without the scratch TfL snapshots.
const officialOrder = {
  rb1: `930GBSP 930GSGW 930GMBK 930GWMR 930GWMP 930GEMB 930GBFR 930GSWK 930GLBR
        930GTMP 930GCAW 930GGLP 930GMHT 930GGNW 930GMIL 930GWRF 930GWAS 930GBRVS`,
  rb4: '930GNEL 930GCAW',
  rb6: `930GPUT 930GWRQ 930GPLW 930GCHP 930GBSE 930GBSP 930GSGW 930GMBK 930GWMR 930GWMP
        930GEMB 930GBFR 930GSWK 930GLBR 930GTMP 930GCAW 930GGLP 930GMHT 930GGNW 930GMIL
        930GWRF 930GWAS 930GBRVS`,
  'woolwich-ferry': '930GWWS 930GWWC',
};

test('River Bus and Woolwich Ferry use every canonical pier in TfL service order', () => {
  assert.deepEqual(routes.map(route => route.line), Object.keys(officialOrder));
  for (const route of routes) {
    const source = officialOrder[route.line as keyof typeof officialOrder];
    const served = route.stops.filter(stop => typeof stop === 'string');
    // The operator's starred weekday RB1 and weekend RB6 services add Nelson Dock.
    const expected = source.trim().split(/\s+/u);
    if (expected.includes('930GGLP')) expected.splice(expected.indexOf('930GGLP'), 0, '930GNEL');
    assert.deepEqual(served, expected, route.line);
    assert.deepEqual(new Set(served), codesFor(new Set([route.line])));
  }
  const allPiers = new Set(Object.values(officialOrder).flatMap(source => source.trim().split(/\s+/u)));
  assert.deepEqual(new Set(Object.keys(points)), allPiers);
});

test('pier centres clear neighbouring piers and locked rail anchors by at least 23 units', () => {
  // Nearby rail centres from GRID, not the pre-atlas geometry.
  const rail = {
    GTR: [750, 806], WBN: [710, 807], FBY: [710, 842], PSG: [710, 877], PYB: [710, 938],
    GBY: [456, 807], KWG: [399, 864], VIC: [858, 806], PCO: [858, 886], VXL: [890, 995],
    WSM: [936, 806], EMB: [1010, 806], WLO: [1010, 876], SWK: [1126, 876], BKF: [1150, 796],
    LNB: [1236, 816], MMT: [1280, 732], TWH: [1358, 732], BMY: [1340, 876],
    Shadwell: [1440, 744], Wapping: [1440, 782], Rotherhithe: [1440, 846], CWR: [1440, 876],
    SurreyQuays: [1440, 935], POP: [1600, 795], CYF: [1600, 876], IslandGardens: [1600, 1035],
    DLGRE: [1600, 1120], NGW: [1740, 909], CGT: [1832, 817], CustomHouse: [1955, 817],
    Woolwich: [1955, 1080], WoolwichArsenal: [1904, 1120], BarkingRiverside: [2030, 775],
  };
  for (const [code, [x, y]] of Object.entries(points)) {
    for (const station of shapes) {
      assert.ok(Math.hypot(x - station.x, y - station.y) >= 23, `${code} / ${station.code}`);
    }
    assert.ok(x > 0 && x < 2200 && y > 0 && y < 1500, code);
    for (const [neighbour, [nx, ny]] of Object.entries({ ...rail, ...points })) {
      if (code !== neighbour) assert.ok(Math.hypot(x - nx, y - ny) >= 23, `${code} / ${neighbour}`);
    }
  }
});

test('every explicit route leg is horizontal, vertical or diagonal without implied elbows', () => {
  for (const { line, stops } of routes) {
    const anchors = stops.map(stop => typeof stop === 'string' ? points[stop] : stop);
    for (let i = 1; i < anchors.length; i++) {
      const [[x, y], [nx, ny]] = [anchors[i - 1], anchors[i]];
      const dx = Math.abs(nx - x);
      const dy = Math.abs(ny - y);
      assert.ok((dx || dy) && (dx === 0 || dy === 0 || dx === dy), `${line}: ${x},${y} → ${nx},${ny}`);
    }
  }
});
