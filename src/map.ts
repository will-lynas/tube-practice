import { ring, stationHalo } from './station-halo.ts';
import { atlas } from './atlas.ts';
import { trackWidth, viewBox as geographyBounds } from './geometry.ts';
import { stationGroup, type Point } from './map-group.ts';
import { codesFor, lines as networkLines, tubeLines } from './network.ts';
import { paddington, samePracticeAnswer as sameStation } from './practice.ts';
import { personalMap } from './personal-map.ts';
import { activeFrame, personalArtwork, personalWater } from './personal-render.ts';
import { drawThames } from './river.ts';
import { drawZones } from './zones.ts';

export interface MapView {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

export interface MapOptions {
  target?: string;
  guess?: string;
  graded?: boolean; // Name it also marks the target before grading.
  onPick?: (code: string) => void;
  onPreview?: () => void;
  view?: MapView;
  lines?: ReadonlySet<string>;
}

interface StopPoint extends Point { code: string }
const svgNS = 'http://www.w3.org/2000/svg';
const defaultLines = new Set(tubeLines);
const tubeColors = new Set(networkLines.filter(line => defaultLines.has(line.id)).map(line => line.color));
const riverLines = networkLines.filter(line => line.group === 'River');
const pierCodes = new Set(riverLines.flatMap(line => line.codes));
const paddingtonMate = (code: string) => code === paddington[0] ? paddington[1] : code === paddington[1] ? paddington[0] : undefined;

let mapId = 0;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const clientPoint = (event: PointerEvent): Point => ({ x: event.clientX, y: event.clientY });
const emphasisClearance = 1.28; // Space for the centre's keyline and the nearest station.
type MarkerKind = 'target' | 'guess' | 'selection' | 'preview';

function svgElement<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>) {
  const node = document.createElementNS(svgNS, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  return node;
}

type Atlas = ReturnType<typeof atlas>;
type SymbolKind = 'tick' | 'end' | 'ring' | 'pier';

function drawTracks(tracks: Atlas['tracks']) {
  const layer = svgElement('g', { class: 'county-map__tracks' });
  const context = svgElement('g', { class: 'county-map__context' });
  layer.append(context);
  const hollows = new Map<string, { rails: SVGGElement; insets: SVGGElement }>();
  for (const track of tracks) {
    const style = track.style ?? 'solid';
    const path = svgElement('path', {
      d: track.d, stroke: track.color, 'stroke-width': String(trackWidth), 'data-track-style': style,
      ...(track.muted ? { 'data-context': '' } : { 'data-line': track.line }),
    });
    path.style.setProperty('--tube-line', track.color);
    if (track.muted) context.append(path);
    else if (style === 'hollow') {
      let hollow = hollows.get(track.line);
      if (!hollow) {
        const group = svgElement('g', {});
        hollow = { rails: svgElement('g', {}), insets: svgElement('g', {}) };
        group.append(hollow.rails, hollow.insets);
        layer.append(group);
        hollows.set(track.line, hollow);
      }
      hollow.rails.append(path);
      hollow.insets.append(svgElement('path', { d: track.d, 'data-track-inset': '' }));
    } else layer.append(path);
  }
  return layer;
}

// Station complexes, not route edges. Separate station codes must remain
// individually selectable even when the map draws a connection between them.
const connections = [
  ['940GZZLUBNK', '940GZZLUMMT', 'linked'],
  ['940GZZLUPAC', '940GZZLUPAH', 'walk'],
  ['940GZZLUHSC', '940GZZLUHSD', 'walk'],
  ['940GZZLUERB', '940GZZLUERC', 'walk'],
] as const;

function drawConnections(stations: ReadonlyMap<string, Point>) {
  const layer = svgElement('g', { class: 'county-map__connections' });
  for (const [from, to, kind] of connections) {
    const a = stations.get(from), b = stations.get(to);
    if (!a || !b) continue;
    const d = `M${a.x} ${a.y} L${b.x} ${b.y}`;
    const attrs = { 'data-connection': kind, 'data-stations': `${from} ${to}` };
    if (kind === 'walk') layer.append(svgElement('path', { d, ...attrs }));
    else {
      const link = svgElement('g', attrs);
      link.append(svgElement('path', { d }), svgElement('path', { d, 'data-link-inset': '' }));
      layer.append(link);
    }
  }
  return layer;
}

// Project nearby stations onto the glyph's outward axis. A perpendicular mark
// can safely extend towards empty space without extending onto the next rail stop.
function stationClearance(shape: Point, angle: number, shapes: readonly Point[]) {
  const radians = angle * Math.PI / 180;
  const nx = Math.sin(radians), ny = -Math.cos(radians);
  let nearest = Infinity, above = Infinity, below = Infinity;
  for (const other of shapes) {
    if (shape === other) continue;
    const dx = other.x - shape.x, dy = other.y - shape.y;
    nearest = Math.min(nearest, Math.hypot(dx, dy));
    if (Math.abs(dx * ny - dy * nx) > 14) continue;
    const projected = dx * nx + dy * ny;
    if (projected > 0) above = Math.min(above, projected);
    if (projected < 0) below = Math.min(below, -projected);
  }
  return { nearest, above, below };
}

function makeStation(shape: Atlas['shapes'][number], symbols: Atlas['symbols'], shapes: Atlas['shapes']) {
  const symbol = symbols.get(shape.code);
  const kind: SymbolKind = symbol?.kind ?? (shape.interchange ? 'ring' : 'tick');
  const ring = kind === 'ring';
  const angle = symbol?.angle ?? 0;
  const span = ring ? Math.max(0, symbol?.span ?? 0) : 0;
  const { nearest, above, below } = stationClearance(shape, angle, shapes);
  const group = svgElement('g', { class: 'county-map__stop' });
  group.style.setProperty('--tube-line', symbol?.color ?? '#546674');
  if (symbol && !tubeColors.has(symbol.color)) group.setAttribute('data-surface', '');
  const circle = svgElement('circle', {
    cx: String(shape.x), cy: String(shape.y), r: String(ring ? 5 : 1.4),
    'data-code': shape.code, 'data-symbol': kind, class: 'county-map__station',
    ...(ring ? { 'data-interchange': 'true' } : {}),
    ...(span ? { 'data-capsule-centre': '' } : {}),
  });
  const glyph = svgElement('g', { class: 'county-map__station-glyph', transform: `translate(${shape.x} ${shape.y}) rotate(${kind === 'pier' ? 0 : angle})` });
  const tick = kind === 'tick' || kind === 'end' ? svgElement('line', { 'data-station-mark': kind, y2: '-8', y1: kind === 'end' ? '8' : '0' }) : undefined;
  const cap = span ? svgElement('line', { 'data-station-mark': 'capsule', y1: String(-span), y2: String(span) }) : undefined;
  const inset = span ? svgElement('line', { 'data-capsule-inset': '', y1: String(-span), y2: String(span) }) : undefined;
  const pier = kind === 'pier' ? svgElement('path', { 'data-station-mark': 'pier' }) : undefined;
  for (const part of [tick, cap, inset, pier]) if (part) glyph.append(part);
  if (glyph.childElementCount) group.append(glyph);
  group.append(circle);

  function size(pixels: number, density: number) {
    const limit = nearest * pixels * .44;
    // Keep the focus halo large while keeping the solid centre off a neighbour.
    group.style.setProperty('--tube-emphasis-radius', `${clamp(nearest * pixels - emphasisClearance, .7, 3.25) / pixels}px`);
    if (ring) {
      const edge = Math.min(limit * .6, clamp(trackWidth * pixels * .54, .82 + .6 * density, 2.2));
      const radius = Math.max(.25, Math.min(limit - edge / 2, clamp(trackWidth * pixels * 1.1, 1.35 + 2.25 * density, 6.35)));
      group.style.setProperty('--tube-radius', `${radius / pixels}px`);
      group.style.setProperty('--tube-ring-stroke', `${edge}px`);
      if (cap && inset) {
        const half = radius + edge / 2;
        const endAt = (available: number) => Math.max(0, Math.min(span, available * .56 - half / pixels));
        for (const line of [cap, inset]) {
          line.setAttribute('y1', String(-endAt(above)));
          line.setAttribute('y2', String(endAt(below)));
        }
        group.style.setProperty('--tube-capsule-outer', `${2 * half}px`);
        group.style.setProperty('--tube-capsule-inner', `${2 * radius - edge}px`);
        group.style.setProperty('--tube-core-radius', `${(radius - edge / 2) / pixels}px`);
      }
    } else {
      const radius = Math.max(.22, Math.min(limit, clamp(trackWidth * pixels * .38, .48, 1.55)));
      group.style.setProperty('--tube-radius', `${radius / pixels}px`);
      if (tick) {
        const len = clamp(trackWidth * pixels * 1.68, 2.3 + 3.2 * density, 11) / pixels;
        const reach = Math.min(len, (kind === 'end' ? Math.min(above, below) : above) * .55);
        tick.setAttribute('y2', String(-reach));
        if (kind === 'end') tick.setAttribute('y1', String(reach));
        const weight = Math.min(limit * 1.1, clamp(trackWidth * pixels * .78, .8 + 1.25 * density, 4));
        group.style.setProperty('--tube-tick-stroke', `${weight}px`);
      }
      if (pier) {
        const w = Math.min(limit * .79, clamp(trackWidth * pixels * .94, 1.5 + density * 2.2, 5.6)) / pixels;
        const h = w * .84;
        pier.setAttribute('d', `M${-w} 0H${-.45*w}V${-h}H${.45*w}V0H${w}L${.58*w} ${h}H${-.58*w}Z`);
        group.style.setProperty('--tube-pier-stroke', `${.8 + .55 * density}px`);
      }
    }
  }
  return { group, circle, size };
}

function makeMarker(kind: MarkerKind, showIcons = true) {
  const marker = svgElement('g', { 'data-marker': kind });
  const mark = svgElement('g', { class: 'county-map__mark' });
  mark.append(
    svgElement('path', { class: 'county-map__keyline' }),
    svgElement('path', { class: 'county-map__outline' }),
  );
  if (showIcons && (kind === 'target' || kind === 'guess')) {
    const icon = svgElement('g', { class: 'county-map__icon' });
    icon.append(
      svgElement('path', kind === 'target'
        ? { d: 'M -3 0.1 L -1 2.2 L 3.2 -2.2', 'data-glyph': 'check' }
        : { d: 'M -2.5 -2.5 L 2.5 2.5 M 2.5 -2.5 L -2.5 2.5', 'data-glyph': 'cross' }),
    );
    mark.append(icon);
  }
  marker.append(mark);
  return marker;
}

export function createMap(options: MapOptions) {
  const lines = options.lines ?? defaultLines;
  const personal = personalMap();
  const schematic = personal ? undefined : atlas(lines);
  const active = personal ? codesFor(lines) : undefined;
  const personalAnchors = personal ? Object.entries(personal.stops).flatMap(([code, anchors]) =>
    pierCodes.has(code) && !active?.has(code) ? [] : anchors.map(([x, y], i) => ({ code, x, y, primary: i === 0 }))) : [];
  // Keep the original anchor IDs. Use the other Paddington code only when its
  // own line is out of scope, so a tap still selects an active practice code.
  function eligibleCode(code: string) {
    if (!active || active.has(code)) return code;
    const mate = paddingtonMate(code);
    if (mate && active.has(mate)) return mate;
  }
  const activeAnchors = personalAnchors.filter(anchor => eligibleCode(anchor.code));
  const anchorsByCode = new Map<string, StopPoint[]>();
  for (const anchor of activeAnchors) {
    const key = paddingtonMate(anchor.code) ? paddington[0] : anchor.code;
    const siblings = anchorsByCode.get(key);
    if (siblings) siblings.push(anchor);
    else anchorsByCode.set(key, [anchor]);
  }
  const groups = new Map<string, ReturnType<typeof stationGroup>>();
  function groupFor(code: string) {
    const key = paddingtonMate(code) ? paddington[0] : code;
    const schematicPair = pairedPaddington && key === paddington[0];
    const anchors = schematicPair ? paddington.map(code => stations.get(code)!) : anchorsByCode.get(key);
    if (!anchors || anchors.length < 2) return;
    if (!groups.has(key)) {
      const neighbours = (schematicPair ? shapes : personalAnchors).filter(other => !sameStation(code, other.code));
      groups.set(key, stationGroup(anchors, neighbours, schematicPair ? [11, 14] : undefined));
    }
    return groups.get(key);
  }
  const personalStops = activeAnchors.filter(anchor => anchor.primary && active?.has(anchor.code));
  const shapes = schematic?.shapes ?? personalStops;
  const viewBox = personal ? tubeLines.every(line => lines.has(line)) ? personal.viewBox : activeFrame(personal.viewBox, activeAnchors)
    : schematic!.viewBox;
  const [minX, minY, width, height] = viewBox;
  const [paperX, paperY, paperW, paperH] = personal?.viewBox ?? viewBox;
  const localFocus = Boolean(personal) || (!tubeLines.some(line => lines.has(line)) && schematic?.tracks.some(track => !track.muted));
  const center: Point = { x: minX + width / 2, y: minY + height / 2 };
  const wholeMap: MapView = { ...center, scale: 1 };
  const stations = new Map(shapes.map(shape => [shape.code, shape]));
  const pairedPaddington = !personal && paddington.every(code => stations.has(code));
  function stationFor(code: string) {
    const direct = stations.get(code), mate = paddingtonMate(code);
    return direct ?? (mate ? stations.get(mate) : undefined);
  }
  // Sweep north to south instead of giving away names through alphabetical order.
  const order = [...shapes].sort((a, b) => a.y - b.y || a.x - b.x);
  const element = document.createElement('div');
  element.className = 'county-map';
  if (personal) element.classList.add('county-map--personal');
  const svg = svgElement('svg', {
    viewBox: viewBox.join(' '), preserveAspectRatio: 'xMidYMid meet',
    role: 'group', 'aria-label': 'Tube map', tabindex: '0',
    ...(personal ? { 'data-personal-map': '' } : {}),
  });
  const defs = svgElement('defs', {});
  const id = ++mapId;
  function clipTo(layer: SVGGElement, name: string, [x, y, w, h]: Atlas['viewBox']) {
    const clipId = `tube-map-${id}-${name}`;
    const clip = svgElement('clipPath', { id: clipId });
    clip.append(svgElement('rect', { x: String(x), y: String(y), width: String(w), height: String(h) }));
    defs.append(clip);
    layer.setAttribute('clip-path', `url(#${clipId})`);
  }
  const frame = svgElement('g', {});
  // SVG overflow clips to the element, not the letterboxed viewBox. A fixed
  // clip keeps muted tracks and river paint out of the gutters of local views.
  if (localFocus) clipTo(frame, 'frame', viewBox);
  const frameClip = frame.getAttribute('clip-path');
  const world = svgElement('g', { class: 'county-map__world', 'aria-hidden': 'true' });
  world.style.setProperty('--tube-rail-width', `${trackWidth}px`);
  const geography = svgElement('g', {});
  clipTo(geography, 'geography', personal?.viewBox ?? geographyBounds);
  world.append(geography);
  const highlightLayer = svgElement('g', { class: 'county-map__highlights' });
  const stationLayer = svgElement('g', { class: 'county-map__stations' });
  const dots = new Map<string, SVGCircleElement>();
  const marks: ReturnType<typeof makeStation>[] = [];
  if (personal) {
    geography.append(personalArtwork(personal, svgElement), personalWater(personal, svgElement,
      riverLines.filter(({ id }) => lines.has(id)), personalStops.filter(({ code }) => pierCodes.has(code))), stationLayer);
    world.append(highlightLayer);
    for (const { code, x, y } of personalStops) {
      const circle = svgElement('circle', { 'data-code': code, cx: String(x), cy: String(y), r: '1', fill: 'none' });
      dots.set(code, circle);
      stationLayer.append(circle);
    }
  } else if (schematic) {
    const bands = svgElement('g', {});
    geography.append(bands);
    drawThames(geography);
    world.append(drawTracks(schematic.tracks), drawConnections(stations), stationLayer, highlightLayer);
    drawZones(bands, world);
    for (const shape of schematic.shapes) {
      const mark = makeStation(shape, schematic.symbols, schematic.shapes);
      if (pairedPaddington && paddingtonMate(shape.code)) mark.circle.setAttribute('data-group-anchor', '');
      marks.push(mark);
      dots.set(shape.code, mark.circle);
      stationLayer.append(mark.group);
    }
  }
  const target = options.target ? stationFor(options.target) : undefined;
  const guess = options.guess && (!options.target || !sameStation(options.guess, options.target)) ? stationFor(options.guess) : undefined;
  const groupedFeedback = Boolean(target && groupFor(target.code) || guess && groupFor(guess.code));
  const targetClearance = target ? stationClearance(target, 0, personal
    ? personalAnchors.filter(anchor => anchor.code !== target.code) : shapes).nearest : Infinity;
  for (const [kind, shape] of [['guess', guess], ['target', target]] as const) {
    if (!shape) continue;
    dots.get(shape.code)?.setAttribute(`data-${kind}`, 'true');
    showHighlight(makeMarker(kind, !personal && !groupFor(shape.code)), shape);
  }
  const shade = options.graded && target ? svgElement('path', {
    class: 'county-map__answer-shade', 'fill-rule': 'evenodd', 'aria-hidden': 'true',
  }) : undefined;
  frame.append(world);
  svg.append(defs, frame);
  if (shade) svg.append(shade);
  element.append(svg);

  let view = wholeMap;
  let basePixels = 0;
  let surfaceWidth = 0, surfaceHeight = 0;
  let viewportWidth = width, viewportHeight = height;
  let labelBounds: { label: SVGTextElement; left: number; top: number; right: number; bottom: number }[] | undefined;
  let sizedAt = 0;
  let sizedDensity = -1;
  // Keep the largest view useful on both a phone and a wide desktop;
  // there is no advantage in turning a single track into a solid band.
  const zoomLimit = () => basePixels ? clamp(24 / (basePixels * trackWidth), 1.65, 32) : 16;
  function sizeMarkers() {
    const pixels = basePixels * view.scale;
    if (!pixels) return;
    const density = clamp((basePixels * width - 360) / 490, 0, 1);
    if (pixels === sizedAt && density === sizedDensity) return;
    sizedAt = pixels;
    sizedDensity = density;
    world.style.setProperty('--tube-glyph-scale', String(1 / pixels));
    if (personal || pairedPaddington) {
      world.style.setProperty('--tube-group-keyline', `${Math.min(4.5, 3 * pixels)}px`);
      world.style.setProperty('--tube-group-outline', `${Math.min(2.5, 2.2 * pixels)}px`);
    }
    world.style.setProperty('--tube-rail-width', `${Math.max(trackWidth, (1 + density * 1.95) / pixels)}px`);
    world.style.setProperty('--tube-walk-step', `${clamp(7 * pixels, 1.8, 4.2)}px`);
    world.style.setProperty('--tube-result-radius', `${5.6 / pixels}px`);
    for (const mark of marks) mark.size(pixels, density);
  }
  function setView(next: MapView) {
    // At fit, keep the chosen bounds; at zoom, use the whole gesture surface.
    if (personal && frameClip && (view.scale === 1) !== (next.scale === 1)) {
      if (next.scale === 1) frame.setAttribute('clip-path', frameClip);
      else frame.removeAttribute('clip-path');
    }
    view = next;
    world.setAttribute('transform', `translate(${center.x} ${center.y}) scale(${view.scale}) translate(${-view.x} ${-view.y})`);
    sizeMarkers();
    frameLabels();
    layoutShade();
    updateControls();
  }

  function layoutShade() {
    if (!shade || !target || !basePixels) return;
    const bounds = groupFor(target.code)?.bounds;
    const x = bounds ? (bounds.left + bounds.right) / 2 : target.x;
    const y = bounds ? (bounds.top + bounds.bottom) / 2 : target.y;
    const cx = center.x + (x - view.x) * view.scale, cy = center.y + (y - view.y) * view.scale;
    // Keep the opening at 50 CSS px through zoom. Only a group whose full
    // contour won't fit needs a larger circle (including stroke and breathing room).
    const groupRadius = bounds ? Math.hypot(bounds.right - bounds.left, bounds.bottom - bounds.top) * view.scale / 2 : 0;
    const r = Math.max(50 / basePixels, groupRadius + 6 / basePixels);
    const halfW = surfaceWidth / (2 * basePixels), halfH = surfaceHeight / (2 * basePixels);
    const left = center.x - halfW, right = center.x + halfW;
    const top = center.y - halfH, bottom = center.y + halfH;
    shade.setAttribute('d', `M ${left} ${top} H ${right} V ${bottom} H ${left} Z ` +
      `M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0 Z`);
  }

  function frameLabels() {
    if (personal || !basePixels) return;
    if (!labelBounds) {
      const matrix = world.getScreenCTM();
      if (!matrix) return;
      const inverse = matrix.inverse();
      labelBounds = Array.from(geography.querySelectorAll('text'), label => {
        const bounds = label.getBoundingClientRect();
        const first = new DOMPoint(bounds.left, bounds.top).matrixTransform(inverse);
        const last = new DOMPoint(bounds.right, bounds.bottom).matrixTransform(inverse);
        return { label, left: first.x, top: first.y, right: last.x, bottom: last.y };
      });
    }
    const w = viewportWidth / (2 * view.scale), h = viewportHeight / (2 * view.scale);
    const [x, y, width, height] = geographyBounds;
    const left = Math.max(x, view.x - w), top = Math.max(y, view.y - h);
    const right = Math.min(x + width, view.x + w), bottom = Math.min(y + height, view.y + h);
    for (const bounds of labelBounds) {
      const fits = bounds.left >= left && bounds.top >= top && bounds.right <= right && bounds.bottom <= bottom;
      bounds.label.style.visibility = fits ? '' : 'hidden';
    }
  }

  // Preserve the player's camera when the cues fit. Otherwise reframe both
  // answers, or separate close neighbours enough to read their distinct marks.
  const pointBounds = (point: StopPoint) => groupFor(point.code)?.bounds ??
    { left: point.x, right: point.x, top: point.y, bottom: point.y };
  const fixedFrame = () => Boolean(frameClip && (!personal || view.scale === 1));
  function fitsBounds({ left, right, top, bottom }: ReturnType<typeof pointBounds>, edge: number) {
    const pixels = basePixels * view.scale;
    const w = (fixedFrame() ? width : viewportWidth) * basePixels;
    const h = (fixedFrame() ? height : viewportHeight) * basePixels;
    return Math.max(view.x - left, right - view.x) * pixels <= w / 2 - edge &&
      Math.max(view.y - top, bottom - view.y) * pixels <= h / 2 - edge;
  }
  function fitGroups(first: StopPoint, second = first, minPixels = 0, edge = 6, reframe = false) {
    if (!basePixels) return;
    const a = pointBounds(first), b = pointBounds(second);
    const left = Math.min(a.left, b.left), right = Math.max(a.right, b.right);
    const top = Math.min(a.top, b.top), bottom = Math.max(a.bottom, b.bottom);
    const legibleAt = minPixels / basePixels;
    if (!reframe && view.scale >= legibleAt && fitsBounds({ left, right, top, bottom }, edge)) return;
    const fitAt = Math.min((viewportWidth - 2 * edge / basePixels) / Math.max(right - left, 1),
      (viewportHeight - 2 * edge / basePixels) / Math.max(bottom - top, 1));
    const scale = clamp(Math.min(Math.max(view.scale, legibleAt, 1.15), fitAt), 1, zoomLimit());
    setView(scale === 1 ? wholeMap : { x: (left + right) / 2, y: (top + bottom) / 2, scale });
  }
  let checkFeedback = Boolean(target);
  function fitFeedback(reframe = false) {
    if ((!checkFeedback && !reframe) || !target || !svg.isConnected || !basePixels) return;
    checkFeedback = false;
    if (groupedFeedback) {
      const clearance = groupFor(target.code)?.clearance ?? targetClearance;
      return fitGroups(target, guess, Math.max(personal ? 1.2 : .8, 15 / clearance), 15, reframe);
    }
    const edge = 15;
    const other = guess ?? target;
    const spanX = Math.abs(target.x - other.x), spanY = Math.abs(target.y - other.y);
    // Document marks don't grow like the schematic's dots. Keep a six-point
    // interchange legible and nearby stations outside the ten-pixel halo.
    const targetAt = personal ? Math.max(1.2, 15 / targetClearance) / basePixels
      : (3.02 + emphasisClearance) / (basePixels * targetClearance);
    // A zoomed personal map can use the gutters, but a local schematic
    // keeps its frame clip even when zoomed.
    const fittedRecall = personal && !shade && view.scale === 1;
    const fitWidth = (fittedRecall ? width : viewportWidth) * basePixels;
    const fitHeight = (fittedRecall ? height : viewportHeight) * basePixels;
    const fitAt = Math.min((fitWidth - 4 * edge) / Math.max(spanX, 1), (fitHeight - 4 * edge) / Math.max(spanY, 1)) / basePixels;
    const separateAt = guess ? Math.max(30 / (basePixels * Math.max(Math.hypot(spanX, spanY), 1)),
      shade && personal ? Math.min(fitAt, targetAt) : 0) : targetAt;
    if (!reframe && view.scale >= separateAt && fitsBounds(pointBounds(target), edge) && fitsBounds(pointBounds(other), edge)) return;
    const scale = clamp(Math.min(Math.max(view.scale, separateAt, 1.15), fitAt), 1, zoomLimit());
    setView(scale === 1 ? wholeMap : { ...midpoint(target, other), scale });
  }
  const feedbackInFrame = () => Boolean(shade && target && fitsBounds(pointBounds(target), 12) &&
    (!guess || fitsBounds(pointBounds(guess), 12)));
  let mounted = false;
  const observer = new ResizeObserver(([entry]) => {
    if (!svg.isConnected) {
      if (mounted) observer.disconnect();
      return;
    }
    const wasFramed = feedbackInFrame();
    mounted = true;
    ({ width: surfaceWidth, height: surfaceHeight } = entry.contentRect);
    basePixels = Math.min(surfaceWidth / width, surfaceHeight / height);
    if (!basePixels) return;
    if (!localFocus || personal) {
      viewportWidth = entry.contentRect.width / basePixels;
      viewportHeight = entry.contentRect.height / basePixels;
    }
    if (view.scale > zoomLimit()) transformView(zoomLimit());
    else { sizeMarkers(); frameLabels(); layoutShade(); updateControls(); }
    // On resize, retain previously visible feedback; never fight a user's pan.
    fitFeedback(wasFramed && !feedbackInFrame());
  });
  observer.observe(svg);

  function toViewport(point: Point) {
    const matrix = svg.getScreenCTM();
    return matrix ? new DOMPoint(point.x, point.y).matrixTransform(matrix.inverse()) : null;
  }
  function transformView(requestedScale: number, previous = center, destination = previous, base = view) {
    const scale = clamp(requestedScale, 1, zoomLimit());
    if (scale === 1) {
      setView(wholeMap);
      return;
    }
    setView({
      scale,
      x: clamp(base.x + (previous.x - center.x) / base.scale - (destination.x - center.x) / scale, paperX, paperX + paperW),
      y: clamp(base.y + (previous.y - center.y) / base.scale - (destination.y - center.y) / scale, paperY, paperY + paperH),
    });
  }

  svg.addEventListener('wheel', event => {
    if (event.deltaY === 0) return;
    event.preventDefault();
    if (pointers.size) markGesture();
    const point = toViewport({ x: event.clientX, y: event.clientY });
    if (!point) return;
    const units = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
      : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? svg.clientHeight : 1;
    transformView(view.scale * Math.exp(-event.deltaY * units * (event.ctrlKey ? 0.008 : 0.0025)), point);
  }, { passive: false });

  const zoomStep = 1.65;
  const zoomIn = () => transformView(view.scale * zoomStep);
  const zoomOut = () => transformView(view.scale / zoomStep);
  const reset = () => setView(wholeMap);
  const onPick = options.onPick;
  const zoomHelp = 'Plus and minus zoom; zero resets the view.';
  const pickHelp = options.onPreview ? 'Arrow keys preview stations; Enter selects, then Enter confirms. Escape clears.'
    : 'Arrow keys preview stations; Enter selects.';
  svg.setAttribute('aria-description', onPick ? `${pickHelp} ${zoomHelp}` : zoomHelp);
  const preview = makeMarker('preview');
  const selection = makeMarker('selection');
  function showHighlight(highlight: SVGGElement, shape: StopPoint, origin = shape) {
    const group = groupFor(shape.code);
    highlight.toggleAttribute('data-group', Boolean(group));
    const fixed = !group && (!personal || pierCodes.has(shape.code));
    highlight.toggleAttribute('data-contour', !fixed);
    const d = group ? group.path(origin) : personal && !fixed ? stationHalo(personal, shape, personalAnchors) : ring(10);
    for (const path of highlight.querySelectorAll('.county-map__keyline, .county-map__outline')) path.setAttribute('d', d);
    highlight.setAttribute('transform', `translate(${origin.x} ${origin.y})`);
    highlightLayer.append(highlight);
  }
  let selected: string | undefined;
  let pointerPick: StopPoint | undefined;
  function setSelection(code?: string) {
    if (selected) dots.get(selected)?.removeAttribute('data-selected');
    const shape = code ? stationFor(code) : undefined;
    selected = shape?.code;
    if (!shape) return selection.remove();
    dots.get(shape.code)?.setAttribute('data-selected', 'true');
    clearPreview();
    showHighlight(selection, shape, pointerPick?.code === code ? pointerPick : shape);
    if (groupFor(shape.code)) fitGroups(shape);
  }
  let index = -1;
  function clearPreview() {
    index = -1;
    preview.remove();
  }
  svg.addEventListener('blur', clearPreview);
  svg.addEventListener('pointerdown', clearPreview);
  svg.addEventListener('wheel', clearPreview, { passive: true });
  svg.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.ctrlKey || event.metaKey || event.altKey) return;
    switch (event.key) {
      case 'ArrowRight': case 'ArrowDown': case 'ArrowLeft': case 'ArrowUp': {
        if (!onPick || !order.length) return;
        const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
        if (index < 0 && step < 0) index = 0;
        index = (index + step + order.length) % order.length;
        const shape = order[index];
        options.onPreview?.();
        showHighlight(preview, shape);
        if (groupFor(shape.code)) {
          fitGroups(shape);
          event.preventDefault();
          return;
        }
        break;
      }
      case 'Enter':
        if (!onPick || index < 0 || event.shiftKey) return;
        event.preventDefault();
        if (!event.repeat) onPick(order[index].code);
        return;
      case 'Escape':
        if (index < 0 || event.shiftKey) return;
        event.preventDefault();
        clearPreview();
        return;
      case '+': case '=': zoomIn(); break;
      case '-': zoomOut(); break;
      case '0': reset(); break;
      default: return;
    }
    event.preventDefault();
    if (index >= 0 && view.scale > 1) {
      const shape = order[index];
      if (!groupFor(shape.code)) setView({ x: shape.x, y: shape.y, scale: view.scale });
    }
  });

  const controls = document.createElement('div');
  controls.className = 'county-map__controls';
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', 'Map zoom');
  function addControl(label: string, glyph: string, action: () => void) {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', label);
    button.title = label;
    button.textContent = glyph;
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-disabled') !== 'true') action();
    });
    controls.append(button);
    return button;
  }
  const closer = addControl('Zoom in', '+', zoomIn);
  const farther = addControl('Zoom out', '−', zoomOut);
  const overview = addControl('Reset map view', '↺', reset);
  overview.className = 'county-map__reset';
  function updateControls() {
    const atOverview = String(view.scale === 1);
    closer.setAttribute('aria-disabled', String(view.scale >= zoomLimit()));
    farther.setAttribute('aria-disabled', atOverview);
    overview.setAttribute('aria-disabled', atOverview);
  }
  element.append(controls);
  const initial = options.view;
  setView(initial && initial.scale > 1 ? {
    scale: clamp(initial.scale, 1, zoomLimit()),
    x: clamp(initial.x, paperX, paperX + paperW),
    y: clamp(initial.y, paperY, paperY + paperH),
  } : wholeMap);

  if (onPick) element.classList.add('county-map--interactive');
  const hitPoints = personal ? personalAnchors : shapes;
  function anchorAt(point: Point, pointerType: string) {
    if (!svg.contains(svg.ownerDocument.elementFromPoint(point.x, point.y))) return;
    if (localFocus && (!personal || view.scale === 1)) {
      const at = toViewport(point);
      if (!at || at.x < minX || at.x > minX + width || at.y < minY || at.y > minY + height) return;
    }
    const matrix = world.getScreenCTM();
    if (!matrix) return;
    const pixels = Math.hypot(matrix.a, matrix.b);
    if (!pixels) return;
    const local = new DOMPoint(point.x, point.y).matrixTransform(matrix.inverse());
    if (personal && (local.x < paperX || local.x > paperX + paperW || local.y < paperY || local.y > paperY + paperH)) return;
    // Use CSS pixels and resolve the nearest centre, independent of z-order
    // or the larger radius of an interchange station.
    const radius = (pointerType === 'mouse' ? 9 : 15) / pixels;
    let best = radius * radius;
    let anchor: StopPoint | undefined;
    let ambiguous = false;
    for (const shape of hitPoints) {
      const squared = (shape.x - local.x) ** 2 + (shape.y - local.y) ** 2;
      if (squared < best || (!personal && squared === best && anchor && shape.code < anchor.code)) {
        best = squared;
        anchor = shape;
        ambiguous = false;
      } else if (personal && squared === best && anchor && shape.code !== anchor.code) ambiguous = true;
    }
    // Include inactive rail marks in the distance comparison: clicking one
    // must not select a different nearby active station.
    if (!anchor || ambiguous) return;
    const code = eligibleCode(anchor.code);
    return code === anchor.code ? anchor : code ? { ...anchor, code } : undefined;
  }
  const pointers = new Map<number, { start: Point; last: Point; code: string | undefined }>();
  let moved = false;
  const dragThreshold = 5; // CSS pixels, independent of zoom and display density.

  // Moves arrive one finger at a time. Never use an intermediate clamped view as the next baseline.
  function pinchBaseline() {
    const [a, b] = pointers.values();
    if (!a || !b) return;
    return { a, b, view, origin: toViewport(midpoint(a.last, b.last)), span: Math.max(distance(a.last, b.last), 1) };
  }
  let pinch: ReturnType<typeof pinchBaseline>;
  function markGesture() {
    moved = true;
    element.classList.add('county-map--gesturing');
  }
  svg.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    // Keep compatibility mouse events from moving focus after a touch pick.
    if (event.pointerType === 'touch') event.preventDefault();
    const point = clientPoint(event);
    if (pointers.size === 0) moved = false;
    else markGesture();
    pointers.set(event.pointerId, { start: point, last: point, code: onPick ? anchorAt(point, event.pointerType)?.code : undefined });
    pinch = pinchBaseline();
    svg.setPointerCapture(event.pointerId);
  });
  svg.addEventListener('pointermove', event => {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) {
      if (personal && onPick && event.pointerType === 'mouse') {
        element.classList.toggle('county-map--over-anchor', Boolean(anchorAt(clientPoint(event), 'mouse')));
      }
      return;
    }
    const next = clientPoint(event);
    const last = pointer.last;
    pointer.last = next;
    if (pinch) {
      const { a, b, origin, span, view: base } = pinch;
      const destination = toViewport(midpoint(a.last, b.last));
      if (origin && destination) transformView(base.scale * distance(a.last, b.last) / span, origin, destination, base);
    } else if (moved || distance(pointer.start, next) >= dragThreshold) {
      const previous = toViewport(moved ? last : pointer.start);
      const destination = toViewport(next);
      markGesture();
      if (previous && destination) transformView(view.scale, previous, destination);
    }
  });

  function forgetPointer(event: PointerEvent) {
    if (!pointers.delete(event.pointerId)) return;
    pinch = pinchBaseline();
    if (pointers.size === 0) element.classList.remove('county-map--gesturing');
  }
  svg.addEventListener('pointercancel', forgetPointer);
  svg.addEventListener('lostpointercapture', forgetPointer);
  svg.addEventListener('pointerup', event => {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) return;
    forgetPointer(event);
    const point = clientPoint(event);
    // Capture retargets the browser's subsequent click; pick once from the physical release instead.
    if (event.button !== 0 || moved || !pointer.code || distance(pointer.start, point) >= dragThreshold) return;
    const anchor = anchorAt(point, event.pointerType);
    if (!anchor || pointer.code !== anchor.code) return;
    pointerPick = personal ? anchor : undefined;
    try { onPick?.(anchor.code); }
    finally { pointerPick = undefined; }
  });

  return { element, svg, setSelection, getView() { fitFeedback(); return { ...view }; } };
}
