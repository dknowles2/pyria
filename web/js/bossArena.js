// Animated 8-Bit Boss Arena Renderer, Procedural Boss Sprites & Step-by-Step Action Playback

import { t } from './i18n.js?v=20261203c';

import { audio } from './audio.js?v=20261127i';
import { arenaForTest, formatTestVars, pyRepr } from './bossTests.js?v=20261130a';

const TILE_PX = 40;

function formatHudValue(v, maxLen = 28) {
  const raw = typeof v === 'object' && v !== null ? pyRepr(v) : String(v);
  return raw.length > maxLen ? `${raw.slice(0, maxLen - 3)}...` : raw;
}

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
  Tide: { main: '#22d3ee', glow: '#0ea5e9', dark: '#155e75' },
  Light: { main: '#fef08a', glow: '#fde047', dark: '#854d0e' },
  Storm: { main: '#60a5fa', glow: '#c084fc', dark: '#1e3a8a' },
  Metal: { main: '#cbd5e1', glow: '#f59e0b', dark: '#475569' },
  Time: { main: '#fbbf24', glow: '#a78bfa', dark: '#78350f' },
  Steam: { main: '#f97316', glow: '#e2e8f0', dark: '#7c2d12' },
  Aether: { main: '#a78bfa', glow: '#38bdf8', dark: '#3b0764' },
  Crystal: { main: '#67e8f9', glow: '#f472b6', dark: '#164e63' },
  Alchemy: { main: '#34d399', glow: '#a3e635', dark: '#064e3b' },
  Magma: { main: '#ef4444', glow: '#facc15', dark: '#7f1d1d' },
  Cloud: { main: '#f1f5f9', glow: '#7dd3fc', dark: '#334155' },
  Rainbow: { main: '#facc15', glow: '#e879f9', dark: '#312e81' },
  Sand: { main: '#fbbf24', glow: '#fde68a', dark: '#78350f' },
  Ink: { main: '#818cf8', glow: '#c7d2fe', dark: '#1e1b4b' },
  Prism: { main: '#22d3ee', glow: '#f472b6', dark: '#164e63' },
  Gravity: { main: '#c084fc', glow: '#f43f5e', dark: '#3b0764' },
  Sky: { main: '#38bdf8', glow: '#bae6fd', dark: '#0369a1' },
  Glass: { main: '#67e8f9', glow: '#e0f2fe', dark: '#155e75' },
  Signal: { main: '#fb923c', glow: '#fde047', dark: '#9a3412' },
  Brass: { main: '#d97706', glow: '#fde68a', dark: '#78350f' },
  Amber: { main: '#f59e0b', glow: '#fef08a', dark: '#78350f' },
  Iron: { main: '#94a3b8', glow: '#e2e8f0', dark: '#334155' },
  Silver: { main: '#e2e8f0', glow: '#f8fafc', dark: '#475569' },
  Copper: { main: '#ea580c', glow: '#fdba74', dark: '#7c2d12' },
  Stone: { main: '#a8a29e', glow: '#fde68a', dark: '#44403c' },
  Granite: { main: '#78716c', glow: '#cbd5e1', dark: '#292524' },
  Crown: { main: '#facc15', glow: '#c084fc', dark: '#4c1d95' },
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
  // Era 2 (16-Bit SNES)
  shallows: { floor: 'sand', wall: 'coral', floorBg: '#78623d', wallBg: '#9f1239' },
  market: { floor: 'bridge_wood', wall: 'water', floorBg: '#6b4423', wallBg: '#0c4a6e' },
  grotto: { floor: 'stone_floor', wall: 'coral', floorBg: '#1e3a4c', wallBg: '#881337' },
  lighthouse: { floor: 'stone_floor', wall: 'stone_wall', floorBg: '#1e293b', wallBg: '#0f172a' },
  courtyard: { floor: 'brass_floor', wall: 'gear_prop', floorBg: '#574224', wallBg: '#33291a' },
  pendulum: { floor: 'brass_floor', wall: 'stone_wall', floorBg: '#4c3b20', wallBg: '#1f2937' },
  foundry: { floor: 'brass_floor', wall: 'obsidian_wall', floorBg: '#4a2c1c', wallBg: '#1c1917' },
  chronometer: { floor: 'brass_floor', wall: 'crystal_pillar', floorBg: '#3b2e4a', wallBg: '#1e1b4b' },
  terrace: { floor: 'stone_floor', wall: 'obsidian_wall', floorBg: '#3f2e1e', wallBg: '#1c1917' },
  alembic: { floor: 'stone_floor', wall: 'crystal_pillar', floorBg: '#1e3a5f', wallBg: '#172554' },
  vault: { floor: 'obsidian_floor', wall: 'stone_wall', floorBg: '#132e27', wallBg: '#0f172a' },
  core: { floor: 'obsidian_floor', wall: 'obsidian_wall', floorBg: '#3b1515', wallBg: '#1a0a0a' },
  clouddock: { floor: 'cloud_floor', wall: 'column', floorBg: '#334155', wallBg: '#1e293b' },
  starbridge: { floor: 'star_tile', wall: 'crystal_pillar', floorBg: '#1e1b4b', wallBg: '#0f172a' },
  bastion: { floor: 'obsidian_floor', wall: 'obsidian_wall', floorBg: '#1e293b', wallBg: '#0f172a' },
  throne: { floor: 'star_tile', wall: 'obsidian_wall', floorBg: '#1f1035', wallBg: '#090414' },
  // Era 3 (32-Bit PS1 Low-Poly)
  highlands: { floor: 'stone_floor', wall: 'stone_wall', floorBg: '#44403c', wallBg: '#292524' },
  stepstone: { floor: 'sand', wall: 'stone_wall', floorBg: '#785a32', wallBg: '#44403c' },
  skyforge: { floor: 'brass_floor', wall: 'obsidian_wall', floorBg: '#57361e', wallBg: '#1c1917' },
  caverns: { floor: 'obsidian_floor', wall: 'crystal_pillar', floorBg: '#1e1b4b', wallBg: '#164e63' },
  archives: { floor: 'stone_floor', wall: 'crystal_pillar', floorBg: '#1e293b', wallBg: '#0c4a6e' },
  deepvault: { floor: 'obsidian_floor', wall: 'stone_wall', floorBg: '#171738', wallBg: '#0f172a' },
  shieldwall: { floor: 'brass_floor', wall: 'crystal_pillar', floorBg: '#312e81', wallBg: '#164e63' },
  polycitadel: { floor: 'star_tile', wall: 'obsidian_wall', floorBg: '#1e1038', wallBg: '#090414' },
  // Era 4 (64-Bit N64)
  valley: { floor: 'grass', wall: 'stone_wall', floorBg: '#1e5638', wallBg: '#334155' },
  mesh: { floor: 'stone_floor', wall: 'crystal_pillar', floorBg: '#1e3a5f', wallBg: '#155e75' },
  beacon_terrace: { floor: 'stone_floor', wall: 'crystal_pillar', floorBg: '#3b2e1e', wallBg: '#1e3a5f' },
  mounting: { floor: 'brass_floor', wall: 'gear_prop', floorBg: '#574224', wallBg: '#33291a' },
  hive: { floor: 'sand', wall: 'stone_wall', floorBg: '#785a28', wallBg: '#44403c' },
  scale: { floor: 'stone_floor', wall: 'obsidian_wall', floorBg: '#27272a', wallBg: '#18181b' },
  crest: { floor: 'stone_floor', wall: 'column', floorBg: '#334155', wallBg: '#1e293b' },
  polyforge: { floor: 'brass_floor', wall: 'obsidian_wall', floorBg: '#4a3219', wallBg: '#1c1917' },
  signal_gate: { floor: 'brass_floor', wall: 'crystal_pillar', floorBg: '#4c2c1a', wallBg: '#155e75' },
  stonelight: { floor: 'stone_floor', wall: 'column', floorBg: '#3f3b36', wallBg: '#292524' },
  keystone: { floor: 'stone_floor', wall: 'stone_wall', floorBg: '#33302e', wallBg: '#1c1917' },
  sanctum: { floor: 'star_tile', wall: 'obsidian_wall', floorBg: '#1b1138', wallBg: '#090414' },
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
    // ==================== ERA 2 (16-BIT SNES) PROCEDURAL BOSSES ====================
    case 'lord_null_16bit': {
      // 16-Bit Lord Null Overlord: sprites.drawNpc('lord_null', '16bit') + glitch crown + double-ring Phase 3 barrier
      ctx.fillStyle = frame === 0 ? 'rgba(244, 63, 94, 0.25)' : 'rgba(168, 85, 247, 0.34)';
      ctx.fillRect(ox + 1 * s, oy + 1 * s, 14 * s, 14 * s);
      const drew = sprites && sprites.drawNpc(ctx, 'lord_null', '16bit', ox + 1 * s, oy + 2 * s, 14 * s, 13 * s);
      if (!drew) {
        px(ctx, ox, oy, s, 4, 3, 8, 12, outline);
        px(ctx, ox, oy, s, 5, 4, 6, 4, '#581c87');
        px(ctx, ox, oy, s, 6, 5, 1, 2, '#f43f5e');
        px(ctx, ox, oy, s, 9, 5, 1, 2, '#f43f5e');
        px(ctx, ox, oy, s, 4, 8, 8, 6, '#3b0764');
        px(ctx, ox, oy, s, 6, 9, 4, 4, '#c084fc');
      }
      // Crimson/violet glitch crown
      px(ctx, ox, oy, s, 5, 1, 6, 2, '#be123c');
      px(ctx, ox, oy, s, 5, 0, 1, 2, '#f43f5e');
      px(ctx, ox, oy, s, 7, 0, 2, 2, '#facc15');
      px(ctx, ox, oy, s, 10, 0, 1, 2, '#e879f9');
      if (opts.phaseIndex === 2) {
        const cx = ox + size / 2;
        const cy = oy + size / 2;
        const baseA = (timeMs / 800) % (Math.PI * 2);
        for (let i = 0; i < 8; i += 1) {
          const a1 = baseA + (i * Math.PI) / 4;
          const a2 = -baseA + (i * Math.PI) / 4;
          ctx.fillStyle = i % 2 === 0 ? '#f43f5e' : '#facc15';
          ctx.fillRect(Math.round(cx + Math.cos(a1) * size * 0.48 - s), Math.round(cy + Math.sin(a1) * size * 0.48 - s), Math.max(2, Math.round(s * 1.4)), Math.max(2, Math.round(s * 1.4)));
          ctx.fillStyle = i % 2 === 0 ? '#38bdf8' : '#e879f9';
          ctx.fillRect(Math.round(cx + Math.cos(a2) * size * 0.34 - s * 0.7), Math.round(cy + Math.sin(a2) * size * 0.34 - s * 0.7), Math.max(2, Math.round(s)), Math.max(2, Math.round(s)));
        }
      }
      break;
    }
    case 'boss_reef_crusher': {
      // Coral crab mech (3-tone coral + steel claws)
      px(ctx, ox, oy, s, 1, 5 - frame, 3, 4, outline);
      px(ctx, ox, oy, s, 1, 6 - frame, 2, 2, '#fb7185');
      px(ctx, ox, oy, s, 12, 5 + frame, 3, 4, outline);
      px(ctx, ox, oy, s, 13, 6 + frame, 2, 2, '#fb7185');
      px(ctx, ox, oy, s, 3, 4, 10, 8, outline);
      px(ctx, ox, oy, s, 4, 5, 8, 6, '#e11d48');
      px(ctx, ox, oy, s, 5, 5, 6, 2, '#fda4af');
      px(ctx, ox, oy, s, 4, 9, 8, 2, '#9f1239');
      px(ctx, ox, oy, s, 5, 7, 2, 2, '#22d3ee');
      px(ctx, ox, oy, s, 9, 7, 2, 2, '#22d3ee');
      px(ctx, ox, oy, s, 4, 12, 2, 2, '#64748b');
      px(ctx, ox, oy, s, 10, 12, 2, 2, '#64748b');
      break;
    }
    case 'boss_harbor_kraken': {
      // Teal/brass mechanical kraken
      px(ctx, ox, oy, s, 3, 2, 10, 8, outline);
      px(ctx, ox, oy, s, 4, 3, 8, 6, '#0d9488');
      px(ctx, ox, oy, s, 5, 3, 6, 2, '#5eead4');
      px(ctx, ox, oy, s, 4, 7, 8, 2, '#115e59');
      px(ctx, ox, oy, s, 4, 5, 8, 1, '#ca8a04');
      px(ctx, ox, oy, s, 5, 6, 2, 2, '#facc15');
      px(ctx, ox, oy, s, 9, 6, 2, 2, '#facc15');
      // Animated tentacles
      const tShift = frame === 0 ? 0 : 1;
      px(ctx, ox, oy, s, 2, 10 + tShift, 2, 4, '#0f766e');
      px(ctx, ox, oy, s, 6, 10 - tShift, 2, 4, '#14b8a6');
      px(ctx, ox, oy, s, 9, 10 + tShift, 2, 4, '#14b8a6');
      px(ctx, ox, oy, s, 12, 10 - tShift, 2, 4, '#0f766e');
      break;
    }
    case 'boss_clam_juggernaut': {
      // Armored pearl clam with glowing core
      px(ctx, ox, oy, s, 2, 3, 12, 10, outline);
      px(ctx, ox, oy, s, 3, 4, 10, 3, '#a855f7');
      px(ctx, ox, oy, s, 4, 4, 8, 1, '#e9d5ff');
      px(ctx, ox, oy, s, 3, 10, 10, 2, '#6b21a8');
      px(ctx, ox, oy, s, 4, 7, 8, 3, '#0f172a');
      px(ctx, ox, oy, s, 6, 7, 4, 3, frame === 0 ? '#fef08a' : '#facc15');
      px(ctx, ox, oy, s, 7, 8, 2, 1, '#ffffff');
      break;
    }
    case 'boss_maelstrom_leviathan': {
      // Coiled storm sea serpent
      px(ctx, ox, oy, s, 4, 2, 8, 6, outline);
      px(ctx, ox, oy, s, 5, 3, 6, 4, '#1d4ed8');
      px(ctx, ox, oy, s, 6, 3, 4, 1, '#93c5fd');
      px(ctx, ox, oy, s, 5, 5, 2, 1, '#facc15');
      px(ctx, ox, oy, s, 9, 5, 2, 1, '#facc15');
      px(ctx, ox, oy, s, 2, 8, 12, 5, outline);
      px(ctx, ox, oy, s, 3, 9, 10, 3, '#2563eb');
      px(ctx, ox, oy, s, 4, 9 + frame, 8, 1, '#38bdf8');
      px(ctx, ox, oy, s, 1, 5 + frame, 2, 2, '#7dd3fc');
      px(ctx, ox, oy, s, 13, 6 - frame, 2, 2, '#c084fc');
      break;
    }
    case 'boss_gearwarden': {
      // Brass knight with spinning back gear
      px(ctx, ox, oy, s, 1 + (fastFrame % 2), 4, 14 - (fastFrame % 2) * 2, 6, '#92400e');
      px(ctx, ox, oy, s, 3, 2, 10, 12, outline);
      px(ctx, ox, oy, s, 4, 3, 8, 10, '#d97706');
      px(ctx, ox, oy, s, 5, 3, 6, 2, '#fde68a');
      px(ctx, ox, oy, s, 4, 10, 8, 3, '#78350f');
      px(ctx, ox, oy, s, 5, 6, 6, 2, '#0f172a');
      px(ctx, ox, oy, s, 6, 6, 4, 1, frame === 0 ? '#38bdf8' : '#7dd3fc');
      break;
    }
    case 'boss_chrono_pendulum': {
      // Floating gold clock-eye + swinging pendulum
      px(ctx, ox, oy, s, 3, 2, 10, 8, outline);
      px(ctx, ox, oy, s, 4, 3, 8, 6, '#eab308');
      px(ctx, ox, oy, s, 5, 4, 6, 4, '#fef9c3');
      px(ctx, ox, oy, s, 7, 4, 1, 3, '#0f172a');
      px(ctx, ox, oy, s, 7, 6, 3, 1, '#7c3aed');
      const swing = frame === 0 ? -2 : 2;
      px(ctx, ox, oy, s, 7 + swing * 0.5, 10, 2, 3, '#cbd5e1');
      px(ctx, ox, oy, s, 6 + swing, 12, 4, 3, '#f59e0b');
      px(ctx, ox, oy, s, 7 + swing, 13, 2, 1, '#fef08a');
      break;
    }
    case 'boss_boiler_titan': {
      // Copper furnace colossus + twin steam vents
      px(ctx, ox, oy, s, 3, 1, 2, 3, '#9a3412');
      px(ctx, ox, oy, s, 11, 1, 2, 3, '#9a3412');
      px(ctx, ox, oy, s, 3, frame === 0 ? 0 : 1, 2, 1, '#f8fafc');
      px(ctx, ox, oy, s, 11, frame === 0 ? 1 : 0, 2, 1, '#e2e8f0');
      px(ctx, ox, oy, s, 2, 3, 12, 11, outline);
      px(ctx, ox, oy, s, 3, 4, 10, 9, '#c2410c');
      px(ctx, ox, oy, s, 4, 4, 8, 2, '#fdba74');
      px(ctx, ox, oy, s, 5, 7, 6, 4, '#431407');
      px(ctx, ox, oy, s, 6, 8, 4, 2, frame === 0 ? '#facc15' : '#fb923c');
      break;
    }
    case 'boss_clockwork_sovereign': {
      // Crowned gold/violet chronometer monarch
      px(ctx, ox, oy, s, 4, 1, 8, 2, '#facc15');
      px(ctx, ox, oy, s, 5, 0, 1, 2, '#fef08a');
      px(ctx, ox, oy, s, 10, 0, 1, 2, '#fef08a');
      px(ctx, ox, oy, s, 3, 3, 10, 11, outline);
      px(ctx, ox, oy, s, 4, 4, 8, 9, '#6d28d9');
      px(ctx, ox, oy, s, 5, 4, 6, 2, '#c4b5fd');
      px(ctx, ox, oy, s, 5, 7, 6, 4, '#1e1b4b');
      px(ctx, ox, oy, s, 7, 7, 1, 3, '#facc15');
      px(ctx, ox, oy, s, 7 + (fastFrame % 2), 9, 2, 1, '#38bdf8');
      break;
    }
    case 'boss_brimstone_bot': {
      // Sulfur/charcoal alchemist golem + flame flask
      px(ctx, ox, oy, s, 3, 3, 10, 11, outline);
      px(ctx, ox, oy, s, 4, 4, 8, 9, '#44403c');
      px(ctx, ox, oy, s, 5, 4, 6, 2, '#facc15');
      px(ctx, ox, oy, s, 5, 7, 2, 2, '#fb923c');
      px(ctx, ox, oy, s, 9, 7, 2, 2, '#fb923c');
      px(ctx, ox, oy, s, 12, 8, 3, 4, '#ea580c');
      px(ctx, ox, oy, s, 13, 6 + frame, 1, 2, '#fde047');
      break;
    }
    case 'boss_prism_refractor': {
      // Faceted crystal diamond + RGB rays
      px(ctx, ox, oy, s, 6, 1, 4, 14, outline);
      px(ctx, ox, oy, s, 3, 4, 10, 8, outline);
      px(ctx, ox, oy, s, 4, 5, 8, 6, '#06b6d4');
      px(ctx, ox, oy, s, 6, 3, 4, 10, '#67e8f9');
      px(ctx, ox, oy, s, 7, 6, 2, 4, '#ffffff');
      px(ctx, ox, oy, s, 1, 6 + frame, 2, 1, '#f43f5e');
      px(ctx, ox, oy, s, 13, 7 - frame, 2, 1, '#4ade80');
      px(ctx, ox, oy, s, 7, 14, 2, 1, '#60a5fa');
      break;
    }
    case 'boss_cauldron_sentinel': {
      // Bubbling emerald-brew iron cauldron mech
      px(ctx, ox, oy, s, 4, 2 + frame, 2, 2, '#4ade80');
      px(ctx, ox, oy, s, 9, 3 - frame, 2, 2, '#bef264');
      px(ctx, ox, oy, s, 2, 4, 12, 10, outline);
      px(ctx, ox, oy, s, 3, 5, 10, 8, '#334155');
      px(ctx, ox, oy, s, 4, 5, 8, 2, '#22c55e');
      px(ctx, ox, oy, s, 5, 8, 2, 2, '#a3e635');
      px(ctx, ox, oy, s, 9, 8, 2, 2, '#a3e635');
      px(ctx, ox, oy, s, 4, 13, 3, 2, '#1e293b');
      px(ctx, ox, oy, s, 9, 13, 3, 2, '#1e293b');
      break;
    }
    case 'boss_crucible_colossus': {
      // Obsidian/magma foundry giant
      px(ctx, ox, oy, s, 2, 2, 12, 12, outline);
      px(ctx, ox, oy, s, 3, 3, 10, 10, '#27272a');
      px(ctx, ox, oy, s, 4, 4, 8, 2, '#dc2626');
      px(ctx, ox, oy, s, 5, 6, 2, 2, '#facc15');
      px(ctx, ox, oy, s, 9, 6, 2, 2, '#facc15');
      px(ctx, ox, oy, s, 4, 9, 8, 3, frame === 0 ? '#f97316' : '#ef4444');
      px(ctx, ox, oy, s, 6, 10, 4, 1, '#fef08a');
      break;
    }
    case 'boss_sky_dreadnought': {
      // Winged silver/sky airship fortress
      px(ctx, ox, oy, s, 1, 5, 14, 4, '#64748b');
      px(ctx, ox, oy, s, 2, 6, 12, 2, '#e2e8f0');
      px(ctx, ox, oy, s, 4, 3, 8, 9, outline);
      px(ctx, ox, oy, s, 5, 4, 6, 7, '#94a3b8');
      px(ctx, ox, oy, s, 6, 4, 4, 2, '#f8fafc');
      px(ctx, ox, oy, s, 6, 7, 4, 2, frame === 0 ? '#38bdf8' : '#7dd3fc');
      px(ctx, ox, oy, s, 6, 12, 4, 2, '#0284c7');
      break;
    }
    case 'boss_starlight_gatekeeper': {
      // Indigo/gold celestial sentinel + starlight halo
      px(ctx, ox, oy, s, 4, 1, 8, 1, frame === 0 ? '#fef08a' : '#facc15');
      px(ctx, ox, oy, s, 3, 3, 10, 11, outline);
      px(ctx, ox, oy, s, 4, 4, 8, 9, '#312e81');
      px(ctx, ox, oy, s, 5, 4, 6, 2, '#818cf8');
      px(ctx, ox, oy, s, 5, 7, 6, 2, '#facc15');
      px(ctx, ox, oy, s, 7, 6, 2, 4, '#fef08a');
      px(ctx, ox, oy, s, 1, 4 + frame, 1, 1, '#e879f9');
      px(ctx, ox, oy, s, 14, 8 - frame, 1, 1, '#38bdf8');
      break;
    }
    case 'boss_thunder_bastion': {
      // Obsidian storm-tower core + twin Tesla coils
      px(ctx, ox, oy, s, 2, 2, 2, 8, '#475569');
      px(ctx, ox, oy, s, 12, 2, 2, 8, '#475569');
      px(ctx, ox, oy, s, 2, 1, 2, 2, frame === 0 ? '#facc15' : '#38bdf8');
      px(ctx, ox, oy, s, 12, 1, 2, 2, frame === 0 ? '#38bdf8' : '#facc15');
      px(ctx, ox, oy, s, 4, 3, 8, 11, outline);
      px(ctx, ox, oy, s, 5, 4, 6, 9, '#1e293b');
      px(ctx, ox, oy, s, 6, 6, 4, 4, '#0f172a');
      px(ctx, ox, oy, s, 7, 7, 2, 2, '#fde047');
      break;
    }
    // ==================== ERA 3 (32-BIT PS1 LOW-POLY) PROCEDURAL BOSSES ====================
    case 'lord_null_32bit': {
      // Real 32-bit low-poly Lord Null + orbiting gravity-violet diamond polyhedra + Phase 3 octagonal wireframe barrier
      ctx.fillStyle = frame === 0 ? 'rgba(192, 132, 252, 0.24)' : 'rgba(244, 63, 94, 0.30)';
      ctx.fillRect(ox + 1 * s, oy + 1 * s, 14 * s, 14 * s);
      const drew = sprites && sprites.drawNpc(ctx, 'lord_null', '32bit', ox + 1 * s, oy + 1 * s, 14 * s, 14 * s);
      if (!drew) {
        px(ctx, ox, oy, s, 4, 2, 8, 12, outline);
        px(ctx, ox, oy, s, 5, 3, 6, 4, '#4c1d95');
        px(ctx, ox, oy, s, 6, 4, 1, 2, '#f43f5e');
        px(ctx, ox, oy, s, 9, 4, 1, 2, '#f43f5e');
        px(ctx, ox, oy, s, 4, 7, 8, 6, '#2e1065');
        px(ctx, ox, oy, s, 6, 8, 4, 4, '#c084fc');
      }
      // Orbiting gravity-violet diamond polyhedra
      const cx = ox + size / 2;
      const cy = oy + size / 2;
      const orbA = (timeMs / 750) % (Math.PI * 2);
      for (let i = 0; i < 4; i += 1) {
        const a = orbA + (i * Math.PI) / 2;
        const dx2 = Math.round(cx + Math.cos(a) * size * 0.44);
        const dy2 = Math.round(cy + Math.sin(a) * size * 0.44);
        ctx.fillStyle = i % 2 === 0 ? '#c084fc' : '#f43f5e';
        ctx.beginPath();
        ctx.moveTo(dx2, dy2 - 3);
        ctx.lineTo(dx2 + 3, dy2);
        ctx.lineTo(dx2, dy2 + 3);
        ctx.lineTo(dx2 - 3, dy2);
        ctx.closePath();
        ctx.fill();
      }
      if (opts.phaseIndex === 2) {
        ctx.save();
        ctx.strokeStyle = frame === 0 ? '#e879f9' : '#38bdf8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        const rad = size * 0.49;
        for (let i = 0; i < 8; i += 1) {
          const a = -orbA + (i * Math.PI) / 4;
          const vx = cx + Math.cos(a) * rad;
          const vy = cy + Math.sin(a) * rad;
          if (i === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }
      break;
    }
    case 'boss_monolith_walker': {
      // Stepped sandstone monolith golem with emerald rune joints and amber visor
      px(ctx, ox, oy, s, 3, 2, 10, 12, outline);
      px(ctx, ox, oy, s, 4, 3, 8, 10, '#a8a29e');
      px(ctx, ox, oy, s, 4, 3, 4, 4, '#d6d3d1'); // lit facet
      px(ctx, ox, oy, s, 8, 7, 4, 6, '#57534e'); // shadow facet
      px(ctx, ox, oy, s, 5, 5, 6, 2, '#1c1917');
      px(ctx, ox, oy, s, 6, 5, 4, 1, frame === 0 ? '#f59e0b' : '#fde047');
      // Emerald rune joints
      px(ctx, ox, oy, s, 2, 6, 2, 4, '#10b981');
      px(ctx, ox, oy, s, 12, 6, 2, 4, '#10b981');
      px(ctx, ox, oy, s, 6, 9, 4, 1, '#34d399');
      px(ctx, ox, oy, s, 4, 14, 3, 2, outline);
      px(ctx, ox, oy, s, 9, 14, 3, 2, outline);
      break;
    }
    case 'boss_stepstone_sentinel': {
      // Pyramid-crested desert obelisk guardian with floating stepped rings and golden eye
      px(ctx, ox, oy, s, 6, 1, 4, 2, '#fde68a');
      px(ctx, ox, oy, s, 4, 3, 8, 10, outline);
      px(ctx, ox, oy, s, 5, 4, 3, 8, '#fbbf24'); // lit sandstone facet
      px(ctx, ox, oy, s, 8, 4, 3, 8, '#b45309'); // shaded facet
      px(ctx, ox, oy, s, 6, 5, 4, 3, '#1e1b4b');
      px(ctx, ox, oy, s, 7, 6, 2, 1, frame === 0 ? '#fef08a' : '#ffffff');
      // Floating stepped rings
      const rOff = frame === 0 ? 0 : 1;
      px(ctx, ox, oy, s, 1, 7 + rOff, 3, 1, '#fde68a');
      px(ctx, ox, oy, s, 12, 7 - rOff, 3, 1, '#fde68a');
      px(ctx, ox, oy, s, 3, 13, 10, 2, '#92400e');
      break;
    }
    case 'boss_skyforge_mech': {
      // Winged iron-and-brass anvil mech with molten furnace core and twin hammer pauldrons
      px(ctx, ox, oy, s, 1, 4, 3, 5, '#b45309'); // left hammer pauldron
      px(ctx, ox, oy, s, 12, 4, 3, 5, '#b45309'); // right hammer pauldron
      px(ctx, ox, oy, s, 1, 4, 2, 2, '#fde68a');
      px(ctx, ox, oy, s, 13, 4, 2, 2, '#fde68a');
      px(ctx, ox, oy, s, 3, 2, 10, 12, outline);
      px(ctx, ox, oy, s, 4, 3, 4, 10, '#64748b');
      px(ctx, ox, oy, s, 8, 3, 4, 10, '#334155');
      px(ctx, ox, oy, s, 5, 4, 6, 2, '#f97316');
      px(ctx, ox, oy, s, 5, 7, 6, 4, '#7c2d12');
      px(ctx, ox, oy, s, 6, 8, 4, 2, frame === 0 ? '#facc15' : '#fb923c');
      break;
    }
    case 'boss_prism_hydra': {
      // Three-headed crystalline prism construct casting cyan/magenta/gold facets
      px(ctx, ox, oy, s, 2, 2 + frame, 3, 4, '#22d3ee'); // left prism head
      px(ctx, ox, oy, s, 6, 1 - frame, 4, 4, '#facc15'); // center prism head
      px(ctx, ox, oy, s, 11, 2 + frame, 3, 4, '#e879f9'); // right prism head
      px(ctx, ox, oy, s, 3, 6, 10, 8, outline);
      px(ctx, ox, oy, s, 4, 7, 4, 6, '#38bdf8');
      px(ctx, ox, oy, s, 8, 7, 4, 6, '#a855f7');
      px(ctx, ox, oy, s, 6, 8, 4, 4, '#ffffff');
      px(ctx, ox, oy, s, 7, 9, 2, 2, frame === 0 ? '#fef08a' : '#67e8f9');
      break;
    }
    case 'boss_archive_automaton': {
      // Floating geometric crystal-cube librarian with orbiting cyan data rings and sapphire lens
      px(ctx, ox, oy, s, 3, 3, 10, 10, outline);
      px(ctx, ox, oy, s, 4, 4, 4, 4, '#7dd3fc'); // top-left lit face
      px(ctx, ox, oy, s, 8, 4, 4, 4, '#0284c7'); // top-right mid face
      px(ctx, ox, oy, s, 4, 8, 8, 4, '#0369a1'); // bottom shadow face
      px(ctx, ox, oy, s, 6, 6, 4, 4, '#0f172a');
      px(ctx, ox, oy, s, 7, 7, 2, 2, frame === 0 ? '#38bdf8' : '#e0f2fe');
      const ringS = fastFrame % 2;
      px(ctx, ox, oy, s, 1, 5 + ringS, 2, 5, '#67e8f9');
      px(ctx, ox, oy, s, 13, 6 - ringS, 2, 5, '#67e8f9');
      break;
    }
    case 'boss_ink_wraith': {
      // Hooded indigo-and-silver ink-quill construct with ink tendrils and glowing parchment runes
      px(ctx, ox, oy, s, 4, 1, 8, 11, outline);
      px(ctx, ox, oy, s, 5, 2, 3, 9, '#4f46e5');
      px(ctx, ox, oy, s, 8, 2, 3, 9, '#312e81');
      px(ctx, ox, oy, s, 5, 4, 6, 3, '#0f172a');
      px(ctx, ox, oy, s, 6, 5, 1, 1, '#fef08a');
      px(ctx, ox, oy, s, 9, 5, 1, 1, '#fef08a');
      // Silver quill crest + tendrils
      px(ctx, ox, oy, s, 12, 2, 2, 6, '#e2e8f0');
      px(ctx, ox, oy, s, 3, 12 + frame, 2, 3, '#1e1b4b');
      px(ctx, ox, oy, s, 7, 12 - frame, 2, 3, '#4338ca');
      px(ctx, ox, oy, s, 11, 12 + frame, 2, 3, '#1e1b4b');
      break;
    }
    case 'boss_glitch_ram': {
      // Armored prism-battering-ram juggernaut with faceted cyan/magenta shield plates
      px(ctx, ox, oy, s, 2, 3, 12, 10, outline);
      px(ctx, ox, oy, s, 3, 4, 5, 8, '#0891b2'); // cyan shield facet
      px(ctx, ox, oy, s, 8, 4, 5, 8, '#be185d'); // magenta shield facet
      px(ctx, ox, oy, s, 3, 4, 10, 2, '#67e8f9'); // top bevel
      px(ctx, ox, oy, s, 5, 6, 6, 3, '#0f172a');
      px(ctx, ox, oy, s, 6, 7, 4, 1, frame === 0 ? '#f43f5e' : '#22d3ee');
      // Battering ram horns
      px(ctx, ox, oy, s, 0, 5, 2, 4, '#f472b6');
      px(ctx, ox, oy, s, 14, 5, 2, 4, '#22d3ee');
      px(ctx, ox, oy, s, 4, 13, 3, 2, '#334155');
      px(ctx, ox, oy, s, 9, 13, 3, 2, '#334155');
      break;
    }
    // ==================== ERA 4 (64-BIT N64) PROCEDURAL BOSSES ====================
    case 'lord_null_64bit': {
      // Real N64 3D Lord Null Sovereign + golden-violet Crown Rift aura + rotating 64-bit prismatic double-ring barrier in Phase 3
      const cx = ox + size / 2;
      const cy = oy + size / 2;
      const auraGrad = ctx.createRadialGradient(cx, cy, size * 0.1, cx, cy, size * 0.56);
      auraGrad.addColorStop(0, frame === 0 ? 'rgba(250, 204, 21, 0.38)' : 'rgba(192, 132, 252, 0.42)');
      auraGrad.addColorStop(0.6, 'rgba(124, 58, 237, 0.24)');
      auraGrad.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = auraGrad;
      ctx.fillRect(ox, oy, size, size);
      const drew = sprites && sprites.drawNpc(ctx, 'lord_null', '64bit', ox + 1 * s, oy + 1 * s, 14 * s, 14 * s);
      if (!drew) {
        px(ctx, ox, oy, s, 4, 2, 8, 12, outline);
        px(ctx, ox, oy, s, 5, 3, 6, 4, '#4c1d95');
        px(ctx, ox, oy, s, 6, 4, 1, 2, '#facc15');
        px(ctx, ox, oy, s, 9, 4, 1, 2, '#facc15');
        px(ctx, ox, oy, s, 4, 7, 8, 6, '#3b0764');
        px(ctx, ox, oy, s, 6, 8, 4, 4, '#c084fc');
      }
      // Golden sovereign crown
      px(ctx, ox, oy, s, 5, 1, 6, 1, '#facc15');
      px(ctx, ox, oy, s, 5, 0, 1, 2, '#fde047');
      px(ctx, ox, oy, s, 7, 0, 2, 2, '#fef08a');
      px(ctx, ox, oy, s, 10, 0, 1, 2, '#fde047');
      if (opts.phaseIndex === 2) {
        const baseA = (timeMs / 650) % (Math.PI * 2);
        for (let i = 0; i < 8; i += 1) {
          const a1 = baseA + (i * Math.PI) / 4;
          const a2 = -baseA * 1.2 + (i * Math.PI) / 4;
          ctx.fillStyle = i % 2 === 0 ? '#facc15' : '#38bdf8';
          ctx.fillRect(Math.round(cx + Math.cos(a1) * size * 0.49 - s), Math.round(cy + Math.sin(a1) * size * 0.49 - s), Math.max(2, Math.round(s * 1.4)), Math.max(2, Math.round(s * 1.4)));
          ctx.fillStyle = i % 2 === 0 ? '#c084fc' : '#f43f5e';
          ctx.fillRect(Math.round(cx + Math.cos(a2) * size * 0.34 - s * 0.7), Math.round(cy + Math.sin(a2) * size * 0.34 - s * 0.7), Math.max(2, Math.round(s)), Math.max(2, Math.round(s)));
        }
      }
      break;
    }
    case 'boss_sky_glider': {
      // Swept-wing cobalt/white glider bot with sky-blue visor and jet thruster
      px(ctx, ox, oy, s, 0, 5 - frame, 4, 4, '#0284c7');
      px(ctx, ox, oy, s, 1, 5 - frame, 3, 2, '#e0f2fe');
      px(ctx, ox, oy, s, 12, 5 - frame, 4, 4, '#0284c7');
      px(ctx, ox, oy, s, 12, 5 - frame, 3, 2, '#e0f2fe');
      px(ctx, ox, oy, s, 4, 2, 8, 10, outline);
      px(ctx, ox, oy, s, 5, 3, 6, 8, '#f8fafc');
      px(ctx, ox, oy, s, 5, 3, 6, 3, '#1d4ed8');
      px(ctx, ox, oy, s, 5, 6, 6, 2, '#0f172a');
      px(ctx, ox, oy, s, 6, 6, 4, 1, frame === 0 ? '#38bdf8' : '#bae6fd');
      // Jet thruster flame
      px(ctx, ox, oy, s, 6, 12, 4, 2, '#334155');
      px(ctx, ox, oy, s, 7, 14, 2, 2, frame === 0 ? '#38bdf8' : '#facc15');
      break;
    }
    case 'boss_kiln_mech': {
      // Glass-domed furnace automaton with glowing molten-cyan core
      px(ctx, ox, oy, s, 3, 2, 10, 11, outline);
      px(ctx, ox, oy, s, 4, 3, 8, 4, '#0891b2'); // glass dome
      px(ctx, ox, oy, s, 5, 3, 3, 2, '#e0f2fe'); // specular dome glint
      px(ctx, ox, oy, s, 4, 7, 8, 5, '#334155'); // furnace chassis
      px(ctx, ox, oy, s, 5, 8, 6, 3, frame === 0 ? '#22d3ee' : '#67e8f9'); // molten-cyan core
      px(ctx, ox, oy, s, 7, 9, 2, 1, '#ffffff');
      px(ctx, ox, oy, s, 2, 8, 2, 3, '#475569');
      px(ctx, ox, oy, s, 12, 8, 2, 3, '#475569');
      px(ctx, ox, oy, s, 4, 13, 3, 2, outline);
      px(ctx, ox, oy, s, 9, 13, 3, 2, outline);
      break;
    }
    case 'boss_signal_jammer': {
      // Broadcast prism tower with pulsing orange/gold dishes
      px(ctx, ox, oy, s, 7, 0, 2, 3, '#facc15');
      px(ctx, ox, oy, s, 5, 2, 6, 2, frame === 0 ? '#fb923c' : '#fde047');
      px(ctx, ox, oy, s, 4, 4, 8, 10, outline);
      px(ctx, ox, oy, s, 5, 5, 6, 8, '#1e293b');
      px(ctx, ox, oy, s, 6, 6, 4, 3, '#ea580c');
      px(ctx, ox, oy, s, 7, 7, 2, 1, '#fef08a');
      // Pulsing twin signal dishes
      px(ctx, ox, oy, s, 1, 5, 3, 4, '#9a3412');
      px(ctx, ox, oy, s, 2, 6, 1, 2, frame === 0 ? '#fde047' : '#fb923c');
      px(ctx, ox, oy, s, 12, 5, 3, 4, '#9a3412');
      px(ctx, ox, oy, s, 13, 6, 1, 2, frame === 0 ? '#fde047' : '#fb923c');
      px(ctx, ox, oy, s, 3, 14, 10, 2, '#475569');
      break;
    }
    case 'boss_rig_golem': {
      // Heavy brass gantry colossus with spotlight chest
      px(ctx, ox, oy, s, 2, 2, 12, 11, outline);
      px(ctx, ox, oy, s, 3, 3, 10, 9, '#b45309');
      px(ctx, ox, oy, s, 4, 3, 8, 2, '#fbbf24'); // brass gantry top beam
      px(ctx, ox, oy, s, 5, 5, 6, 2, '#1c1917');
      px(ctx, ox, oy, s, 6, 5, 4, 1, '#fef08a');
      // Spotlight chest
      px(ctx, ox, oy, s, 5, 8, 6, 3, '#78350f');
      px(ctx, ox, oy, s, 6, 8, 4, 3, frame === 0 ? '#fde047' : '#ffffff');
      px(ctx, ox, oy, s, 1, 5, 2, 6, '#92400e');
      px(ctx, ox, oy, s, 13, 5, 2, 6, '#92400e');
      px(ctx, ox, oy, s, 3, 13, 4, 2, outline);
      px(ctx, ox, oy, s, 9, 13, 4, 2, outline);
      break;
    }
    case 'boss_drone_core': {
      // Hexagonal amber honeycomb core with orbiting pixel-drones
      px(ctx, ox, oy, s, 4, 2, 8, 12, outline);
      px(ctx, ox, oy, s, 2, 4, 12, 8, outline);
      px(ctx, ox, oy, s, 5, 3, 6, 10, '#d97706');
      px(ctx, ox, oy, s, 3, 5, 10, 6, '#f59e0b');
      px(ctx, ox, oy, s, 6, 6, 4, 4, '#78350f');
      px(ctx, ox, oy, s, 7, 7, 2, 2, frame === 0 ? '#fef08a' : '#ffffff');
      // Orbiting pixel-drones
      const dShift = fastFrame % 2;
      px(ctx, ox, oy, s, 1, 2 + dShift, 2, 2, '#fde047');
      px(ctx, ox, oy, s, 13, 11 - dShift, 2, 2, '#fde047');
      px(ctx, ox, oy, s, 13, 2 - dShift, 2, 1, '#fbbf24');
      px(ctx, ox, oy, s, 1, 12 + dShift, 2, 1, '#fbbf24');
      break;
    }
    case 'boss_iron_arbiter': {
      // Armored iron balance-knight with twin silver scale pans
      px(ctx, ox, oy, s, 4, 2, 8, 12, outline);
      px(ctx, ox, oy, s, 5, 3, 6, 4, '#64748b'); // helm
      px(ctx, ox, oy, s, 6, 4, 4, 2, '#0f172a');
      px(ctx, ox, oy, s, 7, 4, 2, 1, '#e2e8f0');
      px(ctx, ox, oy, s, 5, 7, 6, 6, '#475569'); // iron cuirass
      px(ctx, ox, oy, s, 7, 8, 2, 4, '#cbd5e1');
      // Twin silver scale pans
      const tilt = frame === 0 ? 0 : 1;
      px(ctx, ox, oy, s, 1, 5, 14, 1, '#e2e8f0'); // crossbar
      px(ctx, ox, oy, s, 1, 7 + tilt, 3, 2, '#cbd5e1');
      px(ctx, ox, oy, s, 12, 8 - tilt, 3, 2, '#cbd5e1');
      px(ctx, ox, oy, s, 4, 14, 3, 2, outline);
      px(ctx, ox, oy, s, 9, 14, 3, 2, outline);
      break;
    }
    case 'boss_banner_sentinel': {
      // Crested silver heraldic knight with royal banner
      px(ctx, ox, oy, s, 12, 1, 1, 13, '#e2e8f0'); // banner pole
      px(ctx, ox, oy, s, 13, 2, 3, 5, frame === 0 ? '#6366f1' : '#818cf8'); // royal banner
      px(ctx, ox, oy, s, 14, 3, 1, 2, '#facc15');
      px(ctx, ox, oy, s, 3, 2, 8, 12, outline);
      px(ctx, ox, oy, s, 4, 3, 6, 4, '#cbd5e1');
      px(ctx, ox, oy, s, 5, 1, 4, 2, '#f8fafc'); // silver crest
      px(ctx, ox, oy, s, 5, 4, 4, 2, '#1e293b');
      px(ctx, ox, oy, s, 6, 4, 2, 1, '#38bdf8');
      px(ctx, ox, oy, s, 4, 7, 6, 6, '#94a3b8');
      px(ctx, ox, oy, s, 5, 8, 4, 4, '#e2e8f0');
      px(ctx, ox, oy, s, 4, 14, 2, 2, outline);
      px(ctx, ox, oy, s, 8, 14, 2, 2, outline);
      break;
    }
    case 'boss_polyhedron_titan': {
      // Floating faceted golden-white polyhedron titan with orbiting vertices
      px(ctx, ox, oy, s, 6, 1, 4, 2, '#fef08a');
      px(ctx, ox, oy, s, 3, 3, 10, 10, outline);
      px(ctx, ox, oy, s, 4, 4, 4, 4, '#ffffff'); // top-left bright facet
      px(ctx, ox, oy, s, 8, 4, 4, 4, '#fde047'); // top-right gold facet
      px(ctx, ox, oy, s, 4, 8, 4, 4, '#eab308'); // bottom-left mid facet
      px(ctx, ox, oy, s, 8, 8, 4, 4, '#ca8a04'); // bottom-right deep facet
      px(ctx, ox, oy, s, 6, 6, 4, 4, '#0f172a');
      px(ctx, ox, oy, s, 7, 7, 2, 2, frame === 0 ? '#fef08a' : '#38bdf8');
      // Orbiting golden vertices
      const vShift = fastFrame % 2;
      px(ctx, ox, oy, s, 1, 7 + vShift, 2, 2, '#fef08a');
      px(ctx, ox, oy, s, 13, 7 - vShift, 2, 2, '#fef08a');
      px(ctx, ox, oy, s, 7, 13, 2, 2, '#fde047');
      break;
    }
    case 'boss_lockstep_sentinel': {
      // Copper clock-gate guardian with 3-state signal core
      px(ctx, ox, oy, s, 2, 2, 12, 12, outline);
      px(ctx, ox, oy, s, 3, 3, 10, 10, '#c2410c'); // copper body
      px(ctx, ox, oy, s, 4, 3, 8, 2, '#fdba74'); // polished rim
      px(ctx, ox, oy, s, 5, 5, 6, 6, '#1c1917'); // signal housing
      // 3-state signal core (red / amber / emerald)
      px(ctx, ox, oy, s, 6, 6, 4, 1, fastFrame === 0 ? '#ef4444' : '#7f1d1d');
      px(ctx, ox, oy, s, 6, 8, 4, 1, fastFrame === 1 ? '#facc15' : '#713f12');
      px(ctx, ox, oy, s, 6, 10, 4, 1, fastFrame >= 2 ? '#34d399' : '#064e3b');
      px(ctx, ox, oy, s, 3, 14, 3, 2, outline);
      px(ctx, ox, oy, s, 10, 14, 3, 2, outline);
      break;
    }
    case 'boss_spire_colossus': {
      // Carved stone spire guardian with glowing keystone runes
      px(ctx, ox, oy, s, 6, 1, 4, 2, '#d6d3d1'); // spire peak
      px(ctx, ox, oy, s, 4, 3, 8, 11, outline);
      px(ctx, ox, oy, s, 5, 4, 6, 9, '#78716c'); // carved stone
      px(ctx, ox, oy, s, 5, 4, 3, 9, '#a8a29e'); // lit facet
      px(ctx, ox, oy, s, 6, 5, 4, 2, '#1c1917');
      px(ctx, ox, oy, s, 7, 5, 2, 1, '#fde68a');
      // Glowing keystone runes
      const runeCol = frame === 0 ? '#fde047' : '#38bdf8';
      px(ctx, ox, oy, s, 7, 8, 2, 1, runeCol);
      px(ctx, ox, oy, s, 6, 10, 4, 1, runeCol);
      px(ctx, ox, oy, s, 3, 13, 10, 2, '#57534e');
      break;
    }
    case 'boss_arch_warden': {
      // Towering granite archway sentinel with carved dragon crest
      px(ctx, ox, oy, s, 2, 2, 12, 13, outline);
      px(ctx, ox, oy, s, 3, 3, 10, 4, '#57534e'); // arch lintel
      px(ctx, ox, oy, s, 6, 2, 4, 3, '#cbd5e1'); // carved dragon keystone crest
      px(ctx, ox, oy, s, 7, 3, 2, 1, frame === 0 ? '#facc15' : '#38bdf8');
      px(ctx, ox, oy, s, 3, 7, 3, 7, '#44403c'); // left pillar
      px(ctx, ox, oy, s, 10, 7, 3, 7, '#44403c'); // right pillar
      px(ctx, ox, oy, s, 6, 7, 4, 6, '#1e1b4b'); // archway core
      px(ctx, ox, oy, s, 7, 8, 2, 4, frame === 0 ? '#38bdf8' : '#a5f3fc');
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

const DRAGON_PALETTES = {
  gale: { body: '#38bdf8', wing: '#e0f2fe', wingDark: '#7dd3fc', belly: '#bae6fd', eye: '#ffffff', spark: '#e0f2fe' },
  nova: { body: '#6366f1', wing: '#facc15', wingDark: '#eab308', belly: '#fef08a', eye: '#fde047', spark: '#e879f9' },
  ripple: { body: '#0ea5e9', wing: '#67e8f9', wingDark: '#0284c7', belly: '#cffafe', eye: '#ffffff', spark: '#22d3ee' },
  gullwing: { body: '#e2e8f0', wing: '#7dd3fc', wingDark: '#38bdf8', belly: '#f8fafc', eye: '#0284c7', spark: '#bae6fd' },
  nacre: { body: '#c084fc', wing: '#fef08a', wingDark: '#e9d5ff', belly: '#fdf4ff', eye: '#ffffff', spark: '#fde047' },
  tempest: { body: '#2563eb', wing: '#60a5fa', wingDark: '#1d4ed8', belly: '#bfdbfe', eye: '#facc15', spark: '#c084fc' },
  sprocket: { body: '#d97706', wing: '#fde68a', wingDark: '#b45309', belly: '#fef3c7', eye: '#38bdf8', spark: '#f59e0b' },
  tock: { body: '#eab308', wing: '#c4b5fd', wingDark: '#a16207', belly: '#fef9c3', eye: '#7c3aed', spark: '#fde047' },
  piston: { body: '#ea580c', wing: '#e2e8f0', wingDark: '#9a3412', belly: '#fed7aa', eye: '#fef08a', spark: '#f8fafc' },
  aether: { body: '#7c3aed', wing: '#38bdf8', wingDark: '#5b21b6', belly: '#ddd6fe', eye: '#fde047', spark: '#67e8f9' },
  cinderel: { body: '#ef4444', wing: '#fb923c', wingDark: '#b91c1c', belly: '#fed7aa', eye: '#fef08a', spark: '#facc15' },
  prism: { body: '#06b6d4', wing: '#f472b6', wingDark: '#0891b2', belly: '#cffafe', eye: '#ffffff', spark: '#fde047' },
  elixir: { body: '#10b981', wing: '#a3e635', wingDark: '#047857', belly: '#d1fae5', eye: '#fef08a', spark: '#bef264' },
  crucible: { body: '#b91c1c', wing: '#f59e0b', wingDark: '#7f1d1d', belly: '#fca5a5', eye: '#fef08a', spark: '#fb923c' },
  nimbus: { body: '#94a3b8', wing: '#f8fafc', wingDark: '#cbd5e1', belly: '#f1f5f9', eye: '#38bdf8', spark: '#e0f2fe' },
  comet: { body: '#4f46e5', wing: '#fde047', wingDark: '#4338ca', belly: '#e0e7ff', eye: '#ffffff', spark: '#f472b6' },
  fulmin: { body: '#0284c7', wing: '#facc15', wingDark: '#0369a1', belly: '#bae6fd', eye: '#fef08a', spark: '#fde047' },
  zenith: { body: '#a855f7', wing: '#facc15', wingDark: '#22d3ee', belly: '#fef08a', eye: '#ffffff', spark: '#f472b6' },
  // Era 3 (32-Bit) Dragons
  terracrest: { body: '#92400e', wing: '#34d399', wingDark: '#065f46', belly: '#fde68a', eye: '#facc15', spark: '#6ee7b7' },
  tally: { body: '#d97706', wing: '#fde68a', wingDark: '#b45309', belly: '#fef3c7', eye: '#ffffff', spark: '#fbbf24' },
  anvilwing: { body: '#ea580c', wing: '#facc15', wingDark: '#9a3412', belly: '#fed7aa', eye: '#fef08a', spark: '#fb923c' },
  lumina: { body: '#eab308', wing: '#67e8f9', wingDark: '#0284c7', belly: '#fef9c3', eye: '#ffffff', spark: '#e879f9' },
  chronis: { body: '#0284c7', wing: '#a5f3fc', wingDark: '#0369a1', belly: '#e0f2fe', eye: '#fde047', spark: '#67e8f9' },
  scribe: { body: '#4338ca', wing: '#c7d2fe', wingDark: '#312e81', belly: '#e0e7ff', eye: '#fef08a', spark: '#818cf8' },
  aegis: { body: '#0891b2', wing: '#f472b6', wingDark: '#be185d', belly: '#cffafe', eye: '#ffffff', spark: '#22d3ee' },
  vortex: { body: '#7c3aed', wing: '#f43f5e', wingDark: '#4c1d95', belly: '#e9d5ff', eye: '#fde047', spark: '#c084fc' },
  // Era 4 (64-Bit N64) Dragons
  polywing: { body: '#0284c7', wing: '#bae6fd', wingDark: '#0369a1', belly: '#e0f2fe', eye: '#ffffff', spark: '#38bdf8' },
  facet: { body: '#0891b2', wing: '#e0f2fe', wingDark: '#155e75', belly: '#cffafe', eye: '#ffffff', spark: '#67e8f9' },
  cluster: { body: '#ea580c', wing: '#fde047', wingDark: '#9a3412', belly: '#ffedd5', eye: '#ffffff', spark: '#fb923c' },
  mount: { body: '#b45309', wing: '#fde68a', wingDark: '#78350f', belly: '#fef3c7', eye: '#38bdf8', spark: '#f59e0b' },
  hive: { body: '#d97706', wing: '#fef08a', wingDark: '#92400e', belly: '#fef9c3', eye: '#ffffff', spark: '#fbbf24' },
  scale: { body: '#475569', wing: '#e2e8f0', wingDark: '#334155', belly: '#cbd5e1', eye: '#38bdf8', spark: '#94a3b8' },
  crest: { body: '#64748b', wing: '#f8fafc', wingDark: '#475569', belly: '#e2e8f0', eye: '#facc15', spark: '#e2e8f0' },
  vector: { body: '#eab308', wing: '#ffffff', wingDark: '#ca8a04', belly: '#fef9c3', eye: '#38bdf8', spark: '#fef08a' },
  latch: { body: '#c2410c', wing: '#fdba74', wingDark: '#7c2d12', belly: '#ffedd5', eye: '#34d399', spark: '#fb923c' },
  vertex: { body: '#78716c', wing: '#fde68a', wingDark: '#44403c', belly: '#d6d3d1', eye: '#fef08a', spark: '#a8a29e' },
  keystone: { body: '#57534e', wing: '#cbd5e1', wingDark: '#292524', belly: '#a8a29e', eye: '#38bdf8', spark: '#e2e8f0' },
  aurelion: { body: '#eab308', wing: '#c084fc', wingDark: '#7c3aed', belly: '#fef08a', eye: '#ffffff', spark: '#facc15' },
};

/**
 * Draws a crisp procedural 8-bit/16-bit dragon sprite when not in npcs_and_dragons sheet.
 */
export function drawProceduralDragon(ctx, dragonKey, dx, dy, size, timeMs = 0) {
  const frame = Math.floor(timeMs / 450) % 2;
  const s = size / 16;
  const ox = Math.round(dx);
  const oy = Math.round(dy + (frame === 0 ? 0 : -1));
  const outline = '#0b1020';
  const cleanKey = String(dragonKey || 'gale').replace(/^dragon-/, '').toLowerCase();
  const pal = DRAGON_PALETTES[cleanKey] || DRAGON_PALETTES.gale;

  // 2-tone shaded wings
  px(ctx, ox, oy, s, 1, 5 - frame, 4, 4, pal.wingDark);
  px(ctx, ox, oy, s, 1, 5 - frame, 3, 2, pal.wing);
  px(ctx, ox, oy, s, 11, 5 - frame, 4, 4, pal.wingDark);
  px(ctx, ox, oy, s, 12, 5 - frame, 3, 2, pal.wing);
  // Body & head
  px(ctx, ox, oy, s, 4, 3, 8, 10, outline);
  px(ctx, ox, oy, s, 5, 4, 6, 8, pal.body);
  px(ctx, ox, oy, s, 6, 8, 4, 3, pal.belly);
  // Horns / crest
  px(ctx, ox, oy, s, 5, 2, 1, 2, pal.wing);
  px(ctx, ox, oy, s, 10, 2, 1, 2, pal.wing);
  // Eyes
  px(ctx, ox, oy, s, 6, 5, 1, 2, pal.eye);
  px(ctx, ox, oy, s, 9, 5, 1, 2, pal.eye);
  // Element sparkle + 64-bit wing specular & Aurelion crown sparkle
  px(ctx, ox, oy, s, 2, 2 + frame, 1, 1, pal.spark);
  px(ctx, ox, oy, s, 13, 3 - frame, 1, 1, pal.wing);
  px(ctx, ox, oy, s, 2, 5 - frame, 1, 1, '#ffffff');
  px(ctx, ox, oy, s, 13, 5 - frame, 1, 1, '#ffffff');
  if (cleanKey === 'aurelion') {
    px(ctx, ox, oy, s, 6, 1, 4, 1, '#facc15');
    px(ctx, ox, oy, s, 7, 0, 2, 1, frame === 0 ? '#ffffff' : '#fef08a');
  }
}

/**
 * Renders a standalone animated boss portrait (for Pre-Battle Recap & Dialogue Box).
 */
export function drawBossPortrait(canvas, boss, sprites, timeMs = 0, animState = 'idle', eraKey = '8bit') {
  if (!canvas || !boss) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = false;

  const elem = ELEMENT_COLORS[boss.element] || ELEMENT_COLORS.Lightning;
  if ((eraKey === '16bit' || eraKey === '32bit' || eraKey === '64bit') && sprites?.drawPortraitBackdrop) {
    sprites.drawPortraitBackdrop(ctx, w, h, eraKey, 'dragon');
    ctx.strokeStyle = eraKey === '64bit' ? '#facc15' : elem.main;
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);
    if (eraKey === '64bit') {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
      ctx.lineWidth = 1;
      ctx.strokeRect(3.5, 3.5, w - 7, h - 7);
    }
  } else {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = elem.dark;
    ctx.fillRect(2, 2, w - 4, h - 4);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(4, 4, w - 8, h - 8);
  }

  const bob = animState === 'taunt'
    ? 0
    : (Math.floor(timeMs / 400) % 2 === 0 ? 0 : -2);
  const swaggerX = animState === 'taunt' ? (Math.floor(timeMs / 90) % 2 === 0 ? -2 : 2) : 0;
  const pad = Math.round(w * 0.12);
  drawProceduralBoss(ctx, boss.spriteKey, sprites, pad + swaggerX, pad + bob, w - pad * 2, timeMs, {});
}

export class BossArenaRenderer {
  constructor(canvas, { sprites, appearance, boss, dragonKey, phase, phaseIndex = 0, theme = 'meadow', eraKey = '8bit' }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.sprites = sprites;
    this.appearance = appearance || {};
    this.boss = boss || {};
    this.dragonKey = dragonKey || 'spark';
    this.phase = phase;
    this.phaseIndex = phaseIndex;
    this.theme = theme || phase?.arena?.theme || 'meadow';
    this.eraKey = eraKey === '64bit' ? '64bit' : eraKey === '32bit' ? '32bit' : eraKey === '16bit' ? '16bit' : '8bit';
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

        // Base floor (era-aware 8-bit, 16-bit SNES, 32-bit PS1, or 64-bit N64 with 2x2 tile variants)
        const isRich = this.eraKey === '16bit' || this.eraKey === '32bit' || this.eraKey === '64bit';
        const floorId = isRich && this.sprites?.getTileVariantId
          ? this.sprites.getTileVariantId(themeSpec.floor, '16bit', x, y)
          : themeSpec.floor;
        const drewFloor = this.sprites && this.sprites.drawTile(ctx, floorId, this.eraKey, pxX, pxY, TILE_PX, TILE_PX);
        if (!drewFloor) {
          ctx.fillStyle = themeSpec.floorBg;
          ctx.fillRect(pxX, pxY, TILE_PX, TILE_PX);
        }

        if (ch === '#') {
          const wallId = isRich && this.sprites?.getTileVariantId
            ? this.sprites.getTileVariantId(themeSpec.wall, '16bit', x, y)
            : themeSpec.wall;
          const drewWall = this.sprites && this.sprites.drawTile(ctx, wallId, this.eraKey, pxX, pxY, TILE_PX, TILE_PX);
          if (!drewWall) {
            ctx.fillStyle = themeSpec.wallBg;
            ctx.fillRect(pxX, pxY, TILE_PX, TILE_PX);
            ctx.fillStyle = 'rgba(255,255,255,0.12)';
            ctx.fillRect(pxX + 2, pxY + 2, TILE_PX - 4, 4);
            ctx.fillStyle = 'rgba(0,0,0,0.35)';
            ctx.fillRect(pxX + 2, pxY + TILE_PX - 6, TILE_PX - 4, 4);
          }
          if (this.eraKey === '32bit' || this.eraKey === '64bit') {
            // 32-bit/64-bit beveled 3D block highlight & extrusion shadow
            ctx.fillStyle = this.eraKey === '64bit' ? 'rgba(255, 255, 255, 0.28)' : 'rgba(255, 255, 255, 0.22)';
            ctx.fillRect(pxX, pxY, TILE_PX, 3);
            ctx.fillRect(pxX, pxY, 3, TILE_PX);
            ctx.fillStyle = 'rgba(7, 11, 22, 0.48)';
            ctx.fillRect(pxX, pxY + TILE_PX - 4, TILE_PX, 4);
            ctx.fillRect(pxX + TILE_PX - 4, pxY, 4, TILE_PX);
          }
        } else {
          if (this.eraKey === '64bit') {
            // Soft 4px cast drop shadow from adjacent # wall blocks onto open floor
            if (y > 0 && (tiles[y - 1]?.[x] === '#')) {
              ctx.fillStyle = 'rgba(7, 11, 22, 0.26)';
              ctx.fillRect(pxX, pxY, TILE_PX, 4);
            }
            if (x > 0 && (row[x - 1] === '#')) {
              ctx.fillStyle = 'rgba(7, 11, 22, 0.22)';
              ctx.fillRect(pxX, pxY, 4, TILE_PX);
            }
          }
          if (ch === 'H' || hazardMap.has(`${x},${y}`)) {
            this._drawHazardTile(ctx, hazardMap.get(`${x},${y}`) || 'static', pxX, pxY, TILE_PX, frame2);
          }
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
          if (this.eraKey === '16bit') {
            ctx.strokeStyle = frame2 === 0 ? 'rgba(34,211,238,0.45)' : 'rgba(250,204,21,0.45)';
            ctx.lineWidth = 3;
            ctx.strokeRect(pxX + 3, pxY + 3, TILE_PX - 6, TILE_PX - 6);
          }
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

        // Crisp 1px gridlines so kids can count steps easily
        ctx.strokeStyle = this.eraKey === '64bit'
          ? 'rgba(191, 219, 254, 0.14)'
          : this.eraKey === '32bit'
            ? 'rgba(148, 163, 184, 0.14)'
            : 'rgba(255,255,255,0.08)';
        ctx.lineWidth = 1;
        ctx.strokeRect(pxX + 0.5, pxY + 0.5, TILE_PX - 1, TILE_PX - 1);
      }
    }

    // Subtle cobalt-gold N64 radial studio lighting wash over the arena
    if (this.eraKey === '64bit') {
      const studioGrad = ctx.createRadialGradient(w * 0.5, h * 0.35, TILE_PX * 0.4, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
      studioGrad.addColorStop(0, 'rgba(250, 204, 21, 0.10)');
      studioGrad.addColorStop(0.55, 'rgba(56, 189, 248, 0.05)');
      studioGrad.addColorStop(1, 'rgba(15, 23, 42, 0.24)');
      ctx.fillStyle = studioGrad;
      ctx.fillRect(0, 0, w, h);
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

    const drawShadow = (cx, cy, rx = 12, ry = 5, haloColor = null) => {
      if (this.eraKey !== '16bit' && this.eraKey !== '32bit' && this.eraKey !== '64bit') return;
      if (this.eraKey === '64bit' && haloColor) {
        const halo = ctx.createRadialGradient(cx, cy - 2, 2, cx, cy - 2, rx * 1.45);
        halo.addColorStop(0, haloColor);
        halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.ellipse(cx, cy - 2, rx * 1.45, ry * 1.6, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = this.eraKey === '32bit' || this.eraKey === '64bit' ? 'rgba(7, 11, 22, 0.48)' : 'rgba(11, 16, 32, 0.36)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    };

    // 4. Caged Dragon
    const dp = arena.dragonPos;
    if (dp && Number.isInteger(dp.x) && Number.isInteger(dp.y)) {
      const dx = dp.x * TILE_PX + 2;
      const dy = dp.y * TILE_PX + 2;
      const dSize = TILE_PX - 4;
      drawShadow((dp.x + 0.5) * TILE_PX, (dp.y + 0.86) * TILE_PX, 12, 5, 'rgba(250, 204, 21, 0.32)');
      const drewNpc = this.sprites && this.sprites.hasNpcKey(this.dragonKey, this.eraKey) &&
        this.sprites.drawNpc(ctx, this.dragonKey, this.eraKey, dx, dy, dSize, dSize);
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

      drawShadow((bp.x + 0.5) * TILE_PX, (bp.y + 0.88) * TILE_PX, 14, 5, 'rgba(192, 132, 252, 0.32)');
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
    drawShadow((this.heroRenderX + 0.5) * TILE_PX, (this.heroRenderY + 0.88) * TILE_PX, 12, 5, 'rgba(56, 189, 248, 0.32)');
    if (this.sprites) {
      this.sprites.drawHero(ctx, this.appearance, this.eraKey, this.heroFacing, this.heroWalkFrame, hx, hy, TILE_PX - 4, TILE_PX - 4);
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
      if (this.eraKey === '64bit') {
        // N64 star-burst spell bolt with dual luminous trail rings
        ctx.strokeStyle = p.glow;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px2, py2, 9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(px2, py2, 5.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(px2, py2 - 10);
        ctx.lineTo(px2, py2 + 10);
        ctx.moveTo(px2 - 10, py2);
        ctx.lineTo(px2 + 10, py2);
        ctx.stroke();
      } else if (this.eraKey === '32bit') {
        ctx.strokeStyle = p.glow;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px2, py2 - 8);
        ctx.lineTo(px2 + 8, py2);
        ctx.lineTo(px2, py2 + 8);
        ctx.lineTo(px2 - 8, py2);
        ctx.closePath();
        ctx.stroke();
      } else if (this.eraKey === '16bit') {
        ctx.strokeStyle = p.glow;
        ctx.lineWidth = 2;
        ctx.strokeRect(Math.round(px2 - 7), Math.round(py2 - 7), 14, 14);
      }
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
      statParts.push(t('boss.hud.shield', { value: formatHudValue(arena.shield, 24) }));
    }
    if (arena.rune !== undefined && arena.rune !== null) {
      statParts.push(t('boss.hud.rune', { value: formatHudValue(arena.rune, 24) }));
    }
    if (statParts.length > 0) hudLines.push({ text: statParts.join(' · '), code: false });
    for (const line of formatTestVars(arena.envVars)) {
      const text = line.length > 36 ? `${line.slice(0, 33)}...` : line;
      hudLines.push({ text, code: true });
    }
    const maxPillW = dp && dp.y === 0 ? Math.max(80, w - TILE_PX - 10) : w - 8;
    let hudY = 4;
    for (const line of hudLines) {
      ctx.font = line.code
        ? 'bold 13px ui-monospace, SFMono-Regular, Menlo, monospace'
        : 'bold 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      const lineH = line.code ? 22 : 18;
      let displayText = line.text;
      const maxTextW = maxPillW - 14;
      if (ctx.measureText(displayText).width > maxTextW) {
        while (displayText.length > 4 && ctx.measureText(`${displayText}...`).width > maxTextW) {
          displayText = displayText.slice(0, -1);
        }
        displayText = `${displayText}...`;
      }
      const tw = ctx.measureText(displayText).width;
      const pillW = Math.min(maxPillW, tw + 14);
      ctx.fillStyle = 'rgba(11, 16, 32, 0.9)';
      ctx.fillRect(4, hudY, pillW, lineH);
      ctx.strokeStyle = line.code ? 'rgba(250, 204, 21, 0.85)' : 'rgba(56, 189, 248, 0.65)';
      ctx.lineWidth = line.code ? 2 : 1;
      ctx.strokeRect(4.5, hudY + 0.5, pillW - 1, lineH - 1);
      ctx.fillStyle = line.code ? '#fef3c7' : '#e0f2fe';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.save();
      ctx.beginPath();
      ctx.rect(6, hudY, pillW - 4, lineH);
      ctx.clip();
      ctx.fillText(displayText, 11, hudY + lineH / 2 + 1);
      ctx.restore();
      ctx.textBaseline = 'alphabetic';
      hudY += lineH + 3;
    }
  }
}
