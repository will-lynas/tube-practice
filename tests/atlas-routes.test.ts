import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extraDrafts, routeExtras } from '../src/atlas-routes.ts';
import type { Layer } from '../src/atlas-routes.ts';
import type { Point } from '../src/atlas-path.ts';

const A = '940GZZDLBEC', B = '940GZZDLGAL', C = '940GZZDLCYP', D = '940GZZDLBPK';
const X = '940GZZDLRAL';
const route = (stops: readonly (string | Point)[]): Layer['routes'][number] => ({line: 'dlr', stops});
const positions = (points: Readonly<Record<string, Point>>) => new Map(Object.entries(points));
const membership = new Map([['dlr', new Set([A, B, C, D])], ['elizabeth', new Set([A, B])]]);

function plot(points: Readonly<Record<string, Point>>, routes: Layer['routes']) {
  const anchors = positions(points);
  return routeExtras(extraDrafts([{points, routes}], anchors, membership), [], anchors);
}

test('cuts out a route gap and never bridges unknown stations or paints bend-only debris', () => {
  const [leg, ...other] = plot({[A]: [0, 0], [B]: [40, 0], [D]: [100, 0]}, [route([A, B, [52, 4], C, [75, 4], D])]);
  assert.deepEqual([leg.from, leg.to, leg.d], [A, B, 'M0 0 L40 0']);
  assert.deepEqual(other, []);
});

test('a water crossing follows its authored channel rather than detouring around a rail point', () => {
  const points = { '930GGLP': [0, 0], '930GMHT': [0, 120], [X]: [1, 60] } as const;
  const stops = ['930GGLP', '930GMHT'];
  const anchors = positions(points);
  const routes = [{line: 'rb1', stops}];
  const drafts = extraDrafts([{points, routes}], anchors, new Map([['rb1', new Set(stops)]]));
  assert.equal(routeExtras(drafts, [], anchors)[0].d, 'M0 0 L0 120');
});

test('opposite branch variants only paint one copy of the same leg', () => {
  const result = plot({[A]: [0, 0], [B]: [58, 24]}, [route([A, B]), route([B, [24, 24], A])]);
  assert.equal(result.length, 1);
  assert.match(result[0].d, /Q24 24/);
});

test('multiple extra services sharing the same pair are visibly separated', () => {
  const points = {[A]: [0, 30], [B]: [100, 30]} as const;
  const [dlr, elizabeth] = plot(points, [route([A, B]), {line: 'elizabeth', stops: [B, A]}]);
  assert.deepEqual(dlr.path.start, [0, 25.5]);
  assert.deepEqual(elizabeth.path.finish, [0, 34.5]);
  assert.ok(dlr.path.vertices.every(([, y]) => y === 25.5));
  assert.ok(elizabeth.path.vertices.every(([, y]) => y === 34.5));
});

test('a synthesized octilinear path detours around an unrelated anchor without ignoring a collinear waypoint', () => {
  const [leg] = plot({[A]: [0, 0], [B]: [145, 0], [X]: [32, 0]}, [route([A, [67, 0], B])]);
  const commands = [...leg.d.matchAll(/([MLQ])([^MLQ]+)/g)];
  const along: Point[] = [];
  for (const [, verb, args] of commands) {
    const [x, y, fx, fy] = args.trim().split(/\s+/).map(Number);
    if (verb === 'M') along.push([x, y]);
    else {
      const [u, v] = along.at(-1)!;
      if (verb === 'L') {
        const dx = Math.abs(x - u), dy = Math.abs(y - v);
        assert.ok(dx < .02 || dy < .02 || Math.abs(dx - dy) < .02, leg.d);
      }
      for (let i = 1; i <= 25; i++) {
        const t = i / 25, s = 1 - t;
        along.push(verb === 'L' ? [s * u + t * x, s * v + t * y]
          : [s * s * u + 2 * t * s * x + t * t * fx, s * s * v + 2 * t * s * y + t * t * fy]);
      }
    }
  }
  const minDistance = ([u, v]: Point) => Math.min(...along.map(([x, y]) => Math.hypot(u - x, v - y)));
  assert.ok(minDistance([32, 0]) > 12, leg.d);
  assert.ok(minDistance([67, 0]) < 6, leg.d);
});
