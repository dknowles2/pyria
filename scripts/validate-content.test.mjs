import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VALIDATOR = path.join(ROOT, 'scripts', 'validate-content.mjs');

function copyContent() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pyria-content-'));
  fs.cpSync(path.join(ROOT, 'content'), dir, { recursive: true });
  return dir;
}

function runValidator(contentDir) {
  const { NODE_TEST_CONTEXT: _testCtx, ...cleanEnv } = process.env;
  const res = spawnSync('node', [VALIDATOR], {
    env: { ...cleanEnv, PYRIA_CONTENT_DIR: contentDir },
    encoding: 'utf-8',
    maxBuffer: 20 * 1024 * 1024,
  });
  return { status: res.status, out: `${res.stdout}\n${res.stderr}` };
}

function editJson(file, fn) {
  const data = JSON.parse(fs.readFileSync(file, 'utf-8'));
  fn(data);
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
}

function findTrial(era, id) {
  for (const realm of era.realms) {
    const t = realm.trials.find((x) => x.id === id);
    if (t) return { trial: t, realm };
  }
  throw new Error(`no trial ${id}`);
}

test('the real content passes the Skill Rune checks', () => {
  const { status, out } = runValidator(path.join(ROOT, 'content'));
  assert.equal(status, 0, out);
});

test('Skill Rune structure and realm-fit rules are enforced', () => {
  const dir = copyContent();
  try {
    const era1 = path.join(dir, 'eras', 'era-01-8bit.json');
    editJson(era1, (era) => {
      // structure: title prefix
      findTrial(era, 'trial-04-r1').trial.title = 'Feed the Penguin';
      // realm fit: real print() is not taught until the 16-bit era
      const r2 = findTrial(era, 'trial-01-r2').trial;
      r2.referenceSolution = r2.referenceSolution.replace('say(', 'print(');
      // realm fit: concept not taught yet and not shared with the source lesson
      findTrial(era, 'trial-02-r3').trial.concepts = ['for_loops'];
      // structure: too many fix-the-bug runes in one realm
      const realm3 = era.realms.find((r) => r.id === 'realm-03-cavern');
      for (const id of ['trial-03-r2', 'trial-03-r3', 'trial-03-r5']) {
        const t = realm3.trials.find((x) => x.id === id);
        t.trialType = 'fix_bug';
        t.bugSummary = 'Something is broken.';
      }
      // structure: rewards are the era drill floor
      findTrial(era, 'trial-05-r1').trial.shardReward = 99;
      // realm fit: starter code must not already pass
      const r1 = findTrial(era, 'trial-04-r6').trial;
      r1.starterCode.standard = r1.referenceSolution;
      // structure: runes sit together at the end of the realm, after the bonus
      const realm6 = era.realms.find((r) => r.id === 'realm-06-crypt');
      const i5 = realm6.trials.findIndex((t) => t.id === 'trial-06-r5');
      const [moved] = realm6.trials.splice(i5, 1);
      realm6.trials.splice(0, 0, moved);
    });
    // map: marker dropped next to spawn, far from its lesson
    const meadow = path.join(dir, 'maps', 'realm-01-meadow.json');
    editJson(meadow, (map) => {
      const m = map.entities.find((e) => e.refId === 'trial-01-r1');
      const free = [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [0, 2]]
        .map(([dx, dy]) => [map.spawn.x + dx, map.spawn.y + dy])
        .find(([x, y]) => map.layers.collision[y][x] === 0 && !map.entities.some((e) => e.x === x && e.y === y));
      [m.x, m.y] = free;
    });

    const { status, out } = runValidator(dir);
    assert.notEqual(status, 0, 'expected validation to fail');
    const expect = [
      /Skill Rune "trial-04-r1" title must start with "Skill Rune: "/,
      /trial-01-r2: Skill Rune uses Python not yet taught by trial-01-03: .*call:print/,
      /Skill Rune "trial-02-r3" must share at least one concept with the lesson it repeats/,
      /Skill Rune "trial-02-r3" tags concepts not taught by the time "[^"]+" is solved: for_loops/,
      /Realm "realm-03-cavern" Skill Runes need at least 4 code and at most 2 fix_bug runes/,
      /Skill Rune "trial-05-r1" shardReward must be 35, the era-01-8bit drill floor/,
      /trial-04-r6: Skill Rune starterCode.standard already passes/,
      /Realm "realm-06-crypt": Skill Runes must sit together at the end of the trials list, after the bonus/,
      /Skill Rune marker "rune-01-r1" is [\d.]+ tiles from spawn/,
      /Skill Rune marker "rune-01-r1" is [\d.]+ tiles from its lesson's marker/,
    ];
    for (const re of expect) {
      assert.match(out, re);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a rune marker that the player cannot reach yet is rejected', () => {
  const dir = copyContent();
  try {
    // Put realm 1's first rune (it repeats trial-01-02) beyond a gate that only opens later.
    const meadow = path.join(dir, 'maps', 'realm-01-meadow.json');
    editJson(meadow, (map) => {
      const rune = map.entities.find((e) => e.refId === 'trial-01-r1');
      const lateGate = map.entities.find((e) => e.refId === 'trial-01-05c');
      // nearest free walkable tile to the late lesson's marker that is NOT reachable before it is solved
      const core = ['trial-01-01', 'trial-01-02'];
      const reachBefore = new Set();
      const W = map.width;
      const H = map.height;
      const dyn = new Map();
      for (const e of map.entities) for (const t of e.dynamicTiles || []) dyn.set(`${t.x},${t.y}`, { ref: e.refId, t });
      const solid = new Set(map.entities.filter((e) => ['npc', 'workshop', 'chest', 'vault'].includes(e.type)).map((e) => `${e.x},${e.y}`));
      const blocked = (x, y) => {
        if (x < 0 || y < 0 || x >= W || y >= H) return true;
        const k = `${x},${y}`;
        if (dyn.has(k)) {
          const { ref, t } = dyn.get(k);
          return (core.includes(ref) ? t.collisionWhenUnlocked : t.collisionWhenLocked) === 1;
        }
        return map.layers.collision[y][x] === 1 || solid.has(k);
      };
      const q = [[map.spawn.x, map.spawn.y]];
      reachBefore.add(`${map.spawn.x},${map.spawn.y}`);
      while (q.length) {
        const [x, y] = q.shift();
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const k = `${x + dx},${y + dy}`;
          if (!reachBefore.has(k) && !blocked(x + dx, y + dy)) {
            reachBefore.add(k);
            q.push([x + dx, y + dy]);
          }
        }
      }
      let best = null;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if (map.layers.collision[y][x] !== 0 || reachBefore.has(`${x},${y}`) || dyn.has(`${x},${y}`)) continue;
          if (map.entities.some((e) => e.x === x && e.y === y)) continue;
          const d = Math.hypot(x - lateGate.x, y - lateGate.y);
          if (!best || d < best.d) best = { x, y, d };
        }
      }
      rune.x = best.x;
      rune.y = best.y;
    });
    const { status, out } = runValidator(dir);
    assert.notEqual(status, 0);
    assert.match(out, /Skill Rune marker "rune-01-r1" cannot be reached once the lessons up to "trial-01-02" are solved/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('starterCode.explorer passing testCode + requiredConstructs unmodified is rejected, while infinite-loop bug starters fail fast', () => {
  const dir = copyContent();
  try {
    const era1 = path.join(dir, 'eras', 'era-01-8bit.json');
    editJson(era1, (era) => {
      // A regular coding trial whose Explorer starter already solves testCode + requiredConstructs must fail
      const codeTrial = findTrial(era, 'trial-02-03').trial;
      codeTrial.starterCode.explorer = codeTrial.referenceSolution;
    });
    const era2 = path.join(dir, 'eras', 'era-02-16bit.json');
    editJson(era2, (era) => {
      // A runaway infinite-loop fix_bug starter must terminate cleanly under step guard instead of hanging
      const bugTrial = findTrial(era, 'trial-16-05-02').trial;
      bugTrial.starterCode.explorer = 'turns = 0\nwhile turns < 3:\n    print(turns)\n';
    });

    const { status, out } = runValidator(dir);
    assert.notEqual(status, 0, 'expected unmodified-passing starterCode.explorer to fail validation');
    assert.match(
      out,
      /Trial era-01-8bit\/trial-02-03: starterCode\.explorer already passes testCode \+ requiredConstructs before the player edits it/
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
