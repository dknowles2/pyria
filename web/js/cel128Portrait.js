// Lightweight Offscreen WebGL 3D Cel-Shaded Portrait Renderer for 128-Bit Era UI, Modals & Cutscenes
// Renders the exact GameCube/Wind Waker cel-shaded characters from cel128Characters.js with
// 2-pass inverted-hull ink outlines and bright studio toon lighting.

import {
  CEL128_DRAGON_PALETTES,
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

const PORTRAIT_SIZE = 192;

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

function compileProg(gl, vsSrc, fsSrc) {
  const vs = gl.createShader(gl.VERTEX_SHADER);
  const fs = gl.createShader(gl.FRAGMENT_SHADER);
  if (!vs || !fs) return null;
  gl.shaderSource(vs, vsSrc);
  gl.compileShader(vs);
  gl.shaderSource(fs, fsSrc);
  gl.compileShader(fs);
  if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS) || !gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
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
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

class Cel128PortraitRenderer {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = PORTRAIT_SIZE;
    this.canvas.height = PORTRAIT_SIZE;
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
    this.initGL();
  }

  initGL() {
    const gl = this.gl;
    if (!gl || gl.isContextLost()) {
      this.available = false;
      return;
    }
    this.charProg = compileProg(gl, CEL_CHAR_VS, CEL_CHAR_FS);
    this.outlineProg = compileProg(gl, CEL_OUTLINE_VS, CEL_OUTLINE_FS);
    if (!this.charProg || !this.outlineProg) {
      this.available = false;
      return;
    }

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

    this.buf = gl.createBuffer();
    this.available = true;
  }

  renderMesh(mesh, eye, target, fovDeg = 32) {
    if (!this.available || this.contextLost || !mesh.data.length) return false;
    const gl = this.gl;
    const verts = mesh.toFloat32Array();
    const count = mesh.data.length / CEL_CHAR_STRIDE_FLOATS;
    const stride = CEL_CHAR_STRIDE_FLOATS * 4;

    gl.viewport(0, 0, PORTRAIT_SIZE, PORTRAIT_SIZE);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.BLEND);

    const proj = mat4Perspective((fovDeg * Math.PI) / 180, 1.0, 0.2, 20.0);
    const view = mat4LookAt(eye, target, [0, 1, 0]);
    const vp = mat4Multiply(proj, view);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STREAM_DRAW);

    // Pass 1: Inverted-hull crisp ink outline
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.FRONT);
    gl.useProgram(this.outlineProg);
    gl.uniformMatrix4fv(this.oLoc.uVP, false, vp);
    gl.uniform1f(this.oLoc.uOutlineWidth, 0.017);
    gl.uniform3fv(this.oLoc.uInkColor, [0.11, 0.08, 0.16]);
    gl.uniform3fv(this.oLoc.uFogColor, [0.6, 0.85, 1.0]);
    gl.uniform1f(this.oLoc.uFogStart, 18.0);
    gl.uniform1f(this.oLoc.uFogEnd, 25.0);
    gl.enableVertexAttribArray(this.oLoc.aPos);
    gl.vertexAttribPointer(this.oLoc.aPos, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(this.oLoc.aNorm);
    gl.vertexAttribPointer(this.oLoc.aNorm, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(this.oLoc.aColor);
    gl.vertexAttribPointer(this.oLoc.aColor, 3, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(this.oLoc.aOutline);
    gl.vertexAttribPointer(this.oLoc.aOutline, 1, gl.FLOAT, false, stride, 36);
    gl.drawArrays(gl.TRIANGLES, 0, count);
    gl.disableVertexAttribArray(this.oLoc.aPos);
    gl.disableVertexAttribArray(this.oLoc.aNorm);
    gl.disableVertexAttribArray(this.oLoc.aColor);
    gl.disableVertexAttribArray(this.oLoc.aOutline);

    // Pass 2: 3-Band Cel-Shaded Fill
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.charProg);
    gl.uniformMatrix4fv(this.cLoc.uVP, false, vp);
    gl.uniform3fv(this.cLoc.uSunDir, [0.46, 0.72, 0.56]);
    gl.uniform3fv(this.cLoc.uSunColor, [1.10, 1.06, 0.96]);
    gl.uniform3fv(this.cLoc.uAmbient, [0.58, 0.62, 0.72]);
    gl.uniform3fv(this.cLoc.uFogColor, [0.6, 0.85, 1.0]);
    gl.uniform1f(this.cLoc.uFogStart, 18.0);
    gl.uniform1f(this.cLoc.uFogEnd, 25.0);
    gl.uniform3fv(this.cLoc.uCamPos, eye);
    gl.enableVertexAttribArray(this.cLoc.aPos);
    gl.vertexAttribPointer(this.cLoc.aPos, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(this.cLoc.aNorm);
    gl.vertexAttribPointer(this.cLoc.aNorm, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(this.cLoc.aColor);
    gl.vertexAttribPointer(this.cLoc.aColor, 3, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(this.cLoc.aOutline);
    gl.vertexAttribPointer(this.cLoc.aOutline, 1, gl.FLOAT, false, stride, 36);
    gl.drawArrays(gl.TRIANGLES, 0, count);
    gl.disableVertexAttribArray(this.cLoc.aPos);
    gl.disableVertexAttribArray(this.cLoc.aNorm);
    gl.disableVertexAttribArray(this.cLoc.aColor);
    gl.disableVertexAttribArray(this.cLoc.aOutline);

    return true;
  }
}

let portraitSingleton = null;

function getRenderer() {
  if (typeof document === 'undefined') return null;
  if (!portraitSingleton) portraitSingleton = new Cel128PortraitRenderer();
  return portraitSingleton.available && !portraitSingleton.contextLost ? portraitSingleton : null;
}

export function drawHero128Portrait(ctx, appearance, direction = 'down', frameIndex = 0, dx = 0, dy = 0, dw = 64, dh = 64) {
  const r = getRenderer();
  if (!r) return false;
  const mesh = new CelCharMeshBuilder();
  const baseYaw = dirToYaw128(direction);
  const yaw = direction === 'down' ? baseYaw + 0.16 : baseYaw;
  const time = frameIndex * 0.45;
  buildHero128(mesh, 0, 0, 0, yaw, appearance || {}, frameIndex > 0, time, 1.0);
  const tallHat = appearance?.hat === 'wizard_hat' || appearance?.hat === 'dragon_helm' || appearance?.hat === 'crown';
  const eye = tallHat ? [0.22, 1.04, 2.90] : [0.22, 0.94, 2.58];
  const target = tallHat ? [0, 0.82, 0] : [0, 0.72, 0];
  if (!r.renderMesh(mesh, eye, target, tallHat ? 36 : 33)) return false;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(r.canvas, dx, dy, dw, dh);
  ctx.restore();
  return true;
}

export function drawPip128Portrait(ctx, appearance, direction = 'down', frameIndex = 0, dx = 0, dy = 0, dw = 64, dh = 64) {
  const r = getRenderer();
  if (!r) return false;
  const mesh = new CelCharMeshBuilder();
  const yaw = dirToYaw128(direction) + (direction === 'down' ? -0.22 : 0);
  buildPip128(mesh, 0, 0, 0, yaw, appearance || {}, frameIndex * 0.5, 1.1);
  if (!r.renderMesh(mesh, [0.18, 0.80, 1.85], [0, 0.62, 0], 34)) return false;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(r.canvas, dx, dy, dw, dh);
  ctx.restore();
  return true;
}

export function drawNpc128Portrait(ctx, npcKey, direction = 'down', dx = 0, dy = 0, dw = 64, dh = 64, time = 0) {
  const r = getRenderer();
  if (!r) return false;
  const key = (npcKey || '').toLowerCase();
  const isDragon = Boolean(CEL128_DRAGON_PALETTES[key]);
  const mesh = new CelCharMeshBuilder();
  const yaw = dirToYaw128(direction) + (direction === 'down' ? 0.24 : 0);
  buildNpc128(mesh, npcKey, 0, 0, 0, time, yaw);

  // Per-archetype studio framing so Lord Null's Void Crown and full dragon wingspans never clip!
  let eye = [0.22, 0.92, 2.52];
  let target = [0, 0.70, 0];
  let fov = 33;
  if (isDragon) {
    eye = [0.76, 1.24, 3.85];
    target = [0, 0.74, 0.06];
    fov = 40;
  } else if (key.includes('null')) {
    eye = [0.24, 1.18, 3.15];
    target = [0, 0.90, 0];
    fov = 37;
  } else if (key.includes('bram') || key.includes('workshop')) {
    eye = [0.22, 0.78, 2.38];
    target = [0, 0.56, 0];
    fov = 34;
  }
  if (!r.renderMesh(mesh, eye, target, fov)) return false;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(r.canvas, dx, dy, dw, dh);
  ctx.restore();
  return true;
}
