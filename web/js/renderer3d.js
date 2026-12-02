// Zero-dependency 32-Bit (PS1/GBA Isometric 2.5D) & 64-Bit (Nintendo 64 Canvas 2D Fallback) Renderers

import { t } from './i18n.js?v=20261201b';

const ISO_HW = 30;
const ISO_HH = 15;
const ISO_ELEV_PX = 16;
const ISO_MODEL_Z_SCALE = 1.85; // 1.0 model unit ~= 29.6px vertically (isotropic with 30x15 diamond)

const TILE_PALETTE = {
  grass: { top: '#57bd38', top2: '#43a047', left: '#6d4c3d', right: '#4a3228', turfL: '#3d9932', turfR: '#276e24' },
  grass_flower: { top: '#63c644', top2: '#4caf50', left: '#6d4c3d', right: '#4a3228', turfL: '#3d9932', turfR: '#276e24' },
  flower_bed: { top: '#63c644', top2: '#43a047', left: '#6d4c3d', right: '#4a3228', turfL: '#3d9932', turfR: '#276e24' },
  dirt_path: { top: '#cfa270', top2: '#b88652', left: '#855836', right: '#5e3c23', turfL: '#a67448', turfR: '#7d522d' },
  water: { top: '#22c5f7', top2: '#0ea5e9', left: '#0284c7', right: '#0369a1' },
  bridge_wood: { top: '#d4a373', top2: '#bc8a5f', left: '#9c6644', right: '#6f4528' },
  bridge_broken: { top: '#8d5b4c', top2: '#6f4539', left: '#5d3a2f', right: '#3e251d' },
  stone_floor: { top: '#9aa5b8', top2: '#7c899e', left: '#64748b', right: '#475569' },
  stone_wall: { top: '#7c899e', top2: '#64748b', left: '#475569', right: '#293548' },
  tree: { top: '#2d6a4f', left: '#1b4332', right: '#0f291e' },
  pine_tree: { top: '#22c55e', left: '#15803d', right: '#14532d' },
  bush: { top: '#40916c', left: '#2d6a4f', right: '#1b4332' },
  campfire: { top: '#fb923c', left: '#ea580c', right: '#9a3412' },
  anvil: { top: '#94a3b8', left: '#64748b', right: '#334155' },
  statue: { top: '#cbd5e1', left: '#94a3b8', right: '#475569' },
  mossy_gate_closed: { top: '#dc2626', left: '#991b1b', right: '#7f1d1d' },
  mossy_gate_open: { top: '#65a30d', left: '#4d7c0f', right: '#365314' },
  chest_closed: { top: '#facc15', left: '#ca8a04', right: '#854d0e' },
  chest_open: { top: '#a8a29e', left: '#78716c', right: '#44403c' },
  vault_shrine: { top: '#f43f5e', left: '#be123c', right: '#881337' },
  torch: { top: '#fde047', left: '#f97316', right: '#c2410c' },
  portal: { top: '#38bdf8', left: '#6366f1', right: '#4338ca' },
  lava: { top: '#fb923c', top2: '#ef4444', left: '#b91c1c', right: '#7f1d1d' },
  ice_floor: { top: '#e0f2fe', top2: '#bae6fd', left: '#7dd3fc', right: '#0284c7' },
  ice_wall: { top: '#f0f9ff', left: '#38bdf8', right: '#0284c7' },
  sand: { top: '#fde68a', top2: '#fcd34d', left: '#d97706', right: '#92400e' },
  coral: { top: '#fb7185', left: '#2dd4bf', right: '#0f766e' },
  obsidian_floor: { top: '#363254', top2: '#272340', left: '#1e1b33', right: '#110f20' },
  obsidian_wall: { top: '#6d28d9', left: '#3b0764', right: '#1e1b4b' },
  brass_floor: { top: '#e09128', top2: '#c27416', left: '#92400e', right: '#6b2c0a' },
  gear_prop: { top: '#fde047', left: '#d97706', right: '#78350f' },
  cloud_floor: { top: '#f8fafc', top2: '#e0f2fe', left: '#bae6fd', right: '#7dd3fc' },
  star_tile: { top: '#24205c', top2: '#181542', left: '#121033', right: '#09071e' },
  crystal_pillar: { top: '#e879f9', left: '#38bdf8', right: '#6d28d9' },
  column: { top: '#f8fafc', left: '#cbd5e1', right: '#64748b' },
};

const SKIN_COLORS = {
  ivory: { L: '#fff2e2', M: '#f6d6b8', D: '#d6a887', C: '#f2a8a0' },
  peach: { L: '#ffe5cc', M: '#f1be98', D: '#ce8f6b', C: '#e88f84' },
  olive: { L: '#ebd2a8', M: '#cfa978', D: '#a37b4e', C: '#c88a6b' },
  warm_tan: { L: '#e6b98a', M: '#c98f5d', D: '#9b653b', C: '#c4785b' },
  bronze: { L: '#c98e62', M: '#a5673f', D: '#7a4525', C: '#9e5b45' },
  deep_brown: { L: '#9c6442', M: '#75442a', D: '#4e2b19', C: '#7a3e32' },
};

const TUNIC_COLORS = {
  emerald: { L: '#4ade80', M: '#248f55', D: '#145c36', T: '#a7f3d0' },
  crimson: { L: '#f87171', M: '#c42e2e', D: '#7f1d1d', T: '#fde68a' },
  navy: { L: '#60a5fa', M: '#244b8a', D: '#172c59', T: '#cbd5e1' },
  amber: { L: '#fcd34d', M: '#d97706', D: '#92400e', T: '#fef3c7' },
  violet: { L: '#c084fc', M: '#7c3aed', D: '#4c1d95', T: '#e9d5ff' },
  slate: { L: '#94a3b8', M: '#475569', D: '#293548', T: '#e2e8f0' },
};

const HAIR_COLORS = {
  H: '#e2a45b',
  L: '#c67d3b',
  M: '#8e4f22',
  D: '#5c3014',
};

const LEATHER_COLORS = {
  L: '#a66a3e',
  M: '#7a4826',
  D: '#4d2b15',
  G: '#facc15',
};

const DRAGON_PALETTES = {
  emberwing: { body: '#dc2626', light: '#f87171', belly: '#fbbf24', wing: '#f59e0b', horn: '#fef3c7' },
  pebble: { body: '#a16207', light: '#ca8a04', belly: '#fde68a', wing: '#d97706', horn: '#e2e8f0' },
  glacier: { body: '#0284c7', light: '#38bdf8', belly: '#e0f2fe', wing: '#c084fc', horn: '#f8fafc' },
  bramble: { body: '#15803d', light: '#22c55e', belly: '#d9f99d', wing: '#84cc16', horn: '#f59e0b' },
  spark: { body: '#ca8a04', light: '#facc15', belly: '#fef9c3', wing: '#38bdf8', horn: '#ffffff' },
  mire: { body: '#0f766e', light: '#14b8a6', belly: '#99f6e4', wing: '#a3e635', horn: '#fde047' },
  gale: { body: '#0d9488', light: '#2dd4bf', belly: '#fef08a', wing: '#e2e8f0', horn: '#fde047' },
  nova: { body: '#475bd6', light: '#818cf8', belly: '#fde07a', wing: '#f07529', horn: '#fae670' },
};

const DIR_TO_YAW = {
  right: 0,
  down: Math.PI / 2,
  left: Math.PI,
  up: -Math.PI / 2,
};

// Per-actor smooth orientation & camera elevation state (avoids mutating save/actor fields)
const _actorYawState = new WeakMap();
const _isoTileCache = new Map();
const _shadeCache = new Map();
const _starsCache = new Map();

function tileHash(x, y) {
  let h = ((x * 73856093) ^ (y * 19349663)) >>> 0;
  h = ((h ^ (h >>> 13)) * 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function shadeHex(hex, factor) {
  if (!hex || hex[0] !== '#' || (hex.length !== 7 && hex.length !== 4)) return hex;
  const fKey = Math.round(factor * 40);
  const key = `${hex}:${fKey}`;
  if (_shadeCache.has(key)) return _shadeCache.get(key);

  const norm =
    hex.length === 4
      ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`
      : hex;
  let r = parseInt(norm.slice(1, 3), 16);
  let g = parseInt(norm.slice(3, 5), 16);
  let b = parseInt(norm.slice(5, 7), 16);

  if (factor >= 1) {
    const t = Math.min(0.65, factor - 1);
    r = Math.round(r + (255 - r) * t);
    g = Math.round(g + (250 - g) * t);
    b = Math.round(b + (235 - b) * t * 0.85);
  } else {
    const t = Math.max(0, Math.min(0.85, 1 - factor));
    // Cool slate shadow shift
    r = Math.round(r * (1 - t) + 18 * t);
    g = Math.round(g * (1 - t) + 24 * t);
    b = Math.round(b * (1 - t) + 46 * t);
  }

  const out = `rgb(${Math.max(0, Math.min(255, r))},${Math.max(0, Math.min(255, g))},${Math.max(0, Math.min(255, b))})`;
  if (_shadeCache.size > 4096) _shadeCache.clear();
  _shadeCache.set(key, out);
  return out;
}

export function getTileElevation(map, x, y, groundTile) {
  const elevLayer = map?.layers?.elevation;
  if (elevLayer && elevLayer[y] && typeof elevLayer[y][x] === 'number') {
    return elevLayer[y][x];
  }
  if (groundTile === 'water' || groundTile === 'lava') return 0;
  return 1;
}

function getEffectiveTile(map, dynamicOverrides, x, y) {
  const ov = dynamicOverrides.get(`${x},${y}`);
  let groundTile = map.layers.ground[y][x];
  if (ov && ov.layer === 'ground') groundTile = ov.tile;
  let decorTile = map.layers.decor[y][x];
  if (ov && ov.layer === 'decor') decorTile = ov.tile;
  return { groundTile, decorTile };
}

function getTargetYaw(actor) {
  if (actor && (actor.moveX || actor.moveY) && Math.hypot(actor.moveX, actor.moveY) > 0.05) {
    return Math.atan2(actor.moveY, actor.moveX);
  }
  return DIR_TO_YAW[actor?.dir] ?? Math.PI / 2;
}

function getSmoothedYaw(actor, time) {
  const target = getTargetYaw(actor);
  if (!actor || typeof actor !== 'object' || typeof time !== 'number') return target;
  let st = _actorYawState.get(actor);
  if (!st || time < st.time || time - st.time > 0.5) {
    st = { yaw: target, time };
    _actorYawState.set(actor, st);
    return target;
  }
  const dt = Math.min(0.1, Math.max(0, time - st.time));
  let diff = ((target - st.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  const blend = 1 - Math.exp(-16 * dt);
  st.yaw += diff * blend;
  st.time = time;
  return st.yaw;
}

function getSmoothedIsoCamElev(engine, rawHeroElev) {
  const cam = engine._cam3d;
  const t = typeof engine.time === 'number' ? engine.time : 0;
  if (
    !cam ||
    cam.eraKey !== '32bit' ||
    cam.mapId !== engine.map?.id ||
    Math.abs(cam.heroElev - rawHeroElev) > 2.5 ||
    t < cam.time ||
    t - cam.time > 0.5
  ) {
    return rawHeroElev;
  }
  const dt = Math.min(0.1, Math.max(0, t - cam.time));
  const lerp = 1 - Math.exp(-11 * dt);
  return cam.heroElev + (rawHeroElev - cam.heroElev) * lerp;
}

// ==================== PROJECTION & CLICK HIT-TESTING ====================

function getEngineGroundTile(engine, x, y, dynamicOverrides = null, fallback = 'grass') {
  const map = engine?.map;
  if (!map) return fallback;
  const ov = dynamicOverrides ? dynamicOverrides.get(`${x},${y}`) : null;
  if (ov && ov.layer === 'ground') return ov.tile;
  if (!dynamicOverrides && typeof engine.getDynamicStateMap === 'function' && typeof engine.getEffectiveGroundTile === 'function') {
    return engine.getEffectiveGroundTile(x, y, engine.getDynamicStateMap()) || fallback;
  }
  return map.layers?.ground?.[y]?.[x] || fallback;
}

export function createIso32Projection(engine, dynamicOverrides = null) {
  const { map, hero, canvas } = engine;
  const W = canvas.width;
  const H = canvas.height;
  const hx = Math.min(map.width - 1, Math.max(0, Math.floor(hero.x)));
  const hy = Math.min(map.height - 1, Math.max(0, Math.floor(hero.y)));
  const heroGround = getEngineGroundTile(engine, hx, hy, dynamicOverrides, 'grass');
  const rawHeroElev = getTileElevation(map, hx, hy, heroGround);
  const heroElev =
    engine._cam3d && engine._cam3d.eraKey === '32bit' && engine._cam3d.mapId === map.id
      ? engine._cam3d.heroElev
      : rawHeroElev;

  const project = (wx, wy, wz = 1) => {
    const dx = wx - hero.x;
    const dy = wy - hero.y;
    const dz = wz - heroElev;
    return {
      x: W * 0.5 + (dx - dy) * ISO_HW,
      y: H * 0.54 + (dx + dy) * ISO_HH - dz * ISO_ELEV_PX,
    };
  };

  const unproject = (sx, sy, wz = heroElev) => {
    const u = (sx - W * 0.5) / ISO_HW;
    const v = (sy + (wz - heroElev) * ISO_ELEV_PX - H * 0.54) / ISO_HH;
    const dx = (u + v) * 0.5;
    const dy = (v - u) * 0.5;
    return { wx: hero.x + dx, wy: hero.y + dy };
  };

  return {
    project,
    unproject,
    heroElev,
    rawHeroElev,
    HW: ISO_HW,
    HH: ISO_HH,
    ELEV_PX: ISO_ELEV_PX,
    W,
    H,
  };
}

export function createN64Projection(engine, dynamicOverrides = null) {
  const { map, hero, canvas } = engine;
  const W = canvas.width;
  const H = canvas.height;
  const horizonY = H * 0.36;
  const hx = Math.min(map.width - 1, Math.max(0, Math.floor(hero.x)));
  const hy = Math.min(map.height - 1, Math.max(0, Math.floor(hero.y)));
  const heroGround = getEngineGroundTile(engine, hx, hy, dynamicOverrides, 'grass');
  const heroElev = getTileElevation(map, hx, hy, heroGround) * 0.75;

  const camX = hero.x;
  const camY = hero.y + 7.2;
  const camZ = heroElev + 5.6;
  const pitch = 0.44;
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const focal = H * 0.92;
  const syBase = horizonY + H * 0.14;

  const project = (wx, wy, wz) => {
    const dx = wx - camX;
    const dzForward = camY - wy;
    const dyUp = wz - camZ;
    const rz = dzForward * cosP - dyUp * sinP;
    const ry = dzForward * sinP + dyUp * cosP;
    if (rz <= 0.6) return null;
    const scale = focal / rz;
    return {
      sx: W * 0.5 + dx * scale,
      sy: syBase - ry * scale,
      scale,
      depth: rz,
    };
  };

  const unproject = (sx, sy, wz = heroElev) => {
    const dyUp = wz - camZ;
    const nx = (sx - W * 0.5) / focal;
    const ny = (syBase - sy) / focal;
    const denom = sinP - ny * cosP;
    if (Math.abs(denom) < 1e-4) return null;
    const dzForward = (-dyUp * (cosP + ny * sinP)) / denom;
    const rz = dzForward * cosP - dyUp * sinP;
    if (rz <= 0.6) return null;
    return {
      wx: camX + nx * rz,
      wy: camY - dzForward,
    };
  };

  return { project, unproject, heroElev, horizonY, camX, camY, camZ, focal, W, H };
}

function getEntityScreenHitbox(ent, screenScale) {
  // Returns { cyOffset, rx, ry } centered over the visual sprite/prop
  switch (ent.type) {
    case 'vault':
      return { cyOffset: 30 * screenScale, rx: 32 * screenScale, ry: 34 * screenScale };
    case 'npc':
      return { cyOffset: 24 * screenScale, rx: 22 * screenScale, ry: 28 * screenScale };
    case 'trial':
    case 'bonus_trial':
    case 'skill_rune':
      return { cyOffset: 22 * screenScale, rx: 26 * screenScale, ry: 32 * screenScale };
    case 'portal':
      return { cyOffset: 20 * screenScale, rx: 24 * screenScale, ry: 28 * screenScale };
    case 'chest':
    case 'workshop':
    case 'easter_egg':
    default:
      return { cyOffset: 12 * screenScale, rx: 22 * screenScale, ry: 22 * screenScale };
  }
}

export function pickEntityAtScreenPoint(engine, cx, cy) {
  const { map, eraKey } = engine;
  if (!map || !Array.isArray(map.entities) || map.entities.length === 0) return null;

  const dyn = typeof engine.getDynamicStateMap === 'function' ? engine.getDynamicStateMap() : null;
  const is64 = eraKey === '64bit';
  const proj = is64 ? createN64Projection(engine, dyn) : createIso32Projection(engine, dyn);
  const elevScale = is64 ? 0.75 : 1;

  // 1. Direct visual screen-space hit-test (handles tall 3D models & floating markers)
  let bestHit = null;
  let bestHitScore = Infinity;

  for (const ent of map.entities) {
    const g = getEngineGroundTile(engine, ent.x, ent.y, dyn, 'stone_floor');
    const elev = getTileElevation(map, ent.x, ent.y, g) * elevScale;
    const p = proj.project(ent.x + 0.5, ent.y + 0.5, elev);
    if (!p) continue;
    const sx = is64 ? p.sx : p.x;
    const sy = is64 ? p.sy : p.y;
    const screenScale = is64 ? p.scale / 48 : 1;
    const hb = getEntityScreenHitbox(ent, screenScale);
    const nx = (cx - sx) / Math.max(10, hb.rx);
    const ny = (cy - (sy - hb.cyOffset)) / Math.max(10, hb.ry);
    const ellip = nx * nx + ny * ny;
    if (ellip <= 1.05) {
      // Prefer closer depth if overlapping, then closer to visual center
      const depthBias = is64 ? p.depth * 0.02 : -(ent.x + ent.y) * 0.015;
      const score = ellip + depthBias;
      if (score < bestHitScore) {
        bestHitScore = score;
        bestHit = ent;
      }
    }
  }
  if (bestHit) return bestHit;

  // 2. Fallback: unproject click onto each entity's elevation plane (tile proximity < 1.3)
  let bestFallback = null;
  let bestDist = 1.3;
  for (const ent of map.entities) {
    const g = getEngineGroundTile(engine, ent.x, ent.y, dyn, 'stone_floor');
    const elev = getTileElevation(map, ent.x, ent.y, g) * elevScale;
    const w = proj.unproject(cx, cy, elev);
    if (!w) continue;
    const d = Math.hypot(ent.x + 0.5 - w.wx, ent.y + 0.5 - w.wy);
    if (d < bestDist) {
      bestDist = d;
      bestFallback = ent;
    }
  }
  return bestFallback;
}

// ==================== SHARED 3D LOW-POLY MESH ENGINE ====================

const LIGHT_DIR = (() => {
  const lx = -0.42;
  const ly = -0.58;
  const lz = 0.70;
  const inv = 1 / Math.hypot(lx, ly, lz);
  return [lx * inv, ly * inv, lz * inv];
})();

function rotateLocalVec(x, y, z, rx = 0, ry = 0, rz = 0) {
  let vx = x;
  let vy = y;
  let vz = z;
  if (rx) {
    const c = Math.cos(rx);
    const s = Math.sin(rx);
    const ny = vy * c - vz * s;
    const nz = vy * s + vz * c;
    vy = ny;
    vz = nz;
  }
  if (ry) {
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    const nx = vx * c + vz * s;
    const nz = -vx * s + vz * c;
    vx = nx;
    vz = nz;
  }
  if (rz) {
    const c = Math.cos(rz);
    const s = Math.sin(rz);
    const nx = vx * c - vy * s;
    const ny = vx * s + vy * c;
    vx = nx;
    vy = ny;
  }
  return [vx, vy, vz];
}

/**
 * Creates a right-handed 3D local->world mesh builder around (anchorX, anchorY, anchorZ) facing `yaw`.
 * Local axes:
 *   +lx = character left (viewer's right when facing South/+Y)
 *   +ly = character forward (direction of `yaw`)
 *   +lz = up
 */
function createMeshBuilder(anchorX, anchorY, anchorZ, yaw, xyScale = 1, zScale = 1) {
  const fx = Math.cos(yaw);
  const fy = Math.sin(yaw);
  const lxAxisX = Math.sin(yaw);
  const lxAxisY = -Math.cos(yaw);

  const faces = [];

  const toWorld = (lx, ly, lz) => [
    anchorX + (lx * lxAxisX + ly * fx) * xyScale,
    anchorY + (lx * lxAxisY + ly * fy) * xyScale,
    anchorZ + lz * zScale,
  ];

  const normalToWorld = (nx, ny, nz) => {
    const wx = nx * lxAxisX + ny * fx;
    const wy = nx * lxAxisY + ny * fy;
    const wz = nz;
    const inv = 1 / (Math.hypot(wx, wy, wz) || 1);
    return [wx * inv, wy * inv, wz * inv];
  };

  const shadeNormal = (baseColor, wn, litScale = 1) => {
    const ndotl = wn[0] * LIGHT_DIR[0] + wn[1] * LIGHT_DIR[1] + wn[2] * LIGHT_DIR[2];
    const factor = (0.78 + ndotl * 0.36) * litScale;
    return shadeHex(baseColor, factor);
  };

  const addRawQuad = (localPts, color, opts = {}) => {
    const wPts = localPts.map(([px, py, pz]) => toWorld(px, py, pz));
    // Compute geometric normal in local coords if not supplied
    let ln = opts.localNormal;
    if (!ln) {
      const ax = localPts[1][0] - localPts[0][0];
      const ay = localPts[1][1] - localPts[0][1];
      const az = localPts[1][2] - localPts[0][2];
      const bx = localPts[2][0] - localPts[0][0];
      const by = localPts[2][1] - localPts[0][1];
      const bz = localPts[2][2] - localPts[0][2];
      ln = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
    }
    const wn = normalToWorld(ln[0], ln[1], ln[2]);
    const litColor = opts.unlit ? color : shadeNormal(color, wn, opts.litScale ?? 1);
    faces.push({
      wPts,
      color: litColor,
      stroke: opts.stroke === undefined ? 'rgba(15, 23, 42, 0.14)' : opts.stroke,
      lineWidth: opts.lineWidth ?? 0.55,
      doubleSided: Boolean(opts.doubleSided),
      bias: opts.bias ?? 0,
    });
  };

  const addTaperedBox = (cx, cy, cz, bx, by, tx, ty, h, colorOrMap, opts = {}) => {
    const hbx = bx * 0.5;
    const hby = by * 0.5;
    const htx = tx * 0.5;
    const hty = ty * 0.5;
    const hz = h * 0.5;
    const rx = opts.rotX || 0;
    const ry = opts.rotY || 0;
    const rz = opts.rotZ || 0;
    const pivX = opts.pivotX ?? cx;
    const pivY = opts.pivotY ?? cy;
    const pivZ = opts.pivotZ ?? cz;

    const xform = (lx, ly, lz) => {
      const [rxp, ryp, rzp] = rotateLocalVec(
        cx + lx - pivX,
        cy + ly - pivY,
        cz + lz - pivZ,
        rx,
        ry,
        rz
      );
      return [pivX + rxp, pivY + ryp, pivZ + rzp];
    };

    // 8 vertices: bottom (-hz) and top (+hz)
    const v000 = xform(-hbx, -hby, -hz);
    const v100 = xform(hbx, -hby, -hz);
    const v110 = xform(hbx, hby, -hz);
    const v010 = xform(-hbx, hby, -hz);
    const v001 = xform(-htx, -hty, hz);
    const v101 = xform(htx, -hty, hz);
    const v111 = xform(htx, hty, hz);
    const v011 = xform(-htx, hty, hz);

    const pick = (faceName) =>
      typeof colorOrMap === 'string'
        ? colorOrMap
        : colorOrMap[faceName] || colorOrMap.all || colorOrMap.side || '#94a3b8';

    const nRot = (nx, ny, nz) => rotateLocalVec(nx, ny, nz, rx, ry, rz);

    // Winding verified so front-facing quads have 2D screen cross < 0 in both iso & 64-bit:
    // Top (+z)
    if (tx > 0.001 && ty > 0.001) {
      addRawQuad([v001, v011, v111, v101], pick('top'), {
        ...opts,
        localNormal: nRot(0, 0, 1),
      });
    }
    // Bottom (-z)
    if (!opts.skipBottom && bx > 0.001 && by > 0.001) {
      addRawQuad([v000, v100, v110, v010], pick('bottom'), {
        ...opts,
        localNormal: nRot(0, 0, -1),
      });
    }
    // Front (+ly)
    addRawQuad([v010, v110, v111, v011], pick('front'), {
      ...opts,
      localNormal: nRot(0, 1, 0),
    });
    // Back (-ly)
    addRawQuad([v100, v000, v001, v101], pick('back'), {
      ...opts,
      localNormal: nRot(0, -1, 0),
    });
    // Left (+lx)
    addRawQuad([v110, v100, v101, v111], pick('left'), {
      ...opts,
      localNormal: nRot(1, 0, 0),
    });
    // Right (-lx)
    addRawQuad([v000, v010, v011, v001], pick('right'), {
      ...opts,
      localNormal: nRot(-1, 0, 0),
    });
  };

  const addBox = (cx, cy, cz, sx, sy, sz, colorOrMap, opts = {}) => {
    addTaperedBox(cx, cy, cz, sx, sy, sx, sy, sz, colorOrMap, opts);
  };

  // Sculpted N-sided low-poly prism / tapered cylinder (replaces boxy cubes with faceted PS1 shapes)
  const addPrism = (cx, cy, cz, rxBot, ryBot, rxTop, ryTop, h, sides, colorOrMap, opts = {}) => {
    const n = Math.max(5, sides | 0);
    const hz = h * 0.5;
    const rx = opts.rotX || 0;
    const ry = opts.rotY || 0;
    const rz = opts.rotZ || 0;
    const pivX = opts.pivotX ?? cx;
    const pivY = opts.pivotY ?? cy;
    const pivZ = opts.pivotZ ?? cz;
    const phase = opts.phase ?? Math.PI / n;

    const xform = (lx, ly, lz) => {
      const [rxp, ryp, rzp] = rotateLocalVec(cx + lx - pivX, cy + ly - pivY, cz + lz - pivZ, rx, ry, rz);
      return [pivX + rxp, pivY + ryp, pivZ + rzp];
    };

    const bot = [];
    const top = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + phase;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      bot.push(xform(ca * rxBot, sa * ryBot, -hz));
      top.push(xform(ca * rxTop, sa * ryTop, hz));
    }

    const pick = (faceName) =>
      typeof colorOrMap === 'string'
        ? colorOrMap
        : colorOrMap[faceName] || colorOrMap.all || colorOrMap.side || '#94a3b8';

    const nRot = (nx, ny, nz) => rotateLocalVec(nx, ny, nz, rx, ry, rz);

    // Side facets (verified winding: bot[next] -> bot[i] -> top[i] -> top[next] gives cross < 0)
    const slopeZ = (rxBot - rxTop) / (h || 1);
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      const midA = ((i + 0.5) / n) * Math.PI * 2 + phase;
      const mx = Math.cos(midA);
      const my = Math.sin(midA);
      const faceCol = my > 0.45 ? pick('front') : my < -0.45 ? pick('back') : mx >= 0 ? pick('left') : pick('right');
      addRawQuad([bot[next], bot[i], top[i], top[next]], faceCol, {
        ...opts,
        localNormal: nRot(mx, my, slopeZ * 0.5),
      });
    }

    // Top cap (decreasing i gives cross < 0)
    if (!opts.skipTop && rxTop > 0.005 && ryTop > 0.005) {
      const topCap = [];
      for (let i = n - 1; i >= 0; i--) topCap.push(top[i]);
      addRawQuad(topCap, pick('top'), { ...opts, localNormal: nRot(0, 0, 1) });
    }
    // Bottom cap
    if (!opts.skipBottom && rxBot > 0.005 && ryBot > 0.005) {
      addRawQuad(bot, pick('bottom'), { ...opts, localNormal: nRot(0, 0, -1) });
    }
  };

  // 3-tier sculpted faceted low-poly head (tapered jaw/chin -> rounded cheeks -> beveled crown)
  const addSculptedHead = (cx, cy, cz, rx, ry, h, colorOrMap, opts = {}) => {
    const chinH = h * 0.28;
    const midH = h * 0.48;
    const crownH = h * 0.24;
    const softOpts = { stroke: 'rgba(15, 23, 42, 0.22)', lineWidth: 0.55, ...opts };
    // Lower jaw tapering gently to chin
    addPrism(cx, cy, cz - h * 0.36, rx * 0.72, ry * 0.72, rx, ry, chinH, 8, colorOrMap, {
      ...softOpts,
      skipTop: true,
    });
    // Cheek / eye band
    addPrism(cx, cy, cz + h * 0.02, rx, ry, rx * 0.96, ry * 0.96, midH, 8, colorOrMap, {
      ...softOpts,
      skipTop: true,
      skipBottom: true,
    });
    // Rounded beveled forehead/crown
    addPrism(cx, cy, cz + h * 0.38, rx * 0.96, ry * 0.96, rx * 0.68, ry * 0.68, crownH, 8, colorOrMap, {
      ...softOpts,
      skipBottom: true,
    });
  };

  // Swept sculpted 2-panel bat-wing for Pip & Dragons (replaces rectangular wing blocks!)
  const addBatWing = (ax, ay, az, sideSign, span, chord, color, opts = {}) => {
    const rx = opts.rotX || 0;
    const ry = opts.rotY || 0;
    const rz = opts.rotZ || 0;
    const xform = (lx, ly, lz) => {
      const [rxp, ryp, rzp] = rotateLocalVec(lx, ly, lz, rx, ry, rz);
      return [ax + rxp, ay + ryp, az + rzp];
    };
    // Inner wing triangle/quad: root -> elbow -> inner tip -> trailing root
    const pRoot = xform(0, 0, 0);
    const pElbow = xform(sideSign * span * 0.55, -chord * 0.15, chord * 0.32);
    const pMidTrail = xform(sideSign * span * 0.45, -chord * 0.55, -chord * 0.28);
    const pRootTrail = xform(0, -chord * 0.42, -chord * 0.22);
    // Outer wing swept tip
    const pTip = xform(sideSign * span * 1.15, -chord * 0.32, chord * 0.18);
    const pOuterTrail = xform(sideSign * span * 0.82, -chord * 0.62, -chord * 0.18);

    addRawQuad([pRoot, pElbow, pMidTrail, pRootTrail], color, {
      doubleSided: true,
      localNormal: [0, 0.4, 0.9],
      ...opts,
    });
    addRawQuad([pElbow, pTip, pOuterTrail, pMidTrail], shadeHex(color, 1.08), {
      doubleSided: true,
      localNormal: [0, 0.3, 0.95],
      ...opts,
    });
  };

  const addDecal = (cx, cy, cz, w, h, faceDir, color, opts = {}) => {
    const hw = w * 0.5;
    const hh = h * 0.5;
    const rx = opts.rotX || 0;
    const ry = opts.rotY || 0;
    const rz = opts.rotZ || 0;
    const pivX = opts.pivotX ?? cx;
    const pivY = opts.pivotY ?? cy;
    const pivZ = opts.pivotZ ?? cz;

    let pts;
    let ln;
    if (faceDir === 'front') {
      pts = [
        [-hw, 0, -hh],
        [hw, 0, -hh],
        [hw, 0, hh],
        [-hw, 0, hh],
      ];
      ln = [0, 1, 0];
    } else if (faceDir === 'left') {
      pts = [
        [0, hw, -hh],
        [0, -hw, -hh],
        [0, -hw, hh],
        [0, hw, hh],
      ];
      ln = [1, 0, 0];
    } else if (faceDir === 'right') {
      pts = [
        [0, -hw, -hh],
        [0, hw, -hh],
        [0, hw, hh],
        [0, -hw, hh],
      ];
      ln = [-1, 0, 0];
    } else {
      pts = [
        [hw, 0, -hh],
        [-hw, 0, -hh],
        [-hw, 0, hh],
        [hw, 0, hh],
      ];
      ln = [0, -1, 0];
    }

    const xform = ([dx, dy, dz]) => {
      const [rxp, ryp, rzp] = rotateLocalVec(cx + dx - pivX, cy + dy - pivY, cz + dz - pivZ, rx, ry, rz);
      return [pivX + rxp, pivY + ryp, pivZ + rzp];
    };

    addRawQuad(pts.map(xform), color, {
      stroke: null,
      unlit: opts.unlit ?? true,
      bias: opts.bias ?? 0.08,
      localNormal: rotateLocalVec(ln[0], ln[1], ln[2], rx, ry, rz),
      ...opts,
    });
  };

  return { faces, addBox, addTaperedBox, addPrism, addSculptedHead, addBatWing, addQuad: addRawQuad, addDecal };
}

function renderMesh(ctx, faces, projector, defaultStroke = 'rgba(15, 23, 42, 0.14)') {
  const projected = [];
  for (const f of faces) {
    const pts = [];
    let sumCloseness = 0;
    let visible = true;
    for (const wp of f.wPts) {
      const p = projector(wp[0], wp[1], wp[2]);
      if (!p) {
        visible = false;
        break;
      }
      pts.push(p);
      sumCloseness += p.closeness;
    }
    if (!visible || pts.length < 3) continue;

    // 2D winding back-face cull (front-facing quads have signed area < 0)
    const cross =
      (pts[1].sx - pts[0].sx) * (pts[2].sy - pts[0].sy) -
      (pts[1].sy - pts[0].sy) * (pts[2].sx - pts[0].sx);
    if (!f.doubleSided && cross >= -0.001) continue;

    projected.push({
      pts,
      color: f.color,
      stroke: f.stroke !== undefined ? f.stroke : defaultStroke,
      lineWidth: f.lineWidth || 0.85,
      depthKey: sumCloseness / pts.length + (f.bias || 0),
    });
  }

  projected.sort((a, b) => a.depthKey - b.depthKey);

  for (const q of projected) {
    ctx.beginPath();
    ctx.moveTo(q.pts[0].sx, q.pts[0].sy);
    for (let i = 1; i < q.pts.length; i++) {
      ctx.lineTo(q.pts[i].sx, q.pts[i].sy);
    }
    ctx.closePath();
    ctx.fillStyle = q.color;
    ctx.fill();
    if (q.stroke) {
      ctx.strokeStyle = q.stroke;
      ctx.lineWidth = q.lineWidth;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  }
}

// ==================== 3D MODULAR HERO, PIP, NPCs & DRAGONS ====================

export function buildHeroModel(appearance = {}, anchor, yaw, walkPhase = 0, isMoving = false, time = 0, scaleOpts = {}) {
  const app = appearance || {};
  const skin = SKIN_COLORS[app.skin] || SKIN_COLORS.warm_tan;
  const tunicKey = String(app.tunic || 'emerald').replace(/^tunic_/, '');
  const tunic = TUNIC_COLORS[tunicKey] || TUNIC_COLORS.emerald;
  const hairStyle = app.hair || 'spiky';
  const hatKey = app.hat || null;
  const fullHelm = hatKey === 'hat_dragon_helm';
  const hasSwiftBoots = Boolean(app.boots && app.boots !== 'boots_default');

  const xyScale = scaleOpts.xyScale ?? 1;
  const zScale = scaleOpts.zScale ?? ISO_MODEL_Z_SCALE;
  const mb = createMeshBuilder(anchor.x, anchor.y, anchor.z, yaw, xyScale, zScale);

  const swing = isMoving ? Math.sin(walkPhase) * 0.55 : 0;
  const bounce = isMoving ? Math.abs(Math.sin(walkPhase)) * 0.04 : Math.sin(time * 2.8) * 0.012;

  // --- SCULPTED LEGS & CUFFED BOOTS ---
  const drawLeg = (sideX, legSwing) => {
    // Tapered trouser thigh/calf
    mb.addPrism(sideX, 0, 0.31 + bounce * 0.4, 0.062, 0.068, 0.072, 0.078, 0.22, 6, '#3b4252', {
      rotX: legSwing,
      pivotX: sideX,
      pivotY: 0,
      pivotZ: 0.40,
    });
    // Sculpted cuffed leather boot
    mb.addPrism(
      sideX,
      0.015,
      0.115 + bounce * 0.2,
      0.082,
      0.105,
      0.072,
      0.080,
      0.20,
      6,
      {
        top: LEATHER_COLORS.L,
        front: LEATHER_COLORS.M,
        left: LEATHER_COLORS.M,
        right: LEATHER_COLORS.D,
        back: LEATHER_COLORS.D,
        bottom: LEATHER_COLORS.D,
      },
      { rotX: legSwing, pivotX: sideX, pivotY: 0, pivotZ: 0.40 }
    );
    // Swift-Step Boots swept icy wings
    if (hasSwiftBoots) {
      const wingSign = sideX >= 0 ? 1 : -1;
      mb.addBatWing(
        sideX + wingSign * 0.08,
        -0.01,
        0.15 + bounce * 0.2,
        wingSign,
        0.13,
        0.10,
        '#7dd3fc',
        {
          rotX: legSwing - 0.25,
          rotY: wingSign * -0.15,
          rotZ: wingSign * -0.45,
        }
      );
    }
  };

  drawLeg(-0.095, swing);
  drawLeg(0.095, -swing);

  // --- SCULPTED TUNIC SKIRT, BELT & ATHLETIC CHEST ---
  // Flared octagonal tunic skirt
  mb.addPrism(0, 0, 0.45 + bounce, 0.22, 0.155, 0.175, 0.125, 0.20, 8, {
    top: tunic.M,
    front: tunic.M,
    left: tunic.L,
    right: tunic.D,
    back: tunic.D,
  });
  // Cinched leather belt & gold buckle
  mb.addPrism(0, 0, 0.55 + bounce, 0.185, 0.132, 0.185, 0.132, 0.068, 8, {
    all: LEATHER_COLORS.D,
    front: LEATHER_COLORS.M,
  });
  mb.addDecal(0, 0.138, 0.55 + bounce, 0.095, 0.06, 'front', LEATHER_COLORS.G, { bias: 0.08 });

  // Tapered broad-shouldered upper tunic
  mb.addPrism(0, 0, 0.73 + bounce, 0.175, 0.125, 0.205, 0.135, 0.30, 8, {
    top: tunic.L,
    front: tunic.M,
    left: tunic.L,
    right: tunic.D,
    back: tunic.D,
  });
  // Tunic neckline V-trim
  mb.addDecal(0, 0.132, 0.83 + bounce, 0.13, 0.085, 'front', tunic.T, { bias: 0.07 });

  // --- CLOAK (Tide-Weaver Cloak) ---
  if (app.cloak) {
    const cloakFlutter = Math.sin(time * 5.2 + walkPhase) * 0.08 + (isMoving ? 0.24 : 0.07);
    // Cloak shoulder clasp
    const cloakPalette =
      app.cloak === 'cloak_ember'
        ? { L: '#fb7185', M: '#e11d48', D: '#881337' }
        : app.cloak === 'cloak_starlight'
          ? { L: '#a78bfa', M: '#7c3aed', D: '#4c1d95' }
          : { L: '#2dd4bf', M: '#0d9488', D: '#115e59' };
    mb.addBox(0, 0.02, 0.885 + bounce, 0.41, 0.26, 0.06, {
      top: cloakPalette.L,
      front: '#facc15',
      left: cloakPalette.M,
      right: cloakPalette.D,
      back: cloakPalette.M,
    });
    // Flowing cape body
    mb.addTaperedBox(
      0,
      -0.17,
      0.56 + bounce,
      0.46,
      0.06,
      0.36,
      0.06,
      0.62,
      {
        top: cloakPalette.L,
        back: cloakPalette.M,
        front: cloakPalette.D,
        left: cloakPalette.L,
        right: cloakPalette.D,
      },
      {
        rotX: cloakFlutter,
        pivotX: 0,
        pivotY: -0.12,
        pivotZ: 0.86 + bounce,
      }
    );
  }

  // --- SCULPTED ARMS & OFFHAND SHIELD ---
  const drawArm = (sideX, armSwing, withShield) => {
    const pivZ = 0.82 + bounce;
    // Tapered sleeve
    mb.addPrism(
      sideX,
      0,
      0.77 + bounce,
      0.062,
      0.062,
      0.075,
      0.075,
      0.16,
      6,
      { top: tunic.L, front: tunic.M, left: tunic.L, right: tunic.D, back: tunic.D },
      { rotX: armSwing, pivotX: sideX, pivotY: 0, pivotZ: pivZ }
    );
    // Leather wristband
    mb.addPrism(
      sideX,
      0,
      0.66 + bounce,
      0.056,
      0.056,
      0.058,
      0.058,
      0.07,
      6,
      LEATHER_COLORS.M,
      { rotX: armSwing, pivotX: sideX, pivotY: 0, pivotZ: pivZ }
    );
    // Rounded low-poly hand
    mb.addPrism(
      sideX,
      0.015,
      0.57 + bounce,
      0.050,
      0.052,
      0.056,
      0.056,
      0.11,
      6,
      { top: skin.L, front: skin.M, left: skin.L, right: skin.D, back: skin.D },
      { rotX: armSwing, pivotX: sideX, pivotY: 0, pivotZ: pivZ }
    );

    if (withShield && app.shield) {
      const shStyle =
        app.shield === 'shield_aegis_64'
          ? { rim: '#facc15', face: '#1d4ed8', gem: '#fef08a' }
          : app.shield === 'shield_prism'
            ? { rim: '#38bdf8', face: '#8b5cf6', gem: '#f0abfc' }
            : app.shield === 'shield_coral'
              ? { rim: '#f472b6', face: '#2dd4bf', gem: '#fef08a' }
              : { rim: '#94a3b8', face: '#875329', gem: '#38bdf8' };
      const rimCol = shStyle.rim;
      const faceCol = shStyle.face;
      const gemCol = shStyle.gem;
      const sx = sideX + 0.085;
      mb.addTaperedBox(
        sx,
        0.06,
        0.64 + bounce,
        0.065,
        0.20,
        0.065,
        0.30,
        0.32,
        {
          top: rimCol,
          left: faceCol,
          right: rimCol,
          front: rimCol,
          back: rimCol,
          bottom: rimCol,
        },
        {
          rotX: armSwing * 0.7,
          rotZ: 0.18,
          pivotX: sideX,
          pivotY: 0,
          pivotZ: pivZ,
        }
      );
      mb.addDecal(sx + 0.036, 0.06, 0.65 + bounce, 0.12, 0.14, 'left', gemCol, {
        rotX: armSwing * 0.7,
        rotZ: 0.18,
        pivotX: sideX,
        pivotY: 0,
        pivotZ: pivZ,
        bias: 0.09,
      });
    }
  };

  drawArm(-0.25, -swing, false);
  drawArm(0.25, swing, true);

  // --- SCULPTED FACETED HEAD & EXPRESSIVE FACE ---
  const headZ = 1.11 + bounce;
  mb.addSculptedHead(0, 0, headZ, 0.22, 0.21, 0.43, {
    top: skin.L,
    front: skin.L,
    left: skin.M,
    right: skin.D,
    back: skin.D,
    bottom: skin.D,
  });

  // Eyes (front + subtle side-profile wrap)
  mb.addDecal(-0.088, 0.205, headZ - 0.01, 0.062, 0.09, 'front', '#1e1b2e', { bias: 0.08 });
  mb.addDecal(0.088, 0.205, headZ - 0.01, 0.062, 0.09, 'front', '#1e1b2e', { bias: 0.08 });
  mb.addDecal(-0.078, 0.208, headZ + 0.015, 0.024, 0.028, 'front', '#f8fafc', { bias: 0.10 });
  mb.addDecal(0.098, 0.208, headZ + 0.015, 0.024, 0.028, 'front', '#f8fafc', { bias: 0.10 });
  // Rosy cheeks
  mb.addDecal(-0.128, 0.20, headZ - 0.08, 0.06, 0.036, 'front', skin.C, { bias: 0.07 });
  mb.addDecal(0.128, 0.20, headZ - 0.08, 0.06, 0.036, 'front', skin.C, { bias: 0.07 });
  // Side-profile eye hints
  mb.addDecal(0.214, 0.09, headZ - 0.01, 0.052, 0.078, 'left', '#1e1b2e', { bias: 0.08 });
  mb.addDecal(-0.214, 0.09, headZ - 0.01, 0.052, 0.078, 'right', '#1e1b2e', { bias: 0.08 });

  // --- HAIR (6 distinct styles + tucked fringe for full-coverage Dragon Helm) ---
  const hairMap = {
    top: HAIR_COLORS.H,
    front: HAIR_COLORS.L,
    left: HAIR_COLORS.M,
    right: HAIR_COLORS.D,
    back: HAIR_COLORS.D,
    bottom: HAIR_COLORS.D,
  };
  if (fullHelm) {
    // Minimal tucked sideburns & nape fringe
    mb.addBox(-0.21, -0.02, headZ - 0.05, 0.05, 0.18, 0.16, hairMap);
    mb.addBox(0.21, -0.02, headZ - 0.05, 0.05, 0.18, 0.16, hairMap);
    mb.addBox(0, -0.20, headZ - 0.08, 0.34, 0.06, 0.14, hairMap);
  } else {
    // Sculpted beveled base hair crown & softly contoured nape/side locks
    const hairSoft = { stroke: 'rgba(15, 23, 42, 0.11)', lineWidth: 0.45 };
    mb.addPrism(0, -0.02, headZ + 0.18, 0.215, 0.205, 0.165, 0.155, 0.11, 8, hairMap, hairSoft);
    mb.addPrism(0, -0.06, headZ + 0.02, 0.21, 0.18, 0.21, 0.18, 0.30, 8, hairMap, {
      ...hairSoft,
      skipTop: true,
    });

    if (hairStyle === 'spiky') {
      // Rowan's signature energetic spikes!
      mb.addTaperedBox(-0.10, 0.17, headZ + 0.14, 0.13, 0.09, 0.04, 0.04, 0.13, hairMap, { ...hairSoft, rotX: 0.65 });
      mb.addTaperedBox(0.08, 0.17, headZ + 0.15, 0.14, 0.09, 0.04, 0.04, 0.14, hairMap, { ...hairSoft, rotX: 0.60, rotZ: -0.2 });
      mb.addTaperedBox(-0.11, 0.0, headZ + 0.27, 0.14, 0.14, 0.03, 0.03, 0.16, hairMap, { ...hairSoft, rotY: -0.35 });
      mb.addTaperedBox(0.10, -0.02, headZ + 0.28, 0.14, 0.14, 0.03, 0.03, 0.17, hairMap, { ...hairSoft, rotY: 0.35 });
      mb.addTaperedBox(0, -0.13, headZ + 0.26, 0.16, 0.14, 0.04, 0.04, 0.16, hairMap, { ...hairSoft, rotX: -0.45 });
    } else if (hairStyle === 'windswept') {
      // Sweeping diagonal bangs + flowing side locks
      mb.addBox(0.06, 0.18, headZ + 0.14, 0.34, 0.10, 0.11, hairMap, { rotZ: -0.22 });
      mb.addTaperedBox(0.18, 0.04, headZ + 0.25, 0.24, 0.24, 0.10, 0.10, 0.14, hairMap, { rotY: 0.45 });
      mb.addBox(-0.22, -0.10, headZ - 0.06, 0.09, 0.18, 0.24, hairMap, { rotY: -0.15 });
    } else if (hairStyle === 'curly') {
      // Fluffy volumetric curl puffs
      const puffs = [
        [-0.16, 0.10, 0.23, 0.20],
        [0.16, 0.10, 0.23, 0.20],
        [0, 0.02, 0.27, 0.24],
        [-0.22, -0.04, 0.08, 0.18],
        [0.22, -0.04, 0.08, 0.18],
        [0, -0.20, 0.16, 0.22],
      ];
      for (const [px, py, pz, sz] of puffs) {
        mb.addBox(px, py, headZ + pz, sz, sz, sz * 0.85, hairMap);
      }
    } else if (hairStyle === 'braided') {
      // Neat parted bangs + twin braided tails hanging down past shoulders
      mb.addBox(-0.11, 0.19, headZ + 0.14, 0.17, 0.07, 0.09, hairMap);
      mb.addBox(0.11, 0.19, headZ + 0.14, 0.17, 0.07, 0.09, hairMap);
      for (const bx of [-0.23, 0.23]) {
        mb.addBox(bx, 0.02, headZ - 0.10, 0.09, 0.09, 0.20, hairMap);
        mb.addBox(bx, 0.04, headZ - 0.25, 0.08, 0.08, 0.12, hairMap);
        mb.addBox(bx, 0.04, headZ - 0.32, 0.09, 0.09, 0.04, LEATHER_COLORS.G);
      }
    } else if (hairStyle === 'ponytail') {
      // Neat front bangs + prominent bobbing rear ponytail!
      mb.addBox(0, 0.18, headZ + 0.14, 0.32, 0.08, 0.09, hairMap);
      mb.addBox(0, -0.25, headZ + 0.06, 0.10, 0.08, 0.08, LEATHER_COLORS.G);
      mb.addTaperedBox(
        0,
        -0.31,
        headZ - 0.08,
        0.13,
        0.13,
        0.08,
        0.08,
        0.32,
        hairMap,
        {
          rotX: -0.35 + (isMoving ? Math.sin(walkPhase * 2) * 0.15 : 0),
          pivotX: 0,
          pivotY: -0.25,
          pivotZ: headZ + 0.06,
        }
      );
    } else {
      // cropped: clean tidy short ridge & hairline
      mb.addBox(0, 0.16, headZ + 0.15, 0.36, 0.09, 0.08, hairMap);
    }
  }

  // --- SCULPTED HEADGEAR ---
  if (hatKey === 'hat_explorer' || hatKey === 'hat_sky_captain') {
    const isSky = hatKey === 'hat_sky_captain';
    const brimMap = isSky
      ? { top: '#38bdf8', left: '#0284c7', right: '#075985', front: '#0284c7', back: '#075985', bottom: '#0c4a6e' }
      : { top: '#b57a46', left: '#875329', right: '#593316', front: '#875329', back: '#593316', bottom: '#4d2b15' };
    // Wide octagonal explorer brim + tapered crown
    mb.addPrism(0, 0, headZ + 0.20, 0.36, 0.34, 0.33, 0.31, 0.05, 8, brimMap);
    mb.addPrism(0, 0, headZ + 0.24, 0.22, 0.21, 0.215, 0.205, 0.05, 8, isSky ? '#facc15' : '#4d2b15');
    mb.addPrism(0, 0, headZ + 0.34, 0.21, 0.20, 0.15, 0.14, 0.20, 8, {
      top: brimMap.top,
      front: brimMap.front,
      left: brimMap.left,
      right: brimMap.right,
      back: brimMap.back,
    });
    mb.addTaperedBox(-0.24, -0.05, headZ + 0.36, 0.05, 0.08, 0.02, 0.04, 0.24, isSky ? '#fef08a' : '#38bdf8', {
      rotY: -0.55,
      rotX: -0.25,
    });
  } else if (hatKey === 'hat_crown_64' || hatKey === 'hat_prism_visor') {
    const isPrism = hatKey === 'hat_prism_visor';
    const crownMap = isPrism
      ? { top: '#e879f9', front: '#a855f7', left: '#a855f7', right: '#6b21a8', back: '#6b21a8', bottom: '#581c87' }
      : { top: '#fde047', front: '#facc15', left: '#eab308', right: '#ca8a04', back: '#ca8a04', bottom: '#a16207' };
    mb.addPrism(0, 0, headZ + 0.22, 0.24, 0.23, 0.23, 0.22, 0.09, 8, crownMap);
    for (let p = 0; p < 5; p++) {
      const ang = (p / 5) * Math.PI * 2;
      mb.addTaperedBox(
        Math.sin(ang) * 0.19,
        Math.cos(ang) * 0.18,
        headZ + 0.32,
        0.07,
        0.07,
        0.02,
        0.02,
        0.13,
        isPrism ? '#38bdf8' : '#fef08a'
      );
    }
    mb.addDecal(0, 0.22, headZ + 0.24, 0.08, 0.08, 'front', isPrism ? '#38bdf8' : '#ef4444', { bias: 0.09 });
  } else if (hatKey === 'hat_dragon_helm') {
    const helmMap = { top: '#ef4444', front: '#dc2626', left: '#dc2626', right: '#991b1b', back: '#991b1b', bottom: '#7f1d1d' };
    mb.addPrism(0, 0, headZ + 0.14, 0.25, 0.24, 0.20, 0.19, 0.23, 8, helmMap);
    mb.addBox(-0.21, 0.06, headZ - 0.04, 0.07, 0.24, 0.20, helmMap);
    mb.addBox(0.21, 0.06, headZ - 0.04, 0.07, 0.24, 0.20, helmMap);
    mb.addBox(0, -0.20, headZ - 0.02, 0.42, 0.09, 0.22, helmMap);
    mb.addBox(0, 0.22, headZ + 0.10, 0.09, 0.08, 0.18, '#facc15');
    for (const hSign of [-1, 1]) {
      mb.addTaperedBox(hSign * 0.27, -0.02, headZ + 0.24, 0.095, 0.095, 0.05, 0.05, 0.20, '#fef3c7', {
        rotY: hSign * 0.55,
        rotX: -0.25,
      });
      mb.addTaperedBox(hSign * 0.36, -0.08, headZ + 0.37, 0.055, 0.055, 0.02, 0.02, 0.14, '#fbbf24', {
        rotY: hSign * 0.25,
        rotX: -0.35,
      });
    }
  } else if (hatKey === 'hat_wizard_cap') {
    const wizMap = { top: '#60a5fa', front: '#2563eb', left: '#2563eb', right: '#1e3a8a', back: '#1e3a8a', bottom: '#1e3a8a' };
    mb.addPrism(0, 0, headZ + 0.20, 0.38, 0.36, 0.35, 0.33, 0.05, 8, wizMap);
    mb.addPrism(0, 0, headZ + 0.25, 0.22, 0.21, 0.21, 0.20, 0.06, 8, '#facc15');
    mb.addPrism(0, -0.02, headZ + 0.40, 0.21, 0.20, 0.10, 0.10, 0.26, 8, wizMap, { rotX: -0.18 });
    mb.addPrism(0.03, -0.10, headZ + 0.58, 0.10, 0.10, 0.02, 0.02, 0.22, 6, wizMap, {
      rotX: -0.52,
      rotY: 0.20,
    });
    mb.addDecal(0, 0.16, headZ + 0.38, 0.09, 0.09, 'front', '#facc15', { bias: 0.09 });
  }

  return mb.faces;
}

export function buildPipModel(appearance = {}, anchor, yaw, time = 0, scaleOpts = {}) {
  const xyScale = scaleOpts.xyScale ?? 1;
  const zScale = scaleOpts.zScale ?? ISO_MODEL_Z_SCALE;
  const bob = Math.sin(time * 5.8) * 0.07;
  const baseZ = 0.26 + bob;
  const mb = createMeshBuilder(anchor.x, anchor.y, anchor.z, yaw, xyScale, zScale);

  const bodyMap = { top: '#5eead4', front: '#14b8a6', left: '#2dd4bf', right: '#0f766e', back: '#0f766e', bottom: '#0f766e' };
  const wingMap = { top: '#fb923c', front: '#fb923c', left: '#ea580c', right: '#ea580c', back: '#c2410c', bottom: '#c2410c' };

  // Little dangling dragon legs
  mb.addPrism(-0.075, 0.02, baseZ - 0.09, 0.038, 0.045, 0.035, 0.04, 0.12, 6, bodyMap);
  mb.addPrism(0.075, 0.02, baseZ - 0.09, 0.038, 0.045, 0.035, 0.04, 0.12, 6, bodyMap);

  // Sculpted pear-shaped dragon torso + cream belly
  mb.addPrism(0, 0, baseZ + 0.08, 0.14, 0.14, 0.11, 0.11, 0.25, 8, bodyMap);
  mb.addDecal(0, 0.132, baseZ + 0.07, 0.14, 0.16, 'front', '#fde68a', { bias: 0.07 });

  // Optional Scarf around Pip's neck!
  if (appearance && appearance.pipScarf) {
    const scarfMap =
      appearance.pipScarf === 'pip_scarf_royal'
        ? { top: '#fde047', front: '#facc15', left: '#eab308', right: '#a16207', back: '#ca8a04' }
        : appearance.pipScarf === 'pip_scarf_sky'
          ? { top: '#7dd3fc', front: '#38bdf8', left: '#0284c7', right: '#0369a1', back: '#0284c7' }
          : { top: '#f87171', front: '#ef4444', left: '#ef4444', right: '#b91c1c', back: '#dc2626' };
    mb.addPrism(0, 0.01, baseZ + 0.20, 0.135, 0.135, 0.125, 0.125, 0.065, 8, scarfMap);
    const flutter = Math.sin(time * 8.5) * 0.22;
    mb.addTaperedBox(0.04, -0.19, baseZ + 0.16, 0.08, 0.16, 0.04, 0.08, 0.035, scarfMap, {
      rotX: -0.25 + flutter,
      rotZ: 0.2,
    });
  }

  // Sculpted faceted dragon head + tapered snout
  const headZ = baseZ + 0.34;
  mb.addSculptedHead(0, 0.02, headZ, 0.15, 0.14, 0.25, bodyMap);
  mb.addPrism(0, 0.17, headZ - 0.03, 0.095, 0.08, 0.065, 0.06, 0.13, 6, bodyMap, { rotX: Math.PI / 2 });
  // Expressive Pip eyes
  mb.addDecal(-0.075, 0.155, headZ + 0.02, 0.058, 0.072, 'front', '#1e1b2e', { bias: 0.08 });
  mb.addDecal(0.075, 0.155, headZ + 0.02, 0.058, 0.072, 'front', '#1e1b2e', { bias: 0.08 });
  mb.addDecal(-0.066, 0.158, headZ + 0.04, 0.024, 0.024, 'front', '#ffffff', { bias: 0.10 });
  mb.addDecal(0.084, 0.158, headZ + 0.04, 0.024, 0.024, 'front', '#ffffff', { bias: 0.10 });
  mb.addDecal(0.148, 0.07, headZ + 0.02, 0.052, 0.068, 'left', '#1e1b2e', { bias: 0.08 });
  mb.addDecal(-0.148, 0.07, headZ + 0.02, 0.052, 0.068, 'right', '#1e1b2e', { bias: 0.08 });

  // Coral-orange horns
  mb.addPrism(-0.085, -0.02, headZ + 0.16, 0.034, 0.034, 0.01, 0.01, 0.13, 5, wingMap, { rotX: -0.38, rotY: -0.25 });
  mb.addPrism(0.085, -0.02, headZ + 0.16, 0.034, 0.034, 0.01, 0.01, 0.13, 5, wingMap, { rotX: -0.38, rotY: 0.25 });

  // Swept flapping coral bat-wings!
  const flap = Math.sin(time * 11) * 0.55;
  for (const wSign of [-1, 1]) {
    mb.addBatWing(wSign * 0.10, -0.02, baseZ + 0.17, wSign, 0.30, 0.20, '#fb923c', {
      rotY: wSign * (-0.18 + flap),
      rotZ: wSign * -0.12,
    });
  }

  // Curled multi-segment dragon tail with coral spade tip
  const tailSway = Math.sin(time * 5.2) * 0.18;
  mb.addPrism(0, -0.19, baseZ + 0.03, 0.06, 0.06, 0.038, 0.038, 0.18, 6, bodyMap, {
    rotX: 1.25,
    rotZ: tailSway,
  });
  mb.addTaperedBox(0, -0.31, baseZ + 0.10, 0.07, 0.07, 0.02, 0.04, 0.12, wingMap, {
    rotX: -0.55,
    rotZ: tailSway * 1.4,
  });

  return mb.faces;
}

export function buildNpcModel(spriteKey, anchor, yaw, time = 0, scaleOpts = {}) {
  const xyScale = scaleOpts.xyScale ?? 1;
  const zScale = scaleOpts.zScale ?? ISO_MODEL_Z_SCALE;
  const mb = createMeshBuilder(anchor.x, anchor.y, anchor.z, yaw, xyScale, zScale);
  const idle = Math.sin(time * 2.4 + anchor.x) * 0.015;

  if (spriteKey === 'bram') {
    const skin = SKIN_COLORS.peach;
    const apron = { top: '#78350f', front: '#92400e', left: '#78350f', right: '#451a03', back: '#78350f' };
    const shirt = { top: '#fb923c', front: '#ea580c', left: '#ea580c', right: '#9a3412', back: '#9a3412' };
    mb.addPrism(-0.11, 0, 0.16, 0.08, 0.09, 0.075, 0.08, 0.32, 6, '#451a03');
    mb.addPrism(0.11, 0, 0.16, 0.08, 0.09, 0.075, 0.08, 0.32, 6, '#451a03');
    mb.addPrism(0, 0, 0.56 + idle, 0.24, 0.16, 0.22, 0.15, 0.48, 8, shirt);
    mb.addBox(0, 0.08, 0.48 + idle, 0.32, 0.18, 0.42, apron);
    mb.addPrism(-0.28, 0, 0.64 + idle, 0.07, 0.07, 0.075, 0.075, 0.30, 6, { top: shirt.top, all: skin.M });
    mb.addPrism(0.28, 0.04, 0.66 + idle, 0.07, 0.07, 0.075, 0.075, 0.30, 6, { top: shirt.top, all: skin.M });
    mb.addPrism(-0.31, 0.12, 0.55 + idle, 0.03, 0.03, 0.03, 0.03, 0.44, 6, '#78350f', { rotX: 0.35 });
    mb.addBox(-0.31, 0.22, 0.78 + idle, 0.13, 0.22, 0.13, '#94a3b8', { rotX: 0.35 });
    const hz = 0.98 + idle;
    mb.addSculptedHead(0, 0, hz, 0.21, 0.19, 0.39, { top: skin.L, front: skin.L, left: skin.M, right: skin.D, back: '#94a3b8' });
    mb.addTaperedBox(0, 0.13, hz - 0.13, 0.18, 0.12, 0.32, 0.16, 0.20, '#94a3b8');
    mb.addPrism(0, -0.02, hz + 0.16, 0.225, 0.205, 0.18, 0.17, 0.12, 8, '#92400e');
    mb.addPrism(-0.085, 0.19, hz + 0.11, 0.058, 0.058, 0.058, 0.058, 0.05, 6, '#facc15', { rotX: Math.PI / 2 });
    mb.addPrism(0.085, 0.19, hz + 0.11, 0.058, 0.058, 0.058, 0.058, 0.05, 6, '#facc15', { rotX: Math.PI / 2 });
    mb.addDecal(-0.085, 0.22, hz + 0.11, 0.065, 0.055, 'front', '#38bdf8', { bias: 0.09 });
    mb.addDecal(0.085, 0.22, hz + 0.11, 0.065, 0.055, 'front', '#38bdf8', { bias: 0.09 });
    mb.addDecal(-0.085, 0.192, hz + 0.01, 0.055, 0.065, 'front', '#1e1b2e', { bias: 0.08 });
    mb.addDecal(0.085, 0.192, hz + 0.01, 0.055, 0.065, 'front', '#1e1b2e', { bias: 0.08 });
    return mb.faces;
  }

  if (spriteKey === 'lord_null') {
    const robe = { top: '#312e81', front: '#1e1b4b', left: '#312e81', right: '#0f0d1a', back: '#0f0d1a' };
    mb.addPrism(0, 0, 0.50 + idle, 0.27, 0.19, 0.18, 0.13, 0.96, 8, robe);
    mb.addTaperedBox(0, -0.18, 0.58 + idle, 0.56, 0.06, 0.38, 0.06, 0.88, { all: '#4c1d95', back: '#e879f9' }, { rotX: 0.16 });
    mb.addSculptedHead(0, 0, 1.15 + idle, 0.18, 0.17, 0.36, '#cbd5e1');
    mb.addDecal(-0.075, 0.175, 1.14 + idle, 0.058, 0.048, 'front', '#f43f5e', { bias: 0.09 });
    mb.addDecal(0.075, 0.175, 1.14 + idle, 0.058, 0.048, 'front', '#f43f5e', { bias: 0.09 });
    mb.addPrism(0, 0, 1.44 + idle, 0.21, 0.19, 0.16, 0.14, 0.26, 8, '#1e1b4b');
    mb.addPrism(-0.18, 0, 1.56 + idle, 0.045, 0.045, 0.01, 0.01, 0.26, 5, '#e879f9', { rotY: -0.35 });
    mb.addPrism(0.18, 0, 1.56 + idle, 0.045, 0.045, 0.01, 0.01, 0.26, 5, '#e879f9', { rotY: 0.35 });
    return mb.faces;
  }

  // Elder Ada: flowing octagonal teal robe, sculpted head, silver hair bun & crystal rune staff
  const skin = SKIN_COLORS.olive;
  const robe = { top: '#2dd4bf', front: '#0d9488', left: '#14b8a6', right: '#115e59', back: '#115e59' };
  mb.addPrism(0, 0, 0.44 + idle, 0.23, 0.16, 0.17, 0.13, 0.84, 8, robe);
  mb.addDecal(0, 0.15, 0.52 + idle, 0.085, 0.54, 'front', '#facc15', { bias: 0.07 });
  mb.addPrism(-0.23, 0.04, 0.64 + idle, 0.06, 0.065, 0.065, 0.07, 0.28, 6, robe);
  mb.addPrism(0.23, 0.04, 0.64 + idle, 0.06, 0.065, 0.065, 0.07, 0.28, 6, robe);
  mb.addPrism(-0.28, 0.14, 0.60, 0.028, 0.028, 0.028, 0.028, 1.18, 6, '#78350f');
  mb.addPrism(-0.28, 0.14, 1.24, 0.068, 0.068, 0.04, 0.04, 0.13, 6, { all: '#38bdf8', top: '#e0f2fe' }, { unlit: true });
  const hz = 1.04 + idle;
  mb.addSculptedHead(0, 0, hz, 0.19, 0.18, 0.38, { top: skin.L, front: skin.L, left: skin.M, right: skin.D, back: '#e2e8f0' });
  mb.addPrism(0, -0.02, hz + 0.17, 0.205, 0.19, 0.16, 0.15, 0.11, 8, '#e2e8f0');
  mb.addPrism(0, -0.21, hz + 0.10, 0.10, 0.09, 0.08, 0.07, 0.16, 8, '#cbd5e1');
  mb.addDecal(-0.075, 0.18, hz - 0.01, 0.056, 0.068, 'front', '#1e1b2e', { bias: 0.08 });
  mb.addDecal(0.075, 0.18, hz - 0.01, 0.056, 0.068, 'front', '#1e1b2e', { bias: 0.08 });
  return mb.faces;
}

export function buildDragonModel(spriteKey, anchor, yaw, time = 0, rescued = false, scaleOpts = {}) {
  const pal = DRAGON_PALETTES[spriteKey] || DRAGON_PALETTES.emberwing;
  const xyScale = scaleOpts.xyScale ?? 1.15;
  const zScale = scaleOpts.zScale ?? ISO_MODEL_Z_SCALE * 1.12;
  const mb = createMeshBuilder(anchor.x, anchor.y, anchor.z, yaw, xyScale, zScale);
  const breathe = Math.sin(time * 3.0 + anchor.x) * 0.025;
  const wingFlap = rescued ? Math.sin(time * 5.5) * 0.28 : Math.sin(time * 2.2) * 0.08;

  const bodyMap = { top: pal.light, front: pal.body, left: pal.light, right: pal.body, back: pal.body };

  // Seated muscular dragon haunches & claws
  mb.addPrism(-0.19, -0.06, 0.14, 0.09, 0.11, 0.075, 0.095, 0.28, 6, bodyMap);
  mb.addPrism(0.19, -0.06, 0.14, 0.09, 0.11, 0.075, 0.095, 0.28, 6, bodyMap);
  mb.addPrism(-0.14, 0.22, 0.11, 0.065, 0.08, 0.055, 0.065, 0.22, 6, bodyMap);
  mb.addPrism(0.14, 0.22, 0.11, 0.065, 0.08, 0.055, 0.065, 0.22, 6, bodyMap);

  // Sculpted dragon torso + belly plates
  mb.addPrism(0, 0.04, 0.38 + breathe, 0.19, 0.18, 0.14, 0.13, 0.45, 8, bodyMap, { rotX: 0.18 });
  mb.addDecal(0, 0.20, 0.36 + breathe, 0.20, 0.30, 'front', pal.belly, { rotX: 0.18, bias: 0.07 });

  // Curved neck + sculpted crested dragon skull + tapered snout
  mb.addPrism(0, 0.14, 0.72 + breathe, 0.11, 0.10, 0.09, 0.09, 0.29, 8, bodyMap, { rotX: 0.14 });
  const hz = 0.96 + breathe;
  mb.addSculptedHead(0, 0.19, hz, 0.145, 0.15, 0.24, bodyMap);
  mb.addPrism(0, 0.36, hz - 0.03, 0.10, 0.085, 0.065, 0.055, 0.20, 6, bodyMap, { rotX: Math.PI / 2 });
  mb.addDecal(-0.085, 0.32, hz + 0.03, 0.052, 0.052, 'front', '#fef08a', { bias: 0.08 });
  mb.addDecal(0.085, 0.32, hz + 0.03, 0.052, 0.052, 'front', '#fef08a', { bias: 0.08 });
  mb.addDecal(0.142, 0.24, hz + 0.03, 0.068, 0.052, 'left', '#fef08a', { bias: 0.08 });
  mb.addDecal(-0.142, 0.24, hz + 0.03, 0.068, 0.052, 'right', '#fef08a', { bias: 0.08 });

  // Swept tapered dragon horns
  mb.addPrism(-0.10, 0.09, hz + 0.18, 0.034, 0.034, 0.01, 0.01, 0.22, 5, pal.horn, { rotX: -0.55, rotY: -0.28 });
  mb.addPrism(0.10, 0.09, hz + 0.18, 0.034, 0.034, 0.01, 0.01, 0.22, 5, pal.horn, { rotX: -0.55, rotY: 0.28 });

  // Grand sculpted 2-panel sweeping bat-wings!
  for (const wSign of [-1, 1]) {
    mb.addBatWing(wSign * 0.13, -0.04, 0.56 + breathe, wSign, 0.58, 0.44, pal.wing, {
      rotX: -0.18,
      rotY: wSign * (-0.28 + wingFlap),
      rotZ: wSign * -0.15,
    });
  }

  // Sweeping 2-segment curved dragon tail with spade tip
  mb.addPrism(0, -0.24, 0.16, 0.085, 0.08, 0.048, 0.048, 0.32, 6, bodyMap, { rotX: 1.32, rotZ: 0.15 });
  mb.addTaperedBox(-0.08, -0.45, 0.26, 0.09, 0.12, 0.03, 0.04, 0.20, pal.wing, { rotX: -0.65, rotZ: 0.35 });

  return mb.faces;
}

// ==================== 32-BIT BIOME BACKDROP & TEXTURED TERRAIN ====================

function getBiomeTheme(map) {
  const id = String(map?.realmId || '').toLowerCase();
  const name = String(map?.name || '').toLowerCase();
  if (id.includes('bastion') || name.includes('bastion') || name.includes('shieldwall')) return 'bastion';
  if (id.includes('archive') || name.includes('archive')) return 'archives';
  if (id.includes('foundry') || name.includes('cinder') || name.includes('forge')) return 'foundry';
  if (id.includes('cavern') || id.includes('hollow') || id.includes('crypt') || name.includes('prism')) return 'caverns';
  if (id.includes('citadel') || id.includes('sanctum') || id.includes('observatory') || id.includes('keep')) return 'citadel';
  return 'highlands';
}

function getThemeTilePalette(groundTile, theme) {
  const base = TILE_PALETTE[groundTile] || TILE_PALETTE.stone_floor;
  if (theme === 'foundry') {
    if (groundTile === 'brass_floor') {
      return { top: '#c6863b', top2: '#ab6e28', left: '#854d1b', right: '#592e0c' };
    }
    if (groundTile === 'stone_floor') {
      return { top: '#8c97a8', top2: '#737e90', left: '#566273', right: '#3b4554' };
    }
    if (groundTile === 'bridge_wood') {
      return { top: '#94a3b8', top2: '#7c899e', left: '#526073', right: '#334155', piling: '#475569', rail: '#b45309', seam: 'rgba(15, 23, 42, 0.72)' };
    }
    if (groundTile === 'bridge_broken') {
      return { top: '#64748b', top2: '#475569', left: '#334155', right: '#1e293b', piling: '#334155', rail: '#92400e', seam: 'rgba(15, 23, 42, 0.72)' };
    }
  } else if (theme === 'bastion') {
    if (groundTile === 'brass_floor') {
      return { top: '#53677d', top2: '#425366', left: '#314052', right: '#1e293b' };
    }
    if (groundTile === 'lava') {
      return { top: '#0e7490', top2: '#0f766e', left: '#115e59', right: '#0c4a6e' };
    }
    if (groundTile === 'stone_floor') {
      return { top: '#b8c4d4', top2: '#98a6ba', left: '#64748b', right: '#475569' };
    }
    if (groundTile === 'bridge_wood') {
      return { top: '#7c8da1', top2: '#64748b', left: '#475569', right: '#293548', piling: '#334155', rail: '#2dd4bf', seam: 'rgba(15, 23, 42, 0.75)' };
    }
    if (groundTile === 'bridge_broken') {
      return { top: '#53677d', top2: '#425366', left: '#314052', right: '#1e293b', piling: '#293548', rail: '#14b8a6', seam: 'rgba(15, 23, 42, 0.75)' };
    }
  } else if (theme === 'caverns') {
    if (groundTile === 'ice_wall') {
      return { top: '#2b4f82', left: '#1e3a6e', right: '#13244a' };
    }
    if (groundTile === 'ice_floor') {
      return { top: '#7dd3fc', top2: '#38bdf8', left: '#0284c7', right: '#0369a1' };
    }
    if (groundTile === 'obsidian_floor') {
      return { top: '#262140', top2: '#1f1b36', left: '#17142b', right: '#0e0c1c' };
    }
    if (groundTile === 'bridge_wood') {
      return { top: '#5b82b8', top2: '#466da3', left: '#2c4d7a', right: '#1a3254', piling: '#1e3a6e', rail: '#7dd3fc', seam: 'rgba(15, 23, 42, 0.45)' };
    }
    if (groundTile === 'bridge_broken') {
      return { top: '#3b5d8f', top2: '#2c4873', left: '#1e3457', right: '#13213b', piling: '#172554', rail: '#38bdf8', seam: 'rgba(15, 23, 42, 0.45)' };
    }
  } else if (theme === 'archives') {
    if (groundTile === 'ice_wall') {
      return { top: '#244760', left: '#173247', right: '#0d1e2c' };
    }
    if (groundTile === 'ice_floor') {
      return { top: '#5eead4', top2: '#2dd4bf', left: '#0d9488', right: '#115e59' };
    }
    if (groundTile === 'obsidian_floor') {
      return { top: '#1d2b3e', top2: '#162233', left: '#0f1826', right: '#09101a' };
    }
    if (groundTile === 'stone_floor') {
      return { top: '#94a3b8', top2: '#7b8a9f', left: '#475569', right: '#334155' };
    }
    if (groundTile === 'bridge_wood') {
      return { top: '#38989b', top2: '#2b7d80', left: '#1f5e63', right: '#134248', piling: '#134248', rail: '#fbbf24', seam: 'rgba(15, 23, 42, 0.5)' };
    }
    if (groundTile === 'bridge_broken') {
      return { top: '#276d70', top2: '#1f595c', left: '#164245', right: '#0d2b2e', piling: '#0f2f33', rail: '#d97706', seam: 'rgba(15, 23, 42, 0.5)' };
    }
  } else if (theme === 'citadel') {
    if (groundTile === 'obsidian_floor') {
      return { top: '#241f3f', top2: '#1b1732', left: '#141126', right: '#0b0918' };
    }
    if (groundTile === 'obsidian_wall') {
      return { top: '#2d2452', left: '#1e193b', right: '#110e26' };
    }
    if (groundTile === 'star_tile') {
      return { top: '#2a2461', top2: '#1e194a', left: '#151238', right: '#0b0920' };
    }
    if (groundTile === 'bridge_wood') {
      return { top: '#3b306e', top2: '#2d2457', left: '#1e1942', right: '#110e2b', piling: '#1e193b', rail: '#38bdf8', seam: 'rgba(56, 189, 248, 0.48)' };
    }
    if (groundTile === 'bridge_broken') {
      return { top: '#2a2152', top2: '#1f1840', left: '#171230', right: '#0d0a1f', piling: '#16112e', rail: '#c084fc', seam: 'rgba(192, 132, 252, 0.42)' };
    }
  }
  return base;
}

function getStars(count, w, h) {
  const key = `${count}:${w}:${h}`;
  if (_starsCache.has(key)) return _starsCache.get(key);
  const stars = [];
  for (let i = 0; i < count; i++) {
    const h1 = tileHash(i + 17, 91);
    const h2 = tileHash(i + 53, 211);
    stars.push({
      x: (h1 % 1000) / 1000,
      y: (h2 % 1000) / 1000,
      r: (h1 % 3 === 0) ? 1.8 : 1.1,
      phase: (h2 % 628) / 100,
    });
  }
  _starsCache.set(key, stars);
  return stars;
}

function drawIsoBackdrop(ctx, W, H, hero, time, theme) {
  const sky = ctx.createLinearGradient(0, 0, 0, H);

  if (theme === 'foundry') {
    sky.addColorStop(0, '#1e40af');
    sky.addColorStop(0.38, '#60a5fa');
    sky.addColorStop(0.68, '#fcd34d');
    sky.addColorStop(1, '#431407');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Warm sun & radial glow
    const sunX = W * 0.20;
    const sunY = H * 0.22;
    const sunG = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 125);
    sunG.addColorStop(0, 'rgba(254, 249, 195, 0.96)');
    sunG.addColorStop(0.35, 'rgba(253, 224, 71, 0.42)');
    sunG.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = sunG;
    ctx.fillRect(0, 0, W, H * 0.65);

    // Billowing painterly cumulus cloud banks
    const drift = time * 4 - (hero.x - hero.y) * 2.5;
    ctx.fillStyle = 'rgba(255, 250, 235, 0.78)';
    for (let i = 0; i < 6; i++) {
      const cx = (((i * 240 + drift) % (W + 260)) + (W + 260)) % (W + 260) - 130;
      const cy = H * (0.11 + (i % 3) * 0.065);
      for (const [ox, oy, rx, ry] of [[0, 0, 42, 13], [-22, 4, 24, 9], [23, 4, 26, 10], [-6, -7, 22, 10]]) {
        ctx.beginPath();
        ctx.ellipse(cx + ox, cy + oy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Distant floating sky-forge cog islands & smokestacks
    const parForge = -((hero.x - hero.y) * 4);
    for (let i = 0; i < 5; i++) {
      const fx = (((i * 290 + parForge) % (W + 240)) + (W + 240)) % (W + 240) - 90;
      const fy = H * (0.24 + (i % 2) * 0.08);
      ctx.fillStyle = 'rgba(51, 65, 85, 0.58)';
      ctx.beginPath();
      ctx.moveTo(fx - 34, fy);
      ctx.lineTo(fx + 34, fy);
      ctx.lineTo(fx + 14, fy + 24);
      ctx.lineTo(fx - 12, fy + 24);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(Math.round(fx - 18), Math.round(fy - 16), 7, 16);
      ctx.beginPath();
      ctx.arc(fx + 12, fy - 8, 11, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  if (theme === 'bastion') {
    sky.addColorStop(0, '#0f172a');
    sky.addColorStop(0.32, '#1e3a5f');
    sky.addColorStop(0.62, '#2d6a78');
    sky.addColorStop(1, '#0c1926');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Aurora-teal sky glow
    const aur = ctx.createRadialGradient(W * 0.72, H * 0.20, 12, W * 0.72, H * 0.20, 210);
    aur.addColorStop(0, 'rgba(45, 212, 191, 0.28)');
    aur.addColorStop(0.5, 'rgba(56, 189, 248, 0.14)');
    aur.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = aur;
    ctx.fillRect(0, 0, W, H * 0.68);

    // Storm-lit layered cumulus clouds (clean non-overlapping silhouettes)
    const drift = time * 5.5 - (hero.x - hero.y) * 3;
    ctx.fillStyle = 'rgba(148, 163, 184, 0.24)';
    for (let i = 0; i < 5; i++) {
      const cx = (((i * 270 + drift) % (W + 260)) + (W + 260)) % (W + 260) - 130;
      const cy = H * (0.10 + (i % 3) * 0.06);
      ctx.beginPath();
      ctx.ellipse(cx, cy, 56, 11, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Distant fortified highland ridges & sky-tower silhouettes
    const horY = H * 0.36;
    const parB = -((hero.x - hero.y) * 4.5);
    ctx.fillStyle = '#1b3147';
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let i = -2; i <= 14; i++) {
      const mx = ((i * W) / 11) + (parB % (W / 11));
      const hPeak = 34 + (tileHash(i + 40, 13) % 48);
      ctx.lineTo(mx, horY - hPeak);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
    return;
  }

  if (theme === 'archives') {
    sky.addColorStop(0, '#050c1a');
    sky.addColorStop(0.5, '#0f2338');
    sky.addColorStop(1, '#091423');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Twinkling golden & teal archive stars
    const stars = getStars(42, 1, 1);
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const a = 0.25 + 0.55 * Math.abs(Math.sin(time * 2.1 + s.phase));
      ctx.fillStyle = i % 3 === 0 ? `rgba(253, 224, 71, ${a.toFixed(2)})` : `rgba(153, 246, 228, ${a.toFixed(2)})`;
      ctx.fillRect(Math.round(s.x * W), Math.round(s.y * H * 0.7), s.r, s.r);
    }

    // Distant twilight archive obelisk / colonnade silhouettes
    ctx.fillStyle = '#0c1c30';
    for (let i = 0; i < 6; i++) {
      const ax = Math.round((((i * 230 - hero.x * 2.5) % (W + 180)) + (W + 180)) % (W + 180) - 60);
      const ay = Math.round(H * (0.18 + (i % 2) * 0.07));
      ctx.fillRect(ax, ay, 28, 72);
      ctx.fillRect(ax - 6, ay - 6, 40, 7);
    }

    // Warm amber & teal arcane ambient glow
    const ag1 = ctx.createRadialGradient(W * 0.24, H * 0.28, 10, W * 0.24, H * 0.28, 190);
    ag1.addColorStop(0, 'rgba(251, 191, 36, 0.16)');
    ag1.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = ag1;
    ctx.fillRect(0, 0, W, H);

    const ag2 = ctx.createRadialGradient(W * 0.78, H * 0.30, 10, W * 0.78, H * 0.30, 180);
    ag2.addColorStop(0, 'rgba(45, 212, 191, 0.16)');
    ag2.addColorStop(1, 'rgba(45, 212, 191, 0)');
    ctx.fillStyle = ag2;
    ctx.fillRect(0, 0, W, H);
    return;
  }

  if (theme === 'caverns') {
    sky.addColorStop(0, '#060817');
    sky.addColorStop(0.5, '#111636');
    sky.addColorStop(1, '#080a18');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Subtle cavern stalactites along upper horizon
    ctx.fillStyle = '#0b0f26';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let i = 0; i <= 18; i++) {
      const sx = (W / 18) * i;
      const drop = 24 + (tileHash(i, 7) % 48);
      ctx.lineTo(sx, drop);
    }
    ctx.lineTo(W, 0);
    ctx.closePath();
    ctx.fill();

    // Distant crystal spire silhouettes
    ctx.fillStyle = 'rgba(30, 41, 82, 0.55)';
    for (let i = 0; i < 6; i++) {
      const cx = (((i * 230 - hero.x * 2) % (W + 160)) + (W + 160)) % (W + 160) - 50;
      const cy = H * 0.36;
      ctx.beginPath();
      ctx.moveTo(cx - 16, cy);
      ctx.lineTo(cx, cy - 42 - (i % 3) * 14);
      ctx.lineTo(cx + 16, cy);
      ctx.closePath();
      ctx.fill();
    }

    const g1 = ctx.createRadialGradient(W * 0.2, H * 0.32, 10, W * 0.2, H * 0.32, 190);
    g1.addColorStop(0, 'rgba(56, 189, 248, 0.20)');
    g1.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, W, H);

    const g2 = ctx.createRadialGradient(W * 0.82, H * 0.28, 10, W * 0.82, H * 0.28, 180);
    g2.addColorStop(0, 'rgba(232, 121, 249, 0.18)');
    g2.addColorStop(1, 'rgba(232, 121, 249, 0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, W, H);
    return;
  }

  if (theme === 'citadel') {
    sky.addColorStop(0, '#040312');
    sky.addColorStop(0.55, '#140d33');
    sky.addColorStop(1, '#241046');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    const stars = getStars(56, 1, 1);
    for (const s of stars) {
      const a = 0.35 + 0.55 * Math.abs(Math.sin(time * 2.5 + s.phase));
      ctx.fillStyle = `rgba(224, 242, 254, ${a.toFixed(2)})`;
      ctx.fillRect(Math.round(s.x * W), Math.round(s.y * H * 0.72), s.r, s.r);
    }

    // Distant faceted polygon fortress spires + twin cyan/magenta neon wireframe rings
    const parC = -((hero.x - hero.y) * 2.5);
    for (let i = 0; i < 5; i++) {
      const bx = Math.round((((i * 270 + parC) % (W + 220)) + (W + 220)) % (W + 220) - 70);
      const by = Math.round(H * (0.18 + (i % 2) * 0.08));
      ctx.fillStyle = '#120d2d';
      ctx.beginPath();
      ctx.moveTo(bx, by + 68);
      ctx.lineTo(bx + 6, by + 12);
      ctx.lineTo(bx + 20, by - 16);
      ctx.lineTo(bx + 34, by + 12);
      ctx.lineTo(bx + 40, by + 68);
      ctx.closePath();
      ctx.fill();

      // Glowing wireframe halo platform
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(56, 189, 248, 0.55)' : 'rgba(232, 121, 249, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(bx + 20, by + 26, 28, 7, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    return;
  }

  // Default: Sunlit Highlands (matches era-03-32bit-ps1-isometric.jpg!)
  sky.addColorStop(0, '#5a9bd4');
  sky.addColorStop(0.28, '#9fd3e8');
  sky.addColorStop(0.50, '#f3e5ab');
  sky.addColorStop(0.75, '#4c7365');
  sky.addColorStop(1, '#1a2f2a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Stylized drifting clouds (separate path per puff so no connecting seam)
  const cloudDrift = time * 4 - (hero.x - hero.y) * 2.5;
  ctx.fillStyle = 'rgba(255, 250, 235, 0.85)';
  for (let i = 0; i < 5; i++) {
    const cx = (((i * 270 + cloudDrift) % (W + 280)) + (W + 280)) % (W + 280) - 140;
    const cy = H * (0.08 + (i % 3) * 0.06);
    for (const [ox, oy, rx, ry] of [[0, 0, 44, 13], [-22, 4, 26, 9], [24, 4, 28, 10]]) {
      ctx.beginPath();
      ctx.ellipse(cx + ox, cy + oy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Far misty mountain peaks extending cleanly to bottom
  const horY = H * 0.36;
  const parFar = -((hero.x - hero.y) * 4);
  ctx.fillStyle = '#7388a1';
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let i = -2; i <= 14; i++) {
    const mx = ((i * W) / 11) + (parFar % (W / 11));
    const hPeak = 44 + (tileHash(i + 50, 3) % 56);
    ctx.lineTo(mx, horY - hPeak);
  }
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();

  // Closer forest-green ridgeline extending cleanly to bottom
  const parNear = -((hero.x - hero.y) * 7);
  const forestGrad = ctx.createLinearGradient(0, horY - 12, 0, H);
  forestGrad.addColorStop(0, '#365f4f');
  forestGrad.addColorStop(0.5, '#25453b');
  forestGrad.addColorStop(1, '#122420');
  ctx.fillStyle = forestGrad;
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let i = -2; i <= 18; i++) {
    const mx = ((i * W) / 14) + (parNear % (W / 14));
    const hPeak = 16 + (tileHash(i + 90, 11) % 28);
    ctx.lineTo(mx, horY + 14 - hPeak);
  }
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();
}

function traceIsoDiamond(ctx, cx, cy, hw, hh) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - hh);
  ctx.lineTo(cx + hw, cy);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx - hw, cy);
  ctx.closePath();
}

function getIsoTopSprite(groundTile, variant, hw, hh, theme = 'highlands') {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const key = `${theme}:${groundTile}:${variant}:${hw}:${hh}`;
  if (_isoTileCache.has(key)) return _isoTileCache.get(key);

  const w = hw * 2;
  const h = hh * 2;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) return null;

  const pal = getThemeTilePalette(groundTile, theme);
  const hSeed = tileHash(variant + 11, groundTile.length * 37);

  // Clip to isometric diamond
  traceIsoDiamond(g, hw, hh, hw, hh);
  g.save();
  g.clip();

  // Gentle seamless gradient so neighboring flat tiles blend smoothly without grid seams
  const isOrganicTop =
    groundTile === 'grass' ||
    groundTile === 'grass_flower' ||
    groundTile === 'flower_bed' ||
    groundTile === 'dirt_path' ||
    groundTile === 'sand' ||
    groundTile === 'cloud_floor';
  const grad = g.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, pal.top);
  grad.addColorStop(1, isOrganicTop ? shadeHex(pal.top, 0.97) : (pal.top2 || shadeHex(pal.top, 0.94)));
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);

  // Helper to plot isometric (u, v in [0..1]) into diamond pixel coordinates
  const isoPt = (u, v) => ({
    x: hw + (u - v) * hw,
    y: (u + v) * hh,
  });

  if (groundTile === 'grass' || groundTile === 'grass_flower' || groundTile === 'flower_bed') {
    // Lush grass tufts & soft sunlit mottled patches
    for (let i = 0; i < 12; i++) {
      const th = tileHash(variant * 13 + i, 5);
      const u = 0.12 + ((th % 76) / 100);
      const v = 0.12 + (((th >>> 7) % 76) / 100);
      const pt = isoPt(u, v);
      g.fillStyle = i % 2 === 0 ? 'rgba(134, 239, 172, 0.40)' : 'rgba(21, 128, 61, 0.28)';
      g.fillRect(Math.round(pt.x - 1), Math.round(pt.y - 1), 2, 2);
      if (i % 3 === 0) {
        g.fillStyle = '#86efac';
        g.fillRect(Math.round(pt.x), Math.round(pt.y - 2), 1, 2);
      }
    }
    if (groundTile === 'grass_flower' || groundTile === 'flower_bed') {
      const flowerCount = groundTile === 'flower_bed' ? 6 : 2;
      const flowerCols = ['#fde047', '#fb7185', '#f8fafc', '#c084fc'];
      for (let i = 0; i < flowerCount; i++) {
        const th = tileHash(variant * 29 + i, 19);
        const u = 0.20 + ((th % 60) / 100);
        const v = 0.20 + (((th >>> 8) % 60) / 100);
        const pt = isoPt(u, v);
        g.fillStyle = '#15803d';
        g.fillRect(Math.round(pt.x - 2), Math.round(pt.y), 4, 2);
        g.fillStyle = flowerCols[(th >>> 4) % flowerCols.length];
        g.fillRect(Math.round(pt.x - 1), Math.round(pt.y - 2), 3, 2);
      }
    }
  } else if (groundTile === 'dirt_path') {
    // Packed sandy dirt + subtle sunlit pebbles
    for (let i = 0; i < 12; i++) {
      const th = tileHash(variant * 19 + i, 23);
      const u = 0.12 + ((th % 76) / 100);
      const v = 0.12 + (((th >>> 7) % 76) / 100);
      const pt = isoPt(u, v);
      g.fillStyle = i % 3 === 0 ? 'rgba(254, 243, 199, 0.30)' : 'rgba(120, 82, 48, 0.28)';
      g.fillRect(Math.round(pt.x), Math.round(pt.y), i % 4 === 0 ? 3 : 2, 1);
    }
  } else if (groundTile === 'stone_floor') {
    // Staggered ashlar flagstones aligned with isometric grid (soft contrast)
    const rows = [0.33, 0.67];
    g.strokeStyle = 'rgba(30, 41, 59, 0.26)';
    g.lineWidth = 0.9;
    for (let r = 0; r < rows.length; r++) {
      const a = isoPt(0, rows[r]);
      const b = isoPt(1, rows[r]);
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
      const offset = r % 2 === 0 ? 0.35 : 0.65;
      const c1 = isoPt(offset, r === 0 ? 0 : rows[r - 1]);
      const c2 = isoPt(offset, rows[r]);
      g.beginPath();
      g.moveTo(c1.x, c1.y);
      g.lineTo(c2.x, c2.y);
      g.stroke();
    }
    g.fillStyle = 'rgba(248, 250, 252, 0.14)';
    const hi = isoPt(0.22 + (hSeed % 3) * 0.18, 0.16);
    g.fillRect(Math.round(hi.x - 4), Math.round(hi.y), 8, 2);
  } else if (groundTile === 'brass_floor') {
    if (theme === 'bastion') {
      // Fortified steel-slate sky-citadel deck with subtle emerald/silver rivets
      g.strokeStyle = 'rgba(15, 23, 42, 0.26)';
      g.lineWidth = 0.9;
      const a = isoPt(0, 0.5);
      const b = isoPt(1, 0.5);
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
      const c1 = isoPt(0.5, 0);
      const c2 = isoPt(0.5, 1);
      g.beginPath();
      g.moveTo(c1.x, c1.y);
      g.lineTo(c2.x, c2.y);
      g.stroke();
      g.fillStyle = variant % 2 === 0 ? 'rgba(94, 234, 212, 0.38)' : 'rgba(203, 213, 225, 0.35)';
      for (const [ru, rv] of [[0.22, 0.22], [0.78, 0.78]]) {
        const rp = isoPt(ru, rv);
        g.fillRect(Math.round(rp.x - 1), Math.round(rp.y - 1), 2, 2);
      }
    } else {
      // Warm burnished bronze-gold Foundry deck (subtle seams & muted rivets — no loud yellow waffle!)
      g.strokeStyle = 'rgba(92, 46, 12, 0.26)';
      g.lineWidth = 0.9;
      const a = isoPt(0, 0.5);
      const b = isoPt(1, 0.5);
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
      const c1 = isoPt(0.5, 0);
      const c2 = isoPt(0.5, 1);
      g.beginPath();
      g.moveTo(c1.x, c1.y);
      g.lineTo(c2.x, c2.y);
      g.stroke();
      g.fillStyle = 'rgba(253, 224, 71, 0.36)';
      const rp = isoPt(0.24 + (variant % 2) * 0.52, 0.24 + ((variant >> 1) % 2) * 0.52);
      g.fillRect(Math.round(rp.x - 1), Math.round(rp.y - 1), 2, 2);
    }
  } else if (groundTile === 'ice_floor') {
    // Faceted crystalline ice / arcane marble streaks
    g.strokeStyle = theme === 'archives' ? 'rgba(254, 240, 138, 0.50)' : 'rgba(255, 255, 255, 0.55)';
    g.lineWidth = 1.2;
    const a = isoPt(0.2, 0.35);
    const b = isoPt(0.75, 0.15);
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.stroke();
    g.strokeStyle = theme === 'archives' ? 'rgba(45, 212, 191, 0.38)' : 'rgba(56, 189, 248, 0.36)';
    g.lineWidth = 1;
    const c1 = isoPt(0.35, 0.7);
    const c2 = isoPt(0.8, 0.55);
    g.beginPath();
    g.moveTo(c1.x, c1.y);
    g.lineTo(c2.x, c2.y);
    g.stroke();
  } else if (groundTile === 'obsidian_floor' || groundTile === 'star_tile') {
    // Soft staggered basalt flagstones + occasional subtle arcane shimmer (no uniform X wireframe!)
    g.strokeStyle = theme === 'archives' ? 'rgba(56, 189, 248, 0.14)' : 'rgba(139, 92, 246, 0.14)';
    g.lineWidth = 0.85;
    const rowY = 0.5;
    const ra = isoPt(0, rowY);
    const rb = isoPt(1, rowY);
    g.beginPath();
    g.moveTo(ra.x, ra.y);
    g.lineTo(rb.x, rb.y);
    g.stroke();
    const off = variant % 2 === 0 ? 0.38 : 0.62;
    const ca = isoPt(off, 0);
    const cb = isoPt(off, rowY);
    g.beginPath();
    g.moveTo(ca.x, ca.y);
    g.lineTo(cb.x, cb.y);
    g.stroke();
    if (variant === 0) {
      const sp = isoPt(0.45, 0.3);
      g.fillStyle = theme === 'archives' ? 'rgba(251, 191, 36, 0.32)' : 'rgba(56, 189, 248, 0.25)';
      g.fillRect(Math.round(sp.x), Math.round(sp.y), 2, 2);
    }
    if (groundTile === 'star_tile') {
      for (let i = 0; i < 4; i++) {
        const th = tileHash(variant * 31 + i, 41);
        const pt = isoPt(0.18 + (th % 64) / 100, 0.18 + ((th >>> 7) % 64) / 100);
        g.fillStyle = i % 2 === 0 ? 'rgba(253, 224, 71, 0.72)' : 'rgba(56, 189, 248, 0.72)';
        g.fillRect(Math.round(pt.x), Math.round(pt.y), 2, 2);
      }
    }
  } else if (groundTile === 'sand') {
    g.strokeStyle = 'rgba(217, 119, 6, 0.28)';
    g.lineWidth = 1;
    const a = isoPt(0.2, 0.4);
    const b = isoPt(0.8, 0.3);
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.stroke();
  }

  g.restore();
  _isoTileCache.set(key, c);
  return c;
}

function drawTexturedIsoTile(ctx, cx, cy, hw, hh, leftH, rightH, groundTile, hash, shadowBackLeft, shadowBackRight, time, x, y, theme = 'highlands') {
  const pal = getThemeTilePalette(groundTile, theme);
  const variant = hash & 3;
  const isLiquid = groundTile === 'water' || groundTile === 'lava';

  // 1. Top diamond (overdraw base fill eliminates subpixel grid seams; cached texture or smooth liquid ribbons)
  if (groundTile === 'water') {
    traceIsoDiamond(ctx, cx, cy, hw + 0.75, hh + 0.48);
    ctx.fillStyle = '#1cb2eb';
    ctx.fill();

    // Smooth diagonal isometric wave ribbons aligned with tile edges
    const wavePhase = time * 1.8 + x * 0.55 + y * 0.45;
    const shift = Math.sin(wavePhase) * 3.5;
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.36)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx - hw * 0.45 + shift * 0.5, cy - hh * 0.15);
    ctx.lineTo(cx + hw * 0.15 + shift * 0.5, cy - hh * 0.45);
    ctx.stroke();

    if (((x + y) & 1) === 0) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx - hw * 0.12 - shift * 0.4, cy + hh * 0.26);
      ctx.lineTo(cx + hw * 0.36 - shift * 0.4, cy + hh * 0.02);
      ctx.stroke();
    }
  } else if (groundTile === 'lava') {
    traceIsoDiamond(ctx, cx, cy, hw + 0.75, hh + 0.48);
    ctx.fillStyle = pal.top;
    ctx.fill();

    const pulse = Math.sin(time * 2.4 + x * 0.7 + y * 0.6);
    if (theme === 'bastion') {
      // Glowing cyan-emerald aether energy streams
      ctx.strokeStyle = 'rgba(167, 243, 208, 0.52)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(cx - hw * 0.42, cy + pulse * 1.5);
      ctx.lineTo(cx + hw * 0.25, cy - hh * 0.32 + pulse * 1.5);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.45)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(cx - hw * 0.1, cy + hh * 0.3);
      ctx.lineTo(cx + hw * 0.4, cy + hh * 0.05);
      ctx.stroke();
    } else {
      // Smooth diagonal magma ribbons & warm ember sheen
      ctx.strokeStyle = 'rgba(153, 27, 27, 0.40)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(cx - hw * 0.48, cy - hh * 0.05 + pulse * 1.2);
      ctx.lineTo(cx + hw * 0.24, cy - hh * 0.40 + pulse * 1.2);
      ctx.stroke();
      if (((x + y) & 1) === 0) {
        ctx.strokeStyle = 'rgba(254, 240, 138, 0.68)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(cx - hw * 0.15, cy + hh * 0.25);
        ctx.lineTo(cx + hw * 0.32, cy + hh * 0.02);
        ctx.stroke();
      }
    }
  } else {
    traceIsoDiamond(ctx, cx, cy, hw + 0.65, hh + 0.42);
    ctx.fillStyle = pal.top;
    ctx.fill();

    const sprite = getIsoTopSprite(groundTile, variant, hw, hh, theme);
    if (sprite) {
      ctx.drawImage(sprite, Math.round(cx - hw), Math.round(cy - hh));
    }
  }

  // Subtle rim highlight ONLY on exposed cliff edges (keeps flat interior ground 100% seamless!)
  if (!isLiquid && (leftH > 0 || rightH > 0)) {
    ctx.strokeStyle = theme === 'citadel' ? 'rgba(56, 189, 248, 0.28)' : 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1.1;
    if (leftH > 0) {
      ctx.beginPath();
      ctx.moveTo(cx - hw, cy);
      ctx.lineTo(cx, cy + hh);
      ctx.stroke();
    }
    if (rightH > 0) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + hh);
      ctx.lineTo(cx + hw, cy);
      ctx.stroke();
    }
  }

  // Shoreline water foam / molten edge glow along cliff walls behind liquid
  if (isLiquid) {
    const edgeColL =
      groundTile === 'water'
        ? 'rgba(224, 242, 254, 0.72)'
        : theme === 'bastion'
          ? 'rgba(167, 243, 208, 0.65)'
          : 'rgba(254, 240, 138, 0.58)';
    const edgeColR =
      groundTile === 'water'
        ? 'rgba(224, 242, 254, 0.54)'
        : theme === 'bastion'
          ? 'rgba(94, 234, 212, 0.48)'
          : 'rgba(253, 186, 116, 0.44)';
    if (shadowBackLeft) {
      ctx.strokeStyle = edgeColL;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - hw + 2, cy);
      ctx.lineTo(cx, cy - hh + 1);
      ctx.stroke();
    }
    if (shadowBackRight) {
      ctx.strokeStyle = edgeColR;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx, cy - hh + 1);
      ctx.lineTo(cx + hw - 2, cy);
      ctx.stroke();
    }
  }

  if (shadowBackLeft && !isLiquid) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
    ctx.beginPath();
    ctx.moveTo(cx - hw, cy);
    ctx.lineTo(cx, cy - hh);
    ctx.lineTo(cx + 4, cy - hh + 3);
    ctx.lineTo(cx - hw + 6, cy + 3);
    ctx.closePath();
    ctx.fill();
  }
  if (shadowBackRight && !isLiquid) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.beginPath();
    ctx.moveTo(cx, cy - hh);
    ctx.lineTo(cx + hw, cy);
    ctx.lineTo(cx + hw - 6, cy + 3);
    ctx.lineTo(cx - 4, cy - hh + 3);
    ctx.closePath();
    ctx.fill();
  }

  // 2. Left & Right Cliff / Block Walls (drawn ONLY when tile drops off to a lower front neighbor!)
  const isGrassCliff = groundTile === 'grass' || groundTile === 'grass_flower' || groundTile === 'flower_bed';
  const isStoneCliff = groundTile === 'stone_floor';
  const isBrassCliff = groundTile === 'brass_floor';
  const isObsidianCliff = groundTile === 'obsidian_floor' || groundTile === 'star_tile';

  const drawWallSide = (isLeft, wallH) => {
    if (wallH <= 0) return;
    const xOuter = isLeft ? cx - hw : cx + hw;
    const baseCol = isLeft ? pal.left : pal.right;

    ctx.beginPath();
    ctx.moveTo(xOuter, cy);
    ctx.lineTo(cx, cy + hh);
    ctx.lineTo(cx, cy + hh + wallH);
    ctx.lineTo(xOuter, cy + wallH);
    ctx.closePath();
    ctx.fillStyle = baseCol;
    ctx.fill();

    // Vertical strata / masonry detail when cliff face is visible (> 9px)
    if (wallH > 9) {
      ctx.save();
      ctx.clip();

      const dxSlope = isLeft ? hw : -hw;
      const dySlope = hh;

      if (isGrassCliff || groundTile === 'dirt_path') {
        // Chunky organic rock/earth boulders
        const rowH = 10;
        for (let sy = 5; sy < wallH; sy += rowH) {
          const rIdx = Math.floor(sy / rowH);
          const splits = (rIdx + variant) % 2 === 0 ? [0.0, 0.48, 1.0] : [0.0, 0.34, 0.72, 1.0];
          for (let b = 0; b < splits.length - 1; b++) {
            const t0 = splits[b];
            const t1 = splits[b + 1];
            const bh = tileHash(hash + rIdx * 17, b + (isLeft ? 3 : 9));
            const shadeCol =
              bh % 3 === 0
                ? 'rgba(255, 235, 205, 0.11)'
                : bh % 3 === 1
                  ? 'rgba(15, 23, 42, 0.22)'
                  : 'rgba(15, 23, 42, 0.08)';
            ctx.fillStyle = shadeCol;
            ctx.beginPath();
            ctx.moveTo(xOuter + dxSlope * t0 + 1, cy + dySlope * t0 + sy + 1);
            ctx.lineTo(xOuter + dxSlope * t1 - 1, cy + dySlope * t1 + sy + 1);
            ctx.lineTo(xOuter + dxSlope * t1 - 1, cy + dySlope * t1 + sy + rowH - 1);
            ctx.lineTo(xOuter + dxSlope * t0 + 1, cy + dySlope * t0 + sy + rowH - 1);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = 'rgba(15, 23, 42, 0.24)';
            ctx.lineWidth = 0.75;
            ctx.stroke();
          }
        }
      } else {
        // Ashlar stone / metal / basalt masonry courses
        const stepY = 10;
        for (let sy = stepY; sy < wallH; sy += stepY) {
          const rowDark = (Math.floor(sy / stepY) + variant) % 2 === 0;
          ctx.strokeStyle = rowDark ? 'rgba(15, 23, 42, 0.28)' : 'rgba(255, 255, 255, 0.10)';
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(xOuter, cy + sy);
          ctx.lineTo(cx, cy + hh + sy);
          ctx.stroke();

          const t = 0.28 + ((tileHash(hash + sy, isLeft ? 1 : 2) % 45) / 100);
          const jx = xOuter + dxSlope * t;
          const jy = cy + dySlope * t + sy - stepY;
          ctx.beginPath();
          ctx.moveTo(jx, jy);
          ctx.lineTo(jx, jy + stepY);
          ctx.stroke();
        }
      }

      if (isBrassCliff) {
        if (theme === 'bastion') {
          // Fortified steel truss & subtle teal conduit band
          ctx.fillStyle = isLeft ? '#64748b' : '#334155';
          ctx.beginPath();
          ctx.moveTo(xOuter, cy);
          ctx.lineTo(cx, cy + hh);
          ctx.lineTo(cx, cy + hh + 5);
          ctx.lineTo(xOuter, cy + 5);
          ctx.closePath();
          ctx.fill();
          if (wallH > 16 && (hash % 5 === 0)) {
            ctx.fillStyle = 'rgba(45, 212, 191, 0.72)';
            ctx.fillRect(Math.round((xOuter + cx) * 0.5 - 3), Math.round(cy + hh * 0.5 + 10), 6, 4);
          }
        } else {
          // Burnished brass girder + occasional glowing forge vent
          ctx.fillStyle = isLeft ? '#d97706' : '#92400e';
          ctx.beginPath();
          ctx.moveTo(xOuter, cy);
          ctx.lineTo(cx, cy + hh);
          ctx.lineTo(cx, cy + hh + 5);
          ctx.lineTo(xOuter, cy + 5);
          ctx.closePath();
          ctx.fill();
          if (wallH > 16 && (hash % 5 === 0)) {
            ctx.fillStyle = 'rgba(251, 146, 60, 0.85)';
            ctx.fillRect(Math.round((xOuter + cx) * 0.5 - 4), Math.round(cy + hh * 0.5 + 10), 8, 4);
          }
        }
      } else if (isGrassCliff) {
        // Lush overhanging scalloped grass turf lip + contact shadow strip
        const turfLipH = 5;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
        ctx.beginPath();
        ctx.moveTo(xOuter, cy + turfLipH);
        ctx.lineTo(cx, cy + hh + turfLipH);
        ctx.lineTo(cx, cy + hh + turfLipH + 3);
        ctx.lineTo(xOuter, cy + turfLipH + 3);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = isLeft ? pal.turfL : pal.turfR;
        ctx.beginPath();
        ctx.moveTo(xOuter, cy);
        ctx.lineTo(cx, cy + hh);
        ctx.lineTo(cx, cy + hh + turfLipH);
        ctx.lineTo(xOuter + dxSlope * 0.72, cy + dySlope * 0.72 + turfLipH + 2);
        ctx.lineTo(xOuter + dxSlope * 0.48, cy + dySlope * 0.48 + turfLipH);
        ctx.lineTo(xOuter + dxSlope * 0.25, cy + dySlope * 0.25 + turfLipH + 2);
        ctx.lineTo(xOuter, cy + turfLipH);
        ctx.closePath();
        ctx.fill();
      } else if (isObsidianCliff) {
        if (theme === 'citadel') {
          // Crisp cyan/magenta neon edge trim on Citadel cliff ledges
          ctx.fillStyle = isLeft ? 'rgba(56, 189, 248, 0.72)' : 'rgba(232, 121, 249, 0.56)';
          ctx.beginPath();
          ctx.moveTo(xOuter, cy);
          ctx.lineTo(cx, cy + hh);
          ctx.lineTo(cx, cy + hh + 2.5);
          ctx.lineTo(xOuter, cy + 2.5);
          ctx.closePath();
          ctx.fill();
        } else if ((theme === 'caverns' || theme === 'archives') && wallH > 14 && (hash % 4 === 0)) {
          // Glowing crystal / amber rune vein inside basalt cliff
          ctx.strokeStyle = theme === 'archives' ? 'rgba(251, 191, 36, 0.55)' : 'rgba(56, 189, 248, 0.55)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(xOuter + dxSlope * 0.35, cy + dySlope * 0.35 + 4);
          ctx.lineTo(xOuter + dxSlope * 0.65, cy + dySlope * 0.65 + wallH - 4);
          ctx.stroke();
        }
      } else if (isStoneCliff) {
        ctx.fillStyle = isLeft ? 'rgba(226, 232, 240, 0.20)' : 'rgba(148, 163, 184, 0.12)';
        ctx.beginPath();
        ctx.moveTo(xOuter, cy);
        ctx.lineTo(cx, cy + hh);
        ctx.lineTo(cx, cy + hh + 3);
        ctx.lineTo(xOuter, cy + 3);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();
    }

    // Crisp outer wall edge
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.24)';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.moveTo(xOuter, cy);
    ctx.lineTo(cx, cy + hh);
    ctx.lineTo(cx, cy + hh + wallH);
    ctx.stroke();
  };

  drawWallSide(true, leftH);
  drawWallSide(false, rightH);
}

function drawIsoBox(ctx, cx, cy, hw, hh, h, pal) {
  traceIsoDiamond(ctx, cx, cy, hw, hh);
  ctx.fillStyle = pal.top;
  ctx.fill();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.32)';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  if (h > 0) {
    ctx.beginPath();
    ctx.moveTo(cx - hw, cy);
    ctx.lineTo(cx, cy + hh);
    ctx.lineTo(cx, cy + hh + h);
    ctx.lineTo(cx - hw, cy + h);
    ctx.closePath();
    ctx.fillStyle = pal.left;
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx + hw, cy);
    ctx.lineTo(cx, cy + hh);
    ctx.lineTo(cx, cy + hh + h);
    ctx.lineTo(cx + hw, cy + h);
    ctx.closePath();
    ctx.fillStyle = pal.right;
    ctx.fill();
    ctx.stroke();
  }
}

function drawIsoBridgeTile(ctx, map, dynamicOverrides, x, y, cx, cy, elev, theme, time, pass = 'all') {
  const hw = ISO_HW;
  const hh = ISO_HH;
  const { groundTile } = getEffectiveTile(map, dynamicOverrides, x, y);
  const isBroken = groundTile === 'bridge_broken';

  const getTileG = (nx, ny) => {
    if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height) return null;
    return getEffectiveTile(map, dynamicOverrides, nx, ny).groundTile;
  };
  const isBridge = (g) => g === 'bridge_wood' || g === 'bridge_broken';
  const isLand = (g) => g !== null && g !== 'water' && g !== 'lava' && !isBridge(g);

  // Draw water/lava/obsidian underneath bridge at z = 0 (infer from neighboring liquid/floor first)
  const dropPx = Math.max(0, elev) * ISO_ELEV_PX;
  const neighbors = [getTileG(x - 1, y), getTileG(x + 1, y), getTileG(x, y - 1), getTileG(x, y + 1)];
  let underTile = null;
  if (neighbors.includes('lava')) underTile = 'lava';
  else if (neighbors.includes('water')) underTile = 'water';
  else if (neighbors.includes('obsidian_floor')) underTile = 'obsidian_floor';
  else underTile = (theme === 'foundry' || theme === 'bastion') ? 'lava' : (theme === 'highlands' ? 'water' : 'obsidian_floor');

  if (pass === 'all' || pass === 'under') {
    drawTexturedIsoTile(ctx, cx, cy + dropPx, hw, hh, 0, 0, underTile, tileHash(x, y), false, false, time, x, y, theme);
    if (pass === 'under') return;
  }

  const landW = isLand(getTileG(x - 1, y));
  const landE = isLand(getTileG(x + 1, y));
  const landN = isLand(getTileG(x, y - 1));
  const landS = isLand(getTileG(x, y + 1));
  const spansX = landW || landE || (!landN && !landS && (isBridge(getTileG(x - 1, y)) || isBridge(getTileG(x + 1, y))));

  const pal = getThemeTilePalette(groundTile, theme);
  const pilingCol = pal.piling || '#5d3a2f';
  const railCol = pal.rail || '#9c6644';
  const seamCol = pal.seam || 'rgba(62, 37, 29, 0.65)';
  const postH = Math.max(10, dropPx + 4);

  const drawPiling = (px, py) => {
    const rx = Math.round(px);
    const ry = Math.round(py);
    const rh = Math.round(postH);
    ctx.fillStyle = pilingCol;
    ctx.fillRect(rx, ry, 4, rh);
    if (underTile === 'water' || underTile === 'lava') {
      ctx.strokeStyle =
        underTile === 'water'
          ? 'rgba(224, 242, 254, 0.45)'
          : theme === 'bastion'
            ? 'rgba(94, 234, 212, 0.42)'
            : 'rgba(253, 186, 116, 0.42)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(rx + 2, ry + rh - 1, 4.5, 2.1, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  };

  if (pass === 'all' || pass === 'pilings') {
    if (!isBroken) {
      if (!spansX) {
        if (!isBridge(getTileG(x - 1, y))) drawPiling(cx - hw * 0.55, cy + 2);
        if (!isBridge(getTileG(x + 1, y))) drawPiling(cx + hw * 0.45, cy + 2);
      } else if (!isBridge(getTileG(x, y + 1))) {
        drawPiling(cx - 2, cy + hh * 0.65);
      }
    } else {
      if (landW) drawPiling(cx - hw * 0.24 - 2, cy - hh * 0.24 + 2);
      else if (landE) drawPiling(cx + hw * 0.24 - 2, cy + hh * 0.24 + 2);
      else if (landN) drawPiling(cx + hw * 0.24 - 2, cy - hh * 0.24 + 2);
      else if (landS) drawPiling(cx - hw * 0.24 - 2, cy + hh * 0.24 + 2);
    }
    if (pass === 'pilings') return;
  }

  if (!isBroken) {
    // Intact themed bridge deck with plank seams & guard posts
    drawIsoBox(ctx, cx, cy, hw, hh, 6, pal);

    // Individual plank/grate seams across bridge span
    ctx.strokeStyle = seamCol;
    ctx.lineWidth = 1.1;
    for (let i = 1; i <= 3; i++) {
      const t = i / 4;
      const pStart = spansX
        ? { x: cx + t * hw, y: cy - hh + t * hh }
        : { x: cx - t * hw, y: cy - hh + t * hh };
      const pEnd = spansX
        ? { x: cx + (t - 1) * hw, y: cy + t * hh }
        : { x: cx + (1 - t) * hw, y: cy + t * hh };
      ctx.beginPath();
      ctx.moveTo(pStart.x, pStart.y);
      ctx.lineTo(pEnd.x, pEnd.y);
      ctx.stroke();
    }

    // Side guard posts only along open water/lava/chasm outer edges
    const isOuterDrop = (nx, ny) => {
      const ng = getTileG(nx, ny);
      if (ng === 'water' || ng === 'lava') return true;
      if (!ng || isBridge(ng)) return false;
      return getTileElevation(map, nx, ny, ng) < elev - 0.5;
    };
    ctx.fillStyle = railCol;
    if (spansX) {
      if (isOuterDrop(x, y - 1)) {
        ctx.fillRect(Math.round(cx + hw * 0.35 - 2), Math.round(cy - hh * 0.65 - 6), 4, 7);
      }
      if (isOuterDrop(x, y + 1)) {
        ctx.fillRect(Math.round(cx - hw * 0.35 - 2), Math.round(cy + hh * 0.55 - 6), 4, 7);
      }
    } else {
      if (isOuterDrop(x - 1, y)) {
        ctx.fillRect(Math.round(cx - hw * 0.45 - 2), Math.round(cy - hh * 0.45 - 6), 4, 7);
      }
      if (isOuterDrop(x + 1, y)) {
        ctx.fillRect(Math.round(cx + hw * 0.45 - 2), Math.round(cy + hh * 0.45 - 6), 4, 7);
      }
    }
  } else {
    // Glowing translucent cyan/gold holographic blueprint bridge span (signals "solve trial to rebuild!")
    const pulse = 0.55 + 0.35 * Math.sin(time * 4.2 + x * 0.7 + y * 0.5);
    const bhw = hw * 0.88;
    const bhh = hh * 0.88;
    ctx.save();
    traceIsoDiamond(ctx, cx, cy, bhw, bhh);
    ctx.fillStyle = `rgba(56, 189, 248, ${(0.20 * pulse).toFixed(2)})`;
    ctx.fill();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = `rgba(125, 211, 252, ${(0.78 * pulse).toFixed(2)})`;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.setLineDash([]);

    // Holographic blueprint plank ribs aligned parallel to isometric edges
    ctx.strokeStyle = `rgba(253, 224, 71, ${(0.45 * pulse).toFixed(2)})`;
    ctx.lineWidth = 1.1;
    for (const t of [0.3, 0.7]) {
      const pStart = spansX
        ? { x: cx + t * bhw, y: cy - bhh + t * bhh }
        : { x: cx - t * bhw, y: cy - bhh + t * bhh };
      const pEnd = spansX
        ? { x: cx + (t - 1) * bhw, y: cy + t * bhh }
        : { x: cx + (1 - t) * bhw, y: cy + t * bhh };
      ctx.beginPath();
      ctx.moveTo(pStart.x, pStart.y);
      ctx.lineTo(pEnd.x, pEnd.y);
      ctx.stroke();
    }
    ctx.restore();

    // Neighbor-aware broken bridge shore stubs anchored flush to cliff edge (2*0.24 + 0.52 = 1.00)
    if (landW) {
      drawIsoBox(ctx, cx - hw * 0.24, cy - hh * 0.24, hw * 0.52, hh * 0.52, 6, pal);
    } else if (landE) {
      drawIsoBox(ctx, cx + hw * 0.24, cy + hh * 0.24, hw * 0.52, hh * 0.52, 6, pal);
    } else if (landN) {
      drawIsoBox(ctx, cx + hw * 0.24, cy - hh * 0.24, hw * 0.52, hh * 0.52, 6, pal);
    } else if (landS) {
      drawIsoBox(ctx, cx - hw * 0.24, cy + hh * 0.24, hw * 0.52, hh * 0.52, 6, pal);
    }
  }
}

// ==================== RICHER 2.5D ISOMETRIC PROPS ====================

function drawGateOuterPosts(ctx, cx, cy, postH, postPal, capColor, neighborMask) {
  const drawPost = (px, py) => {
    const topY = py - postH + 2;
    drawIsoBox(ctx, px, topY, 5.5, 2.75, postH, postPal);
    if (capColor) {
      ctx.fillStyle = capColor;
      ctx.fillRect(Math.round(px - 2), Math.round(topY - 1), 4, 2);
    }
  };
  if (!neighborMask) {
    drawPost(cx - 7, cy);
    drawPost(cx + 7, cy);
    return;
  }
  const { sameW, sameE, sameN, sameS, isNsGate = true } = neighborMask;
  if (isNsGate) {
    if (!sameS) {
      if (!sameW) drawPost(cx - 7, cy);
      if (!sameE) drawPost(cx + 7, cy);
    }
  } else if (!sameE) {
    if (!sameN) drawPost(cx + 7, cy - 4);
    if (!sameS) drawPost(cx - 7, cy + 4);
  }
}

function drawIsoProp(ctx, decorTile, cx, cy, x, y, time, theme = 'highlands', neighborMask = null) {
  if (!decorTile) return;
  const hw = ISO_HW;
  const hh = ISO_HH;

  const isWallTile = decorTile === 'stone_wall' || decorTile === 'ice_wall' || decorTile === 'obsidian_wall';

  // Ground contact shadow (skip under connected masonry walls & gates)
  if (!isWallTile && decorTile !== 'mossy_gate_closed' && decorTile !== 'mossy_gate_open') {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.26)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 1, 14, 7, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  if (isWallTile) {
    const pal = getThemeTilePalette(decorTile, theme);
    const wh = 24;
    const wy = cy - 22;
    const whw = hw * 1.02;
    const whh = hh * 1.02;

    // Seamless wall top & exposed front faces (draw only exposed sides if surrounded)
    traceIsoDiamond(ctx, cx, wy, whw, whh);
    ctx.fillStyle = pal.top;
    ctx.fill();

    const drawLeft = !neighborMask || !neighborMask.sameS;
    const drawRight = !neighborMask || !neighborMask.sameE;
    if (drawLeft) {
      ctx.beginPath();
      ctx.moveTo(cx - whw, wy);
      ctx.lineTo(cx, wy + whh);
      ctx.lineTo(cx, wy + whh + wh);
      ctx.lineTo(cx - whw, wy + wh);
      ctx.closePath();
      ctx.fillStyle = pal.left;
      ctx.fill();
    }
    if (drawRight) {
      ctx.beginPath();
      ctx.moveTo(cx + whw, wy);
      ctx.lineTo(cx, wy + whh);
      ctx.lineTo(cx, wy + whh + wh);
      ctx.lineTo(cx + whw, wy + wh);
      ctx.closePath();
      ctx.fillStyle = pal.right;
      ctx.fill();
    }

    if (decorTile === 'stone_wall') {
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.26)';
      ctx.lineWidth = 0.9;
      for (const dy of [8, 16]) {
        ctx.beginPath();
        ctx.moveTo(cx - whw, wy + dy);
        ctx.lineTo(cx, wy + whh + dy);
        ctx.lineTo(cx + whw, wy + dy);
        ctx.stroke();
      }
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(Math.round(cx - 10), Math.round(wy + 3), 6, 3);
    } else if (decorTile === 'ice_wall') {
      if (theme === 'archives') {
        // Warm golden rune filigree & carved teal arcane monolith bevels
        if (drawLeft) {
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(cx - whw + 1, wy + 1);
          ctx.lineTo(cx, wy + whh + 1);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.42)';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(cx - whw + 2, wy + 11);
          ctx.lineTo(cx - 2, wy + whh + 11);
          ctx.stroke();
        }
        if (drawRight) {
          ctx.strokeStyle = 'rgba(45, 212, 191, 0.58)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(cx, wy + whh + 1);
          ctx.lineTo(cx + whw - 1, wy + 1);
          ctx.stroke();
        }
        if ((x + y) % 3 === 0) {
          ctx.fillStyle = 'rgba(251, 191, 36, 0.14)';
          traceIsoDiamond(ctx, cx, wy, whw * 0.52, whh * 0.52);
          ctx.fill();
        }
      } else {
        // Moody sapphire-amethyst crystal frost facets with crisp edge speculars
        if (drawLeft) {
          ctx.strokeStyle = 'rgba(125, 211, 252, 0.62)';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(cx - whw + 1, wy + 1);
          ctx.lineTo(cx, wy + whh + 1);
          ctx.stroke();
        }
        if (drawRight) {
          ctx.strokeStyle = 'rgba(192, 132, 252, 0.48)';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(cx, wy + whh + 1);
          ctx.lineTo(cx + whw - 1, wy + 1);
          ctx.stroke();
        }
        if ((x + y) % 3 === 0) {
          ctx.fillStyle = 'rgba(125, 211, 252, 0.16)';
          traceIsoDiamond(ctx, cx, wy, whw * 0.52, whh * 0.52);
          ctx.fill();
        }
      }
    } else if (decorTile === 'obsidian_wall') {
      // Crisp cyan/magenta neon edge trims ONLY along exposed cliff walls!
      if (drawLeft) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cx - whw + 1, wy + 1);
        ctx.lineTo(cx, wy + whh + 1);
        ctx.stroke();
      }
      if (drawRight) {
        ctx.strokeStyle = 'rgba(232, 121, 249, 0.68)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cx, wy + whh + 1);
        ctx.lineTo(cx + whw - 1, wy + 1);
        ctx.stroke();
      }
    }
    return;
  }

  if (decorTile === 'mossy_gate_closed' || decorTile === 'mossy_gate_open') {
    const isOpen = decorTile === 'mossy_gate_open';
    const sameE = neighborMask ? neighborMask.sameE : false;
    const sameS = neighborMask ? neighborMask.sameS : false;
    const postPal =
      theme === 'citadel'
        ? getThemeTilePalette('obsidian_wall', theme)
        : theme === 'bastion'
          ? { top: '#94a3b8', left: '#475569', right: '#334155' }
          : theme === 'archives'
            ? getThemeTilePalette('ice_wall', theme)
            : theme === 'caverns'
              ? getThemeTilePalette('ice_wall', theme)
              : TILE_PALETTE.stone_wall;

    if (isOpen) {
      // Flat subtle unlocked rune threshold strip + low theme-matched outer post plinths
      const openRgb =
        theme === 'citadel'
          ? '56, 189, 248'
          : theme === 'archives'
            ? '251, 191, 36'
            : theme === 'caverns'
              ? '125, 211, 252'
              : '45, 212, 191';
      traceIsoDiamond(ctx, cx, cy, hw * 0.72, hh * 0.72);
      ctx.fillStyle = `rgba(${openRgb}, 0.11)`;
      ctx.fill();
      ctx.strokeStyle = `rgba(${openRgb}, 0.34)`;
      ctx.lineWidth = 1.1;
      ctx.stroke();

      drawGateOuterPosts(ctx, cx, cy, 8, postPal, `rgb(${openRgb})`, neighborMask);
      return;
    }

    const pulse = 0.65 + 0.35 * Math.sin(time * 5 + x * 0.6 + y * 0.4);
    const beamRgb =
      theme === 'citadel'
        ? '232, 121, 249'
        : theme === 'bastion'
          ? '45, 212, 191'
          : theme === 'archives'
            ? '251, 191, 36'
            : '248, 113, 113';

    // Draw carved stone/rune gatepost ONLY on single-row/single-col outer flanking gate posts
    drawGateOuterPosts(ctx, cx, cy, 22, postPal, `rgba(${beamRgb}, ${(0.9 * pulse).toFixed(2)})`, neighborMask);

    // Subtle glowing rune floor sigil across gate footprint
    traceIsoDiamond(ctx, cx, cy, hw * 0.72, hh * 0.72);
    ctx.fillStyle = `rgba(${beamRgb}, ${(0.18 * pulse).toFixed(2)})`;
    ctx.fill();

    // Draw clean isometric energy curtain ONLY along exposed front/back faces (no venetian-blind stripes!)
    const drawFaceL = !neighborMask || !sameS;
    const drawFaceR = !neighborMask || !sameE;
    if (drawFaceL) {
      ctx.fillStyle = `rgba(${beamRgb}, ${(0.22 * pulse).toFixed(2)})`;
      ctx.beginPath();
      ctx.moveTo(cx - hw * 0.85, cy - 18);
      ctx.lineTo(cx, cy + hh * 0.85 - 18);
      ctx.lineTo(cx, cy + hh * 0.85);
      ctx.lineTo(cx - hw * 0.85, cy);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = `rgba(${beamRgb}, ${(0.88 * pulse).toFixed(2)})`;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(cx - hw * 0.85, cy - 13);
      ctx.lineTo(cx, cy + hh * 0.85 - 13);
      ctx.moveTo(cx - hw * 0.85, cy - 6);
      ctx.lineTo(cx, cy + hh * 0.85 - 6);
      ctx.stroke();
    }
    if (drawFaceR) {
      ctx.fillStyle = `rgba(${beamRgb}, ${(0.22 * pulse).toFixed(2)})`;
      ctx.beginPath();
      ctx.moveTo(cx, cy + hh * 0.85 - 18);
      ctx.lineTo(cx + hw * 0.85, cy - 18);
      ctx.lineTo(cx + hw * 0.85, cy);
      ctx.lineTo(cx, cy + hh * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = `rgba(${beamRgb}, ${(0.88 * pulse).toFixed(2)})`;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(cx, cy + hh * 0.85 - 13);
      ctx.lineTo(cx + hw * 0.85, cy - 13);
      ctx.moveTo(cx, cy + hh * 0.85 - 6);
      ctx.lineTo(cx + hw * 0.85, cy - 6);
      ctx.stroke();
    }
    return;
  }

  if (decorTile === 'column') {
    // Classical ruined stone pillar with stepped plinth, fluted shaft & mossy vine
    drawIsoBox(ctx, cx, cy - 4, hw * 0.58, hh * 0.58, 7, TILE_PALETTE.column);
    drawIsoBox(ctx, cx, cy - 36, hw * 0.38, hh * 0.38, 32, {
      top: '#f8fafc',
      left: '#cbd5e1',
      right: '#64748b',
    });
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - 5, cy - 34);
    ctx.lineTo(cx - 5, cy - 6);
    ctx.moveTo(cx + 4, cy - 33);
    ctx.lineTo(cx + 4, cy - 6);
    ctx.stroke();
    drawIsoBox(ctx, cx, cy - 40, hw * 0.54, hh * 0.54, 6, TILE_PALETTE.column);
    if (theme === 'highlands') {
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(Math.round(cx - 8), Math.round(cy - 24), 5, 4);
      ctx.fillRect(Math.round(cx + 2), Math.round(cy - 15), 4, 3);
    }
    return;
  }

  if (decorTile === 'pine_tree') {
    // Tall 3-tier faceted low-poly evergreen pine with shaded trunk base
    drawIsoBox(ctx, cx, cy - 6, 5, 2.5, 7, { top: '#8d5b4c', left: '#6d4c41', right: '#4e342e' });
    ctx.fillStyle = '#6d4c41';
    ctx.fillRect(Math.round(cx - 3), Math.round(cy - 15), 6, 10);
    const tiers = [
      { yOff: 14, w: 20, h: 20 },
      { yOff: 27, w: 16, h: 18 },
      { yOff: 40, w: 12, h: 16 },
    ];
    for (const t of tiers) {
      const baseY = cy - t.yOff;
      const tipY = baseY - t.h;
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.moveTo(cx, tipY);
      ctx.lineTo(cx - t.w, baseY);
      ctx.lineTo(cx, baseY + 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#15803d';
      ctx.beginPath();
      ctx.moveTo(cx, tipY);
      ctx.lineTo(cx, baseY + 6);
      ctx.lineTo(cx + t.w, baseY);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
    return;
  }

  if (decorTile === 'tree') {
    ctx.fillStyle = '#6d4c41';
    ctx.fillRect(Math.round(cx - 4.5), Math.round(cy - 20), 9, 20);
    ctx.fillStyle = '#4e342e';
    ctx.fillRect(Math.round(cx), Math.round(cy - 20), 4.5, 20);
    const sway = Math.sin(time * 2.2 + x + y) * 1.1;
    const puffs = [
      { dx: -9, dy: -26, r: 14, c: '#1b4332' },
      { dx: 9, dy: -25, r: 13, c: '#2d6a4f' },
      { dx: 0, dy: -36, r: 15, c: '#40916c' },
      { dx: -4, dy: -40, r: 9, c: '#52b788' },
    ];
    for (const pf of puffs) {
      ctx.fillStyle = pf.c;
      ctx.beginPath();
      ctx.arc(cx + pf.dx + sway, cy + pf.dy, pf.r, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  if (decorTile === 'bush') {
    const lobes = [
      { dx: -6, dy: -6, r: 8, c: '#1b4332' },
      { dx: 6, dy: -5, r: 8, c: '#2d6a4f' },
      { dx: 0, dy: -10, r: 9, c: '#40916c' },
      { dx: -2, dy: -12, r: 5, c: '#52b788' },
    ];
    for (const lb of lobes) {
      ctx.fillStyle = lb.c;
      ctx.beginPath();
      ctx.arc(cx + lb.dx, cy + lb.dy, lb.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#fb7185';
    ctx.fillRect(Math.round(cx - 4), Math.round(cy - 11), 2, 2);
    ctx.fillRect(Math.round(cx + 3), Math.round(cy - 7), 2, 2);
    return;
  }

  if (decorTile === 'campfire') {
    // Warm radial firelight pool on the floor around campfire
    const floorGlow = ctx.createRadialGradient(cx, cy, 4, cx, cy, 42);
    floorGlow.addColorStop(0, 'rgba(251, 146, 60, 0.34)');
    floorGlow.addColorStop(0.55, 'rgba(249, 115, 22, 0.14)');
    floorGlow.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = floorGlow;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 42, 21, 0, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.fillStyle = i % 2 === 0 ? '#94a3b8' : '#64748b';
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * 9, cy - 2 + Math.sin(a) * 4.5, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy - 1);
    ctx.lineTo(cx + 8, cy - 5);
    ctx.moveTo(cx + 8, cy - 1);
    ctx.lineTo(cx - 8, cy - 5);
    ctx.stroke();

    const flick = Math.sin(time * 12 + x * 2) * 2;
    ctx.fillStyle = '#ea580c';
    ctx.beginPath();
    ctx.moveTo(cx - 6, cy - 4);
    ctx.lineTo(cx, cy - 19 - flick);
    ctx.lineTo(cx + 6, cy - 4);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(cx - 3.5, cy - 4);
    ctx.lineTo(cx + flick * 0.4, cy - 14 - flick * 0.5);
    ctx.lineTo(cx + 3.5, cy - 4);
    ctx.closePath();
    ctx.fill();

    const spY = (time * 18 + x * 7) % 16;
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(Math.round(cx + Math.sin(time * 7) * 4), Math.round(cy - 12 - spY), 2, 2);
    return;
  }

  if (decorTile === 'anvil') {
    drawIsoBox(ctx, cx, cy - 5, 10, 5, 6, { top: '#78350f', left: '#5d3a2f', right: '#3e251d' });
    ctx.fillStyle = '#334155';
    ctx.fillRect(Math.round(cx - 7), Math.round(cy - 11), 14, 6);
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.moveTo(cx - 14, cy - 15);
    ctx.lineTo(cx + 12, cy - 15);
    ctx.lineTo(cx + 10, cy - 9);
    ctx.lineTo(cx - 6, cy - 9);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(cx - 14, cy - 15);
    ctx.lineTo(cx - 4, cy - 19);
    ctx.lineTo(cx + 13, cy - 19);
    ctx.lineTo(cx + 12, cy - 15);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    return;
  }

  if (decorTile === 'chest_closed' || decorTile === 'chest_open') {
    const isOpen = decorTile === 'chest_open';
    const woodPal = { top: '#b45309', left: '#92400e', right: '#78350f' };
    drawIsoBox(ctx, cx, cy - 8, 12, 6, 9, woodPal);
    ctx.strokeStyle = isOpen ? '#a8a29e' : '#facc15';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx - 12, cy - 8);
    ctx.lineTo(cx, cy - 2);
    ctx.lineTo(cx + 12, cy - 8);
    ctx.stroke();
    if (!isOpen) {
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(Math.round(cx - 2), Math.round(cy - 5), 4, 4);
    } else {
      traceIsoDiamond(ctx, cx, cy - 8, 9, 4.5);
      ctx.fillStyle = '#1c1917';
      ctx.fill();
      drawIsoBox(ctx, cx - 3, cy - 14, 11, 5, 4, { top: '#92400e', left: '#78350f', right: '#451a03' });
    }
    return;
  }

  if (decorTile === 'statue') {
    drawIsoBox(ctx, cx, cy - 6, 13, 6.5, 7, TILE_PALETTE.statue);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(Math.round(cx - 6), Math.round(cy - 19), 12, 12);
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(cx - 11, cy - 17);
    ctx.lineTo(cx - 5, cy - 25);
    ctx.lineTo(cx, cy - 19);
    ctx.lineTo(cx + 6, cy - 26);
    ctx.lineTo(cx + 11, cy - 16);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(Math.round(cx - 4), Math.round(cy - 25), 8, 7);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(Math.round(cx - 4), Math.round(cy - 25), 8, 7);
    return;
  }

  if (decorTile === 'torch') {
    // Warm radial floor light pool (huge atmosphere boost in Caverns, Archives & Citadel!)
    const floorGlow = ctx.createRadialGradient(cx, cy, 3, cx, cy, 38);
    const tCol = theme === 'bastion' ? '45, 212, 191' : theme === 'citadel' ? '232, 121, 249' : '251, 146, 60';
    floorGlow.addColorStop(0, `rgba(${tCol}, 0.32)`);
    floorGlow.addColorStop(1, `rgba(${tCol}, 0)`);
    ctx.fillStyle = floorGlow;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 38, 19, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#5d3a2f';
    ctx.fillRect(Math.round(cx - 2), Math.round(cy - 16), 4, 16);
    ctx.fillStyle = '#475569';
    ctx.fillRect(Math.round(cx - 4), Math.round(cy - 17), 8, 3);
    const pulse = 4.5 + Math.sin(time * 10 + x) * 1.2;
    const glow = ctx.createRadialGradient(cx, cy - 20, 2, cx, cy - 20, 16);
    glow.addColorStop(0, 'rgba(253, 224, 71, 0.55)');
    glow.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - 16, cy - 36, 32, 32);
    ctx.fillStyle = theme === 'bastion' ? '#2dd4bf' : theme === 'citadel' ? '#e879f9' : '#f97316';
    ctx.beginPath();
    ctx.arc(cx, cy - 20, pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(cx, cy - 20, pulse * 0.55, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (decorTile === 'portal') {
    // Carved stone/rune archway + glowing ground ring + swirling vortex
    const pulse = 0.75 + 0.25 * Math.sin(time * 5);
    ctx.strokeStyle = `rgba(56, 189, 248, ${(0.55 * pulse).toFixed(2)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 1, 20, 10, 0, 0, Math.PI * 2);
    ctx.stroke();

    const archPal = theme === 'citadel' ? getThemeTilePalette('obsidian_wall', theme) : TILE_PALETTE.stone_wall;
    drawIsoBox(ctx, cx - 15, cy - 20, 5, 2.5, 22, archPal);
    drawIsoBox(ctx, cx + 15, cy - 20, 5, 2.5, 22, archPal);
    drawIsoBox(ctx, cx, cy - 38, 19, 4, 5, archPal);

    const pg = ctx.createRadialGradient(cx, cy - 17, 2, cx, cy - 17, 17);
    pg.addColorStop(0, 'rgba(224, 242, 254, 0.94)');
    pg.addColorStop(0.55, `rgba(56, 189, 248, ${(0.78 * pulse).toFixed(2)})`);
    pg.addColorStop(1, 'rgba(99, 102, 241, 0)');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.ellipse(cx, cy - 17, 13, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    return;
  }

  if (decorTile === 'vault_shrine') {
    drawIsoBox(ctx, cx, cy - 8, hw * 0.86, hh * 0.86, 10, TILE_PALETTE.stone_floor);
    drawIsoBox(ctx, cx, cy - 14, hw * 0.68, hh * 0.68, 6, { top: '#cbd5e1', left: '#94a3b8', right: '#475569' });
    const pulse = 0.45 + 0.35 * Math.sin(time * 4.5);
    ctx.strokeStyle = `rgba(244, 63, 94, ${pulse.toFixed(2)})`;
    ctx.lineWidth = 2;
    ctx.strokeRect(Math.round(cx - 18), Math.round(cy - 44), 36, 30);
    return;
  }

  if (decorTile === 'crystal_pillar') {
    // Glowing prism floor pool
    const cg = ctx.createRadialGradient(cx, cy, 3, cx, cy, 36);
    const cGlow = theme === 'archives' ? '251, 191, 36' : '56, 189, 248';
    cg.addColorStop(0, `rgba(${cGlow}, 0.32)`);
    cg.addColorStop(1, `rgba(${cGlow}, 0)`);
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 36, 18, 0, 0, Math.PI * 2);
    ctx.fill();

    const shards =
      theme === 'archives'
        ? [
            { dx: -7, h: 20, w: 6, cL: '#fde047', cR: '#b45309' },
            { dx: 7, h: 18, w: 5, cL: '#5eead4', cR: '#0f766e' },
            { dx: 0, h: 32, w: 8, cL: '#fef08a', cR: '#d97706' },
          ]
        : [
            { dx: -7, h: 20, w: 6, cL: '#38bdf8', cR: '#4338ca' },
            { dx: 7, h: 18, w: 5, cL: '#f0abfc', cR: '#7e22ce' },
            { dx: 0, h: 32, w: 8, cL: '#a5f3fc', cR: '#6d28d9' },
          ];
    for (const sh of shards) {
      const sx = cx + sh.dx;
      ctx.fillStyle = sh.cL;
      ctx.beginPath();
      ctx.moveTo(sx, cy - sh.h);
      ctx.lineTo(sx - sh.w, cy - 4);
      ctx.lineTo(sx, cy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = sh.cR;
      ctx.beginPath();
      ctx.moveTo(sx, cy - sh.h);
      ctx.lineTo(sx, cy);
      ctx.lineTo(sx + sh.w, cy - 4);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(sx, cy - sh.h);
      ctx.lineTo(sx, cy);
      ctx.stroke();
    }
    return;
  }

  if (decorTile === 'gear_prop') {
    // Bold upright angled cogwheel monument on stepped stone plinth
    const isBastion = theme === 'bastion';
    drawIsoBox(ctx, cx, cy - 5, 11, 5.5, 6, { top: '#94a3b8', left: '#64748b', right: '#334155' });
    ctx.save();
    ctx.translate(cx, cy - 20);
    ctx.scale(0.95, 0.85);
    ctx.rotate(time * 1.1 + x);
    ctx.fillStyle = isBastion ? '#94a3b8' : '#d97706';
    ctx.strokeStyle = isBastion ? '#1e293b' : '#78350f';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 8; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 4);
      ctx.fillRect(-3, -16, 6, 5);
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = isBastion ? '#5eead4' : '#fef08a';
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (decorTile === 'coral') {
    ctx.fillStyle = '#fb7185';
    ctx.fillRect(Math.round(cx - 2), Math.round(cy - 14), 4, 14);
    ctx.fillRect(Math.round(cx - 8), Math.round(cy - 11), 6, 3);
    ctx.fillRect(Math.round(cx - 8), Math.round(cy - 18), 3, 7);
    ctx.fillRect(Math.round(cx + 2), Math.round(cy - 12), 6, 3);
    ctx.fillRect(Math.round(cx + 5), Math.round(cy - 20), 3, 8);
    ctx.fillStyle = '#2dd4bf';
    ctx.fillRect(Math.round(cx - 9), Math.round(cy - 20), 4, 3);
    ctx.fillRect(Math.round(cx + 5), Math.round(cy - 22), 4, 3);
  }
}

function drawAuraParticles(ctx, cx, cy, auraKey, time, scale = 1) {
  if (!auraKey) return;
  const isPrism = auraKey === 'aura_prism';
  const isCrown = auraKey === 'aura_crown_64';
  const isCharisma = auraKey === 'aura_charisma_1';
  const colA = isCrown ? '#fde047' : isPrism ? '#c084fc' : isCharisma ? '#38bdf8' : '#fb923c';
  const colB = isCrown ? '#38bdf8' : isPrism ? '#38bdf8' : isCharisma ? '#facc15' : '#fef08a';

  ctx.save();
  ctx.strokeStyle = isCrown
    ? 'rgba(250, 204, 21, 0.58)'
    : isPrism
      ? 'rgba(192, 132, 252, 0.52)'
      : isCharisma
        ? 'rgba(56, 189, 248, 0.45)'
        : 'rgba(251, 146, 60, 0.48)';
  ctx.lineWidth = 1.6 * scale;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 18 * scale, 9 * scale, 0, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 4; i++) {
    const a = time * 3.2 + (i * Math.PI) / 2;
    const ox = Math.cos(a) * 18 * scale;
    const oy = Math.sin(a) * 8 * scale - (12 + ((i * 9 + time * 16) % 24)) * scale;
    ctx.fillStyle = i % 2 === 0 ? colA : colB;
    ctx.fillRect(Math.round(cx + ox - 2 * scale), Math.round(cy + oy - 2 * scale), Math.max(2, Math.round(4 * scale)), Math.max(2, Math.round(4 * scale)));
  }
  ctx.restore();
}

function drawNearestHighlightIso(ctx, cx, cy, time) {
  const pulse = 0.55 + 0.45 * Math.sin(time * 6);
  ctx.save();
  traceIsoDiamond(ctx, cx, cy, ISO_HW * 0.92, ISO_HH * 0.92);
  ctx.strokeStyle = `rgba(250, 204, 21, ${pulse.toFixed(2)})`;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.restore();
}

// ==================== 32-BIT ISOMETRIC 2.5D RENDERER ====================

export function renderIsometric32Bit(engine, ctx, dynamicOverrides, completed, openedChests, rescued) {
  const { map, hero, pip, save, time, canvas, nearestEntity } = engine;
  const W = canvas.width;
  const H = canvas.height;
  const theme = getBiomeTheme(map);

  // 1. Atmospheric biome sky, mountains, clouds & cavern/citadel horizon
  drawIsoBackdrop(ctx, W, H, hero, time, theme);

  const heroTileX = Math.min(map.width - 1, Math.max(0, Math.floor(hero.x)));
  const heroTileY = Math.min(map.height - 1, Math.max(0, Math.floor(hero.y)));
  const heroGround = getEngineGroundTile(engine, heroTileX, heroTileY, dynamicOverrides, 'grass');
  const rawHeroElev = getTileElevation(map, heroTileX, heroTileY, heroGround);
  const camElev = getSmoothedIsoCamElev(engine, rawHeroElev);

  engine._cam3d = {
    eraKey: '32bit',
    mapId: map.id,
    heroElev: camElev,
    time,
  };

  const project = (wx, wy, wz = 1) => {
    const dx = wx - hero.x;
    const dy = wy - hero.y;
    const dz = wz - camElev;
    return {
      x: W * 0.5 + (dx - dy) * ISO_HW,
      y: H * 0.54 + (dx + dy) * ISO_HH - dz * ISO_ELEV_PX,
    };
  };

  const isoMeshProjector = (wx, wy, wz) => {
    const p = project(wx, wy, wz);
    return {
      sx: p.x,
      sy: p.y,
      closeness: wx + wy + (wz - camElev) * (ISO_ELEV_PX / 30) * 1.15,
    };
  };

  // Map entities by tile coordinate so chests reflect opened state and missing decor props render
  const entityByTile = new Map();
  for (const ent of map.entities || []) {
    entityByTile.set(`${ent.x},${ent.y}`, ent);
  }

  const radius = 18;
  const minX = Math.max(0, heroTileX - radius);
  const maxX = Math.min(map.width - 1, heroTileX + radius);
  const minY = Math.max(0, heroTileY - radius);
  const maxY = Math.min(map.height - 1, heroTileY + radius);

  const items = [];

  // 2. Terrain tiles & 2.5D props
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const { groundTile, decorTile: rawDecorTile } = getEffectiveTile(map, dynamicOverrides, x, y);
      const elev = getTileElevation(map, x, y, groundTile);
      const p = project(x + 0.5, y + 0.5, elev);
      if (p.x < -80 || p.x > W + 80 || p.y < -110 || p.y > H + 140) continue;

      const tileEnt = entityByTile.get(`${x},${y}`);
      let decorTile = rawDecorTile;
      if (tileEnt && tileEnt.type === 'chest' && openedChests.has(tileEnt.id)) {
        decorTile = 'chest_open';
      }

      // Compute neighbor elevations to eliminate cliff gaps & cull occluded wall height
      const getFrontElev = (nx, ny) => {
        if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height) return -0.6;
        const ng = getEffectiveTile(map, dynamicOverrides, nx, ny).groundTile;
        if (ng === 'bridge_wood' || ng === 'bridge_broken') return 0;
        return getTileElevation(map, nx, ny, ng);
      };
      const getBackElev = (nx, ny) => {
        if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height) return elev;
        const ng = getEffectiveTile(map, dynamicOverrides, nx, ny).groundTile;
        if (ng === 'bridge_wood' || ng === 'bridge_broken') return 0;
        return getTileElevation(map, nx, ny, ng);
      };

      const frontLeftElev = getFrontElev(x, y + 1);
      const frontRightElev = getFrontElev(x + 1, y);
      const backLeftElev = getBackElev(x - 1, y);
      const backRightElev = getBackElev(x, y - 1);

      const isLiquid = groundTile === 'water' || groundTile === 'lava';
      const leftDrop = elev - Math.min(elev, frontLeftElev);
      const rightDrop = elev - Math.min(elev, frontRightElev);

      const leftH = isLiquid
        ? (y === map.height - 1 || frontLeftElev < 0 ? 18 : 0)
        : (leftDrop > 0.05 || y === map.height - 1 || frontLeftElev < 0)
          ? Math.max(8, Math.round(leftDrop * ISO_ELEV_PX + (frontLeftElev < 0 ? 14 : 0)))
          : 0;
      const rightH = isLiquid
        ? (x === map.width - 1 || frontRightElev < 0 ? 18 : 0)
        : (rightDrop > 0.05 || x === map.width - 1 || frontRightElev < 0)
          ? Math.max(8, Math.round(rightDrop * ISO_ELEV_PX + (frontRightElev < 0 ? 14 : 0)))
          : 0;

      const shadowBackLeft = backLeftElev > elev;
      const shadowBackRight = backRightElev > elev;
      const hash = tileHash(x, y);

      // Compute neighbor wall/gate mask for seamless masonry & clean gateposts
      let neighborMask = null;
      const isWall = decorTile === 'stone_wall' || decorTile === 'ice_wall' || decorTile === 'obsidian_wall';
      const isGate = decorTile === 'mossy_gate_closed' || decorTile === 'mossy_gate_open';
      if (isWall || isGate) {
        const getNeighbor = (nx, ny) => (nx >= 0 && ny >= 0 && nx < map.width && ny < map.height)
          ? getEffectiveTile(map, dynamicOverrides, nx, ny)
          : null;
        const getD = (nx, ny) => getNeighbor(nx, ny)?.decorTile || null;
        const getE = (nx, ny) => {
          const nt = getNeighbor(nx, ny);
          return nt ? getTileElevation(map, nx, ny, nt.groundTile) : elev;
        };
        const isSolidFlank = (nx, ny) => {
          const nt = getNeighbor(nx, ny);
          if (!nt) return true;
          return nt.decorTile === 'stone_wall' || nt.decorTile === 'ice_wall' || nt.decorTile === 'obsidian_wall' ||
                 nt.groundTile === 'water' || nt.groundTile === 'lava';
        };
        const sameW = getD(x - 1, y) === decorTile;
        const sameE = getD(x + 1, y) === decorTile && (!isWall || getE(x + 1, y) >= elev - 0.05);
        const sameN = getD(x, y - 1) === decorTile;
        const sameS = getD(x, y + 1) === decorTile && (!isWall || getE(x, y + 1) >= elev - 0.05);
        neighborMask = {
          sameW,
          sameE,
          sameN,
          sameS,
          isNsGate: isGate && ((!sameW && isSolidFlank(x - 1, y)) || (!sameE && isSolidFlank(x + 1, y)) || (!isSolidFlank(x, y - 1) && !isSolidFlank(x, y + 1))),
        };
      }

      // Scenic Highlands 3D waterfalls on tall grass/flower cliff edges dropping directly to water
      const frontLeftGround = (y + 1 < map.height) ? getEffectiveTile(map, dynamicOverrides, x, y + 1).groundTile : null;
      const frontRightGround = (x + 1 < map.width) ? getEffectiveTile(map, dynamicOverrides, x + 1, y).groundTile : null;
      const canEmitWaterfall = groundTile === 'grass' || groundTile === 'grass_flower' || groundTile === 'flower_bed';
      const waterfallLeft = theme === 'highlands' && canEmitWaterfall && elev >= 2.0 && frontLeftGround === 'water' && leftH >= 24 && (x % 6 === 2);
      const waterfallRight = theme === 'highlands' && canEmitWaterfall && elev >= 2.0 && frontRightGround === 'water' && rightH >= 24 && (y % 6 === 3);

      if (groundTile === 'bridge_wood' || groundTile === 'bridge_broken') {
        const isFrontLiquid =
          frontLeftGround === 'water' || frontLeftGround === 'lava' ||
          frontRightGround === 'water' || frontRightGround === 'lava';
        const isBroken = groundTile === 'bridge_broken';
        const isLandTile = (g) => g && g !== 'water' && g !== 'lava' && g !== 'bridge_wood' && g !== 'bridge_broken';
        const frontLandStub = isBroken && (isLandTile(frontLeftGround) || isLandTile(frontRightGround));
        items.push({
          depth: x + y,
          draw: () => {
            drawIsoBridgeTile(ctx, map, dynamicOverrides, x, y, p.x, p.y, elev, theme, time, 'under');
          },
        });
        items.push({
          depth: isFrontLiquid && !frontLandStub ? x + y + 1.05 : x + y + 0.02,
          draw: () => {
            drawIsoBridgeTile(ctx, map, dynamicOverrides, x, y, p.x, p.y, elev, theme, time, 'pilings');
          },
        });
        items.push({
          depth: x + y + 0.04,
          draw: () => {
            drawIsoBridgeTile(ctx, map, dynamicOverrides, x, y, p.x, p.y, elev, theme, time, 'deck');
            if (decorTile) {
              drawIsoProp(ctx, decorTile, p.x, p.y, x, y, time, theme, neighborMask);
            }
          },
        });
      } else {
        items.push({
          depth: x + y,
          draw: () => {
            const waveY = groundTile === 'water' ? Math.sin(time * 3 + x * 0.8 + y * 0.7) * 1.1 : 0;
            drawTexturedIsoTile(
              ctx,
              p.x,
              p.y + waveY,
              ISO_HW,
              ISO_HH,
              leftH,
              rightH,
              groundTile,
              hash,
              shadowBackLeft,
              shadowBackRight,
              time,
              x,
              y,
              theme
            );

            // Animated 3D waterfall cascading down cliff face into water
            if (waterfallLeft || waterfallRight) {
              const isL = waterfallLeft;
              const wh = isL ? leftH : rightH;
              const xOuter = isL ? p.x - ISO_HW : p.x + ISO_HW;
              const dxS = isL ? ISO_HW : -ISO_HW;
              const x0 = xOuter + dxS * 0.25;
              const x1 = xOuter + dxS * 0.75;
              const y0 = p.y + ISO_HH * 0.25;
              const y1 = p.y + ISO_HH * 0.75;
              ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
              ctx.beginPath();
              ctx.moveTo(x0, y0);
              ctx.lineTo(x1, y1);
              ctx.lineTo(x1, y1 + wh);
              ctx.lineTo(x0, y0 + wh);
              ctx.closePath();
              ctx.fill();

              // Animated white foam streaks along cliff chute
              ctx.fillStyle = 'rgba(224, 242, 254, 0.88)';
              const flow = (time * 28 + x * 5 + y * 3) % Math.max(8, wh - 4);
              ctx.fillRect(Math.round((x0 + x1) * 0.5 - 3), Math.round((y0 + y1) * 0.5 + flow), 3, 6);
              ctx.fillRect(Math.round((x0 + x1) * 0.5 + 1), Math.round((y0 + y1) * 0.5 + ((flow + wh * 0.5) % Math.max(8, wh - 4))), 2, 5);
            }

            if (decorTile) {
              drawIsoProp(ctx, decorTile, p.x, p.y, x, y, time, theme, neighborMask);
            }
          },
        });

        // Draw waterfall base foam & splash mist AFTER front water tile (x + y + 1) so it never slices off
        if (waterfallLeft || waterfallRight) {
          const isL = waterfallLeft;
          const wh = isL ? leftH : rightH;
          const xOuter = isL ? p.x - ISO_HW : p.x + ISO_HW;
          const dxS = isL ? ISO_HW : -ISO_HW;
          const x0 = xOuter + dxS * 0.25;
          const x1 = xOuter + dxS * 0.75;
          const y0 = p.y + ISO_HH * 0.25;
          const y1 = p.y + ISO_HH * 0.75;
          items.push({
            depth: x + y + 1.15,
            draw: () => {
              // Seamless water-level cascade footer covering waveY seam
              ctx.fillStyle = 'rgba(125, 211, 252, 0.90)';
              ctx.beginPath();
              ctx.moveTo(x0, y0 + wh - 3);
              ctx.lineTo(x1, y1 + wh - 3);
              ctx.lineTo(x1, y1 + wh + 2);
              ctx.lineTo(x0, y0 + wh + 2);
              ctx.closePath();
              ctx.fill();

              const sx = (x0 + x1) * 0.5;
              const sy = (y0 + y1) * 0.5 + wh;
              const ripple = 1 + 0.14 * Math.sin(time * 5 + x + y);
              ctx.strokeStyle = 'rgba(224, 242, 254, 0.65)';
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.ellipse(sx, sy + 1, 13 * ripple, 5 * ripple, 0, 0, Math.PI * 2);
              ctx.stroke();

              ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
              ctx.beginPath();
              ctx.ellipse(sx, sy, 9.5, 3.8, 0, 0, Math.PI * 2);
              ctx.fill();
            },
          });
        }
      }
    }
  }

  // 3. Entities (3D NPCs, 3D Dragons, missing decor props like return portals/easter eggs, markers)
  for (const ent of map.entities || []) {
    if (Math.abs(ent.x - hero.x) > radius || Math.abs(ent.y - hero.y) > radius) continue;
    const { groundTile, decorTile } = getEffectiveTile(map, dynamicOverrides, ent.x, ent.y);
    const elev = getTileElevation(map, ent.x, ent.y, groundTile);
    const p = project(ent.x + 0.5, ent.y + 0.5, elev);
    const isSolved = ent.refId && completed.has(ent.refId);
    const isOpened = ent.type === 'chest' && openedChests.has(ent.id);
    const isRescued = ent.type === 'vault' && rescued.has(ent.refId);
    const isNear = nearestEntity && nearestEntity.id === ent.id;

    items.push({
      depth: ent.x + ent.y + 0.35,
      draw: () => {
        if (isNear) {
          drawNearestHighlightIso(ctx, p.x, p.y, time);
        }

        // Draw entity prop if map decor on that tile was empty (return portals, easter eggs, bonus trials)
        if (
          !decorTile &&
          (ent.type === 'portal' ||
            ent.type === 'workshop' ||
            ent.type === 'easter_egg' ||
            ent.type === 'bonus_trial' ||
            ent.type === 'skill_rune') &&
          ent.spriteKey
        ) {
          drawIsoProp(ctx, ent.spriteKey, p.x, p.y, ent.x, ent.y, time, theme);
        }

        if (ent.type === 'npc') {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
          ctx.beginPath();
          ctx.ellipse(p.x, p.y + 1, 18, 9, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
          ctx.beginPath();
          ctx.ellipse(p.x, p.y + 1, 12, 6, 0, 0, Math.PI * 2);
          ctx.fill();
          // Face slightly toward Hero when close, otherwise friendly 3/4 South-East
          const distToHero = Math.hypot(ent.x + 0.5 - hero.x, ent.y + 0.5 - hero.y);
          const npcYaw =
            distToHero < 4
              ? Math.atan2(hero.y - (ent.y + 0.5), hero.x - (ent.x + 0.5))
              : Math.PI * 0.35;
          const npcFaces = buildNpcModel(ent.spriteKey, { x: ent.x + 0.5, y: ent.y + 0.5, z: elev }, npcYaw, time);
          renderMesh(ctx, npcFaces, isoMeshProjector);
        } else if (ent.type === 'vault') {
          ctx.fillStyle = isRescued ? 'rgba(52, 211, 153, 0.28)' : 'rgba(244, 63, 94, 0.25)';
          ctx.beginPath();
          ctx.ellipse(p.x, p.y - 6, 24, 12, 0, 0, Math.PI * 2);
          ctx.fill();

          const dragonFaces = buildDragonModel(
            ent.spriteKey,
            { x: ent.x + 0.5, y: ent.y + 0.5, z: elev + 0.45 },
            Math.PI * 0.42,
            time,
            isRescued
          );
          renderMesh(ctx, dragonFaces, isoMeshProjector);

          // Isometric glowing holographic prism cage around trapped vault dragon
          if (!isRescued) {
            const pulse = 0.55 + 0.35 * Math.sin(time * 5);
            ctx.save();
            ctx.strokeStyle = `rgba(56, 189, 248, ${pulse.toFixed(2)})`;
            ctx.lineWidth = 1.6;
            const cw = 22;
            const ch = 11;
            const baseY = p.y - 8;
            const topY = p.y - 52;
            traceIsoDiamond(ctx, p.x, topY, cw, ch);
            ctx.stroke();
            for (const [vx, vy] of [[0, -ch], [cw, 0], [0, ch], [-cw, 0]]) {
              ctx.beginPath();
              ctx.moveTo(p.x + vx, topY + vy);
              ctx.lineTo(p.x + vx, baseY + vy);
              ctx.stroke();
            }
            ctx.restore();
          }
        }

        // Floating objective / status markers
        if (ent.type === 'trial' && !isSolved) {
          const bob = Math.sin(time * 6 + ent.x) * 3;
          ctx.fillStyle = '#facc15';
          ctx.beginPath();
          ctx.arc(p.x, p.y - 36 + bob, 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.fillStyle = '#0f172a';
          ctx.font = 'bold 12px monospace';
          ctx.textAlign = 'center';
          ctx.fillText('!', p.x, p.y - 32 + bob);
        } else if (ent.type === 'bonus_trial' && !isSolved) {
          const bob = Math.sin(time * 5 + ent.x) * 3;
          ctx.fillStyle = '#c084fc';
          ctx.beginPath();
          ctx.arc(p.x, p.y - 34 + bob, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 11px monospace';
          ctx.textAlign = 'center';
          ctx.fillText('★', p.x, p.y - 30 + bob);
        } else if (ent.type === 'skill_rune' && !isSolved) {
          // Teal Skill Rune: a star when open, a lock until the lesson it repeats is solved
          const open = !ent.requiredTrialId || completed.has(ent.requiredTrialId);
          const bob = open ? Math.sin(time * 5 + ent.x) * 3 : 0;
          ctx.fillStyle = open ? '#14b8a6' : 'rgba(100, 116, 139, 0.6)';
          ctx.beginPath();
          ctx.arc(p.x, p.y - 34 + bob, open ? 8 : 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.font = `bold ${open ? 11 : 9}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText(open ? '✦' : '🔒', p.x, p.y - 30 + bob);
        } else if (ent.type === 'chest' && !isOpened) {
          // Crisp custom faceted PS1 diamond sparkle instead of OS emoji!
          const bob = Math.sin(time * 4.5 + ent.x) * 2.5;
          const dx = p.x;
          const dy = p.y - 24 + bob;
          const spin = 0.72 + 0.28 * Math.abs(Math.cos(time * 2.6 + ent.x));
          const dw = 6 * spin;
          ctx.fillStyle = '#67e8f9';
          ctx.beginPath();
          ctx.moveTo(dx, dy - 7);
          ctx.lineTo(dx - dw, dy);
          ctx.lineTo(dx, dy + 6);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#0284c7';
          ctx.beginPath();
          ctx.moveTo(dx, dy - 7);
          ctx.lineTo(dx, dy + 6);
          ctx.lineTo(dx + dw, dy);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(Math.round(dx - 1), Math.round(dy - 5), 2, 2);
        }
      },
    });
  }

  // 4. 3D Pip Companion
  const pipTileX = Math.min(map.width - 1, Math.max(0, Math.floor(pip.x)));
  const pipTileY = Math.min(map.height - 1, Math.max(0, Math.floor(pip.y)));
  const pipGround = getEngineGroundTile(engine, pipTileX, pipTileY, dynamicOverrides, 'grass');
  const pipElev = getTileElevation(map, pipTileX, pipTileY, pipGround);
  const pp = project(pip.x, pip.y, pipElev);
  const pipYaw = getSmoothedYaw(pip, time);

  items.push({
    depth: pip.x + pip.y + 0.28,
    draw: () => {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
      ctx.beginPath();
      ctx.ellipse(pp.x, pp.y + 1, 14, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.30)';
      ctx.beginPath();
      ctx.ellipse(pp.x, pp.y + 1, 9, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();

      const pipFaces = buildPipModel(save.appearance, { x: pip.x, y: pip.y, z: pipElev + 0.14 }, pipYaw, time, {
        xyScale: 1.14,
        zScale: ISO_MODEL_Z_SCALE * 1.14,
      });
      renderMesh(ctx, pipFaces, isoMeshProjector);

      // Floating cyan magic bits around Pip (matches concept art!)
      for (let i = 0; i < 3; i++) {
        const a = time * 2.8 + i * 2.1;
        const sx = pp.x + Math.cos(a) * 16;
        const sy = pp.y - 24 + Math.sin(a * 1.4) * 7;
        ctx.fillStyle = i % 2 === 0 ? '#5eead4' : '#38bdf8';
        ctx.fillRect(Math.round(sx), Math.round(sy), 3, 3);
      }
    },
  });

  // 5. 3D Modular Hero
  const hp = project(hero.x, hero.y, rawHeroElev);
  const heroYaw = getSmoothedYaw(hero, time);
  const walkPhase = hero.moving ? time * 13 : 0;

  items.push({
    depth: hero.x + hero.y + 0.32,
    draw: () => {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.18)';
      ctx.beginPath();
      ctx.ellipse(hp.x, hp.y + 2, 19, 9.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.36)';
      ctx.beginPath();
      ctx.ellipse(hp.x, hp.y + 2, 13, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();

      const heroFaces = buildHeroModel(
        save.appearance,
        { x: hero.x, y: hero.y, z: rawHeroElev },
        heroYaw,
        walkPhase,
        Boolean(hero.moving),
        time,
        { xyScale: 1.12, zScale: ISO_MODEL_Z_SCALE * 1.12 }
      );
      renderMesh(ctx, heroFaces, isoMeshProjector);

      drawAuraParticles(ctx, hp.x, hp.y, save.appearance?.aura, time, 1.1);
    },
  });

  items.sort((a, b) => a.depth - b.depth);
  for (const it of items) it.draw();

  // 6. Subtle Biome Ambient Particles + Soft Edge-of-World Atmospheric Haze
  const hazeGrad = ctx.createLinearGradient(0, H * 0.78, 0, H);
  const hazeColor =
    theme === 'foundry'
      ? '67, 20, 7'
      : theme === 'bastion'
        ? '12, 25, 38'
        : theme === 'archives'
          ? '9, 20, 35'
          : theme === 'caverns'
            ? '8, 10, 24'
            : theme === 'citadel'
              ? '20, 13, 51'
              : '26, 47, 42';
  hazeGrad.addColorStop(0, `rgba(${hazeColor}, 0)`);
  hazeGrad.addColorStop(1, `rgba(${hazeColor}, 0.28)`);
  ctx.fillStyle = hazeGrad;
  ctx.fillRect(0, H * 0.78, W, H * 0.22);

  const particleCol =
    theme === 'foundry'
      ? '251, 146, 60'
      : theme === 'bastion'
        ? '94, 234, 212'
        : theme === 'archives'
          ? '253, 224, 71'
          : theme === 'caverns'
            ? '103, 232, 249'
            : theme === 'citadel'
              ? '232, 121, 249'
              : '254, 240, 138';
  for (let i = 0; i < 16; i++) {
    const h = tileHash(i + 7, 131);
    const px = ((h % W) + Math.sin(time * 0.9 + i) * 28 + W) % W;
    const py = (((h >>> 8) % H) - time * 14 * ((i % 3) + 1) * 0.4 + H * 4) % H;
    const a = 0.25 + 0.4 * Math.abs(Math.sin(time * 3 + i));
    ctx.fillStyle = `rgba(${particleCol}, ${a.toFixed(2)})`;
    ctx.fillRect(Math.round(px), Math.round(py), 3, 3);
  }
}

// ==================== 64-BIT N64 GOURAUD 3D RENDERER ====================

export function renderN643D(engine, ctx, dynamicOverrides, completed, openedChests, rescued) {
  const { map, hero, pip, save, time, canvas, nearestEntity } = engine;
  const W = canvas.width;
  const H = canvas.height;
  const horizonY = H * 0.36;

  // Classic Nintendo 64 vibrant cobalt sky + warm horizon fog
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY + 40);
  sky.addColorStop(0, '#1d4ed8');
  sky.addColorStop(0.65, '#38bdf8');
  sky.addColorStop(1, '#bae6fd');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Distant N64 low-poly mountain silhouette ring
  ctx.fillStyle = '#3b82f6';
  ctx.beginPath();
  ctx.moveTo(0, horizonY + 12);
  for (let i = 0; i <= 12; i++) {
    const mx = (W / 12) * i;
    const peak = (i % 2 === 0 ? 18 : 44) + Math.sin(i * 1.9) * 10;
    ctx.lineTo(mx, horizonY - peak);
  }
  ctx.lineTo(W, horizonY + 12);
  ctx.closePath();
  ctx.fill();

  const fogGrad = ctx.createLinearGradient(0, horizonY, 0, H);
  fogGrad.addColorStop(0, '#93c5fd');
  fogGrad.addColorStop(0.22, '#2d6a4f');
  fogGrad.addColorStop(1, '#143628');
  ctx.fillStyle = fogGrad;
  ctx.fillRect(0, horizonY, W, H - horizonY);

  const n64Proj = createN64Projection(engine);
  const project3D = n64Proj.project;
  const heroElev = n64Proj.heroElev;

  engine._cam3d = {
    eraKey: '64bit',
    mapId: map.id,
    heroElev,
    time,
  };

  const n64MeshProjector = (wx, wy, wz) => {
    const p = project3D(wx, wy, wz);
    if (!p) return null;
    return { sx: p.sx, sy: p.sy, closeness: -p.depth };
  };

  const polys = [];
  const minX = Math.max(0, Math.floor(hero.x) - 11);
  const maxX = Math.min(map.width - 1, Math.floor(hero.x) + 11);
  const minY = Math.max(0, Math.floor(hero.y) - 14);
  const maxY = Math.min(map.height - 1, Math.floor(hero.y) + 5);

  const entityByTile = new Map();
  for (const ent of map.entities || []) {
    entityByTile.set(`${ent.x},${ent.y}`, ent);
  }

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const { groundTile, decorTile: rawDecorTile } = getEffectiveTile(map, dynamicOverrides, x, y);
      const elev = getTileElevation(map, x, y, groundTile) * 0.75;
      const p00 = project3D(x, y, elev);
      const p10 = project3D(x + 1, y, elev);
      const p11 = project3D(x + 1, y + 1, elev);
      const p01 = project3D(x, y + 1, elev);
      if (!p00 || !p10 || !p11 || !p01) continue;
      const avgDepth = (p00.depth + p10.depth + p11.depth + p01.depth) * 0.25;
      const pal = TILE_PALETTE[groundTile] || TILE_PALETTE.grass;

      const tileEnt = entityByTile.get(`${x},${y}`);
      let decorTile = rawDecorTile;
      if (tileEnt && tileEnt.type === 'chest' && openedChests.has(tileEnt.id)) {
        decorTile = 'chest_open';
      }

      polys.push({
        depth: avgDepth + 0.2,
        draw: () => {
          const grad = ctx.createLinearGradient(p00.sx, p00.sy, p11.sx, p11.sy);
          grad.addColorStop(0, pal.top);
          grad.addColorStop(1, pal.left);
          ctx.beginPath();
          ctx.moveTo(p00.sx, p00.sy);
          ctx.lineTo(p10.sx, p10.sy);
          ctx.lineTo(p11.sx, p11.sy);
          ctx.lineTo(p01.sx, p01.sy);
          ctx.closePath();
          ctx.fillStyle = grad;
          ctx.fill();
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
          ctx.lineWidth = 0.8;
          ctx.stroke();

          const fogAlpha = Math.max(0, Math.min(0.65, (avgDepth - 9) / 14));
          if (fogAlpha > 0.02) {
            ctx.fillStyle = `rgba(147, 197, 253, ${fogAlpha.toFixed(2)})`;
            ctx.fill();
          }
        },
      });

      const effectiveDecor =
        decorTile ||
        (tileEnt &&
        (tileEnt.type === 'portal' ||
          tileEnt.type === 'workshop' ||
          tileEnt.type === 'easter_egg' ||
          tileEnt.type === 'bonus_trial' ||
          tileEnt.type === 'skill_rune')
          ? tileEnt.spriteKey
          : null);

      if (effectiveDecor) {
        const pc = project3D(x + 0.5, y + 0.5, elev);
        if (pc) {
          polys.push({
            depth: pc.depth - 0.05,
            draw: () => {
              const s = pc.scale;
              if (effectiveDecor === 'tree' || effectiveDecor === 'pine_tree') {
                ctx.fillStyle = '#78350f';
                ctx.fillRect(pc.sx - s * 0.14, pc.sy - s * 0.6, s * 0.28, s * 0.6);
                const g1 = ctx.createLinearGradient(pc.sx - s * 0.5, pc.sy - s * 1.6, pc.sx + s * 0.5, pc.sy - s * 0.4);
                g1.addColorStop(0, effectiveDecor === 'pine_tree' ? '#34d399' : '#4ade80');
                g1.addColorStop(1, '#14532d');
                ctx.fillStyle = g1;
                ctx.beginPath();
                ctx.moveTo(pc.sx, pc.sy - s * 1.85);
                ctx.lineTo(pc.sx - s * 0.52, pc.sy - s * 0.45);
                ctx.lineTo(pc.sx + s * 0.52, pc.sy - s * 0.45);
                ctx.closePath();
                ctx.fill();
              } else if (effectiveDecor === 'crystal_pillar') {
                const cg = ctx.createLinearGradient(pc.sx - s * 0.3, pc.sy - s * 1.6, pc.sx + s * 0.3, pc.sy);
                cg.addColorStop(0, '#f0abfc');
                cg.addColorStop(0.5, '#38bdf8');
                cg.addColorStop(1, '#4c1d95');
                ctx.fillStyle = cg;
                ctx.beginPath();
                ctx.moveTo(pc.sx, pc.sy - s * 1.65);
                ctx.lineTo(pc.sx + s * 0.34, pc.sy - s * 0.6);
                ctx.lineTo(pc.sx, pc.sy);
                ctx.lineTo(pc.sx - s * 0.34, pc.sy - s * 0.6);
                ctx.closePath();
                ctx.fill();
              } else if (effectiveDecor === 'column') {
                const cw = s * 0.46;
                const ch = s * 1.45;
                const cg = ctx.createLinearGradient(pc.sx - cw / 2, pc.sy - ch, pc.sx + cw / 2, pc.sy);
                cg.addColorStop(0, '#f8fafc');
                cg.addColorStop(1, '#64748b');
                ctx.fillStyle = cg;
                ctx.fillRect(pc.sx - cw / 2, pc.sy - ch, cw, ch);
                ctx.fillStyle = '#e2e8f0';
                ctx.fillRect(pc.sx - cw * 0.68, pc.sy - ch, cw * 1.36, s * 0.18);
                ctx.fillRect(pc.sx - cw * 0.68, pc.sy - s * 0.16, cw * 1.36, s * 0.16);
              } else if (
                effectiveDecor === 'stone_wall' ||
                effectiveDecor === 'mossy_gate_closed' ||
                effectiveDecor === 'vault_shrine' ||
                effectiveDecor === 'ice_wall' ||
                effectiveDecor === 'obsidian_wall'
              ) {
                const dpal = TILE_PALETTE[effectiveDecor] || TILE_PALETTE.stone_wall;
                const bh = effectiveDecor === 'vault_shrine' ? s * 1.4 : s * 1.05;
                const bw = s * 0.92;
                const grad = ctx.createLinearGradient(pc.sx - bw / 2, pc.sy - bh, pc.sx + bw / 2, pc.sy);
                grad.addColorStop(0, dpal.top);
                grad.addColorStop(1, dpal.right);
                ctx.fillStyle = grad;
                ctx.fillRect(pc.sx - bw / 2, pc.sy - bh, bw, bh);
                ctx.strokeStyle = 'rgba(15, 23, 42, 0.4)';
                ctx.lineWidth = 1.2;
                ctx.strokeRect(pc.sx - bw / 2, pc.sy - bh, bw, bh);
              } else if (effectiveDecor === 'anvil') {
                ctx.fillStyle = '#78350f';
                ctx.fillRect(pc.sx - s * 0.25, pc.sy - s * 0.25, s * 0.5, s * 0.25);
                ctx.fillStyle = '#64748b';
                ctx.fillRect(pc.sx - s * 0.35, pc.sy - s * 0.52, s * 0.7, s * 0.25);
              } else if (effectiveDecor === 'campfire') {
                ctx.fillStyle = '#78350f';
                ctx.fillRect(pc.sx - s * 0.28, pc.sy - s * 0.16, s * 0.56, s * 0.16);
                ctx.fillStyle = '#f97316';
                ctx.beginPath();
                ctx.moveTo(pc.sx - s * 0.22, pc.sy - s * 0.15);
                ctx.lineTo(pc.sx, pc.sy - s * 0.72);
                ctx.lineTo(pc.sx + s * 0.22, pc.sy - s * 0.15);
                ctx.closePath();
                ctx.fill();
              } else if (effectiveDecor === 'coral' || effectiveDecor === 'gear_prop' || effectiveDecor === 'statue' || effectiveDecor === 'bush') {
                const dpal = TILE_PALETTE[effectiveDecor];
                const bw = s * 0.62;
                const bh = s * 0.68;
                ctx.fillStyle = dpal.top;
                ctx.fillRect(pc.sx - bw / 2, pc.sy - bh, bw, bh);
                ctx.strokeStyle = dpal.right;
                ctx.strokeRect(pc.sx - bw / 2, pc.sy - bh, bw, bh);
              } else if (effectiveDecor === 'portal') {
                const pulse = 0.7 + 0.3 * Math.sin(time * 5);
                ctx.strokeStyle = `rgba(56, 189, 248, ${pulse.toFixed(2)})`;
                ctx.lineWidth = Math.max(2, s * 0.08);
                ctx.beginPath();
                ctx.ellipse(pc.sx, pc.sy - s * 0.75, s * 0.42, s * 0.68, 0, 0, Math.PI * 2);
                ctx.stroke();
              } else if (effectiveDecor === 'chest_closed' || effectiveDecor === 'chest_open') {
                const dpal = TILE_PALETTE[effectiveDecor];
                ctx.fillStyle = dpal.top;
                ctx.fillRect(pc.sx - s * 0.32, pc.sy - s * 0.46, s * 0.64, s * 0.46);
                ctx.strokeStyle = '#713f12';
                ctx.strokeRect(pc.sx - s * 0.32, pc.sy - s * 0.46, s * 0.64, s * 0.46);
              } else if (effectiveDecor === 'torch') {
                ctx.fillStyle = '#78350f';
                ctx.fillRect(pc.sx - s * 0.07, pc.sy - s * 0.75, s * 0.14, s * 0.75);
                ctx.fillStyle = '#fde047';
                ctx.beginPath();
                ctx.arc(pc.sx, pc.sy - s * 0.85, s * 0.18, 0, Math.PI * 2);
                ctx.fill();
              }
            },
          });
        }
      }
    }
  }

  // Entities in 3D space (reusing shared 3D NPC & Dragon meshes!)
  const n64Scale = { xyScale: 0.78, zScale: 0.78 };
  for (const ent of map.entities || []) {
    if (Math.abs(ent.x - hero.x) > 12 || Math.abs(ent.y - hero.y) > 15) continue;
    const g = getEngineGroundTile(engine, ent.x, ent.y, dynamicOverrides, 'grass');
    const elev = getTileElevation(map, ent.x, ent.y, g) * 0.75;
    const p = project3D(ent.x + 0.5, ent.y + 0.5, elev);
    if (!p) continue;
    const isSolved = ent.refId && completed.has(ent.refId);
    const isRescued = ent.type === 'vault' && rescued.has(ent.refId);
    const isNear = nearestEntity && nearestEntity.id === ent.id;

    polys.push({
      depth: p.depth - 0.15,
      draw: () => {
        const s = p.scale;
        if (isNear) {
          const pulse = 0.55 + 0.45 * Math.sin(time * 6);
          ctx.strokeStyle = `rgba(250, 204, 21, ${pulse.toFixed(2)})`;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.ellipse(p.sx, p.sy, s * 0.48, s * 0.20, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (ent.type === 'npc') {
          ctx.fillStyle = 'rgba(0,0,0,0.35)';
          ctx.beginPath();
          ctx.ellipse(p.sx, p.sy, s * 0.36, s * 0.15, 0, 0, Math.PI * 2);
          ctx.fill();
          const npcFaces = buildNpcModel(ent.spriteKey, { x: ent.x + 0.5, y: ent.y + 0.5, z: elev }, Math.PI / 2, time, n64Scale);
          renderMesh(ctx, npcFaces, n64MeshProjector, 'rgba(15, 23, 42, 0.24)');
        } else if (ent.type === 'vault') {
          ctx.fillStyle = 'rgba(0,0,0,0.38)';
          ctx.beginPath();
          ctx.ellipse(p.sx, p.sy, s * 0.48, s * 0.20, 0, 0, Math.PI * 2);
          ctx.fill();
          const dFaces = buildDragonModel(
            ent.spriteKey,
            { x: ent.x + 0.5, y: ent.y + 0.5, z: elev + 0.25 },
            Math.PI / 2,
            time,
            isRescued,
            { xyScale: 0.9, zScale: 0.9 }
          );
          renderMesh(ctx, dFaces, n64MeshProjector, 'rgba(15, 23, 42, 0.24)');
        }
        if (ent.type === 'trial' && !isSolved) {
          const bob = Math.sin(time * 6 + ent.x) * s * 0.12;
          ctx.fillStyle = '#facc15';
          ctx.beginPath();
          ctx.arc(p.sx, p.sy - s * 1.25 + bob, Math.max(6, s * 0.22), 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#0f172a';
          ctx.font = `bold ${Math.max(10, Math.round(s * 0.28))}px monospace`;
          ctx.textAlign = 'center';
          ctx.fillText('!', p.sx, p.sy - s * 1.16 + bob);
        } else if (ent.type === 'bonus_trial' && !isSolved) {
          const bob = Math.sin(time * 5 + ent.x) * s * 0.12;
          ctx.fillStyle = '#c084fc';
          ctx.beginPath();
          ctx.arc(p.sx, p.sy - s * 1.2 + bob, Math.max(6, s * 0.2), 0, Math.PI * 2);
          ctx.fill();
        } else if (ent.type === 'skill_rune' && !isSolved) {
          const open = !ent.requiredTrialId || completed.has(ent.requiredTrialId);
          const bob = open ? Math.sin(time * 5 + ent.x) * s * 0.12 : 0;
          ctx.fillStyle = open ? '#14b8a6' : 'rgba(100, 116, 139, 0.6)';
          ctx.beginPath();
          ctx.arc(p.sx, p.sy - s * 1.2 + bob, Math.max(6, s * 0.2), 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.font = `bold ${Math.max(9, Math.round(s * 0.24))}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText(open ? '✦' : '🔒', p.sx, p.sy - s * 1.12 + bob);
        }
      },
    });
  }

  // Pip in 3D
  const pipTileX = Math.min(map.width - 1, Math.max(0, Math.floor(pip.x)));
  const pipTileY = Math.min(map.height - 1, Math.max(0, Math.floor(pip.y)));
  const pipGround = getEngineGroundTile(engine, pipTileX, pipTileY, dynamicOverrides, 'grass');
  const pipElev = getTileElevation(map, pipTileX, pipTileY, pipGround) * 0.75;
  const pp = project3D(pip.x, pip.y, pipElev);
  const pipYaw = getSmoothedYaw(pip, time);
  if (pp) {
    polys.push({
      depth: pp.depth - 0.18,
      draw: () => {
        const s = pp.scale;
        ctx.fillStyle = 'rgba(0,0,0,0.32)';
        ctx.beginPath();
        ctx.ellipse(pp.sx, pp.sy, s * 0.28, s * 0.12, 0, 0, Math.PI * 2);
        ctx.fill();
        const pipFaces = buildPipModel(save.appearance, { x: pip.x, y: pip.y, z: pipElev }, pipYaw, time, n64Scale);
        renderMesh(ctx, pipFaces, n64MeshProjector, 'rgba(15, 23, 42, 0.24)');
      },
    });
  }

  // Hero in 3D
  const hp = project3D(hero.x, hero.y, heroElev);
  const heroYaw = getSmoothedYaw(hero, time);
  const walkPhase = hero.moving ? time * 13 : 0;
  if (hp) {
    polys.push({
      depth: hp.depth - 0.2,
      draw: () => {
        const s = hp.scale;
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        ctx.beginPath();
        ctx.ellipse(hp.sx, hp.sy, s * 0.36, s * 0.16, 0, 0, Math.PI * 2);
        ctx.fill();
        const heroFaces = buildHeroModel(
          save.appearance,
          { x: hero.x, y: hero.y, z: heroElev },
          heroYaw,
          walkPhase,
          Boolean(hero.moving),
          time,
          n64Scale
        );
        renderMesh(ctx, heroFaces, n64MeshProjector, 'rgba(15, 23, 42, 0.24)');
        drawAuraParticles(ctx, hp.sx, hp.sy, save.appearance?.aura, time, s / 48);
      },
    });
  }

  // Painter's algorithm: farthest first!
  polys.sort((a, b) => b.depth - a.depth);
  for (const poly of polys) poly.draw();

  // 64-Bit N64 Era HUD stamp
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.74)';
  ctx.fillRect(12, H - 34, 198, 22);
  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(t('map.label.64bitN64'), 20, H - 19);
  ctx.restore();
}

// ==================== 3D PORTRAIT, MODAL & CUTSCENE HELPERS ====================

const PORTRAIT_DIR_YAW = {
  down: Math.PI / 2 + 0.2,
  right: 0.32,
  left: Math.PI - 0.32,
  up: -Math.PI / 2 - 0.2,
};

function makePortraitProjector(cx, baseY, unitPx) {
  return (wx, wy, wz) => ({
    sx: cx + wx * unitPx,
    sy: baseY + wy * (unitPx * 0.30) - wz * (unitPx * 0.94),
    closeness: wy + wz * 0.32,
  });
}

function resolvePortraitTime(time) {
  if (typeof time === 'number' && Number.isFinite(time)) return time;
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now() / 1000;
  }
  return 0;
}

export function drawHero3DPortrait(ctx, appearance, direction = 'down', frameIndex = 0, dx = 0, dy = 0, dw = 48, dh = 48, time) {
  const t = resolvePortraitTime(time);
  const cx = dx + dw * 0.5;
  const baseY = dy + dh * 0.88;
  const unitPx = Math.min(dw, dh) * 0.50;
  const yaw = PORTRAIT_DIR_YAW[direction] ?? PORTRAIT_DIR_YAW.down;
  const isMoving = frameIndex > 0;
  const walkPhase = isMoving ? frameIndex * 1.15 : 0;

  ctx.save();
  // Ground shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
  ctx.beginPath();
  ctx.ellipse(cx, baseY + 1, unitPx * 0.44, unitPx * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();

  const faces = buildHeroModel(
    appearance || {},
    { x: 0, y: 0, z: 0 },
    yaw,
    walkPhase,
    isMoving,
    t,
    { xyScale: 1, zScale: 1 }
  );
  renderMesh(ctx, faces, makePortraitProjector(cx, baseY, unitPx), 'rgba(15, 23, 42, 0.55)');

  if (appearance?.aura) {
    drawAuraParticles(ctx, cx, baseY, appearance.aura, t, Math.max(0.45, unitPx / 26));
  }
  ctx.restore();
}

export function drawPip3DPortrait(ctx, appearance, direction = 'down', frameIndex = 0, dx = 0, dy = 0, dw = 32, dh = 32, time) {
  const t = resolvePortraitTime(time);
  const cx = dx + dw * 0.5;
  const baseY = dy + dh * 0.86;
  const unitPx = Math.min(dw, dh) * 0.72;
  const yaw = PORTRAIT_DIR_YAW[direction] ?? PORTRAIT_DIR_YAW.down;

  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.beginPath();
  ctx.ellipse(cx, baseY + 1, unitPx * 0.34, unitPx * 0.13, 0, 0, Math.PI * 2);
  ctx.fill();

  const faces = buildPipModel(
    appearance || {},
    { x: 0, y: 0, z: 0 },
    yaw,
    t + frameIndex * 0.15,
    { xyScale: 1, zScale: 1 }
  );
  renderMesh(ctx, faces, makePortraitProjector(cx, baseY, unitPx), 'rgba(15, 23, 42, 0.52)');

  // Tiny cyan magic bits
  const s = Math.max(0.5, unitPx / 22);
  for (let i = 0; i < 3; i++) {
    const a = t * 2.8 + i * 2.1;
    const sx = cx + Math.cos(a) * 11 * s;
    const sy = baseY - 14 * s + Math.sin(a * 1.4) * 4 * s;
    ctx.fillStyle = i % 2 === 0 ? '#5eead4' : '#38bdf8';
    ctx.fillRect(Math.round(sx), Math.round(sy), Math.max(1.5, 2 * s), Math.max(1.5, 2 * s));
  }
  ctx.restore();
}

export function drawNpc3DPortrait(ctx, spriteKey, dx = 0, dy = 0, dw = 48, dh = 48, time, opts = {}) {
  const t = resolvePortraitTime(time);
  const cx = dx + dw * 0.5;
  const isDragon = Boolean(DRAGON_PALETTES[spriteKey]);
  const baseY = dy + dh * (isDragon ? 0.84 : 0.88);
  const unitPx = Math.min(dw, dh) * (isDragon ? 0.44 : 0.50);
  const yaw =
    typeof opts.yaw === 'number'
      ? opts.yaw
      : PORTRAIT_DIR_YAW[opts.direction || 'down'] ?? PORTRAIT_DIR_YAW.down;

  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
  ctx.beginPath();
  ctx.ellipse(cx, baseY + 1, unitPx * (isDragon ? 0.56 : 0.44), unitPx * 0.18, 0, 0, Math.PI * 2);
  ctx.fill();

  const faces = isDragon
    ? buildDragonModel(spriteKey, { x: 0, y: 0, z: 0 }, yaw, t, Boolean(opts.rescued), { xyScale: 1, zScale: 1 })
    : buildNpcModel(spriteKey, { x: 0, y: 0, z: 0 }, yaw, t, { xyScale: 1, zScale: 1 });
  renderMesh(ctx, faces, makePortraitProjector(cx, baseY, unitPx), 'rgba(15, 23, 42, 0.52)');
  ctx.restore();
}

export function drawHeroAndPip3DPreview(canvas, appearance, eraKey = '32bit', direction = 'down', frameIndex = 0, time) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const t = resolvePortraitTime(time);

  ctx.clearRect(0, 0, w, h);

  // Subtle 32-bit isometric / 64-bit sky backdrop & floating stone/grass diorama plinth
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  if (eraKey === '64bit') {
    bg.addColorStop(0, 'rgba(29, 78, 216, 0.35)');
    bg.addColorStop(1, 'rgba(15, 23, 42, 0.15)');
  } else {
    bg.addColorStop(0, 'rgba(90, 155, 212, 0.28)');
    bg.addColorStop(0.65, 'rgba(243, 229, 171, 0.14)');
    bg.addColorStop(1, 'rgba(15, 23, 42, 0.20)');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Isometric stone & turf display pedestal
  const padX = w * 0.54;
  const padY = h * 0.78;
  const padW = w * 0.42;
  const padH = h * 0.16;
  drawIsoBox(ctx, padX, padY, padW, padH, Math.max(6, Math.round(h * 0.08)), {
    top: eraKey === '64bit' ? '#43a047' : '#57bd38',
    left: '#6d4c3d',
    right: '#4a3228',
  });

  const heroSize = Math.min(w * 0.56, h * 0.76);
  const pipSize = heroSize * 0.56;

  drawHero3DPortrait(
    ctx,
    appearance,
    direction,
    frameIndex,
    w * 0.42 - heroSize * 0.5,
    h * 0.79 - heroSize * 0.90,
    heroSize,
    heroSize,
    t
  );

  drawPip3DPortrait(
    ctx,
    appearance,
    direction,
    frameIndex,
    w * 0.76 - pipSize * 0.5,
    h * 0.79 - pipSize * 0.92,
    pipSize,
    pipSize,
    t
  );
}

/**
 * Cohesive 32-bit Isometric 2.5D / 64-bit N64 3D in-engine diorama stage for cutscenes
 * (uses real isometric cliffs, water, bridges, pine trees, columns, crystals & N64 Gouraud hills).
 */
export function drawCutscene3DStage(ctx, realmId, eraKey = '32bit', time = 0) {
  const theme = getBiomeTheme({ realmId });
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, 320, 148);
  ctx.clip();

  // 32-Bit Isometric 2.5D Diorama Stage (matches our overworld 32-bit renderer!)
  const sky = ctx.createLinearGradient(0, 0, 0, 110);
  if (theme === 'foundry') {
    sky.addColorStop(0, '#1d4ed8');
    sky.addColorStop(0.6, '#60a5fa');
    sky.addColorStop(1, '#fde68a');
  } else if (theme === 'bastion') {
    sky.addColorStop(0, '#0f172a');
    sky.addColorStop(0.55, '#1e3a5f');
    sky.addColorStop(1, '#2d6a78');
  } else if (theme === 'archives') {
    sky.addColorStop(0, '#050c1a');
    sky.addColorStop(1, '#0f2338');
  } else if (theme === 'caverns') {
    sky.addColorStop(0, '#070919');
    sky.addColorStop(1, '#1e1b4b');
  } else if (theme === 'citadel') {
    sky.addColorStop(0, '#050414');
    sky.addColorStop(1, '#261144');
  } else {
    sky.addColorStop(0, '#5a9bd4');
    sky.addColorStop(0.52, '#9fd3e8');
    sky.addColorStop(1, '#f3e5ab');
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 320, 148);

  if (theme === 'citadel' || theme === 'archives') {
    const stars = getStars(28, 1, 1);
    for (const s of stars) {
      const a = 0.35 + 0.55 * Math.abs(Math.sin(time * 2.5 + s.phase));
      ctx.fillStyle = theme === 'archives'
        ? `rgba(253, 224, 71, ${a.toFixed(2)})`
        : `rgba(224, 242, 254, ${a.toFixed(2)})`;
      ctx.fillRect(Math.round(s.x * 320), Math.round(s.y * 92), s.r, s.r);
    }
  } else if (theme === 'highlands' || theme === 'foundry' || theme === 'bastion') {
    ctx.fillStyle = theme === 'bastion' ? 'rgba(203, 213, 225, 0.38)' : 'rgba(255, 250, 235, 0.84)';
    for (let i = 0; i < 3; i++) {
      const cx = (((i * 120 + time * 4) % 380) + 380) % 380 - 30;
      const cy = 17 + (i % 2) * 14;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 22, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = theme === 'foundry' ? '#64748b' : theme === 'bastion' ? '#1b3147' : '#7388a1';
    ctx.beginPath();
    ctx.moveTo(0, 112);
    for (let i = 0; i <= 8; i++) {
      ctx.lineTo(i * 40, 72 - (tileHash(i + 20, 3) % 24));
    }
    ctx.lineTo(320, 112);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = theme === 'foundry' ? '#475569' : theme === 'bastion' ? '#142638' : '#365f4f';
    ctx.beginPath();
    ctx.moveTo(0, 112);
    for (let i = 0; i <= 10; i++) {
      ctx.lineTo(i * 32, 88 - (tileHash(i + 60, 7) % 14));
    }
    ctx.lineTo(320, 112);
    ctx.closePath();
    ctx.fill();
  }

  // Real isometric 2.5D terraced blocks tessellated seamlessly across the cutscene stage!
  const hw = 22;
  const hh = 11;
  const groundTile =
    theme === 'foundry' || theme === 'bastion'
      ? 'brass_floor'
      : theme === 'caverns' || theme === 'archives'
        ? 'obsidian_floor'
        : theme === 'citadel'
          ? 'star_tile'
          : 'grass';
  const pathTile =
    theme === 'highlands'
      ? 'dirt_path'
      : 'stone_floor';
  const liquidTile = (theme === 'foundry' || theme === 'bastion') ? 'lava' : theme === 'highlands' ? 'water' : 'obsidian_floor';

  // Background raised isometric cliff terrace (exact hw*2 spacing so diamonds tessellate without gaps!)
  for (let i = -1; i < 9; i++) {
    const bx = i * hw * 2;
    const isChannel = i === 3;
    const t = isChannel && (theme === 'highlands' || theme === 'foundry' || theme === 'bastion') ? liquidTile : groundTile;
    const terraceY = isChannel ? 105 : (i <= 1 || i >= 6 ? 90 : 98);
    drawTexturedIsoTile(ctx, bx, terraceY, hw, hh, 24, 24, t, tileHash(i, 2), false, false, time, i, 2, theme);
  }

  // Foreground interlocking staggered isometric stage rows
  for (let i = -1; i < 9; i++) {
    const bx = hw + i * hw * 2;
    const isCenter = i === 3;
    const tile = isCenter && theme === 'highlands' ? 'bridge_wood' : pathTile;
    drawTexturedIsoTile(ctx, bx, 113, hw, hh, 24, 24, tile, tileHash(i, 5), false, false, time, i, 5, theme);
  }
  for (let i = -1; i < 9; i++) {
    const bx = i * hw * 2;
    const isCenter = i === 3 || i === 4;
    const tile = isCenter && (theme === 'highlands' || theme === 'foundry' || theme === 'bastion') ? liquidTile : groundTile;
    drawTexturedIsoTile(ctx, bx, 124, hw, hh, 24, 24, tile, tileHash(i, 8), false, false, time, i, 8, theme);
  }
  for (let i = -1; i < 9; i++) {
    const bx = hw + i * hw * 2;
    drawTexturedIsoTile(ctx, bx, 135, hw, hh, 24, 24, groundTile, tileHash(i, 11), false, false, time, i, 11, theme);
  }

  // Authentic 32-bit 2.5D stage props flanking the scene (never overlapping actors)
  ctx.save();
  ctx.scale(0.82, 0.82);
  if (theme === 'foundry' || theme === 'bastion') {
    drawIsoProp(ctx, 'gear_prop', 32, 110, 1, 1, time, theme);
    drawIsoProp(ctx, 'column', 348, 108, 9, 1, time, theme);
  } else if (theme === 'caverns' || theme === 'archives' || theme === 'citadel') {
    drawIsoProp(ctx, 'crystal_pillar', 30, 112, 1, 1, time, theme);
    drawIsoProp(ctx, 'crystal_pillar', 352, 110, 9, 1, time, theme);
  } else {
    drawIsoProp(ctx, 'pine_tree', 28, 112, 1, 1, time, theme);
    drawIsoProp(ctx, 'column', 194, 116, 5, 1, time, theme);
    drawIsoProp(ctx, 'pine_tree', 358, 110, 9, 1, time, theme);
  }
  ctx.restore();

  ctx.restore();
}
