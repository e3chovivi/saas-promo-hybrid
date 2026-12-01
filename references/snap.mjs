/* 关键帧快照：秒级抽几帧看构图，先于一切门禁（改错的成本最低）。
   用法：T=1.4,4.6,9.7,12,16.9,19.2 node snap.mjs   → shots/t1_4000.png ... */
import puppeteer from 'puppeteer';
import { mkdir } from 'node:fs/promises';

const URL = process.env.URL || 'http://127.0.0.1:5179/index.html?clean=1';
const OUT = process.env.OUT || 'shots';
const times = (process.env.T || '').split(',').filter(Boolean).map(Number);
if (!times.length) { console.error('set T=1.4,4.6,... (seconds)'); process.exit(1); }

await mkdir(OUT, { recursive: true });
const browser = await puppeteer.launch({ headless: true,
  args: ['--no-sandbox','--disable-setuid-sandbox','--hide-scrollbars','--force-color-profile=srgb','--font-render-hinting=none'] });
const page = await browser.newPage();
await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
await page.goto(URL, { waitUntil: 'networkidle0', timeout: 60000 });
await page.evaluate(() => window.__ready);
for (const t of times) {
  await page.evaluate(tt => window.__seek(tt), t);
  await page.screenshot({ path: `${OUT}/t${t.toFixed(4).replace('.', '_')}.png` });
}
await browser.close();
console.log('shot', times.length, 'frames ->', OUT);
