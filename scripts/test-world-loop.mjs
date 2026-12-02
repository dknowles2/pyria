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

/**
 * The guard module instance world.js actually talks to. Its import carries a
 * ?v= cache-busting query, and a specifier with a different query is a
 * different module instance with its own report log, so the version is read
 * out of world.js rather than written twice.
 */
async function importGuardAsWorldSeesIt() {
  const worldSrc = fs.readFileSync(path.resolve(__dirname, '..', 'web', 'js', 'world.js'), 'utf8');
  const spec = worldSrc.match(/from '\.\/(errorGuard\.js[^']*)'/);
  assert.ok(spec, 'world.js should import errorGuard.js');
  return import(`../web/js/${spec[1]}`);
}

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

// The freeze this guard exists for: main.js called tPlural() without importing
// it, so the label drawn for a rune-locked boss threw a ReferenceError inside
// onNearestEntityChange. startLoop() schedules the next frame at the end of its
// tick, so that one throw ended the frame chain and the game stopped dead.
test('a throwing host callback cannot stop the game loop', async () => {
  const env = installWorldGlobals();
  const consoleError = console.error;
  console.error = () => {};
  try {
    const { WorldEngine } = await import('../web/js/world.js');
    const { getErrorReports, resetErrorGuardForTests, setErrorNotifier } =
      await importGuardAsWorldSeesIt();
    resetErrorGuardForTests();
    let notices = 0;
    setErrorNotifier(() => {
      notices += 1;
    });

    let calls = 0;
    const world = new WorldEngine(makeCanvas(), makeSprites(), {
      onNearestEntityChange: () => {
        calls += 1;
        throw new ReferenceError('tPlural is not defined');
      },
    });
    const save = {
      heroName: 'Rowan',
      visualEra: '8bit',
      realmId: meadowMap.id,
      solvedTrials: [],
      completedTrials: [],
      openedChests: [],
      rescuedDragons: [],
      appearance: {},
    };
    world.loadMap(meadowMap, save);
    const spawnX = world.hero.x;
    const spawnY = world.hero.y;

    // Stand the hero on a marker so the nearest-entity callback fires.
    const marker = (meadowMap.entities || [])[0];
    assert.ok(marker, 'meadow map should have at least one entity');
    world.hero.x = marker.x + 0.5;
    world.hero.y = marker.y + 0.5;

    const clockAtThrow = world.time;
    env.stepFrame(50);
    assert.equal(calls, 1, 'the callback ran and threw');

    // The point of the guard: the loop is still scheduling frames, update()
    // still advances the world clock, and the engine's own bookkeeping carried
    // on past the broken callback.
    assert.ok(env.rafQueue.length > 0, 'loop must stay alive after a callback throws');
    for (let i = 0; i < 5; i++) env.stepFrame(50);
    assert.ok(world.time > clockAtThrow, 'update keeps running after a callback throws');
    assert.ok(env.rafQueue.length > 0, 'loop is still alive several frames later');

    // Walking away changes the nearest entity again, so the throwing callback
    // is reached a second time and still cannot stop anything.
    world.hero.x = spawnX;
    world.hero.y = spawnY;
    env.stepFrame(50);
    assert.equal(calls, 2, 'the callback is reached again after the first throw');

    world.keys.add('d');
    for (let i = 0; i < 5; i++) env.stepFrame(50);
    assert.ok(world.hero.x > spawnX, 'the keyboard still moves the hero');

    const reports = getErrorReports();
    assert.equal(reports.length, 1, 'the break is recorded once, not once per frame');
    assert.equal(reports[0].label, 'world.onNearestEntityChange');
    assert.equal(reports[0].message, 'ReferenceError: tPlural is not defined');
    assert.equal(notices, 1, 'the player is told once');

    world.destroy();
    resetErrorGuardForTests();
  } finally {
    console.error = consoleError;
    env.restore();
  }
});

test('a throwing renderer leaves movement and the loop working', async () => {
  const env = installWorldGlobals();
  const consoleError = console.error;
  console.error = () => {};
  try {
    const { WorldEngine } = await import('../web/js/world.js');
    const { getErrorReports, resetErrorGuardForTests } = await importGuardAsWorldSeesIt();
    resetErrorGuardForTests();

    const world = new WorldEngine(makeCanvas(), makeSprites(), {});
    world.loadMap(meadowMap, {
      heroName: 'Rowan',
      visualEra: '8bit',
      realmId: meadowMap.id,
      solvedTrials: [],
      completedTrials: [],
      openedChests: [],
      rescuedDragons: [],
      appearance: {},
    });
    world.render = () => {
      throw new TypeError('ctx is null');
    };

    const startX = world.hero.x;
    world.keys.add('d');
    for (let i = 0; i < 10; i++) env.stepFrame(50);

    assert.ok(env.rafQueue.length > 0, 'loop must stay alive while render throws');
    assert.ok(world.hero.x > startX, 'update still runs when render throws');
    const reports = getErrorReports();
    assert.equal(reports.length, 1, 'ten thrown frames collapse into one report');
    assert.equal(reports[0].label, 'world.render');
    assert.equal(reports[0].count, 10);

    world.destroy();
    resetErrorGuardForTests();
  } finally {
    console.error = consoleError;
    env.restore();
  }
});
