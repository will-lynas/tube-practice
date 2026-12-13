import type { Point } from './map-group.ts';

const ns = 'http://www.w3.org/2000/svg';
function draw<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>) {
  const node = document.createElementNS(ns, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}

interface Bounds { left: number; top: number; right: number; bottom: number }
const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), max);
const overlap = (a: Bounds, b: Bounds) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
const pad = ({ left, top, right, bottom }: Bounds, n: number): Bounds => ({ left: left - n, top: top - n, right: right + n, bottom: bottom + n });

function project(box: DOMRect, matrix: DOMMatrix): Bounds {
  // SVG getBBox() may return a legacy SVGRect with only x/y/width/height.
  const a = new DOMPoint(box.x, box.y).matrixTransform(matrix);
  const b = new DOMPoint(box.x + box.width, box.y + box.height).matrixTransform(matrix);
  return { left: a.x, top: a.y, right: b.x, bottom: b.y };
}

function labelPosition(target: Bounds, avoid: Bounds | undefined, width: number, height: number, w: number, h: number, anchor: Point) {
  const edge = 6, gap = 10;
  const left = clamp(anchor.x - w / 2, edge, width - w - edge);
  const top = clamp(anchor.y - h / 2, edge, height - h - edge);
  const candidates = [
    { x: left, y: target.bottom + gap }, { x: left, y: target.top - gap - h },
    { x: target.right + gap, y: top }, { x: target.left - gap - w, y: top },
  ];
  const boxAt = ({ x, y }: Point): Bounds => ({ left: x, top: y, right: x + w, bottom: y + h });
  const within = ({ x, y }: Point) => x >= edge && y >= edge && x + w <= width - edge && y + h <= height - edge;
  // The label may lean into a gutter, but never cover the target contour.
  // Prefer below/above to avoid covering the next stop on a horizontal track.
  // If the centred label covers the guess, look on the other sides first,
  // then slide along an edge just far enough to clear the guess.
  if (avoid) {
    for (const x of [avoid.left - w, avoid.right]) {
      candidates.push({ x, y: target.bottom + gap }, { x, y: target.top - gap - h });
    }
    for (const y of [avoid.top - h, avoid.bottom]) {
      candidates.push({ x: target.right + gap, y }, { x: target.left - gap - w, y });
    }
  }
  return candidates.find(point => within(point) && (!avoid || overlap(boxAt(point), avoid) === 0));
}

export function answerSpotlight(name: string, marker: SVGGElement, wrong?: SVGGElement) {
  const outline = marker.querySelector<SVGPathElement>('.county-map__outline')!;
  const wrongOutline = wrong?.querySelector<SVGPathElement>('.county-map__outline');
  const contour = outline.getAttribute('d')!;
  const aperture = draw('g', { transform: marker.getAttribute('transform')!, 'aria-hidden': 'true' });
  aperture.toggleAttribute('data-contour', marker.hasAttribute('data-contour'));
  const shade = draw('path', { class: 'county-map__mark county-map__answer-shade', 'fill-rule': 'evenodd' });
  aperture.append(shade);

  // Feedback already announces the station in the heading. The map label is
  // a visual annotation, not a second announcement or an interactive target.
  const annotation = draw('g', { class: 'county-map__answer', 'aria-hidden': 'true', visibility: 'hidden' });
  const pointer = draw('path', { class: 'county-map__answer-pointer' });
  const label = draw('g', { class: 'county-map__answer-label' });
  const background = draw('rect', { rx: '5' });
  const text = draw('text', { x: '10', y: '15', 'dominant-baseline': 'central' });
  text.textContent = name;
  label.append(background, text);
  annotation.append(pointer, label);
  let labelWidth: number | undefined;
  let targetBox: DOMRect | undefined, guessBox: DOMRect | undefined;
  let framed = false;

  function layout(width: number, height: number, pixels: number, centre: Point) {
    if (!pixels) return;
    const matrix = outline.getCTM();
    if (!matrix) return;
    const inverse = matrix.inverse();
    const { left, top, right, bottom } = project(new DOMRect(0, 0, width, height), inverse);
    // Use the very same circle, rounded tick or grouped hull for the opening.
    shade.setAttribute('d', `M ${left} ${top} H ${right} V ${bottom} H ${left} Z ${contour}`);
    annotation.setAttribute('visibility', 'hidden');
    framed = false;
    const anchor = new DOMPoint(0, 0).matrixTransform(matrix);
    if (anchor.x < 0 || anchor.y < 0 || anchor.x > width || anchor.y > height) return;

    const bounds = pad(project(targetBox ??= outline.getBBox(), matrix), 3);
    const wrongMatrix = wrongOutline?.getCTM();
    const avoid = wrongOutline && wrongMatrix ? pad(project(guessBox ??= wrongOutline.getBBox(), wrongMatrix), 6) : undefined;
    const fits = ({ left, top, right, bottom }: Bounds) => left >= 0 && top >= 0 && right <= width && bottom <= height;
    const natural = labelWidth ??= Math.ceil(text.getComputedTextLength());
    const w = Math.min(natural + 20, width - 12), h = 30;
    if (w <= 20) return;
    const position = labelPosition(bounds, avoid, width, height, w, h, anchor);
    if (!position) return;
    const { x, y } = position;
    if (w < natural + 20) text.setAttribute('textLength', String(w - 20));
    else text.removeAttribute('textLength');
    background.setAttribute('width', String(w));
    background.setAttribute('height', String(h));
    label.setAttribute('transform', `translate(${x} ${y})`);
    annotation.setAttribute('transform', `translate(${centre.x} ${centre.y}) scale(${1 / pixels}) translate(${-width / 2} ${-height / 2})`);

    const base = { x: clamp(anchor.x, x + 7, x + w - 7), y: clamp(anchor.y, y + 7, y + h - 7) };
    let dx = 0, dy = 0;
    if (bounds.bottom <= y) { base.y = y; dx = 4; }
    else if (bounds.top >= y + h) { base.y = y + h; dx = 4; }
    else if (bounds.right <= x) { base.x = x; dy = 4; }
    else { base.x = x + w; dy = 4; }
    // Walk the pointer back to the real contour, not a corner of its box.
    // This also works for diagonal capsules and uneven interchange groups.
    let inside = 0, outside = 1;
    for (let i = 0; i < 10; i++) {
      const p = (inside + outside) / 2;
      const at = new DOMPoint(anchor.x + p * (base.x - anchor.x), anchor.y + p * (base.y - anchor.y));
      if (outline.isPointInFill(at.matrixTransform(inverse))) inside = p;
      else outside = p;
    }
    const tip = { x: anchor.x + inside * (base.x - anchor.x), y: anchor.y + inside * (base.y - anchor.y) };
    pointer.setAttribute('d', `M ${base.x - dx} ${base.y - dy} L ${tip.x} ${tip.y} L ${base.x + dx} ${base.y + dy} Z`);
    annotation.removeAttribute('visibility');
    framed = fits(bounds) && (!avoid || fits(avoid));
  }
  return { aperture, annotation, layout, get framed() { return framed; } };
}
