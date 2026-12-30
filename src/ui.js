// Menus made of ordinary page elements: move with arrows, pad or mouse.
const { abs } = Math; const root = document.getElementById('ui');
export const el = (tag, o = {}, ...kids) => { const e = document.createElement(tag); for (const k in o) if (k === 'html') e.innerHTML = o[k]; else if (k === 'on') e.addEventListener('click', o[k]); else if (k === 'css') e.style.cssText = o[k]; else if (o[k] !== undefined && o[k] !== null && o[k] !== false) e.setAttribute(k, o[k]); for (const c of kids.flat()) if (c || c === 0) e.append(c); return e; };
export const screen = (id, cls = '') => { const e = el('div', { id, class: 'scr ' + cls }); root.append(e); return e; };
export const star = on => `<span class="star${on ? '' : ' no'}"></span>`;
export class UI {
  constructor(sound) { this.sound = sound; this.stack = []; this.cur = null; root.addEventListener('pointermove', e => { const f = e.target.closest?.('[data-f]'); if (f && this.top && this.top.contains(f) && !f.disabled && f !== this.cur) this.focus(f, true); }); }
  get top() { return this.stack[this.stack.length - 1]; }
  // one screen at a time, or a sheet on top of what is there
  show(s, over) { if (!over) { for (const e of root.children) if (e.id !== 'touch') e.classList.remove('on'); this.stack = []; } this.top?.classList.remove('on'); if (s) { s.classList.add('on'); this.stack.push(s); this.focus(s.querySelector('[data-f].first') || s.querySelector('[data-f]:not([disabled])'), true); } else this.cur = null; }
  back() { const s = this.stack.pop(); s?.classList.remove('on'); this.top?.classList.add('on'); this.focus(this.top?.querySelector('[data-f].last') || this.top?.querySelector('[data-f].first') || this.top?.querySelector('[data-f]:not([disabled])'), true); }
  focus(e, quiet) { if (this.cur) this.cur.classList.remove('f'); this.cur = e || null; if (e) { e.classList.add('f'); if (this.top) { this.top.querySelectorAll('.last').forEach(q => q.classList.remove('last')); e.classList.add('last'); } e.dispatchEvent(new Event('pick')); if (!quiet) this.sound('tab'); } }
  // dx, dy: one step. On a setting, left always means less and right always means more.
  move(dx, dy) { const c = this.cur, s = this.top; if (!s) return; if (!c) return this.focus(s.querySelector('[data-f]')); if (dx && c.adjust) { c.adjust(dx > 0 ? 1 : -1); return; } const r = c.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; let best = null, bd = 1e9; for (const e of s.querySelectorAll('[data-f]')) { if (e === c || e.disabled) continue; const q = e.getBoundingClientRect(); if (!q.width) continue; const u = q.left + q.width / 2 - x, v = q.top + q.height / 2 - y, along = dx ? u * dx : v * dy; if (along < 4) continue; const gapx = Math.max(0, q.left - r.right, r.left - q.right), gapy = Math.max(0, q.top - r.bottom, r.top - q.bottom), d = along + (dx ? gapy * 4 + abs(v) * .3 : gapx * 4 + abs(u) * .3); if (d < bd) { bd = d; best = e; } } if (best) this.focus(best); }
  go() { if (this.cur && !this.cur.disabled) { if (this.cur.adjust) this.cur.adjust(1, true); else this.cur.click(); } }
}
export const button = (text, on, o = {}) => el('button', { class: 'big ' + (o.cls || ''), 'data-f': 1, on, tabindex: -1, disabled: o.off }, text);
