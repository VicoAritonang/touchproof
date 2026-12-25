import type { Pt } from '../core/geom';

/**
 * A sheet of paper made of triangles. When its picture changes, only the triangles that differ turn over,
 * starting from one point. Every triangle turns on its own axis, so the light catches each one at another moment.
 */
export interface Face { w: number; h: number; /** Colour in RGB, height of the paper in alpha. */ px: Uint8ClampedArray; night?: boolean; none?: boolean }
/** Nothing to see: the page while you are only allowed to feel it. */
export const NIGHT: Face = { w: 2, h: 2, px: new Uint8ClampedArray(16).fill(0), night: true };

/** No sheet yet. Turning from this one makes the paper put itself together. */
export const VOID: Face = { w: 2, h: 2, px: new Uint8ClampedArray(16), none: true };

const SIDE = 11, ROW = (SIDE * Math.sqrt(3)) / 2, ROWS = Math.ceil(200 / ROW), COLS = Math.ceil(200 / SIDE) + 2;
/** Room around the sheet, so that a turning triangle is not cut off. */
export const PAD = 1.16;
const TURN = 0.42;

const VERT = `#version 300 es
layout(location=0) in vec2 aPos; layout(location=1) in vec3 aCen; layout(location=2) in vec2 aTurn;
uniform float uT; uniform vec3 uPoint; uniform vec2 uFrom, uTilt;
out vec2 vPage; out vec3 vBar; out vec2 vAt; flat out float vRnd, vFace; flat out mat3 vR;
mat3 turn(vec3 a, float t) { float s = sin(t), c = cos(t), k = 1. - c; return mat3(k*a.x*a.x+c, k*a.x*a.y+a.z*s, k*a.x*a.z-a.y*s, k*a.x*a.y-a.z*s, k*a.y*a.y+c, k*a.y*a.z+a.x*s, k*a.x*a.z+a.y*s, k*a.y*a.z-a.x*s, k*a.z*a.z+c); }
void main() {
  float p = clamp((uT - aTurn.x) / ${TURN}, 0., 1.); p = p * p * (3. - 2. * p);
  float q = p * aTurn.y;
  vFace = p < .5 ? 0. : 1.;
  vec2 out_ = aCen.xy - uFrom; float l = max(length(out_), .001); out_ /= l;
  float a = aCen.z * 1.6 - .8; out_ = mat2(cos(a), sin(a), -sin(a), cos(a)) * out_;
  mat3 R = turn(vec3(-out_.y, out_.x, 0.), q < .5 ? q * 3.14159 : (q - 1.) * 3.14159);
  vec2 d = aCen.xy - uPoint.xy; float near = uPoint.z * exp(-dot(d, d) / 900.);
  if (near > .003) R = turn(vec3(-d.y, d.x, 0.) / max(length(d), .001), -near * .2 * min(1., length(d) / 12.)) * R;
  vec3 w = vec3(aCen.xy, 0.) + R * vec3(aPos - aCen.xy, 0.);
  w.z += sin(q * 3.14159) * (10. + 18. * aCen.z) - near * 3.;
  mat3 T = turn(vec3(1., 0., 0.), uTilt.x) * turn(vec3(0., 0., 1.), uTilt.y);
  vec3 v = T * w * (1. - .55 * abs(uTilt.y) - .06 * abs(uTilt.x)); float persp = 1. - v.z / 560.;
  gl_Position = vec4(v.xy / ${(100 * PAD).toFixed(1)}, -v.z / 700. * persp, persp);
  vPage = vec2(aPos.x + 100., 100. - aPos.y); vAt = aCen.xy; vRnd = aCen.z; vR = T * R;
  int k = gl_VertexID % 3; vBar = vec3(k == 0, k == 1, k == 2);
}`;
const FRAG = `#version 300 es
precision highp float;
in vec2 vPage; in vec3 vBar; in vec2 vAt; flat in float vRnd, vFace; flat in mat3 vR;
uniform sampler2D uA, uB; uniform vec2 uNight; uniform vec3 uPoint; uniform float uNotch, uVoid;
out vec4 o;
vec4 look(vec2 uv) { return vFace < .5 ? texture(uA, uv) : texture(uB, uv); }
void main() {
  vec2 uv = vPage / 200.;
  if (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1. || vPage.x - vPage.y > 200. - uNotch) discard;
  if (uVoid > .5 && vFace < .5) discard;
  float night = vFace < .5 ? uNight.x : uNight.y;
  vec2 d = vPage - vec2(uPoint.x + 100., 100. - uPoint.y);
  vec4 c = look(uv); float e = .0034;
  float dx = look(uv + vec2(e, 0.)).a - look(uv - vec2(e, 0.)).a, dy = look(uv + vec2(0., e)).a - look(uv - vec2(0., e)).a;
  vec3 n = normalize(vR * normalize(vec3(-dx * 1.9, dy * 1.9, 1.)));
  vec3 lamp = normalize(mix(vec3(-.52, .6, .62), vec3(-d.x, d.y, 46.) / 60., uPoint.z * .55));
  float lit = dot(n, lamp), shade = clamp(1. + .95 * (lit - lamp.z), .2, 1.05);
  float glint = pow(max(0., dot(n, normalize(lamp + vec3(0., 0., 1.)))), 42.) * (1. - vR[2].z) * 5.;
  vec3 paper = c.rgb * shade + glint * .5;
  float seam = 1. - smoothstep(0., 1.4, min(vBar.x, min(vBar.y, vBar.z)) / max(fwidth(vBar.x), .0001));
  float glow = uPoint.z * exp(-dot(d, d) / 1500.);
  vec3 dark = vec3(.043, .047, .043) + vRnd * .012 + glint * vec3(.5, .42, .12) + (seam * .14 + vRnd * .05) * glow;
  o = vec4(mix(paper, dark, night), 1.);
}`;

/** Which triangle covers a point, for finding out what changed. */
function at(x: number, y: number): number {
  const r = Math.min(ROWS - 1, Math.floor(y / ROW)), off = r % 2 ? -SIDE / 2 : 0, t = 1 - (y - r * ROW) / ROW, m = Math.floor((x - off) / SIDE), u = x - off - m * SIDE;
  const k = u < (t * SIDE) / 2 ? 2 * (m - 1) + 1 : u > SIDE - (t * SIDE) / 2 ? 2 * m + 1 : 2 * m;
  return r * 2 * COLS + k + 2;
}

const pixel = (f: Face, x: number, y: number) => (Math.floor((y / 200) * f.h) * f.w + Math.floor((x / 200) * f.w)) * 4;

export class PolySheet {
  private gl: WebGL2RenderingContext;
  private where: Record<string, WebGLUniformLocation | null> = {};
  private turns = new Float32Array(ROWS * 2 * COLS * 6);
  private turnBuffer: WebGLBuffer;
  private centres: Pt[] = [];
  private rnd: number[] = [];
  private tex: [WebGLTexture, WebGLTexture];
  private a: Face | null = null;
  private b: Face | null = null;
  private t0 = 0; private ms = 1000; private end = 0; private from: Pt = [100, 100];
  private point: Pt = [100, 100]; private press = 0; private want = 0;
  private tiltNow: Pt = [0, 0]; private tiltWant: Pt = [0, 0];
  private raf = 0; private last = 0; private slow = 0; private ratio = Math.min(2, devicePixelRatio || 1);
  private still = matchMedia('(prefers-reduced-motion: reduce)');
  private size: ResizeObserver;

  constructor(private canvas: HTMLCanvasElement, notch = 0) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
    if (!gl) throw new Error('no WebGL');
    this.gl = gl;
    const shader = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader'); return s; };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'link');
    gl.useProgram(prog);
    for (const u of ['uT', 'uPoint', 'uFrom', 'uTilt', 'uA', 'uB', 'uNight', 'uNotch', 'uVoid']) this.where[u] = gl.getUniformLocation(prog, u);
    const still: number[] = [];
    let seed = 11;
    for (let r = 0; r < ROWS; r++) for (let k = 0; k < 2 * COLS; k++) {
      const m = Math.floor(k / 2) - 1, off = (r % 2 ? -SIDE / 2 : 0) + m * SIDE, y0 = r * ROW, y1 = y0 + ROW;
      const tri: Pt[] = k % 2 ? [[off + SIDE / 2, y0], [off + SIDE * 1.5, y0], [off + SIDE, y1]] : [[off, y1], [off + SIDE, y1], [off + SIDE / 2, y0]];
      const c: Pt = [(tri[0][0] + tri[1][0] + tri[2][0]) / 3, (tri[0][1] + tri[1][1] + tri[2][1]) / 3], rnd = (seed = (seed * 16807) % 2147483647) / 2147483647;
      this.centres.push(c); this.rnd.push(rnd);
      for (const p of tri) still.push(p[0] - 100, 100 - p[1], c[0] - 100, 100 - c[1], rnd);
    }
    const buffer = () => { const b = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, b); return b; };
    buffer(); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(still), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 20, 8);
    this.turnBuffer = buffer(); gl.bufferData(gl.ARRAY_BUFFER, this.turns, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 8, 0);
    const texture = () => { const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
    this.tex = [texture(), texture()];
    gl.uniform1i(this.where.uA, 0); gl.uniform1i(this.where.uB, 1); gl.uniform1f(this.where.uNotch, notch);
    gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0);
    this.size = new ResizeObserver(() => { this.fit(); this.draw(); });
    this.size.observe(canvas);
    this.fit();
  }

  private fit() {
    const s = Math.max(2, Math.round(this.canvas.clientWidth * this.ratio));
    if (this.canvas.width !== s) { this.canvas.width = this.canvas.height = s; this.gl.viewport(0, 0, s, s); }
  }
  private load(slot: 0 | 1, f: Face) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + slot); gl.bindTexture(gl.TEXTURE_2D, this.tex[slot]);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, f.w, f.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(f.px.buffer, f.px.byteOffset, f.px.length));
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  private settle() { if (!this.b) return; this.a = this.b; this.b = null; this.tex.reverse(); this.end = 0; for (const s of [0, 1] as const) { this.gl.activeTexture(this.gl.TEXTURE0 + s); this.gl.bindTexture(this.gl.TEXTURE_2D, this.tex[s]); } }

  /** Turns to another face. Returns how many triangles had to move. */
  show(f: Face, from: Pt = [100, 100], ms = 1000): number {
    this.settle();
    if (f === this.a) return 0;
    if (!this.a || this.still.matches) { this.a = f; this.load(0, f); this.draw(); return 0; }
    const a = this.a, moving = new Uint8Array(ROWS * 2 * COLS);
    if (a.none || a.night !== f.night) moving.fill(1);
    else for (let y = 0.25; y < 200; y += 0.5) for (let x = 0.25; x < 200; x += 0.5) {
      const p = pixel(a, x, y), q = pixel(f, x, y);
      if (Math.abs(a.px[p] - f.px[q]) + Math.abs(a.px[p + 1] - f.px[q + 1]) + Math.abs(a.px[p + 2] - f.px[q + 2]) > 60) moving[at(x, y)] = 1;
    }
    let n = 0, end = 0;
    this.centres.forEach((c, i) => {
      const delay = moving[i] ? (Math.hypot(c[0] - from[0], c[1] - from[1]) / 283) * 0.8 + this.rnd[i] * 0.14 : 0;
      n += moving[i]; end = Math.max(end, delay + TURN);
      for (let v = 0; v < 3; v++) { this.turns[(i * 3 + v) * 2] = delay; this.turns[(i * 3 + v) * 2 + 1] = moving[i]; }
    });
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.turnBuffer); this.gl.bufferSubData(this.gl.ARRAY_BUFFER, 0, this.turns);
    this.b = f; this.load(1, f); this.from = from; this.t0 = performance.now(); this.ms = ms; this.end = end;
    this.run();
    return n;
  }
  /** Where the finger is, in mm on the page, or null when it has left. */
  touch(p: Pt | null) { if (p) this.point = p; this.want = p && !this.still.matches ? 1 : 0; this.run(); }
  tilt(x: number, z: number) { this.tiltWant = [x, z]; if (this.still.matches) this.tiltNow = [x, z]; this.run(); }
  private run() { if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(this.step); } }
  private step = (now: number) => {
    const dt = Math.min(64, now - this.last), k = 1 - Math.exp(-dt / 110), k2 = 1 - Math.exp(-dt / 260);
    // A computer that cannot keep up gets fewer pixels instead of fewer frames.
    if (dt > 34 && this.ratio > 1 && ++this.slow > 12) { this.ratio = 1; this.slow = 0; this.fit(); }
    this.last = now; this.raf = 0;
    this.press += (this.want - this.press) * k;
    this.tiltNow = [this.tiltNow[0] + (this.tiltWant[0] - this.tiltNow[0]) * k2, this.tiltNow[1] + (this.tiltWant[1] - this.tiltNow[1]) * k2];
    if (this.b && (now - this.t0) / this.ms > this.end) this.settle();
    this.draw(now);
    if (this.b || Math.abs(this.want - this.press) > 0.004 || Math.hypot(this.tiltWant[0] - this.tiltNow[0], this.tiltWant[1] - this.tiltNow[1]) > 0.001) this.raf = requestAnimationFrame(this.step);
  };
  private draw(now = performance.now()) {
    const gl = this.gl, w = this.where;
    if (!this.a || gl.isContextLost()) return;
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(w.uT, this.b ? Math.max(0, (now - this.t0) / this.ms) : 0);
    gl.uniform3f(w.uPoint, this.point[0] - 100, 100 - this.point[1], this.press);
    gl.uniform2f(w.uFrom, this.from[0] - 100, 100 - this.from[1]);
    gl.uniform2f(w.uTilt, this.tiltNow[0], this.tiltNow[1]);
    gl.uniform2f(w.uNight, this.a.night ? 1 : 0, this.b?.night ? 1 : 0);
    gl.uniform1f(w.uVoid, this.a.none ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, ROWS * 2 * COLS * 3);
  }
  dispose() { cancelAnimationFrame(this.raf); this.size.disconnect(); this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}
