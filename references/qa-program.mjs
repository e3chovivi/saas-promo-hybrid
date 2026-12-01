/* 程序门模板：puppeteer seek 探针，秒级~分钟级，不依赖渲染帧。
   拷到项目目录改 3 张表即用：SHOTS / CHECK / TRANS（+ 每镜 sels）。
   页面必须实现：window.__ready、window.__seek(t)。
   运行前先起静态服务器：python3 -m http.server 5179 */
import puppeteer from 'puppeteer';

/* ================= 参数区（改这里） ================= */
const URL = 'http://127.0.0.1:5179/index.html?clean=1';
const SHOTS = [['S1',0,2.8],['S2',2.8,5.8]];            // [id, t0, t1]
const CHECK = { S1:1.4, S2:4.6 };                        // 每镜检查时刻（中点或内容稳定点）
const TRANS = { '2.80':{k:'push',d:[0,1]}, '5.80':{k:'beat'} };  // 切点 -> kind（与页面同一张表）
/* 每镜关键元素：入画+可见检查（文字不压卡另见 PAIRS） */
const SELS = { S1:['#s1a','#s1b'], S2:['#s2h','#s2box'] };
/* 文字 vs 卡片：两两检查不相交（文字永远不压 UI 白底） */
const PAIRS = [['#s2h','#s2box']];
/* ==================================================== */

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok  ' + m); } else { fail++; console.log('FAIL  ' + m); } };

const b = await puppeteer.launch({ headless:true, args:['--no-sandbox','--disable-setuid-sandbox','--hide-scrollbars'] });
const p = await b.newPage();
await p.setViewport({ width:1920, height:1080, deviceScaleFactor:1 });
await p.goto(URL, { waitUntil:'networkidle0', timeout:60000 });
await p.evaluate(() => window.__ready);
const seek = t => p.evaluate(tt => window.__seek(tt), t);
const T = sel => p.evaluate(s => { const e=document.querySelector(s); return e?getComputedStyle(e).transform:'none'; }, sel);
const F = sel => p.evaluate(s => { const e=document.querySelector(s); return e?getComputedStyle(e).filter:'none'; }, sel);
const R = sel => p.evaluate(s => { const e=document.querySelector(s); if(!e) return null;
  const q=e.getBoundingClientRect(), st=document.getElementById('stage').getBoundingClientRect();
  return {l:q.left-st.left,t:q.top-st.top,r:q.right-st.left,b:q.bottom-st.top,op:+getComputedStyle(e).opacity};
}, sel);
const parseM = tf => tf.startsWith('matrix(') ? tf.slice(7,-1).split(',').map(Number) : null;

/* 1. 每镜关键元素完整入画、可见 */
for (const [sid, t0, t1] of SHOTS) {
  await seek(CHECK[sid]);
  for (const s of SELS[sid]) {
    const r = await R(s);
    const inFrame = r && r.l>=-6 && r.t>=-6 && r.r<=1926 && r.b<=1086;
    ok(inFrame && r.op>0.1, `${sid} ${s} in frame op=${r?.op}`);
  }
}
/* 2. 文字不压卡片 */
for (const [a,c] of PAIRS) {
  const sid = Object.keys(SELS).find(k => SELS[k].includes(a));
  await seek(CHECK[sid]);
  const ra = await R(a), rc = await R(c);
  const overlap = !(ra.r<=rc.l || rc.r<=ra.l || ra.b<=rc.t || rc.b<=ra.t);
  ok(!overlap, `${a} not overlap ${c}`);
}
/* 3. 转场切前预备，按 kind 分支（straight/beat 查静止，其余查变换） */
for (const [tc, P] of Object.entries(TRANS)) {
  await seek(+tc - 0.05);
  const sid = SHOTS.find(s => Math.abs(s[2]-(+tc)) < 1e-6)[0];
  const tf = await T('#'+sid), fl = await F('#'+sid), mat = parseM(tf);
  const d = P.d || [0,0];
  if (P.k === 'push') {
    ok(mat && mat[0] >= 1.20, `push prep scale @${tc}=${mat?.[0]?.toFixed(2)}`);
    if (d[0]) ok(mat && Math.abs(mat[4]) >= 25 && Math.sign(mat[4]) === Math.sign(d[0]), `push dirX @${tc}`);
    if (d[1]) ok(mat && Math.abs(mat[5]) >= 25 && Math.sign(mat[5]) === Math.sign(d[1]), `push dirY @${tc}`);
    const bm = fl.match(/blur\(([\d.]+)px\)/);
    ok(bm && +bm[1] >= 1.5, `push blur @${tc} got ${fl}`);
  } else if (P.k === 'blur') {
    ok(mat && mat[0] >= 1.15, `blur zoom @${tc}`);
    const bm = fl.match(/blur\(([\d.]+)px\)/);
    ok(bm && +bm[1] >= 2.5, `blur dissolve @${tc} got ${fl}`);
  } else if (P.k === 'slide') {
    const moved = (d[0] && mat && Math.abs(mat[4])>=25 && Math.sign(mat[4])===Math.sign(d[0])) ||
                  (d[1] && mat && Math.abs(mat[5])>=25 && Math.sign(mat[5])===Math.sign(d[1]));
    ok(moved, `slide prep dir @${tc} got ${tf}`);
    ok(!mat || mat[0] <= 1.06, `slide no zoom @${tc}`);
  } else if (P.k === 'black') {
    const br = fl.match(/brightness\(([\d.]+)\)/);
    ok(br && +br[1] <= 0.5, `black prep dark @${tc} got ${fl}`);
    const bm = fl.match(/blur\(([\d.]+)px\)/);
    ok(bm && +bm[1] >= 3, `black prep blur @${tc} got ${fl}`);
  } else { // straight / beat：切前完全静止
    const still = (tf==='none' || tf==='matrix(1, 0, 0, 1, 0, 0)') && fl==='none';
    ok(still, `${P.k} prep still @${tc} tf=${tf} filter=${fl}`);
  }
}
/* 4. 切后承接（push/blur/slide 新镜 0.1s 仍带变换）+ 黑场三段亮度 */
for (const [tc, P] of Object.entries(TRANS)) {
  if (!['push','blur','slide'].includes(P.k)) continue;
  await seek(+tc + 0.10);
  const sid = SHOTS.find(s => Math.abs(s[1]-(+tc)) < 1e-6)[0];
  const mat = parseM(await T('#'+sid));
  ok(mat && (Math.abs(mat[4])>4 || Math.abs(mat[5])>4 || mat[0]>1.02), `entrance ${P.k} @${tc}`);
}
/* 5. 项目特异断言放这里（如打字线性、光标到位、状态勾选）：
   await seek(3.3); const n = await p.evaluate(()=>document.getElementById('type').textContent.length);
   ok(n>=5&&n<=7, `typing t=3.3 len=${n}`); */

await b.close();
console.log(`\nQA program gate: ${pass} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
