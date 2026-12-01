/* 逐帧渲染器：seek + screenshot（非录屏）。断点续渲 + 单帧重渲。
   用法（先起本地静态服务器，如 python3 -m http.server 5179）：
     终渲   DUR=30 FPS=60 node export.mjs                 # 1080p60，约 1800 帧 ≈ 340s
     预渲   DUR=30 FPS=30 SCALE=0.4 OUT=frames-lo node export.mjs   # 480p30 ≈ 1/4 耗时，跑门禁用
   页面必须实现：window.__ready、window.__seek(t)（t 秒，确定性渲染）。 */
import puppeteer from 'puppeteer';
import { mkdir, readdir, rename } from 'node:fs/promises';

const URL   = process.env.URL   || 'http://127.0.0.1:5179/index.html?clean=1';
const FPS   = Number(process.env.FPS || 60);
const DUR   = Number(process.env.DUR || 30);
const OUT   = process.env.OUT   || 'frames';
const SCALE = Number(process.env.SCALE || 1);        // 0.4 = 768×432 预渲
const TOTAL = Math.round(FPS * DUR);
const W = Math.round(1920 * SCALE), H = Math.round(1080 * SCALE);

await mkdir(OUT, { recursive: true });
const pad = n => String(n).padStart(5, '0');
const done = new Set((await readdir(OUT)).filter(f => f.endsWith('.png')).map(f => f.slice(1, 6)));
console.log(`resume: ${done.size}/${TOTAL} done | ${W}x${H} @${FPS}fps`);

const browser = await puppeteer.launch({ headless: true,
  args: ['--no-sandbox','--disable-setuid-sandbox','--hide-scrollbars','--force-color-profile=srgb',
         '--font-render-hinting=none','--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
await page.goto(URL, { waitUntil: 'networkidle0', timeout: 60000 });
await page.evaluate(() => window.__ready);

const t0 = Date.now();
let n = 0;
for (let i = 0; i < TOTAL; i++) {
  if (done.has(pad(i))) continue;
  await page.evaluate(tt => window.__seek(tt), i / FPS);
  const tmp = `${OUT}/.t${pad(i)}.png`;
  await page.screenshot({ path: tmp });
  await rename(tmp, `${OUT}/f${pad(i)}.png`);
  if (++n % 100 === 0) {
    const el = (Date.now() - t0) / 1000;
    console.log(`${n} new, ${el.toFixed(0)}s, ${(n / el).toFixed(1)} fps`);
  }
}
await browser.close();
console.log('frames complete:', (await readdir(OUT)).filter(f => f.endsWith('.png')).length, '/', TOTAL);
