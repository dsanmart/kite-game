// [DAY=light|storm] [SKY='sun=110,42&land=0'] node tools/bake-sky.cjs <out.png> <width> <height> [rowFrom rowTo]   (rows are 1/8ths, so several can run side by side)
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
(async () => { const [, , out, W, H, a = 0, b = 8] = process.argv; const br = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); const p = await br.newPage(); p.on('pageerror', e => console.log(e.message));
  await p.goto('file://' + path.resolve(__dirname, 'sky.html') + '?day=' + (process.env.DAY || 'day') + (process.env.SKY ? '&' + process.env.SKY : '')); const t = Date.now(); const d = await p.evaluate(([W, H, a, b]) => { window.J0 = a; window.J1 = b; return bake(W, H, W / 8, H / 8); }, [+W, +H, +a, +b]);
  fs.writeFileSync(out, Buffer.from(d.split(',')[1], 'base64')); console.log('baked', Date.now() - t, 'ms'); await br.close(); })().catch(e => { console.error(e); process.exit(1); });
