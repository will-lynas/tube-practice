export interface Point { x: number; y: number }

const turn = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

function halfHull(points: readonly Point[]) {
  const edge: Point[] = [];
  for (const point of points) {
    while (edge.length >= 2 && turn(edge[edge.length - 2], edge[edge.length - 1], point) <= 0) edge.pop();
    edge.push(point);
  }
  return edge.slice(0, -1);
}

/** A rounded offset of the anchors' hull; a two-point hull makes a capsule. */
export function stationGroup(anchors: readonly Point[], others: readonly Point[], [minPad, maxPad] = [3.5, 5.2]) {
  const sorted = [...anchors].sort((a, b) => a.x - b.x || a.y - b.y)
    .filter((p, i, points) => !i || p.x !== points[i - 1].x || p.y !== points[i - 1].y);
  if (sorted.length < 2) return;
  const hull = [...halfHull(sorted), ...halfHull(sorted.reverse())];
  const edges = hull.map((a, i) => {
    const b = hull[(i + 1) % hull.length];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    return { a, b, length, ux: (b.x - a.x) / length, uy: (b.y - a.y) / length };
  });
  let clearance = Infinity;
  for (const p of others) {
    // Padding can't exclude a neighbour already inside the station's hull.
    if (hull.length > 2 && edges.every(({ a, b }) => turn(a, b, p) >= 0)) continue;
    for (const { a, length, ux, uy } of edges) {
      const x = p.x - a.x, y = p.y - a.y;
      const along = x * ux + y * uy;
      clearance = Math.min(clearance, Math.hypot(x * uy - y * ux, Math.max(-along, along - length, 0)));
    }
  }
  const padding = Math.max(minPad, Math.min(maxPad, clearance * .56));
  const normals = edges.map(({ ux, uy }) => ({ x: uy * padding, y: -ux * padding }));
  return {
    clearance,
    bounds: {
      left: Math.min(...hull.map(p => p.x)) - padding, right: Math.max(...hull.map(p => p.x)) + padding,
      top: Math.min(...hull.map(p => p.y)) - padding, bottom: Math.max(...hull.map(p => p.y)) + padding,
    },
    path(origin: Point) {
      const at = (p: Point, n: Point) => `${p.x - origin.x + n.x} ${p.y - origin.y + n.y}`;
      return `M ${at(hull[0], normals[normals.length - 1])}` + edges.map(({ a, b }, i) =>
        ` A ${padding} ${padding} 0 0 1 ${at(a, normals[i])} L ${at(b, normals[i])}`).join('') + ' Z';
    },
  };
}
