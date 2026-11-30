// Retro RPG Letterbox Cinematic Cut-Scene Player for Pyria
// Renders live, era-authentic in-game backdrops (8-Bit NES, 16-Bit SNES, 32-Bit Isometric 2.5D,
// and 64-Bit Nintendo 64 Textured 3D) with real-time era-evolution laser wipes.

import { audio } from './audio.js?v=20261127zb';
import { OpeningCutsceneRenderer } from './cutscene3d.js?v=20261127zb';
import {
  ATLAS_GRID,
  CELL_CORE,
  CELL_PAD,
  CELL_SIZE,
  TEX,
  getN64TextureAtlas,
} from './n64Textures.js?v=20261127u';
import { biomeKeyForMap } from './n64Biomes.js?v=20261129a';
import { drawCutscene3DStage } from './renderer3d.js?v=20261128b';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const TILED_BIOME_PROFILES = {
  meadow: {
    sky8: ['#14281d', '#1e3a2f', '#0b1510'],
    sky16: ['#1e3a8a', '#38bdf8', '#bae6fd'],
    hill8: '#14281d',
    hill16: '#1e6b4a',
    skyDecor8: 'stars',
    skyDecor16: 'clouds',
    sun16: true,
    ground: 'grass',
    path: 'dirt_path',
    accent: 'grass_flower',
    liquid: 'water',
    propOuter8: 'tree',
    propOuter16: 'pine_tree',
    propInner: 'torch',
  },
  woods: {
    sky8: ['#15281c', '#1e3a2f', '#0a140e'],
    sky16: ['#14532d', '#22c55e', '#bbf7d0'],
    hill8: '#12261a',
    hill16: '#166534',
    skyDecor8: 'stars',
    skyDecor16: 'clouds',
    sun16: true,
    ground: 'grass',
    path: 'dirt_path',
    accent: 'flower_bed',
    liquid: 'water',
    propOuter8: 'tree',
    propOuter16: 'tree',
    propInner: 'torch',
  },
  ruins: {
    sky8: ['#1c2434', '#263147', '#0c101a'],
    sky16: ['#1e40af', '#60a5fa', '#fde68a'],
    hill8: '#1e293b',
    hill16: '#475569',
    skyDecor8: 'stars',
    skyDecor16: 'clouds',
    sun16: true,
    ground: 'stone_floor',
    path: 'dirt_path',
    accent: 'grass',
    liquid: 'water',
    propOuter8: 'stone_wall',
    propOuter16: 'stone_wall',
    propInner: 'torch',
  },
  cavern: {
    sky8: ['#311612', '#451a14', '#140908'],
    sky16: ['#450a0a', '#991b1b', '#f97316'],
    hill8: '#291210',
    hill16: '#451a14',
    skyDecor8: 'embers',
    skyDecor16: 'embers',
    sun16: false,
    ground: 'stone_floor',
    path: 'obsidian_floor',
    accent: 'dirt_path',
    liquid: 'lava',
    propOuter8: 'column',
    propOuter16: 'crystal_pillar',
    propInner: 'torch',
  },
  hollow: {
    sky8: ['#12263a', '#1e3a5f', '#09121e'],
    sky16: ['#0c4a6e', '#38bdf8', '#e0f2fe'],
    hill8: '#1e3a5f',
    hill16: '#64748b',
    skyDecor8: 'snow',
    skyDecor16: 'snow',
    sun16: false,
    ground: 'ice_floor',
    path: 'stone_floor',
    accent: 'dirt_path',
    liquid: 'water',
    propOuter8: 'pine_tree',
    propOuter16: 'pine_tree',
    propInner: 'crystal_pillar',
  },
  crypt: {
    sky8: ['#10262b', '#16353d', '#071216'],
    sky16: ['#0f172a', '#1e293b', '#334155'],
    hill8: '#0f1f24',
    hill16: '#1e293b',
    skyDecor8: 'stars',
    skyDecor16: 'stars',
    sun16: false,
    ground: 'stone_floor',
    path: 'obsidian_floor',
    accent: 'dirt_path',
    liquid: null,
    propOuter8: 'stone_wall',
    propOuter16: 'stone_wall',
    propInner: 'torch',
  },
  keep: {
    sky8: ['#18102a', '#2b1947', '#0a0714'],
    sky16: ['#1e1b4b', '#312e81', '#4c1d95'],
    hill8: '#1b1330',
    hill16: '#2e1065',
    skyDecor8: 'stars',
    skyDecor16: 'stars',
    sun16: false,
    ground: 'obsidian_floor',
    path: 'stone_floor',
    accent: null,
    liquid: null,
    propOuter8: 'obsidian_wall',
    propOuter16: 'obsidian_wall',
    propInner: 'column',
  },
  citadel: {
    sky8: ['#14081f', '#2e1065', '#090412'],
    sky16: ['#14081f', '#3b0764', '#7f1d1d'],
    hill8: '#230d3d',
    hill16: '#3b0764',
    skyDecor8: 'stars',
    skyDecor16: 'stars',
    sun16: false,
    ground: 'obsidian_floor',
    path: 'stone_floor',
    accent: 'star_tile',
    liquid: null,
    propOuter8: 'obsidian_wall',
    propOuter16: 'obsidian_wall',
    propInner: 'crystal_pillar',
  },
  shallows: {
    sky8: ['#0c4a6e', '#0284c7', '#082f49'],
    sky16: ['#0369a1', '#38bdf8', '#bae6fd'],
    hill8: '#0e7490',
    hill16: '#0d9488',
    skyDecor8: 'stars',
    skyDecor16: 'clouds',
    sun16: true,
    ground: 'sand',
    path: 'dirt_path',
    accent: 'grass_flower',
    liquid: 'water',
    propOuter8: 'coral',
    propOuter16: 'coral',
    propInner: 'torch',
  },
  grotto: {
    sky8: ['#0c2d48', '#145374', '#071a2b'],
    sky16: ['#082f49', '#0e7490', '#22d3ee'],
    hill8: '#0e3b5c',
    hill16: '#155e75',
    skyDecor8: 'stars',
    skyDecor16: 'stars',
    sun16: false,
    ground: 'stone_floor',
    path: 'sand',
    accent: 'dirt_path',
    liquid: 'water',
    propOuter8: 'crystal_pillar',
    propOuter16: 'crystal_pillar',
    propInner: 'coral',
  },
  lighthouse: {
    sky8: ['#172554', '#1d4ed8', '#0c1938'],
    sky16: ['#1e3a8a', '#3b82f6', '#fde68a'],
    hill8: '#1e3a5f',
    hill16: '#1e6b4a',
    skyDecor8: 'stars',
    skyDecor16: 'clouds',
    sun16: true,
    ground: 'grass',
    path: 'dirt_path',
    accent: 'sand',
    liquid: 'water',
    propOuter8: 'coral',
    propOuter16: 'pine_tree',
    propInner: 'coral',
  },
  courtyard: {
    sky8: ['#1e293b', '#334155', '#0f172a'],
    sky16: ['#1e40af', '#60a5fa', '#fde68a'],
    hill8: '#334155',
    hill16: '#64748b',
    skyDecor8: 'stars',
    skyDecor16: 'clouds',
    sun16: true,
    ground: 'brass_floor',
    path: 'stone_floor',
    accent: 'obsidian_floor',
    liquid: null,
    propOuter8: 'stone_wall',
    propOuter16: 'stone_wall',
    propInner: 'gear_prop',
  },
  foundry: {
    sky8: ['#3b1212', '#5c1d14', '#1c0a0a'],
    sky16: ['#451a03', '#b45309', '#fb923c'],
    hill8: '#3f1d14',
    hill16: '#78350f',
    skyDecor8: 'embers',
    skyDecor16: 'embers',
    sun16: false,
    ground: 'brass_floor',
    path: 'stone_floor',
    accent: null,
    liquid: 'lava',
    propOuter8: 'gear_prop',
    propOuter16: 'gear_prop',
    propInner: 'column',
  },
  chronometer: {
    sky8: ['#17153b', '#2e236c', '#0b0a1f'],
    sky16: ['#1e1b4b', '#4338ca', '#b45309'],
    hill8: '#231f4d',
    hill16: '#3730a3',
    skyDecor8: 'stars',
    skyDecor16: 'stars',
    sun16: false,
    ground: 'brass_floor',
    path: 'stone_floor',
    accent: 'star_tile',
    liquid: null,
    propOuter8: 'obsidian_wall',
    propOuter16: 'obsidian_wall',
    propInner: 'gear_prop',
  },
  alembic: {
    sky8: ['#0b1026', '#1e1b4b', '#090d1f'],
    sky16: ['#0b1026', '#1e1b4b', '#38bdf8'],
    hill8: '#1e1b4b',
    hill16: '#312e81',
    skyDecor8: 'stars',
    skyDecor16: 'stars',
    sun16: false,
    ground: 'obsidian_floor',
    path: 'stone_floor',
    accent: 'ice_floor',
    liquid: null,
    propOuter8: 'ice_wall',
    propOuter16: 'ice_wall',
    propInner: 'crystal_pillar',
  },
  vault: {
    sky8: ['#0f172a', '#1e293b', '#090d18'],
    sky16: ['#111827', '#1e3a5f', '#475569'],
    hill8: '#1e293b',
    hill16: '#334155',
    skyDecor8: 'stars',
    skyDecor16: 'stars',
    sun16: false,
    ground: 'stone_floor',
    path: 'dirt_path',
    accent: 'brass_floor',
    liquid: null,
    propOuter8: 'obsidian_wall',
    propOuter16: 'obsidian_wall',
    propInner: 'crystal_pillar',
  },
  core: {
    sky8: ['#2b0a0a', '#4c1111', '#140505'],
    sky16: ['#2e0712', '#7f1d1d', '#ea580c'],
    hill8: '#3b0f0f',
    hill16: '#5c1414',
    skyDecor8: 'embers',
    skyDecor16: 'embers',
    sun16: false,
    ground: 'obsidian_floor',
    path: 'stone_floor',
    accent: 'brass_floor',
    liquid: 'lava',
    propOuter8: 'crystal_pillar',
    propOuter16: 'crystal_pillar',
    propInner: 'gear_prop',
  },
  clouddock: {
    sky8: ['#1e3a8a', '#3b82f6', '#172554'],
    sky16: ['#1d4ed8', '#60a5fa', '#fef3c7'],
    hill8: '#334155',
    hill16: '#94a3b8',
    skyDecor8: 'stars',
    skyDecor16: 'clouds',
    sun16: true,
    ground: 'cloud_floor',
    path: 'dirt_path',
    accent: 'star_tile',
    liquid: null,
    propOuter8: 'column',
    propOuter16: 'column',
    propInner: 'pine_tree',
  },
  starbridge: {
    sky8: ['#0b1026', '#1e1b4b', '#070918'],
    sky16: ['#0b1026', '#312e81', '#6366f1'],
    hill8: '#1e1b4b',
    hill16: '#3730a3',
    skyDecor8: 'stars',
    skyDecor16: 'stars',
    sun16: false,
    ground: 'star_tile',
    path: 'stone_floor',
    accent: 'cloud_floor',
    liquid: null,
    propOuter8: 'crystal_pillar',
    propOuter16: 'crystal_pillar',
    propInner: 'column',
  },
  bastion: {
    sky8: ['#0f172a', '#312e81', '#090d1a'],
    sky16: ['#1e1b4b', '#4338ca', '#7c3aed'],
    hill8: '#1e293b',
    hill16: '#312e81',
    skyDecor8: 'stars',
    skyDecor16: 'stars',
    sun16: false,
    ground: 'cloud_floor',
    path: 'dirt_path',
    accent: 'star_tile',
    liquid: null,
    propOuter8: 'obsidian_wall',
    propOuter16: 'obsidian_wall',
    propInner: 'column',
  },
  throne: {
    sky8: ['#14081f', '#2e1065', '#090412'],
    sky16: ['#14081f', '#3b0764', '#991b1b'],
    hill8: '#230d3d',
    hill16: '#4c1d95',
    skyDecor8: 'stars',
    skyDecor16: 'stars',
    sun16: false,
    ground: 'star_tile',
    path: 'stone_floor',
    accent: 'obsidian_floor',
    liquid: null,
    propOuter8: 'obsidian_wall',
    propOuter16: 'obsidian_wall',
    propInner: 'crystal_pillar',
  },
};

export function resolveTiledBiome(realmId) {
  const id = String(realmId || '').toLowerCase();
  if (id.includes('throne')) return { key: 'throne', ...TILED_BIOME_PROFILES.throne };
  if (id.includes('citadel') || id.includes('sanctum')) return { key: 'citadel', ...TILED_BIOME_PROFILES.citadel };
  if (id.includes('keep')) return { key: 'keep', ...TILED_BIOME_PROFILES.keep };
  if (id.includes('crypt')) return { key: 'crypt', ...TILED_BIOME_PROFILES.crypt };
  if (id.includes('core')) return { key: 'core', ...TILED_BIOME_PROFILES.core };
  if (id.includes('foundry') || id.includes('32-06-bastion')) return { key: 'foundry', ...TILED_BIOME_PROFILES.foundry };
  if (id.includes('cavern') && !id.includes('32-03')) return { key: 'cavern', ...TILED_BIOME_PROFILES.cavern };
  if (id.includes('terrace')) return { key: 'cavern', ...TILED_BIOME_PROFILES.cavern };
  if (id.includes('hollow')) return { key: 'hollow', ...TILED_BIOME_PROFILES.hollow };
  if (id.includes('alembic') || id.includes('32-03-caverns') || id.includes('archive') || id.includes('observatory') || id.includes('atelier')) {
    return { key: 'alembic', ...TILED_BIOME_PROFILES.alembic };
  }
  if (id.includes('shallows') || id.includes('market')) return { key: 'shallows', ...TILED_BIOME_PROFILES.shallows };
  if (id.includes('grotto')) return { key: 'grotto', ...TILED_BIOME_PROFILES.grotto };
  if (id.includes('lighthouse')) return { key: 'lighthouse', ...TILED_BIOME_PROFILES.lighthouse };
  if (id.includes('chronometer')) return { key: 'chronometer', ...TILED_BIOME_PROFILES.chronometer };
  if (id.includes('courtyard') || id.includes('pendulum') || id.includes('workshop')) {
    return { key: 'courtyard', ...TILED_BIOME_PROFILES.courtyard };
  }
  if (id.includes('vault')) return { key: 'vault', ...TILED_BIOME_PROFILES.vault };
  if (id.includes('clouddock')) return { key: 'clouddock', ...TILED_BIOME_PROFILES.clouddock };
  if (id.includes('starbridge')) return { key: 'starbridge', ...TILED_BIOME_PROFILES.starbridge };
  if (id.includes('bastion')) return { key: 'bastion', ...TILED_BIOME_PROFILES.bastion };
  if (id.includes('ruins')) return { key: 'ruins', ...TILED_BIOME_PROFILES.ruins };
  if (id.includes('woods')) return { key: 'woods', ...TILED_BIOME_PROFILES.woods };
  return { key: 'meadow', ...TILED_BIOME_PROFILES.meadow };
}

export function resolveN64Biome(realmId) {
  return biomeKeyForMap({ realmId, id: realmId });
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

export const STORY_CUTSCENES = {
  opening: {
    id: 'opening',
    label: '📖 Opening Story: The Shattering of Pyria',
    title: '✨ PROLOGUE: THE SHATTERING OF PYRIA',
    subtitle: 'How Pyria Was Kicked Back in Time, and How Python Brings the Bits Back',
    eraKey: '8bit',
    realmId: 'realm-01-meadow',
    finalButtonLabel: 'Begin Adventure! ▸',
    beats: [
      {
        speaker: 'Elder Ada',
        spriteKey: 'elder_ada',
        side: 'right',
        vfx: 'none',
        sceneMode: 'switch3d',
        sfx: 'switch_chime',
        text: 'Long ago, the kingdom of Pyria shone in breathtaking modern 3D! Great Dragons soared above sunlit sky-islands and crystal waterfalls, powered by ancient Python spells.',
      },
      {
        speaker: 'Lord Null',
        spriteKey: 'lord_null',
        side: 'right',
        vfx: 'glitch',
        sceneMode: 'downgrade',
        sfx: 'glitch_downgrade',
        text: 'Mwahahaha! Far too many polygons! With my Glitch Storm, I am kicking Pyria all the way back in time to flat, blocky 8-bit pixels, and locking every Dragon in a Logic Vault! Soon all of Pyria will return None!',
      },
      {
        speaker: 'Elder Ada',
        spriteKey: 'elder_ada',
        side: 'right',
        vfx: 'none',
        sceneMode: 'meadow8bit',
        text: 'Our only hope is a brave young Code-Tamer with a Python Spellbook: you, {heroName}! Every Dragon you rescue restores more Bits of reality and levels up our world, era by era!',
      },
      {
        speaker: 'Bram the Tinkerer',
        spriteKey: 'bram',
        side: 'right',
        vfx: 'none',
        sceneMode: 'meadow8bit',
        text: "Earn Byte Shards from Trials and hidden chests, kid! Bring 'em to my Workshop and write real Python calls to forge hats, armor, boots, and power-ups!",
      },
      {
        speaker: 'Pip',
        spriteKey: 'pip',
        side: 'left',
        vfx: 'celebrate',
        sceneMode: 'meadow8bit',
        text: "Chirp! I'm Pip, your dragon sidekick! We got knocked all the way back to 8-bit, {heroName}, so let's rescue Spark in Whispering Meadow and start the Return of the Bits!",
      },
    ],
  },

  'era-transition-16bit': {
    id: 'era-transition-16bit',
    label: '🌅 Era Upgrade: 8-Bit NES → 16-Bit SNES',
    title: '✨ ERA EVOLUTION: 8-BIT ➔ 16-BIT SNES!',
    subtitle: 'All 8 Bits Restored: The Sunken Isles Awaken!',
    eraKey: '16bit',
    realmId: 'realm-16-01-shallows',
    finalButtonLabel: 'Sail into 16-Bit! ▸',
    beats: [
      {
        speaker: 'Nova',
        spriteKey: 'emberwing',
        side: 'right',
        vfx: 'bit_restore',
        stageEra: '8bit',
        stageRealm: 'realm-01-meadow',
        text: 'ALL EIGHT BITS ARE WHOLE, {heroName}! Feel the starlight surge across the flatlands as our 8 dragons unite their power!',
      },
      {
        speaker: 'Pyria World Engine',
        spriteKey: 'elder_ada',
        side: 'right',
        vfx: 'bit_restore',
        eraTransition: {
          fromEra: '8bit',
          toEra: '16bit',
          fromLabel: '8-BIT NES',
          toLabel: '16-BIT SNES',
        },
        text: 'The flat 8-bit pixels burst into bright 16-Bit SNES color, layered sprites, and big synth music!',
      },
      {
        speaker: 'Lord Null',
        spriteKey: 'lord_null',
        side: 'right',
        vfx: 'glitch',
        stageEra: '16bit',
        stageRealm: 'realm-16-01-shallows',
        text: "Too many colors! My eyes! Run to the Sunken Isles. Let's see you get through 16 Realms of Lists, Functions, and Dictionaries, {heroName}!",
      },
      {
        speaker: 'Pip',
        spriteKey: 'pip',
        side: 'left',
        vfx: 'celebrate',
        stageEra: '16bit',
        stageRealm: 'realm-16-01-shallows',
        text: 'Look at those glowing 16-bit waves, {heroName}! Next stop: Coral Shallows in the Tideglass Archipelago!',
      },
    ],
  },

  'era-transition-32bit': {
    id: 'era-transition-32bit',
    label: '🧊 Era Upgrade: 16-Bit SNES → 32-Bit Isometric 2.5D',
    title: '✨ ERA EVOLUTION: 16-BIT ➔ 32-BIT ISOMETRIC!',
    subtitle: 'All 16 Bits Restored: The World Rises into 2.5D!',
    eraKey: '32bit',
    realmId: 'realm-32-01-highlands',
    finalButtonLabel: 'Climb into 32-Bit! ▸',
    beats: [
      {
        speaker: 'Zenith',
        spriteKey: 'emberwing',
        side: 'right',
        vfx: 'bit_restore',
        stageEra: '16bit',
        stageRealm: 'realm-16-16-throne',
        text: 'Incredible, {heroName}! You conquered all four Acts of the 16-Bit Era and shattered Lord Null’s Throne! Watch the horizon tilt upward!',
      },
      {
        speaker: 'Pyria World Engine',
        spriteKey: 'elder_ada',
        side: 'right',
        vfx: 'bit_restore',
        eraTransition: {
          fromEra: '16bit',
          toEra: '32bit',
          fromLabel: '16-BIT SNES',
          toLabel: '32-BIT ISOMETRIC 2.5D',
        },
        text: 'Flat 2D tiles push upward into tall 32-Bit cliffs, waterfalls, and high (x, y, z) highlands!',
      },
      {
        speaker: 'Lord Null',
        spriteKey: 'lord_null',
        side: 'right',
        vfx: 'glitch',
        stageEra: '32bit',
        stageRealm: 'realm-32-04-citadel',
        text: 'A third dimension? No way! Wait until you try finding your way through 3D Tuples, Sets, and Error Traps inside my Polygon Citadel!',
      },
      {
        speaker: 'Pip',
        spriteKey: 'pip',
        side: 'left',
        vfx: 'celebrate',
        stageEra: '32bit',
        stageRealm: 'realm-32-01-highlands',
        text: 'Chirp! We have height now, {heroName}! Welcome to Blockstone Highlands in 32-Bit 2.5D!',
      },
    ],
  },

  'era-transition-64bit': {
    id: 'era-transition-64bit',
    label: '🏔️ Era Upgrade: 32-Bit Isometric → 64-Bit Nintendo 64 3D',
    title: '✨ ERA EVOLUTION: 32-BIT ➔ 64-BIT NINTENDO 64!',
    subtitle: 'All 32 Bits Restored: Welcome to Free-Roam 3D!',
    eraKey: '64bit',
    realmId: 'realm-64-01-valley',
    finalButtonLabel: 'Enter 64-Bit 3D! ▸',
    beats: [
      {
        speaker: 'Vortex',
        spriteKey: 'spark',
        side: 'right',
        vfx: 'bit_restore',
        stageEra: '32bit',
        stageRealm: 'realm-32-04-citadel',
        text: 'All 32 Bits are restored! Hold onto your spellbook, {heroName}. The world is breaking wide open into full 3D space!',
      },
      {
        speaker: 'Pyria World Engine',
        spriteKey: 'elder_ada',
        side: 'right',
        vfx: 'bit_restore',
        eraTransition: {
          fromEra: '32bit',
          toEra: '64bit',
          fromLabel: '32-BIT ISOMETRIC',
          toLabel: '64-BIT NINTENDO 64 3D',
        },
        text: 'Textured 3D hills, deep blue skies, far-off mountains, and big N64 horns fill the view!',
      },
      {
        speaker: 'Lord Null',
        spriteKey: 'lord_null',
        side: 'right',
        vfx: 'glitch',
        stageEra: '64bit',
        stageRealm: 'realm-64-04-sanctum',
        text: 'No! Full 64-bit 3D? Fine. Face my 64-Bit Sanctum! Only a true master of Python Classes, Inheritance, and 3D Scripting can claim the 64-Bit Crown!',
      },
      {
        speaker: 'Pip',
        spriteKey: 'pip',
        side: 'left',
        vfx: 'celebrate',
        stageEra: '64bit',
        stageRealm: 'realm-64-01-valley',
        text: 'Look at those 3D mountains, {heroName}! Let’s fly into Polygon Valley and win the 64-Bit Crown!',
      },
    ],
  },

  'victory-64bit': {
    id: 'victory-64bit',
    label: '🏆 Grand Finale: 64-Bit Victory & Hall of Fame',
    title: '🏆 GRAND FINALE: ALL 64 BITS RESTORED!',
    subtitle: 'All 44 Dragon Guardians Are Free Across Pyria!',
    eraKey: '64bit',
    realmId: 'realm-64-04-sanctum',
    finalButtonLabel: '🏆 Enter the Hall of Fame! ▸',
    beats: [
      {
        speaker: 'Aurelion',
        spriteKey: 'emberwing',
        side: 'right',
        vfx: 'bit_restore',
        stageEra: '64bit',
        stageRealm: 'realm-64-04-sanctum',
        sfx: 'switch_chime',
        text: 'All 64 Bits shine across the sky, {heroName}! All 44 Dragon Guardians are free, from flat 8-bit meadows all the way to our high 3D mountain peaks!',
      },
      {
        speaker: 'Lord Null',
        spriteKey: 'lord_null',
        side: 'right',
        vfx: 'shatter',
        stageEra: '64bit',
        stageRealm: 'realm-64-04-sanctum',
        text: 'Curses and curly braces! My Glitch Storm is completely gone! Enjoy your 64-Bit Crown for now, {heroName}. Just wait until I cook up a 128-Bit HD mega-plan!',
      },
      {
        speaker: 'Elder Ada',
        spriteKey: 'elder_ada',
        side: 'right',
        vfx: 'celebrate',
        stageEra: '64bit',
        stageRealm: 'realm-64-01-valley',
        text: 'Look how bright Pyria is again, {heroName}! Line by line, your Python code brought back color, music, height, and living 3D worlds.',
      },
      {
        speaker: 'Bram the Tinkerer',
        spriteKey: 'bram',
        side: 'right',
        vfx: 'celebrate',
        stageEra: '64bit',
        stageRealm: 'realm-64-01-valley',
        text: 'Ha! Lord Null tripped over his own broken code and zoomed away! My Workshop anvil is always warm whenever you want to craft legendary gear, Grand Code-Tamer!',
      },
      {
        speaker: 'Pip',
        spriteKey: 'pip',
        side: 'left',
        vfx: 'celebrate',
        stageEra: '64bit',
        stageRealm: 'realm-64-01-valley',
        sfx: 'switch_chime',
        text: 'Chirp! From our very first say() spell in Whispering Meadow to full 64-Bit Python classes, we did it together, {heroName}! Welcome to the Grand Code-Tamer Hall of Fame!',
      },
    ],
  },
};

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
  title = '⚔️ BOSS ENCOUNTER',
  subtitle = '',
  beats = [],
  save = null,
  sprites = null,
  eraKey = '8bit',
  realmId = 'realm-01-meadow',
  finalButtonLabel = 'Continue ▸',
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

  const heroName = save?.heroName || 'Code-Tamer';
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
        <button id="cutscene-skip-btn" type="button" class="btn btn-sm btn-ghost">Skip ▸▸</button>
      </div>

      <div class="cutscene-stage-wrap">
        <canvas id="cutscene-canvas" width="${usesHdScene ? 1280 : 640}" height="${usesHdScene ? 592 : 296}" class="${usesHdScene ? 'cutscene-canvas cutscene-canvas-hd' : (eraKey === '64bit' ? 'cutscene-canvas' : 'pixel-canvas cutscene-canvas')}"></canvas>
      </div>

      <div class="cutscene-bar cutscene-bottom">
        <div class="cutscene-dialogue-box" id="cutscene-dialogue-box">
          <div class="cutscene-meta-row">
            <span id="cutscene-speaker" class="pill pill-gold">Pip</span>
            <span id="cutscene-progress" class="cutscene-progress">1 / ${beats.length}</span>
          </div>
          <p id="cutscene-text" class="cutscene-text"></p>
          <div class="cutscene-actions">
            <span class="cutscene-hint">Tap anywhere or press Space / Enter</span>
            <button id="cutscene-next-btn" type="button" class="btn btn-primary btn-sm">Next ▸</button>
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
    const beat = beats[beatIndex];
    resolveRightSprite(beat);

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
    progressEl.textContent = `${beatIndex + 1} / ${beats.length}`;
    textEl.textContent = '';

    const isLast = beatIndex === beats.length - 1;
    nextBtn.textContent = isLast ? finalButtonLabel : 'Next ▸';

    if (beat.sfx === 'switch_chime') {
      audio.playSwitchChime();
    } else if (beat.sfx === 'glitch_downgrade') {
      audio.playGlitchDowngrade();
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
      ctx.fillText(`${tr.fromLabel}  ➔  ${tr.toLabel}`, 160, 18);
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
