// Retro RPG Letterbox Cinematic Cut-Scene Player for Pyria
// Renders live, era-authentic in-game backdrops (8-Bit NES, 16-Bit SNES, 32-Bit Isometric 2.5D,
// and 64-Bit Nintendo 64 Textured 3D) with real-time era-evolution laser wipes.

import { audio } from './audio.js?v=20261201c';
import { t } from './i18n.js?v=20261201c';
import { OpeningCutsceneRenderer } from './cutscene3d.js?v=20261203b';
import {
  ATLAS_GRID,
  CELL_CORE,
  CELL_PAD,
  CELL_SIZE,
  TEX,
  getN64TextureAtlas,
} from './n64Textures.js?v=20261127u';
import { resolveTiledBiome, resolveN64Biome } from './cutsceneBiomes.js?v=20261130a';
import {
  FREEDOM_TOTAL_MS,
  REDUCED_MOTION_HOLD_MS,
  computeFreedomFrame,
  drawFreedomFrame,
} from './dragonFreedom.js?v=20261130a';
import { drawProceduralDragon } from './bossArena.js?v=20261203b';
import { drawCutscene3DStage } from './renderer3d.js?v=20261203b';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Extract a single 56x56 tileable texture from the procedural N64 atlas as a CanvasPattern
const N64_PATTERNS = new Map();
function getN64Pattern(ctx, slot) {
  if (N64_PATTERNS.has(slot)) return N64_PATTERNS.get(slot);
  try {
    const atlas = getN64TextureAtlas();
    const gx = slot % ATLAS_GRID;
    const gy = Math.floor(slot / ATLAS_GRID);
    const tile = document.createElement('canvas');
    tile.width = CELL_CORE;
    tile.height = CELL_CORE;
    const tctx = tile.getContext('2d');
    tctx.drawImage(
      atlas,
      gx * CELL_SIZE + CELL_PAD,
      gy * CELL_SIZE + CELL_PAD,
      CELL_CORE,
      CELL_CORE,
      0,
      0,
      CELL_CORE,
      CELL_CORE
    );
    const pat = ctx.createPattern(tile, 'repeat');
    N64_PATTERNS.set(slot, pat);
    return pat;
  } catch {
    return null;
  }
}

// Live 8-Bit NES / 16-Bit SNES tileset stage using real game tiles matching the realm's biome
function drawTiledEraStage(ctx, eraKey, realmId, sprites, now) {
  const is16 = eraKey === '16bit';
  const biome = resolveTiledBiome(realmId);
  const [cTop, cMid, cBot] = is16 ? biome.sky16 : biome.sky8;
  const sky = ctx.createLinearGradient(0, 0, 0, 88);
  sky.addColorStop(0, cTop);
  sky.addColorStop(0.65, cMid);
  sky.addColorStop(1, cBot);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 320, 148);

  const skyDecor = is16 ? biome.skyDecor16 : biome.skyDecor8;
  if (skyDecor === 'clouds') {
    const drift = (now * 0.008) % 360;
    for (let i = 0; i < 5; i++) {
      const cx = ((i * 78 + drift) % 360) - 24;
      const cy = 14 + (i % 3) * 14;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.fillRect(Math.round(cx), cy, 26, 6);
      ctx.fillRect(Math.round(cx + 5), cy - 4, 16, 4);
    }
  } else if (skyDecor === 'embers') {
    for (let i = 0; i < 20; i++) {
      const ex = (i * 43 + Math.round(Math.sin(now * 0.003 + i) * 8) + 320) % 320;
      const ey = (64 - ((now * 0.015 + i * 19) % 64));
      ctx.fillStyle = i % 2 === 0 ? 'rgba(251, 146, 60, 0.85)' : 'rgba(254, 240, 138, 0.8)';
      ctx.fillRect(Math.round(ex), Math.round(ey), 2, 2);
    }
  } else if (skyDecor === 'snow') {
    for (let i = 0; i < 24; i++) {
      const sx = (i * 37 + Math.round(Math.sin(now * 0.002 + i) * 6) + 320) % 320;
      const sy = (now * 0.012 + i * 17) % 66;
      ctx.fillStyle = 'rgba(224, 242, 254, 0.85)';
      ctx.fillRect(Math.round(sx), Math.round(sy), 2, 2);
    }
  } else {
    for (let i = 0; i < 24; i++) {
      const sx = (i * 47 + 13) % 316;
      const sy = (i * 29 + 7) % 58;
      const tw = Math.sin(now * 0.004 + i) > 0.2 ? 0.85 : 0.35;
      ctx.fillStyle = `rgba(254, 240, 138, ${tw})`;
      ctx.fillRect(sx, sy, 2, 2);
    }
  }

  // Distant pixel hills + warm SNES sunbeam in sunlit 16-bit biomes
  ctx.fillStyle = is16 ? biome.hill16 : biome.hill8;
  ctx.beginPath();
  ctx.moveTo(0, 74);
  for (let x = 0; x <= 320; x += 32) {
    const h = 10 + Math.abs(Math.sin(x * 0.03 + 1)) * 16;
    ctx.lineTo(x, 72 - h);
  }
  ctx.lineTo(320, 74);
  ctx.closePath();
  ctx.fill();

  if (is16 && biome.sun16) {
    const sun = ctx.createRadialGradient(48, 18, 4, 48, 18, 150);
    sun.addColorStop(0, 'rgba(254, 243, 199, 0.28)');
    sun.addColorStop(1, 'rgba(254, 243, 199, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, 320, 148);
  }

  // Live in-game ground & decor tiles (16x16 grid across 320x148)
  const T = 16;
  const startY = 68;
  const cols = 20;
  const isCoastal = biome.key === 'shallows' || biome.key === 'grotto' || biome.key === 'lighthouse';
  const outerProp = is16 ? biome.propOuter16 : biome.propOuter8;
  const innerProp = biome.propInner;

  for (let row = 0; row < 5; row++) {
    const y = startY + row * T;
    for (let col = 0; col < cols; col++) {
      const x = col * T;
      let gTile = biome.ground;
      if (biome.liquid && row === 0 && (isCoastal || (col >= 7 && col <= 12))) {
        gTile = biome.liquid;
      } else if (row === 2 || row === 3) {
        gTile = biome.path;
      } else if (biome.accent && (col + row) % 5 === 0) {
        gTile = biome.accent;
      }
      if (sprites) {
        const tileId = is16 && typeof sprites.getTileVariantId === 'function'
          ? sprites.getTileVariantId(gTile, eraKey, col, row)
          : gTile;
        sprites.drawTile(ctx, tileId, eraKey, x, y, T, T);
      } else {
        ctx.fillStyle =
          gTile === 'dirt_path' || gTile === 'sand' ? '#a67c52'
          : gTile === 'water' ? '#0284c7'
          : gTile === 'lava' ? '#ea580c'
          : gTile === 'ice_floor' ? '#7dd3fc'
          : gTile === 'obsidian_floor' || gTile === 'star_tile' ? '#1e1b4b'
          : gTile === 'brass_floor' ? '#b45309'
          : gTile === 'cloud_floor' ? '#cbd5e1'
          : gTile === 'stone_floor' ? '#64748b'
          : '#2d6a4f';
        ctx.fillRect(x, y, T, T);
      }
      if (gTile === 'water' && Math.sin(now * 0.004 + col) > 0.3) {
        ctx.fillStyle = 'rgba(224, 242, 254, 0.45)';
        ctx.fillRect(x + 3, y + 6, 8, 2);
      } else if (gTile === 'lava' && Math.sin(now * 0.005 + col * 1.3) > 0.2) {
        ctx.fillStyle = 'rgba(254, 240, 138, 0.55)';
        ctx.fillRect(x + 4, y + 7, 7, 2);
      }
      // Framing biome-authentic decor props on the far back row
      if (row === 0 && sprites) {
        if (col === 1 || col === 2 || col === 17 || col === 18) {
          sprites.drawTile(ctx, outerProp, eraKey, x, y - 6, T, T);
        } else if (col === 5 || col === 14) {
          sprites.drawTile(ctx, innerProp, eraKey, x, y - 4, T, T);
        }
      }
    }
  }
}

// Live 64-Bit Nintendo 64 Textured 3D stage matching n64Renderer.js (cobalt sky, clouds, mountains,
// procedural N64 textures, pine trees, battlements/crystals, and N64 atmospheric horizon fog!)
function drawN64Stage(ctx, realmId, now) {
  const n64Biome = resolveN64Biome(realmId);
  const isObs = n64Biome === 'observatory';
  const isSanctum = n64Biome === 'sanctum';
  const isCourt = n64Biome === 'courtyard';

  const horizonY = 66;
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY + 8);
  if (isSanctum) {
    sky.addColorStop(0, '#14081f');
    sky.addColorStop(0.6, '#3b0764');
    sky.addColorStop(1, '#991b1b');
  } else if (isObs) {
    sky.addColorStop(0, '#0b1026');
    sky.addColorStop(0.6, '#1e1b4b');
    sky.addColorStop(1, '#4c3f91');
  } else if (isCourt) {
    sky.addColorStop(0, '#1e40af');
    sky.addColorStop(0.6, '#60a5fa');
    sky.addColorStop(1, '#fde68a');
  } else {
    sky.addColorStop(0, '#1d4ed8');
    sky.addColorStop(0.62, '#38bdf8');
    sky.addColorStop(1, '#bae6fd');
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 320, horizonY + 8);

  // Twinkling stars for Observatory/Sanctum or drifting chunky N64 clouds for Valley/Courtyard
  if (isObs || isSanctum) {
    for (let i = 0; i < 36; i++) {
      const sx = (i * 53 + 11) % 318;
      const sy = (i * 23 + 5) % (horizonY - 8);
      const a = 0.4 + 0.6 * Math.abs(Math.sin(now * 0.003 + i));
      ctx.fillStyle = `rgba(254, 249, 195, ${a.toFixed(2)})`;
      ctx.fillRect(sx, sy, i % 4 === 0 ? 2 : 1, i % 4 === 0 ? 2 : 1);
    }
  } else {
    const drift = (now * 0.009) % 380;
    for (let i = 0; i < 5; i++) {
      const cx = ((i * 82 + drift) % 380) - 36;
      const cy = 15 + (i % 3) * 14;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.beginPath();
      ctx.moveTo(cx - 22, cy + 4);
      ctx.lineTo(cx - 8, cy - 8);
      ctx.lineTo(cx + 8, cy - 10);
      ctx.lineTo(cx + 24, cy + 4);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Layered low-poly N64 distant mountain ring
  const mFar = isSanctum ? '#4c1d95' : isObs ? '#312e81' : isCourt ? '#7c93b8' : '#60a5fa';
  const mNear = isSanctum ? '#2e1065' : isObs ? '#1e1b4b' : isCourt ? '#4e6485' : '#3b82f6';
  const drawRange = (col, baseH, amp, seed) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, horizonY + 6);
    for (let i = 0; i <= 12; i++) {
      const mx = (320 / 12) * i;
      const pk = baseH + Math.abs(Math.sin(i * 0.8 + seed)) * amp;
      ctx.lineTo(mx, horizonY + 2 - pk);
    }
    ctx.lineTo(320, horizonY + 6);
    ctx.closePath();
    ctx.fill();
  };
  drawRange(mFar, 12, 22, 1.2);
  drawRange(mNear, 5, 15, 3.4);

  // Textured N64 Ground Plane using our actual procedural N64 texture atlas!
  const groundTex = isSanctum ? TEX.OBSIDIAN_FLOOR : isObs ? TEX.STAR_TILE : isCourt ? TEX.STONE_FLOOR : TEX.GRASS;
  const pathTex = isSanctum ? TEX.STONE_FLOOR : isObs ? TEX.ICE_FLOOR : TEX.DIRT_PATH;
  const gPat = getN64Pattern(ctx, groundTex);
  const pPat = getN64Pattern(ctx, pathTex);

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.fillStyle = gPat || (isSanctum ? '#2e1b4b' : isObs ? '#1e1b4b' : isCourt ? '#64748b' : '#3a9c46');
  ctx.fillRect(0, horizonY, 320, 148 - horizonY);

  // Central N64 perspective road/platform leading toward the horizon
  ctx.beginPath();
  ctx.moveTo(132, horizonY);
  ctx.lineTo(188, horizonY);
  ctx.lineTo(276, 148);
  ctx.lineTo(44, 148);
  ctx.closePath();
  ctx.fillStyle = pPat || '#b88c58';
  ctx.fill();

  // Sparkling water canal strip in Valley
  if (!isSanctum && !isObs && !isCourt) {
    const wPat = getN64Pattern(ctx, TEX.WATER);
    ctx.save();
    ctx.translate((now * 0.012) % 56, 0);
    ctx.fillStyle = wPat || '#29b6f6';
    ctx.fillRect(-56, horizonY + 4, 432, 14);
    ctx.restore();
  }

  // N64 Atmospheric Distance Fog blending ground smoothly into the horizon
  const fogRgb = isSanctum ? '72, 36, 92' : isObs ? '56, 51, 112' : isCourt ? '194, 214, 235' : '174, 219, 250';
  const fog = ctx.createLinearGradient(0, horizonY, 0, horizonY + 34);
  fog.addColorStop(0, `rgba(${fogRgb}, 0.92)`);
  fog.addColorStop(1, `rgba(${fogRgb}, 0.0)`);
  ctx.fillStyle = fog;
  ctx.fillRect(0, horizonY, 320, 34);

  // Framing N64 low-poly 3D props along left/right edges (3-tier pines, castle battlements, or crystals)
  const drawPine = (px, py, sc) => {
    ctx.fillStyle = '#6b3e1f';
    ctx.fillRect(px - 2.5 * sc, py - 10 * sc, 5 * sc, 10 * sc);
    for (let t = 0; t < 3; t++) {
      const w = (14 - t * 3) * sc;
      const y0 = py - (7 + t * 8) * sc;
      const y1 = y0 - 13 * sc;
      const grad = ctx.createLinearGradient(px - w, y1, px + w, y0);
      grad.addColorStop(0, '#4ade80');
      grad.addColorStop(1, '#14532d');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(px, y1);
      ctx.lineTo(px - w, y0);
      ctx.lineTo(px + w, y0);
      ctx.closePath();
      ctx.fill();
    }
  };

  if (isObs || isSanctum) {
    // Glowing crystal spires framing the cosmic/sanctum stage
    for (const [cx, cy, sc] of [[24, 98, 1.1], [296, 98, 1.1], [46, 82, 0.72], [274, 82, 0.72]]) {
      const cg = ctx.createLinearGradient(cx - 8 * sc, cy - 32 * sc, cx + 8 * sc, cy);
      cg.addColorStop(0, '#f0abfc');
      cg.addColorStop(0.5, '#38bdf8');
      cg.addColorStop(1, '#4c1d95');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 34 * sc);
      ctx.lineTo(cx + 8 * sc, cy - 10 * sc);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx - 8 * sc, cy - 10 * sc);
      ctx.closePath();
      ctx.fill();
    }
  } else if (isCourt) {
    // Castle stone rampart silhouette across the background
    const wallPat = getN64Pattern(ctx, TEX.STONE_WALL);
    ctx.fillStyle = wallPat || '#64748b';
    ctx.fillRect(0, horizonY - 12, 320, 22);
    for (let bx = 8; bx < 320; bx += 28) {
      ctx.fillRect(bx, horizonY - 18, 14, 6);
    }
  } else {
    drawPine(26, 98, 1.15);
    drawPine(294, 98, 1.15);
    drawPine(54, 82, 0.75);
    drawPine(266, 82, 0.75);
  }
  ctx.restore();
}

function drawEraStage(ctx, targetEra, realmId, sprites, now) {
  if (targetEra === '64bit') {
    drawN64Stage(ctx, realmId, now);
  } else if (targetEra === '32bit') {
    drawCutscene3DStage(ctx, realmId, '32bit', now / 1000);
  } else if (targetEra === '16bit') {
    drawTiledEraStage(ctx, '16bit', realmId, sprites, now);
  } else {
    drawTiledEraStage(ctx, '8bit', realmId, sprites, now);
  }
}

/**
 * The hand-written story cutscenes.
 *
 * A function rather than a const: `t()` must run after init() settles the
 * locale, and a module-level object would freeze English at import time.
 * Rebuilding it is cheap (5 scenes, 22 beats) and every caller already reads
 * it fresh.
 *
 * `speaker` stays in English for the same reason contentI18n.js freezes dragon
 * names: those are the characters' names.
 *
 * Beat text keeps `{heroName}` literal, because playCutscene() substitutes it
 * the same way it does for cutscenes that come from content/eras/*.json.
 */
export function getStoryCutscenes() {
  return {
    opening: {
      id: 'opening',
      label: t('cutscene.opening.label'),
      title: t('cutscene.opening.title'),
      subtitle: t('cutscene.opening.subtitle'),
      eraKey: '8bit',
      realmId: 'realm-01-meadow',
      finalButtonLabel: t('cutscene.opening.finalButtonLabel'),
      beats: [
        {
          speaker: 'Elder Ada',
          spriteKey: 'elder_ada',
          side: 'right',
          vfx: 'none',
          sceneMode: 'switch3d',
          sfx: 'switch_chime',
          text: t('cutscene.opening.beat1'),
        },
        {
          speaker: 'Lord Null',
          spriteKey: 'lord_null',
          side: 'right',
          vfx: 'glitch',
          sceneMode: 'downgrade',
          sfx: 'glitch_downgrade',
          text: t('cutscene.opening.beat2'),
        },
        {
          speaker: 'Elder Ada',
          spriteKey: 'elder_ada',
          side: 'right',
          vfx: 'none',
          sceneMode: 'meadow8bit',
          text: t('cutscene.opening.beat3'),
        },
        {
          speaker: 'Bram the Tinkerer',
          spriteKey: 'bram',
          side: 'right',
          vfx: 'none',
          sceneMode: 'meadow8bit',
          text: t('cutscene.opening.beat4'),
        },
        {
          speaker: 'Pip',
          spriteKey: 'pip',
          side: 'left',
          vfx: 'celebrate',
          sceneMode: 'meadow8bit',
          text: t('cutscene.opening.beat5'),
        },
      ],
    },

    'era-transition-16bit': {
      id: 'era-transition-16bit',
      label: t('cutscene.era-transition-16bit.label'),
      title: t('cutscene.era-transition-16bit.title'),
      subtitle: t('cutscene.era-transition-16bit.subtitle'),
      eraKey: '16bit',
      realmId: 'realm-16-01-shallows',
      finalButtonLabel: t('cutscene.era-transition-16bit.finalButtonLabel'),
      beats: [
        {
          speaker: 'Nova',
          spriteKey: 'emberwing',
          side: 'right',
          vfx: 'bit_restore',
          sfx: 'bit_restore_charge',
          stageEra: '8bit',
          stageRealm: 'realm-01-meadow',
          text: t('cutscene.era-transition-16bit.beat1'),
        },
        {
          speaker: 'Pyria World Engine',
          spriteKey: 'elder_ada',
          side: 'right',
          vfx: 'bit_restore',
          eraTransition: {
            fromEra: '8bit',
            toEra: '16bit',
            fromLabel: t('eraWipe.from8bit'),
            toLabel: t('eraWipe.to16bit'),
          },
          text: t('cutscene.era-transition-16bit.beat2'),
        },
        {
          speaker: 'Lord Null',
          spriteKey: 'lord_null',
          side: 'right',
          vfx: 'glitch',
          sfx: 'null_glitch',
          stageEra: '16bit',
          stageRealm: 'realm-16-01-shallows',
          text: t('cutscene.era-transition-16bit.beat3'),
        },
        {
          speaker: 'Pip',
          spriteKey: 'pip',
          side: 'left',
          vfx: 'celebrate',
          sfx: 'pip_celebrate',
          stageEra: '16bit',
          stageRealm: 'realm-16-01-shallows',
          text: t('cutscene.era-transition-16bit.beat4'),
        },
      ],
    },

    'era-transition-32bit': {
      id: 'era-transition-32bit',
      label: t('cutscene.era-transition-32bit.label'),
      title: t('cutscene.era-transition-32bit.title'),
      subtitle: t('cutscene.era-transition-32bit.subtitle'),
      eraKey: '32bit',
      realmId: 'realm-32-01-highlands',
      finalButtonLabel: t('cutscene.era-transition-32bit.finalButtonLabel'),
      beats: [
        {
          speaker: 'Zenith',
          spriteKey: 'emberwing',
          side: 'right',
          vfx: 'bit_restore',
          sfx: 'bit_restore_charge',
          stageEra: '16bit',
          stageRealm: 'realm-16-16-throne',
          text: t('cutscene.era-transition-32bit.beat1'),
        },
        {
          speaker: 'Pyria World Engine',
          spriteKey: 'elder_ada',
          side: 'right',
          vfx: 'bit_restore',
          eraTransition: {
            fromEra: '16bit',
            toEra: '32bit',
            fromLabel: t('eraWipe.from16bit'),
            toLabel: t('eraWipe.to32bit'),
          },
          text: t('cutscene.era-transition-32bit.beat2'),
        },
        {
          speaker: 'Lord Null',
          spriteKey: 'lord_null',
          side: 'right',
          vfx: 'glitch',
          sfx: 'null_glitch',
          stageEra: '32bit',
          stageRealm: 'realm-32-04-citadel',
          text: t('cutscene.era-transition-32bit.beat3'),
        },
        {
          speaker: 'Pip',
          spriteKey: 'pip',
          side: 'left',
          vfx: 'celebrate',
          sfx: 'pip_celebrate',
          stageEra: '32bit',
          stageRealm: 'realm-32-01-highlands',
          text: t('cutscene.era-transition-32bit.beat4'),
        },
      ],
    },

    'era-transition-64bit': {
      id: 'era-transition-64bit',
      label: t('cutscene.era-transition-64bit.label'),
      title: t('cutscene.era-transition-64bit.title'),
      subtitle: t('cutscene.era-transition-64bit.subtitle'),
      eraKey: '64bit',
      realmId: 'realm-64-01-valley',
      finalButtonLabel: t('cutscene.era-transition-64bit.finalButtonLabel'),
      beats: [
        {
          speaker: 'Vortex',
          spriteKey: 'spark',
          side: 'right',
          vfx: 'bit_restore',
          sfx: 'bit_restore_charge',
          stageEra: '32bit',
          stageRealm: 'realm-32-04-citadel',
          text: t('cutscene.era-transition-64bit.beat1'),
        },
        {
          speaker: 'Pyria World Engine',
          spriteKey: 'elder_ada',
          side: 'right',
          vfx: 'bit_restore',
          eraTransition: {
            fromEra: '32bit',
            toEra: '64bit',
            fromLabel: t('eraWipe.from32bit'),
            toLabel: t('eraWipe.to64bit'),
          },
          text: t('cutscene.era-transition-64bit.beat2'),
        },
        {
          speaker: 'Lord Null',
          spriteKey: 'lord_null',
          side: 'right',
          vfx: 'glitch',
          sfx: 'null_glitch',
          stageEra: '64bit',
          stageRealm: 'realm-64-04-sanctum',
          text: t('cutscene.era-transition-64bit.beat3'),
        },
        {
          speaker: 'Pip',
          spriteKey: 'pip',
          side: 'left',
          vfx: 'celebrate',
          sfx: 'pip_celebrate',
          stageEra: '64bit',
          stageRealm: 'realm-64-01-valley',
          text: t('cutscene.era-transition-64bit.beat4'),
        },
      ],
    },

    'victory-64bit': {
      id: 'victory-64bit',
      label: t('cutscene.victory-64bit.label'),
      title: t('cutscene.victory-64bit.title'),
      subtitle: t('cutscene.victory-64bit.subtitle'),
      eraKey: '64bit',
      realmId: 'realm-64-04-sanctum',
      finalButtonLabel: t('cutscene.victory-64bit.finalButtonLabel'),
      beats: [
        {
          speaker: 'Aurelion',
          spriteKey: 'emberwing',
          side: 'right',
          vfx: 'bit_restore',
          stageEra: '64bit',
          stageRealm: 'realm-64-04-sanctum',
          sfx: 'switch_chime',
          text: t('cutscene.victory-64bit.beat1'),
        },
        {
          speaker: 'Lord Null',
          spriteKey: 'lord_null',
          side: 'right',
          vfx: 'shatter',
          stageEra: '64bit',
          stageRealm: 'realm-64-04-sanctum',
          text: t('cutscene.victory-64bit.beat2'),
        },
        {
          speaker: 'Elder Ada',
          spriteKey: 'elder_ada',
          side: 'right',
          vfx: 'celebrate',
          stageEra: '64bit',
          stageRealm: 'realm-64-01-valley',
          text: t('cutscene.victory-64bit.beat3'),
        },
        {
          speaker: 'Bram the Tinkerer',
          spriteKey: 'bram',
          side: 'right',
          vfx: 'celebrate',
          stageEra: '64bit',
          stageRealm: 'realm-64-01-valley',
          text: t('cutscene.victory-64bit.beat4'),
        },
        {
          speaker: 'Pip',
          spriteKey: 'pip',
          side: 'left',
          vfx: 'celebrate',
          stageEra: '64bit',
          stageRealm: 'realm-64-01-valley',
          sfx: 'switch_chime',
          text: t('cutscene.victory-64bit.beat5'),
        },
      ],
    },
  };
}

let activeCutscene = null;

/**
 * Returns true if a cutscene overlay is currently playing.
 */
export function isCutsceneActive() {
  return Boolean(activeCutscene);
}

/**
 * Plays a full-screen retro letterbox cut-scene and resolves when finished or skipped.
 * Idempotent: if a cutscene is already active, ignores the duplicate start and resolves immediately.
 */
export function playCutscene({
  id = null,
  title = t('boss.encounterTitle'),
  subtitle = '',
  beats = [],
  save = null,
  sprites = null,
  eraKey = '8bit',
  realmId = 'realm-01-meadow',
  finalButtonLabel = t('cutscene.btn.continue'),
  onEraUpgrade = null,
}) {
  if (!Array.isArray(beats) || beats.length === 0) {
    return Promise.resolve(false);
  }

  // Idempotency guard: never stack or enqueue a second cutscene while one is already active
  if (activeCutscene) {
    return Promise.resolve(false);
  }

  const cutsceneKey = id || `${realmId}:${title}:${subtitle}`;
  let resolvePromise;
  const promise = new Promise((resolve) => {
    resolvePromise = resolve;
  });
  activeCutscene = { id: cutsceneKey, promise };

  const heroName = save?.heroName || t('hero.defaultName');
  const appearance = save?.appearance || {
    skin: 'warm_tan',
    hair: 'spiky',
    tunic: 'emerald',
    boots: 'boots_default',
  };

  const usesHdScene = beats.some((b) => Boolean(b.sceneMode));
  const openingRenderer = usesHdScene ? new OpeningCutsceneRenderer() : null;

  const overlay = document.createElement('div');
  overlay.className = 'cutscene-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('tabindex', '-1');
  overlay.innerHTML = `
      <div class="cutscene-bar cutscene-top">
        <div class="cutscene-title-wrap">
          <div class="cutscene-title">${escapeHtml(title)}</div>
          ${subtitle ? `<div class="cutscene-subtitle">${escapeHtml(subtitle)}</div>` : ''}
        </div>
        <button id="cutscene-skip-btn" type="button" class="btn btn-sm btn-ghost">${t('cutscene.btn.skip')}</button>
      </div>

      <div class="cutscene-stage-wrap">
        <canvas id="cutscene-canvas" width="${usesHdScene ? 1280 : 640}" height="${usesHdScene ? 592 : 296}" class="${usesHdScene ? 'cutscene-canvas cutscene-canvas-hd' : (eraKey === '64bit' ? 'cutscene-canvas' : 'pixel-canvas cutscene-canvas')}"></canvas>
      </div>

      <div class="cutscene-bar cutscene-bottom">
        <div class="cutscene-dialogue-box" id="cutscene-dialogue-box">
          <div class="cutscene-meta-row">
            <span id="cutscene-speaker" class="pill pill-gold">Pip</span>
            <span id="cutscene-progress" class="cutscene-progress">${t('cutscene.progress', {
              n: 1,
              total: beats.length,
            })}</span>
          </div>
          <p id="cutscene-text" class="cutscene-text"></p>
          <div class="cutscene-actions">
            <span class="cutscene-hint">${t('cutscene.advanceHint')}</span>
            <button id="cutscene-next-btn" type="button" class="btn btn-primary btn-sm">${t('cutscene.btn.next')}</button>
          </div>
        </div>
      </div>
    `;
  document.body.appendChild(overlay);
  // Move focus off the game canvas / HUD buttons onto the cutscene overlay
  if (typeof overlay.focus === 'function') {
    overlay.focus({ preventScroll: true });
  }

  const canvas = overlay.querySelector('#cutscene-canvas');
  const ctx = canvas.getContext('2d');
  const speakerEl = overlay.querySelector('#cutscene-speaker');
  const progressEl = overlay.querySelector('#cutscene-progress');
  const textEl = overlay.querySelector('#cutscene-text');
  const nextBtn = overlay.querySelector('#cutscene-next-btn');
  const skipBtn = overlay.querySelector('#cutscene-skip-btn');

  let beatIndex = 0;
  let beatStartTime = performance.now();
  let fullText = '';
  let charCount = 0;
  let lastTypeTime = performance.now();
  let rightSpriteKey = null;
  let rightSlide = 0;
  let rafId = null;
  let finished = false;
  let eraUpgraded = false;
  let eraCueState = {
    sweepStarted: false,
    leftPopped: false,
    musicUpgraded: false,
    rightPopped: false,
    completed: false,
  };
  const transitionTargetEra = beats.find((b) => b.eraTransition?.toEra)?.eraTransition?.toEra || null;
  const pointer = { x: 0, y: 0 };

  const onPointerMove = (e) => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = ((e.clientY - rect.top) / rect.height) * 2 - 1;
  };
  const onPointerLeave = () => {
    pointer.x = 0;
    pointer.y = 0;
  };
  if (usesHdScene) {
    overlay.addEventListener('pointermove', onPointerMove);
    overlay.addEventListener('pointerleave', onPointerLeave);
  }

  // Seed reusable VFX particles
  const vfxParticles = Array.from({ length: 36 }, (_, i) => ({
    angle: (i / 36) * Math.PI * 2 + Math.random() * 0.3,
    speed: 24 + Math.random() * 68,
    x: Math.random() * 320,
    y: Math.random() * 148,
    phase: Math.random() * Math.PI * 2,
    color: ['#f6c945', '#38bdf8', '#34d399', '#fb7185', '#fef08a'][i % 5],
  }));

  const resolveRightSprite = (beat) => {
    if (beat.side === 'right' && beat.spriteKey && beat.spriteKey !== 'hero' && beat.spriteKey !== 'pip') {
      if (rightSpriteKey !== beat.spriteKey) {
        rightSpriteKey = beat.spriteKey;
        rightSlide = 0;
      }
    }
    // Fallback: look ahead for first right-side sprite so stage is populated on beat 0
    if (!rightSpriteKey) {
      const firstRight = beats.find(
        (b) => b.side === 'right' && b.spriteKey && b.spriteKey !== 'hero' && b.spriteKey !== 'pip'
      );
      if (firstRight) rightSpriteKey = firstRight.spriteKey;
    }
  };

  const loadBeat = (idx) => {
    beatIndex = idx;
    beatStartTime = performance.now();
    eraCueState = {
      sweepStarted: false,
      leftPopped: false,
      musicUpgraded: false,
      rightPopped: false,
      completed: false,
    };
    const beat = beats[beatIndex];
    resolveRightSprite(beat);

    // If the player clicked past the era-wipe beat early, still upgrade the music era
    if (!eraUpgraded && transitionTargetEra && beat.stageEra === transitionTargetEra) {
      eraUpgraded = true;
      if (typeof onEraUpgrade === 'function') {
        onEraUpgrade(transitionTargetEra);
      }
    }

    if (!usesHdScene) {
      const beatEra = beat.eraTransition?.toEra || beat.stageEra || eraKey;
      canvas.classList.toggle('pixel-canvas', beatEra !== '64bit');
    }

    fullText = String(beat.text || '').replace(/\{heroName\}/g, heroName);
    charCount = 0;
    lastTypeTime = performance.now();

    speakerEl.textContent = beat.speaker || 'Pip';
    speakerEl.className = `pill ${
      beat.spriteKey === 'lord_null'
        ? 'pill-rose'
        : beat.side === 'right'
          ? 'pill-gold'
          : 'pill-blue'
    }`;
    progressEl.textContent = t('cutscene.progress', {
      n: beatIndex + 1,
      total: beats.length,
    });
    textEl.textContent = '';

    const isLast = beatIndex === beats.length - 1;
    nextBtn.textContent = isLast ? finalButtonLabel : t('cutscene.btn.next');

    if (beat.sfx === 'switch_chime') {
      audio.playSwitchChime();
    } else if (beat.sfx === 'glitch_downgrade') {
      audio.playGlitchDowngrade();
    } else if (beat.sfx === 'bit_restore_charge') {
      audio.playBitRestoreCharge();
    } else if (beat.sfx === 'null_glitch') {
      audio.playNullGlitch();
    } else if (beat.sfx === 'pip_celebrate') {
      audio.playPipCelebrate();
    }
  };

  const cleanupAndFinish = () => {
    if (finished) return;
    finished = true;
    if (rafId) cancelAnimationFrame(rafId);
    window.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('keydown', onKeyDown, true);
    if (usesHdScene) {
      overlay.removeEventListener('pointermove', onPointerMove);
      overlay.removeEventListener('pointerleave', onPointerLeave);
      openingRenderer?.dispose();
    }
    overlay.remove();
    if (activeCutscene && activeCutscene.promise === promise) {
      activeCutscene = null;
    }
    resolvePromise(true);
  };

  const advance = () => {
    if (charCount < fullText.length) {
      charCount = fullText.length;
      textEl.textContent = fullText;
      audio.playClick();
      return;
    }
    audio.playClick();
    if (beatIndex + 1 < beats.length) {
      loadBeat(beatIndex + 1);
    } else {
      cleanupAndFinish();
    }
  };

  const onKeyDown = (e) => {
    const isSpace = e.key === ' ' || e.key === 'Spacebar' || e.code === 'Space';
    const isEnter = e.key === 'Enter' || e.code === 'Enter';
    const isRight = e.key === 'ArrowRight' || e.code === 'ArrowRight';
    const isEsc = e.key === 'Escape' || e.code === 'Escape';

    if (!isSpace && !isEnter && !isRight && !isEsc) {
      return;
    }

    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();

    // Ignore held-key auto-repeat so holding Space/Enter/Escape doesn't burn through beats
    if (e.repeat) return;

    if (isEsc) {
      cleanupAndFinish();
    } else {
      advance();
    }
  };

  window.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('keydown', onKeyDown, true);

  skipBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.playClick();
    cleanupAndFinish();
  });

  nextBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    advance();
  });

  overlay.addEventListener('click', (e) => {
    if (e.target === skipBtn || e.target === nextBtn) return;
    advance();
  });

  // Preload 8-bit and 16-bit core + custom hero layers so era-transition sweeps never flash blank
  if (sprites) {
    sprites.preloadCore('8bit');
    sprites.preloadCore('16bit');
    if (typeof sprites.preloadHero === 'function') {
      sprites.preloadHero(appearance, '8bit');
      sprites.preloadHero(appearance, '16bit');
    }
  }

  const renderFrame = (now) => {
    if (finished) return;
    const beat = beats[beatIndex];
    const elapsedSec = (now - beatStartTime) / 1000;
    const vfx = beat.vfx || 'none';
    const activeStageEra = beat.stageEra || eraKey;
    const activeStageRealm = beat.stageRealm || realmId;

    // Advance typewriter text
    if (charCount < fullText.length && now - lastTypeTime >= 22) {
      const steps = Math.max(1, Math.floor((now - lastTypeTime) / 22));
      charCount = Math.min(fullText.length, charCount + steps);
      textEl.textContent = fullText.slice(0, charCount);
      lastTypeTime = now;
    }

    rightSlide = Math.min(1, rightSlide + 0.06);

    if (beat.sceneMode && openingRenderer) {
      openingRenderer.render(ctx, canvas.width, canvas.height, {
        mode: beat.sceneMode,
        elapsedSec,
        nowSec: now / 1000,
        appearance,
        sprites,
        beat,
        rightSpriteKey,
        rightSlide,
        pointer,
      });
      rafId = requestAnimationFrame(renderFrame);
      return;
    }

    ctx.save();
    ctx.scale(2, 2);
    ctx.imageSmoothingEnabled = activeStageEra === '64bit';

    // Subtle screen shake on glitch / shatter
    if (vfx === 'glitch' || (vfx === 'shatter' && elapsedSec < 0.45)) {
      const mag = vfx === 'shatter' ? 3 : 1.5;
      ctx.translate(
        Math.round((Math.random() - 0.5) * mag * 2),
        Math.round((Math.random() - 0.5) * mag * 2)
      );
    }

    // 1. Live In-Game Era Stage OR Animated Era-Transition Laser Wipe
    let charEraLeft = activeStageEra;
    let charEraRight = activeStageEra;

    if (beat.eraTransition) {
      const tr = beat.eraTransition;
      const fromEra = tr.fromEra || '8bit';
      const toEra = tr.toEra || eraKey;
      const sweep = Math.min(1, Math.max(0, (elapsedSec - 0.25) / 2.2));
      const splitX = Math.round(sweep * 320);

      // Right side (not yet swept): previous era live stage
      drawEraStage(ctx, fromEra, activeStageRealm, sprites, now);

      // Left side (swept): newly evolved era live stage!
      if (splitX > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, splitX, 148);
        ctx.clip();
        drawEraStage(ctx, toEra, activeStageRealm, sprites, now);
        ctx.restore();
      }

      // Characters evolve live as the golden laser sweeps across their X position!
      charEraLeft = splitX >= 84 ? toEra : fromEra;
      charEraRight = splitX >= 232 ? toEra : fromEra;

      // Synced animation SFX & live soundtrack era upgrade
      if (sweep > 0.01 && !eraCueState.sweepStarted) {
        eraCueState.sweepStarted = true;
        audio.playEraLaserSweep(2.15);
      }
      if (splitX >= 84 && !eraCueState.leftPopped) {
        eraCueState.leftPopped = true;
        audio.playEraCharacterPop(1);
      }
      if (sweep >= 0.5 && !eraCueState.musicUpgraded) {
        eraCueState.musicUpgraded = true;
        if (!eraUpgraded) {
          eraUpgraded = true;
          if (typeof onEraUpgrade === 'function') {
            onEraUpgrade(toEra);
          }
        }
      }
      if (splitX >= 232 && !eraCueState.rightPopped) {
        eraCueState.rightPopped = true;
        audio.playEraCharacterPop(2);
      }
      if (sweep >= 0.99 && !eraCueState.completed) {
        eraCueState.completed = true;
        audio.playEraUpgradeComplete(toEra);
      }

      // Glowing golden evolution laser sweep bar
      if (sweep > 0.01 && sweep < 0.99) {
        const glow = ctx.createLinearGradient(splitX - 10, 0, splitX + 10, 0);
        glow.addColorStop(0, 'rgba(250, 204, 21, 0)');
        glow.addColorStop(0.5, 'rgba(254, 240, 138, 0.95)');
        glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(splitX - 10, 0, 20, 148);
      }

      // Era badge pill at top center
      ctx.fillStyle = 'rgba(11, 16, 32, 0.82)';
      ctx.fillRect(46, 6, 228, 18);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1;
      ctx.strokeRect(46, 6, 228, 18);
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(t('eraWipe.transition', { from: tr.fromLabel, to: tr.toLabel }), 160, 18);
    } else {
      drawEraStage(ctx, activeStageEra, activeStageRealm, sprites, now);
    }

    // Subtle soft ground shadow pads beneath Left (Hero + Pip) and Right speaker
    ctx.fillStyle = 'rgba(8, 12, 24, 0.36)';
    ctx.beginPath();
    ctx.ellipse(80, 113, 24, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(120, 111, 12, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    if (rightSpriteKey) {
      const slideOffset = Math.round((1 - rightSlide) * 44);
      ctx.beginPath();
      ctx.ellipse(234 + slideOffset, 113, 24, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Bit restore rising light pillars (behind characters)
    if (vfx === 'bit_restore') {
      const pillarAlpha = 0.20 + 0.12 * Math.sin(elapsedSec * 5);
      ctx.fillStyle = `rgba(246, 201, 69, ${pillarAlpha.toFixed(2)})`;
      ctx.fillRect(212, 0, 44, 114);
      ctx.fillStyle = `rgba(52, 211, 153, ${(pillarAlpha * 0.72).toFixed(2)})`;
      ctx.fillRect(62, 0, 38, 114);
    }

    const animFrame = Math.floor(now / 260);
    const bob = Math.round(Math.sin(now / 180) * 2);

    // 3. Left side: Customized Hero + hovering Pip
    const heroAlpha = beat.side === 'left' ? 1.0 : 0.80;
    const leftIs3D = charEraLeft === '32bit' || charEraLeft === '64bit';
    ctx.globalAlpha = heroAlpha;
    if (sprites) {
      if (leftIs3D) {
        sprites.drawHero(ctx, appearance, charEraLeft, 'right', animFrame, 50, 56, 58, 58);
        sprites.drawPip(ctx, appearance, charEraLeft, 'right', animFrame, 105, 66 + bob, 32, 32);
      } else {
        sprites.drawHero(ctx, appearance, charEraLeft, 'right', animFrame, 56, 66, 48, 48);
        sprites.drawPip(ctx, appearance, charEraLeft, 'right', animFrame, 104, 72 + bob, 26, 26);
      }
    }
    ctx.globalAlpha = 1.0;

    // 4. Right side: Antagonist (Lord Null) or Realm Dragon Guardian
    if (rightSpriteKey && sprites) {
      const slideOffset = Math.round((1 - rightSlide) * 44);
      const rightIs3D = charEraRight === '32bit' || charEraRight === '64bit';
      let rightAlpha = beat.side === 'right' ? 1.0 : 0.84;
      if (vfx === 'shatter' && rightSpriteKey === 'lord_null') {
        rightAlpha = Math.max(0.08, 1 - elapsedSec * 0.85);
      }
      ctx.globalAlpha = rightAlpha;
      if (rightIs3D) {
        const rightOpts = charEraRight === '32bit'
          ? { direction: 'left', rescued: vfx === 'celebrate' || vfx === 'bit_restore' }
          : 'left';
        sprites.drawNpc(ctx, rightSpriteKey, charEraRight, 202 + slideOffset, 54 + bob, 60, 60, rightOpts);
      } else {
        sprites.drawNpc(ctx, rightSpriteKey, charEraRight, 210 + slideOffset, 64 + bob, 48, 48);
      }
      ctx.globalAlpha = 1.0;
    }

    // 5. Foreground VFX overlays
    if (vfx === 'vault_glow') {
      const pulse = 0.45 + 0.4 * Math.sin(elapsedSec * 6);
      ctx.strokeStyle = `rgba(246, 201, 69, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 2;
      ctx.strokeRect(202, 54, 64, 62);
      for (let bx = 212; bx <= 256; bx += 11) {
        ctx.fillStyle = `rgba(56, 189, 248, ${(pulse * 0.65).toFixed(2)})`;
        ctx.fillRect(bx, 54, 2, 62);
      }
    } else if (vfx === 'glitch') {
      for (let i = 0; i < 6; i++) {
        const gy = Math.floor(((now * 0.15 + i * 29) % 148));
        ctx.fillStyle = i % 2 === 0 ? 'rgba(167, 139, 250, 0.35)' : 'rgba(56, 189, 248, 0.32)';
        ctx.fillRect(0, gy, canvas.width, 3);
      }
    } else if (vfx === 'shatter') {
      if (elapsedSec < 0.22) {
        ctx.fillStyle = `rgba(255, 255, 255, ${(0.85 * (1 - elapsedSec / 0.22)).toFixed(2)})`;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      for (const p of vfxParticles) {
        const dist = elapsedSec * p.speed;
        const px = 234 + Math.cos(p.angle) * dist;
        const py = 86 + Math.sin(p.angle) * dist;
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.round(px), Math.round(py), 3, 3);
      }
    } else if (vfx === 'bit_restore' || vfx === 'celebrate') {
      for (const p of vfxParticles) {
        const px = (p.x + Math.sin(elapsedSec * 2 + p.phase) * 10 + 320) % 320;
        const py = (p.y - elapsedSec * 32 + 1480) % 148;
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.round(px), Math.round(py), 3, 3);
      }
    }

    ctx.restore();
    rafId = requestAnimationFrame(renderFrame);
  };

  loadBeat(0);
  rafId = requestAnimationFrame(renderFrame);
  return promise;
}

// ==================== DRAGON FREEDOM ANIMATION OVERLAY ====================

let activeFreedom = null;

/** True while the dragon freedom animation is on screen. */
export function isDragonFreedomActive() {
  return Boolean(activeFreedom);
}

/** Honours the player's system setting for less motion, when the browser has one. */
function prefersLessMotion() {
  try {
    return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  } catch {
    return false;
  }
}

const FREEDOM_SFX = {
  crack: () => audio.playForge(),
  burst: () => audio.playVaultShatter(),
  rise: () => audio.playDragonRescue(),
  soar: () => audio.playPortal(),
};

/**
 * Plays the short full-screen animation of a Dragon Guardian breaking out of its
 * vault, and resolves when it ends or the player skips it.
 *
 * Idempotent in the same way playCutscene is: a second call while one is on
 * screen resolves immediately instead of stacking two overlays.
 */
export function playDragonFreedom({
  dragonName = t('dragon.fallbackName'),
  element = 'Starlight',
  spriteKey = null,
  eraKey = '8bit',
  sprites = null,
  realmName = '',
} = {}) {
  if (activeFreedom || activeCutscene) {
    return Promise.resolve(false);
  }

  const reducedMotion = prefersLessMotion();
  let resolvePromise;
  const promise = new Promise((resolve) => {
    resolvePromise = resolve;
  });
  activeFreedom = { promise };

  const is64 = eraKey === '64bit';
  const overlay = document.createElement('div');
  overlay.className = 'cutscene-overlay freedom-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('tabindex', '-1');
  overlay.innerHTML = `
      <div class="cutscene-bar cutscene-top">
        <div class="cutscene-title-wrap">
          <div class="cutscene-title">${escapeHtml(t('freedom.title', { dragon: dragonName }))}</div>
          ${realmName ? `<div class="cutscene-subtitle">${escapeHtml(realmName)}</div>` : ''}
        </div>
        <button id="freedom-skip-btn" type="button" class="btn btn-sm btn-ghost">${t('cutscene.btn.skip')}</button>
      </div>

      <div class="cutscene-stage-wrap">
        <canvas id="freedom-canvas" width="640" height="296" class="${
          is64 ? 'cutscene-canvas' : 'pixel-canvas cutscene-canvas'
        }" role="img" aria-label="${escapeHtml(t('freedom.stageAriaLabel'))}"></canvas>
      </div>

      <div class="cutscene-bar cutscene-bottom">
        <p id="freedom-caption" class="freedom-caption"></p>
      </div>
    `;
  document.body.appendChild(overlay);
  if (typeof overlay.focus === 'function') {
    overlay.focus({ preventScroll: true });
  }

  const canvas = overlay.querySelector('#freedom-canvas');
  const ctx = canvas.getContext('2d');
  const captionEl = overlay.querySelector('#freedom-caption');
  const skipBtn = overlay.querySelector('#freedom-skip-btn');

  if (sprites) {
    sprites.preloadCore(eraKey);
  }

  const startedAt = performance.now();
  let rafId = null;
  let finished = false;
  let lastPhase = null;
  let lastCaptionKey = null;

  const finish = () => {
    if (finished) return;
    finished = true;
    if (rafId) cancelAnimationFrame(rafId);
    window.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('keydown', onKeyDown, true);
    overlay.remove();
    if (activeFreedom && activeFreedom.promise === promise) {
      activeFreedom = null;
    }
    resolvePromise(true);
  };

  function onKeyDown(e) {
    const isSkip =
      e.key === ' ' ||
      e.key === 'Spacebar' ||
      e.code === 'Space' ||
      e.key === 'Enter' ||
      e.code === 'Enter' ||
      e.key === 'Escape' ||
      e.code === 'Escape';
    if (!isSkip) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    finish();
  }

  window.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('keydown', onKeyDown, true);
  skipBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.playClick();
    finish();
  });
  overlay.addEventListener('click', (e) => {
    if (e.target === skipBtn) return;
    finish();
  });

  const renderFrame = (now) => {
    if (finished) return;
    const elapsed = now - startedAt;
    const frame = computeFreedomFrame(elapsed, { reducedMotion });

    if (frame.phase !== lastPhase) {
      lastPhase = frame.phase;
      const cue = frame.sfx ? FREEDOM_SFX[frame.sfx] : null;
      if (cue) cue();
    }
    if (frame.captionKey !== lastCaptionKey) {
      lastCaptionKey = frame.captionKey;
      captionEl.textContent = t(frame.captionKey, { dragon: dragonName });
      captionEl.classList.toggle('is-final', frame.phase === 'soar');
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawFreedomFrame(ctx, canvas.width, canvas.height, frame, {
      sprites,
      spriteKey,
      eraKey,
      element,
      timeMs: elapsed,
      drawDragonFallback: (c, key, dx, dy, size, timeMs) =>
        drawProceduralDragon(c, key, dx, dy, size, timeMs),
    });

    if (frame.done) {
      // Let the last frame and the "is free" line sit for a beat before leaving.
      window.setTimeout(finish, reducedMotion ? 120 : 480);
      return;
    }
    rafId = requestAnimationFrame(renderFrame);
  };

  // Safety net: if requestAnimationFrame is throttled (a backgrounded tab), the
  // overlay still clears itself rather than trapping the player behind it.
  const guardMs = (reducedMotion ? REDUCED_MOTION_HOLD_MS : FREEDOM_TOTAL_MS) + 4000;
  window.setTimeout(() => finish(), guardMs);

  rafId = requestAnimationFrame(renderFrame);
  return promise;
}
