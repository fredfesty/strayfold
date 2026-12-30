// Thin WebGL2 helper layer.
const Q = typeof location === 'undefined' ? '' : location.search;
export const canvas = document.getElementById('view');
// the context is created when the page loads, so every module can simply import `gl`
export const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: /[?&](test|keep)/.test(Q) }) || canvas.getContext('webgl2', { antialias: false, alpha: false });
export const caps = { ok: !!gl, err: '' };
if (!gl) caps.err = 'The browser would not start 3D graphics (WebGL 2).\n\n1. Close every browser window, open it again, and come back here. This is often enough.\n2. If not: open the browser settings, search for "graphics acceleration", switch it on, and relaunch.\n3. If not: restart the computer, or try another browser.';
else if (!gl.getExtension('EXT_color_buffer_float')) { caps.ok = false; caps.err = 'This graphics chip cannot draw to HDR textures, which the game needs.'; }
else {
  gl.getExtension('OES_texture_float_linear'); gl.getExtension('EXT_float_blend');
  // Direct3D takes 'flat' values from the first corner; asking for the same saves the browser a slow detour
  const pv = gl.getExtension('WEBGL_provoking_vertex'); if (pv) pv.provokingVertexWEBGL(pv.FIRST_VERTEX_CONVENTION_WEBGL);
  caps.aniso = gl.getExtension('EXT_texture_filter_anisotropic'); caps.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2'); caps.par = gl.getExtension('KHR_parallel_shader_compile');
  const d = gl.getExtension('WEBGL_debug_renderer_info'); caps.gpu = d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'unknown';
}
const HEAD = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DArray;precision highp sampler2DShadow;\n';
export const FSVS = 'out vec2 uv;void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));uv=p;gl_Position=vec4(p*2.-1.,0.,1.);}';
const all = [];
export class Program {
  constructor(name, fs, vs = FSVS, defs = '') {
    this.name = name; const mk = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, HEAD + defs + s); gl.compileShader(o); return o; };
    this.v = mk(gl.VERTEX_SHADER, vs); this.f = mk(gl.FRAGMENT_SHADER, fs); this.p = gl.createProgram(); gl.attachShader(this.p, this.v); gl.attachShader(this.p, this.f); gl.linkProgram(this.p); this.ready = false; all.push(this);
  }
  done() { return !caps.par || gl.getProgramParameter(this.p, caps.par.COMPLETION_STATUS_KHR); }
  finish() {
    if (this.ready) return; const p = this.p;
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { const l = [gl.getShaderInfoLog(this.v), gl.getShaderInfoLog(this.f), gl.getProgramInfoLog(p)].filter(Boolean).join('\n'); throw new Error('Shader ' + this.name + ': ' + l); }
    this.u = {}; let unit = 0; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); gl.useProgram(p);
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i), nm = a.name.replace(/\[0\]$/, ''), l = gl.getUniformLocation(p, a.name), t = a.type; const s = { l, t, n: a.size }; if (t === gl.SAMPLER_2D || t === gl.SAMPLER_2D_ARRAY || t === gl.SAMPLER_2D_SHADOW || t === gl.SAMPLER_3D || t === gl.SAMPLER_CUBE) { s.unit = unit; gl.uniform1i(l, unit++); } this.u[nm] = s; }
    this.ready = true;
  }
  use(o) { if (!this.ready) this.finish(); gl.useProgram(this.p); if (o) this.set(o); return this; }
  set(o) {
    for (const k in o) {
      const s = this.u[k]; if (!s) continue; const v = o[k], l = s.l;
      if (s.unit !== undefined) { gl.activeTexture(gl.TEXTURE0 + s.unit); gl.bindTexture(v.target || gl.TEXTURE_2D, v.t || v); continue; }
      switch (s.t) {
        case gl.FLOAT: s.n > 1 ? gl.uniform1fv(l, v) : gl.uniform1f(l, v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(l, v); break; case gl.FLOAT_VEC3: gl.uniform3fv(l, v); break; case gl.FLOAT_VEC4: gl.uniform4fv(l, v); break;
        case gl.FLOAT_MAT4: gl.uniformMatrix4fv(l, false, v instanceof Float64Array ? Float32Array.from(v) : v); break;
        case gl.INT: case gl.BOOL: gl.uniform1i(l, v); break; case gl.INT_VEC2: gl.uniform2iv(l, v); break;
        default: throw new Error('uniform type ' + s.t + ' ' + k);
      }
    }
    return this;
  }
}
export const programs = all;
const FMT = () => ({
  rgba32f: [gl.RGBA32F, gl.RGBA, gl.FLOAT, 16], rgba8: [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, 4], rgba16f: [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, 8], r11g11b10: [gl.R11F_G11F_B10F, gl.RGB, gl.HALF_FLOAT, 4], rg16f: [gl.RG16F, gl.RG, gl.HALF_FLOAT, 4], r16f: [gl.R16F, gl.RED, gl.HALF_FLOAT, 2], r8: [gl.R8, gl.RED, gl.UNSIGNED_BYTE, 1], rg8: [gl.RG8, gl.RG, gl.UNSIGNED_BYTE, 2], r32f: [gl.R32F, gl.RED, gl.FLOAT, 4], d32: [gl.DEPTH_COMPONENT32F, gl.DEPTH_COMPONENT, gl.FLOAT, 4], d24: [gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, 4],
});
export function tex(w, h, fmt, { filter = 'linear', wrap = 'clamp', mips = 1, layers = 0, data = null, aniso = 0, compare = false } = {}) {
  const [i, f, t] = FMT()[fmt], target = layers ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D, o = gl.createTexture(); gl.bindTexture(target, o);
  if (layers) gl.texStorage3D(target, mips, i, w, h, layers); else if (data) { gl.texImage2D(target, 0, i, w, h, 0, f, t, data); } else gl.texStorage2D(target, mips, i, w, h);
  const lin = filter === 'linear', mg = mips > 1 || filter === 'mip';
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, mg ? gl.LINEAR_MIPMAP_LINEAR : lin ? gl.LINEAR : gl.NEAREST); gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, lin || mg ? gl.LINEAR : gl.NEAREST);
  const wr = wrap === 'repeat' ? gl.REPEAT : gl.CLAMP_TO_EDGE; gl.texParameteri(target, gl.TEXTURE_WRAP_S, wr); gl.texParameteri(target, gl.TEXTURE_WRAP_T, wr);
  if (aniso && caps.aniso) gl.texParameterf(target, caps.aniso.TEXTURE_MAX_ANISOTROPY_EXT, aniso);
  if (compare) { gl.texParameteri(target, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(target, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); }
  return { t: o, target, w, h, fmt, mips, layers };
}
export const freeTex = t => { if (t) gl.deleteTexture(t.t); };
export function fbo(colors, depth, { layer, mip = 0 } = {}) {
  const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); colors = colors || [];
  colors.forEach((c, i) => { if (c.layers) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, c.t, mip, layer || 0); else gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, c.t, mip); });
  if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth.t, 0);
  if (colors.length) gl.drawBuffers(colors.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); else { gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); }
  const s = gl.checkFramebufferStatus(gl.FRAMEBUFFER); if (s !== gl.FRAMEBUFFER_COMPLETE) throw new Error('framebuffer incomplete 0x' + s.toString(16) + ' ' + colors.map(c => c.fmt));
  const r = colors[0] || depth; return { f, w: Math.max(1, r.w >> mip), h: Math.max(1, r.h >> mip) };
}
export const freeFbo = f => { if (f) gl.deleteFramebuffer(f.f); };
export function target(f, w, h) { gl.bindFramebuffer(gl.FRAMEBUFFER, f ? f.f : null); gl.viewport(0, 0, f ? f.w : w, f ? f.h : h); }
let emptyVao = null;
export function tri() { if (!emptyVao) emptyVao = gl.createVertexArray(); gl.bindVertexArray(emptyVao); gl.drawArrays(gl.TRIANGLES, 0, 3); }
export function blend(m) {
  if (!m) { gl.disable(gl.BLEND); return; } gl.enable(gl.BLEND);
  if (m === 'add') gl.blendFunc(gl.ONE, gl.ONE); else if (m === 'pre') gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); else if (m === 'fog') gl.blendFuncSeparate(gl.ONE, gl.SRC_ALPHA, gl.ZERO, gl.ONE); else if (m === 'mul') gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
}
