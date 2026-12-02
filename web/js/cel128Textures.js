// Procedural 128-Bit GameCube / PS2 Cel-Shaded Texture Atlas
// (1024x1024 = 8x8 grid of 128x128 cells, 112x112 seamlessly tileable core + 8px wrapped gutter)
// Styled after The Wind Waker & Kingdom Hearts: crisp hand-painted cel bands, vibrant turquoise
// spiral-foam ocean, lush emerald-lime turf, warm ochre cliffs, and clean ink-accented stonework.

export const CEL_ATLAS_GRID = 8;
export const CEL_CELL_SIZE = 128;
export const CEL_CELL_PAD = 8;
export const CEL_CELL_CORE = CEL_CELL_SIZE - CEL_CELL_PAD * 2; // 112
export const CEL_ATLAS_SIZE = CEL_ATLAS_GRID * CEL_CELL_SIZE; // 1024

export const CEL_TEX = {
  GRASS: 0,
  GRASS_FLOWER: 1,
  DIRT_PATH: 2,
  WATER: 3,
  BRIDGE_WOOD: 4,
  BRIDGE_BROKEN: 5,
  STONE_FLOOR: 6,
  STONE_WALL: 7,
  CLIFF_ROCK: 8,
  TREE_BARK: 9,
  FOLIAGE_LEAF: 10,
  FOLIAGE_PINE: 11,
  SAND: 12,
  LAVA: 13,
  ICE_FLOOR: 14,
  ICE_WALL: 15,
  OBSIDIAN_FLOOR: 16,
  OBSIDIAN_WALL: 17,
  BRASS_FLOOR: 18,
  CLOUD_FLOOR: 19,
  STAR_TILE: 20,
  FLOWER_BED: 21,
  MOSSY_GATE: 22,
  SHRINE_STONE: 23,
  CRYSTAL: 24,
  MARBLE_COLUMN: 25,
  CHEST_WOOD: 26,
  CORAL: 27,
  GEAR_METAL: 28,
  FLAME: 29,
  PORTAL_VORTEX: 30,
  BUSH_LEAF: 31,
  WATERFALL: 32,
  DRAGON_STONE: 33,
  ASTRAL_SEA: 34,
};

export const CEL_GROUND_TO_TEX = {
  grass: CEL_TEX.GRASS,
  grass_flower: CEL_TEX.GRASS_FLOWER,
  flower_bed: CEL_TEX.FLOWER_BED,
  dirt_path: CEL_TEX.DIRT_PATH,
  water: CEL_TEX.WATER,
  bridge_wood: CEL_TEX.BRIDGE_WOOD,
  bridge_broken: CEL_TEX.BRIDGE_BROKEN,
  stone_floor: CEL_TEX.STONE_FLOOR,
  sand: CEL_TEX.SAND,
  lava: CEL_TEX.LAVA,
  ice_floor: CEL_TEX.ICE_FLOOR,
  obsidian_floor: CEL_TEX.OBSIDIAN_FLOOR,
  brass_floor: CEL_TEX.BRASS_FLOOR,
  cloud_floor: CEL_TEX.CLOUD_FLOOR,
  star_tile: CEL_TEX.STAR_TILE,
};

function hash2(x, y, seed = 0) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function periodicNoise(u, v, period, seed) {
  const fx = u * period;
  const fy = v * period;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);

  const ax = ((x0 % period) + period) % period;
  const bx = (ax + 1) % period;
  const ay = ((y0 % period) + period) % period;
  const by = (ay + 1) % period;

  const n00 = hash2(ax, ay, seed);
  const n10 = hash2(bx, ay, seed);
  const n01 = hash2(ax, by, seed);
  const n11 = hash2(bx, by, seed);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function fbm(u, v, basePeriod, octaves, seed) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let p = basePeriod;
  for (let i = 0; i < octaves; i++) {
    sum += periodicNoise(u, v, p, seed + i * 37) * amp;
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return sum / norm;
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

function mixRgb(a, b, t) {
  const k = t < 0 ? 0 : t > 1 ? 1 : t;
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

// Smooth cel quantization for clean Wind Waker painterly bands
function celQuant(v, steps = 3, softness = 0.16) {
  const s = v * steps;
  const i = Math.floor(s);
  const f = s - i;
  const edge = Math.max(0, Math.min(1, (f - (0.5 - softness)) / (softness * 2)));
  return Math.max(0, Math.min(1, (i + edge * edge * (3 - 2 * edge)) / steps));
}

// Seamless spiral foam pattern for Wind Waker ocean
function spiralWave(u, v, cx, cy, radius, turns) {
  let dx = u - cx;
  let dy = v - cy;
  if (dx > 0.5) dx -= 1;
  if (dx < -0.5) dx += 1;
  if (dy > 0.5) dy -= 1;
  if (dy < -0.5) dy += 1;
  const r = Math.hypot(dx, dy);
  if (r > radius) return 0;
  const ang = Math.atan2(dy, dx);
  const s = Math.sin(r * turns * Math.PI * 2 / radius - ang);
  const fade = 1 - r / radius;
  return s > 0.72 ? fade * ((s - 0.72) / 0.28) : 0;
}

function fillCell(imageData, slot, fn) {
  const col = slot % CEL_ATLAS_GRID;
  const row = Math.floor(slot / CEL_ATLAS_GRID);
  const ox = col * CEL_CELL_SIZE;
  const oy = row * CEL_CELL_SIZE;
  const data = imageData.data;

  const core = new Uint8ClampedArray(CEL_CELL_CORE * CEL_CELL_CORE * 4);
  for (let y = 0; y < CEL_CELL_CORE; y++) {
    const v = (y + 0.5) / CEL_CELL_CORE;
    for (let x = 0; x < CEL_CELL_CORE; x++) {
      const u = (x + 0.5) / CEL_CELL_CORE;
      const rgba = fn(u, v);
      const idx = (y * CEL_CELL_CORE + x) * 4;
      core[idx] = clampByte(rgba[0]);
      core[idx + 1] = clampByte(rgba[1]);
      core[idx + 2] = clampByte(rgba[2]);
      core[idx + 3] = rgba.length > 3 ? clampByte(rgba[3]) : 255;
    }
  }

  for (let py = 0; py < CEL_CELL_SIZE; py++) {
    const cy = (((py - CEL_CELL_PAD) % CEL_CELL_CORE) + CEL_CELL_CORE) % CEL_CELL_CORE;
    for (let px = 0; px < CEL_CELL_SIZE; px++) {
      const cx = (((px - CEL_CELL_PAD) % CEL_CELL_CORE) + CEL_CELL_CORE) % CEL_CELL_CORE;
      const src = (cy * CEL_CELL_CORE + cx) * 4;
      const dst = ((oy + py) * CEL_ATLAS_SIZE + (ox + px)) * 4;
      data[dst] = core[src];
      data[dst + 1] = core[src + 1];
      data[dst + 2] = core[src + 2];
      data[dst + 3] = core[src + 3];
    }
  }
}

function paintGrassBase(u, v, seed = 11) {
  // Painterly sunlit Wind Waker lime-emerald grass with clean cel bands + subtle blades
  const broad = celQuant(fbm(u, v, 3, 3, seed), 3, 0.22);
  let c = mixRgb([76, 176, 52], [132, 218, 66], broad);
  // Subtle painted grass tuft arcs
  const gx = (u * 5) % 1;
  const gy = (v * 5) % 1;
  const cellH = hash2(Math.floor(u * 5), Math.floor(v * 5), seed + 7);
  if (cellH > 0.42) {
    const bx = gx - 0.5;
    const by = gy - 0.62;
    const blade1 = Math.abs(bx - by * 0.45) < 0.045 && by > -0.26 && by < 0.08;
    const blade2 = Math.abs(bx + 0.12 + by * 0.35) < 0.04 && by > -0.22 && by < 0.08;
    if (blade1 || blade2) {
      c = mixRgb(c, [168, 236, 92], 0.52);
    }
  }
  return c;
}

function paintFlowers(u, v, dense) {
  let c = paintGrassBase(u, v, dense ? 23 : 19);
  const cells = dense ? 5 : 3;
  const gx = Math.floor(u * cells);
  const gy = Math.floor(v * cells);
  const h = hash2(gx, gy, dense ? 55 : 41);
  if (h > (dense ? 0.28 : 0.54)) {
    const fx = (u * cells) % 1;
    const fy = (v * cells) % 1;
    const cx = 0.28 + hash2(gx, gy, 77) * 0.44;
    const cy = 0.28 + hash2(gx, gy, 89) * 0.44;
    const dx = fx - cx;
    const dy = fy - cy;
    const dist = Math.hypot(dx, dy);
    const petalWave = 0.09 + 0.03 * Math.cos(Math.atan2(dy, dx) * 5);
    if (dist < 0.048) {
      c = [254, 240, 118];
    } else if (dist < petalWave) {
      const palette = [
        [255, 250, 235],
        [252, 134, 178],
        [128, 212, 255],
        [254, 218, 92],
      ];
      const pick = palette[Math.floor(hash2(gx, gy, 97) * palette.length)];
      c = pick;
    } else if (dist < petalWave + 0.025) {
      c = mixRgb(c, [42, 108, 36], 0.55);
    }
  }
  return c;
}

function paintCelWater(u, v) {
  // Iconic Wind Waker deep turquoise-cerulean sea with bold crisp white curling spiral waves
  const swell = celQuant(fbm(u, v, 3, 2, 101), 3, 0.22);
  let c = mixRgb([12, 140, 202], [38, 196, 224], swell);

  // Crisp high-contrast stylized white spiral curls & wave crests
  const s1 = spiralWave(u, v, 0.26, 0.28, 0.28, 1.85);
  const s2 = spiralWave(u, v, 0.74, 0.72, 0.25, 1.65);
  const rib = Math.sin((u * 2 + v * 1.0) * Math.PI * 2 + Math.sin(v * Math.PI * 2) * 1.15);
  const ribbonMask = rib > 0.85 ? (rib - 0.85) / 0.15 : 0;
  const foam = Math.min(1, Math.max(s1 * 1.25, s2 * 1.25, ribbonMask * 0.72));

  if (foam > 0.18) {
    // Hard cel-edge white foam band
    c = foam > 0.42 ? [242, 253, 255] : mixRgb(c, [196, 244, 255], 0.75);
  }
  return c;
}

function paintDirtPath(u, v) {
  // Warm golden-ochre Wind Waker island footpath
  const n = celQuant(fbm(u, v, 4, 3, 33), 3, 0.25);
  let c = mixRgb([214, 168, 102], [238, 198, 132], n);
  const peb = periodicNoise(u, v, 9, 49);
  if (peb > 0.82) c = mixRgb(c, [178, 134, 78], 0.5);
  else if (peb < 0.14) c = mixRgb(c, [252, 224, 168], 0.45);
  return c;
}

function paintWoodPlanks(u, v, broken) {
  const plankCount = 5;
  const py = (v * plankCount) % 1;
  const row = Math.floor(v * plankCount);
  const seam = py < 0.07 || py > 0.94;
  const grain = celQuant(periodicNoise(u * 1.5 + row * 0.3, v * 0.4, 8, 61), 3, 0.2);
  let c = mixRgb([146, 94, 48], [194, 134, 72], grain);
  // Crisp GameCube dark-ink plank seams
  if (seam) c = [64, 38, 22];
  // Rivets / nails
  const nailX = Math.abs(((u + 0.12) % 0.5) - 0.08) < 0.024 && Math.abs(py - 0.5) < 0.12;
  if (nailX) c = [88, 66, 48];
  if (broken) {
    const gap = Math.abs(u - 0.52) < 0.14 && (row === 1 || row === 3);
    if (gap) c = [36, 136, 178];
  }
  return c;
}

function paintStoneFloor(u, v) {
  const cols = 3;
  const rows = 3;
  const ry = Math.floor(v * rows);
  const uShift = (u + (ry % 2) * 0.167) % 1;
  const bx = (uShift * cols) % 1;
  const by = (v * rows) % 1;
  const edge = Math.min(bx, 1 - bx, by, 1 - by);
  const id = hash2(Math.floor(uShift * cols), ry, 81);
  const n = celQuant(fbm(u, v, 4, 2, 85), 3, 0.22);
  let c = mixRgb([156, 164, 178], [202, 208, 218], n * 0.65 + id * 0.35);
  if (edge < 0.045) c = [76, 84, 98];
  else if (by < 0.10 || bx < 0.09) c = mixRgb(c, [232, 238, 246], 0.42);
  return c;
}

function paintStoneWall(u, v) {
  const rows = 4;
  const ry = Math.floor(v * rows);
  const uShift = (u + (ry % 2) * 0.25) % 1;
  const bx = (uShift * 3) % 1;
  const by = (v * rows) % 1;
  const edge = Math.min(bx, 1 - bx, by, 1 - by);
  const id = hash2(Math.floor(uShift * 3), ry, 93);
  let c = mixRgb([118, 126, 142], [166, 174, 188], id * 0.6 + celQuant(fbm(u, v, 4, 2, 95), 2, 0.2) * 0.4);
  if (edge < 0.05) c = [54, 60, 74];
  else if (by < 0.12) c = mixRgb(c, [212, 220, 232], 0.42);
  return c;
}

function paintCliffRock(u, v) {
  // Warm golden-tan & ochre cel-shaded sea cliffs matching era-05-128bit-gamecube-ps2.jpg!
  // (No baked green stripe here so repeating world-space cliff UVs stay clean stone strata.)
  const strata = celQuant(Math.sin(v * Math.PI * 4 + fbm(u, v, 3, 2, 131) * 1.8) * 0.5 + 0.5, 3, 0.16);
  const verticalFacet = celQuant(periodicNoise(u, v * 0.35, 5, 137), 3, 0.15);
  let c = mixRgb([138, 106, 72], [204, 168, 118], strata * 0.55 + verticalFacet * 0.45);
  const crack = Math.abs(periodicNoise(u * 1.2, v * 0.5, 6, 143) - 0.5);
  if (crack < 0.024) c = mixRgb(c, [72, 52, 34], 0.68);
  return c;
}

function paintTreeBark(u, v) {
  const ridge = celQuant(Math.sin(u * Math.PI * 8 + periodicNoise(u, v, 4, 151) * 1.5) * 0.5 + 0.5, 3, 0.18);
  return mixRgb([96, 62, 34], [148, 102, 58], ridge);
}

function paintFoliage(u, v, isPine) {
  // Lush Wind Waker cel-shaded leaf clusters
  const puff = celQuant(fbm(u, v, 4, 2, isPine ? 173 : 163), 3, 0.18);
  let c = isPine
    ? mixRgb([24, 112, 74], [58, 174, 110], puff)
    : mixRgb([44, 148, 48], [116, 214, 68], puff);
  const speck = periodicNoise(u, v, 8, isPine ? 179 : 169);
  if (speck > 0.78) c = mixRgb(c, isPine ? [102, 214, 142] : [178, 242, 106], 0.55);
  return c;
}

function paintSand(u, v) {
  // Bright tropical coral-atoll beach sand with cel-banded dune ripples
  const ripple = celQuant(Math.sin((u * 2 + v * 4) * Math.PI * 2 + fbm(u, v, 3, 2, 191) * 1.4) * 0.5 + 0.5, 3, 0.24);
  return mixRgb([238, 206, 136], [254, 236, 176], ripple);
}

function paintLava(u, v) {
  const flow = celQuant(fbm(u, v, 4, 2, 211), 3, 0.18);
  let c = mixRgb([196, 44, 18], [255, 178, 36], flow);
  if (flow > 0.78) c = [255, 244, 148];
  return c;
}

function paintIce(u, v, wall) {
  const facet = celQuant(fbm(u, v, 4, 2, wall ? 229 : 223), 3, 0.16);
  let c = wall
    ? mixRgb([86, 178, 236], [198, 242, 255], facet)
    : mixRgb([138, 218, 252], [234, 250, 255], facet);
  const glint = Math.abs((u + v) % 0.5 - 0.25);
  if (glint < 0.025) c = [255, 255, 255];
  return c;
}

function paintObsidian(u, v, wall) {
  const n = celQuant(fbm(u, v, 4, 2, wall ? 251 : 241), 3, 0.16);
  let c = wall
    ? mixRgb([36, 26, 62], [74, 52, 118], n)
    : mixRgb([46, 36, 78], [92, 68, 142], n);
  // Crisp cyan-violet magic rune seams
  const gx = Math.min(u % 0.5, 0.5 - (u % 0.5));
  const gy = Math.min(v % 0.5, 0.5 - (v % 0.5));
  if (gx < 0.018 || gy < 0.018) c = [148, 108, 255];
  return c;
}

function paintBrass(u, v) {
  const plate = Math.min(u % 0.5, 0.5 - (u % 0.5), v % 0.5, 0.5 - (v % 0.5));
  const sheen = celQuant(fbm(u, v, 3, 2, 263), 3, 0.2);
  let c = mixRgb([188, 134, 48], [244, 198, 92], sheen);
  if (plate < 0.024) c = [92, 60, 22];
  return c;
}

function paintCloud(u, v) {
  const puff = celQuant(fbm(u, v, 3, 2, 271), 3, 0.22);
  return mixRgb([214, 236, 255], [255, 255, 255], puff);
}

function paintStarTile(u, v) {
  const swirl = celQuant(fbm(u, v, 3, 2, 281), 3, 0.22);
  let c = mixRgb([32, 46, 116], [76, 98, 196], swirl);
  const star = periodicNoise(u, v, 10, 289);
  if (star > 0.87) c = [255, 246, 178];
  const border = Math.min(u, 1 - u, v, 1 - v);
  if (border < 0.035) c = [242, 206, 104];
  return c;
}

function paintWaterfall(u, v) {
  // Vertical cel-shaded rushing waterfall streaks + foam bands
  const streak = celQuant(periodicNoise(u * 2.5, v * 0.4, 6, 307), 3, 0.18);
  let c = mixRgb([44, 176, 232], [168, 238, 255], streak);
  const foamBand = Math.sin(v * Math.PI * 6 + Math.sin(u * Math.PI * 4) * 0.7);
  if (foamBand > 0.65) c = [240, 252, 255];
  return c;
}

function paintDragonStone(u, v) {
  // Carved ancient dragon-monument limestone with cel-shaded chisel lines
  const n = celQuant(fbm(u, v, 4, 2, 317), 3, 0.2);
  let c = mixRgb([164, 172, 178], [218, 224, 226], n);
  const carve = Math.abs(Math.sin((u * 3 + v * 2) * Math.PI));
  if (carve < 0.06) c = [94, 104, 114];
  return c;
}

let cachedAtlas = null;

export function getCel128TextureAtlas() {
  if (cachedAtlas) return cachedAtlas;
  const canvas = document.createElement('canvas');
  canvas.width = CEL_ATLAS_SIZE;
  canvas.height = CEL_ATLAS_SIZE;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(CEL_ATLAS_SIZE, CEL_ATLAS_SIZE);

  fillCell(img, CEL_TEX.GRASS, (u, v) => paintGrassBase(u, v, 11));
  fillCell(img, CEL_TEX.GRASS_FLOWER, (u, v) => paintFlowers(u, v, false));
  fillCell(img, CEL_TEX.FLOWER_BED, (u, v) => paintFlowers(u, v, true));
  fillCell(img, CEL_TEX.DIRT_PATH, paintDirtPath);
  fillCell(img, CEL_TEX.WATER, paintCelWater);
  fillCell(img, CEL_TEX.BRIDGE_WOOD, (u, v) => paintWoodPlanks(u, v, false));
  fillCell(img, CEL_TEX.BRIDGE_BROKEN, (u, v) => paintWoodPlanks(u, v, true));
  fillCell(img, CEL_TEX.STONE_FLOOR, paintStoneFloor);
  fillCell(img, CEL_TEX.STONE_WALL, paintStoneWall);
  fillCell(img, CEL_TEX.CLIFF_ROCK, paintCliffRock);
  fillCell(img, CEL_TEX.TREE_BARK, paintTreeBark);
  fillCell(img, CEL_TEX.FOLIAGE_LEAF, (u, v) => paintFoliage(u, v, false));
  fillCell(img, CEL_TEX.FOLIAGE_PINE, (u, v) => paintFoliage(u, v, true));
  fillCell(img, CEL_TEX.SAND, paintSand);
  fillCell(img, CEL_TEX.LAVA, paintLava);
  fillCell(img, CEL_TEX.ICE_FLOOR, (u, v) => paintIce(u, v, false));
  fillCell(img, CEL_TEX.ICE_WALL, (u, v) => paintIce(u, v, true));
  fillCell(img, CEL_TEX.OBSIDIAN_FLOOR, (u, v) => paintObsidian(u, v, false));
  fillCell(img, CEL_TEX.OBSIDIAN_WALL, (u, v) => paintObsidian(u, v, true));
  fillCell(img, CEL_TEX.BRASS_FLOOR, paintBrass);
  fillCell(img, CEL_TEX.CLOUD_FLOOR, paintCloud);
  fillCell(img, CEL_TEX.STAR_TILE, paintStarTile);
  fillCell(img, CEL_TEX.MOSSY_GATE, (u, v) => {
    let c = paintStoneWall(u, v);
    const moss = fbm(u, v, 4, 2, 331);
    if (moss > 0.56) c = mixRgb(c, [72, 182, 62], 0.72);
    return c;
  });
  fillCell(img, CEL_TEX.SHRINE_STONE, (u, v) => {
    let c = paintDragonStone(u, v);
    const ring = Math.abs(Math.hypot(u - 0.5, v - 0.5) - 0.28);
    if (ring < 0.032) c = [96, 224, 255];
    return c;
  });
  fillCell(img, CEL_TEX.CRYSTAL, (u, v) => {
    const f = celQuant(Math.abs(Math.sin((u * 4 - v * 2) * Math.PI)), 3, 0.14);
    return mixRgb([72, 206, 255], [228, 250, 255], f);
  });
  fillCell(img, CEL_TEX.MARBLE_COLUMN, (u, v) => {
    const flute = celQuant(Math.sin(u * Math.PI * 10) * 0.5 + 0.5, 3, 0.18);
    return mixRgb([196, 204, 214], [246, 248, 252], flute);
  });
  fillCell(img, CEL_TEX.CHEST_WOOD, (u, v) => {
    let c = paintWoodPlanks(u, v, false);
    const band = Math.abs(u - 0.18) < 0.06 || Math.abs(u - 0.82) < 0.06;
    if (band) c = [244, 198, 72];
    return c;
  });
  fillCell(img, CEL_TEX.CORAL, (u, v) => {
    const f = celQuant(fbm(u, v, 5, 2, 353), 3, 0.16);
    return mixRgb([242, 92, 128], [255, 174, 152], f);
  });
  fillCell(img, CEL_TEX.GEAR_METAL, (u, v) => {
    const f = celQuant(fbm(u, v, 4, 2, 359), 3, 0.18);
    return mixRgb([144, 118, 78], [224, 186, 112], f);
  });
  fillCell(img, CEL_TEX.FLAME, (u, v) => {
    const t = celQuant(1 - v, 3, 0.16);
    return mixRgb([255, 108, 24], [255, 248, 162], t);
  });
  fillCell(img, CEL_TEX.PORTAL_VORTEX, (u, v) => {
    const dx = u - 0.5, dy = v - 0.5;
    const r = Math.hypot(dx, dy);
    const a = Math.atan2(dy, dx);
    const sw = celQuant(Math.sin(r * 18 - a * 3) * 0.5 + 0.5, 3, 0.16);
    return mixRgb([84, 52, 212], [112, 242, 255], sw);
  });
  fillCell(img, CEL_TEX.BUSH_LEAF, (u, v) => paintFoliage(u, v, false));
  fillCell(img, CEL_TEX.WATERFALL, paintWaterfall);
  fillCell(img, CEL_TEX.DRAGON_STONE, paintDragonStone);
  fillCell(img, CEL_TEX.ASTRAL_SEA, (u, v) => {
    // Seamless borderless deep indigo & amethyst nebula with twinkling gold/cyan starlight
    const neb = celQuant(fbm(u, v, 3, 3, 373), 3, 0.24);
    let c = mixRgb([18, 20, 62], [68, 44, 146], neb);
    const swirl = spiralWave(u, v, 0.42, 0.48, 0.30, 1.4);
    if (swirl > 0.25) c = mixRgb(c, [134, 108, 242], 0.55);
    const star = periodicNoise(u, v, 12, 389);
    if (star > 0.90) c = [255, 244, 178];
    else if (star > 0.86) c = [148, 224, 255];
    return c;
  });

  ctx.putImageData(img, 0, 0);
  cachedAtlas = canvas;
  return canvas;
}
