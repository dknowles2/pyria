// Animated 8-Bit Boss Arena Renderer, Procedural Boss Sprites & Step-by-Step Action Playback

import { t } from './i18n.js?v=20261130c';

import { audio } from './audio.js?v=20261127i';
import { arenaForTest, formatTestVars } from './bossTests.js?v=20261130a';

const TILE_PX = 40;

const ELEMENT_COLORS = {
  Lightning: { main: '#facc15', glow: '#38bdf8', dark: '#854d0e' },
  Earth: { main: '#d97706', glow: '#a3e635', dark: '#57534e' },
  Fire: { main: '#fb923c', glow: '#ef4444', dark: '#7c2d12' },
  Ice: { main: '#67e8f9', glow: '#e0f2fe', dark: '#0e7490' },
  Forest: { main: '#4ade80', glow: '#bef264', dark: '#14532d' },
  Water: { main: '#38bdf8', glow: '#2dd4bf', dark: '#0c4a6e' },
  Wind: { main: '#e2e8f0', glow: '#7dd3fc', dark: '#334155' },
  Starlight: { main: '#e879f9', glow: '#a855f7', dark: '#4c1d95' },
  Void: { main: '#e879f9', glow: '#a855f7', dark: '#4c1d95' },
};

const THEME_TILES = {
  meadow: { floor: 'grass', wall: 'tree', floorBg: '#1c4d2e', wallBg: '#102a1d' },
  ruins: { floor: 'stone_floor', wall: 'stone_wall', floorBg: '#374151', wallBg: '#1f2937' },
  cavern: { floor: 'stone_floor', wall: 'obsidian_wall', floorBg: '#3b1d1a', wallBg: '#5c1a12' },
  hollow: { floor: 'ice_floor', wall: 'ice_wall', floorBg: '#164e63', wallBg: '#0c2d48' },
  woods: { floor: 'grass', wall: 'tree', floorBg: '#143d27', wallBg: '#0a2216' },
  crypt: { floor: 'stone_floor', wall: 'stone_wall', floorBg: '#132f3f', wallBg: '#0b1e2b' },
  keep: { floor: 'obsidian_floor', wall: 'stone_wall', floorBg: '#1e1b33', wallBg: '#0f0d1f' },
  citadel: { floor: 'obsidian_floor', wall: 'stone_wall', floorBg: '#1a1033', wallBg: '#0b0618' },
};

function px(ctx, ox, oy, s, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(ox + x * s), Math.round(oy + y * s), Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s)));
}

/**
 * Draws a crisp procedural 16x16 pixel-grid 8-bit boss sprite.
 */
export function drawProceduralBoss(ctx, spriteKey, sprites, dx, dy, size, timeMs = 0, opts = {}) {
  const frame = Math.floor(timeMs / 400) % 2;
  const fastFrame = Math.floor(timeMs / 120) % 4;
  const s = size / 16;
  const ox = Math.round(dx);
  const oy = Math.round(dy);
  const outline = '#0b1020';

  ctx.imageSmoothingEnabled = false;

  if (spriteKey === 'lord_null') {
    // Pulsing magenta/violet glitch aura + sprites.drawNpc('lord_null') + floating 0/1 shards
    ctx.fillStyle = frame === 0 ? 'rgba(168, 85, 247, 0.28)' : 'rgba(232, 121, 249, 0.34)';
    ctx.fillRect(ox + 1 * s, oy + 1 * s, 14 * s, 14 * s);
    const drew = sprites && sprites.drawNpc(ctx, 'lord_null', '8bit', ox + 1 * s, oy + 1 * s, 14 * s, 14 * s);
    if (!drew) {
      // Fallback 8-bit Lord Null sprite if sheet not loaded yet
      px(ctx, ox, oy, s, 4, 2, 8, 12, outline);
      px(ctx, ox, oy, s, 5, 3, 6, 4, '#3b0764');
      px(ctx, ox, oy, s, 6, 4, 1, 2, '#f43f5e');
      px(ctx, ox, oy, s, 9, 4, 1, 2, '#f43f5e');
      px(ctx, ox, oy, s, 4, 7, 8, 6, '#581c87');
      px(ctx, ox, oy, s, 6, 8, 4, 4, '#a855f7');
    }
    // Floating glitch bit pixels
    const bitY = frame === 0 ? 0 : -1;
    px(ctx, ox, oy, s, 1, 3 + bitY, 1, 2, '#e879f9');
    px(ctx, ox, oy, s, 14, 5 - bitY, 1, 2, '#38bdf8');
    px(ctx, ox, oy, s, 2, 11 - bitY, 1, 1, '#f43f5e');
    // Phase 3 orbiting 8-segment pixel barrier
    if (opts.phaseIndex === 2) {
      const cx = ox + size / 2;
      const cy = oy + size / 2;
      const rad = size * 0.48;
      const baseAngle = (timeMs / 900) % (Math.PI * 2);
      for (let i = 0; i < 8; i += 1) {
        const a = baseAngle + (i * Math.PI) / 4;
        const bx = Math.round(cx + Math.cos(a) * rad - s);
        const by = Math.round(cy + Math.sin(a) * rad - s);
        ctx.fillStyle = i % 2 === 0 ? '#e879f9' : '#38bdf8';
        ctx.fillRect(bx, by, Math.max(2, Math.round(s * 1.4)), Math.max(2, Math.round(s * 1.4)));
      }
    }
    return;
  }

  switch (spriteKey) {
    case 'boss_static_sentinel': {
      // Boxy CRT-head robot, twin yellow zigzag antennas, cyan visor, floating spark pixels
      const sparkY = frame === 0 ? 0 : -1;
      px(ctx, ox, oy, s, 4, 1, 1, 3, '#facc15');
      px(ctx, ox, oy, s, 3, 2, 1, 1, '#fef08a');
      px(ctx, ox, oy, s, 11, 1, 1, 3, '#facc15');
      px(ctx, ox, oy, s, 12, 2, 1, 1, '#fef08a');
      // Head outline & CRT casing
      px(ctx, ox, oy, s, 2, 3, 12, 9, outline);
      px(ctx, ox, oy, s, 3, 4, 10, 7, '#475569');
      px(ctx, ox, oy, s, 4, 5, 8, 5, '#0f172a');
      // Glowing cyan visor
      px(ctx, ox, oy, s, 5, 6, 6, 2, frame === 0 ? '#22d3ee' : '#67e8f9');
      px(ctx, ox, oy, s, 6, 6, 1, 1, '#ffffff');
      px(ctx, ox, oy, s, 9, 6, 1, 1, '#ffffff');
      // Body & feet
      px(ctx, ox, oy, s, 4, 12, 8, 3, outline);
      px(ctx, ox, oy, s, 5, 12, 6, 2, '#64748b');
      px(ctx, ox, oy, s, 7, 12, 2, 1, '#facc15');
      px(ctx, ox, oy, s, 1, 6 + sparkY, 1, 1, '#facc15');
      px(ctx, ox, oy, s, 14, 8 - sparkY, 1, 1, '#38bdf8');
      break;
    }
    case 'boss_gravel_golem': {
      // Mossy cobblestone brute, glowing amber eye slit, cracked boulder shoulders, orbiting pebbles
      px(ctx, ox, oy, s, 2, 3, 12, 11, outline);
      px(ctx, ox, oy, s, 3, 4, 10, 9, '#78716c');
      px(ctx, ox, oy, s, 4, 4, 8, 2, '#4ade80'); // mossy crown
      px(ctx, ox, oy, s, 3, 6, 3, 4, '#57534e'); // left boulder shoulder
      px(ctx, ox, oy, s, 10, 6, 3, 4, '#57534e'); // right boulder shoulder
      px(ctx, ox, oy, s, 5, 7, 6, 2, '#1c1917'); // eye slit
      px(ctx, ox, oy, s, 6, 7, 4, 1, frame === 0 ? '#f59e0b' : '#fde047'); // amber eye
      px(ctx, ox, oy, s, 5, 11, 6, 1, '#44403c'); // crack
      px(ctx, ox, oy, s, 4, 14, 3, 2, outline);
      px(ctx, ox, oy, s, 9, 14, 3, 2, outline);
      // Orbiting pebbles
      const pShift = frame === 0 ? 0 : 1;
      px(ctx, ox, oy, s, 0, 7 + pShift, 2, 2, '#a8a29e');
      px(ctx, ox, oy, s, 14, 6 - pShift, 2, 2, '#a8a29e');
      break;
    }
    case 'boss_magma_mech': {
      // Iron furnace mech, molten orange core grille, smoking twin pipes, glowing red visor
      px(ctx, ox, oy, s, 3, 1, 2, 3, '#334155'); // left pipe
      px(ctx, ox, oy, s, 11, 1, 2, 3, '#334155'); // right pipe
      px(ctx, ox, oy, s, 3, frame === 0 ? 0 : 1, 2, 1, '#94a3b8'); // smoke
      px(ctx, ox, oy, s, 11, frame === 0 ? 1 : 0, 2, 1, '#94a3b8');
      px(ctx, ox, oy, s, 2, 3, 12, 11, outline);
      px(ctx, ox, oy, s, 3, 4, 10, 9, '#3f3f46');
      // Red visor
      px(ctx, ox, oy, s, 4, 5, 8, 2, '#18181b');
      px(ctx, ox, oy, s, 5, 5, 6, 1, frame === 0 ? '#ef4444' : '#fb923c');
      // Molten furnace grille
      px(ctx, ox, oy, s, 4, 8, 8, 4, '#ea580c');
      px(ctx, ox, oy, s, 5, 9, 6, 2, frame === 0 ? '#facc15' : '#fb923c');
      px(ctx, ox, oy, s, 6, 8, 1, 4, '#27272a');
      px(ctx, ox, oy, s, 9, 8, 1, 4, '#27272a');
      px(ctx, ox, oy, s, 3, 14, 3, 2, outline);
      px(ctx, ox, oy, s, 10, 14, 3, 2, outline);
      break;
    }
    case 'boss_frostbite_turret': {
      // Floating icicle prism-cannon, rotating cyan snow-rune ring, icy lens eye
      px(ctx, ox, oy, s, 6, 1, 4, 2, '#bae6fd');
      px(ctx, ox, oy, s, 4, 3, 8, 9, outline);
      px(ctx, ox, oy, s, 5, 4, 6, 7, '#0284c7');
      px(ctx, ox, oy, s, 6, 5, 4, 5, '#38bdf8');
      // Icy lens eye
      px(ctx, ox, oy, s, 6, 6, 4, 3, '#082f49');
      px(ctx, ox, oy, s, 7, 7, 2, 1, frame === 0 ? '#e0f2fe' : '#67e8f9');
      // Bottom icicle spike
      px(ctx, ox, oy, s, 6, 12, 4, 2, '#7dd3fc');
      px(ctx, ox, oy, s, 7, 14, 2, 1, '#e0f2fe');
      // Rotating snow-rune pixels
      const rIdx = fastFrame;
      const ringCoords = [[2, 7], [7, 1], [13, 7], [7, 14]];
      ringCoords.forEach(([rx, ry], i) => {
        px(ctx, ox, oy, s, rx, ry, 1, 1, (i + rIdx) % 2 === 0 ? '#e0f2fe' : '#22d3ee');
      });
      break;
    }
    case 'boss_tangle_bot': {
      // Bark-armored clockwork bot wrapped in pulsing neon-green pixel vines, yellow spore eyes
      px(ctx, ox, oy, s, 3, 2, 10, 12, outline);
      px(ctx, ox, oy, s, 4, 3, 8, 10, '#713f12'); // bark armor
      px(ctx, ox, oy, s, 5, 4, 6, 8, '#854d0e');
      // Vine wraps
      const vineCol = frame === 0 ? '#22c55e' : '#4ade80';
      px(ctx, ox, oy, s, 3, 4, 10, 1, vineCol);
      px(ctx, ox, oy, s, 4, 8, 8, 1, vineCol);
      px(ctx, ox, oy, s, 2, 6, 2, 3, vineCol);
      px(ctx, ox, oy, s, 12, 6, 2, 3, vineCol);
      // Yellow spore eyes
      px(ctx, ox, oy, s, 5, 6, 2, 2, '#facc15');
      px(ctx, ox, oy, s, 9, 6, 2, 2, '#facc15');
      px(ctx, ox, oy, s, 5, 10, 6, 2, '#14532d');
      px(ctx, ox, oy, s, 4, 14, 3, 2, outline);
      px(ctx, ox, oy, s, 9, 14, 3, 2, outline);
      break;
    }
    case 'boss_abyssal_dredger': {
      // Brass-and-teal diving-bell sub-bot, porthole eye, claw arms, rising pixel bubbles
      px(ctx, ox, oy, s, 4, 2, 8, 10, outline);
      px(ctx, ox, oy, s, 5, 3, 6, 8, '#0f766e');
      px(ctx, ox, oy, s, 4, 4, 8, 1, '#ca8a04'); // brass band
      px(ctx, ox, oy, s, 4, 10, 8, 1, '#ca8a04');
      // Porthole eye
      px(ctx, ox, oy, s, 6, 5, 4, 4, '#facc15');
      px(ctx, ox, oy, s, 7, 6, 2, 2, frame === 0 ? '#22d3ee' : '#a5f3fc');
      // Claw arms
      px(ctx, ox, oy, s, 1, 7, 3, 2, '#ca8a04');
      px(ctx, ox, oy, s, 1, 9, 1, 2, '#facc15');
      px(ctx, ox, oy, s, 12, 7, 3, 2, '#ca8a04');
      px(ctx, ox, oy, s, 14, 9, 1, 2, '#facc15');
      // Rising bubbles
      const bY = frame === 0 ? 1 : 0;
      px(ctx, ox, oy, s, 2, 2 + bY, 1, 1, '#7dd3fc');
      px(ctx, ox, oy, s, 13, 3 - bY, 1, 1, '#bae6fd');
      px(ctx, ox, oy, s, 5, 12, 6, 2, '#115e59');
      break;
    }
    case 'boss_storm_crusher': {
      // Winged obsidian turbine sentinel, spinning pixel fan blades, silver-sky gale rings
      px(ctx, ox, oy, s, 1, 4, 3, 6, '#334155'); // left wing
      px(ctx, ox, oy, s, 12, 4, 3, 6, '#334155'); // right wing
      px(ctx, ox, oy, s, 2, 5, 2, 4, '#7dd3fc');
      px(ctx, ox, oy, s, 12, 5, 2, 4, '#7dd3fc');
      px(ctx, ox, oy, s, 4, 2, 8, 11, outline);
      px(ctx, ox, oy, s, 5, 3, 6, 9, '#1e293b');
      // Spinning turbine fan center
      px(ctx, ox, oy, s, 6, 5, 4, 4, '#0f172a');
      if (fastFrame % 2 === 0) {
        px(ctx, ox, oy, s, 6, 6, 4, 1, '#e2e8f0');
        px(ctx, ox, oy, s, 7, 5, 1, 4, '#38bdf8');
      } else {
        px(ctx, ox, oy, s, 6, 5, 1, 1, '#e2e8f0');
        px(ctx, ox, oy, s, 9, 8, 1, 1, '#e2e8f0');
        px(ctx, ox, oy, s, 9, 5, 1, 1, '#38bdf8');
        px(ctx, ox, oy, s, 6, 8, 1, 1, '#38bdf8');
      }
      // Silver-sky gale ring pixels
      px(ctx, ox, oy, s, 5, 13, 6, 1, frame === 0 ? '#bae6fd' : '#7dd3fc');
      break;
    }
    default: {
      px(ctx, ox, oy, s, 3, 3, 10, 10, outline);
      px(ctx, ox, oy, s, 4, 4, 8, 8, '#7c3aed');
      px(ctx, ox, oy, s, 6, 6, 4, 2, '#facc15');
      break;
    }
  }
}

/**
 * Draws a crisp procedural 8-bit dragon sprite for Gale or Nova (when not in npcs_and_dragons sheet).
 */
export function drawProceduralDragon(ctx, dragonKey, dx, dy, size, timeMs = 0) {
  const frame = Math.floor(timeMs / 450) % 2;
  const s = size / 16;
  const ox = Math.round(dx);
  const oy = Math.round(dy + (frame === 0 ? 0 : -1));
  const outline = '#0b1020';
  const isNova = String(dragonKey || '').includes('nova');

  const body = isNova ? '#6366f1' : '#38bdf8';
  const wing = isNova ? '#facc15' : '#e0f2fe';
  const belly = isNova ? '#fef08a' : '#bae6fd';
  const eye = isNova ? '#fde047' : '#ffffff';

  // Wings
  px(ctx, ox, oy, s, 1, 5 - frame, 4, 4, wing);
  px(ctx, ox, oy, s, 11, 5 - frame, 4, 4, wing);
  // Body & head
  px(ctx, ox, oy, s, 4, 3, 8, 10, outline);
  px(ctx, ox, oy, s, 5, 4, 6, 8, body);
  px(ctx, ox, oy, s, 6, 8, 4, 3, belly);
  // Horns / crest
  px(ctx, ox, oy, s, 5, 2, 1, 2, wing);
  px(ctx, ox, oy, s, 10, 2, 1, 2, wing);
  // Eyes
  px(ctx, ox, oy, s, 6, 5, 1, 2, eye);
  px(ctx, ox, oy, s, 9, 5, 1, 2, eye);
  // Sparkle for Nova
  if (isNova) {
    px(ctx, ox, oy, s, 2, 2 + frame, 1, 1, '#fef08a');
    px(ctx, ox, oy, s, 13, 3 - frame, 1, 1, '#e879f9');
  }
}

/**
 * Renders a standalone animated 8-bit boss portrait (for Pre-Battle Recap & Dialogue Box).
 */
export function drawBossPortrait(canvas, boss, sprites, timeMs = 0, animState = 'idle') {
  if (!canvas || !boss) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = false;

  const elem = ELEMENT_COLORS[boss.element] || ELEMENT_COLORS.Lightning;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, w, h);
  // Subtle pixel corner accent
  ctx.fillStyle = elem.dark;
  ctx.fillRect(2, 2, w - 4, h - 4);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(4, 4, w - 8, h - 8);

  const bob = animState === 'taunt'
    ? 0
    : (Math.floor(timeMs / 400) % 2 === 0 ? 0 : -2);
  const swaggerX = animState === 'taunt' ? (Math.floor(timeMs / 90) % 2 === 0 ? -2 : 2) : 0;
  const pad = Math.round(w * 0.12);
  drawProceduralBoss(ctx, boss.spriteKey, sprites, pad + swaggerX, pad + bob, w - pad * 2, timeMs, {});
}

export class BossArenaRenderer {
  constructor(canvas, { sprites, appearance, boss, dragonKey, phase, phaseIndex = 0, theme = 'meadow' }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.sprites = sprites;
    this.appearance = appearance || {};
    this.boss = boss || {};
    this.dragonKey = dragonKey || 'spark';
    this.phase = phase;
    this.phaseIndex = phaseIndex;
    this.theme = theme || phase?.arena?.theme || 'meadow';
    this.variant = null;
    this.arena = arenaForTest(phase, null);

    this.speed = 1;
    this.rafId = null;
    this.destroyed = false;
    this.lastPlayback = null;
    this.activeSequenceToken = 0;

    this.reset();
    this._startLoop();
  }

  setPhase(phase, phaseIndex = 0) {
    this.phase = phase;
    this.phaseIndex = phaseIndex;
    this.theme = phase?.arena?.theme || this.theme;
    this.variant = null;
    this.arena = arenaForTest(phase, null);
    this.reset();
  }

  /** Shows one of the phase's tests: null for Test 1, or a variant for the others. */
  setVariant(variant = null) {
    this.variant = variant || null;
    this.arena = arenaForTest(this.phase, this.variant);
    this.reset();
  }

  setSpeed(mult) {
    this.speed = mult === 2 ? 2 : 1;
  }

  reset() {
    const arena = this.arena || { width: 5, height: 3, tiles: ['#####', '#...#', '#####'], heroStart: { x: 1, y: 1 }, bossPos: { x: 3, y: 1 } };
    this.gridW = arena.width || (arena.tiles?.[0]?.length || 5);
    this.gridH = arena.height || (arena.tiles?.length || 3);

    this.canvas.width = this.gridW * TILE_PX;
    this.canvas.height = this.gridH * TILE_PX;

    this.heroX = Number(arena.heroStart?.x || 0);
    this.heroY = Number(arena.heroStart?.y || 0);
    this.heroRenderX = this.heroX;
    this.heroRenderY = this.heroY;
    this.heroFacing = 'right';
    this.heroWalkFrame = 0;
    this.breadcrumbs = [[this.heroX, this.heroY]];
    this.activatedSwitches = new Set();

    this.bossState = 'idle'; // idle | taunt | hit | shield_break | defeat | fizzle
    this.bossStateAt = performance.now();
    this.bossDefeated = false;
    this.dragonFreed = false;

    this.projectile = null; // { fromX, fromY, toX, toY, startAt, dur, color, onImpact }
    this.popups = []; // { text, x, y, color, startAt, dur }
    this.particles = []; // { x, y, vx, vy, color, size, startAt, dur }
    // Stop any playback still running against the old layout.
    this.activeSequenceToken += 1;
  }

  _startLoop() {
    const tick = (now) => {
      if (this.destroyed) return;
      this.render(now);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  destroy() {
    this.destroyed = true;
    this.activeSequenceToken += 1;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  _addPopup(text, tileX, tileY, color = '#facc15', dur = 850) {
    this.popups.push({
      text,
      x: (tileX + 0.5) * TILE_PX,
      y: tileY * TILE_PX + 8,
      color,
      startAt: performance.now(),
      dur,
    });
  }

  _spawnBurst(cx, cy, color, count = 12, speed = 55) {
    const now = performance.now();
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() * 0.3 - 0.15);
      const spd = speed * (0.6 + Math.random() * 0.7);
      this.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        color,
        size: 3 + Math.floor(Math.random() * 3),
        startAt: now,
        dur: 450 + Math.random() * 250,
      });
    }
  }

  triggerBossTaunt() {
    this.bossState = 'taunt';
    this.bossStateAt = performance.now();
    const bp = this.arena?.bossPos || { x: this.gridW - 1, y: 1 };
    this._addPopup('!', bp.x, bp.y, '#e879f9', 650);
  }

  /**
   * Replays the last executed action sequence with the current speed.
   */
  replay(callbacks = {}) {
    if (!this.lastPlayback) return Promise.resolve();
    return this.playSequence(this.lastPlayback.actions, this.lastPlayback.outcome, callbacks);
  }

  /**
   * Plays recorded Python arena ACTIONS step by step, then plays hit/defeat or fizzle.
   * outcome: { passed: boolean, isFinalPhase: boolean }
   */
  async playSequence(actions = [], outcome = { passed: false, isFinalPhase: false }, { onStep, onDone } = {}) {
    this.lastPlayback = { actions: [...actions], outcome: { ...outcome } };
    this.reset();
    const token = ++this.activeSequenceToken;
    const isStale = () => this.destroyed || token !== this.activeSequenceToken;

    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const stepMs = () => (this.speed === 2 ? 110 : 220);
    const bp = this.arena?.bossPos || { x: this.gridW - 1, y: 1 };
    const dp = this.arena?.dragonPos || null;
    const elem = ELEMENT_COLORS[this.boss?.element] || ELEMENT_COLORS.Lightning;

    let hadSpellAction = false;

    for (let i = 0; i < actions.length; i += 1) {
      if (isStale()) return;
      const act = actions[i];
      if (onStep) {
        onStep(i + 1, actions.length, act);
      }

      if (act.type === 'move' && Array.isArray(act.from) && Array.isArray(act.to)) {
        this.heroFacing = act.dir || this.heroFacing;
        this.heroWalkFrame = (this.heroWalkFrame + 1) % 4;
        audio.playStep();
        const dur = stepMs();
        const start = performance.now();
        const [fx, fy] = act.from;
        const [tx, ty] = act.to;
        await new Promise((resolve) => {
          const anim = (now) => {
            if (isStale()) return resolve();
            const t = Math.min(1, (now - start) / dur);
            this.heroRenderX = fx + (tx - fx) * t;
            this.heroRenderY = fy + (ty - fy) * t;
            if (t < 1) requestAnimationFrame(anim);
            else resolve();
          };
          requestAnimationFrame(anim);
        });
        this.heroX = tx;
        this.heroY = ty;
        this.heroRenderX = tx;
        this.heroRenderY = ty;
        this.breadcrumbs.push([tx, ty]);
      } else if (act.type === 'bump') {
        this.heroFacing = act.dir || this.heroFacing;
        audio.playBump();
        this._addPopup('BONK!', this.heroX, this.heroY, '#f87171', 700);
        const dx = act.dir === 'right' ? 0.16 : act.dir === 'left' ? -0.16 : 0;
        const dy = act.dir === 'down' ? 0.16 : act.dir === 'up' ? -0.16 : 0;
        this.heroRenderX = this.heroX + dx;
        this.heroRenderY = this.heroY + dy;
        await sleep(Math.round(stepMs() * 0.45));
        if (isStale()) return;
        this.heroRenderX = this.heroX;
        this.heroRenderY = this.heroY;
        await sleep(Math.round(stepMs() * 0.55));
      } else if (act.type === 'hazard') {
        this.heroFacing = act.dir || this.heroFacing;
        audio.playError();
        this._addPopup('OUCH!', this.heroX, this.heroY, '#ef4444', 800);
        const dx = act.dir === 'right' ? 0.35 : act.dir === 'left' ? -0.35 : 0;
        const dy = act.dir === 'down' ? 0.35 : act.dir === 'up' ? -0.35 : 0;
        this.heroRenderX = this.heroX + dx;
        this.heroRenderY = this.heroY + dy;
        this._spawnBurst((this.heroX + 0.5 + dx) * TILE_PX, (this.heroY + 0.5 + dy) * TILE_PX, '#ef4444', 8, 45);
        await sleep(Math.round(stepMs() * 0.5));
        if (isStale()) return;
        this.heroRenderX = this.heroX;
        this.heroRenderY = this.heroY;
        await sleep(Math.round(stepMs() * 0.6));
      } else if (act.type === 'interact') {
        if (act.hit) {
          audio.playForge();
          this.activatedSwitches.add(`${act.x},${act.y}`);
          this._addPopup('SWITCH!', act.x, act.y, '#34d399', 750);
          this._spawnBurst((act.x + 0.5) * TILE_PX, (act.y + 0.5) * TILE_PX, '#34d399', 10, 48);
        } else {
          audio.playBump();
          this._addPopup('EMPTY', act.x, act.y, '#94a3b8', 600);
        }
        await sleep(stepMs());
      } else if (act.type === 'spell') {
        hadSpellAction = true;
        audio.playCodeRun();
        const projDur = this.speed === 2 ? 190 : 320;
        this.projectile = {
          fromX: (this.heroX + 0.5) * TILE_PX,
          fromY: (this.heroY + 0.5) * TILE_PX,
          toX: (bp.x + 0.5) * TILE_PX,
          toY: (bp.y + 0.5) * TILE_PX,
          startAt: performance.now(),
          dur: projDur,
          color: elem.main,
          glow: elem.glow,
        };
        await sleep(projDur);
        if (isStale()) return;
        this.projectile = null;
        if (!outcome.passed) {
          audio.playError();
          this.bossState = 'fizzle';
          this.bossStateAt = performance.now();
          this._addPopup('BLOCKED!', bp.x, bp.y, '#94a3b8', 850);
          this._spawnBurst((bp.x + 0.5) * TILE_PX, (bp.y + 0.5) * TILE_PX, '#cbd5e1', 8, 40);
          await sleep(240);
        } else {
          this._spawnBurst((bp.x + 0.5) * TILE_PX, (bp.y + 0.5) * TILE_PX, elem.main, 12, 65);
        }
      }
    }

    if (isStale()) return;

    // Final outcome animation on boss
    if (outcome.passed) {
      if (outcome.isFinalPhase) {
        audio.playVaultShatter();
        this.bossState = 'defeat';
        this.bossStateAt = performance.now();
        this._addPopup('SHATTERED!', bp.x, bp.y, '#facc15', 1100);
        // 3 staggered 8-bit pixel explosions (~900ms)
        for (let b = 0; b < 3; b += 1) {
          if (isStale()) return;
          this._spawnBurst(
            (bp.x + 0.35 + b * 0.15) * TILE_PX,
            (bp.y + 0.4 + (b % 2) * 0.2) * TILE_PX,
            b % 2 === 0 ? '#facc15' : elem.glow,
            14,
            75
          );
          await sleep(260);
        }
        if (isStale()) return;
        this.bossDefeated = true;
        this.dragonFreed = true;
        if (dp) {
          this._spawnBurst((dp.x + 0.5) * TILE_PX, (dp.y + 0.5) * TILE_PX, '#fde047', 16, 65);
          this._addPopup('FREE!', dp.x, dp.y, '#fde047', 1100);
        }
        audio.playDragonRescue();
      } else {
        audio.playVaultShatter();
        this.bossState = 'hit';
        this.bossStateAt = performance.now();
        this._addPopup(
          hadSpellAction ? t('arena.popup.hit') : t('arena.popup.shieldCracked'),
          bp.x,
          bp.y,
          '#34d399',
          950
        );
        this._spawnBurst((bp.x + 0.5) * TILE_PX, (bp.y + 0.5) * TILE_PX, elem.main, 14, 70);
        await sleep(520);
        if (isStale()) return;
        this.bossState = 'idle';
      }
    } else if (!hadSpellAction) {
      // Failed without casting a spell -> boss taunts
      this.bossState = 'taunt';
      this.bossStateAt = performance.now();
      this._addPopup(t('arena.popup.tryAgain'), bp.x, bp.y, '#f87171', 900);
    }

    if (onDone && !isStale()) onDone();
  }

  _drawHazardTile(ctx, kind, pxX, pxY, size, frame) {
    const s = size / 8;
    if (kind === 'lava') {
      ctx.fillStyle = '#991b1b';
      ctx.fillRect(pxX, pxY, size, size);
      ctx.fillStyle = frame === 0 ? '#f97316' : '#fb923c';
      ctx.fillRect(pxX + s, pxY + s * (frame === 0 ? 2 : 3), s * 6, s * 2);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(pxX + s * (frame === 0 ? 2 : 4), pxY + s * 5, s * 2, s);
    } else if (kind === 'ice_crack') {
      ctx.fillStyle = '#0c4a6e';
      ctx.fillRect(pxX, pxY, size, size);
      ctx.fillStyle = frame === 0 ? '#38bdf8' : '#7dd3fc';
      ctx.fillRect(pxX + s * 2, pxY + s, s, s * 6);
      ctx.fillRect(pxX + s * 3, pxY + s * 3, s * 3, s);
    } else if (kind === 'thorns') {
      ctx.fillStyle = '#14532d';
      ctx.fillRect(pxX, pxY, size, size);
      ctx.fillStyle = frame === 0 ? '#4ade80' : '#86efac';
      ctx.fillRect(pxX + s, pxY + s * 5, s * 6, s * 2);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(pxX + s * 2, pxY + s * 3, s, s * 2);
      ctx.fillRect(pxX + s * 5, pxY + s * 2, s, s * 3);
    } else if (kind === 'water_pit') {
      ctx.fillStyle = '#082f49';
      ctx.fillRect(pxX, pxY, size, size);
      ctx.fillStyle = frame === 0 ? '#0284c7' : '#38bdf8';
      ctx.fillRect(pxX + s, pxY + s * (frame === 0 ? 2 : 3), s * 5, s);
      ctx.fillRect(pxX + s * 2, pxY + s * (frame === 0 ? 5 : 4), s * 4, s);
    } else if (kind === 'laser') {
      ctx.fillStyle = '#1e1b4b';
      ctx.fillRect(pxX, pxY, size, size);
      ctx.fillStyle = frame === 0 ? '#f43f5e' : '#fb7185';
      ctx.fillRect(pxX, pxY + s * 3, size, s * 2);
    } else {
      // static / default hazard
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(pxX, pxY, size, size);
      ctx.fillStyle = frame === 0 ? '#facc15' : '#38bdf8';
      ctx.fillRect(pxX + s * 2, pxY + s * 2, s * 4, s);
      ctx.fillRect(pxX + s * 3, pxY + s * 4, s * 3, s);
    }
  }

  render(now) {
    const ctx = this.ctx;
    const arena = this.arena;
    if (!arena) return;

    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = false;

    const themeSpec = THEME_TILES[this.theme] || THEME_TILES.meadow;
    const tiles = arena.tiles || [];
    const frame2 = Math.floor(now / 380) % 2;

    const hazardMap = new Map();
    for (const hz of arena.hazards || []) {
      hazardMap.set(`${hz.x},${hz.y}`, hz.kind || 'static');
    }

    // 1. Draw floor, walls, hazards, switches, cast pads
    for (let y = 0; y < this.gridH; y += 1) {
      const row = tiles[y] || '';
      for (let x = 0; x < this.gridW; x += 1) {
        const ch = row[x] || '.';
        const pxX = x * TILE_PX;
        const pxY = y * TILE_PX;

        // Base floor
        const drewFloor = this.sprites && this.sprites.drawTile(ctx, themeSpec.floor, '8bit', pxX, pxY, TILE_PX, TILE_PX);
        if (!drewFloor) {
          ctx.fillStyle = themeSpec.floorBg;
          ctx.fillRect(pxX, pxY, TILE_PX, TILE_PX);
        }

        if (ch === '#') {
          const drewWall = this.sprites && this.sprites.drawTile(ctx, themeSpec.wall, '8bit', pxX, pxY, TILE_PX, TILE_PX);
          if (!drewWall) {
            ctx.fillStyle = themeSpec.wallBg;
            ctx.fillRect(pxX, pxY, TILE_PX, TILE_PX);
            ctx.fillStyle = 'rgba(255,255,255,0.12)';
            ctx.fillRect(pxX + 2, pxY + 2, TILE_PX - 4, 4);
            ctx.fillStyle = 'rgba(0,0,0,0.35)';
            ctx.fillRect(pxX + 2, pxY + TILE_PX - 6, TILE_PX - 4, 4);
          }
        } else if (ch === 'H' || hazardMap.has(`${x},${y}`)) {
          this._drawHazardTile(ctx, hazardMap.get(`${x},${y}`) || 'static', pxX, pxY, TILE_PX, frame2);
        }

        // Switch / Rune Pad
        const isSwitch = ch === 'S' || (arena.switches || []).some((sw) => sw.x === x && sw.y === y);
        if (isSwitch) {
          const active = this.activatedSwitches.has(`${x},${y}`);
          ctx.fillStyle = active ? '#10b981' : (frame2 === 0 ? '#f59e0b' : '#38bdf8');
          ctx.fillRect(pxX + 7, pxY + 7, TILE_PX - 14, TILE_PX - 14);
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(pxX + 11, pxY + 11, TILE_PX - 22, TILE_PX - 22);
          ctx.fillStyle = active ? '#6ee7b7' : '#fde047';
          ctx.fillRect(pxX + 15, pxY + 15, TILE_PX - 30, TILE_PX - 30);
        }

        // Cast Pad
        const isCastPad =
          ch === 'G' ||
          (arena.castPad && arena.castPad.x === x && arena.castPad.y === y);
        if (isCastPad) {
          ctx.strokeStyle = frame2 === 0 ? '#22d3ee' : '#facc15';
          ctx.lineWidth = 2;
          ctx.strokeRect(pxX + 5, pxY + 5, TILE_PX - 10, TILE_PX - 10);
          ctx.fillStyle = frame2 === 0 ? 'rgba(34,211,238,0.22)' : 'rgba(250,204,21,0.22)';
          ctx.fillRect(pxX + 7, pxY + 7, TILE_PX - 14, TILE_PX - 14);
          // Rotating corner star pixels
          const off = frame2 === 0 ? 3 : 6;
          ctx.fillStyle = '#fef08a';
          ctx.fillRect(pxX + off, pxY + 3, 3, 3);
          ctx.fillRect(pxX + TILE_PX - off - 3, pxY + TILE_PX - 6, 3, 3);
        }

        // Crisp 1px dark gridlines so kids can count steps easily
        ctx.strokeStyle = 'rgba(255,255,255,0.08)';
        ctx.lineWidth = 1;
        ctx.strokeRect(pxX + 0.5, pxY + 0.5, TILE_PX - 1, TILE_PX - 1);
      }
    }

    // 2. Activated switch dotted energy line to boss
    const bp = arena.bossPos || { x: this.gridW - 1, y: 1 };
    if (this.activatedSwitches.size > 0) {
      ctx.save();
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      for (const key of this.activatedSwitches) {
        const [sx, sy] = key.split(',').map(Number);
        ctx.beginPath();
        ctx.moveTo((sx + 0.5) * TILE_PX, (sy + 0.5) * TILE_PX);
        ctx.lineTo((bp.x + 0.5) * TILE_PX, (bp.y + 0.5) * TILE_PX);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Breadcrumb trail for hero movement
    if (this.breadcrumbs.length > 1) {
      ctx.fillStyle = 'rgba(125, 211, 252, 0.55)';
      for (let i = 0; i < this.breadcrumbs.length - 1; i += 1) {
        const [bx, by] = this.breadcrumbs[i];
        ctx.fillRect(bx * TILE_PX + TILE_PX / 2 - 2, by * TILE_PX + TILE_PX / 2 - 2, 4, 4);
      }
    }

    // 4. Caged Dragon
    const dp = arena.dragonPos;
    if (dp && Number.isInteger(dp.x) && Number.isInteger(dp.y)) {
      const dx = dp.x * TILE_PX + 2;
      const dy = dp.y * TILE_PX + 2;
      const dSize = TILE_PX - 4;
      const drewNpc = this.sprites && this.sprites.hasNpcKey(this.dragonKey, '8bit') &&
        this.sprites.drawNpc(ctx, this.dragonKey, '8bit', dx, dy, dSize, dSize);
      if (!drewNpc) {
        drawProceduralDragon(ctx, this.dragonKey, dx, dy, dSize, now);
      }
      if (!this.dragonFreed) {
        // 8-bit pixel cage bars
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(dp.x * TILE_PX + 4, dp.y * TILE_PX + 3, TILE_PX - 8, 3);
        ctx.fillRect(dp.x * TILE_PX + 4, dp.y * TILE_PX + TILE_PX - 6, TILE_PX - 8, 3);
        for (let bar = 0; bar < 4; bar += 1) {
          ctx.fillRect(dp.x * TILE_PX + 6 + bar * 8, dp.y * TILE_PX + 4, 2, TILE_PX - 8);
        }
      }
    }

    // 5. Boss
    if (!this.bossDefeated) {
      const elapsed = now - this.bossStateAt;
      let bx = bp.x * TILE_PX + 2;
      let by = bp.y * TILE_PX + 2;
      const bSize = TILE_PX - 4;

      if (this.bossState === 'idle') {
        by += frame2 === 0 ? 0 : -2;
      } else if (this.bossState === 'taunt') {
        bx += Math.floor(elapsed / 80) % 2 === 0 ? -2 : 2;
        if (elapsed > 600) this.bossState = 'idle';
      } else if (this.bossState === 'hit' || this.bossState === 'shield_break') {
        const damp = Math.max(0, 1 - elapsed / 450);
        bx += Math.round(Math.sin(elapsed / 25) * 6 * damp);
      } else if (this.bossState === 'fizzle') {
        bx += Math.floor(elapsed / 70) % 2 === 0 ? -2 : 2;
        if (elapsed > 500) this.bossState = 'idle';
      } else if (this.bossState === 'defeat') {
        bx += Math.round((Math.random() - 0.5) * 6);
      }

      drawProceduralBoss(ctx, this.boss?.spriteKey, this.sprites, bx, by, bSize, now, {
        phaseIndex: this.phaseIndex,
      });

      // White hit flash overlay (3 frames, 70ms each)
      if ((this.bossState === 'hit' || this.bossState === 'shield_break') && elapsed < 420 && Math.floor(elapsed / 70) % 2 === 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.fillRect(bx, by, bSize, bSize);
      }

      // Translucent hex-shield flash on fizzle
      if (this.bossState === 'fizzle') {
        ctx.strokeStyle = 'rgba(203, 213, 225, 0.85)';
        ctx.lineWidth = 2;
        ctx.strokeRect(bx - 2, by - 2, bSize + 4, bSize + 4);
      }

      // Checkerboard dither fade on defeat
      if (this.bossState === 'defeat' && elapsed > 300) {
        ctx.fillStyle = '#0f172a';
        for (let py = 0; py < bSize; py += 4) {
          for (let px2 = (py % 8 === 0 ? 0 : 4); px2 < bSize; px2 += 8) {
            ctx.fillRect(bx + px2, by + py, 4, 4);
          }
        }
      }
    }

    // 6. Hero
    const hx = this.heroRenderX * TILE_PX + 2;
    const hy = this.heroRenderY * TILE_PX + 2;
    if (this.sprites) {
      this.sprites.drawHero(ctx, this.appearance, '8bit', this.heroFacing, this.heroWalkFrame, hx, hy, TILE_PX - 4, TILE_PX - 4);
    } else {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(hx + 6, hy + 6, TILE_PX - 16, TILE_PX - 16);
    }

    // 7. Spell Projectile
    if (this.projectile) {
      const p = this.projectile;
      const t = Math.min(1, (now - p.startAt) / p.dur);
      const px2 = p.fromX + (p.toX - p.fromX) * t;
      const py2 = p.fromY + (p.toY - p.fromY) * t;
      // Spark trail
      for (let k = 1; k <= 3; k += 1) {
        const tt = Math.max(0, t - k * 0.08);
        const tx = p.fromX + (p.toX - p.fromX) * tt;
        const ty = p.fromY + (p.toY - p.fromY) * tt;
        ctx.fillStyle = p.glow;
        ctx.fillRect(Math.round(tx - 2), Math.round(ty - 2), 4, 4);
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(Math.round(px2 - 5), Math.round(py2 - 5), 10, 10);
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(px2 - 3), Math.round(py2 - 3), 6, 6);
    }

    // 8. Pixel Particles
    this.particles = this.particles.filter((pt) => now - pt.startAt < pt.dur);
    for (const pt of this.particles) {
      const dt = (now - pt.startAt) / 1000;
      const x = pt.x + pt.vx * dt;
      const y = pt.y + pt.vy * dt;
      ctx.fillStyle = pt.color;
      ctx.fillRect(Math.round(x), Math.round(y), pt.size, pt.size);
    }

    // 9. Floating Pixel Popups
    this.popups = this.popups.filter((pop) => now - pop.startAt < pop.dur);
    for (const pop of this.popups) {
      const t = (now - pop.startAt) / pop.dur;
      const py = pop.y - t * 18;
      ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#0b1020';
      ctx.fillText(pop.text, Math.round(pop.x) + 1, Math.round(py) + 1);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, Math.round(pop.x), Math.round(py));
    }

    // 10. Corner HUD: Shield / Rune, then each starting value as a line of Python
    const hudLines = [];
    const statParts = [];
    if (arena.shield !== undefined && arena.shield !== null) {
      statParts.push(`Shield: ${arena.shield}`);
    }
    if (arena.rune !== undefined && arena.rune !== null) {
      statParts.push(`Rune: ${arena.rune}`);
    }
    if (statParts.length > 0) hudLines.push({ text: statParts.join(' · '), code: false });
    for (const line of formatTestVars(arena.envVars)) {
      hudLines.push({ text: line, code: true });
    }
    let hudY = 4;
    for (const line of hudLines) {
      ctx.font = line.code
        ? 'bold 13px ui-monospace, SFMono-Regular, Menlo, monospace'
        : 'bold 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      const lineH = line.code ? 22 : 18;
      const tw = ctx.measureText(line.text).width;
      const pillW = Math.min(w - 8, tw + 14);
      ctx.fillStyle = 'rgba(11, 16, 32, 0.9)';
      ctx.fillRect(4, hudY, pillW, lineH);
      ctx.strokeStyle = line.code ? 'rgba(250, 204, 21, 0.85)' : 'rgba(56, 189, 248, 0.65)';
      ctx.lineWidth = line.code ? 2 : 1;
      ctx.strokeRect(4.5, hudY + 0.5, pillW - 1, lineH - 1);
      ctx.fillStyle = line.code ? '#fef3c7' : '#e0f2fe';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(line.text, 11, hudY + lineH / 2 + 1);
      ctx.textBaseline = 'alphabetic';
      hudY += lineH + 3;
    }
  }
}
