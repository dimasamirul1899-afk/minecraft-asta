// WebGL2 renderer: a sky gradient drawn as a full-screen pass, the chunk
// geometry built by mesh.js, and a wireframe box around whatever block the
// player is aiming at. Matrices are column-major, as GL wants them.

import { buildChunkMesh } from './mesh.js';
import { CHUNK } from './world.js';

const VERT_TERRAIN = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in float aShade;
layout(location = 2) in vec3 aColor;
uniform mat4 uViewProj;
uniform vec3 uCam;
out float vShade;
out vec3 vColor;
out float vDist;
void main() {
  vec4 clip = uViewProj * vec4(aPos, 1.0);
  gl_Position = clip;
  vShade = aShade;
  vColor = aColor;
  vDist = length(aPos - uCam);
}`;

const FRAG_TERRAIN = `#version 300 es
precision highp float;
in float vShade;
in vec3 vColor;
in float vDist;
uniform vec3 uFog;
uniform float uFogDensity;
out vec4 outColor;
void main() {
  vec3 lit = vColor * vShade;
  // A touch of cool light from the sky keeps the shaded sides from going flat.
  lit += vec3(0.03, 0.05, 0.08) * vShade;
  float fog = 1.0 - exp(-pow(vDist * uFogDensity, 2.0));
  outColor = vec4(mix(lit, uFog, clamp(fog, 0.0, 1.0)), 1.0);
}`;

const VERT_SKY = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
out vec2 vNdc;
void main() {
  vNdc = aPos;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG_SKY = `#version 300 es
precision highp float;
in vec2 vNdc;
uniform mat4 uInvViewProj;
uniform vec3 uCam;
uniform vec3 uSun;
out vec4 outColor;
void main() {
  vec4 far = uInvViewProj * vec4(vNdc, 1.0, 1.0);
  vec3 dir = normalize(far.xyz / far.w - uCam);
  float h = dir.y;
  vec3 zenith = vec3(0.15, 0.33, 0.60);
  vec3 horizon = vec3(0.72, 0.86, 0.96);
  vec3 abyss = vec3(0.26, 0.31, 0.52);
  vec3 col = mix(horizon, zenith, pow(clamp(h, 0.0, 1.0), 0.55));
  col = mix(col, abyss, pow(clamp(-h, 0.0, 1.0), 0.78));
  float sd = max(dot(dir, uSun), 0.0);
  col += vec3(1.0, 0.94, 0.79) * pow(sd, 64.0) * 0.42;
  col += vec3(1.0, 0.97, 0.90) * pow(sd, 1800.0) * 2.4;
  // Dither, or the soft gradient bands on a wide sky.
  float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  col += (dither - 0.5) / 255.0;
  outColor = vec4(col, 1.0);
}`;

const VERT_LINE = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform mat4 uViewProj;
uniform vec3 uOrigin;
uniform float uScale;
void main() {
  vec3 p = uOrigin + (aPos - 0.5) * uScale + 0.5;
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

const FRAG_LINE = `#version 300 es
precision highp float;
uniform vec4 uColor;
out vec4 outColor;
void main() { outColor = uColor; }`;

function compile(gl, type, source) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    throw new Error('shader: ' + gl.getShaderInfoLog(sh) + '\n' + source);
  }
  return sh;
}

function link(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error('link: ' + gl.getProgramInfoLog(p));
  }
  return p;
}

/* ------------------------------ matrices ------------------------------ */

export function perspective(out, fovy, aspect, near, far) {
  const f = 1.0 / Math.tan(fovy / 2);
  out[0] = f / aspect; out[1] = 0; out[2] = 0; out[3] = 0;
  out[4] = 0; out[5] = f; out[6] = 0; out[7] = 0;
  out[8] = 0; out[9] = 0; out[10] = (far + near) / (near - far); out[11] = -1;
  out[12] = 0; out[13] = 0; out[14] = (2 * far * near) / (near - far); out[15] = 0;
  return out;
}

export function lookAt(out, eye, center, up) {
  let zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
  let len = Math.hypot(zx, zy, zz);
  if (len === 0) { zz = 1; len = 1; }
  zx /= len; zy /= len; zz /= len;
  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz);
  if (len < 1e-6) { xx = 1; xy = 0; xz = 0; len = 1; }
  xx /= len; xy /= len; xz /= len;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
  out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
  out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[15] = 1;
  return out;
}

export function multiply(out, a, b) {
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] =
        a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

export function invert(out, a) {
  const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
  const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
  const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
  const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;
  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) return null;
  det = 1.0 / det;
  out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
  out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
  out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
  out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
  out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
  out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
  out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
  out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
  out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
  return out;
}

const CUBE_EDGES = (() => {
  const v = [
    0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0,
    0, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 0,
    0, 0, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0, 1, 0, 1, 1, 1, 1, 0, 0, 1, 0, 1, 1,
  ];
  return new Float32Array(v);
})();

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;
    this.canvas = canvas;
    this.chunks = [];
    this.world = null;
    this.dpr = 1;
    this.width = 1;
    this.height = 1;

    this.terrain = link(gl, VERT_TERRAIN, FRAG_TERRAIN);
    this.sky = link(gl, VERT_SKY, FRAG_SKY);
    this.lines = link(gl, VERT_LINE, FRAG_LINE);
    this.uni = {
      terrain: {
        viewProj: gl.getUniformLocation(this.terrain, 'uViewProj'),
        cam: gl.getUniformLocation(this.terrain, 'uCam'),
        fog: gl.getUniformLocation(this.terrain, 'uFog'),
        fogDensity: gl.getUniformLocation(this.terrain, 'uFogDensity'),
      },
      sky: {
        invViewProj: gl.getUniformLocation(this.sky, 'uInvViewProj'),
        cam: gl.getUniformLocation(this.sky, 'uCam'),
        sun: gl.getUniformLocation(this.sky, 'uSun'),
      },
      lines: {
        viewProj: gl.getUniformLocation(this.lines, 'uViewProj'),
        origin: gl.getUniformLocation(this.lines, 'uOrigin'),
        scale: gl.getUniformLocation(this.lines, 'uScale'),
        color: gl.getUniformLocation(this.lines, 'uColor'),
      },
    };

    // Full-screen triangle for the sky.
    this.skyVao = gl.createVertexArray();
    gl.bindVertexArray(this.skyVao);
    const skyBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // Unit-cube edges for the aimed-block outline.
    this.lineVao = gl.createVertexArray();
    gl.bindVertexArray(this.lineVao);
    const lineBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
    gl.bufferData(gl.ARRAY_BUFFER, CUBE_EDGES, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.viewProj = new Float32Array(16);
    this.proj = new Float32Array(16);
    this.view = new Float32Array(16);
    this.invViewProj = new Float32Array(16);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.frontFace(gl.CCW);

    this.resize();
  }

  setWorld(world) {
    this.world = world;
    const gl = this.gl;
    for (const chunk of this.chunks) {
      if (chunk.vao) gl.deleteVertexArray(chunk.vao);
      if (chunk.posBuf) gl.deleteBuffer(chunk.posBuf);
      if (chunk.colBuf) gl.deleteBuffer(chunk.colBuf);
      if (chunk.idxBuf) gl.deleteBuffer(chunk.idxBuf);
    }
    this.chunks = [];
    for (let cz = 0; cz < world.chunkZ; cz++) {
      for (let cx = 0; cx < world.chunkX; cx++) {
        this.chunks.push({ cx, cz, vao: null, posBuf: null, colBuf: null, idxBuf: null, count: 0 });
      }
    }
    world.markAllDirty();
    this.flushDirty(Infinity);
  }

  /** Rebuild every chunk the world marked dirty; `budget` caps work per frame. */
  flushDirty(budget = 2) {
    const world = this.world;
    if (!world) return;
    let done = 0;
    for (const key of world.dirty) {
      const cx = key % world.chunkX;
      const cz = Math.floor(key / world.chunkX);
      this.rebuild(cx, cz);
      world.dirty.delete(key);
      if (++done >= budget) break;
    }
  }

  rebuild(cx, cz) {
    const gl = this.gl;
    const world = this.world;
    if (!world) return;
    const index = cz * world.chunkX + cx;
    const chunk = this.chunks[index];
    if (!chunk) return;
    const mesh = buildChunkMesh(world, cx, cz);

    if (!chunk.vao) chunk.vao = gl.createVertexArray();
    if (!chunk.posBuf) chunk.posBuf = gl.createBuffer();
    if (!chunk.colBuf) chunk.colBuf = gl.createBuffer();
    if (!chunk.idxBuf) chunk.idxBuf = gl.createBuffer();

    gl.bindVertexArray(chunk.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, chunk.posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 12);

    gl.bindBuffer(gl.ARRAY_BUFFER, chunk.colBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.colors, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.UNSIGNED_BYTE, true, 4, 0);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, chunk.idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);

    chunk.count = mesh.count;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
    if (w === this.width && h === this.height && dpr === this.dpr) return;
    this.dpr = dpr;
    this.width = w;
    this.height = h;
    this.canvas.width = w;
    this.canvas.height = h;
  }

  /**
   * camera: { pos: [x,y,z], forward: [x,y,z], up: [x,y,z], fov }
   * target: { x, y, z } block under the crosshair, or null
   *
   * Everything is redrawn each call; the caller owns timing.
   */
  frame(camera, target) {
    const gl = this.gl;
    this.resize();
    const aspect = this.width / this.height;

    perspective(this.proj, (camera.fov || 1.27), aspect, 0.08, 320);
    const center = [
      camera.pos[0] + camera.forward[0],
      camera.pos[1] + camera.forward[1],
      camera.pos[2] + camera.forward[2],
    ];
    lookAt(this.view, camera.pos, center, camera.up);
    multiply(this.viewProj, this.proj, this.view);
    invert(this.invViewProj, this.viewProj);

    gl.viewport(0, 0, this.width, this.height);
    gl.depthMask(true);
    gl.clearColor(0.72, 0.86, 0.96, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Sky: full-screen, no depth interaction.
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.sky);
    gl.uniformMatrix4fv(this.uni.sky.invViewProj, false, this.invViewProj);
    gl.uniform3fv(this.uni.sky.cam, camera.pos);
    gl.uniform3fv(this.uni.sky.sun, [0.42, 0.80, 0.43]);
    gl.bindVertexArray(this.skyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Terrain.
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(this.terrain);
    gl.uniformMatrix4fv(this.uni.terrain.viewProj, false, this.viewProj);
    gl.uniform3fv(this.uni.terrain.cam, camera.pos);
    gl.uniform3fv(this.uni.terrain.fog, [0.72, 0.86, 0.96]);
    gl.uniform1f(this.uni.terrain.fogDensity, 0.0085);
    for (const chunk of this.chunks) {
      if (!chunk.count) continue;
      gl.bindVertexArray(chunk.vao);
      gl.drawElements(gl.TRIANGLES, chunk.count, gl.UNSIGNED_INT, 0);
    }

    // Aimed block outline.
    if (target) {
      gl.useProgram(this.lines);
      gl.uniformMatrix4fv(this.uni.lines.viewProj, false, this.viewProj);
      gl.uniform3fv(this.uni.lines.origin, [target.x, target.y, target.z]);
      gl.uniform1f(this.uni.lines.scale, 1.012);
      gl.uniform4fv(this.uni.lines.color, [0.08, 0.10, 0.14, 0.75]);
      gl.bindVertexArray(this.lineVao);
      gl.drawArrays(gl.LINES, 0, 24);
    }

    gl.bindVertexArray(null);
  }

  chunkInfo() {
    let drawn = 0;
    for (const c of this.chunks) if (c.count) drawn++;
    return { chunks: this.chunks.length, drawn };
  }
}

export { CHUNK };
