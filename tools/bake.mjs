// Sculpts every model in parallel and stores the result in assets/cache. Usage: node tools/bake.mjs [name ...] [--force]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { readdirSync, existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
const HERE = dirname(fileURLToPath(import.meta.url)), CACHE = join(HERE, '../assets/cache');
export async function registry() { const all = {}; for (const f of readdirSync(join(HERE, 'models')).filter(f => f.endsWith('.mjs') && !f.startsWith('_')).sort()) { const m = await import('./models/' + f); const head = readFileSync(join(HERE, 'models', f), 'utf8').split('export const models')[0]; for (const [k, v] of Object.entries(m.models)) all[k] = { fn: v, file: f, head }; } return all; }
const DRAFT = +(process.env.KX_DRAFT || 1), BAKER = 'v7' + (DRAFT === 1 ? '' : DRAFT);
if (!isMainThread) {
  const { bake } = await import('./mesher.mjs'); const all = await registry();
  parentPort.on('message', name => { try { const md = all[name].fn(name); md.opt.res *= DRAFT; const r = bake(md, s => parentPort.postMessage({ log: s })); parentPort.postMessage({ name, bin: encode(r) }); } catch (e) { parentPort.postMessage({ name, err: e.stack }); } });
  parentPort.postMessage({ ready: 1 });
}
// cache file: header, 13 bit positions, normals, occlusion, variation, palette index, triangles
function encode({ V, idx, bb, slice, tex, name }) {
  const n = V.length, m = idx.length, R = 8191, pos = new Uint16Array(n * 3), nrm = new Int16Array(n * 2), ao = new Uint8Array(n), va = new Uint8Array(n), pal = new Uint8Array(n), q = (x, a) => Math.max(0, Math.min(R, Math.round((x - bb[a]) / Math.max(bb[a + 3] - bb[a], 1e-9) * R)));
  let P, grid = 20; for (; ; grid *= 0.8) { // group material mixes into at most 250 palette entries
    P = new Map(); let ok = true; V.forEach((v, i) => { if (!ok) return; const k = [Math.sqrt(v[6]) * grid, Math.sqrt(v[7]) * grid, Math.sqrt(v[8]) * grid, v[10] * grid / 2, v[11] * grid * 0.7, Math.sqrt(v[12]) * grid / 3].map(Math.round).join() + '|' + v[13]; let e = P.get(k); if (!e) { if (P.size >= 250) { ok = false; return; } P.set(k, e = { i: P.size, c: 0, s: [0, 0, 0, 0, 0, 0], f: v[13] }); } e.c++; [6, 7, 8, 10, 11, 12].forEach((a, j) => e.s[j] += v[a]); pal[i] = e.i; }); if (ok) break; }
  const palette = [...P.values()].map(e => [...e.s.map(x => +(x / e.c).toFixed(4)), e.f]);
  V.forEach((v, i) => {
    for (let a = 0; a < 3; a++) pos[i * 3 + a] = q(v[a], a); const s = Math.abs(v[3]) + Math.abs(v[4]) + Math.abs(v[5]); let x = v[3] / s, y = v[4] / s; if (v[5] < 0) { const t = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1); y = (1 - Math.abs(x)) * (y >= 0 ? 1 : -1); x = t; }
    nrm[i * 2] = Math.round(x * 32767); nrm[i * 2 + 1] = Math.round(y * 32767); ao[i] = Math.round(v[9] * 255); va[i] = Math.round(Math.min(1, v[14] / 2.5) * 255);
  });
  const head = { name, n, m, bb, tex, palette, slice: slice && { x0: slice.x0, y0: slice.y0, w: slice.w, h: slice.h, r: slice.r } }, h = Buffer.from(JSON.stringify(head)), hl = Buffer.alloc(4); hl.writeUInt32LE(h.length);
  return Buffer.concat([hl, h, Buffer.from(pos.buffer), Buffer.from(nrm.buffer), Buffer.from(ao), Buffer.from(va), Buffer.from(pal), Buffer.from(new Uint32Array(idx).buffer), ...(slice ? [Buffer.from(slice.d.buffer)] : [])]);
}
export function decode(buf) { const l = buf.readUInt32LE(0), h = JSON.parse(buf.subarray(4, 4 + l)); let o = 4 + l; const t = (T, c) => { const a = new T(buf.buffer.slice(buf.byteOffset + o, buf.byteOffset + o + c * T.BYTES_PER_ELEMENT)); o += c * T.BYTES_PER_ELEMENT; return a; }; h.pos = t(Uint16Array, h.n * 3); h.nrm = t(Int16Array, h.n * 2); h.ao = t(Uint8Array, h.n); h.va = t(Uint8Array, h.n); h.pal = t(Uint8Array, h.n); h.idx = t(Uint32Array, h.m); if (h.slice) h.slice.d = t(Int8Array, h.slice.w * h.slice.h); return h; }
if (isMainThread && process.argv[1] && fileURLToPath(import.meta.url) === (await import('node:path')).resolve(process.argv[1])) {
  mkdirSync(CACHE, { recursive: true });
  const args = process.argv.slice(2), force = args.includes('--force'), only = args.filter(a => !a.startsWith('--')), all = await registry();
  const base = createHash('md5').update(BAKER + readFileSync(join(HERE, 'sdf.mjs')) + readFileSync(join(HERE, 'mesher.mjs')) + (existsSync(join(HERE, 'models/_none.mjs')) ? readFileSync(join(HERE, 'models/_none.mjs')) : '')).digest('hex');
  const todo = []; for (const [k, v] of Object.entries(all)) { if (only.length && !only.some(o => o.endsWith('*') ? k.startsWith(o.slice(0, -1)) : o === k)) continue; const h = createHash('md5').update(base + v.head + (v.fn.src || v.fn.toString())).digest('hex').slice(0, 10), f = join(CACHE, k + '.hash'); if (!force && existsSync(f) && readFileSync(f, 'utf8') === h) continue; todo.push([k, h]); }
  if (!todo.length) { console.log('models up to date'); process.exit(0); }
  const T = Date.now(), hash = Object.fromEntries(todo), q = todo.map(t => t[0]); let left = q.length, bad = 0;
  await new Promise(done => {
    for (let i = 0; i < Math.min(q.length, Math.max(2, cpus().length)); i++) {
      const w = new Worker(new URL(import.meta.url)); const next = () => q.length ? w.postMessage(q.shift()) : w.terminate();
      w.on('message', m => { if (m.ready) return next(); if (m.log) return console.log(m.log); if (m.err) { console.log('FAILED ' + m.name + '\n' + m.err); bad++; } else { writeFileSync(join(CACHE, m.name + '.bin'), m.bin); writeFileSync(join(CACHE, m.name + '.hash'), hash[m.name]); } if (--left === 0) done(); next(); });
      w.on('error', e => { console.log('worker error', e); if (--left === 0) done(); });
    }
  });
  console.log(`baked in ${((Date.now() - T) / 1000).toFixed(1)}s, ${bad} failed`); process.exit(bad ? 1 : 0);
}
