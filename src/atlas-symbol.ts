import { delta, dot, normal } from './atlas-path.ts';
import type { Point } from './atlas-path.ts';
import type { AtlasSymbol } from './atlas.ts';

export interface Incidence {
  readonly neighbor?: string;
  readonly line: string;
  readonly at: Point;
  readonly tangent: Point;
}

const parallel = (a: Point, b: Point) => Math.abs(dot(a, b)) > .96;

export function stationSymbol(
  center: Point, visible: readonly Incidence[], active: readonly Incidence[],
  tube: ReadonlySet<string>, color: (line: string) => string, isRiver: (line: string) => boolean,
): AtlasSymbol {
  const neighbors = new Map<string, Set<string | undefined>>();
  for (const {line, neighbor} of visible) {
    const stops = neighbors.get(line) ?? new Set();
    stops.add(neighbor);
    neighbors.set(line, stops);
  }
  const groups = [...neighbors.values()];
  const sharedTubeStop = visible.every(({line}) => tube.has(line)) && groups.every(stops =>
    stops.size === groups[0].size && [...stops].every(code => groups[0].has(code)));
  const kind = visible.every(({line}) => isRiver(line)) ? 'pier'
    : groups.length > 1 && !sharedTubeStop ? 'ring'
    : groups[0].size === 1 ? 'end' : 'tick';

  // Use one real tangent rather than an average that points across the rails.
  // For a pill, prefer the tangent of an actual spread of parallel lanes.
  const offsets = (direction: Point, incidents: readonly Incidence[]) => incidents
    .filter(edge => parallel(direction, edge.tangent))
    .map(edge => dot(delta(center, edge.at), normal(direction)));
  const candidates = kind === 'ring' ? visible : active;
  const score = (edge: Incidence) => {
    const positions = offsets(edge.tangent, candidates);
    const spread = Math.max(0, ...positions) - Math.min(0, ...positions);
    return positions.length + (kind === 'ring' ? spread : spread / 12);
  };
  const preferred = candidates.reduce((best, edge) => score(edge) > score(best) ? edge : best);
  const axis = preferred.tangent;
  const positions = offsets(axis, visible);
  const span = Math.max(0, ...positions.map(Math.abs));

  // A positive y-normal points locally down in SVG. Flip half a turn to put
  // the ordinary outward tick on its selected rail's side of the centre.
  const aligned = active.filter(edge => parallel(axis, edge.tangent));
  const lane = aligned.reduce((best, edge) => {
    const lateral = (e: Incidence) => Math.abs(dot(delta(center, e.at), normal(axis)));
    return lateral(edge) > lateral(best) + .1 ? edge : best;
  }, aligned[0] ?? active[0]);
  const side = dot(delta(center, lane.at), normal(axis));
  const sign = side > .1 ? -1 : 1;
  const angle = Math.atan2(sign * axis[1], sign * axis[0]) * 180 / Math.PI;
  return {angle, color: kind === 'ring' ? '#000000' : color(lane.line), kind,
    ...(kind === 'ring' && span >= 1 ? {span} : {})};
}
