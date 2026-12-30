// node tools/shot.cjs out-prefix "js;js" ...   runs each snippet in the test page and saves a picture after it
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const [out, ...steps] = process.argv.slice(2), root = path.join(__dirname, '..'), T = { js: 'text/javascript', html: 'text/html', css: 'text/css', json: 'application/json', jpg: 'image/jpeg', glb: 'model/gltf-binary' };
(async () => {
  const srv = http.createServer((q, s) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': T[f.split('.').pop()] || 'application/octet-stream' }); s.end(d); }); }).listen(0);
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: +(process.env.W || 960), height: +(process.env.H || 540) } });
  const log = []; p.on('console', m => { if (/error|warn/.test(m.type())) log.push(m.text().slice(0, 1500)); }); let bad = 0; p.on('pageerror', e => { bad = 1; log.push('PAGE ' + e.message + String(e.stack).slice(0, 900)); }); const t0 = Date.now(), el = () => ((Date.now() - t0) / 1000).toFixed(1) + 's';
  await p.goto(`http://localhost:${srv.address().port}/tools/shot.html?w=${process.env.W || 960}&h=${process.env.H || 540}&q=${process.env.Q || 'low'}${process.env.SPOT ? '&spot=' + process.env.SPOT : ''}${process.env.DAY ? '&day=' + process.env.DAY : ''}`); for (let k = 0; k < 220 && !bad && !(await p.evaluate('window.ready||window.errs?.length').catch(() => 0)); k++) await new Promise(r => setTimeout(r, 200)); console.log('ready', el(), await p.evaluate('window.errs'));
  for (const [i, s] of steps.entries()) { try { console.log(i, await p.evaluate(s), el()); } catch (e) { console.log(i, 'ERR', String(e).slice(0, 700)); } await p.screenshot({ path: `${out}${i}.png` }); if (log.length) { console.log([...new Set(log)].slice(0, 6).join('\n---\n')); log.length = 0; } }
  await b.close(); srv.close();
})();
