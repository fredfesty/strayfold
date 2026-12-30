// Saves, picture quality and the timing of the graphics card.
import { gl, caps, Program, tex, fbo, freeTex, freeFbo, target, tri, blend } from './gfx/gl.js';
export const Q = new URLSearchParams(location.search);
export const TEST = Q.has('test');
const KEY = 'strayfold'; let data = {}; try { data = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { data = {}; }
if (TEST) data = {};
export const store = { get: (k, d) => data[k] === undefined ? d : data[k], set(k, v) { data[k] = v; if (TEST) return; try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { } } };
// px: most pixels drawn; ppm: photograph dots a metre
export const LEVELS = { lite: { name: 'Light', px: 1.2e6, ppm: 4, steps: 26, aa: 0, fine: 0, many: .45, hud: .55 }, low: { name: 'Low', px: 3.3e6, ppm: 6, steps: 34, aa: 0, fine: 0, many: .6, hud: .75 }, medium: { name: 'Medium', px: 3.7e6, ppm: 6.5, steps: 44, aa: 4, fine: 1, many: 1, hud: 1 }, ultra: { name: 'High', px: 5e6, ppm: 9, steps: 64, aa: 4, fine: 1, many: 1.3, hud: 1 } };
const WEAK = /SwiftShader|Basic Render|llvmpipe|GeForce (GT|GTS|G) ?\d|GeForce \d{3,4}(M|A| |$|\/)|GeForce MX ?1\d\d|GTX? (4|5|6)\d\d|\bNVS\b|Quadro (K|FX|NVS|[0-9]{3,4}\b)|Radeon (HD|R5|R7 2)|Intel.*HD Graphics/i;
// how long the card takes over a fixed sum, in milliseconds
export function speed() {
  const P = new Program('timing', 'uniform int n;uniform float k;out vec4 o;void main(){vec4 a=vec4(gl_FragCoord.xy*.01,k,1.);for(int i=0;i<n;i++)a=fract(a.yzwx*a*1.37+a.wxyz*.71+.13);o=a;}'), t = tex(256, 256, 'rgba8'), f = fbo([t]), b = new Uint8Array(4); let k = 0; const go = n => { const a = performance.now(); target(f); P.use({ n, k: ++k * .1 }); tri(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); return performance.now() - a; }; blend(null); gl.disable(gl.DEPTH_TEST); go(4); const ms = Math.min(go(600), go(600), go(600)); freeFbo(f); freeTex(t); return ms;
}
// Old and small cards get the light picture: by name, by a quick timing, or after the driver gave up. A choice made by hand wins.
export function choose() {
  const hurt = store.get('hurt', 0), asked = Q.get('q'); if (LEVELS[asked]) return { q: asked, auto: false }; const own = store.get('gfx', null); let ms = 0; const weak = WEAK.test(caps.gpu) || (ms = speed()) >= 9; if (hurt && (weak || hurt > 1)) return { q: 'lite', auto: true, ms }; if (LEVELS[own]) return { q: own, auto: false, ms };
  // measured: a GeForce GT 730 needs about 4 ms for a frame in low, so only truly slow machines start in lite
  if (weak && (/SwiftShader|Basic Render|llvmpipe/i.test(caps.gpu) || (ms ||= speed()) > 60)) return { q: 'lite', auto: true, ms }; if (weak) return { q: 'low', auto: true, ms }; if (/Mali|Adreno|PowerVR|Intel.*UHD Graphics/i.test(caps.gpu) || ms > 5) return { q: 'low', auto: true, ms }; if (/RTX|GTX (9[78]|10[6-8]|16)\d*|Radeon RX|Radeon PRO W|Apple M\d|Arc.*A[57]/i.test(caps.gpu) || ms < 1.2) return { q: 'ultra', auto: true, ms }; return { q: 'medium', auto: true, ms };
}
