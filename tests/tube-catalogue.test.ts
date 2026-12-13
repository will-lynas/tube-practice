import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { counties, matchesStationName, resolveCounty, searchCounties } from '../src/counties.ts';

// SHA-256 of the sorted, LF-joined union of orderedLineRoutes[].naptanIds and
// stopPointSequences[].stopPoint[].id in all 22 supplied TfL route snapshots.
// This keeps the exact source coverage test runnable without the raw snapshots.
const sourceIdsSha256 = '4ceb3f98b40bc5d4885442eb7a86bb19f05e69933853ef5a17c71168980003e3';

test('catalogue covers all 272 distinct TfL route stop IDs without changing their case', () => {
  const ids = counties.map(({ code }) => code);
  assert.equal(ids.length, 272);
  assert.equal(new Set(ids).size, 272);
  for (const id of ids) assert.match(id, /^940GZZ[A-Z0-9]+$/u);
  assert.equal(createHash('sha256').update(ids.sort().join('\n')).digest('hex'), sourceIdsSha256);
});

test('display names are unique and ordered alphabetically in English', () => {
  const names = counties.map(({ name }) => name);
  assert.equal(new Set(names).size, names.length);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, 'en')));
  assert.deepEqual(names.slice(0, 10), [
    'Acton Town', 'Aldgate', 'Aldgate East', 'Alperton', 'Amersham', 'Angel',
    'Archway', 'Arnos Grove', 'Arsenal', 'Baker Street',
  ]);
  for (const name of names) assert.doesNotMatch(name, /940GZZ| Underground/u);
});

test('the same-name locations have line-qualified display names; Bank and Monument stay separate', () => {
  const displayByCode = new Map(counties.map(({ code, name }) => [code, name]));
  for (const [code, name] of [
    ['940GZZLUPAC', 'Paddington (Bakerloo/District)'],
    ['940GZZLUPAH', 'Paddington (Hammersmith & City)'],
    ['940GZZLUHSD', 'Hammersmith (District/Piccadilly)'],
    ['940GZZLUHSC', 'Hammersmith (Circle/Hammersmith & City)'],
    ['940GZZLUERB', 'Edgware Road (Bakerloo)'],
    ['940GZZLUERC', 'Edgware Road (Circle)'],
    ['940GZZLUBNK', 'Bank'], ['940GZZLUMMT', 'Monument'],
    ['940GZZBPSUST', 'Battersea Power Station'], ['940GZZNEUGST', 'Nine Elms'],
    ['940GZZLUSBC', "Shepherd's Bush"], ['940GZZLUSBM', "Shepherd's Bush Market"],
  ]) assert.equal(displayByCode.get(code), name, code);
});

test('canonical names and their unambiguous aliases round-trip to the same entry', () => {
  for (const station of counties) {
    for (const spelling of [station.name, ...station.aliases]) {
      assert.strictEqual(resolveCounty(spelling), station, spelling);
      const { counties: results, typoOnly } = searchCounties(spelling);
      assert.strictEqual(results[0], station, spelling);
      assert.equal(typoOnly, false, spelling);
      assert.equal(new Set(results).size, results.length, spelling);
    }
  }
});

test('real-world names resolve despite punctuation, ampersands and common abbreviations', () => {
  for (const [input, code] of [
    ['  Éarls  Court ', '940GZZLUECT'], ['Regent’s Park', '940GZZLURGP'],
    ['Baron’s Court', '940GZZLUBSC'], ['Bromley by Bow', '940GZZLUBBB'],
    ['Harrow-on-the-Hill', '940GZZLUHOH'], ['Chalfont and Latimer', '940GZZLUCAL'],
    ['Elephant&Castle', '940GZZLUEAC'], ['Highbury and Islington', '940GZZLUHAI'],
    ['St. James’s Park', '940GZZLUSJP'], ['Saint Johns Wood', '940GZZLUSJW'],
    ['Saint Paul’s', '940GZZLUSPU'], ['Kings Cross St. Pancras', '940GZZLUKSX'],
    ['King’s Cross', '940GZZLUKSX'], ['St Pancras', '940GZZLUKSX'],
    ['Kings Cross and Saint Pancras', '940GZZLUKSX'], ['Olympia', '940GZZLUKOY'],
    ['Shepherds Bush Central', '940GZZLUSBC'], ['High St Kensington', '940GZZLUHSK'],
    ['Paddington Bakerloo', '940GZZLUPAC'], ['Paddington (H&C Line)', '940GZZLUPAH'],
    ['Hammersmith Piccadilly', '940GZZLUHSD'], ['Hammersmith H&C', '940GZZLUHSC'],
    ['Edgware Rd Bakerloo', '940GZZLUERB'], ['Edgware Road (Circle Line)', '940GZZLUERC'],
  ]) {
    assert.equal(resolveCounty(input)?.code, code, input);
    assert.equal(searchCounties(input).counties[0]?.code, code, input);
  }
});

test('Heathrow terminal aliases resolve to the right location without accepting bare Heathrow', () => {
  for (const [input, code] of [
    ['Heathrow Terminal 4', '940GZZLUHR4'], ['Heathrow T4', '940GZZLUHR4'],
    ['Heathrow 5', '940GZZLUHR5'], ['Heathrow T5', '940GZZLUHR5'],
    ['Heathrow Terminal 2', '940GZZLUHRC'], ['Heathrow Terminal 3', '940GZZLUHRC'],
    ['Heathrow Terminals 2 and 3', '940GZZLUHRC'], ['Heathrow 2/3', '940GZZLUHRC'],
    ['Heathrow Terminals 2/3', '940GZZLUHRC'], ['Heathrow T2/3', '940GZZLUHRC'],
    ['Heathrow T2 & T3', '940GZZLUHRC'], ['Heathrow Central', '940GZZLUHRC'],
  ]) {
    assert.equal(resolveCounty(input)?.code, code, input);
    assert.equal(searchCounties(input).counties[0]?.code, code, input);
  }
  assert.equal(resolveCounty('Heathrow'), null);
  assert.deepEqual(searchCounties('Heathrow').counties.map(({ code }) => code), [
    '940GZZLUHR4', '940GZZLUHR5', '940GZZLUHRC',
  ]);
});

test('NaPTAN IDs are not station-name answers or autocomplete queries', () => {
  for (const input of ['940GZZLUACT', '940gzzluact', '940GZZ']) {
    assert.equal(resolveCounty(input), null);
    assert.deepEqual(searchCounties(input), { counties: [], typoOnly: false });
  }
});

test('ambiguously named stations suggest only the two actual locations and stay unresolved', () => {
  for (const [input, codes] of [
    ['Paddington', ['940GZZLUPAC', '940GZZLUPAH']],
    ['Hammersmith', ['940GZZLUHSC', '940GZZLUHSD']],
    ['Edgware Road', ['940GZZLUERB', '940GZZLUERC']],
  ] as const) {
    assert.equal(resolveCounty(input), null, input);
    const result = searchCounties(input);
    assert.equal(result.typoOnly, false, input);
    assert.deepEqual(result.counties.map(({ code }) => code), codes, input);
  }
  assert.deepEqual(searchCounties('City').counties.map(({ name }) => name), ['White City']);
});

test('exact station names rank ahead of prefixes and word fragments', () => {
  const { counties: results, typoOnly } = searchCounties('Ruislip');
  assert.deepEqual(results.map(({ name }) => name), [
    'Ruislip', 'Ruislip Gardens', 'Ruislip Manor', 'South Ruislip', 'West Ruislip',
  ]);
  assert.equal(typoOnly, false);
  assert.equal(searchCounties('Pancras').counties[0]?.code, '940GZZLUKSX');
  assert.equal(resolveCounty('Pancras'), null);
  assert.equal(resolveCounty('Ruislip Gar'), null);
  assert.equal(searchCounties('Ruislip Gar').counties[0]?.name, 'Ruislip Gardens');
});

test('Name it accepts either exact shared base only for a matching target location', () => {
  for (const [input, codes] of [
    [' paddington ', ['940GZZLUPAC', '940GZZLUPAH']],
    ['HAMMERSMITH', ['940GZZLUHSC', '940GZZLUHSD']],
    ['Edgware Rd.', ['940GZZLUERB', '940GZZLUERC']],
  ] as const) {
    for (const code of codes) assert.equal(matchesStationName(code, input), true, input);
    assert.equal(matchesStationName('940GZZLUACT', input), false, input);
  }
  assert.equal(matchesStationName('940GZZLUPAC', 'Paddington Bakerloo'), true);
  assert.equal(matchesStationName('940GZZLUPAH', 'Paddington Bakerloo'), false);
  assert.equal(matchesStationName('940GZZLUPAC', 'Paddignton'), false);
  assert.equal(matchesStationName('940GZZLUPAC', 'Paddin'), false);
  assert.equal(matchesStationName('940GZZLUECT', 'Earls Court'), true);
  assert.equal(matchesStationName('940GZZLUBNK', 'Monument'), false);
  assert.equal(matchesStationName('940GZZLUHR4', 'Heathrow'), false);
  assert.equal(matchesStationName('940GZZLUACT', '940GZZLUACT'), false);
  assert.equal(matchesStationName('NOT-A-STATION', 'Paddington'), false);
});

test('typos suggest nearest stations but never resolve, including shared bases and terminals', () => {
  for (const [input, codes] of [
    ['Tottenahm Court Road', ['940GZZLUTCR']], ['Picadilly Circus', ['940GZZLUPCC']],
    ['Paddignton', ['940GZZLUPAC', '940GZZLUPAH']], ['Heahtrow T4', ['940GZZLUHR4']],
  ] as const) {
    const result = searchCounties(input);
    assert.equal(result.typoOnly, true, input);
    assert.deepEqual(result.counties.map(({ code }) => code), codes, input);
    assert.equal(resolveCounty(input), null, input);
  }
});

test('empty, non-string, tiny and unmatched terminal queries get no suggestions', () => {
  for (const input of [null, undefined, {}, '', ' & ', 'zz', 'XXX5', 'Heahtrow T6', 'Heathrow Terminal 6']) {
    assert.deepEqual(searchCounties(input), { counties: [], typoOnly: false }, String(input));
    assert.equal(resolveCounty(input), null, String(input));
  }
});
