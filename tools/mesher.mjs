// Turns a Model (ordered SDF operations) into a compact triangle mesh:
// sparse block sampling -> dual contouring -> seam-aware quadric simplification -> baked normals, occlusion, colours.
import { bDist, bGrow, bUnion, smin, smax, clamp, fbm, noise3 } from './sdf.mjs';
const { abs, min, max, sqrt, floor, ceil, PI, cos, sin } = Math;
const B = 8, S = B + 1;

export function evalOps(ops, x, y, z) {
  let d = 1e9;
  for (let i = 0; i < ops.length; i++) {
    const o = ops[i]; if (o.t === 2) continue;
    const bd = bDist(o.n.b, x, y, z);
    if (o.t === 0) { if (bd > d + o.k) continue; const q = o.n.d(x, y, z); d = o.k ? smin(d, q, o.k) : (q < d ? q : d); }
    else { if (bd > 0 && -bd <= d - o.k) continue; const q = -o.n.d(x, y, z); d = o.k ? smax(d, q, o.k) : (q > d ? q : d); }
  }
  return d;
}

const DEF = { c: [0.5, 0.5, 0.5], m: 0, r: 0.6, e: 0, l: 0, k: 0, v: 0.08 };
const full = m => m.__f || (m.__f = Object.assign({}, DEF, m));
function matAt(ops, x, y, z, out) {
  let d = 1e9, own = -1;
  for (let i = 0; i < ops.length; i++) {
    const o = ops[i], bd = bDist(o.n.b, x, y, z);
    if (o.t === 0) {
      if (bd > d + o.k) continue;
      const q = o.n.d(x, y, z), M = full(o.mat);
      if (own < 0) { own = i; put(out, M, 1); d = q; continue; }
      if (o.k) { const t = clamp(0.5 + 0.5 * (d - q) / (o.k * 0.7), 0, 1); if (t > 0) put(out, M, t); if (q < d) own = i; d = smin(d, q, o.k); }
      else if (q < d) { own = i; put(out, M, 1); d = q; }
    } else if (o.t === 1) {
      if (bd > 0 && -bd <= d - o.k) continue;
      const q = -o.n.d(x, y, z);
      if (q > d) { if (o.mat) { own = i; put(out, full(o.mat), 1); } d = q; }
    } else if (bd <= 0 && o.n.d(x, y, z) < 0) { own = i; put(out, full(o.mat), 1); }
  }
  out.own = own; return own;
}
function put(o, M, t) {
  if (t >= 1) { o.r = M.c[0]; o.g = M.c[1]; o.b = M.c[2]; o.m = M.m; o.ro = M.r; o.e = M.e; o.l = M.l; o.k = M.k; o.v = M.v; return; }
  o.r += (M.c[0] - o.r) * t; o.g += (M.c[1] - o.g) * t; o.b += (M.c[2] - o.b) * t; o.m += (M.m - o.m) * t; o.ro += (M.r - o.ro) * t; o.e += (M.e - o.e) * t; o.v += (M.v - o.v) * t;
  if (t > 0.5) { o.l = M.l; o.k = M.k; }
}

export function bake(model, log = () => { }) {
  const T0 = Date.now(), { res, err, lip, clip } = model.opt, ops = model.ops;
  let b = null; for (const o of ops) if (o.t === 0) { const q = bGrow(o.n.b, o.k * 0.25); b = b ? bUnion(b, q) : q; }
  if (clip) b = [max(b[0], clip[0]), max(b[1], clip[1]), max(b[2], clip[2]), min(b[3], clip[3]), min(b[4], clip[4]), min(b[5], clip[5])];
  b = bGrow(b, res * 2.2);
  const nb = [0, 1, 2].map(i => ceil((b[i + 3] - b[i]) / (res * B))), n = nb.map(v => v * B), o0 = [b[0], b[1], b[2]];
  const gx = i => o0[0] + i * res, gy = i => o0[1] + i * res, gz = i => o0[2] + i * res;

  // coarse full-range field, used for occlusion rays and for skipping empty space
  const cs = 4, cn = n.map(v => v / cs + 1), coarse = new Float32Array(cn[0] * cn[1] * cn[2]);
  for (let k = 0, q = 0; k < cn[2]; k++) for (let j = 0; j < cn[1]; j++) for (let i = 0; i < cn[0]; i++) coarse[q++] = evalOps(ops, gx(i * cs), gy(j * cs), gz(k * cs));

  const nB = nb[0] * nb[1] * nb[2], samples = new Array(nB), local = new Array(nB), cellV = new Array(nB), hd = res * B * sqrt(3) / 2;
  let active = 0;
  for (let k = 0, q = 0; k < nb[2]; k++) for (let j = 0; j < nb[1]; j++) for (let i = 0; i < nb[0]; i++, q++) {
    const cx = gx(i * B + B / 2), cy = gy(j * B + B / 2), cz = gz(k * B + B / 2);
    let lo = 1e9, hi = -1e9;
    for (let c = 0; c < 27; c++) { const v = coarse[(i * 2 + c % 3) + cn[0] * ((j * 2 + (floor(c / 3) % 3)) + cn[1] * (k * 2 + floor(c / 9)))]; lo = min(lo, v); hi = max(hi, v); }
    if (lo > hd * 0.5 * lip + res || hi < -(hd * 0.5 * lip + res)) continue;
    const L = ops.filter(o => bDist(o.n.b, cx, cy, cz) <= hd + o.k + res * 3);
    if (!L.some(o => o.t === 0)) continue;
    const s = new Float32Array(S * S * S); let p = 0, neg = 0;
    for (let c = 0; c < S; c++) for (let d = 0; d < S; d++) for (let e = 0; e < S; e++) { const v = evalOps(L, gx(i * B + e), gy(j * B + d), gz(k * B + c)); s[p++] = v; if (v < 0) neg++; }
    samples[q] = s; local[q] = L; active++;
  }
  const field = (x, y, z) => { // trilinear lookup, fine where available
    let u = (x - o0[0]) / res, v = (y - o0[1]) / res, w = (z - o0[2]) / res;
    if (u < 0 || v < 0 || w < 0 || u >= n[0] || v >= n[1] || w >= n[2]) return 1;
    const bi = floor(u / B) + nb[0] * (floor(v / B) + nb[1] * floor(w / B)), s = samples[bi];
    let A, sx, sy;
    if (s) { u -= floor(u / B) * B; v -= floor(v / B) * B; w -= floor(w / B) * B; A = s; sx = S; sy = S; }
    else { u /= cs; v /= cs; w /= cs; A = coarse; sx = cn[0]; sy = cn[1]; }
    const i = floor(u), j = floor(v), k = floor(w), a = u - i, c = v - j, e = w - k, p = i + sx * (j + sy * k), q = p + sx * sy;
    const l1 = A[p] + (A[p + 1] - A[p]) * a, l2 = A[p + sx] + (A[p + sx + 1] - A[p + sx]) * a, l3 = A[q] + (A[q + 1] - A[q]) * a, l4 = A[q + sx] + (A[q + sx + 1] - A[q + sx]) * a;
    const m1 = l1 + (l2 - l1) * c, m2 = l3 + (l4 - l3) * c; return m1 + (m2 - m1) * e;
  };

  // ---- dual contouring
  const edges = new Map(), EP = [], P = [];
  const gi = (i, j, k) => i + (n[0] + 1) * (j + (n[1] + 1) * k);
  const CE = [[0, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 1, 1, 0], [0, 0, 0, 1], [1, 0, 0, 1], [0, 0, 1, 1], [1, 0, 1, 1], [0, 0, 0, 2], [1, 0, 0, 2], [0, 1, 0, 2], [1, 1, 0, 2]];
  const grd = (L, x, y, z, h) => {
    const a = evalOps(L, x + h, y - h, z - h), c = evalOps(L, x - h, y - h, z + h), d = evalOps(L, x - h, y + h, z - h), e = evalOps(L, x + h, y + h, z + h);
    let u = a - c - d + e, v = -a - c + d + e, w = -a + c - d + e; const l = sqrt(u * u + v * v + w * w) || 1; return [u / l, v / l, w / l];
  };
  for (let bk = 0, bi = 0; bk < nb[2]; bk++) for (let bj = 0; bj < nb[1]; bj++) for (let bx = 0; bx < nb[0]; bx++, bi++) {
    const s = samples[bi]; if (!s) continue; const L = local[bi], cv = cellV[bi] = new Int32Array(512).fill(-1);
    for (let k = 0; k < B; k++) for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) {
      const p = i + S * (j + S * k); let m = 0;
      if (s[p] < 0) m |= 1; if (s[p + 1] < 0) m |= 2; if (s[p + S] < 0) m |= 4; if (s[p + S + 1] < 0) m |= 8;
      if (s[p + 81] < 0) m |= 16; if (s[p + 82] < 0) m |= 32; if (s[p + 81 + S] < 0) m |= 64; if (s[p + 82 + S] < 0) m |= 128;
      if (m === 0 || m === 255) continue;
      const I = bx * B + i, J = bj * B + j, K = bk * B + k;
      let mx = 0, my = 0, mz = 0, c = 0; const E = [];
      for (let e = 0; e < 12; e++) {
        const [di, dj, dk, ax] = CE[e], q = p + di + S * dj + 81 * dk, r = q + (ax === 0 ? 1 : ax === 1 ? S : 81), d0 = s[q], d1 = s[r];
        if ((d0 < 0) === (d1 < 0)) continue;
        const key = gi(I + di, J + dj, K + dk) * 3 + ax; let ei = edges.get(key);
        if (ei === undefined) {
          const X = gx(I + di), Y = gy(J + dj), Z = gz(K + dk), f = t => ax === 0 ? evalOps(L, X + t * res, Y, Z) : ax === 1 ? evalOps(L, X, Y + t * res, Z) : evalOps(L, X, Y, Z + t * res);
          let lo = 0, hi = 1, fl = d0, fh = d1, t = 0.5;
          for (let it = 0; it < 5; it++) { t = lo + (hi - lo) * clamp(fl / (fl - fh), 0.08, 0.92); const ft = f(t); if (abs(ft) < res * 0.004) break; if ((ft < 0) === (fl < 0)) { lo = t; fl = ft; } else { hi = t; fh = ft; } }
          const x = ax === 0 ? X + t * res : X, y = ax === 1 ? Y + t * res : Y, z = ax === 2 ? Z + t * res : Z;
          ei = EP.length; EP.push([x, y, z, ...grd(L, x, y, z, res * 0.12), I + di, J + dj, K + dk, ax, d0 < 0 ? 1 : 0]); edges.set(key, ei);
        }
        const q2 = EP[ei]; E.push(q2); mx += q2[0]; my += q2[1]; mz += q2[2]; c++;
      }
      mx /= c; my /= c; mz /= c;
      let a00 = 0.03, a01 = 0, a02 = 0, a11 = 0.03, a12 = 0, a22 = 0.03, b0 = 0, b1 = 0, b2 = 0;
      for (const q of E) { const nx = q[3], ny = q[4], nz = q[5], dd = nx * (q[0] - mx) + ny * (q[1] - my) + nz * (q[2] - mz); a00 += nx * nx; a01 += nx * ny; a02 += nx * nz; a11 += ny * ny; a12 += ny * nz; a22 += nz * nz; b0 += nx * dd; b1 += ny * dd; b2 += nz * dd; }
      const c00 = a11 * a22 - a12 * a12, c01 = a02 * a12 - a01 * a22, c02 = a01 * a12 - a02 * a11, det = a00 * c00 + a01 * c01 + a02 * c02;
      let x = mx + (c00 * b0 + c01 * b1 + c02 * b2) / det, y = my + (c01 * b0 + (a00 * a22 - a02 * a02) * b1 + (a01 * a02 - a00 * a12) * b2) / det, z = mz + (c02 * b0 + (a01 * a02 - a00 * a12) * b1 + (a00 * a11 - a01 * a01) * b2) / det;
      x = clamp(x, gx(I), gx(I + 1)); y = clamp(y, gy(J), gy(J + 1)); z = clamp(z, gz(K), gz(K + 1));
      cv[i + B * (j + B * k)] = P.length / 3; P.push(x, y, z);
    }
  }
  const cell = (i, j, k) => { if (i < 0 || j < 0 || k < 0 || i >= n[0] || j >= n[1] || k >= n[2]) return -1; const cv = cellV[(i >> 3) + nb[0] * ((j >> 3) + nb[1] * (k >> 3))]; return cv ? cv[(i & 7) + B * ((j & 7) + B * (k & 7))] : -1; };
  const opsAt = (x, y, z) => { const i = clamp(floor((x - o0[0]) / res / B), 0, nb[0] - 1), j = clamp(floor((y - o0[1]) / res / B), 0, nb[1] - 1), k = clamp(floor((z - o0[2]) / res / B), 0, nb[2] - 1); return local[i + nb[0] * (j + nb[1] * k)] || ops; };
  // snap vertices onto painted borders so colour edges stay crisp
  const paints = ops.filter(o => o.t === 2);
  if (paints.length) for (let v = 0; v < P.length; v += 3) for (const o of paints) {
    const x = P[v], y = P[v + 1], z = P[v + 2]; if (bDist(o.n.b, x, y, z) > res) continue;
    const f = o.n.d, d = f(x, y, z); if (abs(d) > res * 0.7) continue;
    const h = res * 0.2, N = grd(opsAt(x, y, z), x, y, z, h); let g = [(f(x + h, y, z) - d) / h, (f(x, y + h, z) - d) / h, (f(x, y, z + h) - d) / h];
    const dn = g[0] * N[0] + g[1] * N[1] + g[2] * N[2]; g = [g[0] - dn * N[0], g[1] - dn * N[1], g[2] - dn * N[2]]; const l = g[0] ** 2 + g[1] ** 2 + g[2] ** 2; if (l < 0.15) continue;
    const s = clamp(-d / l, -res * 0.7, res * 0.7); P[v] += g[0] * s; P[v + 1] += g[1] * s; P[v + 2] += g[2] * s; break;
  }
  const F = [];
  for (const q of EP) {
    const [i, j, k, ax, ins] = [q[6], q[7], q[8], q[9], q[10]];
    const c = ax === 0 ? [cell(i, j - 1, k - 1), cell(i, j, k - 1), cell(i, j, k), cell(i, j - 1, k)] : ax === 1 ? [cell(i - 1, j, k - 1), cell(i - 1, j, k), cell(i, j, k), cell(i, j, k - 1)] : [cell(i - 1, j - 1, k), cell(i, j - 1, k), cell(i, j, k), cell(i - 1, j, k)];
    if (c[0] < 0 || c[1] < 0 || c[2] < 0 || c[3] < 0) continue; if (!ins) { const t = c[1]; c[1] = c[3]; c[3] = t; }
    const md = (a, e) => abs(field((P[a * 3] + P[e * 3]) / 2, (P[a * 3 + 1] + P[e * 3 + 1]) / 2, (P[a * 3 + 2] + P[e * 3 + 2]) / 2));
    if (md(c[0], c[2]) <= md(c[1], c[3])) F.push(c[0], c[1], c[2], c[0], c[2], c[3]); else F.push(c[0], c[1], c[3], c[1], c[2], c[3]);
  }
  if (!F.length) throw new Error(model.name + ': empty mesh');
  const rawT = F.length / 3, tDC = Date.now();

  // ---- occlusion on the dense mesh (guides simplification) and helper for the final one
  const DIR = []; { const c = 44; for (let i = 0; i < c; i++) { const u = (i + 0.5) / c, a = i * 2.399963, r = sqrt(u); DIR.push([r * cos(a), r * sin(a), sqrt(1 - u)]); } }
  const aoR = model.opt.ao, occl = (x, y, z, N, cnt) => {
    const [nx, ny, nz] = N, s = nz >= 0 ? 1 : -1, a = -1 / (s + nz), c = nx * ny * a, t = [1 + s * nx * nx * a, s * c, -s * nx], u = [c, s + ny * ny * a, -ny];
    let o = 0; const st = DIR.length / cnt; x += nx * res * 1.2; y += ny * res * 1.2; z += nz * res * 1.2;
    for (let i = 0; i < cnt; i++) {
      const D = DIR[floor(i * st)], dx = D[0] * t[0] + D[1] * u[0] + D[2] * nx, dy = D[0] * t[1] + D[1] * u[1] + D[2] * ny, dz = D[0] * t[2] + D[1] * u[2] + D[2] * nz;
      let q = res * 0.8;
      for (let k = 0; k < 14 && q < aoR; k++) { const d = field(x + dx * q, y + dy * q, z + dz * q); if (d < res * 0.25) { o += 1 - (q / aoR) ** 1.5; break; } q += max(d, res * 0.8); }
    }
    return 1 - o / cnt;
  };
  const nV = P.length / 3, tmp = {}; let ao0 = new Float32Array(nV);
  const VN = new Float32Array(nV * 3);
  for (let i = 0; i < F.length; i += 3) { const [a, c, d] = [F[i] * 3, F[i + 1] * 3, F[i + 2] * 3], ux = P[c] - P[a], uy = P[c + 1] - P[a + 1], uz = P[c + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const q of [a, c, d]) { VN[q] += x; VN[q + 1] += y; VN[q + 2] += z; } }
  for (let v = 0; v < nV; v++) { const l = Math.hypot(VN[v * 3], VN[v * 3 + 1], VN[v * 3 + 2]) || 1, N = [VN[v * 3] / l, VN[v * 3 + 1] / l, VN[v * 3 + 2] / l]; ao0[v] = occl(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], N, 14); }
  { // one smoothing pass so sampling noise does not block collapses
    const s = Float32Array.from(ao0), c = new Float32Array(nV).fill(1); for (let i = 0; i < F.length; i += 3) for (let k = 0; k < 3; k++) { const a = F[i + k], d = F[i + (k + 1) % 3]; s[a] += ao0[d]; c[a]++; s[d] += ao0[a]; c[d]++; } for (let v = 0; v < nV; v++) ao0[v] = s[v] / c[v];
  }
  const fm = new Int32Array(rawT); for (let f = 0; f < rawT; f++) { const [a, c, d] = [F[f * 3] * 3, F[f * 3 + 1] * 3, F[f * 3 + 2] * 3], x = (P[a] + P[c] + P[d]) / 3, y = (P[a + 1] + P[c + 1] + P[d + 1]) / 3, z = (P[a + 2] + P[c + 2] + P[d + 2]) / 3; fm[f] = matAt(opsAt(x, y, z), x, y, z, tmp); const L = opsAt(x, y, z); fm[f] = ops.indexOf(L[fm[f]]); }
  const sm = simplify(Float64Array.from(P), Int32Array.from(F), fm, ao0, { maxErr: (err * res) ** 2, maxLen: (model.opt.maxLen || 16) * res, ao: model.opt.aoKeep ?? 0.09 });
  const tS = Date.now();

  // ---- corner attributes
  const { P: Q, F: G, M: gm } = sm, key = new Map(), V = [], idx = [];
  const nF = G.length / 3, order = [...Array(nF).keys()], mort = f => { let r = 0; const c = [0, 1, 2].map(a => clamp(floor(((Q[G[f * 3] * 3 + a] + Q[G[f * 3 + 1] * 3 + a] + Q[G[f * 3 + 2] * 3 + a]) / 3 - b[a]) / (b[a + 3] - b[a]) * 1023), 0, 1023)); for (let i = 9; i >= 0; i--) r = r * 8 + (((c[0] >> i) & 1) << 2 | ((c[1] >> i) & 1) << 1 | ((c[2] >> i) & 1)); return r; };
  const mc = order.map(mort); order.sort((a, c) => mc[a] - mc[c]);
  const out = {}, cen = {};
  for (const f of order) {
    const t = [G[f * 3], G[f * 3 + 1], G[f * 3 + 2]], p = t.map(v => [Q[v * 3], Q[v * 3 + 1], Q[v * 3 + 2]]);
    const cx = (p[0][0] + p[1][0] + p[2][0]) / 3, cy = (p[0][1] + p[1][1] + p[2][1]) / 3, cz = (p[0][2] + p[1][2] + p[2][2]) / 3;
    let ux = p[1][0] - p[0][0], uy = p[1][1] - p[0][1], uz = p[1][2] - p[0][2], vx = p[2][0] - p[0][0], vy = p[2][1] - p[0][1], vz = p[2][2] - p[0][2], fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx; const fl = sqrt(fx * fx + fy * fy + fz * fz); if (fl < 1e-14) continue; fx /= fl; fy /= fl; fz /= fl;
    let cenDone = false;
    for (let k = 0; k < 3; k++) {
      const [x, y, z] = p[k], dx = cx - x, dy = cy - y, dz = cz - z, dl = sqrt(dx * dx + dy * dy + dz * dz) || 1, s = min(dl * 0.25, res * 0.8) / dl, sx = x + dx * s, sy = y + dy * s, sz = z + dz * s;
      const L = opsAt(sx, sy, sz); let N = grd(L, sx, sy, sz, res * 0.22); if (N[0] * fx + N[1] * fy + N[2] * fz < 0.25) N = [fx, fy, fz];
      const own = matAt(L, sx, sy, sz, out); let A = out;
      if (ops.indexOf(L[own]) !== gm[f]) { if (!cenDone) { const L2 = opsAt(cx, cy, cz); matAt(L2, cx, cy, cz, cen); cenDone = true; } A = cen; }
      const kk = t[k] * 512 + gm[f]; let list = key.get(kk); if (!list) key.set(kk, list = []);
      let vi = -1; for (const c of list) { const v = V[c], l = sqrt(v[3] ** 2 + v[4] ** 2 + v[5] ** 2); if (v[3] * N[0] + v[4] * N[1] + v[5] * N[2] > l * 0.93) { vi = c; v[3] += N[0]; v[4] += N[1]; v[5] += N[2]; break; } }
      if (vi < 0) { vi = V.length; list.push(vi); V.push([x, y, z, N[0], N[1], N[2], A.r, A.g, A.b, A.v, A.m, A.ro, A.e, A.l | A.k << 4]); }
      idx.push(vi);
    }
  }
  for (const v of V) {
    const [x, y, z] = v, l = sqrt(v[3] ** 2 + v[4] ** 2 + v[5] ** 2) || 1, N = [v[3] / l, v[4] / l, v[5] / l]; v[3] = N[0]; v[4] = N[1]; v[5] = N[2];
    const o = occl(x, y, z, N, 44), r = res * 2.5, cv = clamp((field(x + N[0] * r, y + N[1] * r, z + N[2] * r) + field(x - N[0] * r, y - N[1] * r, z - N[2] * r)) / r, -1, 1), va = v[9], s = 1 / model.opt.ao;
    const nv = 1 + va * 1.6 * fbm(x * 2.3 * s + 11.3, y * 2.3 * s, z * 2.3 * s, 3) + va * 0.9 * noise3(x * 11 * s, y * 11 * s, z * 11 * s), w = nv * (1 + (cv > 0 ? cv * (model.opt.wear ?? 0.35) : cv * (model.opt.dirt ?? 0.5)));
    v[14] = clamp(w, 0, 2.5); v[9] = clamp(max(o, model.opt.aoMin), 0, 1);
  }
  // bounds of the final mesh
  const bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const v of V) for (let a = 0; a < 3; a++) { bb[a] = min(bb[a], v[a]); bb[a + 3] = max(bb[a + 3], v[a]); }
  let slice = null;
  if (model.opt.slice) { // 2D distance grid through z = 0 for collisions
    const r = model.opt.slice, p = 1.5, x0 = bb[0] - p, y0 = bb[1] - p, w = ceil((bb[3] - bb[0] + 2 * p) / r) + 1, h = ceil((bb[4] - bb[1] + 2 * p) / r) + 1, d = new Int8Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) d[j * w + i] = clamp(Math.round(evalOps(ops, x0 + i * r, y0 + j * r, 0) * 40), -127, 127);
    slice = { x0, y0, w, h, r, d };
  }
  log(`${model.name.padEnd(14)} grid ${n.join('x').padEnd(12)} ${String(rawT).padStart(7)} -> ${String(idx.length / 3).padStart(6)} tris ${String(V.length).padStart(6)} verts  dc ${((tDC - T0) / 1000).toFixed(1)}s  simp ${((tS - tDC) / 1000).toFixed(1)}s  attr ${((Date.now() - tS) / 1000).toFixed(1)}s`);
  return { name: model.name, V, idx, bb, slice, tex: model.opt.tex };
}

// ---------------------------------------------------------------- quadric edge collapse with material seams
function simplify(P, F, M, A, { maxErr, maxLen, ao }) {
  const nV = P.length / 3, nF = F.length / 3, Q = new Float64Array(nV * 10), W = new Float64Array(nV), dead = new Uint8Array(nF), vdead = new Uint8Array(nV), ver = new Int32Array(nV), vf = new Array(nV);
  for (let i = 0; i < nV; i++) vf[i] = [];
  const addQ = (v, a, b, c, d, w) => { const q = v * 10; Q[q] += w * a * a; Q[q + 1] += w * a * b; Q[q + 2] += w * a * c; Q[q + 3] += w * a * d; Q[q + 4] += w * b * b; Q[q + 5] += w * b * c; Q[q + 6] += w * b * d; Q[q + 7] += w * c * c; Q[q + 8] += w * c * d; Q[q + 9] += w * d * d; };
  const fn = f => { const a = F[f * 3] * 3, b = F[f * 3 + 1] * 3, c = F[f * 3 + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; };
  const eMap = new Map();
  for (let f = 0; f < nF; f++) {
    const N = fn(f), l = Math.hypot(...N), t = [F[f * 3], F[f * 3 + 1], F[f * 3 + 2]]; for (const v of t) vf[v].push(f);
    if (l > 1e-16) { const a = N[0] / l, b = N[1] / l, c = N[2] / l, d = -(a * P[t[0] * 3] + b * P[t[0] * 3 + 1] + c * P[t[0] * 3 + 2]), w = l / 2; for (const v of t) { addQ(v, a, b, c, d, w); W[v] += w; } }
    for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3], key = a < b ? a * nV + b : b * nV + a, e = eMap.get(key); if (e === undefined) eMap.set(key, [f]); else e.push(f); }
  }
  const seam = new Uint8Array(nV);
  for (const [key, fs] of eMap) {
    if (fs.length === 2 && M[fs[0]] === M[fs[1]]) continue; const a = floor(key / nV), b = key % nV; seam[a] = seam[b] = 1;
    const ex = P[b * 3] - P[a * 3], ey = P[b * 3 + 1] - P[a * 3 + 1], ez = P[b * 3 + 2] - P[a * 3 + 2], L = Math.hypot(ex, ey, ez) || 1e-9;
    for (const f of fs) { const N = fn(f); let x = ey * N[2] - ez * N[1], y = ez * N[0] - ex * N[2], z = ex * N[1] - ey * N[0]; const l = Math.hypot(x, y, z); if (l < 1e-16) continue; x /= l; y /= l; z /= l; const d = -(x * P[a * 3] + y * P[a * 3 + 1] + z * P[a * 3 + 2]), w = L * L * 1.5; addQ(a, x, y, z, d, w); addQ(b, x, y, z, d, w); }
  }
  const ev = (q, x, y, z) => q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x + q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9];
  // heap
  let cap = eMap.size * 2 + 1024, C = new Float64Array(cap), U = new Int32Array(cap), Vv = new Int32Array(cap), SU = new Int32Array(cap), SV = new Int32Array(cap), T = new Float32Array(cap * 3), cnt = 0, H = new Int32Array(cap), hn = 0;
  const growPool = () => { cap *= 2; const g = (A, m = 1) => { const B = new A.constructor(cap * m); B.set(A); return B; }; C = g(C); U = g(U); Vv = g(Vv); SU = g(SU); SV = g(SV); T = g(T, 3); H = g(H); };
  const push = i => { let c = hn++; while (c > 0) { const p = (c - 1) >> 1; if (C[H[p]] <= C[i]) break; H[c] = H[p]; c = p; } H[c] = i; };
  const pop = () => { const r = H[0], l = H[--hn]; let c = 0; for (; ;) { let k = c * 2 + 1; if (k >= hn) break; if (k + 1 < hn && C[H[k + 1]] < C[H[k]]) k++; if (C[H[k]] >= C[l]) break; H[c] = H[k]; c = k; } H[c] = l; return r; };
  const q = new Float64Array(10);
  const cost = (u, v) => {
    for (let i = 0; i < 10; i++) q[i] = Q[u * 10 + i] + Q[v * 10 + i]; const w = W[u] + W[v] + 1e-18;
    const ux = P[u * 3], uy = P[u * 3 + 1], uz = P[u * 3 + 2], vx = P[v * 3], vy = P[v * 3 + 1], vz = P[v * 3 + 2], L2 = (ux - vx) ** 2 + (uy - vy) ** 2 + (uz - vz) ** 2;
    let best = 1e18, bx = ux, by = uy, bz = uz; const tr = (x, y, z) => { const e = max(ev(q, x, y, z), 0); if (e < best) { best = e; bx = x; by = y; bz = z; } };
    if (seam[u] && !seam[v]) tr(ux, uy, uz); else if (seam[v] && !seam[u]) tr(vx, vy, vz);
    else {
      const c00 = q[4] * q[7] - q[5] * q[5], c01 = q[2] * q[5] - q[1] * q[7], c02 = q[1] * q[5] - q[2] * q[4], det = q[0] * c00 + q[1] * c01 + q[2] * c02, sc = (q[0] + q[4] + q[7]) ** 3;
      if (abs(det) > 1e-4 * sc) { const x = -(c00 * q[3] + c01 * q[6] + c02 * q[8]) / det, y = -(c01 * q[3] + (q[0] * q[7] - q[2] * q[2]) * q[6] + (q[1] * q[2] - q[0] * q[5]) * q[8]) / det, z = -(c02 * q[3] + (q[1] * q[2] - q[0] * q[5]) * q[6] + (q[0] * q[4] - q[1] * q[1]) * q[8]) / det; const mx = (ux + vx) / 2, my = (uy + vy) / 2, mz = (uz + vz) / 2; if ((x - mx) ** 2 + (y - my) ** 2 + (z - mz) ** 2 < L2) tr(x, y, z); }
      if (best > 1e17) { tr((ux + vx) / 2, (uy + vy) / 2, (uz + vz) / 2); } tr(ux, uy, uz); tr(vx, vy, vz);
    }
    const da = (A[u] - A[v]) / ao; if (cnt >= cap) growPool(); const i = cnt++;
    C[i] = best / w + maxErr * da * da + L2 * 1e-6; U[i] = u; Vv[i] = v; SU[i] = ver[u]; SV[i] = ver[v]; T[i * 3] = bx; T[i * 3 + 1] = by; T[i * 3 + 2] = bz; if (C[i] <= maxErr) push(i); else cnt--;
  };
  for (const key of eMap.keys()) cost(floor(key / nV), key % nV); eMap.clear();
  const ml2 = maxLen * maxLen, mark = new Int32Array(nV); let stamp = 0;
  while (hn > 0) {
    const i = pop(), u = U[i], v = Vv[i]; if (vdead[u] || vdead[v] || ver[u] !== SU[i] || ver[v] !== SV[i]) continue;
    const x = T[i * 3], y = T[i * 3 + 1], z = T[i * 3 + 2];
    stamp++; let shared = 0, common = 0, ok = true;
    for (const f of vf[u]) if (!dead[f]) { const a = F[f * 3], b = F[f * 3 + 1], c = F[f * 3 + 2]; if (a === v || b === v || c === v) shared++; mark[a] = mark[b] = mark[c] = stamp; }
    if (shared !== 2) continue; const st2 = -stamp; mark[u] = mark[v] = 0;
    for (const f of vf[v]) if (!dead[f]) for (let k = 0; k < 3; k++) { const a = F[f * 3 + k]; if (mark[a] === stamp) { mark[a] = st2; common++; } }
    if (common !== 2) continue;
    for (const s of [u, v]) {
      const o = s === u ? v : u; for (const f of vf[s]) {
        if (dead[f]) continue; const a = F[f * 3], b = F[f * 3 + 1], c = F[f * 3 + 2]; if (a === o || b === o || c === o) continue;
        const e0 = a === s ? b : b === s ? c : a, e1 = a === s ? c : b === s ? a : b, x0 = P[e0 * 3], y0 = P[e0 * 3 + 1], z0 = P[e0 * 3 + 2], x1 = P[e1 * 3], y1 = P[e1 * 3 + 1], z1 = P[e1 * 3 + 2];
        const l0 = (x0 - x) ** 2 + (y0 - y) ** 2 + (z0 - z) ** 2; if (l0 > ml2) { ok = false; break; }
        const ax = x0 - P[s * 3], ay = y0 - P[s * 3 + 1], az = z0 - P[s * 3 + 2], bx = x1 - P[s * 3], by = y1 - P[s * 3 + 1], bz = z1 - P[s * 3 + 2], ox = ay * bz - az * by, oy = az * bx - ax * bz, oz = ax * by - ay * bx;
        const cx = x0 - x, cy = y0 - y, cz = z0 - z, dx = x1 - x, dy = y1 - y, dz = z1 - z, nx = cy * dz - cz * dy, ny = cz * dx - cx * dz, nz = cx * dy - cy * dx, lo = sqrt(ox * ox + oy * oy + oz * oz), ln = sqrt(nx * nx + ny * ny + nz * nz);
        const l1 = dx * dx + dy * dy + dz * dz, l2 = (x0 - x1) ** 2 + (y0 - y1) ** 2 + (z0 - z1) ** 2; if (ln < 0.05 * max(l0, l1, l2) || ox * nx + oy * ny + oz * nz < 0.5 * lo * ln) { ok = false; break; }
      } if (!ok) break;
    }
    if (!ok) continue;
    const t = 0.5; A[u] = A[u] * (1 - t) + A[v] * t; P[u * 3] = x; P[u * 3 + 1] = y; P[u * 3 + 2] = z; for (let k = 0; k < 10; k++) Q[u * 10 + k] += Q[v * 10 + k]; W[u] += W[v]; seam[u] |= seam[v]; vdead[v] = 1; ver[u]++;
    const nf = []; for (const f of vf[u]) { if (dead[f]) continue; if (F[f * 3] === v || F[f * 3 + 1] === v || F[f * 3 + 2] === v) dead[f] = 1; else nf.push(f); } for (const f of vf[v]) { if (dead[f]) continue; for (let k = 0; k < 3; k++) if (F[f * 3 + k] === v) F[f * 3 + k] = u; nf.push(f); } vf[u] = nf; vf[v] = null;
    stamp++; for (const f of nf) for (let k = 0; k < 3; k++) { const a = F[f * 3 + k]; if (a !== u && mark[a] !== stamp) { mark[a] = stamp; cost(u, a); } }
  }
  const map = new Int32Array(nV).fill(-1), oP = [], oF = [], oM = []; for (let f = 0; f < nF; f++) if (!dead[f]) { for (let k = 0; k < 3; k++) { const v = F[f * 3 + k]; if (map[v] < 0) { map[v] = oP.length / 3; oP.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); } oF.push(map[v]); } oM.push(M[f]); }
  return { P: oP, F: oF, M: oM };
}
