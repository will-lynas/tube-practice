import { stationGroup, type Point } from './map-group.ts';
import type { PersonalMap } from './personal-map.ts';

// A tick is a tiny filled rectangle, often rotated. Match only compact, closed
// quadrilaterals centred on a known stop. Never trace a rail or accessibility icon.
const ticks = new WeakMap<PersonalMap, { centre: Point; corners: Point[] }[]>();
function tickShapes(map: PersonalMap) {
  const cached = ticks.get(map);
  if (cached) return cached;
  const result = [];
  for (const [d, fill] of map.paths) {
    if (fill === 'none' || d.length > 120 || !/^M[^A-Z]+L[^A-Z]+L[^A-Z]+L[^A-Z]+Z$/.test(d)) continue;
    const values = d.match(/-?\d+(?:\.\d+)?/g)?.map(Number);
    if (!values || values.length !== 8) continue;
    const corners = [0, 2, 4, 6].map(i => ({ x: values[i], y: values[i + 1] }));
    const [a, b, c, e] = corners;
    const lengths = corners.map((p, i) => Math.hypot(p.x - corners[(i+1)%4].x, p.y - corners[(i+1)%4].y)).sort((x,y) => x-y);
    if (lengths[0] < 1 || lengths[1] > 1.8 || lengths[2] < 2 || lengths[3] > 5.5 ||
        Math.hypot(a.x+c.x-b.x-e.x, a.y+c.y-b.y-e.y) > .15) continue;
    result.push({ centre: { x: (a.x+c.x)/2, y: (a.y+c.y)/2 }, corners });
  }
  ticks.set(map, result);
  return result;
}

export function ring(radius: number) {
  return `M ${radius} 0 A ${radius} ${radius} 0 1 1 ${-radius} 0 A ${radius} ${radius} 0 1 1 ${radius} 0 Z`;
}

export function stationHalo(map: PersonalMap, point: Point, neighbours: readonly Point[]) {
  const tick = tickShapes(map).find(({ centre }) => Math.hypot(centre.x - point.x, centre.y - point.y) < .85);
  if (tick) return stationGroup(tick.corners, [], [2.4, 2.4])!.path(point);
  // Roundels have a radius of roughly 3.1 page points. Leave a paper gap
  // inside the halo, limiting its reach near another station.
  let radius = 5.2;
  for (const other of neighbours) {
    const distance = Math.hypot(other.x - point.x, other.y - point.y);
    if (distance > 0) radius = Math.min(radius, Math.max(4, distance * .56));
  }
  return ring(radius);
}
