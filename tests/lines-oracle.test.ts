import assert from 'node:assert/strict';
import test from 'node:test';
import { groups, lineCodes, quizLocations, stationUnion } from './lines-oracle.ts';

test('TfL line oracle has 26 unique lines and the exact 272-station Tube union', () => {
  const ids = Object.values(groups).flat();
  assert.deepEqual(Object.values(groups).map(lines => lines.length), [11, 6, 5, 4]);
  assert.equal(new Set(ids).size, 26);
  assert.deepEqual(Object.keys(lineCodes).sort(), [...ids].sort());
  assert.equal(stationUnion(groups.Underground).length, 272);
  assert.equal(stationUnion(ids).length, 537);
  assert.deepEqual(stationUnion([]), []);
  for (const [id, codes] of Object.entries(lineCodes)) {
    assert.ok(codes.length > 0, `Empty TfL oracle for ${id}`);
    assert.deepEqual(codes, [...new Set(codes)].sort(), `${id}: codes must be sorted and unique`);
    assert.ok(codes.every(code => /^(?:9[134]0G)[A-Z0-9]+$/.test(code)), `${id}: invalid station code`);
  }
});

test('TfL oracle merges real interchanges, not separately mapped locations', () => {
  const shared = (code: string, ...lines: (keyof typeof lineCodes)[]) => {
    for (const id of lines) assert.ok(lineCodes[id].includes(code), `${id} must include ${code}`);
    assert.equal(stationUnion(lines).filter(value => value === code).length, 1, code);
  };
  shared('940GZZLUCYF', 'jubilee', 'elizabeth', 'dlr');
  shared('940GZZLUPAC', 'bakerloo', 'elizabeth');
  shared('940GZZDLCUS', 'elizabeth', 'dlr');
  shared('940GZZDLSHA', 'dlr', 'windrush');
  shared('910GECROYDN', 'tram', 'thameslink');
  shared('910GCLPHMJ1', 'windrush', 'mildmay');
  const all = stationUnion(Object.values(groups).flat());
  for (const code of ['940GZZLUPAH', '940GZZLUBLG', '910GBTHNLGR', '940GZZLUWHP', '910GWHMDSTD', '910GWHMPSTM',
    '940GZZDLWLA', '910GWOLWXR', '930GWAS', '930GCAW', '930GWWC', '930GWWS']) assert.ok(all.includes(code), code);
});

test('Thameslink stays inside the printed map, and Elizabeth includes all outer branches', () => {
  for (const code of ['910GELTR', '910GNBARNET', '910GCOLSDNS', '910GORPNGTN', '910GSWLY', '910GSLADEGN', '910GDARTFD']) {
    assert.ok(lineCodes.thameslink.includes(code), code);
  }
  for (const code of ['910GBRGHTN', '910GGTWK', '910GSTALBCY', '910GWLWYNGC', '910GSVNOAKS', '910GSTCR', '940GZZLUVIC']) {
    assert.ok(!lineCodes.thameslink.includes(code), code);
  }
  for (const code of ['910GRDNGSTN', '910GSHENFLD', '910GABWDXR', '940GZZLUHR4', '940GZZLUHR5']) {
    assert.ok(lineCodes.elizabeth.includes(code), code);
  }
  assert.equal(lineCodes.thameslink.length, 65);
});

test('River oracle includes the scheduled Rotherhithe calls on all three routes', () => {
  const routes = ['rb1', 'rb4', 'rb6'] as const;
  assert.deepEqual(routes.map(id => lineCodes[id].length), [19, 2, 24]);
  for (const id of routes) assert.ok(lineCodes[id].includes('930GNEL'), id);
});

test('Independent Find it answers cover the DLR and Waterloo & City IDs exactly', () => {
  const codes = [...quizLocations.values()];
  assert.equal(codes.length, new Set(codes).size);
  assert.deepEqual(codes.sort(), stationUnion(['dlr', 'waterloo-city']));
  assert.equal(quizLocations.get('abbey road'), '940GZZDLABR');
  assert.equal(quizLocations.get('canary wharf'), '940GZZLUCYF');
  assert.equal(quizLocations.get('waterloo'), '940GZZLUWLO');
});
