import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FREEDOM_ELEMENT_NAMES,
  MIN_CAPTION_MS,
  FREEDOM_PHASES,
  FREEDOM_SHARDS,
  FREEDOM_TOTAL_MS,
  REDUCED_MOTION_HOLD_MS,
  STAGE_H,
  STAGE_W,
  computeFreedomFrame,
  drawFreedomFrame,
  freedomSoarPoint,
  freedomTint,
} from './dragonFreedom.js';
import { messages as englishMessages } from '../i18n/en.js';

/** Start time of each beat, derived the same way the module does. */
function phaseStart(key) {
  let acc = 0;
  for (const phase of FREEDOM_PHASES) {
    if (phase.key === key) return acc;
    acc += phase.ms;
  }
  throw new Error(`no phase ${key}`);
}

test('the five beats run in order and add up to the exported total', () => {
  assert.deepEqual(
    FREEDOM_PHASES.map((p) => p.key),
    ['locked', 'crack', 'burst', 'rise', 'soar']
  );
  assert.equal(
    FREEDOM_TOTAL_MS,
    FREEDOM_PHASES.reduce((sum, p) => sum + p.ms, 0)
  );
  // Long enough to read, short enough that a 10-year-old is not waiting around.
  assert.ok(FREEDOM_TOTAL_MS >= 4000 && FREEDOM_TOTAL_MS <= 9000, `${FREEDOM_TOTAL_MS}ms`);
});

test('every beat lands on its own phase at its start and just before its end', () => {
  for (const phase of FREEDOM_PHASES) {
    const start = phaseStart(phase.key);
    assert.equal(computeFreedomFrame(start).phase, phase.key, `${phase.key} at start`);
    assert.equal(
      computeFreedomFrame(start + phase.ms - 1).phase,
      phase.key,
      `${phase.key} at end`
    );
  }
});

test('each beat names a caption key the English catalog defines', () => {
  for (const phase of FREEDOM_PHASES) {
    assert.equal(
      typeof englishMessages[phase.caption],
      'string',
      `web/i18n/en.js is missing ${phase.caption}`
    );
  }
  // The final line is the payoff, so it has to name the dragon.
  assert.match(englishMessages['freedom.caption.soar'], /\{dragon\}/);
  assert.match(englishMessages['freedom.title'], /\{dragon\}/);
});

test('each caption stays up long enough for a 10-year-old to read it', () => {
  // Beats that share a caption leave it on screen, so measure the run, not the beat.
  const runs = [];
  for (const phase of FREEDOM_PHASES) {
    const last = runs[runs.length - 1];
    if (last && last.caption === phase.caption) last.ms += phase.ms;
    else runs.push({ caption: phase.caption, ms: phase.ms });
  }
  for (const run of runs) {
    assert.ok(
      run.ms >= MIN_CAPTION_MS,
      `${run.caption} is only up for ${run.ms}ms (minimum ${MIN_CAPTION_MS}ms)`
    );
  }
  // The payoff line gets the longest hold of the lot.
  const soar = runs[runs.length - 1];
  assert.equal(soar.caption, 'freedom.caption.soar');
  assert.ok(runs.every((r) => r.ms <= soar.ms), 'the "is free" line should hold longest');
});

test('a clock outside the animation clamps instead of running past the end', () => {
  const before = computeFreedomFrame(-5000);
  assert.equal(before.phase, 'locked');
  assert.equal(before.done, false);

  const after = computeFreedomFrame(FREEDOM_TOTAL_MS + 10000);
  assert.equal(after.phase, 'soar');
  assert.equal(after.phaseProgress, 1);
  assert.equal(after.done, true);

  // Nothing bogus from a caller with no clock.
  for (const bad of [undefined, null, NaN, 'soon']) {
    const frame = computeFreedomFrame(bad);
    assert.equal(frame.phase, 'locked');
    assert.equal(frame.done, false);
  }
});

test('the vault holds, then cracks, then is gone for good', () => {
  const crackStart = phaseStart('crack');
  const burstStart = phaseStart('burst');
  const riseStart = phaseStart('rise');

  assert.equal(computeFreedomFrame(0).crackLevel, 0);
  assert.equal(computeFreedomFrame(0).vaultAlpha, 1);

  // Cracks widen across the crack beat and stay wide once it ends.
  const midCrack = computeFreedomFrame(crackStart + 550).crackLevel;
  assert.ok(midCrack > 0 && midCrack < 1, `mid-crack ${midCrack}`);
  assert.equal(computeFreedomFrame(burstStart).crackLevel, 1);
  assert.equal(computeFreedomFrame(burstStart).vaultAlpha, 1);

  // The stone fades out over the burst and never comes back.
  const midBurst = computeFreedomFrame(burstStart + 350).vaultAlpha;
  assert.ok(midBurst > 0 && midBurst < 1, `mid-burst ${midBurst}`);
  assert.equal(computeFreedomFrame(riseStart).vaultAlpha, 0);
  assert.equal(computeFreedomFrame(FREEDOM_TOTAL_MS).vaultAlpha, 0);
});

test('the shards only fly once the vault bursts, spread outward, and fade away', () => {
  assert.equal(computeFreedomFrame(0).shards.length, 0);
  assert.equal(computeFreedomFrame(phaseStart('crack') + 500).shards.length, 0);

  const burstStart = phaseStart('burst');
  const early = computeFreedomFrame(burstStart + 120).shards;
  const later = computeFreedomFrame(burstStart + 600).shards;
  assert.equal(early.length, FREEDOM_SHARDS.length);
  assert.equal(later.length, FREEDOM_SHARDS.length);

  const spread = (shards) => {
    const cx = STAGE_W / 2;
    return shards.reduce((sum, s) => sum + Math.abs(s.x - cx), 0) / shards.length;
  };
  assert.ok(spread(later) > spread(early), 'shards should keep moving outward');
  assert.ok(later[0].alpha < early[0].alpha, 'shards should fade as they fall');

  // They are cleaned up well before the animation ends.
  assert.equal(computeFreedomFrame(FREEDOM_TOTAL_MS).shards.length, 0);
});

test('the dragon climbs out of the vault and shrinks into the distance', () => {
  const caged = computeFreedomFrame(0).dragon;
  const risen = computeFreedomFrame(phaseStart('soar') - 1).dragon;
  const gone = computeFreedomFrame(FREEDOM_TOTAL_MS).dragon;

  // Dim and small while shut in, bright and big once out.
  assert.ok(caged.alpha < 1, `caged alpha ${caged.alpha}`);
  assert.equal(risen.alpha, 1);
  assert.ok(risen.cy < caged.cy, 'the dragon should end up above where it was caged');
  assert.ok(risen.size > caged.size, 'the dragon should look bigger once it is out');

  // Then it flies off: up, to the side, and smaller.
  assert.ok(gone.cy < risen.cy, 'it should keep climbing on the way out');
  assert.ok(gone.cx > risen.cx, 'it should fly off to the side');
  assert.ok(gone.size < risen.size, 'it should shrink into the distance');

  // It stays on the stage the whole way: the last frames are held under the
  // "is free" line, so a dragon that flew out of shot would leave empty sky.
  for (let ms = 0; ms <= FREEDOM_TOTAL_MS; ms += 50) {
    const d = computeFreedomFrame(ms).dragon;
    const half = d.size / 2;
    assert.ok(d.cx - half > 0 && d.cx + half < STAGE_W, `x ${d.cx} at ${ms}ms`);
    assert.ok(d.cy - half > 0 && d.cy + half < STAGE_H, `y ${d.cy} at ${ms}ms`);
  }
});

test('the flight out is a smooth climb with a trail behind it', () => {
  const start = freedomSoarPoint(0);
  const end = freedomSoarPoint(1);
  assert.equal(start.cx, STAGE_W / 2);
  assert.ok(end.cy < start.cy && end.cx > start.cx && end.size < start.size);

  // Values outside 0..1 clamp rather than flying off to nonsense.
  assert.deepEqual(freedomSoarPoint(-3), freedomSoarPoint(0));
  assert.deepEqual(freedomSoarPoint(9), freedomSoarPoint(1));

  // No trail before liftoff, a trail during it.
  assert.equal(computeFreedomFrame(phaseStart('rise') + 100).trail.length, 0);
  const trail = computeFreedomFrame(phaseStart('soar') + 900).trail;
  assert.ok(trail.length >= 3, `trail length ${trail.length}`);
  for (const dot of trail) {
    assert.ok(dot.alpha > 0 && dot.alpha <= 1);
  }
});

test('the glow starts off, swells as the dragon gets free, then settles', () => {
  assert.equal(computeFreedomFrame(0).aura, 0, 'nothing should glow before anything happens');
  const crack = computeFreedomFrame(phaseStart('crack') + 1000).aura;
  const rise = computeFreedomFrame(phaseStart('rise') + 1400).aura;
  const soar = computeFreedomFrame(FREEDOM_TOTAL_MS).aura;
  assert.ok(crack > 0 && crack < rise, `crack ${crack} vs rise ${rise}`);
  assert.ok(rise > 0.9, `rise ${rise}`);
  assert.ok(soar < rise, 'the glow should settle once the dragon is clear');
  assert.ok(soar > 0, 'the freed dragon should still glow a little');
});

test('the shake only happens while the stone is giving way', () => {
  assert.equal(computeFreedomFrame(0).shake, 0);
  assert.ok(computeFreedomFrame(phaseStart('crack') + 900).shake > 0);
  assert.ok(computeFreedomFrame(phaseStart('burst') + 50).shake > 0);
  assert.equal(computeFreedomFrame(phaseStart('rise') + 200).shake, 0);
  assert.equal(computeFreedomFrame(phaseStart('soar') + 200).shake, 0);
});

test('the burst flash is one short pop, not a long white screen', () => {
  const burstStart = phaseStart('burst');
  assert.equal(computeFreedomFrame(burstStart - 1).flash, 0);
  assert.ok(computeFreedomFrame(burstStart).flash > 0.9);
  assert.equal(computeFreedomFrame(burstStart + 400).flash, 0);
});

test('less motion holds one still frame of the freed dragon and nothing moves', () => {
  const still = computeFreedomFrame(0, { reducedMotion: true });
  assert.equal(still.reducedMotion, true);
  assert.equal(still.phase, 'soar');
  assert.equal(still.phaseProgress, 0);
  assert.equal(still.shake, 0);
  assert.equal(still.vaultAlpha, 0);
  assert.equal(still.trail.length, 0);
  assert.equal(still.captionKey, 'freedom.caption.soar');
  assert.equal(still.done, false);

  // The frame does not drift as the clock runs; it just finishes after the hold.
  const later = computeFreedomFrame(REDUCED_MOTION_HOLD_MS - 1, { reducedMotion: true });
  assert.deepEqual(later.dragon, still.dragon);
  assert.equal(later.done, false);
  assert.equal(computeFreedomFrame(REDUCED_MOTION_HOLD_MS, { reducedMotion: true }).done, true);
});

test('every dragon element has an aura color, and an unknown one still gets one', () => {
  for (const element of FREEDOM_ELEMENT_NAMES) {
    const tint = freedomTint(element);
    assert.match(tint.main, /^#[0-9a-f]{6}$/i, element);
    assert.match(tint.glow, /^#[0-9a-f]{6}$/i, element);
  }
  assert.deepEqual(freedomTint('Pudding'), freedomTint('Starlight'));
  assert.deepEqual(freedomTint(undefined), freedomTint('Starlight'));
});

test('every dragon element in content has its own aura, not the Starlight fallback', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const erasDir = path.join(rootDir, 'content/eras');
  const known = new Set(FREEDOM_ELEMENT_NAMES);
  const seen = new Set();
  for (const file of fs.readdirSync(erasDir)) {
    const era = JSON.parse(fs.readFileSync(path.join(erasDir, file), 'utf8'));
    for (const realm of era.realms || []) {
      const element = realm?.dragon?.element;
      if (!element) continue;
      seen.add(element);
      assert.ok(
        known.has(element),
        `${realm.id} dragon element "${element}" has no aura in dragonFreedom.js ELEMENT_TINTS`
      );
    }
  }
  assert.ok(seen.size > 20, `only saw ${seen.size} distinct dragon elements`);
});

test('drawFreedomFrame paints every beat through a canvas context without blowing up', () => {
  const calls = [];
  const record = (name) => (...args) => calls.push([name, ...args]);
  const ctx = {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    imageSmoothingEnabled: false,
    save: record('save'),
    restore: record('restore'),
    scale: record('scale'),
    translate: record('translate'),
    rotate: record('rotate'),
    fillRect: record('fillRect'),
    beginPath: record('beginPath'),
    arc: record('arc'),
    moveTo: record('moveTo'),
    lineTo: record('lineTo'),
    stroke: record('stroke'),
    fill: record('fill'),
    rect: record('rect'),
    clip: record('clip'),
  };

  const sprites = {
    drawnKeys: [],
    drawPortraitBackdrop: record('backdrop'),
    drawNpc(_c, key) {
      this.drawnKeys.push(key);
      return true;
    },
  };

  for (const phase of FREEDOM_PHASES) {
    calls.length = 0;
    const frame = computeFreedomFrame(phaseStart(phase.key) + 10);
    drawFreedomFrame(ctx, 640, 296, frame, {
      sprites,
      spriteKey: 'spark',
      eraKey: '8bit',
      element: 'Lightning',
      timeMs: 400,
    });
    // save/restore stay balanced, so the overlay never leaks canvas state.
    const saves = calls.filter((c) => c[0] === 'save').length;
    const restores = calls.filter((c) => c[0] === 'restore').length;
    assert.equal(saves, restores, `${phase.key} left the context unbalanced`);
    assert.ok(calls.some((c) => c[0] === 'scale'), `${phase.key} did not scale to the stage`);
    assert.equal(ctx.globalAlpha, 1, `${phase.key} left globalAlpha changed`);
  }
  assert.ok(sprites.drawnKeys.every((k) => k === 'spark'));
  assert.equal(sprites.drawnKeys.length, FREEDOM_PHASES.length);
});

test('drawFreedomFrame falls back to the procedural dragon when the sheet is not loaded', () => {
  const noop = () => {};
  const ctx = {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    imageSmoothingEnabled: false,
    save: noop,
    restore: noop,
    scale: noop,
    translate: noop,
    rotate: noop,
    fillRect: noop,
    beginPath: noop,
    arc: noop,
    moveTo: noop,
    lineTo: noop,
    stroke: noop,
    fill: noop,
    rect: noop,
    clip: noop,
  };
  const sprites = { drawPortraitBackdrop: noop, drawNpc: () => false };
  let fallbackCalls = 0;
  drawFreedomFrame(ctx, 640, 296, computeFreedomFrame(0), {
    sprites,
    spriteKey: 'nova',
    drawDragonFallback: () => {
      fallbackCalls += 1;
    },
  });
  assert.equal(fallbackCalls, 1);

  // No sprites and no fallback at all is still not a crash.
  drawFreedomFrame(ctx, 640, 296, computeFreedomFrame(0), {});
  // A missing context or frame is a no-op rather than a thrown error.
  drawFreedomFrame(null, 640, 296, computeFreedomFrame(0), {});
  drawFreedomFrame(ctx, 640, 296, null, {});
});
