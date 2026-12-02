// 128-Bit GameCube / PS2 Cel-Shaded Character Models (Hero, Pip, NPCs, Dragons)
// Inspired by The Wind Waker & Kingdom Hearts:
//  - 2-pass WebGL rendering: Inverted-hull dark-ink silhouette outline pass + 3-band Toon shading pass
//  - Per-vertex outlineWeight (10 floats/vertex: x,y,z, nx,ny,nz, r,g,b, outlineScale) so facial
//    details, eye catchlights, and glowing spellbook pages stay razor-clean without ink bleed
//  - Higher-poly smooth sculpted meshes (12-segment lathes), expressive oversized eyes with dual
//    catchlights, layered cel-shaded hair locks, leather satchel, glowing Python spellbook,
//    full customization support, and 6 new 128-Bit Era Dragon Guardians!

export const CEL_CHAR_STRIDE_FLOATS = 10;

// Pass 1: Inverted-Hull Ink Outline Shader (drawn with gl.CULL_FACE + gl.FRONT)
export const CEL_OUTLINE_VS = `
  precision highp float;
  attribute vec3 aPos;
  attribute vec3 aNorm;
  attribute vec3 aColor;
  attribute float aOutline;

  uniform mat4 uVP;
  uniform float uOutlineWidth;

  varying float vDepth;
  varying float vOutline;
  varying vec3 vColor;

  void main() {
    float nLen = length(aNorm);
    vec3 n = nLen > 0.0001 ? aNorm / nLen : vec3(0.0, 1.0, 0.0);
    vec4 baseClip = uVP * vec4(aPos, 1.0);
    // Keep ink outline crisp and consistent across camera distances
    float distScale = clamp(baseClip.w * 0.105, 0.65, 2.2);
    vec3 extruded = aPos + n * (uOutlineWidth * aOutline * distScale);
    vec4 clip = uVP * vec4(extruded, 1.0);
    gl_Position = clip;
    vDepth = clip.w;
    vOutline = aOutline;
    vColor = aColor;
  }
`;

export const CEL_OUTLINE_FS = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif
  uniform vec3 uInkColor;
  uniform vec3 uFogColor;
  uniform float uFogStart;
  uniform float uFogEnd;

  varying float vDepth;
  varying float vOutline;
  varying vec3 vColor;

  void main() {
    if (vOutline < 0.05) discard;
    // Slightly tint ink with the underlying base color for warm Wind Waker linework
    vec3 ink = mix(uInkColor, vColor * 0.24, 0.35);
    float fogT = clamp((vDepth - uFogStart) / max(0.001, uFogEnd - uFogStart), 0.0, 1.0);
    fogT = fogT * fogT * (3.0 - 2.0 * fogT);
    vec3 rgb = mix(ink, uFogColor, fogT * 0.62);
    gl_FragColor = vec4(rgb, 1.0);
  }
`;

// Pass 2: 3-Band GameCube Cel-Shading + Rim Highlight + Gloss Specular Shader
export const CEL_CHAR_VS = `
  precision highp float;
  attribute vec3 aPos;
  attribute vec3 aNorm;
  attribute vec3 aColor;
  attribute float aOutline;

  uniform mat4 uVP;

  varying vec3 vNorm;
  varying vec3 vColor;
  varying float vDepth;
  varying float vOutline;
  varying vec3 vWorldPos;

  void main() {
    vec4 clip = uVP * vec4(aPos, 1.0);
    gl_Position = clip;
    vNorm = aNorm;
    vColor = aColor;
    vDepth = clip.w;
    vOutline = aOutline;
    vWorldPos = aPos;
  }
`;

export const CEL_CHAR_FS = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uAmbient;
  uniform vec3 uFogColor;
  uniform float uFogStart;
  uniform float uFogEnd;
  uniform vec3 uCamPos;

  varying vec3 vNorm;
  varying vec3 vColor;
  varying float vDepth;
  varying float vOutline;
  varying vec3 vWorldPos;

  void main() {
    // Emissive / unlit decals (aOutline < -0.5) render at full bright glow (spellbook runes, eye glints)
    if (vOutline < -0.5) {
      float fogT = clamp((vDepth - uFogStart) / max(0.001, uFogEnd - uFogStart), 0.0, 1.0);
      vec3 rgb = mix(vColor, uFogColor, fogT * 0.35);
      gl_FragColor = vec4(rgb, 1.0);
      return;
    }

    float nLen = length(vNorm);
    vec3 n = (nLen > 0.0001 ? vNorm / nLen : vec3(0.0, 1.0, 0.0)) * (gl_FrontFacing ? 1.0 : -1.0);
    vec3 sun = normalize(uSunDir);
    float ndl = dot(n, sun);

    // Classic Wind Waker 2-step + subtle warm highlight cel ramp
    float litBand = smoothstep(0.08, 0.15, ndl);
    float hiBand  = smoothstep(0.66, 0.74, ndl);

    vec3 shadowLight = uAmbient * vec3(0.84, 0.90, 1.08) + vec3(0.10, 0.14, 0.22);
    vec3 midLight    = uAmbient * 0.56 + uSunColor * 0.64;
    vec3 hiLight     = uAmbient * 0.56 + uSunColor * 0.84;

    vec3 celLight = mix(shadowLight, midLight, litBand);
    celLight = mix(celLight, hiLight, hiBand * 0.55);

    // True view-space Fresnel cel rim highlight hugging the camera-facing silhouette edge
    vec3 viewDir = normalize(uCamPos - vWorldPos);
    float fresnel = smoothstep(0.64, 0.78, 1.0 - max(0.0, dot(n, viewDir)));
    celLight += vec3(0.28, 0.34, 0.44) * fresnel * (0.40 + 0.60 * litBand);

    vec3 lit = vColor * celLight;
    float fogT = clamp((vDepth - uFogStart) / max(0.001, uFogEnd - uFogStart), 0.0, 1.0);
    fogT = fogT * fogT * (3.0 - 2.0 * fogT);
    vec3 rgb = mix(lit, uFogColor, fogT * 0.58);
    gl_FragColor = vec4(rgb, 1.0);
  }
`;

// ---- Vibrant Cel-Shaded Palettes ----
const SKIN_RGB = {
  ivory:      [0.98, 0.88, 0.80],
  peach:      [0.97, 0.79, 0.65],
  olive:      [0.83, 0.68, 0.50],
  warm_tan:   [0.90, 0.69, 0.50],
  bronze:     [0.70, 0.47, 0.31],
  deep_brown: [0.48, 0.30, 0.20],
};

const TUNIC_RGB = {
  emerald: [0.16, 0.68, 0.32],
  crimson: [0.86, 0.20, 0.26],
  navy:    [0.18, 0.36, 0.76],
  amber:   [0.94, 0.62, 0.14],
  violet:  [0.58, 0.28, 0.86],
  slate:   [0.42, 0.50, 0.62],
};

const HAIR_RGB = {
  spiky:     [0.54, 0.30, 0.12],
  windswept: [0.48, 0.28, 0.14],
  curly:     [0.26, 0.16, 0.10],
  braided:   [0.58, 0.32, 0.15],
  ponytail:  [0.52, 0.28, 0.13],
  cropped:   [0.34, 0.20, 0.12],
};

export const CEL128_DRAGON_PALETTES = {
  // 6 New 128-Bit Era Dragon Guardians
  zephyr:    { body: [0.16, 0.64, 0.88], belly: [0.88, 0.97, 1.00], wing: [0.94, 0.42, 0.34], horn: [0.98, 0.92, 0.66], crest: [0.96, 0.99, 1.00] },
  coralyn:   { body: [0.14, 0.76, 0.72], belly: [0.98, 0.86, 0.76], wing: [0.96, 0.44, 0.56], horn: [1.00, 0.88, 0.82], crest: [1.00, 0.62, 0.68] },
  solaris:   { body: [0.94, 0.58, 0.14], belly: [1.00, 0.93, 0.64], wing: [0.84, 0.24, 0.14], horn: [1.00, 0.88, 0.36], crest: [1.00, 0.80, 0.24] },
  glimmer:   { body: [0.58, 0.36, 0.88], belly: [0.86, 0.94, 1.00], wing: [0.28, 0.78, 0.96], horn: [0.76, 0.96, 1.00], crest: [0.64, 0.92, 1.00] },
  stratos:   { body: [0.18, 0.44, 0.90], belly: [0.96, 0.95, 0.82], wing: [0.36, 0.78, 1.00], horn: [1.00, 0.84, 0.22], crest: [1.00, 0.92, 0.44] },
  celestia:  { body: [0.98, 0.96, 0.92], belly: [1.00, 0.88, 0.54], wing: [0.36, 0.62, 1.00], horn: [1.00, 0.82, 0.24], crest: [0.68, 0.90, 1.00] },

  // Legacy Era Dragons (supported when visiting older realms in 128-bit mode)
  spark:     { body: [0.96, 0.70, 0.16], belly: [1.00, 0.94, 0.62], wing: [0.94, 0.38, 0.14], horn: [0.98, 0.88, 0.38], crest: [1.00, 0.82, 0.30] },
  pebble:    { body: [0.58, 0.62, 0.68], belly: [0.82, 0.84, 0.86], wing: [0.40, 0.46, 0.54], horn: [0.94, 0.78, 0.38], crest: [0.74, 0.78, 0.84] },
  emberwing: { body: [0.84, 0.18, 0.18], belly: [0.98, 0.76, 0.36], wing: [0.64, 0.12, 0.14], horn: [0.98, 0.86, 0.40], crest: [1.00, 0.56, 0.18] },
  glacier:   { body: [0.28, 0.74, 0.96], belly: [0.86, 0.96, 1.00], wing: [0.18, 0.48, 0.82], horn: [0.92, 0.98, 1.00], crest: [0.72, 0.94, 1.00] },
  bramble:   { body: [0.22, 0.66, 0.34], belly: [0.78, 0.92, 0.56], wing: [0.16, 0.46, 0.24], horn: [0.76, 0.56, 0.28], crest: [0.52, 0.84, 0.36] },
  mire:      { body: [0.40, 0.58, 0.26], belly: [0.78, 0.86, 0.50], wing: [0.26, 0.40, 0.20], horn: [0.88, 0.82, 0.50], crest: [0.64, 0.80, 0.38] },
  gale:      { body: [0.36, 0.78, 0.86], belly: [0.90, 0.98, 1.00], wing: [0.22, 0.58, 0.74], horn: [0.96, 0.96, 0.86], crest: [0.84, 0.98, 1.00] },
  nova:      { body: [0.44, 0.26, 0.84], belly: [0.98, 0.90, 0.64], wing: [0.26, 0.16, 0.62], horn: [1.00, 0.88, 0.36], crest: [0.96, 0.72, 1.00] },
  polywing:  { body: [0.26, 0.76, 0.44], belly: [0.88, 0.96, 0.66], wing: [0.18, 0.54, 0.36], horn: [0.98, 0.84, 0.32], crest: [0.58, 0.94, 0.60] },
  vertex:    { body: [0.86, 0.38, 0.24], belly: [0.98, 0.86, 0.62], wing: [0.64, 0.22, 0.18], horn: [0.96, 0.88, 0.52], crest: [1.00, 0.70, 0.34] },
  vector:    { body: [0.22, 0.56, 0.88], belly: [0.86, 0.94, 1.00], wing: [0.14, 0.36, 0.68], horn: [0.98, 0.82, 0.34], crest: [0.52, 0.84, 1.00] },
  verify:    { body: [0.74, 0.62, 0.22], belly: [0.98, 0.94, 0.74], wing: [0.54, 0.42, 0.16], horn: [0.98, 0.92, 0.54], crest: [0.98, 0.84, 0.38] },
  quasar:    { body: [0.46, 0.28, 0.86], belly: [0.82, 0.90, 1.00], wing: [0.26, 0.18, 0.64], horn: [0.72, 0.92, 1.00], crest: [0.84, 0.68, 1.00] },
  aurelion:  { body: [0.96, 0.74, 0.20], belly: [1.00, 0.96, 0.78], wing: [0.76, 0.46, 0.12], horn: [1.00, 0.96, 0.72], crest: [1.00, 0.88, 0.44] },
};

export function dirToYaw128(dir) {
  switch (dir) {
    case 'up':    return Math.PI;
    case 'left':  return -Math.PI * 0.5;
    case 'right': return Math.PI * 0.5;
    case 'down':
    default:      return 0;
  }
}

function norm3(x, y, z) {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}

function tint(c, k) {
  return [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k)];
}

// ---- Sculpted Cel-Shaded Character Mesh Builder ----
export class CelCharMeshBuilder {
  constructor() {
    this.data = [];
    this.wx = 0;
    this.wy = 0;
    this.wz = 0;
    this.cosY = 1;
    this.sinY = 0;
    this.scale = 1;
    this.outlineScale = 1.0;
  }

  setRoot(wx, wy, wz, yaw, scale = 1) {
    this.wx = wx;
    this.wy = wy;
    this.wz = wz;
    this.cosY = Math.cos(yaw);
    this.sinY = Math.sin(yaw);
    this.scale = scale;
    this.outlineScale = 1.0;
  }

  setOutline(val) {
    this.outlineScale = val;
  }

  xfPt(lx, ly, lz) {
    const sx = lx * this.scale;
    const sy = ly * this.scale;
    const sz = lz * this.scale;
    return [
      this.wx + sx * this.cosY + sz * this.sinY,
      this.wy + sy,
      this.wz - sx * this.sinY + sz * this.cosY,
    ];
  }

  xfNorm(nx, ny, nz) {
    return [
      nx * this.cosY + nz * this.sinY,
      ny,
      -nx * this.sinY + nz * this.cosY,
    ];
  }

  pushTri(p0, p1, p2, n0, n1, n2, col, outline = this.outlineScale) {
    this.data.push(
      p0[0], p0[1], p0[2], n0[0], n0[1], n0[2], col[0], col[1], col[2], outline,
      p1[0], p1[1], p1[2], n1[0], n1[1], n1[2], col[0], col[1], col[2], outline,
      p2[0], p2[1], p2[2], n2[0], n2[1], n2[2], col[0], col[1], col[2], outline
    );
  }

  makeLocalXform(rx, rz, pivot) {
    const px = pivot ? pivot[0] : 0;
    const py = pivot ? pivot[1] : 0;
    const pz = pivot ? pivot[2] : 0;
    const crx = Math.cos(rx), srx = Math.sin(rx);
    const crz = Math.cos(rz), srz = Math.sin(rz);

    const pt = (x, y, z) => {
      let dx = x - px, dy = y - py, dz = z - pz;
      if (rz !== 0) {
        const tx = dx * crz - dy * srz;
        const ty = dx * srz + dy * crz;
        dx = tx; dy = ty;
      }
      if (rx !== 0) {
        const ty = dy * crx - dz * srx;
        const tz = dy * srx + dz * crx;
        dy = ty; dz = tz;
      }
      return this.xfPt(px + dx, py + dy, pz + dz);
    };

    const nm = (nx, ny, nz) => {
      let dx = nx, dy = ny, dz = nz;
      if (rz !== 0) {
        const tx = dx * crz - dy * srz;
        const ty = dx * srz + dy * crz;
        dx = tx; dy = ty;
      }
      if (rx !== 0) {
        const ty = dy * crx - dz * srx;
        const tz = dy * srx + dz * crx;
        dy = ty; dz = tz;
      }
      return this.xfNorm(dx, dy, dz);
    };

    return { pt, nm };
  }

  addLathe(cx, cy, cz, profile, sides, defaultCol, rx = 0, rz = 0, pivot = null) {
    const xf = this.makeLocalXform(rx, rz, pivot || [cx, cy, cz]);

    for (let ri = 0; ri < profile.length - 1; ri++) {
      const a = profile[ri];
      const b = profile[ri + 1];
      const col = b.col || a.col || defaultCol;
      const xa = a.xOff || 0, xb = b.xOff || 0;
      const za = a.zOff || 0, zb = b.zOff || 0;
      const dy = b.y - a.y;
      const dr = ((b.rx + b.rz) - (a.rx + a.rz)) * 0.5;
      const slopeY = -dr / (Math.hypot(dy, dr) || 1);

      for (let i = 0; i < sides; i++) {
        const t0 = (i / sides) * Math.PI * 2;
        const t1 = ((i + 1) / sides) * Math.PI * 2;
        const c0 = Math.cos(t0), s0 = Math.sin(t0);
        const c1 = Math.cos(t1), s1 = Math.sin(t1);

        const pA0 = xf.pt(cx + xa + c0 * a.rx, cy + a.y, cz + za + s0 * a.rz);
        const pA1 = xf.pt(cx + xa + c1 * a.rx, cy + a.y, cz + za + s1 * a.rz);
        const pB0 = xf.pt(cx + xb + c0 * b.rx, cy + b.y, cz + zb + s0 * b.rz);
        const pB1 = xf.pt(cx + xb + c1 * b.rx, cy + b.y, cz + zb + s1 * b.rz);

        const n0raw = norm3(c0, slopeY, s0);
        const n1raw = norm3(c1, slopeY, s1);
        const nA0 = a.rx <= 0.0005 && a.rz <= 0.0005 ? xf.nm(0, -1, 0) : xf.nm(n0raw[0], n0raw[1], n0raw[2]);
        const nA1 = a.rx <= 0.0005 && a.rz <= 0.0005 ? xf.nm(0, -1, 0) : xf.nm(n1raw[0], n1raw[1], n1raw[2]);
        const nB0 = b.rx <= 0.0005 && b.rz <= 0.0005 ? xf.nm(0,  1, 0) : xf.nm(n0raw[0], n0raw[1], n0raw[2]);
        const nB1 = b.rx <= 0.0005 && b.rz <= 0.0005 ? xf.nm(0,  1, 0) : xf.nm(n1raw[0], n1raw[1], n1raw[2]);

        if (a.rx <= 0.0005 && a.rz <= 0.0005) {
          this.pushTri(pA0, pB0, pB1, nA0, nB0, nB1, col);
        } else if (b.rx <= 0.0005 && b.rz <= 0.0005) {
          this.pushTri(pB0, pA1, pA0, nB0, nA1, nA0, col);
        } else {
          this.pushTri(pB0, pA1, pA0, nB0, nA1, nA0, col);
          this.pushTri(pB0, pB1, pA1, nB0, nB1, nA1, col);
        }
      }
    }
  }

  addBall(cx, cy, cz, rx, ry, rz, col, segs = 12, rotX = 0, rotZ = 0, pivot = null) {
    this.addLathe(cx, cy, cz, [
      { y: -ry,        rx: 0,         rz: 0 },
      { y: -ry * 0.80, rx: rx * 0.58, rz: rz * 0.58 },
      { y: -ry * 0.42, rx: rx * 0.90, rz: rz * 0.90 },
      { y:  0,         rx: rx,        rz: rz },
      { y:  ry * 0.44, rx: rx * 0.88, rz: rz * 0.88 },
      { y:  ry * 0.80, rx: rx * 0.56, rz: rz * 0.56 },
      { y:  ry,        rx: 0,         rz: 0 },
    ], segs, col, rotX, rotZ, pivot);
  }

  addCurvedLock(p0, p1, p2, r0, r1, sides, col) {
    const seg = (a, b, ra, rb) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const len = Math.hypot(dx, dy, dz) || 1;
      const ux = dx / len, uy = dy / len, uz = dz / len;
      const ref = Math.abs(uy) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const t1 = norm3(
        uy * ref[2] - uz * ref[1],
        uz * ref[0] - ux * ref[2],
        ux * ref[1] - uy * ref[0]
      );
      const t2 = norm3(
        uy * t1[2] - uz * t1[1],
        uz * t1[0] - ux * t1[2],
        ux * t1[1] - uy * t1[0]
      );

      for (let i = 0; i < sides; i++) {
        const a0 = (i / sides) * Math.PI * 2;
        const a1 = ((i + 1) / sides) * Math.PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0);
        const c1 = Math.cos(a1), s1 = Math.sin(a1);

        const d0 = [t1[0] * c0 + t2[0] * s0, t1[1] * c0 + t2[1] * s0, t1[2] * c0 + t2[2] * s0];
        const d1 = [t1[0] * c1 + t2[0] * s1, t1[1] * c1 + t2[1] * s1, t1[2] * c1 + t2[2] * s1];

        const vA0 = this.xfPt(a[0] + d0[0] * ra, a[1] + d0[1] * ra, a[2] + d0[2] * ra);
        const vA1 = this.xfPt(a[0] + d1[0] * ra, a[1] + d1[1] * ra, a[2] + d1[2] * ra);
        const vB0 = this.xfPt(b[0] + d0[0] * rb, b[1] + d0[1] * rb, b[2] + d0[2] * rb);
        const vB1 = this.xfPt(b[0] + d1[0] * rb, b[1] + d1[1] * rb, b[2] + d1[2] * rb);
        const n0 = this.xfNorm(d0[0], d0[1], d0[2]);
        const n1 = this.xfNorm(d1[0], d1[1], d1[2]);

        if (rb <= 0.0005) {
          this.pushTri(vB0, vA0, vA1, this.xfNorm(ux, uy, uz), n0, n1, col);
        } else {
          this.pushTri(vB0, vA0, vA1, n0, n0, n1, col);
          this.pushTri(vB0, vA1, vB1, n0, n1, n1, col);
        }
      }
    };
    seg(p0, p1, r0, r1);
    seg(p1, p2, r1, 0);
  }

  addBox(cx, cy, cz, hx, hy, hz, col, rx = 0, rz = 0, pivot = null) {
    const xf = this.makeLocalXform(rx, rz, pivot || [cx, cy, cz]);
    const corners = [
      [-hx, -hy, -hz], [ hx, -hy, -hz], [ hx,  hy, -hz], [-hx,  hy, -hz],
      [-hx, -hy,  hz], [ hx, -hy,  hz], [ hx,  hy,  hz], [-hx,  hy,  hz],
    ].map(([dx, dy, dz]) => xf.pt(cx + dx, cy + dy, cz + dz));

    const faces = [
      { idx: [4, 5, 6, 7], n: [ 0,  0,  1] },
      { idx: [1, 0, 3, 2], n: [ 0,  0, -1] },
      { idx: [5, 1, 2, 6], n: [ 1,  0,  0] },
      { idx: [0, 4, 7, 3], n: [-1,  0,  0] },
      { idx: [7, 6, 2, 3], n: [ 0,  1,  0] },
      { idx: [0, 1, 5, 4], n: [ 0, -1,  0] },
    ];
    for (const f of faces) {
      const n = xf.nm(f.n[0], f.n[1], f.n[2]);
      const [a, b, c, d] = f.idx;
      this.pushTri(corners[a], corners[b], corners[c], n, n, n, col);
      this.pushTri(corners[a], corners[c], corners[d], n, n, n, col);
    }
  }

  // Flat triangle panel (double-sided) for wings, capes, ribbons
  addWingPanel(p0, p1, p2, col, outline = 0.7) {
    const v0 = this.xfPt(p0[0], p0[1], p0[2]);
    const v1 = this.xfPt(p1[0], p1[1], p1[2]);
    const v2 = this.xfPt(p2[0], p2[1], p2[2]);
    const ux = v1[0] - v0[0], uy = v1[1] - v0[1], uz = v1[2] - v0[2];
    const vx = v2[0] - v0[0], vy = v2[1] - v0[1], vz = v2[2] - v0[2];
    const n = norm3(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    const nb = [-n[0], -n[1], -n[2]];
    this.pushTri(v0, v1, v2, n, n, n, col, outline);
    this.pushTri(v0, v2, v1, nb, nb, nb, col, outline);
  }

  toFloat32Array() {
    return new Float32Array(this.data);
  }
}

// ---- Expressive Wind Waker Eyes Helper ----
function addStylizedEyes(b, headY, headZ, eyeSep, eyeR, irisCol = [0.22, 0.44, 0.24], browCol = [0.34, 0.18, 0.08], showBrows = true) {
  const prevOut = b.outlineScale;
  b.setOutline(0.0); // No ink extrusion on inner facial features!
  const white = [0.99, 0.99, 1.00];
  const dark = [0.10, 0.09, 0.14];

  for (const s of [-1, 1]) {
    // Large expressive sclera oval
    b.addBall(s * eyeSep, headY + 0.005, headZ + 0.004, eyeR * 1.15, eyeR * 1.28, eyeR * 0.48, white, 10);
    // Colored iris
    b.addBall(s * eyeSep * 0.96, headY + 0.002, headZ + 0.022, eyeR * 0.78, eyeR * 0.94, eyeR * 0.34, irisCol, 10);
    // Deep pupil
    b.addBall(s * eyeSep * 0.95, headY + 0.001, headZ + 0.032, eyeR * 0.46, eyeR * 0.58, eyeR * 0.22, dark, 8);
    // Twin glossy cel catchlights (unlit emissive white)
    b.setOutline(-1.0);
    b.addBall(s * eyeSep - 0.014, headY + eyeR * 0.44, headZ + 0.040, eyeR * 0.25, eyeR * 0.25, eyeR * 0.16, white, 6);
    b.addBall(s * eyeSep + 0.015, headY - eyeR * 0.32, headZ + 0.038, eyeR * 0.14, eyeR * 0.14, eyeR * 0.12, white, 6);
    b.setOutline(0.0);
    // Delicate upper lash curve
    b.addBox(s * eyeSep, headY + eyeR * 1.16, headZ + 0.020, eyeR * 0.92, 0.006, 0.010, dark, 0, s * -0.08);
    // Friendly slim arched eyebrow (negative s-tilt raises inner brow for an open, warm arch)
    if (showBrows) {
      b.addBox(s * eyeSep, headY + eyeR * 1.68, headZ + 0.022, eyeR * 0.88, 0.009, 0.011, browCol, 0, s * -0.12);
    }
  }
  b.setOutline(prevOut);
}

// Warm curved smile helper (3 angled tiny capsules instead of a flat bar)
function addWarmSmile(b, y, z, width = 0.046, col = [0.46, 0.22, 0.18]) {
  const prevOut = b.outlineScale;
  b.setOutline(0.0);
  b.addBox(0, y, z, width * 0.52, 0.007, 0.009, col);
  b.addBox(-width * 0.68, y + 0.009, z - 0.004, width * 0.28, 0.006, 0.008, col, 0, -0.36);
  b.addBox( width * 0.68, y + 0.009, z - 0.004, width * 0.28, 0.006, 0.008, col, 0,  0.36);
  b.setOutline(prevOut);
}

// =========================================================================
// 1. HERO (128-Bit Wind Waker Stylized Adventurer with Glowing Spellbook)
// =========================================================================
export function buildHero128(b, wx, wy, wz, yaw, appearance = {}, isMoving = false, time = 0, scale = 1.08) {
  const skin = SKIN_RGB[appearance.skin] || SKIN_RGB.warm_tan;
  const tunic = TUNIC_RGB[appearance.tunic] || TUNIC_RGB.emerald;
  const tunicDark = tint(tunic, 0.74);
  const tunicLight = tint(tunic, 1.16);
  const hairStyle = appearance.hair || 'spiky';
  const hairCol = HAIR_RGB[hairStyle] || HAIR_RGB.spiky;
  const hairHi = tint(hairCol, 1.24);
  const bootCol = [0.46, 0.26, 0.12];
  const bootCuff = [0.62, 0.38, 0.18];
  const pantsCol = [0.88, 0.80, 0.66]; // Warm Wind Waker adventuring leggings
  const beltCol = [0.34, 0.20, 0.10];
  const gold = [0.96, 0.78, 0.24];

  const phase = isMoving ? time * 9.5 : time * 2.4;
  const legSwing = isMoving ? Math.sin(phase) * 0.48 : 0;
  const armSwing = isMoving ? Math.sin(phase) * 0.38 : Math.sin(phase) * 0.05;
  const bob = isMoving ? Math.abs(Math.sin(phase)) * 0.048 : Math.sin(phase) * 0.018;

  b.setRoot(wx, wy + bob, wz, yaw, scale);
  b.setOutline(1.0);

  // ---- Articulated Legs + Cuffed Adventurer Boots ----
  for (const s of [-1, 1]) {
    const swing = s === -1 ? legSwing : -legSwing;
    const hipX = s * 0.095;
    const pivot = [hipX, 0.38, 0];
    b.addLathe(hipX, 0, 0, [
      { y: 0.02, rx: 0.068, rz: 0.092, col: tint(bootCol, 0.65) },
      { y: 0.07, rx: 0.074, rz: 0.102, col: bootCol },
      { y: 0.19, rx: 0.064, rz: 0.072, col: bootCol },
      { y: 0.24, rx: 0.078, rz: 0.082, col: bootCuff }, // Turned-down boot cuff
      { y: 0.26, rx: 0.062, rz: 0.064, col: pantsCol },
      { y: 0.39, rx: 0.072, rz: 0.072, col: pantsCol },
    ], 12, pantsCol, swing, 0, pivot);
    // Rounded toe cap
    b.addBall(hipX, 0.055, 0.068, 0.064, 0.048, 0.062, bootCol, 10, swing, 0, pivot);
  }

  // ---- Flared Tunic Torso + V-Neck Lacing + Leather Belt & Satchel ----
  b.addLathe(0, 0.30, 0, [
    { y: 0.00, rx: 0.235, rz: 0.185, col: tunicDark },  // Flared skirt hem
    { y: 0.09, rx: 0.205, rz: 0.158, col: tunic },
    { y: 0.18, rx: 0.182, rz: 0.142, col: beltCol },    // Waist belt
    { y: 0.22, rx: 0.182, rz: 0.142, col: beltCol },
    { y: 0.24, rx: 0.178, rz: 0.136, col: tunic },
    { y: 0.42, rx: 0.202, rz: 0.144, col: tunic },      // Chest / shoulders
    { y: 0.49, rx: 0.135, rz: 0.112, col: tunicLight }, // Collar
    { y: 0.53, rx: 0.074, rz: 0.074, col: skin },       // Neck base
    { y: 0.59, rx: 0.066, rz: 0.066, col: skin },       // Neck top
  ], 14, tunic);

  // Brass belt buckle + cross-strap baldric + adventurer hip satchel (from concept art!)
  b.addBox(0, 0.50, 0.148, 0.042, 0.030, 0.018, gold);
  b.addBox(0, 0.62, 0.138, 0.028, 0.18, 0.016, beltCol, 0, 0.66);
  b.addBox(-0.22, 0.44, -0.02, 0.068, 0.092, 0.056, [0.56, 0.34, 0.16], 0.08, 0.18);
  b.addBox(-0.22, 0.49, -0.02, 0.072, 0.024, 0.062, [0.42, 0.24, 0.11], 0.08, 0.18);
  // White V-neck lace undershirt accent
  b.setOutline(0.0);
  b.addBox(0, 0.74, 0.136, 0.044, 0.048, 0.014, [0.95, 0.94, 0.88]);
  b.setOutline(1.0);

  // ---- Articulated Arms + Leather Bracers + Hands ----
  // Left arm swings naturally; right arm holds the open glowing Python Spellbook slightly forward
  for (const s of [-1, 1]) {
    const shX = s * 0.228;
    const pivot = [shX, 0.74, 0];
    const swing = s === 1 ? -0.42 + armSwing * 0.35 : -armSwing;
    const flare = s * 0.14;
    // Tunic sleeve puff
    b.addBall(shX, 0.73, 0, 0.082, 0.078, 0.080, tunic, 10, swing, flare, pivot);
    // Arm cylinder -> leather bracer -> hand
    b.addLathe(shX, 0.44, 0, [
      { y: 0.00, rx: 0.046, rz: 0.046, col: skin },     // Hand
      { y: 0.06, rx: 0.054, rz: 0.054, col: bootCuff }, // Wrist bracer
      { y: 0.15, rx: 0.056, rz: 0.056, col: bootCol },
      { y: 0.17, rx: 0.048, rz: 0.048, col: skin },     // Forearm
      { y: 0.24, rx: 0.066, rz: 0.066, col: tunic },    // Sleeve cuff
      { y: 0.30, rx: 0.070, rz: 0.070, col: tunic },
    ], 10, skin, swing, flare, pivot);
  }

  // ---- Floating Open Glowing Python Spellbook (signature from concept art!) ----
  const bookHover = Math.sin(time * 3.8) * 0.022;
  const bx = 0.20, by = 0.64 + bookHover, bz = 0.27;
  const coverCol = [0.36, 0.22, 0.46];
  const pageCol = [0.96, 0.96, 0.90];
  const glowCol = [0.42, 0.88, 1.00];
  // Left & right open covers angled into a V
  b.addBox(bx - 0.062, by, bz, 0.068, 0.014, 0.088, coverCol, -0.35, -0.34);
  b.addBox(bx + 0.062, by, bz, 0.068, 0.014, 0.088, coverCol, -0.35,  0.34);
  // Crisp pages
  b.addBox(bx - 0.056, by + 0.016, bz, 0.058, 0.010, 0.078, pageCol, -0.35, -0.32);
  b.addBox(bx + 0.056, by + 0.016, bz, 0.058, 0.010, 0.078, pageCol, -0.35,  0.32);
  // Emissive cyan Python rune glow rising from the open book
  b.setOutline(-1.0);
  b.addBall(bx, by + 0.055, bz + 0.01, 0.052, 0.028, 0.042, glowCol, 8);
  b.addBall(bx - 0.03, by + 0.11 + Math.sin(time * 5) * 0.015, bz + 0.02, 0.014, 0.014, 0.014, [0.76, 0.96, 1.00], 6);
  b.addBall(bx + 0.04, by + 0.13 + Math.cos(time * 4.5) * 0.015, bz, 0.012, 0.012, 0.012, [0.76, 0.96, 1.00], 6);
  b.setOutline(1.0);

  // ---- Optional Cape ----
  if (appearance.cape) {
    const capeMap = {
      tide_cloak: [0.12, 0.56, 0.84],
      star_cape:  [0.34, 0.22, 0.72],
      ember_cape: [0.84, 0.24, 0.16],
    };
    const cCol = capeMap[appearance.cape] || [0.22, 0.44, 0.82];
    const billow = Math.sin(time * 4.5) * 0.06 + (isMoving ? 0.14 : 0.04);
    b.addWingPanel([-0.16, 0.76, -0.12], [0.16, 0.76, -0.12], [-0.24, 0.26, -0.24 - billow], cCol, 0.9);
    b.addWingPanel([0.16, 0.76, -0.12], [0.24, 0.26, -0.24 - billow], [-0.24, 0.26, -0.24 - billow], cCol, 0.9);
  }

  // ---- Sculpted Wind Waker Head (Slightly Larger Stylized Proportions!) ----
  const headY = 1.06;
  b.addBall(0, headY, 0, 0.215, 0.225, 0.208, skin, 14);
  // Subtle ears
  for (const s of [-1, 1]) {
    b.addBall(s * 0.212, headY - 0.015, -0.01, 0.036, 0.048, 0.028, skin, 8);
  }
  // Cute button nose + subtle warm blush cheeks
  b.setOutline(0.0);
  b.addBall(0, headY - 0.032, 0.205, 0.024, 0.020, 0.026, tint(skin, 0.94), 8);
  const blush = [Math.min(1, skin[0] * 1.04), skin[1] * 0.82, skin[2] * 0.82];
  b.addBall(-0.115, headY - 0.055, 0.175, 0.034, 0.020, 0.016, blush, 8);
  b.addBall( 0.115, headY - 0.055, 0.175, 0.034, 0.020, 0.016, blush, 8);
  // Warm cheerful curved smile
  addWarmSmile(b, headY - 0.095, 0.194, 0.046, [0.46, 0.22, 0.18]);
  b.setOutline(1.0);

  // Expressive oversized Wind Waker eyes
  addStylizedEyes(b, headY + 0.01, 0.186, 0.078, 0.042, [0.28, 0.44, 0.20], tint(hairCol, 0.65));

  // ---- Layered Sweeping Cel-Shaded Hair ----
  const fullHeadgear = appearance.hat === 'dragon_helm' || appearance.hat === 'hood';
  if (!fullHeadgear) {
    // Smooth crown cap
    b.addLathe(0, headY - 0.02, -0.015, [
      { y: 0.00, rx: 0.225, rz: 0.222, col: hairCol },
      { y: 0.12, rx: 0.236, rz: 0.232, col: hairCol },
      { y: 0.21, rx: 0.195, rz: 0.195, col: hairHi },
      { y: 0.26, rx: 0.00,  rz: 0.00,  col: hairHi },
    ], 14, hairCol);

    // Sweeping Wind Waker forehead bangs & side locks (tailored per hairstyle)
    if (hairStyle === 'curly') {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        b.addBall(Math.cos(a) * 0.18, headY + 0.13 + (i % 2) * 0.03, Math.sin(a) * 0.17, 0.088, 0.084, 0.084, i % 2 ? hairHi : hairCol, 10);
      }
    } else if (hairStyle === 'braided') {
      b.addCurvedLock([-0.14, headY + 0.15, 0.10], [-0.04, headY + 0.14, 0.22], [0.06, headY + 0.08, 0.22], 0.056, 0.036, 8, hairHi);
      for (const s of [-1, 1]) {
        b.addCurvedLock([s * 0.18, headY + 0.08, -0.04], [s * 0.22, headY - 0.12, -0.06], [s * 0.18, headY - 0.30, -0.04], 0.052, 0.032, 8, hairCol);
      }
    } else if (hairStyle === 'ponytail') {
      b.addCurvedLock([-0.12, headY + 0.17, 0.10], [-0.02, headY + 0.15, 0.22], [0.08, headY + 0.09, 0.22], 0.058, 0.034, 8, hairHi);
      b.addBall(0, headY + 0.06, -0.22, 0.048, 0.048, 0.048, gold, 8); // Hair tie
      b.addCurvedLock([0, headY + 0.05, -0.24], [0, headY - 0.10, -0.34], [0, headY - 0.28, -0.28], 0.072, 0.044, 10, hairCol);
    } else if (hairStyle === 'cropped') {
      b.addCurvedLock([-0.10, headY + 0.16, 0.12], [0.00, headY + 0.16, 0.22], [0.10, headY + 0.12, 0.20], 0.048, 0.032, 8, hairHi);
    } else {
      // 'spiky' / 'windswept' — iconic Wind Waker wind-swept hero locks!
      b.addCurvedLock([-0.14, headY + 0.18, 0.08], [-0.02, headY + 0.16, 0.23], [0.10, headY + 0.09, 0.23], 0.068, 0.042, 8, hairHi);
      b.addCurvedLock([ 0.06, headY + 0.20, 0.06], [ 0.16, headY + 0.16, 0.19], [0.22, headY + 0.06, 0.16], 0.062, 0.036, 8, hairCol);
      b.addCurvedLock([-0.08, headY + 0.22, 0.00], [-0.20, headY + 0.24, 0.04], [-0.28, headY + 0.16, 0.02], 0.056, 0.032, 8, hairHi);
      b.addCurvedLock([ 0.02, headY + 0.23, -0.06], [ 0.16, headY + 0.28, -0.10], [0.26, headY + 0.20, -0.14], 0.058, 0.032, 8, hairCol);
      // Sideburns framing cheeks
      for (const s of [-1, 1]) {
        b.addCurvedLock([s * 0.19, headY + 0.08, 0.06], [s * 0.21, headY - 0.02, 0.09], [s * 0.18, headY - 0.11, 0.08], 0.044, 0.024, 8, hairCol);
      }
    }
  }

  // ---- Optional Hats / Headgear ----
  if (appearance.hat === 'explorer') {
    b.addLathe(0, headY + 0.16, 0, [
      { y: 0.00, rx: 0.34, rz: 0.34, col: [0.46, 0.30, 0.16] },
      { y: 0.03, rx: 0.33, rz: 0.33, col: [0.56, 0.38, 0.20] },
      { y: 0.04, rx: 0.21, rz: 0.21, col: gold },
      { y: 0.16, rx: 0.18, rz: 0.18, col: [0.52, 0.34, 0.18] },
      { y: 0.20, rx: 0.00, rz: 0.00, col: [0.52, 0.34, 0.18] },
    ], 14, [0.52, 0.34, 0.18]);
  } else if (appearance.hat === 'wizard_hat') {
    b.addLathe(0, headY + 0.16, 0, [
      { y: 0.00, rx: 0.36, rz: 0.36, col: [0.22, 0.20, 0.62] },
      { y: 0.04, rx: 0.22, rz: 0.22, col: gold },
      { y: 0.24, rx: 0.12, rz: 0.12, xOff: 0.04, zOff: -0.05, col: [0.28, 0.24, 0.72] },
      { y: 0.44, rx: 0.00, rz: 0.00, xOff: 0.10, zOff: -0.12, col: [0.36, 0.30, 0.84] },
    ], 14, [0.28, 0.24, 0.72]);
  } else if (appearance.hat === 'dragon_helm') {
    b.addBall(0, headY + 0.06, -0.01, 0.245, 0.235, 0.24, [0.54, 0.60, 0.68], 14);
    for (const s of [-1, 1]) {
      b.addCurvedLock([s * 0.18, headY + 0.18, 0.02], [s * 0.30, headY + 0.30, -0.04], [s * 0.26, headY + 0.42, -0.10], 0.044, 0.026, 8, gold);
    }
  } else if (appearance.hat === 'crown') {
    b.addLathe(0, headY + 0.21, 0, [
      { y: 0.00, rx: 0.19, rz: 0.19, col: gold },
      { y: 0.09, rx: 0.22, rz: 0.22, col: [1.0, 0.88, 0.34] },
      { y: 0.10, rx: 0.17, rz: 0.17, col: gold },
    ], 12, gold);
  }
}

// =========================================================================
// 2. PIP (Adorable Cel-Shaded Teal & Coral Hatchling from Concept Art)
// =========================================================================
export function buildPip128(b, wx, wy, wz, yaw, appearance = {}, time = 0, scale = 1.0) {
  const teal = [0.16, 0.74, 0.66];
  const tealHi = [0.34, 0.86, 0.76];
  const belly = [0.98, 0.78, 0.56];
  const coral = [0.92, 0.44, 0.34];
  const crest = [0.54, 0.94, 0.88];

  const hover = 0.54 + Math.sin(time * 4.4) * 0.09;
  const flap = Math.sin(time * 9.5) * 0.52;

  b.setRoot(wx, wy + hover, wz, yaw, scale);
  b.setOutline(1.0);

  // Plump sculpted hatchling body + soft warm peach belly
  b.addBall(0, 0.0, 0, 0.155, 0.145, 0.185, teal, 12);
  b.addBall(0, -0.02, 0.075, 0.115, 0.108, 0.125, belly, 10);

  // Cute stubby floating paws
  for (const s of [-1, 1]) {
    b.addBall(s * 0.11, -0.10, 0.08, 0.042, 0.036, 0.048, teal, 8);
    b.addBall(s * 0.10, -0.11, -0.07, 0.046, 0.040, 0.052, teal, 8);
  }

  // Expressive oversized hatchling head
  const hy = 0.17, hz = 0.12;
  b.addBall(0, hy, hz, 0.165, 0.148, 0.162, tealHi, 12);
  // Cute little snout
  b.addBall(0, hy - 0.03, hz + 0.13, 0.078, 0.058, 0.068, tealHi, 10);
  // Twin baby horns & head crest
  b.addCurvedLock([-0.06, hy + 0.12, hz - 0.02], [-0.09, hy + 0.19, hz - 0.08], [-0.10, hy + 0.24, hz - 0.12], 0.030, 0.018, 8, crest);
  b.addCurvedLock([ 0.06, hy + 0.12, hz - 0.02], [ 0.09, hy + 0.19, hz - 0.08], [ 0.10, hy + 0.24, hz - 0.12], 0.030, 0.018, 8, crest);

  // Big shiny Wind Waker dragon eyes (no heavy brows on Pip — cute & wide-eyed!)
  addStylizedEyes(b, hy + 0.01, hz + 0.115, 0.074, 0.038, [0.14, 0.24, 0.22], [0.10, 0.36, 0.34], false);

  // Animated coral-red cel-shaded wings
  for (const s of [-1, 1]) {
    const wyUp = 0.08 + Math.sin(flap) * 0.18;
    const wyTip = 0.22 + Math.sin(flap) * 0.28;
    const pRoot = [s * 0.11, 0.05, -0.02];
    const pMid  = [s * 0.28, wyUp, -0.08];
    const pTip  = [s * 0.42, wyTip, -0.14];
    const pLow  = [s * 0.24, wyUp - 0.14, -0.14];
    // Teal leading-edge wing arm
    b.addCurvedLock(pRoot, pMid, pTip, 0.024, 0.016, 6, teal);
    // Coral wing membrane
    b.addWingPanel(pRoot, pMid, pLow, coral, 0.8);
    b.addWingPanel(pMid, pTip, pLow, coral, 0.8);
  }

  // Playful wagging tail
  const wag = Math.sin(time * 6.0) * 0.09;
  b.addCurvedLock(
    [0, -0.02, -0.15],
    [wag, 0.02, -0.32],
    [wag * 1.6, 0.12, -0.44],
    0.056, 0.028, 8, teal
  );
  b.addBall(wag * 1.6, 0.13, -0.45, 0.042, 0.032, 0.046, coral, 8);

  // Optional Pip Scarf
  if (appearance.pipScarf) {
    const scarfColors = {
      red: [0.90, 0.22, 0.24],
      gold: [0.96, 0.78, 0.20],
      starlight: [0.46, 0.36, 0.92],
    };
    const sc = scarfColors[appearance.pipScarf] || [0.90, 0.22, 0.24];
    b.addLathe(0, 0.06, 0.06, [
      { y: 0.00, rx: 0.13, rz: 0.13, col: sc },
      { y: 0.05, rx: 0.12, rz: 0.12, col: sc },
    ], 12, sc);
  }
}

// =========================================================================
// 3. MAJESTIC 128-BIT CEL-SHADED DRAGONS (6 New Guardians + Legacy Dragons)
// =========================================================================
export function buildDragon128(b, dragonKey, wx, wy, wz, yaw = 0, time = 0, scale = 1.15) {
  const pal = CEL128_DRAGON_PALETTES[dragonKey] || CEL128_DRAGON_PALETTES.zephyr;
  const hover = 0.42 + Math.sin(time * 2.6 + wx) * 0.14;
  const flap = Math.sin(time * 4.4 + wx) * 0.46;

  b.setRoot(wx, wy + hover, wz, yaw, scale);
  b.setOutline(1.0);

  // Sculpted dragon torso + bright cel-shaded chest plates
  b.addLathe(0, 0, 0, [
    { y: -0.08, rx: 0.16, rz: 0.26, col: pal.belly },
    { y:  0.04, rx: 0.24, rz: 0.34, col: pal.body },
    { y:  0.18, rx: 0.22, rz: 0.30, col: pal.body },
    { y:  0.26, rx: 0.10, rz: 0.16, col: pal.crest },
  ], 12, pal.body);
  b.addBall(0, 0.02, 0.18, 0.17, 0.15, 0.18, pal.belly, 12);

  // Graceful S-curved neck + proud horned dragon head + lower jaw
  b.addCurvedLock([0, 0.14, 0.18], [0, 0.44, 0.30], [0, 0.62, 0.38], 0.115, 0.082, 10, pal.body);
  const hy = 0.64, hz = 0.42;
  b.addBall(0, hy, hz, 0.145, 0.125, 0.185, pal.body, 12);
  b.addBall(0, hy - 0.015, hz + 0.15, 0.088, 0.056, 0.115, pal.body, 10);
  b.addBall(0, hy - 0.068, hz + 0.13, 0.072, 0.032, 0.095, pal.belly, 8);

  // Clawed dragon forelegs & hindlegs tucked in flight
  for (const s of [-1, 1]) {
    b.addCurvedLock([s * 0.16, -0.02, 0.14], [s * 0.22, -0.16, 0.20], [s * 0.18, -0.24, 0.26], 0.046, 0.028, 6, pal.body);
    b.addCurvedLock([s * 0.17, -0.04, -0.14], [s * 0.23, -0.18, -0.12], [s * 0.19, -0.26, -0.06], 0.052, 0.030, 6, pal.body);
  }

  // Sweeping twin horns (Coralyn uses branching coral antlers; Stratos uses lightning-fork horns)
  for (const s of [-1, 1]) {
    if (dragonKey === 'coralyn') {
      // Branching coral antlers with side tines
      b.addCurvedLock(
        [s * 0.07, hy + 0.08, hz - 0.02],
        [s * 0.18, hy + 0.24, hz - 0.10],
        [s * 0.24, hy + 0.38, hz - 0.16],
        0.036, 0.020, 8, pal.wing
      );
      b.addCurvedLock(
        [s * 0.14, hy + 0.18, hz - 0.07],
        [s * 0.25, hy + 0.24, hz - 0.02],
        [s * 0.30, hy + 0.32, hz + 0.02],
        0.022, 0.012, 6, pal.crest
      );
    } else if (dragonKey === 'stratos') {
      // Bold jagged golden lightning-bolt horns
      b.addCurvedLock(
        [s * 0.08, hy + 0.09, hz - 0.02],
        [s * 0.24, hy + 0.22, hz - 0.06],
        [s * 0.15, hy + 0.38, hz - 0.16],
        0.038, 0.020, 6, pal.horn
      );
      b.addCurvedLock(
        [s * 0.18, hy + 0.26, hz - 0.09],
        [s * 0.30, hy + 0.34, hz - 0.14],
        [s * 0.34, hy + 0.44, hz - 0.20],
        0.024, 0.012, 6, pal.crest
      );
    } else {
      b.addCurvedLock(
        [s * 0.07, hy + 0.08, hz - 0.02],
        [s * 0.16, hy + 0.22, hz - 0.14],
        [s * 0.14, hy + 0.32, hz - 0.26],
        0.036, 0.022, 8, pal.horn
      );
    }
  }

  // ---- Per-Dragon Signature Full-Body Elemental Embellishments ----
  const goldCol = [0.98, 0.82, 0.26];
  if (dragonKey === 'zephyr') {
    // 1. Feathered wind-crest ear plumes + golden wind-compass chest medallion
    for (const s of [-1, 1]) {
      b.addWingPanel([s * 0.12, hy + 0.03, hz - 0.02], [s * 0.38, hy + 0.16, hz - 0.22], [s * 0.20, hy - 0.05, hz - 0.20], pal.crest, 0.7);
      b.addWingPanel([s * 0.11, hy - 0.03, hz - 0.05], [s * 0.30, hy + 0.02, hz - 0.24], [s * 0.15, hy - 0.12, hz - 0.22], pal.horn, 0.6);
      // Flowing white wind-ribbon streamers trailing from shoulders!
      const wWave = Math.sin(time * 5.0 + s) * 0.07;
      b.addCurvedLock(
        [s * 0.18, 0.24, 0.10],
        [s * 0.34, 0.30 + wWave, -0.22],
        [s * 0.42, 0.24 - wWave, -0.58],
        0.026, 0.014, 6, [0.96, 0.99, 1.00]
      );
    }
    b.addBall(0, 0.08, 0.34, 0.075, 0.075, 0.032, goldCol, 10);
    b.setOutline(-1.0);
    b.addBall(0, 0.08, 0.365, 0.042, 0.042, 0.020, [0.68, 0.96, 1.00], 8);
    b.setOutline(1.0);
  } else if (dragonKey === 'coralyn') {
    // 2. Layered coral reef fan-frills + glowing sea-pearl necklace + scalloped dorsal sea-fin
    for (const s of [-1, 1]) {
      b.addWingPanel([s * 0.11, hy - 0.02, hz - 0.02], [s * 0.38, hy + 0.10, hz - 0.12], [s * 0.30, hy - 0.16, hz - 0.12], pal.wing, 0.7);
      b.addWingPanel([s * 0.10, hy - 0.10, hz - 0.04], [s * 0.32, hy - 0.06, hz - 0.16], [s * 0.24, hy - 0.24, hz - 0.14], pal.crest, 0.6);
    }
    // Luminous pearl necklace around neck & glowing chest pearl
    for (let i = -2; i <= 2; i++) {
      const a = i * 0.42;
      b.addBall(Math.sin(a) * 0.15, 0.24 - Math.abs(i) * 0.02, 0.25 + Math.cos(a) * 0.11, 0.034, 0.034, 0.034, [1.0, 0.96, 0.92], 8);
    }
    b.setOutline(-1.0);
    b.addBall(0, 0.08, 0.34, 0.064, 0.064, 0.042, [0.88, 1.00, 0.98], 10);
    b.setOutline(1.0);
    // Scalloped aquatic dorsal fin along neck & spine
    for (let i = 0; i < 4; i++) {
      const t = i / 3;
      b.addWingPanel([0, 0.18 + t * 0.34, -0.06 + t * 0.34], [0, 0.36 + t * 0.34, -0.18 + t * 0.32], [0, 0.16 + t * 0.30, -0.22 + t * 0.34], pal.wing, 0.6);
    }
  } else if (dragonKey === 'solaris') {
    // 3. Blazing 7-ray golden sun-disc crown + floating sun-orb + gilded sunstone chest armor & shoulder pauldrons
    for (let i = -3; i <= 3; i++) {
      const a = i * 0.38;
      b.addCurvedLock(
        [Math.sin(a) * 0.08, hy + 0.06, hz - 0.08],
        [Math.sin(a) * 0.26, hy + 0.22 + Math.cos(a) * 0.10, hz - 0.14],
        [Math.sin(a) * 0.38, hy + 0.32 + Math.cos(a) * 0.14, hz - 0.18],
        0.026, 0.010, 6, i % 2 === 0 ? goldCol : pal.crest
      );
    }
    // Floating radiant sun-orb between horns
    b.setOutline(-1.0);
    b.addBall(0, hy + 0.28 + Math.sin(time * 4) * 0.02, hz + 0.02, 0.056, 0.056, 0.056, [1.0, 0.94, 0.48], 10);
    b.setOutline(1.0);
    // Gilded chest sun-plate & shoulder pauldrons
    b.addBox(0, 0.08, 0.33, 0.11, 0.09, 0.036, goldCol, 0.15, 0);
    for (const s of [-1, 1]) {
      b.addBall(s * 0.24, 0.16, 0.12, 0.095, 0.072, 0.10, goldCol, 10);
    }
  } else if (dragonKey === 'glimmer') {
    // 4. Glowing faceted crystal crown, tall prism dorsal spires, diamond chest core & orbiting prism shards!
    b.setOutline(-1.0);
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      b.addCurvedLock(
        [0, 0.22 + t * 0.38, -0.10 + t * 0.42],
        [0, 0.42 + t * 0.40, -0.18 + t * 0.40],
        [0, 0.56 + t * 0.42, -0.24 + t * 0.38],
        0.044, 0.010, 6, i % 2 === 0 ? [0.58, 0.96, 1.00] : [0.84, 0.62, 1.00]
      );
    }
    // Glowing diamond crystal chest core
    b.addBall(0, 0.08, 0.34, 0.068, 0.092, 0.042, [0.54, 0.96, 1.00], 6);
    // 4 orbiting floating prism shards
    for (let i = 0; i < 4; i++) {
      const a = time * 1.8 + (i / 4) * Math.PI * 2;
      b.addBall(Math.cos(a) * 0.46, 0.40 + Math.sin(a * 2) * 0.08, 0.12 + Math.sin(a) * 0.26, 0.032, 0.068, 0.032, i % 2 ? [0.64, 0.96, 1.00] : [0.90, 0.68, 1.00], 6);
    }
    b.setOutline(1.0);
  } else if (dragonKey === 'stratos') {
    // 5. Billowing 7-puff cumulus cloud-mane collar ringing neck & shoulders + glowing golden thunder-crest!
    const cloudCol = [0.96, 0.98, 1.00];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      b.addBall(Math.cos(a) * 0.18, 0.26 + Math.sin(a) * 0.04, 0.22 + Math.sin(a) * 0.14, 0.095, 0.082, 0.095, cloudCol, 8);
    }
    // Glowing golden thunder-gem on chest + crackling wing-sparks
    b.setOutline(-1.0);
    b.addBox(0, 0.08, 0.35, 0.055, 0.085, 0.025, [1.0, 0.92, 0.30], 0, 0.45);
    for (const s of [-1, 1]) {
      b.addBall(s * 0.62, 0.46 + Math.sin(time * 6 + s) * 0.06, -0.06, 0.036, 0.036, 0.036, [1.0, 0.94, 0.42], 6);
    }
    b.setOutline(1.0);
  } else if (dragonKey === 'celestia') {
    // 6. Twin concentric floating golden astral halos + 4 cardinal star jewels + regal gold chest crest!
    b.setOutline(-1.0);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + time * 0.6;
      const isCard = i % 3 === 0;
      b.addBall(
        Math.cos(a) * 0.34,
        hy + 0.10 + Math.sin(a) * 0.30,
        hz - 0.24,
        isCard ? 0.042 : 0.024,
        isCard ? 0.042 : 0.024,
        isCard ? 0.042 : 0.024,
        isCard ? [0.68, 0.92, 1.00] : [1.0, 0.90, 0.40],
        6
      );
    }
    // Inner golden starlight ring
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - time * 1.1;
      b.addBall(Math.cos(a) * 0.20, hy + 0.10 + Math.sin(a) * 0.18, hz - 0.22, 0.020, 0.020, 0.020, [1.0, 0.95, 0.64], 6);
    }
    b.setOutline(1.0);
    // Regal gold-and-sapphire breastplate
    b.addBox(0, 0.08, 0.33, 0.12, 0.095, 0.032, goldCol, 0.12, 0);
    b.setOutline(-1.0);
    b.addBall(0, 0.08, 0.36, 0.048, 0.058, 0.024, [0.36, 0.72, 1.00], 8);
    b.setOutline(1.0);
  }
  // Glowing golden dragon eyes (slim brows)
  addStylizedEyes(b, hy + 0.02, hz + 0.11, 0.082, 0.032, [0.98, 0.80, 0.18], tint(pal.body, 0.55), true);

  // Sweeping multi-ribbed scalloped dragon wings (+ secondary angelic starlight wings for Celestia!)
  const spanBoost = dragonKey === 'celestia' || dragonKey === 'zephyr' ? 1.12 : 1.0;
  for (const s of [-1, 1]) {
    const pRoot   = [s * 0.18, 0.18, 0.04];
    const pElbow  = [s * 0.54 * spanBoost, 0.36 + flap * 0.35, -0.05];
    const pTip    = [s * 1.00 * spanBoost, 0.56 + flap * 0.62, -0.20];
    const pMidLow = [s * 0.42 * spanBoost, 0.04 + flap * 0.18, -0.26];
    const pRib2   = [s * 0.68 * spanBoost, 0.14 + flap * 0.36, -0.34];
    const pFarLow = [s * 0.88 * spanBoost, 0.26 + flap * 0.48, -0.32];

    const pRibMid = [
      (pElbow[0] + pRib2[0]) * 0.5,
      (pElbow[1] + pRib2[1]) * 0.5 + 0.04,
      (pElbow[2] + pRib2[2]) * 0.5,
    ];
    b.addCurvedLock(pRoot, pElbow, pTip, 0.038, 0.022, 8, pal.body);
    b.addCurvedLock(pElbow, pRibMid, pRib2, 0.018, 0.012, 5, pal.body);
    b.addWingPanel(pRoot, pElbow, pMidLow, pal.wing, 0.85);
    b.addWingPanel(pElbow, pRib2, pMidLow, pal.wing, 0.85);
    b.addWingPanel(pElbow, pTip, pFarLow, pal.wing, 0.85);
    b.addWingPanel(pElbow, pFarLow, pRib2, pal.wing, 0.85);

    if (dragonKey === 'celestia') {
      // Secondary lower golden-tipped celestial wings!
      const pLRoot = [s * 0.16, 0.06, -0.06];
      const pLTip  = [s * 0.72, -0.02 - flap * 0.32, -0.34];
      const pLLow  = [s * 0.48, -0.22 - flap * 0.22, -0.38];
      b.addWingPanel(pLRoot, pLTip, pLLow, goldCol, 0.7);
    }
  }

  // Flowing S-curved tail with custom per-dragon elemental tail tip!
  const sw = Math.sin(time * 3.5 + wx) * 0.14;
  const tx = sw * 1.8, ty = 0.08, tz = -0.96;
  b.addCurvedLock([0, 0.04, -0.24], [sw, -0.04, -0.62], [tx, ty, tz], 0.095, 0.042, 10, pal.body);
  if (dragonKey === 'coralyn') {
    // Wide forked mermaid caudal tail fin
    b.addWingPanel([tx, ty, tz], [tx - 0.22, ty + 0.10, tz - 0.24], [tx, ty, tz - 0.12], pal.wing, 0.7);
    b.addWingPanel([tx, ty, tz], [tx + 0.22, ty + 0.10, tz - 0.24], [tx, ty, tz - 0.12], pal.wing, 0.7);
  } else if (dragonKey === 'solaris') {
    // Blazing phoenix-flame tail torch
    b.setOutline(-1.0);
    b.addBall(tx, ty + 0.04, tz - 0.08, 0.088, 0.11, 0.12, [1.0, 0.84, 0.22], 8);
    b.setOutline(1.0);
  } else if (dragonKey === 'glimmer') {
    // Faceted crystal cluster tail mace
    b.setOutline(-1.0);
    b.addBall(tx, ty + 0.02, tz - 0.06, 0.082, 0.082, 0.11, [0.58, 0.96, 1.00], 6);
    b.setOutline(1.0);
  } else if (dragonKey === 'stratos') {
    // Fluffy storm-cloud tuft + golden spark tail
    b.addBall(tx, ty + 0.02, tz - 0.04, 0.095, 0.082, 0.095, [0.96, 0.98, 1.00], 8);
    b.setOutline(-1.0);
    b.addBall(tx, ty + 0.04, tz - 0.14, 0.048, 0.048, 0.085, goldCol, 6);
    b.setOutline(1.0);
  } else if (dragonKey === 'zephyr') {
    // Twin feathered wind-tail fan
    b.addWingPanel([tx, ty, tz], [tx - 0.18, ty + 0.08, tz - 0.22], [tx + 0.02, ty - 0.04, tz - 0.16], pal.crest, 0.7);
    b.addWingPanel([tx, ty, tz], [tx + 0.18, ty + 0.08, tz - 0.22], [tx - 0.02, ty - 0.04, tz - 0.16], pal.horn, 0.7);
  } else {
    b.addBall(tx, ty + 0.02, tz - 0.02, 0.076, 0.056, 0.092, pal.crest, 8);
  }
}

// =========================================================================
// 4. NPCS (Elder Ada, Bram the Tinkerer, Lord Null + Dragon Dispatch)
// =========================================================================
export function buildNpc128(b, spriteKey, wx, wy, wz, time = 0, yaw = 0) {
  const key = (spriteKey || '').toLowerCase();
  if (CEL128_DRAGON_PALETTES[key]) {
    buildDragon128(b, key, wx, wy, wz, yaw, time, 1.15);
    return;
  }

  const bob = Math.sin(time * 2.4 + wx) * 0.018;
  b.setRoot(wx, wy + bob, wz, yaw, 1.06);
  b.setOutline(1.0);

  if (key.includes('bram') || key.includes('workshop')) {
    // Bram the Tinkerer — stout cel-shaded dwarf smith with goggles & hammer
    const apron = [0.54, 0.32, 0.16];
    const shirt = [0.76, 0.28, 0.18];
    const beard = [0.64, 0.34, 0.14];
    const skin = SKIN_RGB.peach;
    const brass = [0.92, 0.72, 0.24];

    b.addLathe(0, 0.0, 0, [
      { y: 0.00, rx: 0.24, rz: 0.20, col: [0.34, 0.20, 0.12] },
      { y: 0.22, rx: 0.26, rz: 0.22, col: apron },
      { y: 0.56, rx: 0.25, rz: 0.20, col: shirt },
      { y: 0.64, rx: 0.12, rz: 0.12, col: skin },
    ], 14, apron);
    // Arms + Forge Hammer
    for (const s of [-1, 1]) {
      b.addBall(s * 0.29, 0.44, 0.04, 0.085, 0.13, 0.085, shirt, 10);
      b.addBall(s * 0.30, 0.31, 0.08, 0.062, 0.058, 0.062, skin, 8);
    }
    // Hammer in right hand
    b.addBox(0.32, 0.44, 0.18, 0.022, 0.20, 0.022, [0.46, 0.28, 0.14], 0.35, 0);
    b.addBox(0.32, 0.62, 0.25, 0.088, 0.056, 0.056, [0.54, 0.58, 0.64], 0.35, 0);

    // Head + big braided beard + dwarf nose, ears & brass smith goggles
    const hy = 0.84;
    b.addBall(0, hy, 0, 0.205, 0.195, 0.195, skin, 14);
    for (const s of [-1, 1]) {
      b.addBall(s * 0.205, hy - 0.01, -0.01, 0.036, 0.046, 0.028, skin, 8);
    }
    b.setOutline(0.0);
    b.addBall(0, hy - 0.022, 0.198, 0.038, 0.030, 0.034, tint(skin, 0.92), 8);
    b.setOutline(1.0);
    b.addLathe(0, hy - 0.26, 0.08, [
      { y: 0.00, rx: 0.06, rz: 0.05, col: beard },
      { y: 0.14, rx: 0.16, rz: 0.12, col: beard },
      { y: 0.24, rx: 0.19, rz: 0.14, col: beard },
    ], 12, beard);
    addStylizedEyes(b, hy + 0.02, 0.175, 0.072, 0.036, [0.22, 0.40, 0.54], beard);
    // Brass goggles perched on forehead
    for (const s of [-1, 1]) {
      b.addBall(s * 0.08, hy + 0.14, 0.16, 0.056, 0.056, 0.036, brass, 10);
      b.setOutline(-1.0);
      b.addBall(s * 0.08, hy + 0.14, 0.182, 0.036, 0.036, 0.018, [0.64, 0.92, 1.00], 8);
      b.setOutline(1.0);
    }
    return;
  }

  if (key.includes('null')) {
    // Lord Null — dramatic hovering cel-shaded Bit-Thief Overlord
    const cloak = [0.16, 0.10, 0.28];
    const trim = [0.64, 0.22, 0.94];
    const glow = [0.98, 0.28, 0.72];

    b.setRoot(wx, wy + 0.18 + Math.sin(time * 3.4) * 0.08, wz, yaw, 1.12);
    b.addLathe(0, 0.0, 0, [
      { y: 0.00, rx: 0.30, rz: 0.24, col: cloak },
      { y: 0.38, rx: 0.20, rz: 0.16, col: cloak },
      { y: 0.74, rx: 0.26, rz: 0.18, col: trim },
      { y: 0.84, rx: 0.14, rz: 0.14, col: cloak },
    ], 12, cloak);
    const hy = 1.04;
    b.addBall(0, hy, 0, 0.19, 0.20, 0.19, [0.12, 0.08, 0.20], 12);
    // Glowing glitch visor
    b.setOutline(-1.0);
    b.addBox(0, hy + 0.01, 0.17, 0.13, 0.036, 0.03, glow);
    b.setOutline(1.0);
    // Floating jagged Void Crown
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + time * 1.4;
      b.addCurvedLock(
        [Math.cos(a) * 0.16, hy + 0.18, Math.sin(a) * 0.16],
        [Math.cos(a) * 0.20, hy + 0.30, Math.sin(a) * 0.20],
        [Math.cos(a) * 0.16, hy + 0.38, Math.sin(a) * 0.16],
        0.034, 0.018, 6, trim
      );
    }
    return;
  }

  // Default: Elder Ada — wise Archivist with flowing royal robe & glowing crystal staff
  const robe = [0.22, 0.30, 0.68];
  const sash = [0.94, 0.76, 0.26];
  const skin = SKIN_RGB.olive;
  const silver = [0.88, 0.91, 0.96];

  b.addLathe(0, 0.0, 0, [
    { y: 0.00, rx: 0.26, rz: 0.22, col: tint(robe, 0.78) },
    { y: 0.34, rx: 0.20, rz: 0.17, col: robe },
    { y: 0.50, rx: 0.19, rz: 0.16, col: sash },
    { y: 0.76, rx: 0.21, rz: 0.15, col: robe },
    { y: 0.84, rx: 0.07, rz: 0.07, col: skin },
  ], 14, robe);
  for (const s of [-1, 1]) {
    b.addBall(s * 0.23, 0.62, 0.02, 0.075, 0.13, 0.075, robe, 10);
    b.addBall(s * 0.24, 0.48, 0.06, 0.048, 0.048, 0.048, skin, 8);
  }
  // Crystal staff in right hand
  b.addBox(0.28, 0.56, 0.10, 0.020, 0.56, 0.020, [0.46, 0.30, 0.16]);
  b.setOutline(-1.0);
  b.addBall(0.28, 1.18, 0.10, 0.072, 0.095, 0.072, [0.48, 0.90, 1.00], 10);
  b.setOutline(1.0);

  // Head + Silver Hair Bun + Warm Nose, Ears & Gentle Smile
  const hy = 1.04;
  b.addBall(0, hy, 0, 0.195, 0.205, 0.192, skin, 14);
  for (const s of [-1, 1]) {
    b.addBall(s * 0.195, hy - 0.01, -0.01, 0.032, 0.042, 0.024, skin, 8);
  }
  b.setOutline(0.0);
  b.addBall(0, hy - 0.028, 0.190, 0.022, 0.020, 0.024, tint(skin, 0.93), 8);
  addWarmSmile(b, hy - 0.088, 0.180, 0.042, [0.46, 0.22, 0.20]);
  b.setOutline(1.0);
  b.addBall(0, hy + 0.04, -0.02, 0.208, 0.185, 0.205, silver, 12);
  b.addBall(0, hy + 0.19, -0.10, 0.105, 0.098, 0.105, silver, 10);
  addStylizedEyes(b, hy + 0.01, 0.175, 0.072, 0.036, [0.34, 0.28, 0.62], [0.68, 0.72, 0.78]);
}
