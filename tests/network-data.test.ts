import assert from 'node:assert/strict';
import { test } from 'node:test';
import facts from '../source/network-facts.json' with { type: 'json' };
import { codesFor, extraRows, fareZones, lines, tubeLines } from '../src/network.ts';
import { stationRows } from '../src/stations.ts';

test('the eleven default routes cover exactly the existing Tube catalogue', () => {
  assert.deepEqual(tubeLines, [
    'bakerloo', 'central', 'circle', 'district', 'hammersmith-city', 'jubilee',
    'metropolitan', 'northern', 'piccadilly', 'victoria', 'waterloo-city',
  ]);
  assert.deepEqual(codesFor(new Set(tubeLines)), new Set(stationRows.map(([code]) => code)));
  assert.deepEqual(codesFor(new Set(['not-a-line'])), new Set());
});

const expectedRoutes: Readonly<Record<string, readonly [group: string, count: number]>> = {
  bakerloo: ['Underground', 25], central: ['Underground', 49], circle: ['Underground', 36],
  district: ['Underground', 60], 'hammersmith-city': ['Underground', 29], jubilee: ['Underground', 27],
  metropolitan: ['Underground', 35], northern: ['Underground', 52], piccadilly: ['Underground', 53],
  victoria: ['Underground', 16], 'waterloo-city': ['Underground', 2],
  liberty: ['Overground', 3], lioness: ['Overground', 19], mildmay: ['Overground', 28],
  suffragette: ['Overground', 13], weaver: ['Overground', 25], windrush: ['Overground', 29],
  elizabeth: ['Other rail', 41], dlr: ['Other rail', 45], thameslink: ['Other rail', 65],
  tram: ['Other rail', 39], 'london-cable-car': ['Other rail', 2],
  rb1: ['River', 19], rb4: ['River', 2], rb6: ['River', 24], 'woolwich-ferry': ['River', 2],
};

test('all route memberships match the reviewed station-level facts exactly', () => {
  const raw: Readonly<Record<string, readonly string[]>> = facts.rawRouteCodes;
  const supplement: Readonly<Record<string, readonly string[] | undefined>> = facts.operatorCalls;
  const merged: Readonly<Record<string, string | undefined>> = facts.mergedIds;
  assert.deepEqual(lines.map(({ id }) => id), Object.keys(expectedRoutes));
  assert.deepEqual(Object.keys(raw), Object.keys(expectedRoutes));
  for (const { id, label, group, color, codes } of lines) {
    const [expectedGroup, count] = expectedRoutes[id];
    assert.equal(group, expectedGroup, id);
    assert.equal(codes.length, count, id);
    assert.equal(new Set(codes).size, count, id);
    assert.ok(label.trim(), id);
    assert.match(color, /^#[\da-f]{6}$/iu, id);
    const scoped = id === 'thameslink' ? Object.values(facts.thameslinkMapScope).flat() : raw[id];
    for (const code of scoped) assert.ok(raw[id].includes(code), `${id}: ${code} missing from TfL sequences`);
    const expected = new Set([...scoped, ...(supplement[id] ?? [])].map(code => merged[code] ?? code));
    assert.deepEqual(new Set(codes), expected, id);
    for (const code of codes) assert.match(code, /^(?:910G|930G|940GZZ)[A-Z0-9]+$/u, id);
  }
});

test('the Thameslink standard-map branches include each named boundary but no onward calls', () => {
  const thameslink = codesFor(new Set(['thameslink']));
  for (const code of [
    '910GELTR', '910GBRENTX', '910GNBARNET', '910GOKLGHPK', '910GNEWSGAT', '940GZZLUFPK',
    '910GWHMPSTM', '940GZZLUKSX', '940GZZLUWIM', '910GSUTTON', '910GCOLSDNS', '910GORPNGTN',
    '910GSTMRYC', '910GSWLY', '910GABWDXR', '910GSLADEGN', '910GDARTFD',
  ]) assert.ok(thameslink.has(code), code);
  for (const code of [
    '910GRADLETT', '910GHADLYWD', '910GHATFILD', '910GHRGY', '910GALEXNDP', '910GSTALBCY',
    '910GGTWK', '910GREDHILL', '910GGRVSEND', '910GSVNOAKS', '910GVICTRIC', '940GZZLUVIC',
  ]) assert.ok(!thameslink.has(code), code);
});

test('shared complexes use the PLAN identities and separate stations survive', () => {
  for (const [ids, canonical] of [
    [['mildmay', 'windrush'], '910GCLPHMJ1'], [['windrush', 'dlr'], '940GZZDLSHA'],
    [['elizabeth', 'dlr'], '940GZZDLCUS'], [['elizabeth', 'thameslink'], '910GABWDXR'],
    [['dlr', 'thameslink'], '940GZZDLWLA'], [['dlr', 'thameslink'], '940GZZDLGRE'],
    [['tram', 'thameslink'], '910GMITCHMJ'], [['tram', 'windrush'], '910GWCROYDN'],
    [['tram', 'thameslink'], '910GECROYDN'], [['dlr', 'elizabeth', 'jubilee'], '940GZZLUCYF'],
    [['elizabeth', 'bakerloo'], '940GZZLUPAC'], [['rb1', 'rb4', 'rb6'], '930GNEL'],
  ] as const) {
    for (const id of ids) assert.ok(codesFor(new Set<string>([id])).has(canonical), `${id}: ${canonical}`);
  }
  const mixed = codesFor(new Set(['weaver', 'central', 'mildmay', 'jubilee', 'thameslink', 'elizabeth', 'rb1', 'woolwich-ferry']));
  for (const code of [
    '910GBTHNLGR', '940GZZLUBLG', '910GWHMDSTD', '910GWHMPSTM', '940GZZLUWHP',
    '940GZZLUNGW', '930GMIL', '940GZZLUCYF', '930GCAW',
    '910GWOLWXR', '940GZZDLWLA', '930GWAS', '930GWWC', '930GWWS',
  ]) assert.ok(mixed.has(code), code);
  assert.ok(!codesFor(new Set(['elizabeth'])).has('940GZZLUPAH'));
});

test('every selectable code has exactly one clean station row', () => {
  const allCodes = codesFor(new Set(lines.map(({ id }) => id)));
  const tubeCodes = new Set(stationRows.map(([code]) => code));
  assert.equal(allCodes.size, 537);
  assert.equal(extraRows.length, 265);
  for (const [code, name, qualifier] of extraRows) {
    assert.ok(!tubeCodes.has(code), code);
    assert.doesNotMatch(name, /(?:Rail Station|DLR Station|Tram Stop|\(London\))$/u, code);
    assert.equal(name.trim(), name, code);
    if (stationRows.some(([, tubeName]) => tubeName === name)) assert.ok(qualifier, code);
    if (code.startsWith('930G')) assert.match(name, / Pier$/u, code);
  }
  const rows = [...stationRows, ...extraRows];
  assert.deepEqual(new Set(rows.map(([code]) => code)), allCodes);
  assert.equal(new Set(rows.map(([, name, qualifier]) => qualifier ? `${name} (${qualifier})` : name)).size, rows.length);
  assert.deepEqual(extraRows.find(([code]) => code === '910GNWCRELL'), ['910GNWCRELL', 'New Cross']);
  assert.deepEqual(extraRows.find(([code]) => code === '910GWHMPSTM'), ['910GWHMPSTM', 'West Hampstead', 'Thameslink']);
});

test('fare zones preserve source punctuation and cover all locations, including special fares', () => {
  const allCodes = codesFor(new Set(lines.map(({ id }) => id)));
  const merged: Readonly<Record<string, string | undefined>> = facts.mergedIds;
  const expectedZones = new Map(Object.entries(facts.tubeZones));
  for (const [code, rawZone] of Object.entries(facts.surfaceZoneFields)) {
    const canonical = merged[code] ?? code;
    if (rawZone) {
      assert.match(rawZone, /^[1-9](?:[+/][1-9])?$/u, code);
      if (expectedZones.get(canonical)) assert.equal(rawZone, expectedZones.get(canonical), code);
    }
    if (rawZone || !expectedZones.has(canonical)) expectedZones.set(canonical, rawZone);
  }
  assert.deepEqual(new Set(Object.keys(fareZones)), allCodes);
  assert.deepEqual(new Map(Object.entries(fareZones)), expectedZones);
  for (const [code, zone] of Object.entries({
    '940GZZLUSTD': '2/3', '940GZZDLGRE': '2+3', '910GCLPHMJ1': '2', '910GDARTFD': '8',
    '910GWATFJDC': '', '910GRDNGSTN': '', '910GSHENFLD': '', '940GZZCRCOO': '', '930GWWC': '',
  })) assert.equal(fareZones[code], zone, code);
});
