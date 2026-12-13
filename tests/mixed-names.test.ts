import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exactCountyMatches, scopedCounties, searchCounties } from '../src/counties.ts';
import { codesFor, lines, tubeLines } from '../src/network.ts';

const all = codesFor(new Set(lines.map(l => l.id)));
const tube = codesFor(new Set(tubeLines));
test('Find it unambiguously identifies each location when modes share a station name', () => {
  for (const [code, name, line] of [['940GZZLUBLG', 'Bethnal Green', 'Central'], ['940GZZLUWHP', 'West Hampstead', 'Jubilee']]) {
    const qualified = `${name} (${line} line)`;
    assert.equal(scopedCounties(tube).find(c => c.code === code)?.name, name);
    assert.equal(scopedCounties(all).find(c => c.code === code)?.name, qualified);
    assert.equal(searchCounties(name, all).counties.find(c => c.code === code)?.name, qualified);
    assert.deepEqual(exactCountyMatches(qualified, all).map(c => c.code), [code]);
    assert.ok(exactCountyMatches(name, all).length > 1);
  }
});
test('line and mixed-network statistics form a single alphabetical list', () => {
  for (const scope of [all, codesFor(new Set(['dlr']))]) {
    const names = scopedCounties(scope).map(c => c.name);
    assert.deepEqual(names, [...names].sort((a,b) => a.localeCompare(b, 'en')));
  }
});
