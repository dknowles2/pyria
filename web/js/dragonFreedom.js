// Dragon Freedom Animation — the beat where a rescued Dragon Guardian actually
// leaves its vault: the lock cracks, the stone bursts into pixel shards, and the
// dragon climbs out and flies off over the realm.
//
// This module is deliberately pure: timing math plus one canvas draw call, no
// DOM, no audio, no i18n. The full-screen overlay that drives it lives in
// cutscene.js (`playDragonFreedom`), which already owns letterbox overlays,
// sound and the message catalog. Keeping the math here means the whole animation
// timeline is unit-tested in plain node with no browser stand-in
// (web/js/dragonFreedom.test.mjs).

// Logical stage the frame math is written against. The overlay canvas is twice
// this, drawn through a scale(2, 2), exactly like the cut-scene stage.
export const STAGE_W = 320;
export const STAGE_H = 148;

// Where the vault sits on that stage.
const VAULT_CX = 160;
const VAULT_FLOOR_Y = 126;
const VAULT_W = 78;
const VAULT_H = 76;
const VAULT_TOP_Y = VAULT_FLOOR_Y - VAULT_H;
const CAGED_CY = VAULT_TOP_Y + VAULT_H * 0.56;

/**
 * The five beats of the animation, in order. `sfx` names a sound the overlay
 * plays once when the beat starts; `caption` names a key in web/i18n/en.js.
 */
export const FREEDOM_PHASES = [
  { key: 'locked', ms: 1100, sfx: null, caption: 'freedom.caption.locked' },
  { key: 'crack', ms: 900, sfx: 'crack', caption: 'freedom.caption.crack' },
  { key: 'burst', ms: 600, sfx: 'burst', caption: 'freedom.caption.crack' },
  { key: 'rise', ms: 1500, sfx: 'rise', caption: 'freedom.caption.rise' },
  { key: 'soar', ms: 1700, sfx: 'soar', caption: 'freedom.caption.soar' },
];

/**
 * How long a caption must stay up to be readable by a 10-year-old. The beats
 * are shorter than that, so neighbouring beats share a caption where the line
 * still fits both; dragonFreedom.test.mjs holds this to it.
 */
export const MIN_CAPTION_MS = 1000;

export const FREEDOM_TOTAL_MS = FREEDOM_PHASES.reduce((sum, p) => sum + p.ms, 0);

/** Start time of each beat, so a lookup never re-adds the list. */
const PHASE_STARTS = (() => {
  const starts = [];
  let acc = 0;
  for (const phase of FREEDOM_PHASES) {
    starts.push(acc);
    acc += phase.ms;
  }
  return starts;
})();

const SOAR_START_MS = PHASE_STARTS[FREEDOM_PHASES.findIndex((p) => p.key === 'soar')];

/**
 * How long the single still frame is held when the player asked for less
 * motion. They still get the moment and the caption, with nothing flying.
 */
export const REDUCED_MOTION_HOLD_MS = 1600;

/**
 * Pixel shards the vault bursts into. Seeded by index rather than Math.random
 * so the burst looks the same every time and a test can assert on it.
 */
export const FREEDOM_SHARDS = Array.from({ length: 24 }, (_, i) => ({
  angle: (i / 24) * Math.PI * 2 + (i % 3) * 0.22,
  speed: 54 + ((i * 37) % 76),
  size: 2 + (i % 3),
  tone: i % 4,
}));

const SHARD_LIFE_MS = 1250;
const SHARD_GRAVITY = 54;

/**
 * Colors for the dragon's aura and the light leaking out of the vault, one entry
 * per `dragon.element` used anywhere in content/eras. A dragon whose element is
 * missing here would quietly fall back to Starlight and lose its own look, so
 * dragonFreedom.test.mjs checks the content against this list.
 */
const ELEMENT_TINTS = {
  Aether: { main: '#c4b5fd', glow: '#818cf8' },
  Alchemy: { main: '#a3e635', glow: '#22c55e' },
  Amber: { main: '#fbbf24', glow: '#f59e0b' },
  Brass: { main: '#eab308', glow: '#ca8a04' },
  Cloud: { main: '#e2e8f0', glow: '#cbd5e1' },
  Copper: { main: '#fb923c', glow: '#c2410c' },
  Crown: { main: '#f6c945', glow: '#fde047' },
  Crystal: { main: '#a5f3fc', glow: '#67e8f9' },
  Earth: { main: '#d97706', glow: '#a3e635' },
  Fire: { main: '#fb923c', glow: '#ef4444' },
  Forest: { main: '#4ade80', glow: '#bef264' },
  Glass: { main: '#bae6fd', glow: '#e0f2fe' },
  Granite: { main: '#94a3b8', glow: '#64748b' },
  Gravity: { main: '#818cf8', glow: '#4338ca' },
  Ice: { main: '#67e8f9', glow: '#e0f2fe' },
  Ink: { main: '#6366f1', glow: '#312e81' },
  Iron: { main: '#94a3b8', glow: '#475569' },
  Light: { main: '#fef08a', glow: '#fffbeb' },
  Lightning: { main: '#facc15', glow: '#38bdf8' },
  Magma: { main: '#f97316', glow: '#dc2626' },
  Metal: { main: '#cbd5e1', glow: '#94a3b8' },
  Prism: { main: '#f0abfc', glow: '#38bdf8' },
  Rainbow: { main: '#fb7185', glow: '#4ade80' },
  Sand: { main: '#fcd34d', glow: '#d97706' },
  Signal: { main: '#34d399', glow: '#22d3ee' },
  Silver: { main: '#e2e8f0', glow: '#94a3b8' },
  Sky: { main: '#7dd3fc', glow: '#38bdf8' },
  Starlight: { main: '#e879f9', glow: '#a855f7' },
  Steam: { main: '#e0f2fe', glow: '#94a3b8' },
  Stone: { main: '#a8a29e', glow: '#78716c' },
  Storm: { main: '#a5b4fc', glow: '#facc15' },
  Sun: { main: '#fbbf24', glow: '#fde047' },
  Tide: { main: '#22d3ee', glow: '#0ea5e9' },
  Time: { main: '#fcd34d', glow: '#a78bfa' },
  Void: { main: '#e879f9', glow: '#a855f7' },
  Water: { main: '#38bdf8', glow: '#2dd4bf' },
  Wind: { main: '#e2e8f0', glow: '#7dd3fc' },
};

/** Every element name that has its own aura, for tests and tooling. */
export const FREEDOM_ELEMENT_NAMES = Object.keys(ELEMENT_TINTS);

/** The aura colors for a dragon's element, falling back to Starlight. */
export function freedomTint(element) {
  return ELEMENT_TINTS[element] || ELEMENT_TINTS.Starlight;
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (p) => {
  const x = clamp01(p);
  return x * x * (3 - 2 * x);
};

/**
 * Where the dragon is along its flight out, for u (0 at liftoff, 1 at the end).
 *
 * It banks up and to the right but stays on the stage: the last frames are the
 * payoff, held under the "{dragon} is free!" line, so flying clean off the top
 * would leave the player looking at an empty sky.
 */
export function freedomSoarPoint(u) {
  const x = clamp01(u);
  return {
    cx: VAULT_CX + 74 * x * x,
    cy: VAULT_TOP_Y - 6 - 20 * Math.pow(x, 1.3) - Math.sin(x * Math.PI) * 6,
    size: 64 - 36 * smooth(x),
  };
}

/**
 * The whole animation state at `elapsedMs`. Everything the draw step needs,
 * and nothing it has to work out for itself.
 */
export function computeFreedomFrame(elapsedMs, opts = {}) {
  const reducedMotion = Boolean(opts.reducedMotion);
  const raw = Number(elapsedMs);
  const elapsed = Number.isFinite(raw) ? Math.max(0, raw) : 0;

  // Less motion: hold the instant the dragon is out and free, nothing moving.
  const clock = reducedMotion ? SOAR_START_MS : Math.min(FREEDOM_TOTAL_MS, elapsed);
  const done = reducedMotion
    ? elapsed >= REDUCED_MOTION_HOLD_MS
    : elapsed >= FREEDOM_TOTAL_MS;

  let idx = 0;
  while (idx < FREEDOM_PHASES.length - 1 && clock >= PHASE_STARTS[idx] + FREEDOM_PHASES[idx].ms) {
    idx += 1;
  }
  const phase = FREEDOM_PHASES[idx];
  const phaseProgress = clamp01((clock - PHASE_STARTS[idx]) / phase.ms);
  const after = (key) => clock >= PHASE_STARTS[FREEDOM_PHASES.findIndex((p) => p.key === key)];

  const burstStart = PHASE_STARTS[FREEDOM_PHASES.findIndex((p) => p.key === 'burst')];
  const sinceBurst = Math.max(0, clock - burstStart);

  // The vault: lit cracks spread, then the stone itself goes.
  let crackLevel = 0;
  let vaultAlpha = 1;
  if (phase.key === 'crack') crackLevel = smooth(phaseProgress);
  else if (after('crack')) crackLevel = 1;
  if (phase.key === 'burst') vaultAlpha = 1 - smooth(phaseProgress);
  else if (after('rise')) vaultAlpha = 0;

  // One white flash on the first frames of the burst.
  const flash = phase.key === 'burst' ? Math.max(0, 1 - phaseProgress * 2.6) : 0;

  // Screen shake while the stone strains, easing off after it gives.
  let shake = 0;
  if (phase.key === 'crack') shake = 1.8 * smooth(phaseProgress);
  else if (phase.key === 'burst') shake = 2.6 * (1 - phaseProgress);
  if (reducedMotion) shake = 0;

  // The dragon: curled and dim inside, then out, up and away.
  let cx = VAULT_CX;
  let cy = CAGED_CY;
  let size = 46;
  let alpha = 0.8;
  let flapSpeed = 0;
  let tilt = 0;
  if (phase.key === 'locked') {
    alpha = 0.8 + 0.1 * phaseProgress;
  } else if (phase.key === 'crack') {
    alpha = 0.9 + 0.1 * smooth(phaseProgress);
    size = 46 + 4 * smooth(phaseProgress);
    flapSpeed = 0.35 * phaseProgress;
  } else if (phase.key === 'burst') {
    alpha = 1;
    size = 50 + 6 * smooth(phaseProgress);
    cy = CAGED_CY - 6 * smooth(phaseProgress);
    flapSpeed = 0.6;
  } else if (phase.key === 'rise') {
    const p = smooth(phaseProgress);
    alpha = 1;
    size = 56 + 8 * p;
    cy = CAGED_CY - 6 - (CAGED_CY - 6 - (VAULT_TOP_Y - 6)) * p;
    flapSpeed = 1;
    tilt = -0.06 * p;
  } else {
    const point = freedomSoarPoint(phaseProgress);
    alpha = 1;
    cx = point.cx;
    cy = point.cy;
    size = point.size;
    flapSpeed = 1;
    tilt = -0.3 * smooth(phaseProgress);
  }

  // Shards only exist once the vault has given way, and they fade as they fall.
  const shardProgress = after('burst') ? clamp01(sinceBurst / SHARD_LIFE_MS) : 0;
  const shards = after('burst') && shardProgress < 1
    ? FREEDOM_SHARDS.map((shard) => {
        const sec = sinceBurst / 1000;
        return {
          x: VAULT_CX + Math.cos(shard.angle) * shard.speed * sec,
          y: CAGED_CY + Math.sin(shard.angle) * shard.speed * sec + SHARD_GRAVITY * sec * sec,
          size: shard.size,
          tone: shard.tone,
          alpha: 1 - shardProgress,
        };
      })
    : [];

  // The aura swells as the dragon gets its wings back, then settles as it flies.
  // Every beat is spelled out: letting 'locked' fall through to another branch
  // once opened the animation on a full-strength glow before anything happened.
  let aura = 0;
  if (phase.key === 'locked') aura = 0;
  else if (phase.key === 'crack') aura = 0.28 * smooth(phaseProgress);
  else if (phase.key === 'burst') aura = 0.28 + 0.42 * smooth(phaseProgress);
  else if (phase.key === 'rise') aura = 0.7 + 0.3 * smooth(phaseProgress);
  else aura = 1 - 0.6 * smooth(phaseProgress);

  // A light trail behind the dragon on the way out.
  const trail = phase.key === 'soar'
    ? [0.07, 0.14, 0.22, 0.31, 0.41]
        .map((back, i) => {
          const u = phaseProgress - back;
          if (u <= 0) return null;
          const point = freedomSoarPoint(u);
          return { x: point.cx, y: point.cy, size: 3 + (4 - i), alpha: 0.42 - i * 0.07 };
        })
        .filter(Boolean)
    : [];

  return {
    phase: phase.key,
    phaseIndex: idx,
    phaseProgress,
    captionKey: phase.caption,
    sfx: phase.sfx,
    progress: clamp01(clock / FREEDOM_TOTAL_MS),
    vaultAlpha,
    crackLevel,
    flash,
    shake,
    aura,
    shards,
    trail,
    dragon: { cx, cy, size, alpha, flapSpeed, tilt },
    done,
    reducedMotion,
  };
}

const SHARD_TONES = ['#f6c945', '#94a3b8', '#e0f2fe', '#7dd3fc'];

/**
 * Draws one frame of the animation onto a canvas context sized `w` x `h`.
 *
 * `sprites` is the live SpriteManager so the real era-authentic dragon sprite is
 * used; `drawDragonFallback` is handed in by the caller for the case where the
 * sprite sheet has not loaded yet, so this module stays free of imports.
 */
export function drawFreedomFrame(ctx, w, h, frame, opts = {}) {
  if (!ctx || !frame) return;
  const { sprites = null, spriteKey = null, eraKey = '8bit', element = 'Starlight' } = opts;
  const timeMs = Number(opts.timeMs) || 0;
  const drawDragonFallback = typeof opts.drawDragonFallback === 'function'
    ? opts.drawDragonFallback
    : null;
  const tint = freedomTint(element);
  const is64 = eraKey === '64bit';
  const left = VAULT_CX - VAULT_W / 2;

  ctx.save();
  ctx.scale(w / STAGE_W, h / STAGE_H);
  ctx.imageSmoothingEnabled = is64;

  if (sprites && typeof sprites.drawPortraitBackdrop === 'function') {
    sprites.drawPortraitBackdrop(ctx, STAGE_W, STAGE_H, eraKey, 'dragon');
  } else {
    ctx.fillStyle = '#090d1e';
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  }

  // Everything but the backdrop shakes together.
  const jitterX = frame.shake * Math.sin(timeMs * 0.085);
  const jitterY = frame.shake * Math.sin(timeMs * 0.127 + 1.1);
  ctx.save();
  ctx.translate(Math.round(jitterX), Math.round(jitterY));

  // 1. The stone shell, behind the dragon.
  if (frame.vaultAlpha > 0.01) {
    ctx.globalAlpha = frame.vaultAlpha;
    ctx.fillStyle = '#1b2240';
    ctx.fillRect(left, VAULT_TOP_Y, VAULT_W, VAULT_H);
    ctx.fillStyle = '#2b3566';
    ctx.fillRect(left + 4, VAULT_TOP_Y + 4, VAULT_W - 8, VAULT_H - 8);
    ctx.fillStyle = '#0a0e22';
    ctx.fillRect(left + 10, VAULT_TOP_Y + 10, VAULT_W - 20, VAULT_H - 20);
    ctx.globalAlpha = 1;
  }

  // 2. Aura behind the dragon: three soft rings rather than one flat disc, which
  //    read as a glow at this scale and need no gradient.
  if (frame.aura > 0.01) {
    const radius = 16 + frame.aura * 22;
    ctx.fillStyle = tint.glow;
    for (const [scale, alpha] of [[1, 0.1], [0.68, 0.12], [0.4, 0.16]]) {
      ctx.globalAlpha = frame.aura * alpha;
      ctx.beginPath();
      ctx.arc(frame.dragon.cx, frame.dragon.cy, radius * scale, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // 3. The light trail the dragon leaves on the way up.
  for (const dot of frame.trail) {
    ctx.globalAlpha = dot.alpha;
    ctx.fillStyle = tint.glow;
    ctx.fillRect(Math.round(dot.x - dot.size / 2), Math.round(dot.y - dot.size / 2), dot.size, dot.size);
  }
  ctx.globalAlpha = 1;

  // 4. The dragon.
  const d = frame.dragon;
  ctx.save();
  ctx.globalAlpha = d.alpha;
  ctx.translate(d.cx, d.cy);
  if (d.tilt) ctx.rotate(d.tilt);
  // Wing beat, as a small vertical bob the sprite sheet cannot do on its own.
  const beat = d.flapSpeed > 0 ? Math.sin(timeMs * 0.016 * (1 + d.flapSpeed * 2)) * 2 * d.flapSpeed : 0;
  const half = d.size / 2;
  let drew = false;
  if (sprites && typeof sprites.drawNpc === 'function' && spriteKey) {
    drew = sprites.drawNpc(ctx, spriteKey, eraKey, -half, -half + beat, d.size, d.size);
  }
  if (!drew && drawDragonFallback) {
    drawDragonFallback(ctx, spriteKey, -half, -half + beat, d.size, timeMs);
  }
  ctx.restore();
  ctx.globalAlpha = 1;

  // 5. The bars and the lock, in front of the dragon, so it reads as caged.
  if (frame.vaultAlpha > 0.01) {
    ctx.globalAlpha = frame.vaultAlpha;
    // Cold iron, not gold: a gold bar in front of a gold dragon (Spark, Aurelion)
    // made the caged dragon vanish into its own cage.
    for (let i = 0; i < 5; i += 1) {
      const bx = Math.round(left + 12 + i * ((VAULT_W - 27) / 4));
      ctx.fillStyle = '#9aa6c8';
      ctx.fillRect(bx, VAULT_TOP_Y + 10, 3, VAULT_H - 20);
      ctx.fillStyle = '#4b5a86';
      ctx.fillRect(bx + 2, VAULT_TOP_Y + 10, 1, VAULT_H - 20);
    }
    // Padlock on the bottom rail, clear of the dragon behind the bars.
    const lockY = VAULT_FLOOR_Y - 18;
    ctx.fillStyle = '#b4832a';
    ctx.fillRect(VAULT_CX - 6, lockY, 12, 11);
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(VAULT_CX - 3, lockY + 3, 6, 5);

    // Cracks: four lit seams spreading out of the lock, clipped to the stone.
    if (frame.crackLevel > 0.01) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, VAULT_TOP_Y, VAULT_W, VAULT_H);
      ctx.clip();
      ctx.strokeStyle = tint.main;
      ctx.lineWidth = 1 + frame.crackLevel * 2;
      ctx.globalAlpha = frame.vaultAlpha * (0.5 + frame.crackLevel * 0.5);
      const reach = frame.crackLevel * (VAULT_W / 2);
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        ctx.beginPath();
        ctx.moveTo(VAULT_CX, CAGED_CY);
        ctx.lineTo(VAULT_CX + dx * reach, CAGED_CY + dy * reach * 0.8);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // 6. The stone the vault broke into.
  for (const shard of frame.shards) {
    ctx.globalAlpha = shard.alpha;
    ctx.fillStyle = SHARD_TONES[shard.tone] || SHARD_TONES[0];
    ctx.fillRect(Math.round(shard.x), Math.round(shard.y), shard.size, shard.size);
  }
  ctx.globalAlpha = 1;

  ctx.restore();

  // The burst flash sits over everything, shake included.
  if (frame.flash > 0.01) {
    ctx.globalAlpha = frame.flash * 0.85;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}
