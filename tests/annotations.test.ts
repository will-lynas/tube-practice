import test from 'node:test';
import assert from 'node:assert/strict';
import { lines } from '../src/network.ts';
import * as annotations from '../src/annotations.ts';
import { stops, water } from '../src/annotations.ts';
import { routes } from '../src/river.ts';

test('water routing follows a U-shaped channel instead of crossing the headland', () => {
  const cells = new Uint8Array(49);
  for (let i = 1; i <= 5; i++) cells[i * 7 + 1] = cells[i * 7 + 5] = cells[5 * 7 + i] = 1;
  assert.equal(annotations.waterLeg?.(cells, 7, [1, 1], [5, 1]), 'M 1 1 L 1 5 L 5 5 L 5 1');
});

test('each printed location belongs to exactly one practice card across all lines', () => {
  assert.deepEqual(new Set(Object.keys(stops)), new Set(lines.flatMap(line => line.codes)));
  const points = new Map<string, string>();
  for (const [code, marks] of Object.entries(stops)) {
    assert.ok(marks.length > 0);
    for (const [x, y] of marks) {
      assert.ok(x >= 30 && x <= 1019 && y >= 76 && y <= 768, code);
      const point = [x, y].join(',');
      assert.ok(!points.has(point), `${point}: ${points.get(point)} and ${code}`);
      points.set(point, code);
    }
  }
  assert.deepEqual(Object.keys(water).sort(), lines.filter(line => line.group === 'River').map(line => line.id).sort());
});

test('each water overlay connects its piers in service order through a synthetic waterway', () => {
  const width = 1000;
  const paths = annotations.waterPaths(new Uint8Array(width * 560).fill(1), width);
  for (const route of routes) {
    const piers = route.stops.filter((stop): stop is string => typeof stop === 'string');
    const legs = paths[route.line].slice(2).split(' M ').map(leg => leg.split(' L '));
    assert.equal(legs.length, piers.length - 1, route.line);
    for (let i = 0; i < legs.length; i++) {
      assert.equal(legs[i][0], stops[piers[i]][0].join(' '));
      assert.equal(legs[i].at(-1), stops[piers[i + 1]][0].join(' '));
    }
  }
});

test('Gloucester Road ticks are west of the South Kensington rings on both lines', () => {
  const west = stops['940GZZLUGTR'], east = stops['940GZZLUSKS'];
  assert.equal(west.length, 2);
  assert.equal(east.length, 2);
  for (const [x, y] of west) assert.ok(east.some(([u, v]) => u > x + 10 && Math.abs(y - v) < 2));
});
