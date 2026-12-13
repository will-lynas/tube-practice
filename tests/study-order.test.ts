import assert from 'node:assert/strict';
import { test } from 'node:test';
import { learningOrder } from '../src/engine.ts';
import { codesFor, lines, tubeLines } from '../src/network.ts';

// No browser storage is needed for an empty opposite deck.
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => null } });

const tube = [...codesFor(new Set(tubeLines))];
const core = new Set([
  '940GZZLULVT', '940GZZLUWLO', '940GZZLULNB', '940GZZLUVIC', '940GZZLUKSX',
  '940GZZLUPAC', '940GZZLUOXC', '940GZZLUTCR', '940GZZLUFCN', '940GZZLUBNK',
  '940GZZLUBND', '940GZZLUEUS',
]);

test('enrols the useful central stations before outer hubs in either mode, even with different draws', () => {
  for (const mode of ['name', 'find'] as const) {
    const low = learningOrder(tube, mode, () => 0);
    const high = learningOrder(tube, mode, () => 0.99);
    assert.deepEqual(new Set(low), new Set(tube));
    assert.deepEqual(new Set(high), new Set(tube));
    assert.ok(low.slice(0, 5).every(code => core.has(code)), `First group: ${low.slice(0, 5)}`);
    assert.ok(high.slice(0, 5).every(code => core.has(code)), `First group: ${high.slice(0, 5)}`);
    assert.notEqual(low[0], high[0], 'randomness still varies the first hub');
    for (const order of [low, high]) {
      const at = (suffix: string) => order.indexOf(`940GZZLU${suffix}`);
      assert.ok(at('STD') < at('EPG'), 'Stratford is a high-use non-central hub');
      assert.ok(at('EPG') < at('CWL'), 'Epping is an earlier branch-end anchor than Chigwell');
    }
  }
});

test('major transfers outside Zone 1 precede quieter route ends in a standalone selection', () => {
  for (const [line, hub, terminal] of [
    ['windrush', '940GZZLUCWR', '910GCRYSTLP'],
    ['suffragette', '940GZZLUBLR', '910GBARKRIV'],
  ]) {
    const order = learningOrder([...codesFor(new Set([line]))], 'name', () => 0.99);
    assert.ok(order.indexOf(hub) < order.indexOf(terminal), line);
  }
});

test('each selectable route keeps every stop, even when the draw changes', () => {
  for (const { id, codes } of lines) for (const draw of [0, 0.99]) {
    const ordered = learningOrder(codes, 'find', () => draw);
    assert.equal(ordered.length, codes.length, id);
    assert.deepEqual(new Set(ordered), new Set(codes), id);
  }
});
