import assert from 'node:assert/strict';
import { test } from 'node:test';
import { atlas } from '../src/atlas.ts';
import { shapes, railEdges } from '../src/geometry.ts';
import { codesFor, lines, tubeLines } from '../src/network.ts';

test('assembles the whole Tube from the existing coordinate and rail contracts', () => {
  const diagram = atlas(new Set(tubeLines));
  assert.equal(diagram.shapes.length, 272);
  assert.deepEqual(diagram.shapes.map(({code, x, y}) => ({code, x, y})),
    shapes.map(({code, x, y}) => ({code, x, y})));
  assert.deepEqual(diagram.tracks.map(({line, d}) => ({line, d})), railEdges.map(({line, d}) => ({line, d})));
  assert.ok(diagram.tracks.every(track => !track.muted));
  assert.equal(diagram.symbols.size, 272);
});

test('only chosen Tube codes are answerable while unchosen rails remain context', () => {
  const selection = new Set(['circle', 'hammersmith-city']);
  const diagram = atlas(selection);
  assert.deepEqual(new Set(diagram.shapes.map(s => s.code)), codesFor(selection));
  assert.equal(diagram.shapes.length, diagram.symbols.size);
  assert.ok(diagram.tracks.every(t => Boolean(t.muted) === !selection.has(t.line)));
  const circle = lines.find(line => line.id === 'circle')!;
  assert.ok(diagram.tracks.filter(t => t.line === 'circle').every(t => t.color === circle.color));
});

test('ordinary shared Tube corridors are station ticks, not invented transfers', () => {
  const diagram = atlas(new Set(tubeLines));
  for (const code of ['940GZZLUBWT', '940GZZLUGPS', '940GZZLUEHM']) {
    assert.equal(diagram.symbols.get(code)?.kind, 'tick', code);
    assert.equal(diagram.shapes.find(shape => shape.code === code)?.interchange, false, code);
  }
});

test('termini get end marks and corridor interchanges span the actual parallel lanes', () => {
  const diagram = atlas(new Set(tubeLines));
  assert.equal(diagram.symbols.get('940GZZLUBXN')?.kind, 'end');
  assert.equal(diagram.symbols.get('940GZZLUHSC')?.kind, 'end');
  const bakerStreet = diagram.symbols.get('940GZZLUBST');
  assert.equal(bakerStreet?.kind, 'ring');
  assert.ok((bakerStreet?.span ?? 0) > 5);
});

test('symbol directions are rail endpoint tangents, not a station-to-station bearing', () => {
  const diagram = atlas(new Set(tubeLines));
  const parsed = (d: string) => [...d.matchAll(/([MLQ])([^MLQ]+)/g)].map(([,command, args]) => ({command, args:args.trim().split(/\s+/).map(Number)}));
  for (const {code} of diagram.shapes) {
    const candidates = railEdges.filter(e => e.from === code || e.to === code).map(edge => {
      const path = parsed(edge.d);
      const {command, args} = edge.from === code ? path[1] : path.at(-1)!;
      const [x0, y0] = command === 'Q' && edge.to === code ? args.slice(0, 2)
        : (edge.from === code ? path[0] : path.at(-2)!).args.slice(-2);
      const [x, y] = command === 'Q' && edge.from === code ? args.slice(0, 2) : args.slice(-2);
      return Math.atan2(y - y0, x - x0) * 180 / Math.PI;
    });
    const {angle} = diagram.symbols.get(code)!;
    assert.ok(candidates.some(railAngle => Math.abs(Math.sin((railAngle - angle) * Math.PI / 180)) < .002), code);
  }
});

const pathNumbers = (d: string) => d.match(/-?\d+(?:\.\d+)?/g)!.map(Number);

test('DLR-only selects the DLR code union, fits the actual routes, and retains muted Tube context', () => {
  const selection = new Set(['dlr']);
  const diagram = atlas(selection);
  const tube = atlas(new Set(tubeLines));
  const [x, y, w, h] = diagram.viewBox;
  assert.deepEqual(new Set(diagram.shapes.map(s => s.code)), codesFor(selection));
  assert.equal(diagram.shapes.length, diagram.symbols.size);
  assert.equal(diagram.symbols.get('940GZZLUCGT')?.kind, 'ring');
  assert.ok(w < tube.viewBox[2] && h < tube.viewBox[3]);
  const dlrTracks = diagram.tracks.filter(t => t.line === 'dlr');
  assert.ok(dlrTracks.length > 0);
  assert.ok(dlrTracks.some(t => /Q/.test(t.d)));
  assert.ok(dlrTracks.every(t => !t.muted && t.style === 'hollow'));
  assert.ok(diagram.tracks.filter(t => t.line !== 'dlr').every(t => t.muted && tubeLines.includes(t.line)));
  for (const track of dlrTracks) {
    const values = pathNumbers(track.d);
    for (let i = 0; i < values.length; i += 2) {
      assert.ok(values[i] > x && values[i] < x + w && values[i + 1] > y && values[i + 1] < y + h, track.d);
    }
  }
});

test('Lioness stays beside, not on top of Bakerloo on its shared track corridor', () => {
  const selection = new Set(['lioness', 'bakerloo']);
  const diagram = atlas(selection);
  const {d} = railEdges.find(e => e.line === 'bakerloo' && [e.from,e.to].includes('940GZZLUHAW') && [e.from,e.to].includes('940GZZLUKEN'))!;
  const bounds = pathNumbers(d);
  const end = bounds.slice(-2);
  const near = (x: number, y: number, [a, b]: number[]) => Math.hypot(x - a, y - b);
  const parallels = diagram.tracks.filter(t => t.line === 'lioness').map(t => pathNumbers(t.d))
    .filter(([a,b,...rest]) => Math.min(near(a,b,bounds) + near(...rest.slice(-2) as [number,number], end),
      near(a,b,end) + near(...rest.slice(-2) as [number,number], bounds)) < 36);
  assert.equal(parallels.length, 1);
  const [a,b] = parallels[0];
  assert.ok(Math.min(near(a,b,bounds), near(a,b,end)) > 6, 'tracks overlap at start');
  assert.deepEqual(new Set(diagram.shapes.map(s => s.code)), codesFor(selection));
  assert.equal(diagram.symbols.get('940GZZLUHAW')?.kind, 'ring');
});
