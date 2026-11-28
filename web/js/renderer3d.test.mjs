import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  renderIsometric32Bit,
  renderN643D,
  createIso32Projection,
  createN64Projection,
  pickEntityAtScreenPoint,
  getTileElevation,
  buildHeroModel,
  buildPipModel,
  buildNpcModel,
  buildDragonModel,
  drawHero3DPortrait,
  drawPip3DPortrait,
  drawNpc3DPortrait,
  drawHeroAndPip3DPreview,
} from './renderer3d.js';

if (!globalThis.localStorage) {
  globalThis.localStorage = { getItem: () => null, setItem: () => {} };
}
const { WorldEngine } = await import('./world.js');
const { SpriteManager } = await import('./sprites.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

function createMockCtx() {
  const ops = [];
  const makeGrad = () => ({ addColorStop: () => {} });
  const assertFinite = (...nums) => {
    for (const n of nums) {
      assert.ok(Number.isFinite(n), `Expected finite coordinate, got ${n}`);
    }
  };
  return {
    ops,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineJoin: 'miter',
    font: '12px monospace',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    imageSmoothingEnabled: false,
    save() {},
    restore() {},
    translate(x, y) { assertFinite(x, y); },
    rotate(a) { assertFinite(a); },
    scale(x, y) { assertFinite(x, y); },
    setLineDash() {},
    clip() {},
    beginPath() {},
    closePath() {},
    moveTo(x, y) { assertFinite(x, y); },
    lineTo(x, y) { assertFinite(x, y); },
    ellipse(x, y, rx, ry) { assertFinite(x, y, rx, ry); },
    arc(x, y, r) { assertFinite(x, y, r); },
    fill() { ops.push({ op: 'fill', style: this.fillStyle }); },
    stroke() { ops.push({ op: 'stroke', style: this.strokeStyle }); },
    fillRect(x, y, w, h) {
      assertFinite(x, y, w, h);
      ops.push({ op: 'fillRect', style: this.fillStyle });
    },
    clearRect(x, y, w, h) {
      assertFinite(x, y, w, h);
    },
    strokeRect(x, y, w, h) {
      assertFinite(x, y, w, h);
      ops.push({ op: 'strokeRect', style: this.strokeStyle });
    },
    fillText(txt, x, y) {
      assertFinite(x, y);
      ops.push({ op: 'fillText', txt });
    },
    drawImage() { ops.push({ op: 'drawImage' }); },
    createLinearGradient: makeGrad,
    createRadialGradient: makeGrad,
  };
}

function loadMap(realmFilename) {
  const p = path.join(ROOT, 'content', 'maps', realmFilename);
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function makeEngine(map, overrides = {}) {
  return {
    map,
    eraKey: '32bit',
    canvas: { width: 1000, height: 600 },
    hero: { x: map.spawn.x + 0.5, y: map.spawn.y + 0.5, dir: 'down', moving: false, frame: 0, moveX: 0, moveY: 0 },
    pip: { x: map.spawn.x - 0.4, y: map.spawn.y + 0.5, dir: 'down', frame: 0, moveX: 0, moveY: 0 },
    save: {
      appearance: {
        skin: 'warm_tan',
        hair: 'spiky',
        tunic: 'emerald',
        boots: 'boots_default',
        hat: null,
        cloak: null,
        shield: null,
        aura: null,
        pipScarf: null,
      },
    },
    time: 1.25,
    nearestEntity: null,
    _cam3d: null,
    ...overrides,
  };
}

test('32-bit isometric and 64-bit perspective projections invert cleanly', () => {
  const map = loadMap('realm-32-01-highlands.json');
  const engine = makeEngine(map);

  const iso = createIso32Projection(engine);
  for (const [wx, wy, wz] of [
    [9.5, 39.5, 1],
    [13.5, 37.5, 1],
    [18.2, 24.7, 2],
    [48.5, 8.5, 4],
  ]) {
    const scr = iso.project(wx, wy, wz);
    const inv = iso.unproject(scr.x, scr.y, wz);
    assert.ok(Math.abs(inv.wx - wx) < 1e-6);
    assert.ok(Math.abs(inv.wy - wy) < 1e-6);
  }

  const n64 = createN64Projection(engine);
  for (const [wx, wy, wz] of [
    [9.5, 39.5, 0.75],
    [13.5, 37.5, 0.75],
    [11.2, 34.4, 1.5],
  ]) {
    const scr = n64.project(wx, wy, wz);
    assert.ok(scr, 'expected point in front of N64 camera');
    const inv = n64.unproject(scr.sx, scr.sy, wz);
    assert.ok(inv);
    assert.ok(Math.abs(inv.wx - wx) < 1e-5);
    assert.ok(Math.abs(inv.wy - wy) < 1e-5);
  }
});

test('buildHeroModel & buildPipModel honor every save.appearance option and animate cleanly', () => {
  const baseAnchor = { x: 10, y: 20, z: 1 };

  // Compare hair styles
  const hairCounts = new Map();
  for (const hair of ['spiky', 'windswept', 'curly', 'braided', 'ponytail', 'cropped']) {
    const faces = buildHeroModel({ skin: 'warm_tan', hair, tunic: 'emerald' }, baseAnchor, Math.PI / 2, 0, false, 0);
    assert.ok(faces.length > 40, `hair=${hair} should generate rich 3D mesh`);
    hairCounts.set(hair, faces.length);
  }
  assert.ok(new Set(hairCounts.values()).size >= 4, 'hair styles should have distinct 3D geometry');

  // Dragon helm tucks hair cleanly
  const spikyNoHat = buildHeroModel({ skin: 'warm_tan', hair: 'spiky', hat: null }, baseAnchor, 0, 0, false, 0);
  const spikyHelm = buildHeroModel({ skin: 'warm_tan', hair: 'spiky', hat: 'hat_dragon_helm' }, baseAnchor, 0, 0, false, 0);
  assert.notEqual(spikyNoHat.length, spikyHelm.length);

  // All skin tones & tunics produce valid shaded faces
  const skinColors = new Set();
  for (const skin of ['ivory', 'peach', 'olive', 'warm_tan', 'bronze', 'deep_brown']) {
    for (const tunic of ['emerald', 'crimson', 'navy', 'amber', 'violet', 'slate']) {
      const faces = buildHeroModel(
        {
          skin,
          tunic,
          hair: 'windswept',
          boots: 'boots_swift',
          hat: 'hat_wizard_cap',
          cloak: 'cloak_tide',
          shield: 'shield_coral',
        },
        baseAnchor,
        0.7,
        1.2,
        true,
        2.0
      );
      assert.ok(faces.length > 60);
      for (const f of faces) {
        assert.ok(f.wPts.length >= 3);
        for (const [wx, wy, wz] of f.wPts) {
          assert.ok(Number.isFinite(wx) && Number.isFinite(wy) && Number.isFinite(wz));
        }
        skinColors.add(f.color);
      }
    }
  }
  assert.ok(skinColors.size > 15);

  // Walking animation changes limb vertex positions
  const standFaces = buildHeroModel({ skin: 'warm_tan', hair: 'spiky', tunic: 'emerald' }, baseAnchor, 0, 0, false, 0);
  const walkFaces = buildHeroModel({ skin: 'warm_tan', hair: 'spiky', tunic: 'emerald' }, baseAnchor, 0, Math.PI / 2, true, 0);
  assert.notDeepEqual(standFaces[0].wPts, walkFaces[0].wPts);

  // Pip with & without ember scarf
  const pipBare = buildPipModel({ pipScarf: null }, baseAnchor, Math.PI / 2, 1.0);
  const pipScarf = buildPipModel({ pipScarf: 'pip_scarf_ember' }, baseAnchor, Math.PI / 2, 1.0);
  assert.ok(pipScarf.length > pipBare.length, 'Pip ember scarf should add 3D collar & tail geometry');

  // NPCs & Dragons
  for (const npcKey of ['elder_ada', 'bram', 'lord_null']) {
    assert.ok(buildNpcModel(npcKey, baseAnchor, 1.0, 0.5).length > 20);
  }
  for (const dKey of ['emberwing', 'pebble', 'glacier', 'bramble', 'spark', 'mire']) {
    assert.ok(buildDragonModel(dKey, baseAnchor, 1.0, 0.5, false).length > 35);
    assert.ok(buildDragonModel(dKey, baseAnchor, 1.0, 0.5, true).length > 35);
  }
});

test('renderIsometric32Bit and renderN643D render all 32-bit biomes without errors', () => {
  const realms = [
    'realm-32-01-highlands.json',
    'realm-32-02-foundry.json',
    'realm-32-03-caverns.json',
    'realm-32-04-citadel.json',
    'realm-32-05-archives.json',
    'realm-32-06-bastion.json',
  ];
  for (const file of realms) {
    const map = loadMap(file);
    const engine = makeEngine(map, {
      save: {
        appearance: {
          skin: 'olive',
          hair: 'ponytail',
          tunic: 'crimson',
          boots: 'boots_swift',
          hat: 'hat_explorer',
          cloak: 'cloak_tide',
          shield: 'shield_oak',
          aura: 'aura_charisma_1',
          pipScarf: 'pip_scarf_ember',
        },
      },
      nearestEntity: map.entities[0] || null,
    });
    const ctx32 = createMockCtx();
    renderIsometric32Bit(engine, ctx32, new Map(), new Set(['trial-32-01-01']), new Set([map.entities.find((e) => e.type === 'chest')?.id]), new Set(['dragon-terracrest']));
    assert.ok(ctx32.ops.length > 200, `${file} should render rich geometry`);
    assert.ok(engine._cam3d?.eraKey === '32bit');

    engine.eraKey = '64bit';
    const ctx64 = createMockCtx();
    renderN643D(engine, ctx64, new Map(), new Set(), new Set(), new Set());
    assert.ok(ctx64.ops.length > 100);
    assert.ok(engine._cam3d?.eraKey === '64bit');
  }
});

test('pickEntityAtScreenPoint accurately hits entities on screen in 32-bit and 64-bit', () => {
  const map = loadMap('realm-32-01-highlands.json');
  const elderAda = map.entities.find((e) => e.id === 'npc-elder-ada');
  const bram = map.entities.find((e) => e.id === 'npc-bram');
  const chest1 = map.entities.find((e) => e.id === 'chest-realm-32-01-highlands-1');
  const vault = map.entities.find((e) => e.type === 'vault');
  assert.ok(elderAda && bram && chest1 && vault);

  // Place hero near Elder Ada & Bram (camp area)
  const engine = makeEngine(map, {
    eraKey: '32bit',
    hero: { x: 14.5, y: 39.2, dir: 'up', moving: false, frame: 0 },
  });
  const iso = createIso32Projection(engine);

  // Click directly on Elder Ada's torso/head (~24px above tile base)
  const adaElev = getTileElevation(map, elderAda.x, elderAda.y, map.layers.ground[elderAda.y][elderAda.x]);
  const adaPt = iso.project(elderAda.x + 0.5, elderAda.y + 0.5, adaElev);
  assert.equal(pickEntityAtScreenPoint(engine, adaPt.x, adaPt.y - 22)?.id, elderAda.id);

  // Click directly on Bram
  const bramElev = getTileElevation(map, bram.x, bram.y, map.layers.ground[bram.y][bram.x]);
  const bramPt = iso.project(bram.x + 0.5, bram.y + 0.5, bramElev);
  assert.equal(pickEntityAtScreenPoint(engine, bramPt.x + 4, bramPt.y - 18)?.id, bram.id);

  // Click on elevated Vault dragon (elev = 4) when hero stands on elevated sanctum
  engine.hero = { x: 46.5, y: 10.5, dir: 'up', moving: false, frame: 0 };
  const isoSanctum = createIso32Projection(engine);
  const vaultElev = getTileElevation(map, vault.x, vault.y, map.layers.ground[vault.y][vault.x]);
  const vaultPt = isoSanctum.project(vault.x + 0.5, vault.y + 0.5, vaultElev);
  assert.equal(pickEntityAtScreenPoint(engine, vaultPt.x, vaultPt.y - 28)?.id, vault.id);

  // Click empty ground far from any entity -> null
  const emptyPt = isoSanctum.project(46.5, 10.5, vaultElev);
  assert.equal(pickEntityAtScreenPoint(engine, emptyPt.x, emptyPt.y), null);

  // 64-bit perspective picking
  engine.eraKey = '64bit';
  engine.hero = { x: 14.5, y: 40.5, dir: 'up', moving: false, frame: 0 };
  const n64 = createN64Projection(engine);
  const ada64 = n64.project(elderAda.x + 0.5, elderAda.y + 0.5, adaElev * 0.75);
  assert.ok(ada64);
  assert.equal(pickEntityAtScreenPoint(engine, ada64.sx, ada64.sy - 20)?.id, elderAda.id);

  // Also test WorldEngine.prototype.pickEntityAtCanvasPoint integration directly
  const fakeWorld = {
    map,
    eraKey: '32bit',
    canvas: { width: 1000, height: 600 },
    hero: { x: 14.5, y: 39.2, dir: 'up', moving: false, frame: 0 },
    camera: { x: 0, y: 0 },
    _cam3d: null,
  };
  assert.equal(WorldEngine.prototype.pickEntityAtCanvasPoint.call(fakeWorld, adaPt.x, adaPt.y - 22)?.id, elderAda.id);
});

test('32-bit and 64-bit modal portraits, previews, and cutscene sprites render in 3D via SpriteManager', () => {
  const ctx = createMockCtx();
  const app = {
    skin: 'warm_tan',
    hair: 'spiky',
    tunic: 'emerald',
    boots: 'boots_swift',
    hat: 'hat_explorer',
    cloak: 'cloak_tide',
    shield: 'shield_oak',
    aura: 'aura_charisma_1',
    pipScarf: 'pip_scarf_ember',
  };

  drawHero3DPortrait(ctx, app, 'right', 2, 0, 0, 60, 60, 1.5);
  drawPip3DPortrait(ctx, app, 'right', 2, 0, 0, 32, 32, 1.5);
  drawNpc3DPortrait(ctx, 'elder_ada', 0, 0, 48, 48, 1.5, { direction: 'down' });
  drawNpc3DPortrait(ctx, 'emberwing', 0, 0, 64, 64, 1.5, { direction: 'left', rescued: true });
  assert.ok(ctx.ops.length > 100);

  const mockCanvas = { width: 160, height: 112, getContext: () => createMockCtx() };
  drawHeroAndPip3DPreview(mockCanvas, app, '32bit', 'down', 1, 2.0);
  drawHeroAndPip3DPreview(mockCanvas, app, '64bit', 'left', 1, 2.0);

  // SpriteManager delegates 32bit/64bit to 3D renderers without needing 2D image assets
  const sm = new SpriteManager({ eras: {}, layers: {}, layerOrder: { default: [], up: [] } }, { eras: {} });
  const smCtx = createMockCtx();
  sm.drawHero(smCtx, app, '32bit', 'down', 0, 0, 0, 48, 48);
  sm.drawPip(smCtx, app, '32bit', 'right', 1, 0, 0, 32, 32);
  assert.equal(sm.drawNpc(smCtx, 'bram', '32bit', 0, 0, 48, 48), true);
  assert.equal(sm.drawNpc(smCtx, 'pebble', '64bit', 0, 0, 64, 64, { direction: 'left' }), true);
  assert.ok(smCtx.ops.length > 120);
});

test('32-bit isometric minimap renders elevated terrain diorama, viewfinder, and clickable markers', () => {
  const map = loadMap('realm-32-01-highlands.json');
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement: () => ({ width: 0, height: 0, getContext: () => createMockCtx() }),
  };
  try {
    const fakeWorld = {
      map,
      eraKey: '32bit',
      canvas: { width: 960, height: 600 },
      hero: { x: 6.5, y: 6.5, dir: 'right', moveX: 1, moveY: 0 },
      pip: { x: 5.7, y: 6.5, dir: 'right' },
      save: { foundEasterEggs: [] },
      time: 1.5,
      minimapCanvas: null,
      minimapCacheKey: null,
      minimapRect: null,
      minimapMarkers: [],
      autoPath: { index: 0, waypoints: [{ x: 7.5, y: 6.5 }, { x: 8.5, y: 6.5 }] },
      getEffectiveGroundTile(x, y, overrides) {
        const ov = overrides.get(`${x},${y}`);
        if (ov && ov.layer === 'ground') return ov.tile;
        return this.map.layers.ground[y]?.[x] || 'grass';
      },
      getEffectiveDecorTile(x, y, overrides) {
        const ov = overrides.get(`${x},${y}`);
        if (ov && ov.layer === 'decor') return ov.tile;
        return this.map.layers.decor[y]?.[x] || null;
      },
      getIso32MinimapMetrics: WorldEngine.prototype.getIso32MinimapMetrics,
      ensureIso32MinimapCache: WorldEngine.prototype.ensureIso32MinimapCache,
      renderIso32Minimap: WorldEngine.prototype.renderIso32Minimap,
    };

    const ctx = createMockCtx();
    WorldEngine.prototype.renderMinimap.call(fakeWorld, ctx, new Map(), new Set(), new Set(), 0, 0);

    assert.ok(fakeWorld.minimapRect, 'sets minimapRect');
    assert.ok(fakeWorld.minimapRect.w > 100 && fakeWorld.minimapRect.h > 70, 'minimap has expected diorama dimensions');
    assert.ok(fakeWorld.minimapCanvas, 'caches 2x offscreen 32-bit isometric diorama');
    assert.ok(fakeWorld.minimapMarkers.length >= 2, 'registers clickable trial & vault markers in isometric coordinates');
    for (const mk of fakeWorld.minimapMarkers) {
      assert.ok(
        mk.x >= fakeWorld.minimapRect.x && mk.x <= fakeWorld.minimapRect.x + fakeWorld.minimapRect.w,
        'marker x lies inside minimap bounds'
      );
      assert.ok(
        mk.y >= fakeWorld.minimapRect.y && mk.y <= fakeWorld.minimapRect.y + fakeWorld.minimapRect.h,
        'marker y lies inside minimap bounds'
      );
    }
    assert.ok(ctx.ops.length > 60, 'draws frame, diorama, viewfinder, path, markers, Pip, and hero chevron');
    const cachedMetrics = fakeWorld.minimapIsoMetrics;
    assert.ok(cachedMetrics, 'caches minimapIsoMetrics');
    WorldEngine.prototype.renderMinimap.call(fakeWorld, createMockCtx(), new Map(), new Set(), new Set(), 0, 0);
    assert.equal(fakeWorld.minimapIsoMetrics, cachedMetrics, 'reuses cached minimapIsoMetrics when cache key is unchanged');

    // 64-bit WebGL active should not fall back to Canvas 2D projection on empty space
    fakeWorld.eraKey = '64bit';
    fakeWorld._n64UsingWebGL = true;
    assert.equal(WorldEngine.prototype.pickEntityAtCanvasPoint.call(fakeWorld, 10, 10), null);
  } finally {
    globalThis.document = prevDoc;
  }
});
