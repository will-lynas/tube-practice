type Point = readonly [number, number];

// Find a path through a one-unit water mask. Piers may sit right on the bank;
// join them to nearby water but never draw a chord through disconnected land.
export function waterLeg(cells: Uint8Array, width: number, from: Point, to: Point): string {
  const height = cells.length / width;
  const inside = (x: number, y: number) => x >= 0 && x < width && y >= 0 && y < height;
  const point = (index: number): Point => [index % width, Math.floor(index / width)];
  const snap = ([x, y]: Point) => {
    const r = 12;
    let best = -1, distance = r ** 2;
    for (let v = Math.max(0, Math.ceil(y - r)); v <= Math.min(height - 1, y + r); v++) {
      for (let u = Math.max(0, Math.ceil(x - r)); u <= Math.min(width - 1, x + r); u++) {
        const d = (x - u) ** 2 + (y - v) ** 2;
        if (d >= distance || !cells[v * width + u]) continue;
        best = v * width + u;
        distance = d;
      }
    }
    return best;
  };
  const start = snap(from), end = snap(to);
  if (start < 0 || end < 0) return '';

  const queue = new Int32Array(cells.length), previous = new Int32Array(cells.length);
  let tail = 1;
  queue[0] = start;
  previous[start] = start + 1;
  for (let head = 0; head < tail && !previous[end]; head++) {
    const i = queue[head], [x, y] = point(i);
    for (const [u, v] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
      if (!inside(u, v)) continue;
      const j = v * width + u;
      if (!cells[j] || previous[j]) continue;
      previous[j] = i + 1;
      queue[tail++] = j;
    }
  }
  if (!previous[end]) return '';

  const pixels = [point(end)];
  for (let i = end; i !== start;) {
    i = previous[i] - 1;
    pixels.push(point(i));
  }
  pixels.reverse();
  // Remove grid steps only where the straight shortcut stays in water.
  const clear = ([x, y]: Point, [u, v]: Point) => {
    const steps = 2 * Math.max(Math.abs(x - u), Math.abs(y - v));
    for (let i = 1; i < steps; i++) {
      const a = Math.round(x + (u - x) * i / steps), b = Math.round(y + (v - y) * i / steps);
      if (!cells[b * width + a]) return false;
    }
    return true;
  };
  const vertices = [from, pixels[0]];
  for (let i = 0, j = 1; j < pixels.length; j++) {
    if (!clear(pixels[i], pixels[j])) {
      i = j - 1;
      vertices.push(pixels[i]);
    }
  }
  vertices.push(pixels.at(-1)!, to);
  return vertices.filter(([x, y], i) => !i || x !== vertices[i - 1][0] || y !== vertices[i - 1][1])
    .map(([x, y], i) => `${i ? 'L' : 'M'} ${x} ${y}`).join(' ');
}
