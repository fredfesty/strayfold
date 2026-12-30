// Small planar geometry kit. Polygons are arrays of [x, y]; convex polygons run counter-clockwise in a y-down map (clockwise on paper).
export function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; const f = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; for (let i = 0; i < 6; i++) f(); f.r = (a, b) => a + (b - a) * f(); f.i = (a, b) => Math.floor(a + (b - a + 1) * f()); f.pick = a => a[Math.floor(f() * a.length)]; f.hit = p => f() < p; return f; }
export const lerp = (a, b, t) => a + (b - a) * t;
export const mix2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const area = p => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return s / 2; };
export const centre = p => { let x = 0, y = 0, s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const c = p[j][0] * p[i][1] - p[i][0] * p[j][1]; s += c; x += (p[j][0] + p[i][0]) * c; y += (p[j][1] + p[i][1]) * c; } return Math.abs(s) < 1e-6 ? p[0].slice() : [x / (3 * s), y / (3 * s)]; };
export const orient = p => area(p) < 0 ? p.slice().reverse() : p;
export const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
export const obox = (x, y, a, w, h) => { const c = Math.cos(a), s = Math.sin(a); return [[-w, -h], [w, -h], [w, h], [-w, h]].map(([u, v]) => [x + (u * c - v * s) / 2, y + (u * s + v * c) / 2]); };
export const ngon = (x, y, r, n = 20, a0 = 0) => Array.from({ length: n }, (_, i) => [x + r * Math.cos(a0 + i / n * Math.PI * 2), y + r * Math.sin(a0 + i / n * Math.PI * 2)]);
// keeps the part where nx * x + ny * y <= d
export function clip(p, nx, ny, d) { const o = []; for (let i = 0, n = p.length; i < n; i++) { const a = p[i], b = p[(i + 1) % n], da = a[0] * nx + a[1] * ny - d, db = b[0] * nx + b[1] * ny - d; if (da <= 0) o.push(a); if ((da < 0 && db > 0) || (da > 0 && db < 0)) o.push(mix2(a, b, da / (da - db))); } return tidy(o); }
export const tidy = p => { const o = p.filter((a, i) => dist(a, p[(i + 1) % p.length]) > 0.05); return o.length > 2 ? o : []; };
// outward normal of edge i of a positively oriented polygon
export const enorm = (p, i) => { const a = p[i], b = p[(i + 1) % p.length], l = dist(a, b) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; };
export function inset(p, w) { let o = p; for (let i = 0; i < p.length && o.length; i++) { const [x, y] = enorm(p, i), d = typeof w === 'function' ? w(i) : w; o = clip(o, x, y, p[i][0] * x + p[i][1] * y - d); } return o; }
// keeps the same number of corners, or returns null when the shape is too small for it
export function shrink(p, w) { const n = p.length, o = []; for (let i = 0; i < n; i++) { const j = (i + n - 1) % n, a = enorm(p, j), b = enorm(p, i), da = p[i][0] * a[0] + p[i][1] * a[1] - w, db = p[i][0] * b[0] + p[i][1] * b[1] - w, D = a[0] * b[1] - a[1] * b[0]; if (Math.abs(D) < 0.02) { o.push([p[i][0] - b[0] * w, p[i][1] - b[1] * w]); continue; } o.push([(da * b[1] - db * a[1]) / D, (a[0] * db - b[0] * da) / D]); } for (let i = 0; i < n; i++) { const k = (i + 1) % n, d = (p[k][0] - p[i][0]) * (o[k][0] - o[i][0]) + (p[k][1] - p[i][1]) * (o[k][1] - o[i][1]); if (d <= 0) return null; } return o; }
export const inside = (p, x, y) => { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) r = !r; } return r; };
export function near(p, x, y) { let best = 1e9, q = p[0]; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[j], b = p[i], dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1, t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / l, 0, 1), u = a[0] + dx * t, v = a[1] + dy * t, d = (u - x) ** 2 + (v - y) ** 2; if (d < best) { best = d; q = [u, v]; } } return { d: Math.sqrt(best), x: q[0], y: q[1] }; }
// longest side direction and extents
export function box(p) { let k = 0, L = 0; for (let i = 0; i < p.length; i++) { const l = dist(p[i], p[(i + 1) % p.length]); if (l > L) { L = l; k = i; } } const a = p[k], b = p[(k + 1) % p.length], ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L; let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const [x, y] of p) { const u = x * ux + y * uy, v = -x * uy + y * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); } return { ux, uy, u0, u1, v0, v1, w: u1 - u0, h: v1 - v0, at: (u, v) => [u * ux - v * uy, u * uy + v * ux] }; }
