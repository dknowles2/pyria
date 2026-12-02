import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { pyRepr, testVars, formatTestVars, arenaForTest, phaseTests, runsFromResult } from './bossTests.js';

const era1 = JSON.parse(readFileSync(new URL('../../content/eras/era-01-8bit.json', import.meta.url), 'utf8'));
const magmaMech = era1.realms
  .flatMap((r) => r.trials)
  .find((t) => t.id === 'trial-03-06').bossBattle.phases;

test('pyRepr writes values the way Python shows them', () => {
  assert.equal(pyRepr(true), 'True');
  assert.equal(pyRepr(false), 'False');
  assert.equal(pyRepr(null), 'None');
  assert.equal(pyRepr(75), '75');
  assert.equal(pyRepr('CORE'), '"CORE"');
  assert.equal(pyRepr([1, 'a', false]), '[1, "a", False]');
});

test('each Magma Mech test shows its own starting value', () => {
  const lanes = phaseTests(magmaMech[0]);
  assert.deepEqual(
    lanes.map((t) => t.lines),
    [['path_up_clear = True'], ['path_up_clear = False']]
  );
  assert.deepEqual(phaseTests(magmaMech[1]).map((t) => t.lines), [['heat = 75'], ['heat = 30']]);
  assert.deepEqual(phaseTests(magmaMech[2]).map((t) => t.lines), [['spot = "CORE"'], ['spot = "ARMOR"']]);
});

test('a variant arena swaps in its own layout and values', () => {
  const phase = magmaMech[0];
  const [, bottom] = phaseTests(phase);
  const arena = arenaForTest(phase, bottom.variant);
  assert.equal(arena.tiles[1], '##S..B');
  assert.equal(arena.envVars.path_up_clear, false);
  assert.deepEqual(arena.heroStart, phase.arena.heroStart);
  assert.equal(arenaForTest(phase, null), phase.arena);
});

test('mock inputs are not shown as a starting value', () => {
  const phase = { arena: { envVars: { n: 1 } }, variants: [{ overrides: { n: 2, mockInputs: ['x'] } }] };
  assert.deepEqual(testVars(phase, phase.variants[0]), { n: 2 });
  assert.deepEqual(formatTestVars({}), []);
});

test('a phase without variants has no tests to show', () => {
  assert.deepEqual(phaseTests({ arena: {} }), []);
});

test('runsFromResult plays each test and stops at the first failure', () => {
  const main = [{ type: 'move', dir: 'up' }];
  const second = [{ type: 'bump', dir: 'up' }];
  const runs = runsFromResult({
    passed: false,
    actions: main,
    variantResults: [
      { index: 0, passed: true },
      { index: 1, passed: false, actions: second },
      { index: 2, passed: false, actions: [] },
    ],
  });
  assert.deepEqual(runs, [
    { idx: 0, passed: true, actions: main },
    { idx: 1, passed: false, actions: second },
  ]);
  assert.deepEqual(runsFromResult({ passed: false, actions: main, variantResults: [] }), [
    { idx: 0, passed: false, actions: main },
  ]);
});
