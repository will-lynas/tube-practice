import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawZones } from '../src/zones.ts';

class SvgNode {
  readonly children: SvgNode[] = [];
  readonly attributes = new Map<string, string>();
  textContent = '';
  readonly ownerDocument = {
    createElementNS(namespace: string, tag: string) {
      assert.equal(namespace, 'http://www.w3.org/2000/svg');
      return new SvgNode(tag);
    },
  };
  readonly tag: string;
  constructor(tag: string) { this.tag = tag; }
  setAttribute(name: string, value: string) { this.attributes.set(name, value); }
  append(...children: SvgNode[]) { this.children.push(...children); }
}

function descendants(node: SvgNode): SvgNode[] {
  return [node, ...node.children.flatMap(descendants)];
}

test('adds one decorative SVG layer, with all nine bands and only fare digits as text', () => {
  const world = new SvgNode('g');
  drawZones(world as unknown as SVGGElement);
  assert.equal(world.children.length, 1);
  const layer = world.children[0];
  assert.equal(layer.attributes.get('pointer-events'), 'none');
  assert.equal(layer.attributes.get('aria-hidden'), 'true');
  const nodes = descendants(layer);
  const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
  const paths = nodes.filter(node => node.tag === 'path');
  assert.deepEqual(paths.map(node => node.attributes.get('data-zone')), [...digits].reverse());
  for (const path of paths) {
    assert.equal(path.attributes.get('fill-rule'), 'evenodd');
    assert.match(path.attributes.get('d') ?? '', /^M(?:-?[\d.]+,-?[\d.]+(?:L|Z))+/);
  }
  const secondWorld = new SvgNode('g');
  drawZones(secondWorld as unknown as SVGGElement);
  const secondPaths = descendants(secondWorld).filter(node => node.tag === 'path');
  assert.notEqual(paths[0], secondPaths[0]);
  assert.deepEqual(secondPaths.map(p => p.attributes.get('d')), paths.map(p => p.attributes.get('d')));
  const labels = nodes.filter(node => node.tag === 'text');
  assert.deepEqual([...new Set(labels.map(node => node.textContent))].sort(), digits);
  for (const label of labels) assert.equal(label.attributes.get('data-geography'), 'zone');
  for (const node of nodes) {
    assert(!node.attributes.has('data-code'));
    assert(!node.attributes.has('data-line'));
    assert.notEqual(node.tag, 'title');
  }
});
