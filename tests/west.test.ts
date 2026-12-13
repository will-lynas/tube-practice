import assert from 'node:assert/strict';
import { test } from 'node:test';
import { points, routes } from '../src/west.ts';

function stationSequences(line: string): string[][] {
  return routes.filter(route => route.line === line)
    .map(route => route.stops.filter((stop): stop is string => typeof stop === 'string'));
}

test('Liberty serves the canonical Romford–Emerson Park–Upminster sequence', () => {
  // TfL Route/Sequence outbound; 910GUPMNSTR and the Tube share one station.
  assert.deepEqual(stationSequences('liberty'), [
    ['910GROMFORD', '910GEMRSPKH', '940GZZLUUPM'],
  ]);
  assert.deepEqual(points['910GROMFORD'], [2014, 418]);
  assert.ok(points['910GEMRSPKH']);
  assert.ok(!Object.hasOwn(points, '940GZZLUUPM'));
});

test('Lioness retains all 19 TfL stations through the Bakerloo corridor', () => {
  // TfL Route/Sequence inbound, normalized to the existing Tube interchanges.
  assert.deepEqual(stationSequences('lioness'), [[
    '910GWATFJDC', '910GWATFDHS', '910GBUSHYDC', '910GCRPNDPK', '910GHTCHEND', '910GHEDSTNL',
    '940GZZLUHAW', '940GZZLUKEN', '940GZZLUSKT', '940GZZLUNWY', '940GZZLUWYC', '940GZZLUSGP',
    '940GZZLUHSN', '940GZZLUWJN', '940GZZLUKSL', '940GZZLUQPS', '910GKLBRNHR', '910GSHMPSTD', '940GZZLUEUS',
  ]]);
  assert.deepEqual(points['910GWATFJDC'], [560, 30]);
});

test('Elizabeth represents the full TfL network without duplicating trunk edges', () => {
  // The Elizabeth-line schematic uses Whitechapel; TfL also enumerates occasional
  // high-level London Liverpool Street services direct to Stratford. Those serve
  // the existing Liverpool Street complex, not a second station or schematic leg.
  const expected = [
    ['910GRDNGSTN', '910GTWYFORD', '910GMDNHEAD', '910GTAPLOW', '910GBNHAM', '910GSLOUGH',
      '910GLANGLEY', '910GIVER', '910GWDRYTON', '910GHAYESAH', '910GSTHALL', '910GHANWELL',
      '910GWEALING', '940GZZLUEBY', '910GACTONML', '940GZZLUPAC', '940GZZLUBND', '940GZZLUTCR',
      '940GZZLUFCN', '940GZZLULVT', '940GZZLUWPL'],
    ['910GHAYESAH', '940GZZLUHRC', '940GZZLUHR4'],
    ['940GZZLUHRC', '940GZZLUHR5'],
    ['940GZZLUWPL', '940GZZLUSTD', '910GMRYLAND', '910GFRSTGT', '910GMANRPK', '910GILFORD',
      '910GSVNKNGS', '910GGODMAYS', '910GCHDWLHT', '910GROMFORD', '910GGIDEAPK', '910GHRLDWOD',
      '910GBRTWOOD', '910GSHENFLD'],
    ['940GZZLUWPL', '940GZZLUCYF', '940GZZDLCUS', '910GWOLWXR', '910GABWDXR'],
  ];
  const edges = (sequences: string[][]): string[] => sequences.flatMap(sequence =>
    sequence.slice(1).map((right, i) => [sequence[i], right].sort().join('–'))).sort();
  const actual = stationSequences('elizabeth');
  assert.deepEqual(edges(actual), edges(expected));
  assert.equal(new Set(actual.flat()).size, 41);
  assert.deepEqual(points['910GHAYESAH'], [159, 652]);
  assert.deepEqual(points['910GWOLWXR'], [1955, 1080]);
  assert.deepEqual(points['910GABWDXR'], [2018, 1120]);
  assert.deepEqual(points['910GSHENFLD'], [2160, 244]);
  assert.ok(!Object.hasOwn(points, '940GZZDLCUS'));
});
