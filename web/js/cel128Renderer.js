// Zero-Dependency 128-Bit GameCube / PS2 Cel-Shaded 3D World Renderer
// Styled after The Legend of Zelda: The Wind Waker & Kingdom Hearts:
//  - Smooth continuous (W+1)x(H+1) organic rolling heightfield with sloped sea-cliffs (zero blocky grid!)
//  - Automatic slope-based cliff-rock blending + smooth vertex-splatted paths & world-space UVs
//  - Continuous Wind Waker turquoise ocean with scrolling spiral currents & automatic shoreline foam
//  - Multi-segment curved parabolic arched timber-and-stone bridges spanning water channels
//  - 2-pass inverted-hull dark-ink outlines + 3-band toon shading on Hero, Pip, NPCs & Dragons
//  - Wind-swaying puff-canopy trees, 3D meadow grass tufts, carved stone dragon monuments, waterfalls
//  - Vivid 128-bit skybox with cel-shaded cumulus clouds, distant islands & curling wind ribbons

import { t } from './i18n.js?v=20261201a';
import {
  CEL_ATLAS_GRID,
  CEL_CELL_CORE,
  CEL_CELL_PAD,
  CEL_CELL_SIZE,
  CEL_GROUND_TO_TEX,
  CEL_TEX,
  getCel128TextureAtlas,
} from './cel128Textures.js';
import {
  CEL_CHAR_FS,
  CEL_CHAR_STRIDE_FLOATS,
  CEL_CHAR_VS,
  CEL_OUTLINE_FS,
  CEL_OUTLINE_VS,
  CelCharMeshBuilder,
  buildHero128,
  buildNpc128,
  buildPip128,
  dirToYaw128,
} from './cel128Characters.js';

function lerpAngle(current, target, t) {
  let diff = ((target - current + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return current + diff * t;
}

// ---- Minimal 4x4 Column-Major Matrix Math ----
function mat4Perspective(fovRad, aspect, near, far) {
  const f = 1.0 / Math.tan(fovRad * 0.5);
  const nf = 1.0 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}

function mat4LookAt(eye, target, up) {
  let zx = eye[0] - target[0];
  let zy = eye[1] - target[1];
  let zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len; zy /= len; zz /= len;

  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len; xy /= len; xz /= len;

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
    1,
  ]);
}

function mat4Multiply(a, b) {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    const b0 = b[col * 4];
    const b1 = b[col * 4 + 1];
    const b2 = b[col * 4 + 2];
    const b3 = b[col * 4 + 3];
    out[col * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
    out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
    out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

function projectPoint(vp, x, y, z, width, height) {
  const cx = vp[0] * x + vp[4] * y + vp[8]  * z + vp[12];
  const cy = vp[1] * x + vp[5] * y + vp[9]  * z + vp[13];
  const cz = vp[2] * x + vp[6] * y + vp[10] * z + vp[14];
  const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
  if (cw <= 0.1) return null;
  const ndcX = cx / cw;
  const ndcY = cy / cw;
  const ndcZ = cz / cw;
  if (ndcZ < -1 || ndcZ > 1) return null;
  return {
    sx: (ndcX * 0.5 + 0.5) * width,
    sy: (0.5 - ndcY * 0.5) * height,
    scale: height / cw,
    depth: cw,
  };
}

const OCEAN_Y = -0.18;

// ---- 6 Dedicated 128-Bit Cel-Shaded Biome Themes ----
export const CEL128_BIOME_THEMES = {
  windcrest: {
    name: 'windcrest',
    skyTop: '#1d7cf2',
    skyMid: '#4ec5ff',
    skyHorizon: '#c9f3ff',
    mountainFar: '#6bb8e8',
    mountainNear: '#3d8cc4',
    cloudColor: '#ffffff',
    cloudShade: '#c6e8ff',
    windRibbon: 'rgba(255, 255, 255, 0.82)',
    fogColor: [0.76, 0.93, 0.99],
    fogStart: 16.0,
    fogEnd: 40.0,
    sunDir: [0.62, 0.56, 0.55],
    sunColor: [1.10, 1.05, 0.94],
    ambient: [0.50, 0.58, 0.70],
    cliffTex: CEL_TEX.CLIFF_ROCK,
    seaTex: CEL_TEX.WATER,
    seaTint: [1.0, 1.0, 1.0],
    seaMode: 0, // 0: ocean, 1: cloud sea, 2: astral sea
    hasWaterfalls: true,
    stars: false,
    windRibbons: true,
  },
  atoll: {
    name: 'atoll',
    skyTop: '#0ea5e9',
    skyMid: '#38d9f5',
    skyHorizon: '#dffcf8',
    mountainFar: '#54c2d8',
    mountainNear: '#2b95b3',
    cloudColor: '#fffdf7',
    cloudShade: '#bae6fd',
    windRibbon: 'rgba(255, 255, 255, 0.76)',
    fogColor: [0.80, 0.96, 0.96],
    fogStart: 16.5,
    fogEnd: 40.0,
    sunDir: [0.64, 0.60, 0.48],
    sunColor: [1.12, 1.06, 0.92],
    ambient: [0.52, 0.60, 0.68],
    cliffTex: CEL_TEX.SAND,
    seaTex: CEL_TEX.WATER,
    seaTint: [1.02, 1.06, 1.02],
    seaMode: 0,
    hasWaterfalls: false,
    stars: false,
    windRibbons: true,
  },
  canyon: {
    name: 'canyon',
    skyTop: '#2563eb',
    skyMid: '#60a5fa',
    skyHorizon: '#fde68a',
    mountainFar: '#93a5cf',
    mountainNear: '#6d7ea8',
    cloudColor: '#fffbeb',
    cloudShade: '#fed7aa',
    windRibbon: 'rgba(255, 251, 235, 0.74)',
    fogColor: [0.92, 0.86, 0.74],
    fogStart: 16.0,
    fogEnd: 40.0,
    sunDir: [0.68, 0.52, 0.52],
    sunColor: [1.14, 1.00, 0.82],
    ambient: [0.50, 0.50, 0.58],
    cliffTex: CEL_TEX.CLIFF_ROCK,
    seaTex: CEL_TEX.WATER,
    seaTint: [0.96, 1.00, 1.02],
    seaMode: 0,
    hasWaterfalls: true,
    stars: false,
    windRibbons: true,
  },
  falls: {
    name: 'falls',
    skyTop: '#1e3a8a',
    skyMid: '#38bdf8',
    skyHorizon: '#e0f2fe',
    mountainFar: '#6366f1',
    mountainNear: '#4338ca',
    cloudColor: '#f8fafc',
    cloudShade: '#bfdbfe',
    windRibbon: 'rgba(224, 242, 254, 0.76)',
    fogColor: [0.74, 0.88, 0.98],
    fogStart: 15.5,
    fogEnd: 39.0,
    sunDir: [0.56, 0.62, 0.55],
    sunColor: [1.02, 1.06, 1.12],
    ambient: [0.50, 0.56, 0.74],
    cliffTex: CEL_TEX.ICE_WALL,
    seaTex: CEL_TEX.WATER,
    seaTint: [0.94, 1.02, 1.08],
    seaMode: 0,
    hasWaterfalls: true,
    stars: false,
    windRibbons: true,
  },
  cloudspire: {
    name: 'cloudspire',
    skyTop: '#0f4c9c',
    skyMid: '#38a3f1',
    skyHorizon: '#fef3c7',
    mountainFar: '#93c5fd',
    mountainNear: '#60a5fa',
    cloudColor: '#fffdf5',
    cloudShade: '#bfdbfe',
    windRibbon: 'rgba(255, 252, 230, 0.92)',
    fogColor: [0.88, 0.94, 0.99],
    fogStart: 17.0,
    fogEnd: 42.0,
    sunDir: [0.64, 0.58, 0.50],
    sunColor: [1.14, 1.06, 0.90],
    ambient: [0.54, 0.62, 0.78],
    cliffTex: CEL_TEX.DRAGON_STONE,
    seaTex: CEL_TEX.CLOUD_FLOOR,
    seaTint: [0.92, 0.97, 1.04],
    seaMode: 1,
    hasWaterfalls: false,
    stars: false,
    windRibbons: true,
  },
  citadel: {
    name: 'citadel',
    skyTop: '#0c1028',
    skyMid: '#241b5e',
    skyHorizon: '#a855f7',
    mountainFar: '#5b21b6',
    mountainNear: '#3b0764',
    cloudColor: 'rgba(233, 213, 255, 0.58)',
    cloudShade: 'rgba(107, 33, 168, 0.52)',
    windRibbon: 'rgba(253, 224, 71, 0.72)',
    fogColor: [0.34, 0.24, 0.58],
    fogStart: 15.5,
    fogEnd: 39.0,
    sunDir: [0.58, 0.60, 0.55],
    sunColor: [1.16, 1.06, 0.94],
    ambient: [0.54, 0.50, 0.76],
    cliffTex: CEL_TEX.OBSIDIAN_WALL,
    seaTex: CEL_TEX.ASTRAL_SEA,
    seaTint: [0.92, 0.92, 1.08],
    seaMode: 2,
    hasWaterfalls: false,
    stars: true,
    windRibbons: true,
  },
};

export function pickCel128BiomeTheme(map) {
  const id = (map?.id || '').toLowerCase();
  const name = (map?.name || '').toLowerCase();
  if (id.includes('atoll') || id.includes('shallows') || id.includes('grotto') || name.includes('atoll')) {
    return CEL128_BIOME_THEMES.atoll;
  }
  if (id.includes('canyon') || id.includes('courtyard') || id.includes('foundry') || id.includes('ruins') || name.includes('sunstone')) {
    return CEL128_BIOME_THEMES.canyon;
  }
  if (id.includes('falls') || id.includes('cascade') || id.includes('hollow') || id.includes('observatory') || name.includes('prism')) {
    return CEL128_BIOME_THEMES.falls;
  }
  if (id.includes('cloud') || id.includes('sky') || id.includes('starbridge') || name.includes('cloudspire')) {
    return CEL128_BIOME_THEMES.cloudspire;
  }
  if (id.includes('citadel') || id.includes('sanctum') || id.includes('crypt') || id.includes('keep') || id.includes('throne') || id.includes('bastion')) {
    return CEL128_BIOME_THEMES.citadel;
  }
  return CEL128_BIOME_THEMES.windcrest;
}

// ---- Organic Cel-Shaded World Shaders ----
// Vertex stride: 15 floats -> pos(3) + norm(3) + uv(2) + tint(3) + texInfo(3: texA, texB, blend) + anim(1)
// anim flags:
//  -1: cutaway-eligible prop/wall
//   0: static prop/bridge/monument (uses explicit aUV)
//   1: continuous Wind Waker ocean sheet
//   2: lava
//   3: emissive (crystals, flames, portals)
//   4: waterfall
//   5: wind-swaying foliage / grass tufts
//   6: organic heightfield terrain (seamless world-space UVs + automatic slope cliff-rock + shoreline foam!)
const WORLD_STRIDE_FLOATS = 15;

const CEL_WORLD_VS = `
  precision highp float;
  attribute vec3 aPos;
  attribute vec3 aNorm;
  attribute vec2 aUV;
  attribute vec3 aColor;
  attribute vec3 aTexInfo;
  attribute float aAnim;

  uniform mat4 uVP;
  uniform float uTime;

  varying vec3 vNorm;
  varying vec2 vUV;
  varying vec3 vColor;
  varying vec3 vTexInfo;
  varying float vAnim;
  varying float vDepth;
  varying vec3 vWorldPos;

  void main() {
    vec3 pos = aPos;
    if (aAnim > 0.5 && aAnim < 1.5) {
      // Smooth rolling Wind Waker ocean swell
      pos.y += sin(uTime * 2.1 + pos.x * 0.72 + pos.z * 0.62) * 0.045
             + cos(uTime * 1.4 - pos.x * 0.48 + pos.z * 0.82) * 0.022;
    } else if (aAnim > 1.5 && aAnim < 2.5) {
      pos.y += sin(uTime * 1.8 + pos.x * 1.1 - pos.z * 1.3) * 0.035;
    } else if (aAnim > 4.5 && aAnim < 5.5) {
      // Gentle Wind Waker breeze swaying tree canopies & meadow grass tufts
      float breeze = sin(uTime * 2.5 + pos.x * 0.7 + pos.z * 0.5) * 0.055;
      pos.x += breeze;
      pos.z += breeze * 0.45;
    }
    vec4 clip = uVP * vec4(pos, 1.0);
    gl_Position = clip;
    vNorm = aNorm;
    vUV = aUV;
    vColor = aColor;
    vTexInfo = aTexInfo;
    vAnim = aAnim;
    vDepth = clip.w;
    vWorldPos = pos;
  }
`;

const CEL_WORLD_FS = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif
  uniform sampler2D uAtlas;
  uniform float uTime;
  uniform float uCliffTex;
  uniform float uSeaMode;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uAmbient;
  uniform vec3 uFogColor;
  uniform float uFogStart;
  uniform float uFogEnd;
  uniform vec3 uHeroPos;

  varying vec3 vNorm;
  varying vec2 vUV;
  varying vec3 vColor;
  varying vec3 vTexInfo;
  varying float vAnim;
  varying float vDepth;
  varying vec3 vWorldPos;

  const float GRID = ${CEL_ATLAS_GRID.toFixed(1)};
  const float PAD_UV = ${(CEL_CELL_PAD / CEL_CELL_SIZE).toFixed(6)};
  const float CORE_UV = ${(CEL_CELL_CORE / CEL_CELL_SIZE).toFixed(6)};
  const float OCEAN_LEVEL = ${OCEAN_Y.toFixed(3)};

  vec4 sampleSlot(float slot, vec2 uv) {
    float s = floor(slot + 0.5);
    float col = mod(s, GRID);
    float row = floor(s / GRID);
    vec2 f = fract(uv);
    vec2 cellUV = PAD_UV + f * CORE_UV;
    vec2 atlasUV = (vec2(col, row) + cellUV) / GRID;
    return texture2D(uAtlas, atlasUV);
  }

  void main() {
    // Clean foreground cutaway for walls/props directly between camera and Hero
    if (vAnim < -0.5) {
      float dz = vWorldPos.z - uHeroPos.z;
      float dy = vWorldPos.y - uHeroPos.y;
      if (dz > 0.25 && dy > 0.10) {
        float zMask = smoothstep(0.25, 0.75, dz);
        float yMask = smoothstep(0.10, 0.32, dy);
        float dx = abs(vWorldPos.x - uHeroPos.x);
        float xMask = 1.0 - smoothstep(3.6, 6.8, dx);
        float fade = zMask * yMask * xMask * 0.80;
        if (fade > 0.02) {
          vec2 p = mod(floor(gl_FragCoord.xy), 4.0);
          vec2 b2 = mod(p, 2.0);
          vec2 b4 = floor(p * 0.5);
          float t0 = mod(b2.x + b2.y, 2.0) * 2.0 + b2.y;
          float t1 = mod(b4.x + b4.y, 2.0) * 2.0 + b4.y;
          float bayer = (t0 * 4.0 + t1 + 0.5) / 16.0;
          if (fade > bayer) discard;
        }
      }
    }

    float nLen = length(vNorm);
    vec3 n = (nLen > 0.0001 ? vNorm / nLen : vec3(0.0, 1.0, 0.0));

    // ---- 1. Continuous Sea Sheet (Crisp Wind Waker Ocean, Cloud Sea, or Astral Nebula Sea) ----
    if (vAnim > 0.5 && vAnim < 1.5) {
      vec3 waterCol;
      if (uSeaMode > 1.5) {
        // Astral Nebula Sea (borderless starlight drift, zero grid lines)
        vec2 auv = vWorldPos.xz * 0.16 + vec2(uTime * 0.018, uTime * 0.012);
        waterCol = sampleSlot(vTexInfo.x, auv).rgb;
      } else if (uSeaMode > 0.5) {
        // Billowing Sunlit Cloud Sea (soft slow cloud drift, no water sparkles!)
        vec2 cuv = vWorldPos.xz * 0.14 + vec2(uTime * 0.025, uTime * 0.014);
        waterCol = sampleSlot(vTexInfo.x, cuv).rgb;
      } else {
        // Single-pass crisp Wind Waker turquoise ocean with bold white curling spirals!
        vec2 wuv = vWorldPos.xz * 0.20 + vec2(uTime * 0.045, uTime * 0.028);
        waterCol = sampleSlot(vTexInfo.x, wuv).rgb;
      }
      vec3 litW = waterCol * vColor * (uAmbient * 0.52 + uSunColor * 0.64);
      float fogTW = clamp((vDepth - uFogStart) / max(0.001, uFogEnd - uFogStart), 0.0, 1.0);
      fogTW = fogTW * fogTW * (3.0 - 2.0 * fogTW);
      gl_FragColor = vec4(mix(litW, uFogColor, fogTW * 0.94), 1.0);
      return;
    }

    // ---- 2. Organic Heightfield Terrain (Seamless World-Space UVs + Slope Cliffs + Shoreline Foam) ----
    vec3 texCol;
    float glowBoost = 0.0;

    if (vAnim > 5.5) {
      vec2 worldUV = vWorldPos.xz * 0.34;
      vec3 tA = sampleSlot(vTexInfo.x, worldUV).rgb;
      texCol = tA;
      if (vTexInfo.z > 0.01) {
        vec3 tB = sampleSlot(vTexInfo.y, worldUV).rgb;
        float blendT = smoothstep(0.18, 0.82, vTexInfo.z);
        texCol = mix(tA, tB, blendT);
      }

      // Bold organic sea-cliff blending on coastal & terraced slopes!
      float cliffMask = smoothstep(0.93, 0.72, n.y);
      if (cliffMask > 0.01) {
        vec2 cliffUV = vec2((vWorldPos.x + vWorldPos.z) * 0.30, -vWorldPos.y * 0.55);
        vec3 cliffCol = sampleSlot(uCliffTex, cliffUV).rgb;
        texCol = mix(texCol, cliffCol, cliffMask);
      }

      // Animated Wind Waker white shoreline foam ring (ocean realms only — skipped on Cloud Sea!)
      if (uSeaMode < 0.5) {
        float waveOffset = sin(uTime * 2.4 + vWorldPos.x * 1.1 + vWorldPos.z * 0.9) * 0.04;
        float shoreDist = vWorldPos.y - (OCEAN_LEVEL + waveOffset);
        if (shoreDist > -0.05 && shoreDist < 0.16) {
          float foam = 1.0 - smoothstep(0.06, 0.16, shoreDist);
          float crest = smoothstep(0.24, 0.52, foam);
          texCol = mix(texCol, vec3(0.94, 0.99, 1.00), crest * 0.90);
        }
      }
    } else {
      vec2 uvA = vUV;
      if (vAnim > 1.5 && vAnim < 2.5) {
        uvA = vUV + vec2(uTime * 0.06, -uTime * 0.05);
        glowBoost = 0.25 + 0.12 * sin(uTime * 4.0 + vUV.x * 3.0);
      } else if (vAnim > 2.5 && vAnim < 3.5) {
        glowBoost = 0.42 + 0.15 * sin(uTime * 5.0 + vWorldPos.x);
      } else if (vAnim > 3.5 && vAnim < 4.5) {
        uvA = vUV + vec2(0.0, -uTime * 0.85);
        glowBoost = 0.18;
      }
      texCol = sampleSlot(vTexInfo.x, uvA).rgb;
    }

    // Per-pixel 3-band GameCube cel shading
    vec3 sun = normalize(uSunDir);
    float ndl = dot(n, sun);
    float litBand = smoothstep(0.12, 0.24, ndl);
    float hiBand  = smoothstep(0.72, 0.86, ndl);

    vec3 shadowLight = uAmbient * vec3(0.84, 0.90, 1.06) + vec3(0.10, 0.14, 0.22);
    vec3 midLight    = uAmbient * 0.56 + uSunColor * 0.64;
    vec3 hiLight     = uAmbient * 0.56 + uSunColor * 0.80;

    vec3 celLight = mix(shadowLight, midLight, litBand);
    celLight = mix(celLight, hiLight, hiBand * 0.45);

    vec3 lit = texCol * vColor * celLight + texCol * glowBoost;

    float fogT = clamp((vDepth - uFogStart) / max(0.001, uFogEnd - uFogStart), 0.0, 1.0);
    fogT = fogT * fogT * (3.0 - 2.0 * fogT);
    vec3 rgb = mix(lit, uFogColor, fogT * 0.78);
    gl_FragColor = vec4(rgb, 1.0);
  }
`;

// Synchronized World-Prop Ink Outline Shader (matches wind sway, foreground Bayer cutaway & skips emissives!)
const CEL_PROP_OUTLINE_VS = `
  precision highp float;
  attribute vec3 aPos;
  attribute vec3 aNorm;
  attribute vec3 aColor;
  attribute float aAnim;

  uniform mat4 uVP;
  uniform float uTime;
  uniform float uOutlineWidth;

  varying float vDepth;
  varying float vAnim;
  varying vec3 vColor;
  varying vec3 vWorldPos;

  void main() {
    vec3 pos = aPos;
    if (aAnim > 4.5 && aAnim < 5.5) {
      float breeze = sin(uTime * 2.5 + pos.x * 0.7 + pos.z * 0.5) * 0.055;
      pos.x += breeze;
      pos.z += breeze * 0.45;
    }
    float nLen = length(aNorm);
    vec3 n = nLen > 0.0001 ? aNorm / nLen : vec3(0.0, 1.0, 0.0);
    vec4 baseClip = uVP * vec4(pos, 1.0);
    float distScale = clamp(baseClip.w * 0.105, 0.65, 2.2);
    vec3 extruded = pos + n * (uOutlineWidth * distScale);
    vec4 clip = uVP * vec4(extruded, 1.0);
    gl_Position = clip;
    vDepth = clip.w;
    vAnim = aAnim;
    vColor = aColor;
    vWorldPos = pos;
  }
`;

const CEL_PROP_OUTLINE_FS = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif
  uniform vec3 uInkColor;
  uniform vec3 uFogColor;
  uniform float uFogStart;
  uniform float uFogEnd;
  uniform vec3 uHeroPos;

  varying float vDepth;
  varying float vAnim;
  varying vec3 vColor;
  varying vec3 vWorldPos;

  void main() {
    // Never draw black ink shells around emissive flames, glowing crystals, or portals!
    if (vAnim > 2.5 && vAnim < 3.5) discard;
    // Match foreground Bayer cutaway so faded props never leave black outline ghosts over Hero!
    if (vAnim < -0.5) {
      float dz = vWorldPos.z - uHeroPos.z;
      float dy = vWorldPos.y - uHeroPos.y;
      if (dz > 0.25 && dy > 0.10) {
        float zMask = smoothstep(0.25, 0.75, dz);
        float yMask = smoothstep(0.10, 0.32, dy);
        float dx = abs(vWorldPos.x - uHeroPos.x);
        float xMask = 1.0 - smoothstep(3.6, 6.8, dx);
        float fade = zMask * yMask * xMask * 0.80;
        if (fade > 0.02) {
          vec2 p = mod(floor(gl_FragCoord.xy), 4.0);
          vec2 b2 = mod(p, 2.0);
          vec2 b4 = floor(p * 0.5);
          float t0 = mod(b2.x + b2.y, 2.0) * 2.0 + b2.y;
          float t1 = mod(b4.x + b4.y, 2.0) * 2.0 + b4.y;
          float bayer = (t0 * 4.0 + t1 + 0.5) / 16.0;
          if (fade > bayer) discard;
        }
      }
    }
    vec3 ink = mix(uInkColor, vColor * 0.22, 0.30);
    float fogT = clamp((vDepth - uFogStart) / max(0.001, uFogEnd - uFogStart), 0.0, 1.0);
    fogT = fogT * fogT * (3.0 - 2.0 * fogT);
    gl_FragColor = vec4(mix(ink, uFogColor, fogT * 0.72), 1.0);
  }
`;

// Contact shadow billboard shader
const SHADOW_VS = `
  precision highp float;
  attribute vec3 aPos;
  attribute vec2 aUV;
  uniform mat4 uVP;
  varying vec2 vUV;
  varying float vDepth;
  void main() {
    vec4 clip = uVP * vec4(aPos, 1.0);
    gl_Position = clip;
    vUV = aUV;
    vDepth = clip.w;
  }
`;

const SHADOW_FS = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif
  uniform sampler2D uTex;
  uniform float uFogStart;
  uniform float uFogEnd;
  varying vec2 vUV;
  varying float vDepth;
  void main() {
    vec4 c = texture2D(uTex, vUV);
    if (c.a < 0.04) discard;
    float fogT = clamp((vDepth - uFogStart) / max(0.001, uFogEnd - uFogStart), 0.0, 1.0);
    gl_FragColor = vec4(c.rgb, c.a * (1.0 - fogT * 0.7));
  }
`;

function compileProgram(gl, vsSrc, fsSrc) {
  const vs = gl.createShader(gl.VERTEX_SHADER);
  const fs = gl.createShader(gl.FRAGMENT_SHADER);
  if (!vs || !fs) return null;
  gl.shaderSource(vs, vsSrc);
  gl.compileShader(vs);
  gl.shaderSource(fs, fsSrc);
  gl.compileShader(fs);
  if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS) || !gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
    console.warn('Cel128 shader compile error:', gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs));
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.warn('Cel128 shader link error:', gl.getProgramInfoLog(prog));
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

// ---- World Mesh Builder ----
class CelWorldMeshBuilder {
  constructor() {
    this.data = [];
  }

  pushVert(x, y, z, nx, ny, nz, u, v, r, g, b, texA, texB, blend, anim) {
    this.data.push(x, y, z, nx, ny, nz, u, v, r, g, b, texA, texB, blend, anim);
  }

  addQuad(p0, p1, p2, p3, n, uv0, uv1, uv2, uv3, tint, texA, texB = 0, blend = 0, anim = 0) {
    const [r, g, b] = tint;
    const [nx, ny, nz] = n;
    this.pushVert(p0[0], p0[1], p0[2], nx, ny, nz, uv0[0], uv0[1], r, g, b, texA, texB, blend, anim);
    this.pushVert(p1[0], p1[1], p1[2], nx, ny, nz, uv1[0], uv1[1], r, g, b, texA, texB, blend, anim);
    this.pushVert(p2[0], p2[1], p2[2], nx, ny, nz, uv2[0], uv2[1], r, g, b, texA, texB, blend, anim);

    this.pushVert(p0[0], p0[1], p0[2], nx, ny, nz, uv0[0], uv0[1], r, g, b, texA, texB, blend, anim);
    this.pushVert(p2[0], p2[1], p2[2], nx, ny, nz, uv2[0], uv2[1], r, g, b, texA, texB, blend, anim);
    this.pushVert(p3[0], p3[1], p3[2], nx, ny, nz, uv3[0], uv3[1], r, g, b, texA, texB, blend, anim);
  }

  // Smooth per-vertex normal + per-vertex blend quad for organic terrain
  addSmoothQuad(p0, p1, p2, p3, n0, n1, n2, n3, b0, b1, b2, b3, texA, texB, anim = 6) {
    this.pushVert(p0[0], p0[1], p0[2], n0[0], n0[1], n0[2], 0, 1, 1, 1, 1, texA, texB, b0, anim);
    this.pushVert(p1[0], p1[1], p1[2], n1[0], n1[1], n1[2], 1, 1, 1, 1, 1, texA, texB, b1, anim);
    this.pushVert(p2[0], p2[1], p2[2], n2[0], n2[1], n2[2], 1, 0, 1, 1, 1, texA, texB, b2, anim);

    this.pushVert(p0[0], p0[1], p0[2], n0[0], n0[1], n0[2], 0, 1, 1, 1, 1, texA, texB, b0, anim);
    this.pushVert(p2[0], p2[1], p2[2], n2[0], n2[1], n2[2], 1, 0, 1, 1, 1, texA, texB, b2, anim);
    this.pushVert(p3[0], p3[1], p3[2], n3[0], n3[1], n3[2], 0, 0, 1, 1, 1, texA, texB, b3, anim);
  }

  addBox(cx, y0, cz, hx, h, hz, tex, tint = [1, 1, 1], anim = -1, topTex = tex) {
    const x0 = cx - hx, x1 = cx + hx;
    const y1 = y0 + h;
    const z0 = cz - hz, z1 = cz + hz;
    this.addQuad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], [0, 1], [1, 1], [1, 0], [0, 0], tint, topTex, 0, 0, anim);
    this.addQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], [0, 1], [1, 1], [1, 0], [0, 0], tint, tex, 0, 0, anim);
    this.addQuad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], [0, 1], [1, 1], [1, 0], [0, 0], tint, tex, 0, 0, anim);
    this.addQuad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], [0, 1], [1, 1], [1, 0], [0, 0], tint, tex, 0, 0, anim);
    this.addQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], [0, 1], [1, 1], [1, 0], [0, 0], tint, tex, 0, 0, anim);
  }

  addCylinder(cx, y0, cz, rBot, rTop, h, sides, tex, tint = [1, 1, 1], anim = -1) {
    const y1 = y0 + h;
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const nm = [Math.cos((a0 + a1) * 0.5), 0.25, Math.sin((a0 + a1) * 0.5)];
      const nl = Math.hypot(nm[0], nm[1], nm[2]) || 1;
      const n = [nm[0] / nl, nm[1] / nl, nm[2] / nl];
      const p0 = [cx + c0 * rBot, y0, cz + s0 * rBot];
      const p1 = [cx + c1 * rBot, y0, cz + s1 * rBot];
      const p2 = [cx + c1 * rTop, y1, cz + s1 * rTop];
      const p3 = [cx + c0 * rTop, y1, cz + s0 * rTop];
      this.addQuad(p1, p0, p3, p2, n, [(i + 1) / sides, 1], [i / sides, 1], [i / sides, 0], [(i + 1) / sides, 0], tint, tex, 0, 0, anim);
    }
  }

  addPuffSphere(cx, cy, cz, rx, ry, rz, sides, tex, tint = [1, 1, 1], anim = 5) {
    const rings = [
      { y: -ry,        r: 0.01 },
      { y: -ry * 0.55, r: 0.76 },
      { y:  0,         r: 1.00 },
      { y:  ry * 0.58, r: 0.74 },
      { y:  ry,        r: 0.01 },
    ];
    for (let ri = 0; ri < rings.length - 1; ri++) {
      const a = rings[ri], b = rings[ri + 1];
      for (let i = 0; i < sides; i++) {
        const t0 = (i / sides) * Math.PI * 2;
        const t1 = ((i + 1) / sides) * Math.PI * 2;
        const c0 = Math.cos(t0), s0 = Math.sin(t0);
        const c1 = Math.cos(t1), s1 = Math.sin(t1);
        const p0 = [cx + c0 * rx * a.r, cy + a.y, cz + s0 * rz * a.r];
        const p1 = [cx + c1 * rx * a.r, cy + a.y, cz + s1 * rz * a.r];
        const p2 = [cx + c1 * rx * b.r, cy + b.y, cz + s1 * rz * b.r];
        const p3 = [cx + c0 * rx * b.r, cy + b.y, cz + s0 * rz * b.r];
        const midY = (a.y + b.y) * 0.5 / (ry || 1);
        const midA = (t0 + t1) * 0.5;
        const n = [Math.cos(midA) * 0.8, midY, Math.sin(midA) * 0.8];
        const nl = Math.hypot(n[0], n[1], n[2]) || 1;
        this.addQuad(
          p1, p0, p3, p2,
          [n[0] / nl, n[1] / nl, n[2] / nl],
          [(i + 1) / sides, ri / 4], [i / sides, ri / 4],
          [i / sides, (ri + 1) / 4], [(i + 1) / sides, (ri + 1) / 4],
          tint, tex, 0, 0, anim
        );
      }
    }
  }

  // Stylized Wind Waker swaying 3D grass tuft
  addGrassTuft(cx, y0, cz, scale = 1.0) {
    const blades = [
      { dx: -0.10, dz: 0.04, leanX: -0.09, leanZ: 0.04, h: 0.24 },
      { dx:  0.02, dz: -0.05, leanX: 0.04, leanZ: -0.08, h: 0.30 },
      { dx:  0.11, dz: 0.05, leanX: 0.10, leanZ: 0.05, h: 0.22 },
    ];
    for (const bl of blades) {
      const x = cx + bl.dx * scale;
      const z = cz + bl.dz * scale;
      const h = bl.h * scale;
      const w = 0.045 * scale;
      const p0 = [x - w, y0 - 0.02, z];
      const p1 = [x + w, y0 - 0.02, z];
      const p2 = [x + bl.leanX * scale, y0 + h, z + bl.leanZ * scale];
      this.pushVert(p0[0], p0[1], p0[2], 0, 1, 0.3, 0.2, 0.8, 0.96, 1.08, 0.86, CEL_TEX.GRASS, 0, 0, 5);
      this.pushVert(p1[0], p1[1], p1[2], 0, 1, 0.3, 0.8, 0.8, 0.96, 1.08, 0.86, CEL_TEX.GRASS, 0, 0, 5);
      this.pushVert(p2[0], p2[1], p2[2], 0, 1, 0.3, 0.5, 0.1, 1.12, 1.20, 0.92, CEL_TEX.GRASS, 0, 0, 5);
    }
  }

  toFloat32Array() {
    return new Float32Array(this.data);
  }
}

// ---- Elevation Helpers ----
function isLiquid(g) {
  return g === 'water' || g === 'lava';
}

function isBridge(g) {
  return g === 'bridge_wood' || g === 'bridge_broken';
}

function landBaseHeight(g) {
  if (g === 'sand') return 0.36;
  if (g === 'dirt_path') return 0.78;
  if (g === 'grass' || g === 'grass_flower' || g === 'flower_bed') return 0.86;
  if (g === 'stone_floor' || g === 'brass_floor' || g === 'ice_floor') return 0.94;
  if (g === 'obsidian_floor' || g === 'star_tile' || g === 'cloud_floor') return 1.04;
  return 0.82;
}

// ---- 128-Bit Cel-Shaded Props ----
function addCel128Prop(mesh, tileId, x, y, z, isOpened = false) {
  const cx = x + 0.5;
  const cz = z + 0.5;
  const yb = y - 0.10;

  if (tileId === 'tree') {
    // Heroic Wind Waker cel-shaded tree: flared root trunk + 6-lobe canopy with underside shadow dome
    mesh.addCylinder(cx, yb, cz, 0.28, 0.16, 0.42, 8, CEL_TEX.TREE_BARK, [0.96, 0.92, 0.86], -1);
    mesh.addCylinder(cx, yb + 0.38, cz, 0.16, 0.11, 0.78, 8, CEL_TEX.TREE_BARK, [1.0, 0.96, 0.90], -1);
    mesh.addPuffSphere(cx, yb + 1.18, cz, 0.64, 0.34, 0.64, 8, CEL_TEX.FOLIAGE_LEAF, [0.80, 0.88, 0.84], 5);
    mesh.addPuffSphere(cx, yb + 1.54, cz, 0.68, 0.50, 0.68, 8, CEL_TEX.FOLIAGE_LEAF, [1.06, 1.08, 0.96], 5);
    mesh.addPuffSphere(cx - 0.40, yb + 1.28, cz + 0.22, 0.46, 0.36, 0.46, 8, CEL_TEX.FOLIAGE_LEAF, [0.96, 1.04, 0.92], 5);
    mesh.addPuffSphere(cx + 0.38, yb + 1.32, cz - 0.18, 0.48, 0.38, 0.48, 8, CEL_TEX.FOLIAGE_LEAF, [1.08, 1.10, 0.94], 5);
    mesh.addPuffSphere(cx + 0.16, yb + 1.24, cz + 0.38, 0.40, 0.32, 0.40, 8, CEL_TEX.FOLIAGE_LEAF, [1.02, 1.06, 0.92], 5);
    mesh.addPuffSphere(cx - 0.22, yb + 1.36, cz - 0.34, 0.42, 0.34, 0.42, 8, CEL_TEX.FOLIAGE_LEAF, [0.94, 1.02, 0.92], 5);
  } else if (tileId === 'pine_tree') {
    mesh.addCylinder(cx, yb, cz, 0.22, 0.10, 0.74, 8, CEL_TEX.TREE_BARK, [1, 1, 1], -1);
    mesh.addCylinder(cx, yb + 0.58, cz, 0.68, 0.14, 0.74, 8, CEL_TEX.FOLIAGE_PINE, [0.92, 1.00, 0.96], 5);
    mesh.addCylinder(cx, yb + 1.12, cz, 0.54, 0.10, 0.66, 8, CEL_TEX.FOLIAGE_PINE, [1.02, 1.06, 0.98], 5);
    mesh.addCylinder(cx, yb + 1.58, cz, 0.36, 0.02, 0.50, 8, CEL_TEX.FOLIAGE_PINE, [1.10, 1.12, 1.00], 5);
  } else if (tileId === 'bush' || tileId === 'coral') {
    const tex = tileId === 'coral' ? CEL_TEX.CORAL : CEL_TEX.BUSH_LEAF;
    mesh.addPuffSphere(cx, yb + 0.32, cz, 0.42, 0.30, 0.42, 8, tex, [1.04, 1.04, 1.0], 5);
    mesh.addPuffSphere(cx + 0.22, yb + 0.26, cz + 0.14, 0.28, 0.24, 0.28, 6, tex, [0.96, 1.0, 0.98], 5);
  } else if (tileId === 'stone_wall' || tileId === 'ice_wall' || tileId === 'obsidian_wall') {
    const tex = tileId === 'ice_wall' ? CEL_TEX.ICE_WALL : tileId === 'obsidian_wall' ? CEL_TEX.OBSIDIAN_WALL : CEL_TEX.STONE_WALL;
    mesh.addBox(cx, yb, cz, 0.50, 1.44, 0.50, tex, [1, 1, 1], -1);
    mesh.addBox(cx, yb + 1.44, cz, 0.53, 0.12, 0.53, tex, [1.08, 1.08, 1.10], -1);
  } else if (tileId === 'mossy_gate_closed') {
    mesh.addBox(cx, yb, cz, 0.48, 1.60, 0.42, CEL_TEX.MOSSY_GATE, [1, 1, 1], -1);
    mesh.addBox(cx, yb + 1.60, cz, 0.52, 0.14, 0.46, CEL_TEX.DRAGON_STONE, [1.06, 1.08, 1.04], -1);
  } else if (tileId === 'statue') {
    // Grand Carved Stone Dragon Monument Arch (inspired by era-05-128bit-gamecube-ps2.jpg!)
    mesh.addCylinder(cx, yb, cz, 0.68, 0.58, 0.38, 10, CEL_TEX.DRAGON_STONE, [0.98, 1.00, 1.04], -1);
    mesh.addCylinder(cx, yb + 0.38, cz, 0.42, 0.28, 1.12, 10, CEL_TEX.DRAGON_STONE, [1.04, 1.06, 1.08], -1);
    mesh.addPuffSphere(cx, yb + 1.62, cz + 0.12, 0.24, 0.22, 0.32, 8, CEL_TEX.DRAGON_STONE, [1.08, 1.10, 1.12], -1);
    // Twin sweeping carved stone wings & crown horns
    mesh.addCylinder(cx - 0.14, yb + 1.78, cz - 0.04, 0.07, 0.02, 0.42, 6, CEL_TEX.DRAGON_STONE, [1.10, 1.12, 1.14], -1);
    mesh.addCylinder(cx + 0.14, yb + 1.78, cz - 0.04, 0.07, 0.02, 0.42, 6, CEL_TEX.DRAGON_STONE, [1.10, 1.12, 1.14], -1);
    mesh.addBox(cx - 0.52, yb + 0.88, cz - 0.12, 0.30, 0.78, 0.12, CEL_TEX.DRAGON_STONE, [0.96, 1.00, 1.04], -1);
    mesh.addBox(cx + 0.52, yb + 0.88, cz - 0.12, 0.30, 0.78, 0.12, CEL_TEX.DRAGON_STONE, [0.96, 1.00, 1.04], -1);
  } else if (tileId === 'column') {
    mesh.addCylinder(cx, yb, cz, 0.36, 0.34, 0.22, 10, CEL_TEX.MARBLE_COLUMN, [1.02, 1.02, 1.04], -1);
    mesh.addCylinder(cx, yb + 0.22, cz, 0.22, 0.20, 1.42, 10, CEL_TEX.MARBLE_COLUMN, [1.04, 1.04, 1.06], -1);
    mesh.addBox(cx, yb + 1.64, cz, 0.34, 0.16, 0.34, CEL_TEX.MARBLE_COLUMN, [1.08, 1.08, 1.10], -1);
  } else if (tileId === 'crystal_pillar') {
    mesh.addCylinder(cx, yb, cz, 0.36, 0.32, 0.26, 8, CEL_TEX.SHRINE_STONE, [1, 1, 1], -1);
    mesh.addCylinder(cx, yb + 0.26, cz, 0.24, 0.04, 1.48, 6, CEL_TEX.CRYSTAL, [0.92, 1.04, 1.12], 3);
  } else if (tileId === 'vault_shrine') {
    mesh.addCylinder(cx, yb, cz, 0.76, 0.72, 0.22, 12, CEL_TEX.SHRINE_STONE, [1.02, 1.04, 1.08], 0);
    mesh.addCylinder(cx, yb + 0.22, cz, 0.58, 0.54, 0.16, 12, CEL_TEX.DRAGON_STONE, [1.08, 1.10, 1.12], 0);
    mesh.addCylinder(cx, yb + 0.38, cz - 0.42, 0.26, 0.18, 1.48, 8, CEL_TEX.SHRINE_STONE, [1.0, 1.04, 1.10], -1);
    mesh.addCylinder(cx, yb + 1.86, cz - 0.42, 0.18, 0.02, 0.44, 6, CEL_TEX.CRYSTAL, [0.85, 1.05, 1.15], 3);
  } else if (tileId === 'chest_closed' || tileId === 'chest_open') {
    const open = isOpened || tileId === 'chest_open';
    mesh.addBox(cx, yb + 0.04, cz, 0.32, 0.28, 0.24, CEL_TEX.CHEST_WOOD, [1.05, 1.02, 0.96], 0);
    if (!open) {
      mesh.addBox(cx, yb + 0.32, cz, 0.34, 0.16, 0.26, CEL_TEX.CHEST_WOOD, [1.12, 1.08, 0.98], 0);
    } else {
      mesh.addBox(cx, yb + 0.32, cz - 0.18, 0.34, 0.22, 0.08, CEL_TEX.CHEST_WOOD, [1.08, 1.04, 0.96], 0);
    }
  } else if (tileId === 'torch') {
    mesh.addCylinder(cx, yb, cz, 0.08, 0.09, 0.90, 6, CEL_TEX.TREE_BARK, [1, 1, 1], 0);
    mesh.addPuffSphere(cx, yb + 1.04, cz, 0.16, 0.22, 0.16, 6, CEL_TEX.FLAME, [1.12, 1.06, 0.90], 3);
  } else if (tileId === 'campfire') {
    mesh.addCylinder(cx, yb, cz, 0.40, 0.36, 0.14, 8, CEL_TEX.STONE_WALL, [0.95, 0.95, 0.98], 0);
    mesh.addPuffSphere(cx, yb + 0.34, cz, 0.24, 0.34, 0.24, 6, CEL_TEX.FLAME, [1.15, 1.08, 0.90], 3);
  } else if (tileId === 'anvil' || tileId === 'gear_prop') {
    mesh.addBox(cx, yb + 0.04, cz, 0.32, 0.22, 0.22, CEL_TEX.GEAR_METAL, [1.0, 1.0, 1.02], 0);
    mesh.addBox(cx, yb + 0.26, cz, 0.42, 0.20, 0.26, CEL_TEX.GEAR_METAL, [1.08, 1.08, 1.12], 0);
  } else if (tileId === 'portal') {
    mesh.addCylinder(cx - 0.42, yb, cz, 0.14, 0.12, 1.54, 8, CEL_TEX.SHRINE_STONE, [1, 1, 1], -1);
    mesh.addCylinder(cx + 0.42, yb, cz, 0.14, 0.12, 1.54, 8, CEL_TEX.SHRINE_STONE, [1, 1, 1], -1);
    mesh.addBox(cx, yb + 1.54, cz, 0.56, 0.18, 0.20, CEL_TEX.SHRINE_STONE, [1.06, 1.08, 1.12], -1);
    mesh.addBox(cx, yb + 0.14, cz, 0.32, 1.36, 0.06, CEL_TEX.PORTAL_VORTEX, [1.05, 1.08, 1.15], 3);
  }
}

// =========================================================================
// MAIN 128-BIT WEBGL CEL-SHADED RENDERER CLASS
// =========================================================================
class WebGLCel128Renderer {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 960;
    this.canvas.height = 540;
    this.contextLost = false;
    this.available = false;

    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this.initGL();
    });

    this.gl = this.canvas.getContext('webgl', {
      alpha: true,
      antialias: true,
      depth: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
    });
    if (!this.gl) return;

    this.worldCache = null;
    this.hitTargets = [];
    this.heroYaw = 0;
    this.pipYaw = 0;
    this.camPos = null;
    this.lastTime = 0;

    this.initGL();
  }

  initGL() {
    const gl = this.gl;
    if (!gl || gl.isContextLost()) {
      this.available = false;
      return;
    }

    this.worldProg = compileProgram(gl, CEL_WORLD_VS, CEL_WORLD_FS);
    this.propOutlineProg = compileProgram(gl, CEL_PROP_OUTLINE_VS, CEL_PROP_OUTLINE_FS);
    this.charProg = compileProgram(gl, CEL_CHAR_VS, CEL_CHAR_FS);
    this.outlineProg = compileProgram(gl, CEL_OUTLINE_VS, CEL_OUTLINE_FS);
    this.shadowProg = compileProgram(gl, SHADOW_VS, SHADOW_FS);

    if (!this.worldProg || !this.propOutlineProg || !this.charProg || !this.outlineProg || !this.shadowProg) {
      this.available = false;
      return;
    }

    this.poLoc = {
      aPos: gl.getAttribLocation(this.propOutlineProg, 'aPos'),
      aNorm: gl.getAttribLocation(this.propOutlineProg, 'aNorm'),
      aColor: gl.getAttribLocation(this.propOutlineProg, 'aColor'),
      aAnim: gl.getAttribLocation(this.propOutlineProg, 'aAnim'),
      uVP: gl.getUniformLocation(this.propOutlineProg, 'uVP'),
      uTime: gl.getUniformLocation(this.propOutlineProg, 'uTime'),
      uOutlineWidth: gl.getUniformLocation(this.propOutlineProg, 'uOutlineWidth'),
      uInkColor: gl.getUniformLocation(this.propOutlineProg, 'uInkColor'),
      uFogColor: gl.getUniformLocation(this.propOutlineProg, 'uFogColor'),
      uFogStart: gl.getUniformLocation(this.propOutlineProg, 'uFogStart'),
      uFogEnd: gl.getUniformLocation(this.propOutlineProg, 'uFogEnd'),
      uHeroPos: gl.getUniformLocation(this.propOutlineProg, 'uHeroPos'),
    };

    this.wLoc = {
      aPos: gl.getAttribLocation(this.worldProg, 'aPos'),
      aNorm: gl.getAttribLocation(this.worldProg, 'aNorm'),
      aUV: gl.getAttribLocation(this.worldProg, 'aUV'),
      aColor: gl.getAttribLocation(this.worldProg, 'aColor'),
      aTexInfo: gl.getAttribLocation(this.worldProg, 'aTexInfo'),
      aAnim: gl.getAttribLocation(this.worldProg, 'aAnim'),
      uVP: gl.getUniformLocation(this.worldProg, 'uVP'),
      uTime: gl.getUniformLocation(this.worldProg, 'uTime'),
      uAtlas: gl.getUniformLocation(this.worldProg, 'uAtlas'),
      uCliffTex: gl.getUniformLocation(this.worldProg, 'uCliffTex'),
      uSeaMode: gl.getUniformLocation(this.worldProg, 'uSeaMode'),
      uSunDir: gl.getUniformLocation(this.worldProg, 'uSunDir'),
      uSunColor: gl.getUniformLocation(this.worldProg, 'uSunColor'),
      uAmbient: gl.getUniformLocation(this.worldProg, 'uAmbient'),
      uFogColor: gl.getUniformLocation(this.worldProg, 'uFogColor'),
      uFogStart: gl.getUniformLocation(this.worldProg, 'uFogStart'),
      uFogEnd: gl.getUniformLocation(this.worldProg, 'uFogEnd'),
      uHeroPos: gl.getUniformLocation(this.worldProg, 'uHeroPos'),
    };

    this.cLoc = {
      aPos: gl.getAttribLocation(this.charProg, 'aPos'),
      aNorm: gl.getAttribLocation(this.charProg, 'aNorm'),
      aColor: gl.getAttribLocation(this.charProg, 'aColor'),
      aOutline: gl.getAttribLocation(this.charProg, 'aOutline'),
      uVP: gl.getUniformLocation(this.charProg, 'uVP'),
      uSunDir: gl.getUniformLocation(this.charProg, 'uSunDir'),
      uSunColor: gl.getUniformLocation(this.charProg, 'uSunColor'),
      uAmbient: gl.getUniformLocation(this.charProg, 'uAmbient'),
      uFogColor: gl.getUniformLocation(this.charProg, 'uFogColor'),
      uFogStart: gl.getUniformLocation(this.charProg, 'uFogStart'),
      uFogEnd: gl.getUniformLocation(this.charProg, 'uFogEnd'),
      uCamPos: gl.getUniformLocation(this.charProg, 'uCamPos'),
    };

    this.oLoc = {
      aPos: gl.getAttribLocation(this.outlineProg, 'aPos'),
      aNorm: gl.getAttribLocation(this.outlineProg, 'aNorm'),
      aColor: gl.getAttribLocation(this.outlineProg, 'aColor'),
      aOutline: gl.getAttribLocation(this.outlineProg, 'aOutline'),
      uVP: gl.getUniformLocation(this.outlineProg, 'uVP'),
      uOutlineWidth: gl.getUniformLocation(this.outlineProg, 'uOutlineWidth'),
      uInkColor: gl.getUniformLocation(this.outlineProg, 'uInkColor'),
      uFogColor: gl.getUniformLocation(this.outlineProg, 'uFogColor'),
      uFogStart: gl.getUniformLocation(this.outlineProg, 'uFogStart'),
      uFogEnd: gl.getUniformLocation(this.outlineProg, 'uFogEnd'),
    };

    this.sLoc = {
      aPos: gl.getAttribLocation(this.shadowProg, 'aPos'),
      aUV: gl.getAttribLocation(this.shadowProg, 'aUV'),
      uVP: gl.getUniformLocation(this.shadowProg, 'uVP'),
      uTex: gl.getUniformLocation(this.shadowProg, 'uTex'),
      uFogStart: gl.getUniformLocation(this.shadowProg, 'uFogStart'),
      uFogEnd: gl.getUniformLocation(this.shadowProg, 'uFogEnd'),
    };

    this.staticBuf = gl.createBuffer();
    this.propBuf = gl.createBuffer();
    this.charBuf = gl.createBuffer();
    this.shadowBuf = gl.createBuffer();

    // Upload 1024x1024 Cel-Shaded Texture Atlas
    const atlasCanvas = getCel128TextureAtlas();
    this.atlasTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasCanvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    // Crisp hard-edged Wind Waker cel contact shadow disc (not a blurry airbrush blob!)
    const sc = document.createElement('canvas');
    sc.width = 64; sc.height = 64;
    const sctx = sc.getContext('2d');
    const grad = sctx.createRadialGradient(32, 32, 18, 32, 32, 28);
    grad.addColorStop(0, 'rgba(16, 24, 52, 0.44)');
    grad.addColorStop(0.82, 'rgba(16, 24, 52, 0.40)');
    grad.addColorStop(1, 'rgba(16, 24, 52, 0.0)');
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 64, 64);

    this.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sc);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.worldCache = null;
    this.available = true;
  }

  buildWorldGeometry(engine, dynamicOverrides, openedChests) {
    const map = engine.map;
    const theme = pickCel128BiomeTheme(map);
    const W = map.width;
    const H = map.height;
    const VW = W + 1;
    const VH = H + 1;

    const grounds = new Array(W * H);
    const decors = new Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        grounds[y * W + x] = engine.getEffectiveGroundTile(x, y, dynamicOverrides);
        decors[y * W + x] = engine.getEffectiveDecorTile(x, y, dynamicOverrides);
      }
    }

    const getG = (x, y) => {
      if (x < 0 || y < 0 || x >= W || y >= H) return 'water';
      return grounds[y * W + x];
    };

    // 1. Build Smooth Organic (W+1)x(H+1) Heightfield!
    // Coastlines slope naturally into the ocean (no boxy 90-degree tile walls) and meadows roll gently!
    const vHeights = new Float32Array(VW * VH);
    const bridgeHeights = new Float32Array(W * H);
    bridgeHeights.fill(-999);

    for (let vy = 0; vy < VH; vy++) {
      for (let vx = 0; vx < VW; vx++) {
        const neighbors = [
          getG(vx - 1, vy - 1),
          getG(vx,     vy - 1),
          getG(vx - 1, vy),
          getG(vx,     vy),
        ];
        let landCount = 0;
        let sumH = 0;
        let hasStone = false;
        for (const g of neighbors) {
          if (!isLiquid(g)) {
            landCount++;
            sumH += isBridge(g) ? 0.68 : landBaseHeight(g);
            if (g === 'stone_floor' || g === 'brass_floor' || g === 'star_tile' || g === 'obsidian_floor') {
              hasStone = true;
            }
          }
        }

        let h;
        if (landCount === 0) {
          // Seabed safely beneath the animated ocean surface
          h = -0.78;
        } else if (landCount === 4) {
          // Interior land: smooth rolling Wind Waker hills (gentle near stone plazas)
          const base = sumH / 4;
          const hillAmp = hasStone ? 0.04 : 0.16;
          const hill = (Math.sin(vx * 0.24) * Math.cos(vy * 0.22) + 0.5 * Math.sin((vx + vy) * 0.34)) * hillAmp;
          h = base + hill;
        } else if (landCount === 3) {
          // Inner concave coastline shoulder
          h = (sumH / 3) * 0.86;
        } else if (landCount === 2) {
          // Sloped sea-cliff bank descending smoothly to the water's edge
          h = 0.06;
        } else {
          // Outer convex coastline toe submerged beneath shoreline foam (rounds off corners!)
          h = -0.34;
        }
        vHeights[vy * VW + vx] = h;
      }
    }

    // Light Laplacian smoothing pass on interior land vertices for silky organic curves
    const smoothed = new Float32Array(vHeights);
    for (let vy = 1; vy < VH - 1; vy++) {
      for (let vx = 1; vx < VW - 1; vx++) {
        const cur = vHeights[vy * VW + vx];
        if (cur <= -0.6) continue;
        const avg = (
          vHeights[vy * VW + (vx - 1)] +
          vHeights[vy * VW + (vx + 1)] +
          vHeights[(vy - 1) * VW + vx] +
          vHeights[(vy + 1) * VW + vx]
        ) * 0.25;
        smoothed[vy * VW + vx] = cur * 0.72 + avg * 0.28;
      }
    }
    vHeights.set(smoothed);

    // 2. Compute Smooth Per-Vertex Normals for organic cel-shaded lighting & slope-cliff blending
    const vNormals = new Array(VW * VH);
    for (let vy = 0; vy < VH; vy++) {
      for (let vx = 0; vx < VW; vx++) {
        const hL = vHeights[vy * VW + Math.max(0, vx - 1)];
        const hR = vHeights[vy * VW + Math.min(VW - 1, vx + 1)];
        const hU = vHeights[Math.max(0, vy - 1) * VW + vx];
        const hD = vHeights[Math.min(VH - 1, vy + 1) * VW + vx];
        const nx = hL - hR;
        const ny = 2.0;
        const nz = hU - hD;
        const l = Math.hypot(nx, ny, nz) || 1;
        vNormals[vy * VW + vx] = [nx / l, ny / l, nz / l];
      }
    }

    const mesh = new CelWorldMeshBuilder();

    // 3. Emit Smooth Organic Terrain Mesh with Corner Splat-Blending (zero tile seams!)
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const g = grounds[y * W + x];
        const i00 = y * VW + x;
        const i10 = y * VW + (x + 1);
        const i11 = (y + 1) * VW + (x + 1);
        const i01 = (y + 1) * VW + x;

        const h00 = vHeights[i00], h10 = vHeights[i10], h11 = vHeights[i11], h01 = vHeights[i01];
        // Skip deep ocean tiles where all 4 corners are seabed (the continuous ocean plane covers them)
        if (h00 < -0.55 && h10 < -0.55 && h11 < -0.55 && h01 < -0.55) continue;

        // Pick dominant land texture for this quad (bridges use underlying shore/cliff)
        let baseTile = g;
        if (isLiquid(baseTile) || isBridge(baseTile)) {
          const around = [getG(x - 1, y), getG(x + 1, y), getG(x, y - 1), getG(x, y + 1)];
          baseTile = around.find((t) => !isLiquid(t) && !isBridge(t)) || 'grass';
        }
        const texA = CEL_GROUND_TO_TEX[baseTile] ?? CEL_TEX.GRASS;

        // Smoothly splat-blend paths, sand, stone, brass, star & cloud plazas with adjacent ground!
        let texB = texA;
        let b00 = 0, b10 = 0, b11 = 0, b01 = 0;
        if (
          baseTile === 'dirt_path' || baseTile === 'sand' || baseTile === 'stone_floor' ||
          baseTile === 'flower_bed' || baseTile === 'brass_floor' || baseTile === 'star_tile' ||
          baseTile === 'obsidian_floor' || baseTile === 'cloud_floor'
        ) {
          // Find a contrasting neighbor to feather into
          const nTiles = [getG(x - 1, y), getG(x + 1, y), getG(x, y - 1), getG(x, y + 1)];
          const other = nTiles.find((t) => !isLiquid(t) && !isBridge(t) && t !== baseTile);
          if (other) {
            texB = CEL_GROUND_TO_TEX[other] ?? CEL_TEX.GRASS;
            const cornerWeight = (vx, vy) => {
              const adj = [getG(vx - 1, vy - 1), getG(vx, vy - 1), getG(vx - 1, vy), getG(vx, vy)];
              let c = 0;
              for (const t of adj) if (t === other) c++;
              return c / 4;
            };
            b00 = cornerWeight(x, y);
            b10 = cornerWeight(x + 1, y);
            b11 = cornerWeight(x + 1, y + 1);
            b01 = cornerWeight(x, y + 1);
          }
        }

        mesh.addSmoothQuad(
          [x, h01, y + 1], [x + 1, h11, y + 1], [x + 1, h10, y], [x, h00, y],
          vNormals[i01], vNormals[i11], vNormals[i10], vNormals[i00],
          b01, b11, b10, b00,
          texA, texB, 6
        );

        // Scatter lush 3D swaying Wind Waker grass tufts on open grassy hills
        if ((g === 'grass' || g === 'grass_flower') && !decors[y * W + x]) {
          const hash = ((x * 73856093) ^ (y * 19349663)) >>> 0;
          if ((hash % 7) === 0) {
            const hc = (h00 + h10 + h11 + h01) * 0.25;
            if (hc > 0.35) {
              const ox = ((hash >> 3) % 5) * 0.12 + 0.22;
              const oz = ((hash >> 6) % 5) * 0.12 + 0.22;
              mesh.addGrassTuft(x + ox, hc, y + oz, 0.9 + ((hash % 3) * 0.18));
            }
          }
        }
      }
    }

    // 4. Extended Seamless Sea Sheet (inner detailed grid + wide outer horizon skirt so no cutoff line!)
    const seaTex = theme.seaTex ?? CEL_TEX.WATER;
    const seaTint = theme.seaTint ?? [1, 1, 1];
    const oceanStep = 2;
    for (let y = -8; y < H + 8; y += oceanStep) {
      for (let x = -8; x < W + 8; x += oceanStep) {
        mesh.addQuad(
          [x, OCEAN_Y, y + oceanStep], [x + oceanStep, OCEAN_Y, y + oceanStep],
          [x + oceanStep, OCEAN_Y, y], [x, OCEAN_Y, y],
          [0, 1, 0], [0, 1], [1, 1], [1, 0], [0, 0],
          seaTint, seaTex, 0, 0, 1
        );
      }
    }
    // Wide outer horizon skirt extending 40 units past every map edge into distance fog
    const skirtStep = 10;
    for (let y = -48; y < H + 48; y += skirtStep) {
      for (let x = -48; x < W + 48; x += skirtStep) {
        if (x >= -8 && x + skirtStep <= W + 8 && y >= -8 && y + skirtStep <= H + 8) continue;
        mesh.addQuad(
          [x, OCEAN_Y - 0.01, y + skirtStep], [x + skirtStep, OCEAN_Y - 0.01, y + skirtStep],
          [x + skirtStep, OCEAN_Y - 0.01, y], [x, OCEAN_Y - 0.01, y],
          [0, 1, 0], [0, 1], [1, 1], [1, 0], [0, 0],
          seaTint, seaTex, 0, 0, 1
        );
      }
    }

    // 4B. Scenic 3D Cliff Waterfalls + Plunge-Pool Foam Rings (anchored into cliff faces, skipping decor tiles)
    if (theme.hasWaterfalls) {
      for (let y = 2; y < H - 3; y++) {
        for (let x = 3; x < W - 3; x++) {
          const g = grounds[y * W + x];
          if (isLiquid(g) || isBridge(g) || decors[y * W + x]) continue;
          if (!isLiquid(getG(x, y + 1))) continue;
          if (((x * 17 + y * 11) % 13) !== 0) continue;
          const topH = (vHeights[y * VW + x] + vHeights[y * VW + (x + 1)]) * 0.5;
          if (topH < 0.45) continue;
          // Stone cliff lip anchoring the waterfall cleanly into the hillside
          mesh.addBox(x + 0.5, OCEAN_Y - 0.1, y + 0.55, 0.55, topH - OCEAN_Y, 0.22, theme.cliffTex, [0.94, 0.94, 0.96], 0);
          // Flowing cel-shaded vertical waterfall sheet plunging into the ocean
          mesh.addQuad(
            [x + 0.08, OCEAN_Y - 0.05, y + 0.95], [x + 0.92, OCEAN_Y - 0.05, y + 0.95],
            [x + 0.92, topH - 0.02,    y + 0.68], [x + 0.08, topH - 0.02,    y + 0.68],
            [0, 0.30, 0.95], [0, 1], [1, 1], [1, 0], [0, 0],
            [1.04, 1.06, 1.08], CEL_TEX.WATERFALL, 0, 0, 4
          );
          // White plunge-pool splash foam collar at the base
          mesh.addPuffSphere(x + 0.5, OCEAN_Y + 0.06, y + 1.05, 0.50, 0.12, 0.28, 8, CEL_TEX.CLOUD_FLOOR, [1.0, 1.04, 1.06], 0);
        }
      }
    }

    // 5. True Open-Arch Curved Stone-and-Timber Bridges welded seamlessly across full double-width spans!
    // Group contiguous bridge tiles into components so both lanes share identical span bounds & arch heights (zero center gap!).
    const bridgeCompOf = new Int32Array(W * H);
    bridgeCompOf.fill(-1);
    const bridgeComps = [];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const idx = y * W + x;
        if (!isBridge(grounds[idx]) || bridgeCompOf[idx] !== -1) continue;
        const cid = bridgeComps.length;
        const queue = [[x, y]];
        bridgeCompOf[idx] = cid;
        let minX = x, maxX = x, minY = y, maxY = y;
        while (queue.length > 0) {
          const [cx, cy] = queue.pop();
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = cx + dx, ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
            const nidx = ny * W + nx;
            if (bridgeCompOf[nidx] === -1 && isBridge(grounds[nidx])) {
              bridgeCompOf[nidx] = cid;
              queue.push([nx, ny]);
            }
          }
        }
        const spanX = maxX - minX + 1;
        const spanY = maxY - minY + 1;
        const isHoriz = spanX >= spanY;
        // Sample shared bank heights across the full width of the bridge ends
        let hStartSum = 0, hEndSum = 0, cnt = 0;
        if (isHoriz) {
          for (let by = minY; by <= maxY + 1; by++) {
            hStartSum += vHeights[by * VW + minX];
            hEndSum += vHeights[by * VW + (maxX + 1)];
            cnt++;
          }
        } else {
          for (let bx = minX; bx <= maxX + 1; bx++) {
            hStartSum += vHeights[minY * VW + bx];
            hEndSum += vHeights[(maxY + 1) * VW + bx];
            cnt++;
          }
        }
        const hStart = Math.max(0.58, hStartSum / Math.max(1, cnt));
        const hEnd = Math.max(0.58, hEndSum / Math.max(1, cnt));
        const archPeak = Math.min(0.52, Math.max(0.18, (isHoriz ? spanX : spanY) * 0.07));
        bridgeComps.push({ minX, maxX, minY, maxY, spanX, spanY, isHoriz, hStart, hEnd, archPeak });
      }
    }

    const addSlopedRail = (pA, pB, n, thickness = 0.07) => {
      mesh.addQuad(
        [pA[0], pA[1], pA[2]], [pB[0], pB[1], pB[2]],
        [pB[0], pB[1] + thickness, pB[2]], [pA[0], pA[1] + thickness, pA[2]],
        n, [0, 1], [1, 1], [1, 0], [0, 0], [1.06, 1.0, 0.94], CEL_TEX.TREE_BARK, 0, 0, 0
      );
      // Slim stone arch rib tucked neatly under the curved deck (open water underneath!)
      mesh.addQuad(
        [pA[0], pA[1] - 0.40, pA[2]], [pB[0], pB[1] - 0.40, pB[2]],
        [pB[0], pB[1] - 0.24, pB[2]], [pA[0], pA[1] - 0.24, pA[2]],
        n, [0, 1], [1, 1], [1, 0], [0, 0], [1.02, 1.04, 1.06], CEL_TEX.STONE_WALL, 0, 0, 0
      );
    };

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const g = grounds[y * W + x];
        if (!isBridge(g)) continue;
        const tex = CEL_GROUND_TO_TEX[g] ?? CEL_TEX.BRIDGE_WOOD;
        const sp = bridgeComps[bridgeCompOf[y * W + x]];

        let c00, c10, c11, c01;
        if (sp.isHoriz) {
          const t0 = (x - sp.minX) / Math.max(1, sp.spanX);
          const t1 = (x + 1 - sp.minX) / Math.max(1, sp.spanX);
          const h0 = sp.hStart + (sp.hEnd - sp.hStart) * t0 + Math.sin(t0 * Math.PI) * sp.archPeak;
          const h1 = sp.hStart + (sp.hEnd - sp.hStart) * t1 + Math.sin(t1 * Math.PI) * sp.archPeak;
          c00 = h0; c01 = h0;
          c10 = h1; c11 = h1;
        } else {
          const t0 = (y - sp.minY) / Math.max(1, sp.spanY);
          const t1 = (y + 1 - sp.minY) / Math.max(1, sp.spanY);
          const h0 = sp.hStart + (sp.hEnd - sp.hStart) * t0 + Math.sin(t0 * Math.PI) * sp.archPeak;
          const h1 = sp.hStart + (sp.hEnd - sp.hStart) * t1 + Math.sin(t1 * Math.PI) * sp.archPeak;
          c00 = h0; c10 = h0;
          c01 = h1; c11 = h1;
        }
        bridgeHeights[y * W + x] = (c00 + c10 + c11 + c01) * 0.25;

        // Flush arched timber bridge deck (exact shared heights across double-width lanes!)
        mesh.addQuad(
          [x, c01, y + 1], [x + 1, c11, y + 1], [x + 1, c10, y], [x, c00, y],
          [0, 1, 0], [0, 1], [1, 1], [1, 0], [0, 0],
          [1.06, 1.02, 0.96], tex, 0, 0, 0
        );
        // Sloped handrails ONLY along the two outer water-facing sides (never across walking entrances!)
        const wN = sp.isHoriz && isLiquid(getG(x, y - 1));
        const wS = sp.isHoriz && isLiquid(getG(x, y + 1));
        const wW = !sp.isHoriz && isLiquid(getG(x - 1, y));
        const wE = !sp.isHoriz && isLiquid(getG(x + 1, y));
        if (wN) {
          addSlopedRail([x, c00 + 0.30, y + 0.06], [x + 1, c10 + 0.30, y + 0.06], [0, 0, -1]);
          mesh.addBox(x + 0.12, c00, y + 0.06, 0.06, 0.36, 0.06, CEL_TEX.TREE_BARK, [1, 1, 1], 0);
          mesh.addBox(x + 0.88, c10, y + 0.06, 0.06, 0.36, 0.06, CEL_TEX.TREE_BARK, [1, 1, 1], 0);
        }
        if (wS) {
          addSlopedRail([x, c01 + 0.30, y + 0.94], [x + 1, c11 + 0.30, y + 0.94], [0, 0, 1]);
          mesh.addBox(x + 0.12, c01, y + 0.94, 0.06, 0.36, 0.06, CEL_TEX.TREE_BARK, [1, 1, 1], 0);
          mesh.addBox(x + 0.88, c11, y + 0.94, 0.06, 0.36, 0.06, CEL_TEX.TREE_BARK, [1, 1, 1], 0);
        }
        if (wW) {
          addSlopedRail([x + 0.06, c00 + 0.30, y], [x + 0.06, c01 + 0.30, y + 1], [-1, 0, 0]);
          mesh.addBox(x + 0.06, c00, y + 0.12, 0.06, 0.36, 0.06, CEL_TEX.TREE_BARK, [1, 1, 1], 0);
          mesh.addBox(x + 0.06, c01, y + 0.88, 0.06, 0.36, 0.06, CEL_TEX.TREE_BARK, [1, 1, 1], 0);
        }
        if (wE) {
          addSlopedRail([x + 0.94, c10 + 0.30, y], [x + 0.94, c11 + 0.30, y + 1], [1, 0, 0]);
          mesh.addBox(x + 0.94, c10, y + 0.12, 0.06, 0.36, 0.06, CEL_TEX.TREE_BARK, [1, 1, 1], 0);
          mesh.addBox(x + 0.94, c11, y + 0.88, 0.06, 0.36, 0.06, CEL_TEX.TREE_BARK, [1, 1, 1], 0);
        }
      }
    }

    // 6. Decor 3D Props built into a dedicated propMesh so we can draw crisp cel-ink outlines + shadows!
    const propMesh = new CelWorldMeshBuilder();
    const propShadows = [];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const d = decors[y * W + x];
        if (!d) continue;
        const h = (
          vHeights[y * VW + x] +
          vHeights[y * VW + (x + 1)] +
          vHeights[(y + 1) * VW + x] +
          vHeights[(y + 1) * VW + (x + 1)]
        ) * 0.25;
        const isOpen = d === 'chest_open' || (d === 'chest_closed' && openedChests.has(`${x},${y}`));
        addCel128Prop(propMesh, d, x, h, y, isOpen);
        if (d === 'tree' || d === 'pine_tree' || d === 'statue' || d === 'column' || d === 'vault_shrine') {
          propShadows.push({ x: x + 0.5, y: h, z: y + 0.5, size: d === 'tree' ? 1.45 : d === 'vault_shrine' ? 1.55 : 1.05 });
        }
      }
    }

    const verts = mesh.toFloat32Array();
    const propVerts = propMesh.toFloat32Array();
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.staticBuf);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.propBuf);
    gl.bufferData(gl.ARRAY_BUFFER, propVerts, gl.STATIC_DRAW);

    return {
      mapId: map.id,
      dynKey: this.computeDynKey(dynamicOverrides, openedChests),
      width: W,
      height: H,
      vw: VW,
      vHeights,
      bridgeHeights,
      vertCount: mesh.data.length / WORLD_STRIDE_FLOATS,
      propVertCount: propMesh.data.length / WORLD_STRIDE_FLOATS,
      propShadows,
      theme,
    };
  }

  computeDynKey(dynamicOverrides, openedChests) {
    const dynKeys = dynamicOverrides ? [...dynamicOverrides.keys()].sort().join('|') : '';
    const chestKeys = openedChests ? [...openedChests].sort().join('|') : '';
    return `${dynKeys}#${chestKeys}`;
  }

  // Smooth bilinear ground height interpolation (plus arched bridge height when on a bridge!)
  sampleGroundHeight(world, wx, wz) {
    const tx = Math.max(0, Math.min(world.width - 1, Math.floor(wx)));
    const tz = Math.max(0, Math.min(world.height - 1, Math.floor(wz)));
    const bh = world.bridgeHeights[tz * world.width + tx];
    if (bh > -100) return bh;

    const cx = Math.max(0, Math.min(world.width - 0.001, wx));
    const cz = Math.max(0, Math.min(world.height - 0.001, wz));
    const x0 = Math.floor(cx);
    const z0 = Math.floor(cz);
    const fx = cx - x0;
    const fz = cz - z0;
    const vw = world.vw;
    const h00 = world.vHeights[z0 * vw + x0];
    const h10 = world.vHeights[z0 * vw + (x0 + 1)];
    const h01 = world.vHeights[(z0 + 1) * vw + x0];
    const h11 = world.vHeights[(z0 + 1) * vw + (x0 + 1)];
    const hx0 = h00 + (h10 - h00) * fx;
    const hx1 = h01 + (h11 - h01) * fx;
    return Math.max(OCEAN_Y + 0.05, hx0 + (hx1 - hx0) * fz);
  }

  drawSkyboxAndWind(ctx, W, H, theme, camX, time) {
    const sky = ctx.createLinearGradient(0, 0, 0, H * 0.62);
    sky.addColorStop(0, theme.skyTop);
    sky.addColorStop(0.55, theme.skyMid);
    sky.addColorStop(1, theme.skyHorizon);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    if (theme.stars) {
      ctx.fillStyle = 'rgba(255, 250, 220, 0.85)';
      for (let i = 0; i < 42; i++) {
        const sx = ((i * 97 + camX * -2) % W + W) % W;
        const sy = (i * 41) % (H * 0.34);
        const tw = 0.5 + 0.5 * Math.sin(time * 2.5 + i);
        ctx.globalAlpha = 0.35 + tw * 0.6;
        ctx.fillRect(sx, sy, i % 3 === 0 ? 2.5 : 1.5, i % 3 === 0 ? 2.5 : 1.5);
      }
      ctx.globalAlpha = 1;
    }

    const horizonY = H * 0.42;
    for (let i = 0; i < 6; i++) {
      const cx = (((i * 210 + time * (7 + (i % 3) * 3) - camX * 8) % (W + 260)) + (W + 260)) % (W + 260) - 130;
      const cy = 44 + (i % 3) * 34;
      const s = 0.78 + (i % 3) * 0.22;
      ctx.fillStyle = theme.cloudShade;
      ctx.beginPath();
      ctx.arc(cx, cy + 7 * s, 26 * s, 0, Math.PI * 2);
      ctx.arc(cx + 26 * s, cy + 5 * s, 32 * s, 0, Math.PI * 2);
      ctx.arc(cx + 56 * s, cy + 8 * s, 24 * s, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = theme.cloudColor;
      ctx.beginPath();
      ctx.arc(cx, cy, 25 * s, 0, Math.PI * 2);
      ctx.arc(cx + 25 * s, cy - 8 * s, 31 * s, 0, Math.PI * 2);
      ctx.arc(cx + 54 * s, cy + 1 * s, 23 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    const drawRidges = (color, baseY, amp, step, parallax) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = -step; x <= W + step; x += step) {
        const wx = x + camX * parallax;
        const ridge = Math.sin(wx * 0.008) * amp + Math.cos(wx * 0.019) * (amp * 0.45);
        ctx.lineTo(x, baseY - Math.abs(ridge));
      }
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();
    };
    drawRidges(theme.mountainFar, horizonY + 8, 42, 32, 4.5);
    drawRidges(theme.mountainNear, horizonY + 24, 30, 28, 9.0);

    if (theme.windRibbons) {
      ctx.save();
      ctx.strokeStyle = theme.windRibbon;
      ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const period = W + 380;
        const rx = ((time * (48 + i * 14) + i * 320) % period) - 190;
        const ry = 68 + i * 42 + Math.sin(time * 1.4 + i) * 10;
        ctx.lineWidth = 2.6 - i * 0.4;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.bezierCurveTo(rx + 46, ry - 18, rx + 96, ry + 14, rx + 148, ry - 6);
        ctx.bezierCurveTo(rx + 174, ry - 16, rx + 172, ry - 36, rx + 150, ry - 30);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawShadowQuad(gl, vp, x, y, z, size) {
    const hs = size * 0.5;
    const sy = y + 0.03;
    const quad = new Float32Array([
      x - hs, sy, z + hs, 0, 1,
      x + hs, sy, z + hs, 1, 1,
      x + hs, sy, z - hs, 1, 0,
      x - hs, sy, z + hs, 0, 1,
      x + hs, sy, z - hs, 1, 0,
      x - hs, sy, z - hs, 0, 0,
    ]);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.shadowBuf);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STREAM_DRAW);
    gl.enableVertexAttribArray(this.sLoc.aPos);
    gl.vertexAttribPointer(this.sLoc.aPos, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(this.sLoc.aUV);
    gl.vertexAttribPointer(this.sLoc.aUV, 2, gl.FLOAT, false, 20, 12);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  pickEntity(cx, cy) {
    let best = null;
    let bestDist = Infinity;
    for (const t of this.hitTargets) {
      const d = Math.hypot(cx - t.sx, cy - t.sy);
      if (d <= t.radius && d < bestDist) {
        best = t.entity;
        bestDist = d;
      }
    }
    return best;
  }

  render(engine, ctx, dynamicOverrides, completed, openedChests) {
    if (!this.available || this.contextLost || !engine.map) return false;
    const gl = this.gl;
    const W = engine.canvas.width;
    const H = engine.canvas.height;
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width = W;
      this.canvas.height = H;
    }

    const now = performance.now() * 0.001;
    const dt = this.lastTime > 0 ? Math.min(0.08, Math.max(0.001, now - this.lastTime)) : 0.016;
    this.lastTime = now;
    const safeTime = now % 3600;

    const dynKey = this.computeDynKey(dynamicOverrides, openedChests);
    if (!this.worldCache || this.worldCache.mapId !== engine.map.id || this.worldCache.dynKey !== dynKey) {
      this.worldCache = this.buildWorldGeometry(engine, dynamicOverrides, openedChests);
    }
    const world = this.worldCache;
    const theme = world.theme;

    const hero = engine.hero;
    const pip = engine.pip;
    const save = engine.save || {};
    const heroY = this.sampleGroundHeight(world, hero.x, hero.y);

    const desiredCam = [hero.x, heroY + 6.4, hero.y + 8.6];
    if (!this.camPos || Math.hypot(this.camPos[0] - desiredCam[0], this.camPos[2] - desiredCam[2]) > 8) {
      this.camPos = [...desiredCam];
    } else {
      const f = 1 - Math.exp(-8.5 * dt);
      this.camPos[0] += (desiredCam[0] - this.camPos[0]) * f;
      this.camPos[1] += (desiredCam[1] - this.camPos[1]) * f;
      this.camPos[2] += (desiredCam[2] - this.camPos[2]) * f;
    }
    const camTarget = [hero.x, heroY + 0.9, hero.y - 0.5];
    const proj = mat4Perspective((46 * Math.PI) / 180, W / Math.max(1, H), 0.3, 90.0);
    const view = mat4LookAt(this.camPos, camTarget, [0, 1, 0]);
    const vp = mat4Multiply(proj, view);

    // 1. Vivid Wind Waker skybox + cel clouds + wind ribbons
    this.drawSkyboxAndWind(ctx, W, H, theme, this.camPos[0], safeTime);

    // 2. Render Organic Cel-Shaded Terrain, Ocean, Bridges & Props
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);

    gl.useProgram(this.worldProg);
    gl.uniformMatrix4fv(this.wLoc.uVP, false, vp);
    gl.uniform1f(this.wLoc.uTime, safeTime);
    gl.uniform1f(this.wLoc.uCliffTex, theme.cliffTex);
    gl.uniform1f(this.wLoc.uSeaMode, theme.seaMode ?? 0);
    gl.uniform3fv(this.wLoc.uSunDir, theme.sunDir);
    gl.uniform3fv(this.wLoc.uSunColor, theme.sunColor);
    gl.uniform3fv(this.wLoc.uAmbient, theme.ambient);
    gl.uniform3fv(this.wLoc.uFogColor, theme.fogColor);
    gl.uniform1f(this.wLoc.uFogStart, theme.fogStart);
    gl.uniform1f(this.wLoc.uFogEnd, theme.fogEnd);
    gl.uniform3f(this.wLoc.uHeroPos, hero.x, heroY, hero.y);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.uniform1i(this.wLoc.uAtlas, 0);

    const wStride = WORLD_STRIDE_FLOATS * 4;
    const drawWorldBuf = (buf, count) => {
      if (!count) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(this.wLoc.aPos);
      gl.vertexAttribPointer(this.wLoc.aPos, 3, gl.FLOAT, false, wStride, 0);
      gl.enableVertexAttribArray(this.wLoc.aNorm);
      gl.vertexAttribPointer(this.wLoc.aNorm, 3, gl.FLOAT, false, wStride, 12);
      gl.enableVertexAttribArray(this.wLoc.aUV);
      gl.vertexAttribPointer(this.wLoc.aUV, 2, gl.FLOAT, false, wStride, 24);
      gl.enableVertexAttribArray(this.wLoc.aColor);
      gl.vertexAttribPointer(this.wLoc.aColor, 3, gl.FLOAT, false, wStride, 32);
      gl.enableVertexAttribArray(this.wLoc.aTexInfo);
      gl.vertexAttribPointer(this.wLoc.aTexInfo, 3, gl.FLOAT, false, wStride, 44);
      gl.enableVertexAttribArray(this.wLoc.aAnim);
      gl.vertexAttribPointer(this.wLoc.aAnim, 1, gl.FLOAT, false, wStride, 56);
      gl.drawArrays(gl.TRIANGLES, 0, count);
    };

    // Draw Terrain + Sea + Waterfalls + Bridges
    drawWorldBuf(this.staticBuf, world.vertCount);
    // Draw 3D World Props
    drawWorldBuf(this.propBuf, world.propVertCount);

    gl.disableVertexAttribArray(this.wLoc.aPos);
    gl.disableVertexAttribArray(this.wLoc.aNorm);
    gl.disableVertexAttribArray(this.wLoc.aUV);
    gl.disableVertexAttribArray(this.wLoc.aColor);
    gl.disableVertexAttribArray(this.wLoc.aTexInfo);
    gl.disableVertexAttribArray(this.wLoc.aAnim);

    // 2B. Synchronized Wind Waker Inverted-Hull Ink Outlines on 3D World Props
    // (sways with foliage wind, fades with Bayer cutaway, and skips emissive fire/crystals/portals!)
    if (world.propVertCount > 0) {
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.FRONT);
      gl.useProgram(this.propOutlineProg);
      gl.uniformMatrix4fv(this.poLoc.uVP, false, vp);
      gl.uniform1f(this.poLoc.uTime, safeTime);
      gl.uniform1f(this.poLoc.uOutlineWidth, 0.015);
      gl.uniform3fv(this.poLoc.uInkColor, [0.10, 0.09, 0.16]);
      gl.uniform3fv(this.poLoc.uFogColor, theme.fogColor);
      gl.uniform1f(this.poLoc.uFogStart, theme.fogStart);
      gl.uniform1f(this.poLoc.uFogEnd, theme.fogEnd);
      gl.uniform3f(this.poLoc.uHeroPos, hero.x, heroY, hero.y);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.propBuf);
      gl.enableVertexAttribArray(this.poLoc.aPos);
      gl.vertexAttribPointer(this.poLoc.aPos, 3, gl.FLOAT, false, wStride, 0);
      gl.enableVertexAttribArray(this.poLoc.aNorm);
      gl.vertexAttribPointer(this.poLoc.aNorm, 3, gl.FLOAT, false, wStride, 12);
      gl.enableVertexAttribArray(this.poLoc.aColor);
      gl.vertexAttribPointer(this.poLoc.aColor, 3, gl.FLOAT, false, wStride, 32);
      gl.enableVertexAttribArray(this.poLoc.aAnim);
      gl.vertexAttribPointer(this.poLoc.aAnim, 1, gl.FLOAT, false, wStride, 56);
      gl.drawArrays(gl.TRIANGLES, 0, world.propVertCount);
      gl.disableVertexAttribArray(this.poLoc.aPos);
      gl.disableVertexAttribArray(this.poLoc.aNorm);
      gl.disableVertexAttribArray(this.poLoc.aColor);
      gl.disableVertexAttribArray(this.poLoc.aAnim);
      gl.disable(gl.CULL_FACE);
    }

    // 3. Contact Shadows + Cel-Shaded Characters & Dragons
    gl.useProgram(this.shadowProg);
    gl.uniformMatrix4fv(this.sLoc.uVP, false, vp);
    gl.uniform1f(this.sLoc.uFogStart, theme.fogStart);
    gl.uniform1f(this.sLoc.uFogEnd, theme.fogEnd);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.uniform1i(this.sLoc.uTex, 0);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);

    const charMesh = new CelCharMeshBuilder();
    const floatingMarkers = [];
    this.hitTargets = [];

    const targetHeroYaw = typeof hero.facingAngle === 'number' ? hero.facingAngle : dirToYaw128(hero.dir);
    const targetPipYaw = typeof pip.facingAngle === 'number' ? pip.facingAngle : dirToYaw128(pip.dir);
    this.heroYaw = lerpAngle(this.heroYaw, targetHeroYaw, 1 - Math.exp(-16 * dt));
    this.pipYaw = lerpAngle(this.pipYaw, targetPipYaw, 1 - Math.exp(-14 * dt));

    // Crisp cel ground shadows under nearby trees, columns, statues & shrines
    for (const ps of world.propShadows || []) {
      if (Math.abs(ps.x - hero.x) > 18 || Math.abs(ps.z - hero.y) > 22) continue;
      this.drawShadowQuad(gl, vp, ps.x - 0.16, ps.y, ps.z - 0.12, ps.size);
    }

    for (const ent of engine.map.entities || []) {
      if (Math.abs(ent.x - hero.x) > 18 || Math.abs(ent.y - hero.y) > 22) continue;
      const ex = ent.x + 0.5;
      const ez = ent.y + 0.5;
      const ey = this.sampleGroundHeight(world, ex, ez);
      const isSolved = ent.refId && completed.has(ent.refId);
      const isOpened = ent.type === 'chest' && openedChests.has(ent.id);

      const hitP = projectPoint(vp, ex, ey + 0.75, ez, W, H);
      if (hitP && hitP.depth <= theme.fogEnd) {
        this.hitTargets.push({
          entity: ent,
          sx: hitP.sx,
          sy: hitP.sy,
          radius: Math.max(26, Math.min(68, hitP.scale * 0.58)),
        });
      }

      if (ent.type === 'npc' || ent.type === 'workshop') {
        this.drawShadowQuad(gl, vp, ex, ey, ez, 0.86);
        buildNpc128(charMesh, ent.spriteKey, ex, ey, ez, safeTime);
      } else if (ent.type === 'vault') {
        // Offset dragon cleanly forward of the shrine crystal spire so both silhouettes read crisply!
        this.drawShadowQuad(gl, vp, ex, ey + 0.30, ez + 0.26, 1.30);
        buildNpc128(charMesh, ent.spriteKey, ex, ey + 0.30, ez + 0.26, safeTime);
      }

      if (ent.type === 'trial' && !isSolved) {
        floatingMarkers.push({ kind: 'trial', x: ex, y: ey + 1.65, z: ez });
      } else if (ent.type === 'bonus_trial' && !isSolved) {
        floatingMarkers.push({ kind: 'bonus', x: ex, y: ey + 1.58, z: ez });
      } else if (ent.type === 'chest' && !isOpened) {
        floatingMarkers.push({ kind: 'chest', x: ex, y: ey + 1.0, z: ez });
      } else if (ent.type === 'easter_egg') {
        floatingMarkers.push({ kind: 'secret', x: ex, y: ey + 0.92, z: ez });
      }
    }

    const pipY = this.sampleGroundHeight(world, pip.x, pip.y);
    this.drawShadowQuad(gl, vp, pip.x, pipY, pip.y, 0.62);
    buildPip128(charMesh, pip.x, pipY, pip.y, this.pipYaw, save.appearance, safeTime);

    this.drawShadowQuad(gl, vp, hero.x, heroY, hero.y, 0.84);
    buildHero128(charMesh, hero.x, heroY, hero.y, this.heroYaw, save.appearance, hero.moving, safeTime);

    gl.disableVertexAttribArray(this.sLoc.aPos);
    gl.disableVertexAttribArray(this.sLoc.aUV);

    // 4. 2-PASS CEL-SHADED CHARACTER RENDERING
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    if (charMesh.data.length > 0) {
      const charVerts = charMesh.toFloat32Array();
      const charCount = charMesh.data.length / CEL_CHAR_STRIDE_FLOATS;
      const cStride = CEL_CHAR_STRIDE_FLOATS * 4;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.charBuf);
      gl.bufferData(gl.ARRAY_BUFFER, charVerts, gl.STREAM_DRAW);

      // Pass A: Crisp Dark-Ink Inverted-Hull Silhouette Outline
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.FRONT);
      gl.useProgram(this.outlineProg);
      gl.uniformMatrix4fv(this.oLoc.uVP, false, vp);
      gl.uniform1f(this.oLoc.uOutlineWidth, 0.020);
      gl.uniform3fv(this.oLoc.uInkColor, [0.11, 0.08, 0.16]);
      gl.uniform3fv(this.oLoc.uFogColor, theme.fogColor);
      gl.uniform1f(this.oLoc.uFogStart, theme.fogStart);
      gl.uniform1f(this.oLoc.uFogEnd, theme.fogEnd);

      gl.enableVertexAttribArray(this.oLoc.aPos);
      gl.vertexAttribPointer(this.oLoc.aPos, 3, gl.FLOAT, false, cStride, 0);
      gl.enableVertexAttribArray(this.oLoc.aNorm);
      gl.vertexAttribPointer(this.oLoc.aNorm, 3, gl.FLOAT, false, cStride, 12);
      gl.enableVertexAttribArray(this.oLoc.aColor);
      gl.vertexAttribPointer(this.oLoc.aColor, 3, gl.FLOAT, false, cStride, 24);
      gl.enableVertexAttribArray(this.oLoc.aOutline);
      gl.vertexAttribPointer(this.oLoc.aOutline, 1, gl.FLOAT, false, cStride, 36);
      gl.drawArrays(gl.TRIANGLES, 0, charCount);

      gl.disableVertexAttribArray(this.oLoc.aPos);
      gl.disableVertexAttribArray(this.oLoc.aNorm);
      gl.disableVertexAttribArray(this.oLoc.aColor);
      gl.disableVertexAttribArray(this.oLoc.aOutline);

      // Pass B: 3-Band Toon Shading + Rim Highlight
      gl.disable(gl.CULL_FACE);
      gl.useProgram(this.charProg);
      gl.uniformMatrix4fv(this.cLoc.uVP, false, vp);
      gl.uniform3fv(this.cLoc.uSunDir, theme.sunDir);
      gl.uniform3fv(this.cLoc.uSunColor, theme.sunColor);
      gl.uniform3fv(this.cLoc.uAmbient, theme.ambient);
      gl.uniform3fv(this.cLoc.uFogColor, theme.fogColor);
      gl.uniform1f(this.cLoc.uFogStart, theme.fogStart);
      gl.uniform1f(this.cLoc.uFogEnd, theme.fogEnd);
      gl.uniform3fv(this.cLoc.uCamPos, this.camPos);

      gl.enableVertexAttribArray(this.cLoc.aPos);
      gl.vertexAttribPointer(this.cLoc.aPos, 3, gl.FLOAT, false, cStride, 0);
      gl.enableVertexAttribArray(this.cLoc.aNorm);
      gl.vertexAttribPointer(this.cLoc.aNorm, 3, gl.FLOAT, false, cStride, 12);
      gl.enableVertexAttribArray(this.cLoc.aColor);
      gl.vertexAttribPointer(this.cLoc.aColor, 3, gl.FLOAT, false, cStride, 24);
      gl.enableVertexAttribArray(this.cLoc.aOutline);
      gl.vertexAttribPointer(this.cLoc.aOutline, 1, gl.FLOAT, false, cStride, 36);
      gl.drawArrays(gl.TRIANGLES, 0, charCount);

      gl.disableVertexAttribArray(this.cLoc.aPos);
      gl.disableVertexAttribArray(this.cLoc.aNorm);
      gl.disableVertexAttribArray(this.cLoc.aColor);
      gl.disableVertexAttribArray(this.cLoc.aOutline);
    }

    // 5. Composite WebGL 3D scene onto main canvas
    ctx.drawImage(this.canvas, 0, 0, W, H);

    // 6. Floating 3D-projected quest / treasure / secret markers
    for (const m of floatingMarkers) {
      const bob = Math.sin(safeTime * 5.2 + m.x) * 0.12;
      const p = projectPoint(vp, m.x, m.y + bob, m.z, W, H);
      if (!p || p.depth > theme.fogEnd) continue;
      const r = Math.max(8, Math.min(17, p.scale * 0.16));
      if (m.kind === 'trial') {
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#1e1b4b';
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.fillStyle = '#0f172a';
        ctx.font = `bold ${Math.max(10, Math.round(r * 1.25))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('!', p.sx, p.sy + 1);
      } else if (m.kind === 'bonus') {
        ctx.fillStyle = '#a855f7';
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, r * 0.92, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#1e1b4b';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.font = `bold ${Math.max(9, Math.round(r * 1.1))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('★', p.sx, p.sy + 1);
      } else if (m.kind === 'chest') {
        ctx.font = `${Math.max(12, Math.round(r * 1.25))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('💎', p.sx, p.sy);
      } else if (m.kind === 'secret') {
        const pulse = 0.6 + 0.4 * Math.sin(safeTime * 4.5 + m.x);
        ctx.fillStyle = `rgba(254, 240, 138, ${pulse.toFixed(2)})`;
        ctx.font = `bold ${Math.max(12, Math.round(r * 1.2))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('✦', p.sx, p.sy);
      }
    }
    ctx.textBaseline = 'alphabetic';

    // 7. 128-Bit Cel-Shaded Era HUD Stamp
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(12, H - 36, 238, 24, 6);
    } else {
      ctx.rect(12, H - 36, 238, 24);
    }
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#7dd3fc';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(t('map.label.128bitCel'), 22, H - 20);
    ctx.restore();

    return true;
  }
}

let singleton = null;

export function pickCel128Entity(cx, cy) {
  if (!singleton || !singleton.available) return null;
  return singleton.pickEntity(cx, cy);
}

export function renderCel128WebGL(engine, ctx, dynamicOverrides, completed, openedChests) {
  try {
    if (!singleton) {
      singleton = new WebGLCel128Renderer();
    }
    if (!singleton.available || singleton.contextLost) return false;
    return singleton.render(engine, ctx, dynamicOverrides, completed, openedChests);
  } catch (err) {
    console.warn('128-Bit Cel-Shaded WebGL renderer fell back:', err);
    if (singleton) singleton.available = false;
    return false;
  }
}
