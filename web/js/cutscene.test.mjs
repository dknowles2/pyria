import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { resolveTiledBiome, resolveN64Biome } from './cutsceneBiomes.js';
import { biomeKeyForMap } from './n64Biomes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

function readJson(relPath) {
  return JSON.parse(fs.readFileSync(path.join(rootDir, relPath), 'utf8'));
}

function readText(relPath) {
  return fs.readFileSync(path.join(rootDir, relPath), 'utf8');
}

test('8-bit and 16-bit cutscene biomes match actual gameplay map tiles for all 24 realms', () => {
  const tilesetManifest = readJson('assets/tilesets/manifest.json');
  const valid8 = new Set(Object.keys(tilesetManifest.eras['8bit'].tiles));
  const valid16 = new Set(Object.keys(tilesetManifest.eras['16bit'].tiles));

  for (const eraFile of ['content/eras/era-01-8bit.json', 'content/eras/era-02-16bit.json']) {
    const era = readJson(eraFile);
    for (const realm of era.realms) {
      const map = readJson(`content/maps/${realm.mapId || realm.id}.json`);
      const mapGroundTiles = new Set();
      for (const row of map.layers.ground) {
        for (const t of row) if (t) mapGroundTiles.add(t);
      }

      const biome = resolveTiledBiome(realm.id);
      for (const tile of [biome.ground, biome.path, biome.accent, biome.liquid, biome.propOuter8, biome.propOuter16, biome.propInner]) {
        if (!tile) continue;
        assert.ok(valid8.has(tile), `${realm.id}: tile "${tile}" missing in 8bit manifest`);
        assert.ok(valid16.has(tile), `${realm.id}: tile "${tile}" missing in 16bit manifest`);
      }

      assert.ok(
        mapGroundTiles.has(biome.ground),
        `${realm.id}: cutscene ground "${biome.ground}" not present in map ground [${[...mapGroundTiles].join(', ')}]`
      );

      if (mapGroundTiles.has('lava')) {
        assert.equal(biome.liquid, 'lava', `${realm.id}: volcanic realm should use lava, not ${biome.liquid}`);
      }
    }
  }
});

test('64-bit cutscene biomes match n64Biomes.js gameplay themes for all 64-bit realms', () => {
  const era64 = readJson('content/eras/era-04-64bit.json');
  for (const realm of era64.realms) {
    assert.equal(
      resolveN64Biome(realm.id),
      biomeKeyForMap({ realmId: realm.id, id: realm.id }),
      `64-bit realm ${realm.id} resolved to wrong N64 biome`
    );
  }
});

test('resolveTiledBiome handles 32-bit, 64-bit, and unknown realm fallbacks cleanly', () => {
  assert.equal(resolveTiledBiome('realm-32-03-caverns').key, 'alembic');
  assert.equal(resolveTiledBiome('realm-32-06-bastion').key, 'foundry');
  assert.equal(resolveTiledBiome('realm-64-04-sanctum').key, 'citadel');
  assert.equal(resolveTiledBiome('').key, 'meadow');
});

test('all cutscene NPC and dragon spriteKeys are defined in 8-bit/16-bit, 32-bit, and 64-bit renderers', () => {
  const tilesetManifest = readJson('assets/tilesets/manifest.json');
  const npcSheetKeys = new Set(Object.keys(tilesetManifest.eras['8bit'].npcs));
  const renderer3dSrc = readText('web/js/renderer3d.js');
  const n64CharsSrc = readText('web/js/n64Characters.js');
  const n64PortraitSrc = readText('web/js/n64Portrait.js');
  const spritesSrc = readText('web/js/sprites.js');

  const dragonKeys = new Set();
  const eraFiles = [
    'content/eras/era-01-8bit.json',
    'content/eras/era-02-16bit.json',
    'content/eras/era-03-32bit.json',
    'content/eras/era-04-64bit.json',
  ];

  for (const eraFile of eraFiles) {
    const era = readJson(eraFile);
    for (const realm of era.realms) {
      for (const kind of ['preBoss', 'postBoss']) {
        for (const beat of realm.cutscenes?.[kind] || []) {
          const key = beat.spriteKey;
          if (!key || key === 'pip' || key === 'hero' || key === 'lord_null' || key === 'elder_ada' || key === 'bram') continue;
          dragonKeys.add(key);
        }
      }
    }
  }

  for (const key of dragonKeys) {
    assert.ok(
      npcSheetKeys.has(key) || spritesSrc.includes(`'${key}'`),
      `dragon spriteKey "${key}" missing from 2D sprite manifest and sprites.js fallback`
    );
    assert.match(
      renderer3dSrc,
      new RegExp(`\\b${key}\\s*:`),
      `dragon spriteKey "${key}" missing from DRAGON_PALETTES in renderer3d.js`
    );
    assert.match(
      n64CharsSrc,
      new RegExp(`\\b${key}\\s*:`),
      `dragon spriteKey "${key}" missing from DRAGON_PALETTES in n64Characters.js`
    );
    assert.ok(
      n64PortraitSrc.includes(`'${key}'`),
      `dragon spriteKey "${key}" missing from DRAGON_KEYS in n64Portrait.js`
    );
  }
});
