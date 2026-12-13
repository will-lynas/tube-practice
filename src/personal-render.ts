import type { NetworkLine } from './network.ts';
import type { PersonalMap } from './personal-map.ts';

type SvgElement = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>) => SVGElementTagNameMap[K];

export interface PersonalAnchor { code: string; x: number; y: number; primary: boolean }

export function activeFrame(bounds: PersonalMap['viewBox'], anchors: readonly PersonalAnchor[]): PersonalMap['viewBox'] {
  if (!anchors.length) return bounds;
  const [x, y, w, h] = bounds;
  const xs = anchors.map(p => p.x), ys = anchors.map(p => p.y);
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
  const pad = Math.max(12, Math.max(right - left, bottom - top) * .12);
  const width = Math.min(w, Math.max(120, right - left + pad * 2));
  const height = Math.min(h, Math.max(100, bottom - top + pad * 2));
  // Keep the surrounding paper in frame, even when the stops lie by an edge.
  return [
    Math.min(x + w - width, Math.max(x, (left + right - width) / 2)),
    Math.min(y + h - height, Math.max(y, (top + bottom - height) / 2)), width, height,
  ];
}

// Build one SVG template per open document and clone it on each remount.
const templates = new WeakMap<PersonalMap, SVGGElement>();
const caps = ['butt', 'round', 'square'] as const;
const joins = ['miter', 'round', 'bevel'] as const;

export function personalArtwork(map: PersonalMap, svg: SvgElement) {
  let template = templates.get(map);
  if (!template) {
    template = svg('g', {});
    const [x, y, width, height] = map.viewBox;
    template.append(svg('rect', {
      'data-personal-paper': '', x: String(x), y: String(y), width: String(width), height: String(height), fill: '#fff',
    }));
    const art = svg('g', { 'data-personal-art': '' });
    for (const [d, fill, stroke, width, dash, cap, join, evenOdd] of map.paths) {
      // The Thames follows the fare bands. Keep the numbers below all rail ink.
      if (fill === '#c7eafb') for (const { text, x, y } of map.zones ?? []) {
        const number = svg('text', { x: String(x), y: String(y), 'text-anchor': 'middle',
          fill: /^[2468]/.test(text) ? '#fff' : '#e7e8e8', 'font-size': '24',
          'font-family': 'Arial, sans-serif', 'font-weight': '600' });
        number.textContent = text;
        art.append(number);
      }
      art.append(svg('path', {
        d, fill, stroke, 'stroke-width': String(width), 'stroke-linecap': caps[cap], 'stroke-linejoin': joins[join],
        'fill-rule': evenOdd ? 'evenodd' : 'nonzero', ...(dash ? { 'stroke-dasharray': dash } : {}),
      }));
    }
    template.append(art);
    templates.set(map, template);
  }
  return template.cloneNode(true);
}

export function personalWater(map: PersonalMap, svg: SvgElement, routes: readonly NetworkLine[], piers: readonly PersonalAnchor[]) {
  const layer = svg('g', { class: 'county-map__water' });
  for (const { id, color } of routes) {
    const d = map.water[id];
    if (d) layer.append(svg('path', { 'data-personal-water': id, d, fill: 'none', stroke: color }));
  }
  for (const { x, y } of piers) {
    const pier = svg('g', { transform: `translate(${x} ${y})` });
    pier.append(svg('path', { 'data-personal-pier': '', d: 'M -3.4 0 H -1.3 V -2.4 H 1.3 V 0 H 3.4 L 2 2.4 H -2 Z' }));
    layer.append(pier);
  }
  return layer;
}