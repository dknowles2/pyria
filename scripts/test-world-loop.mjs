import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MEADOW_MAP_PATH = path.resolve(__dirname, '..', 'content', 'maps', 'realm-01-meadow.json');

function makeCtx() {
  return new Proxy(
    {
      canvas: { width: 800, height: 600 },
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      font: '12px sans-serif',
      textAlign: 'left',
      textBaseline: 'top',
      globalAlpha: 1,
      imageSmoothingEnabled: false,
      shadowColor: 'transparent',
      shadowBlur: 0,
      shadowOffsetX: 0,
      shadowOffsetY: 0,
      lineCap: 'butt',
      lineJoin: 'miter',
      globalCompositeOperation: 'source-over',
      measureText: (t) => ({ width: String(t).length * 7 }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
    },
    {
      get(target, prop) {
        if (prop in target) return target[prop];
        return () => {};
      },
    }
  );
}

function makeCanvas() {
  const ctx = makeCtx();
  return {
    width: 800,
    height: 600,
    style: {},
    parentElement: { clientWidth: 800, clientHeight: 600 },
    getContext: (type) => (type === '2d' ? ctx : null),
    addEventListener() {},
    removeEventListener() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
  };
}

function makeSprites() {
  return {
    preloadCore() {},
    hasTile: () => true,
    getTileVariantId: (id) => id,
    drawTile() {},
    drawHero() {},
    drawPip() {},
    drawEntity() {},
    drawNpc() {},
    drawDragon() {},
    getSprite() {
      return null;
    },
  };
}

function installWorldGlobals() {
  const saved = {
    localStorage: Object.getOwnPropertyDescriptor(globalThis, 'localStorage'),
    window: Object.getOwnPropertyDescriptor(globalThis, 'window'),
    document: Object.getOwnPropertyDescriptor(globalThis, 'document'),
    requestAnimationFrame: Object.getOwnPropertyDescriptor(globalThis, 'requestAnimationFrame'),
    cancelAnimationFrame: Object.getOwnPropertyDescriptor(globalThis, 'cancelAnimationFrame'),
    performance: Object.getOwnPropertyDescriptor(globalThis, 'performance'),
  };

  const rafQueue = [];
  let nextRafId = 1;
  let nowMs = 1000;

  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    writable: true,
    value: { getItem() { return null; }, setItem() {} },
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    writable: true,
    value: {
      addEventListener() {},
      removeEventListener() {},
      devicePixelRatio: 1,
    },
  });
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    writable: true,
    value: {
      createElement() {
        return makeCanvas();
      },
      querySelector() {
        return null;
      },
      getElementById() {
        return null;
      },
      activeElement: null,
    },
  });
  Object.defineProperty(globalThis, 'requestAnimationFrame', {
    configurable: true,
    writable: true,
    value: (cb) => {
      const id = nextRafId++;
      rafQueue.push({ id, cb });
      return id;
    },
  });
  Object.defineProperty(globalThis, 'cancelAnimationFrame', {
    configurable: true,
    writable: true,
    value: (id) => {
      const idx = rafQueue.findIndex((item) => item.id === id);
      if (idx >= 0) rafQueue.splice(idx, 1);
    },
  });
  Object.defineProperty(globalThis, 'performance', {
    configurable: true,
    writable: true,
    value: { now: () => nowMs },
  });

  return {
    rafQueue,
    stepFrame(dtMs = 50) {
      assert.ok(rafQueue.length > 0, 'game loop must keep scheduling requestAnimationFrame');
      const next = rafQueue.shift();
      nowMs += dtMs;
      next.cb(nowMs);
    },
    restore() {
      for (const [key, desc] of Object.entries(saved)) {
        if (desc) {
          Object.defineProperty(globalThis, key, desc);
        } else {
          delete globalThis[key];
        }
      }
    },
  };
}

const meadowMap = JSON.parse(fs.readFileSync(MEADOW_MAP_PATH, 'utf8'));

test('WorldEngine game loop moves the hero across frames for all boot tiers without throwing', async () => {
  const env = installWorldGlobals();
  try {
    const { WorldEngine } = await import('../web/js/world.js');
    const tiers = [
      { boots: 'boots_default', expectedCooldown: 0.28 },
      { boots: 'boots_swift', expectedCooldown: 0.2 },
      { boots: 'boots_sky', expectedCooldown: 0.2 },
      { boots: 'boots_starlight', expectedCooldown: 0.2 },
    ];

    const distances = [];
    for (const tier of tiers) {
      const world = new WorldEngine(makeCanvas(), makeSprites(), {});
      const save = {
        heroName: 'Rowan',
        visualEra: '8bit',
        realmId: meadowMap.id,
        solvedTrials: [],
        completedTrials: [],
        openedChests: [],
        rescuedDragons: [],
        appearance: { boots: tier.boots },
      };
      world.loadMap(meadowMap, save);
      const startX = world.hero.x;

      world.keys.add('d');
      env.stepFrame(50);
      assert.ok(world.hero.x > startX, `hero should move right on first frame for ${tier.boots}`);
      assert.equal(world.hero.stepSoundCooldown, tier.expectedCooldown, `stepSoundCooldown for ${tier.boots}`);
      assert.ok(env.rafQueue.length > 0, `loop must stay alive after first step for ${tier.boots}`);

      const afterFirstX = world.hero.x;
      env.stepFrame(50);
      assert.ok(world.hero.x > afterFirstX, `hero should continue moving on second frame for ${tier.boots}`);
      assert.ok(world.trail.length >= 2, 'hero trail should record movement');

      distances.push(world.hero.x - startX);
      world.destroy();
    }

    for (let i = 1; i < distances.length; i++) {
      assert.ok(
        distances[i] > distances[i - 1],
        `higher boot tier should move faster: ${JSON.stringify(distances)}`
      );
    }
  } finally {
    env.restore();
  }
});

test('WorldEngine respects pause lock, collision boundaries, and virtual thumbstick movement', async () => {
  const env = installWorldGlobals();
  try {
    const { WorldEngine } = await import('../web/js/world.js');
    const openMap = {
      id: 'test-map',
      name: 'Test Map',
      width: 5,
      height: 5,
      spawn: { x: 2, y: 2 },
      layers: {
        ground: Array.from({ length: 5 }, () => Array(5).fill('grass')),
        decor: Array.from({ length: 5 }, () => Array(5).fill(null)),
        collision: [
          [1, 1, 1, 1, 1],
          [1, 0, 0, 0, 1],
          [1, 0, 0, 0, 1],
          [1, 0, 0, 0, 1],
          [1, 1, 1, 1, 1],
        ],
      },
      entities: [],
      regions: [],
    };
    const save = {
      heroName: 'Rowan',
      visualEra: '8bit',
      realmId: openMap.id,
      solvedTrials: [],
      completedTrials: [],
      openedChests: [],
      rescuedDragons: [],
      appearance: { boots: 'boots_default' },
    };

    const world = new WorldEngine(makeCanvas(), makeSprites(), {});
    world.loadMap(openMap, save);

    world.setPaused(true);
    world.keys.add('d');
    const pausedX = world.hero.x;
    env.stepFrame(50);
    assert.equal(world.hero.x, pausedX, 'hero should not move while paused');

    world.setPaused(false);
    world.setVirtualVector(1, 0);
    for (let i = 0; i < 20; i++) env.stepFrame(50);
    assert.ok(world.hero.x > pausedX, 'virtual vector should move hero right');
    assert.ok(world.hero.x < 4.0, 'collision boundary should keep hero inside walkable tiles');
    const clampedX = world.hero.x;
    env.stepFrame(50);
    assert.equal(world.hero.x, clampedX, 'hero should remain stopped at the wall');

    world.destroy();
  } finally {
    env.restore();
  }
});
