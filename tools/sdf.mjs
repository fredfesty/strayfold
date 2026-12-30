// Signed-distance-field modelling kit used by the offline sculptor.
// A node is { d(x,y,z) -> distance, b: [x0,y0,z0,x1,y1,z1] } where b is a safe bounding box.
const { abs, min, max, sqrt, sin, cos, PI, floor, atan2, pow, exp } = Math;

export const rad = d => d * PI / 180;
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const N = (d, b) => ({ d, b });

// ---------------------------------------------------------------- bounds
export const bUnion = (a, b) => [min(a[0], b[0]), min(a[1], b[1]), min(a[2], b[2]), max(a[3], b[3]), max(a[4], b[4]), max(a[5], b[5])];
export const bGrow = (b, r) => [b[0] - r, b[1] - r, b[2] - r, b[3] + r, b[4] + r, b[5] + r];
export const bDist = (b, x, y, z) => {
  const dx = x < b[0] ? b[0] - x : x > b[3] ? x - b[3] : 0;
  const dy = y < b[1] ? b[1] - y : y > b[4] ? y - b[4] : 0;
  const dz = z < b[2] ? b[2] - z : z > b[5] ? z - b[5] : 0;
  return sqrt(dx * dx + dy * dy + dz * dz);
};
const bMap = (b, f) => {
  const o = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (let i = 0; i < 8; i++) {
    const p = f(b[i & 1 ? 3 : 0], b[i & 2 ? 4 : 1], b[i & 4 ? 5 : 2]);
    for (let k = 0; k < 3; k++) { o[k] = min(o[k], p[k]); o[k + 3] = max(o[k + 3], p[k]); }
  }
  return o;
};

// ---------------------------------------------------------------- noise
const PERM = new Uint8Array(512);
{ let s = 1337; const p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) PERM[i] = p[i & 255]; }
const grad = (h, x, y, z) => { h &= 15; const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z; return ((h & 1) ? -u : u) + ((h & 2) ? -v : v); };
export function noise3(x, y, z) {
  const X0 = floor(x), Y0 = floor(y), Z0 = floor(z);
  x -= X0; y -= Y0; z -= Z0;
  const X = X0 & 255, Y = Y0 & 255, Z = Z0 & 255;
  const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10), w = z * z * z * (z * (z * 6 - 15) + 10);
  const A = PERM[X] + Y, AA = PERM[A] + Z, AB = PERM[A + 1] + Z, B = PERM[X + 1] + Y, BA = PERM[B] + Z, BB = PERM[B + 1] + Z;
  return lerp(
    lerp(lerp(grad(PERM[AA], x, y, z), grad(PERM[BA], x - 1, y, z), u), lerp(grad(PERM[AB], x, y - 1, z), grad(PERM[BB], x - 1, y - 1, z), u), v),
    lerp(lerp(grad(PERM[AA + 1], x, y, z - 1), grad(PERM[BA + 1], x - 1, y, z - 1), u), lerp(grad(PERM[AB + 1], x, y - 1, z - 1), grad(PERM[BB + 1], x - 1, y - 1, z - 1), u), v), w);
}
export function fbm(x, y, z, o = 4) { let a = 0.5, s = 0; for (let i = 0; i < o; i++) { s += a * noise3(x, y, z); x = x * 2.03 + 17.1; y = y * 2.03 + 3.7; z = z * 2.03 + 9.2; a *= 0.5; } return s; }
export function ridged(x, y, z, o = 4) { let a = 0.5, s = 0; for (let i = 0; i < o; i++) { s += a * (1 - 2 * abs(noise3(x, y, z))); x = x * 2.03 + 17.1; y = y * 2.03 + 3.7; z = z * 2.03 + 9.2; a *= 0.5; } return s; }
export const hash1 = n => { const s = sin(n * 127.1 + 311.7) * 43758.5453; return s - floor(s); };
export function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

// ---------------------------------------------------------------- primitives
export const sphere = (x, y, z, r) => N((a, b, c) => { a -= x; b -= y; c -= z; return sqrt(a * a + b * b + c * c) - r; }, [x - r, y - r, z - r, x + r, y + r, z + r]);
export const ellipsoid = (x, y, z, rx, ry, rz) => {
  const m = min(rx, ry, rz);
  return N((a, b, c) => {
    a -= x; b -= y; c -= z;
    const p = a / rx, q = b / ry, s = c / rz, k0 = sqrt(p * p + q * q + s * s);
    if (k0 < 1e-4) return -m;
    const u = p / rx, v = q / ry, w = s / rz, k1 = sqrt(u * u + v * v + w * w);
    return k0 * (k0 - 1) / k1;
  }, [x - rx, y - ry, z - rz, x + rx, y + ry, z + rz]);
};
// half extents include the rounding radius
export const box = (x, y, z, hx, hy, hz, r = 0) => {
  const ix = hx - r, iy = hy - r, iz = hz - r;
  return N((a, b, c) => {
    const qx = abs(a - x) - ix, qy = abs(b - y) - iy, qz = abs(c - z) - iz;
    const ox = qx > 0 ? qx : 0, oy = qy > 0 ? qy : 0, oz = qz > 0 ? qz : 0;
    const m = max(qx, qy, qz);
    return sqrt(ox * ox + oy * oy + oz * oz) + (m < 0 ? m : 0) - r;
  }, [x - hx, y - hy, z - hz, x + hx, y + hy, z + hz]);
};
// chamfered box: flat 45 degree bevels
export const cbox = (x, y, z, hx, hy, hz, c = 0.05) => N((a, b, e) => {
  const qx = abs(a - x) - hx, qy = abs(b - y) - hy, qz = abs(e - z) - hz;
  const m = max(qx, qy, qz), k = Math.SQRT1_2;
  return max(m, (qx + qy + c) * k, (qx + qz + c) * k, (qy + qz + c) * k);
}, [x - hx, y - hy, z - hz, x + hx, y + hy, z + hz]);
export const cyl = (x, y, z, axis, R, h, r = 0) => {
  const f = (rr, ax) => { const qx = rr - (R - r), qy = abs(ax) - (h - r); const ox = qx > 0 ? qx : 0, oy = qy > 0 ? qy : 0; const m = max(qx, qy); return sqrt(ox * ox + oy * oy) + (m < 0 ? m : 0) - r; };
  if (axis === 'x') return N((a, b, c) => { b -= y; c -= z; return f(sqrt(b * b + c * c), a - x); }, [x - h, y - R, z - R, x + h, y + R, z + R]);
  if (axis === 'y') return N((a, b, c) => { a -= x; c -= z; return f(sqrt(a * a + c * c), b - y); }, [x - R, y - h, z - R, x + R, y + h, z + R]);
  return N((a, b, c) => { a -= x; b -= y; return f(sqrt(a * a + b * b), c - z); }, [x - R, y - R, z - h, x + R, y + R, z + h]);
};
export const torus = (x, y, z, axis, R, r) => {
  if (axis === 'x') return N((a, b, c) => { a -= x; b -= y; c -= z; const q = sqrt(b * b + c * c) - R; return sqrt(q * q + a * a) - r; }, [x - r, y - R - r, z - R - r, x + r, y + R + r, z + R + r]);
  if (axis === 'y') return N((a, b, c) => { a -= x; b -= y; c -= z; const q = sqrt(a * a + c * c) - R; return sqrt(q * q + b * b) - r; }, [x - R - r, y - r, z - R - r, x + R + r, y + r, z + R + r]);
  return N((a, b, c) => { a -= x; b -= y; c -= z; const q = sqrt(a * a + b * b) - R; return sqrt(q * q + c * c) - r; }, [x - R - r, y - R - r, z - r, x + R + r, y + R + r, z + r]);
};
// tapered capsule
export const cap = (ax, ay, az, bx, by, bz, ra, rb = ra) => {
  const dx = bx - ax, dy = by - ay, dz = bz - az, L = dx * dx + dy * dy + dz * dz || 1e-9;
  return N((x, y, z) => {
    const px = x - ax, py = y - ay, pz = z - az;
    let t = (px * dx + py * dy + pz * dz) / L; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = px - dx * t, qy = py - dy * t, qz = pz - dz * t;
    return sqrt(qx * qx + qy * qy + qz * qz) - (ra + (rb - ra) * t);
  }, [min(ax - ra, bx - rb), min(ay - ra, by - rb), min(az - ra, bz - rb), max(ax + ra, bx + rb), max(ay + ra, by + rb), max(az + ra, bz + rb)]);
};
export const plane = (nx, ny, nz, h, b) => N((x, y, z) => x * nx + y * ny + z * nz - h, b);

// ---------------------------------------------------------------- curves
export function catmull(pts, seg = 8, closed = false) {
  const n = pts.length, out = [], dim = pts[0].length, last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const g = k => closed ? pts[(k + n) % n] : pts[clamp(k, 0, n - 1)];
    const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
    for (let s = 0; s < seg; s++) {
      const t = s / seg, t2 = t * t, t3 = t2 * t, q = [];
      for (let k = 0; k < dim; k++) q.push(0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t3));
      out.push(q);
    }
  }
  if (!closed) out.push(pts[n - 1].slice());
  return out;
}
// tube through [x,y,z,r] points
export function tube(pts, seg = 8, closed = false) {
  const p = seg > 1 ? catmull(pts, seg, closed) : pts;
  const parts = [];
  const n = closed ? p.length : p.length - 1;
  for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % p.length]; parts.push(cap(a[0], a[1], a[2], b[0], b[1], b[2], a[3], b[3])); }
  return union(...parts);
}
// ribbed hose: tube whose radius ripples along its length
export function hose(pts, freq, amp, seg = 24) {
  const p = catmull(pts, seg); let s = 0;
  const q = p.map((a, i) => { if (i) s += Math.hypot(a[0] - p[i - 1][0], a[1] - p[i - 1][1], a[2] - p[i - 1][2]); return [a[0], a[1], a[2], a[3] + amp * sin(s * freq)]; });
  return tube(q, 1);
}

// ---------------------------------------------------------------- 2D profiles
export function poly2(pts) {
  const n = pts.length, X = Float64Array.from(pts, p => p[0]), Y = Float64Array.from(pts, p => p[1]);
  return (px, py) => {
    let d = 1e18, s = 1;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const ex = X[j] - X[i], ey = Y[j] - Y[i], wx = px - X[i], wy = py - Y[i];
      let t = (wx * ex + wy * ey) / (ex * ex + ey * ey + 1e-18); t = t < 0 ? 0 : t > 1 ? 1 : t;
      const bx = wx - ex * t, by = wy - ey * t, q = bx * bx + by * by; if (q < d) d = q;
      const c1 = py >= Y[i], c2 = py < Y[j], c3 = ex * wy > ey * wx;
      if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
    }
    return s * sqrt(d);
  };
}
const pb = pts => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const p of pts) { a = min(a, p[0]); b = min(b, p[1]); c = max(c, p[0]); d = max(d, p[1]); } return [a, b, c, d]; };
// extrude an outline in the xy plane between z0 and z1; bevel is a 45 degree chamfer, r a rounding
export function extrude(pts, z0, z1, { bevel = 0, r = 0 } = {}) {
  const f = poly2(pts), q = pb(pts), zm = (z0 + z1) / 2, h = (z1 - z0) / 2 - r;
  return N((x, y, z) => {
    const a = f(x, y) + r, b = abs(z - zm) - h;
    const o = sqrt(max(a, 0) ** 2 + max(b, 0) ** 2) + min(max(a, b), 0) - r;
    return bevel ? max(o, (a + b + bevel) * Math.SQRT1_2) : o;
  }, [q[0], q[1], z0, q[2], q[3], z1]);
}
// extrude a (y,z) outline along x, or an (x,z) outline along y
export function extrudeX(pts, x0, x1, { bevel = 0 } = {}) { const f = poly2(pts), q = pb(pts), m = (x0 + x1) / 2, h = (x1 - x0) / 2; return N((x, y, z) => { const a = f(y, z), b = abs(x - m) - h, o = sqrt(max(a, 0) ** 2 + max(b, 0) ** 2) + min(max(a, b), 0); return bevel ? max(o, (a + b + bevel) * Math.SQRT1_2) : o; }, [x0, q[0], q[1], x1, q[2], q[3]]); }
export function extrudeY(pts, y0, y1, { bevel = 0 } = {}) { const f = poly2(pts), q = pb(pts), m = (y0 + y1) / 2, h = (y1 - y0) / 2; return N((x, y, z) => { const a = f(x, z), b = abs(y - m) - h, o = sqrt(max(a, 0) ** 2 + max(b, 0) ** 2) + min(max(a, b), 0); return bevel ? max(o, (a + b + bevel) * Math.SQRT1_2) : o; }, [q[0], y0, q[1], q[2], y1, q[3]]); }
// revolve a (radius, axial) outline around an axis through the given point
export function lathe(pts, axis = 'x', cx = 0, cy = 0, cz = 0) {
  const f = poly2([...pts]), q = pb(pts), R = q[2];
  if (axis === 'x') return N((x, y, z) => { y -= cy; z -= cz; return f(sqrt(y * y + z * z), x - cx); }, [cx + q[1], cy - R, cz - R, cx + q[3], cy + R, cz + R]);
  if (axis === 'y') return N((x, y, z) => { x -= cx; z -= cz; return f(sqrt(x * x + z * z), y - cy); }, [cx - R, cy + q[1], cz - R, cx + R, cy + q[3], cz + R]);
  return N((x, y, z) => { x -= cx; y -= cy; return f(sqrt(x * x + y * y), z - cz); }, [cx - R, cy - R, cz + q[1], cx + R, cy + R, cz + q[3]]);
}
// piecewise curve through [t, v] keys with smooth interpolation
export function curve(keys) {
  return t => {
    const n = keys.length;
    if (t <= keys[0][0]) return keys[0][1];
    if (t >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0; while (t > keys[i + 1][0]) i++;
    const p1 = keys[i], p2 = keys[i + 1], p0 = keys[i - 1] || p1, p3 = keys[i + 2] || p2, dt = p2[0] - p1[0], u = (t - p1[0]) / dt;
    const m1 = i > 0 ? (p2[1] - p0[1]) / (p2[0] - p0[0]) * dt : (p2[1] - p1[1]);
    const m2 = i < n - 2 ? (p3[1] - p1[1]) / (p3[0] - p1[0]) * dt : (p2[1] - p1[1]);
    const u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * p1[1] + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2[1] + (u3 - u2) * m2;
  };
}
// turn any implicit field into an approximate distance by dividing by its gradient
export function field(f, b, h = 0.01) {
  return N((x, y, z) => {
    const c = f(x, y, z), gx = f(x + h, y, z) - c, gy = f(x, y + h, z) - c, gz = f(x, y, z + h) - c;
    return c * h / max(sqrt(gx * gx + gy * gy + gz * gz), h * 0.05);
  }, b);
}
// lofted body along x: half width w(x), top t(x), bottom u(x), superellipse exponent e
export function loft(x0, x1, w, t, u, e = 2.4, ex = null) {
  const W = curve(w), T = curve(t), U = curve(u), E = ex ? curve(ex) : null;
  let my = 0, z0 = 1e9, z1 = -1e9;
  for (let i = 0; i <= 64; i++) { const x = lerp(x0, x1, i / 64); my = max(my, W(x)); z0 = min(z0, U(x)); z1 = max(z1, T(x)); }
  const f = (x, y, z) => {
    const xc = clamp(x, x0, x1), a = max(W(xc), 1e-3), tt = T(xc), bb = U(xc), zc = (tt + bb) / 2, h = max((tt - bb) / 2, 1e-3), p = E ? E(xc) : e;
    const q = pow(pow(abs(y) / a, p) + pow(abs(z - zc) / h, p), 1 / p) - 1;
    const s = min(a, h), d1 = q * s, d2 = max(x0 - x, x - x1);
    return max(d1, d2);
  };
  return field(f, [x0, -my, z0, x1, my, z1], 0.004);
}

// ---------------------------------------------------------------- transforms
export const move = (n, x, y, z) => { const f = n.d; return N((a, b, c) => f(a - x, b - y, c - z), [n.b[0] + x, n.b[1] + y, n.b[2] + z, n.b[3] + x, n.b[4] + y, n.b[5] + z]); };
export const scale = (n, s) => { const f = n.d; return N((a, b, c) => f(a / s, b / s, c / s) * s, n.b.map(v => v * s)); };
export const stretch = (n, sx, sy, sz) => { const f = n.d, m = min(sx, sy, sz); return N((a, b, c) => f(a / sx, b / sy, c / sz) * m, [n.b[0] * sx, n.b[1] * sy, n.b[2] * sz, n.b[3] * sx, n.b[4] * sy, n.b[5] * sz]); };
export function rot(n, rx, ry, rz) {
  const [cx, sx, cy, sy, cz, sz] = [cos(rad(rx)), sin(rad(rx)), cos(rad(ry)), sin(rad(ry)), cos(rad(rz)), sin(rad(rz))];
  // R = Rz * Ry * Rx
  const m = [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx, sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx, -sy, cy * sx, cy * cx];
  const f = n.d;
  return N((x, y, z) => f(m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z),
    bMap(n.b, (x, y, z) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z]));
}
export const at = (n, x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => { let q = s === 1 ? n : scale(n, s); if (rx || ry || rz) q = rot(q, rx, ry, rz); return move(q, x, y, z); };
export const mirY = n => { const f = n.d, m = max(abs(n.b[1]), abs(n.b[4])); return N((x, y, z) => f(x, abs(y), z), [n.b[0], -m, n.b[2], n.b[3], m, n.b[5]]); };
export const mirX = n => { const f = n.d, m = max(abs(n.b[0]), abs(n.b[3])); return N((x, y, z) => f(abs(x), y, z), [-m, n.b[1], n.b[2], m, n.b[4], n.b[5]]); };
export const mirZ = n => { const f = n.d, m = max(abs(n.b[2]), abs(n.b[5])); return N((x, y, z) => f(x, y, abs(z)), [n.b[0], n.b[1], -m, n.b[3], n.b[4], m]); };
// n copies around an axis; the source sits on the +y side (axis x), +x side (axis z) or +x side (axis y)
export function polar(n, count, axis = 'x', phase = 0) {
  const f = n.d, st = 2 * PI / count;
  let R = 0; const b = n.b;
  const fold = (u, v) => { const a = atan2(v, u) - phase, k = Math.round(a / st) * st, c = cos(-k - phase), s = sin(-k - phase); return [u * c - v * s, u * s + v * c]; };
  if (axis === 'x') { R = Math.hypot(max(abs(b[1]), abs(b[4])), max(abs(b[2]), abs(b[5]))); return N((x, y, z) => { const q = fold(y, z); return f(x, q[0], q[1]); }, [b[0], -R, -R, b[3], R, R]); }
  if (axis === 'y') { R = Math.hypot(max(abs(b[0]), abs(b[3])), max(abs(b[2]), abs(b[5]))); return N((x, y, z) => { const q = fold(x, z); return f(q[0], y, q[1]); }, [-R, b[1], -R, R, b[4], R]); }
  R = Math.hypot(max(abs(b[0]), abs(b[3])), max(abs(b[1]), abs(b[4]))); return N((x, y, z) => { const q = fold(x, y); return f(q[0], q[1], z); }, [-R, -R, b[2], R, R, b[5]]);
}
// limited repetition along an axis, i0..i1 inclusive
export function rep(n, axis, step, i0, i1) {
  const f = n.d, k = 'xyz'.indexOf(axis), b = n.b.slice(); b[k] += i0 * step; b[k + 3] += i1 * step;
  return N((x, y, z) => {
    const v = k === 0 ? x : k === 1 ? y : z, i = clamp(Math.round(v / step), i0, i1), w = v - i * step;
    let d = k === 0 ? f(w, y, z) : k === 1 ? f(x, w, z) : f(x, y, w);
    const j = clamp(i + (w > 0 ? 1 : -1), i0, i1);
    if (j !== i) { const w2 = v - j * step; d = min(d, k === 0 ? f(w2, y, z) : k === 1 ? f(x, w2, z) : f(x, y, w2)); }
    return d;
  }, b);
}
// arbitrary point warp; amp bounds the displacement
export const warp = (n, fn, amp) => { const f = n.d; return N((x, y, z) => { const q = fn(x, y, z); return f(q[0], q[1], q[2]); }, bGrow(n.b, amp)); };

// ---------------------------------------------------------------- operators
export const smin = (a, b, k) => { if (k <= 0) return min(a, b); const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
export function union(...ns) {
  ns = ns.flat(); if (ns.length === 1) return ns[0];
  const b = ns.map(n => n.b).reduce(bUnion), fs = ns.map(n => n.d), bs = ns.map(n => n.b), c = ns.length;
  if (c > 10) { // bounding-volume split for long lists
    const e = [b[3] - b[0], b[4] - b[1], b[5] - b[2]], k = e.indexOf(max(...e));
    const s = [...ns].sort((p, q) => (p.b[k] + p.b[k + 3]) - (q.b[k] + q.b[k + 3])), h = s.length >> 1;
    const L = union(...s.slice(0, h)), R = union(...s.slice(h));
    return N((x, y, z) => {
      const dl = bDist(L.b, x, y, z), dr = bDist(R.b, x, y, z);
      if (dl < dr) { const a = L.d(x, y, z); return dr < a ? min(a, R.d(x, y, z)) : a; }
      const a = R.d(x, y, z); return dl < a ? min(a, L.d(x, y, z)) : a;
    }, b);
  }
  return N((x, y, z) => { let d = 1e9; for (let i = 0; i < c; i++) { if (bDist(bs[i], x, y, z) < d) { const q = fs[i](x, y, z); if (q < d) d = q; } } return d; }, b);
}
export function sunion(k, ...ns) {
  ns = ns.flat(); const b = bGrow(ns.map(n => n.b).reduce(bUnion), k * 0.25), fs = ns.map(n => n.d), bs = ns.map(n => n.b), c = ns.length;
  return N((x, y, z) => { let d = 1e9; for (let i = 0; i < c; i++) if (bDist(bs[i], x, y, z) - k < d) d = smin(d, fs[i](x, y, z), k); return d; }, b);
}
export const sub = (a, b, k = 0) => { const f = a.d, g = b.d; return N((x, y, z) => { const p = f(x, y, z), q = -g(x, y, z); return k ? smax(p, q, k) : max(p, q); }, a.b); };
export const inter = (a, b, k = 0) => { const f = a.d, g = b.d; return N((x, y, z) => { const p = f(x, y, z), q = g(x, y, z); return k ? smax(p, q, k) : max(p, q); }, [max(a.b[0], b.b[0]), max(a.b[1], b.b[1]), max(a.b[2], b.b[2]), min(a.b[3], b.b[3]), min(a.b[4], b.b[4]), min(a.b[5], b.b[5])]); };
export const grow = (n, r) => { const f = n.d; return N((x, y, z) => f(x, y, z) - r, bGrow(n.b, max(r, 0))); };
export const shell = (n, t) => { const f = n.d; return N((x, y, z) => abs(f(x, y, z)) - t, bGrow(n.b, t)); };
export const disp = (n, fn, amp) => { const f = n.d; return N((x, y, z) => { const d = f(x, y, z); return d > amp * 4 ? d - amp : d + fn(x, y, z) * amp; }, bGrow(n.b, amp)); };

// ---------------------------------------------------------------- model: ordered list of coloured operations
// material: { c:[r,g,b] linear 0..1, m: metal, r: rough, e: emissive strength 0..8, l: detail layer, k: class, v: colour variation }
export class Model {
  constructor(name, opt = {}) { this.name = name; this.ops = []; this.opt = Object.assign({ res: 0.05, err: 0.25, ao: 1, aoMin: 0.05, lip: 1.25, tex: 1, clip: null }, opt); }
  add(n, mat, k = 0) { this.ops.push({ t: 0, n, mat, k }); return this; }
  cut(n, mat = null, k = 0) { this.ops.push({ t: 1, n, mat, k }); return this; }
  paint(n, mat) { this.ops.push({ t: 2, n, mat, k: 0 }); return this; }
}
export { union as U };
