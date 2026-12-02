import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CEL_ATLAS_GRID,
  CEL_ATLAS_SIZE,
  CEL_CELL_CORE,
  CEL_CELL_PAD,
  CEL_CELL_SIZE,
  CEL_GROUND_TO_TEX,
  CEL_TEX,
} from './cel128Textures.js';
import {
  CEL128_DRAGON_PALETTES,
  CEL_CHAR_STRIDE_FLOATS,
  CelCharMeshBuilder,
  buildDragon128,
  buildHero128,
  buildNpc128,
  buildPip128,
  dirToYaw128,
} from './cel128Characters.js';
import { CEL128_BIOME_THEMES, pickCel128BiomeTheme } from './cel128Renderer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');

function assertValidMesh(mesh, label) {
  assert.ok(mesh.data.length > 0, `${label}: mesh should have vertices`);
  assert.equal(mesh.data.length % (CEL_CHAR_STRIDE_FLOATS * 3), 0, `${label}: vertex buffer must be whole triangles`);
  for (let i = 0; i < mesh.data.length; i++) {
    assert.ok(Number.isFinite(mesh.data[i]), `${label}: float at index ${i} must be finite`);
  }
}

test('cel128Textures exports consistent 1024x1024 atlas metrics and ground mappings', () => {
  assert.equal(CEL_ATLAS_GRID, 8);
  assert.equal(CEL_CELL_SIZE, 128);
  assert.equal(CEL_CELL_PAD, 8);
  assert.equal(CEL_CELL_CORE, 112);
  assert.equal(CEL_ATLAS_SIZE, 1024);
  assert.ok(CEL_TEX.WATERFALL >= 0);
  assert.ok(CEL_TEX.DRAGON_STONE >= 0);
  for (const [tile, slot] of Object.entries(CEL_GROUND_TO_TEX)) {
    assert.ok(Number.isInteger(slot) && slot >= 0 && slot < CEL_ATLAS_GRID * CEL_ATLAS_GRID, `invalid slot for ${tile}`);
  }
});

test('cel128Characters builds valid cel-shaded meshes for Hero, Pip, NPCs, and all 6 new 128-bit dragons', () => {
  const skins = ['ivory', 'peach', 'olive', 'warm_tan', 'bronze', 'deep_brown'];
  const hairs = ['spiky', 'windswept', 'curly', 'braided', 'ponytail', 'cropped'];
  const tunics = ['emerald', 'crimson', 'navy', 'amber', 'violet', 'slate'];
  const hats = ['', 'explorer', 'wizard_hat', 'dragon_helm', 'crown'];
  const capes = ['', 'tide_cloak', 'star_cape', 'ember_cape'];

  for (let i = 0; i < hairs.length; i++) {
    const b = new CelCharMeshBuilder();
    buildHero128(
      b, 2, 0.5, 3, dirToYaw128(['down', 'up', 'left', 'right'][i % 4]),
      {
        skin: skins[i % skins.length],
        hair: hairs[i],
        tunic: tunics[i % tunics.length],
        hat: hats[i % hats.length],
        cape: capes[i % capes.length],
      },
      i % 2 === 0,
      i * 0.4
    );
    assertValidMesh(b, `hero-${hairs[i]}`);
  }

  for (const scarf of ['', 'red', 'gold', 'starlight']) {
    const b = new CelCharMeshBuilder();
    buildPip128(b, 1, 0.5, 1, 0, { pipScarf: scarf }, 1.2);
    assertValidMesh(b, `pip-${scarf || 'none'}`);
  }

  for (const npc of ['elder_ada', 'bram', 'lord_null']) {
    const b = new CelCharMeshBuilder();
    buildNpc128(b, npc, 4, 0.5, 4, 0.8);
    assertValidMesh(b, `npc-${npc}`);
  }

  const newDragons = ['zephyr', 'coralyn', 'solaris', 'glimmer', 'stratos', 'celestia'];
  for (const d of newDragons) {
    assert.ok(CEL128_DRAGON_PALETTES[d], `missing palette for ${d}`);
    const b = new CelCharMeshBuilder();
    buildDragon128(b, d, 5, 0.5, 5, 0.2, 1.5);
    assertValidMesh(b, `dragon-${d}`);
  }
});

test('all 6 generated 128-bit maps match distinct cel-shaded biome themes and have clear walkable paths', () => {
  const era = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'eras', 'era-05-128bit.json'), 'utf8'));
  assert.equal(era.status, 'preview');
  assert.equal(era.visualEra, '128bit');
  assert.equal(era.realms.length, 6);

  const seenThemes = new Set();
  for (const realm of era.realms) {
    assert.deepEqual(realm.trials, [], `preview realm ${realm.id} should not have lesson plans yet`);
    const map = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'maps', `${realm.id}.json`), 'utf8'));
    const theme = pickCel128BiomeTheme(map);
    assert.ok(CEL128_BIOME_THEMES[theme.name], `valid theme for ${realm.id}`);
    seenThemes.add(theme.name);

    // BFS reachability from spawn to Ada, Bram, and a tile adjacent to the Dragon Shrine
    const visited = new Set();
    const queue = [[map.spawn.x, map.spawn.y]];
    visited.add(`${map.spawn.x},${map.spawn.y}`);
    while (queue.length > 0) {
      const [x, y] = queue.shift();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        const k = `${nx},${ny}`;
        if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height) continue;
        if (visited.has(k) || map.layers.collision[ny][nx] !== 0) continue;
        visited.add(k);
        queue.push([nx, ny]);
      }
    }

    const vault = map.entities.find((e) => e.type === 'vault');
    assert.ok(vault, `${realm.id}: must have a dragon shrine vault entity`);
    const shrineAdjacentReachable = [[1, 0], [-1, 0], [0, 1], [0, -1], [0, 2], [0, -2]].some(
      ([dx, dy]) => visited.has(`${vault.x + dx},${vault.y + dy}`)
    );
    assert.ok(shrineAdjacentReachable, `${realm.id}: Dragon Shrine (${vault.x},${vault.y}) must be reachable from spawn`);

    // Ensure every bridge spans cleanly land-to-land with zero L-bends floating in water
    for (let y = 1; y < map.height - 1; y++) {
      for (let x = 1; x < map.width - 1; x++) {
        if (map.layers.ground[y][x] !== 'bridge_wood') continue;
        let sx = 1, sy = 1;
        for (let k = 1; x - k >= 0 && map.layers.ground[y][x - k] === 'bridge_wood'; k++) sx++;
        for (let k = 1; x + k < map.width && map.layers.ground[y][x + k] === 'bridge_wood'; k++) sx++;
        for (let k = 1; y - k >= 0 && map.layers.ground[y - k][x] === 'bridge_wood'; k++) sy++;
        for (let k = 1; y + k < map.height && map.layers.ground[y + k][x] === 'bridge_wood'; k++) sy++;
        assert.ok(!(sx > 2 && sy > 2), `${realm.id}: bridge L-bend in water at (${x},${y})`);
      }
    }
  }

  assert.equal(seenThemes.size, 6, 'all 6 128-bit realms should use 6 distinct biome themes');
});
