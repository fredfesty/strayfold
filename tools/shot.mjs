// Drives a private headless Chrome to take screenshots or run scripts inside the game page.
// Usage as module: const g = await open({query}); await g.eval(js); await g.shot(file); g.close()
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CH = [process.env.CHROME, '/usr/bin/google-chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find(existsSync), GL = process.platform === 'win32' ? '--use-angle=d3d11' : '--use-angle=swiftshader';
export async function open({ query = 'test=1', w = 1280, h = 720, page = 'index.html', flags = [], wait = 60000 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kx-')); const p = spawn(CH, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--disable-background-networking', '--disable-component-update', GL, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--allow-file-access-from-files', `--window-size=${w},${h}`, '--hide-scrollbars', ...flags, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const ws = await new Promise((r, j) => { let b = ''; p.stderr.on('data', d => { b += d; const m = b.match(/DevTools listening on (ws:\S+)/); if (m) r(m[1]); }); setTimeout(() => j(new Error('chrome did not start')), 20000); });
  const tabs = await (await fetch(`http://127.0.0.1:${new URL(ws).port}/json`)).json(), s = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl); await new Promise(r => s.onopen = r);
  let id = 0; const pend = new Map(), logs = []; s.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { const q = pend.get(m.id); if (q) { pend.delete(m.id); m.error ? q[1](new Error(m.error.message)) : q[0](m.result); } } else if (m.method === 'Runtime.consoleAPICalled') logs.push(m.params.type + ': ' + m.params.args.map(a => a.value ?? a.description).join(' ')); else if (m.method === 'Runtime.exceptionThrown') logs.push('EXC ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text)); else if (m.method === 'Log.entryAdded') logs.push(m.params.entry.level + ': ' + m.params.entry.text); };
  const send = (method, params = {}) => new Promise((r, j) => { const i = ++id; pend.set(i, [r, j]); s.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable'); await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  const ev = async (js) => { const r = await send('Runtime.evaluate', { expression: js, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  const close = () => { try { s.close(); } catch { } p.kill(); setTimeout(() => { try { rmSync(dir, { recursive: true, force: true }); } catch { } }, 400); };
  await send('Page.navigate', { url: page.startsWith('http') ? page : 'file:///' + join(ROOT, page).replace(/\\/g, '/') + '?' + query }); const t0 = Date.now();
  for (; ;) { const st = await ev('window.__err?"E"+window.__err:window.__ready?"R":""').catch(() => ''); if (st === 'R') break; if (st[0] === 'E' || logs.some(l => l.startsWith('EXC')) || Date.now() - t0 > wait) { const m = 'page failed: ' + st.slice(1) + '\n' + logs.join('\n'); close(); throw new Error(m); } await new Promise(r => setTimeout(r, 60)); }
  const shot = async (file, clip) => { const r = await send('Page.captureScreenshot', { format: file.endsWith('.jpg') ? 'jpeg' : 'png', ...(file.endsWith('.jpg') ? { quality: +(process.env.JQ || 88) } : {}), ...(clip ? { clip: { ...clip, scale: clip.scale || 1 } } : {}) }); writeFileSync(file, Buffer.from(r.data, 'base64')); };
  return { eval: ev, shot, send, logs, close, load: Date.now() - t0 };
}
