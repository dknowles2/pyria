import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

if (!globalThis.localStorage || typeof globalThis.localStorage.getItem !== 'function') {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
}

const {
  STORY_CUTSCENES,
  resolveTiledBiome,
  resolveN64Biome,
} = await import('./cutscene.js');
import { SpriteManager } from './sprites.js';
import { biomeKeyForMap } from './n64Biomes.js';
import { CharMeshBuilder, buildNpc3D } from './n64Characters.js';
import { drawNpc3DPortrait, drawCutscene3DStage } from './renderer3d.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

function readJson(relPath) {
  return JSON.parse(fs.readFileSync(path.join(rootDir, relPath), 'utf8'));
}

function makeMockCtx() {
  const grad = { addColorStop() {} };
  return {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    imageSmoothingEnabled: false,
    save() {},
    restore() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    ellipse() {},
    arc() {},
    rect() {},
    clip() {},
    fill() {},
    stroke() {},
    fillRect() {},
    strokeRect() {},
    fillText() {},
    translate() {},
    rotate() {},
    scale() {},
    drawImage() {},
    createLinearGradient() { return grad; },
    createRadialGradient() { return grad; },
  };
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

      // The cutscene's primary ground tile must actually be used in that realm's gameplay map
      assert.ok(
        mapGroundTiles.has(biome.ground),
        `${realm.id}: cutscene ground "${biome.ground}" not present in map ground [${[...mapGroundTiles].join(', ')}]`
      );

      // If the map has lava, cutscene liquid must be lava (never water!)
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

test('32-bit cutscene stages render cleanly for all 32-bit realms', () => {
  const era32 = readJson('content/eras/era-03-32bit.json');
  const ctx = makeMockCtx();
  for (const realm of era32.realms) {
    assert.doesNotThrow(() => drawCutscene3DStage(ctx, realm.id, '32bit', 1.25));
  }
});

test('all cutscene NPC and dragon spriteKeys are supported in 8-bit, 16-bit, 32-bit, and 64-bit', () => {
  const spriteManifest = readJson('assets/sprites/manifest.json');
  const tilesetManifest = readJson('assets/tilesets/manifest.json');
  const sprites = new SpriteManager(spriteManifest, tilesetManifest);
  const ctx = makeMockCtx();

  // Reference mesh vertex count for Bram fallback so we detect accidental fallback
  const bramMesh = new CharMeshBuilder();
  buildNpc3D(bramMesh, 'bram', 0, 0, 0, 0, 0);
  const bramVerts = bramMesh.data.length;

  const checkedKeys = new Set();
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
          if (!key || key === 'pip' || key === 'hero') continue;
          checkedKeys.add(key);
        }
      }
    }
  }
  for (const cs of Object.values(STORY_CUTSCENES)) {
    for (const beat of cs.beats || []) {
      const key = beat.spriteKey;
      if (!key || key === 'pip' || key === 'hero') continue;
      checkedKeys.add(key);
    }
  }

  for (const key of checkedKeys) {
    assert.ok(sprites.hasNpcKey(key, '8bit'), `spriteKey "${key}" unsupported in 8bit`);
    assert.ok(sprites.hasNpcKey(key, '16bit'), `spriteKey "${key}" unsupported in 16bit`);
    assert.doesNotThrow(() => drawNpc3DPortrait(ctx, key, 0, 0, 48, 48, 0.5, { direction: 'left' }));

    const mesh = new CharMeshBuilder();
    buildNpc3D(mesh, key, 0, 0, 0, 0, 0);
    assert.ok(mesh.data.length > 0, `spriteKey "${key}" produced empty 64-bit mesh`);
    if (key !== 'bram') {
      assert.notEqual(
        mesh.data.length,
        bramVerts,
        `spriteKey "${key}" accidentally fell back to Bram's 64-bit mesh`
      );
    }
  }
});

test('era-transition story cutscenes reference valid eras and realms', () => {
  const validEras = new Set(['8bit', '16bit', '32bit', '64bit']);
  for (const [id, cs] of Object.entries(STORY_CUTSCENES)) {
    assert.ok(validEras.has(cs.eraKey), `${id}: invalid eraKey "${cs.eraKey}"`);
    for (const beat of cs.beats) {
      if (beat.stageEra) {
        assert.ok(validEras.has(beat.stageEra), `${id}: invalid stageEra "${beat.stageEra}"`);
      }
      if (beat.eraTransition) {
        assert.ok(validEras.has(beat.eraTransition.fromEra), `${id}: invalid fromEra`);
        assert.ok(validEras.has(beat.eraTransition.toEra), `${id}: invalid toEra`);
      }
    }
  }
  // Era 16 -> 32 transition Beat 1 (Zenith after shattering Null's 16-Bit Throne) uses the Throne realm
  assert.equal(STORY_CUTSCENES['era-transition-32bit'].beats[0].stageRealm, 'realm-16-16-throne');
});
