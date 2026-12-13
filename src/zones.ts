import { stationPoints } from './layout-stations.ts';
import { fareZones } from './network.ts';
import { points as east } from './east.ts';
import { points as north } from './north.ts';
import { points as south } from './south.ts';
import { points as west } from './west.ts';
import { points as river } from './river.ts';
import { readRail } from './atlas-path.ts';
import { fitZoneBands } from './zone-geometry.ts';
import type { ZoneObstacle } from './zone-geometry.ts';
import type { ZonePoint } from './zone-guides.ts';

const ns = 'http://www.w3.org/2000/svg';
const styles = `
.tube-fare-bands { --band-paper: #fff; --band-grey: #e8ebee; --band-outside: #f3f5f6; --band-number: #77818a; }
@media (prefers-color-scheme: dark) {
  .tube-fare-bands { --band-paper: #202732; --band-grey: #303943; --band-outside: #181e28; --band-number: #98a3b0; }
}
.tube-fare-bands > rect { fill: var(--band-outside); }
.tube-fare-bands > path { fill: var(--band-paper); }
.tube-fare-bands > .shaded { fill: var(--band-grey); }
.tube-fare-bands > text { fill: var(--band-number); font: 600 38px system-ui, sans-serif; text-anchor: middle; dominant-baseline: central; }
`;

const tubeCode = (suffix: string) => suffix === 'SUST' ? '940GZZBPSUST' :
  suffix === 'UGST' ? '940GZZNEUGST' : `940GZZLU${suffix}`;

// Blank zones on tram, cable-car and river points are not geographic holes.
// This short list is just the separately charged rail reaches shown as context.
const outsideFare = new Set([
  '910GRDNGSTN', '910GTWYFORD', '910GMDNHEAD', '910GTAPLOW', '910GBNHAM',
  '910GSLOUGH', '910GLANGLEY', '910GIVER', '910GSHENFLD', '910GWATFJDC',
]);

let appearance: ReturnType<typeof makeAppearance> | undefined;
function makeAppearance() {
  const anchors = [...Object.entries(stationPoints).map(([suffix, point]) => [tubeCode(suffix), point] as const),
    ...[east, north, south, west, river].flatMap(points => Object.entries(points))]
    .map(([code, point]) => ({ point, fare: fareZones[code] ?? '', outside: outsideFare.has(code) }));
  const { boundaries, placeLabels } = fitZoneBands(anchors);
  return { paths: boundaries.map(loops => loops.map(poly => `M${poly.join('L')}Z`).join('')), placeLabels };
}

let lastLabels: { signature: string; positions: ZonePoint[][] } | undefined;
function labelsFor(world: SVGGElement, placeLabels: ReturnType<typeof makeAppearance>['placeLabels']): ZonePoint[][] {
  const routes = new Set([...world.querySelectorAll('path[data-track-style], .county-map__connections path')]
    .map(path => path.getAttribute('d')).filter((d): d is string => !!d));
  const water = world.querySelector<SVGPathElement>('path[data-river="thames"]');
  const signature = [...routes].sort().join('|') + '|' + (water?.getAttribute('d') ?? '');
  if (lastLabels?.signature === signature) return lastLabels.positions;
  const obstacles: ZoneObstacle[] = [];
  function avoid(points: readonly ZonePoint[], clearance: number) {
    for (let i = 1; i < points.length; i++) obstacles.push({ a: points[i - 1], b: points[i], clearance });
  }
  // Use the rendered lanes (including muted Tube context), not straight
  // chords between stations or a second call to the atlas router.
  for (const d of routes) avoid(readRail(d).vertices, 27);
  if (water) {
    const length = water.getTotalLength(), samples = Math.ceil(length / 16);
    avoid(Array.from({ length: samples + 1 }, (_, i): ZonePoint => {
      const { x, y } = water.getPointAtLength(i * length / samples);
      return [x, y];
    }), 43);
  }
  const positions = placeLabels(obstacles);
  lastLabels = { signature, positions };
  return positions;
}

export function drawZones(world: SVGGElement, scene?: SVGGElement): void {
  const { paths, placeLabels } = appearance ??= makeAppearance();
  const doc = world.ownerDocument;
  const layer = doc.createElementNS(ns, 'g');
  layer.setAttribute('class', 'tube-fare-bands');
  layer.setAttribute('aria-hidden', 'true');
  layer.setAttribute('pointer-events', 'none');

  const css = doc.createElementNS(ns, 'style');
  css.textContent = styles;
  layer.append(css);

  const base = doc.createElementNS(ns, 'rect');
  base.setAttribute('width', '2200');
  base.setAttribute('height', '1500');
  layer.append(base);

  for (let i = paths.length - 1; i >= 0; i--) {
    const path = doc.createElementNS(ns, 'path');
    path.setAttribute('d', paths[i]);
    path.setAttribute('fill-rule', 'evenodd');
    path.setAttribute('data-zone', String(i + 1));
    if (i % 2 === 1) path.setAttribute('class', 'shaded');
    layer.append(path);
  }
  world.append(layer);
  // The geography slot is below the water and tracks in paint order, but
  // those layers already exist when placing the numerals in a complete map.
  const labels = scene ? labelsFor(scene, placeLabels) : placeLabels([]);
  for (const [i, points] of labels.entries()) {
    for (const [x, y] of points) {
      const label = doc.createElementNS(ns, 'text');
      label.setAttribute('x', String(x));
      label.setAttribute('y', String(y));
      label.setAttribute('data-geography', 'zone');
      label.textContent = String(i + 1);
      layer.append(label);
    }
  }
}
