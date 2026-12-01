# 帧级门（切点心电图）模板：读渲染帧验证每个切点的转场断言（按 kind 分支）。
# 拷到项目目录改参数区即用。帧目录结构：frames/f00001.png ...（export.mjs 产出）
# 建议对 480p 预渲帧跑（frames-lo/），全绿后才做 1080p 终渲。
#   python3 qa-ekg.py            # 全部切点
#   python3 qa-ekg.py 2.8 16.0   # 只查指定切点（调试）
import sys, os, numpy as np
from PIL import Image, ImageDraw

# ================= 参数区（改这里） =================
FPS = 30                                   # 与预渲帧率一致
FRAME_DIR = os.environ.get('FRAME_DIR', 'frames-lo')
CUTS = [2.80, 5.80, 8.80]                  # 切点（秒）
# 与页面 TRANS 表同步：kind 决定断言族
KIND = {2.80:'push', 5.80:'beat', 8.80:'straight',
        10.00:'blur', 13.00:'slide', 16.00:'black', 23.20:'page'}
PREP_LEN = None                            # 切前帧数，默认 0.4s*FPS
# ====================================================
PREP_LEN = PREP_LEN or int(round(0.4 * FPS))
if len(sys.argv) > 2:                      # 可选：只查部分切点
    CUTS = [float(x) for x in sys.argv[1:]]

def load(n):
    return np.asarray(Image.open(f'{FRAME_DIR}/f{n:05d}.png').convert('L'), np.float32)

def diff(a, b): return float(np.abs(a - b).mean())

curve = {}
def D(i):
    if i not in curve: curve[i] = diff(load(i-1), load(i))
    return curve[i]

rows, fails = [], 0
def ok(c, m):
    global fails
    rows.append(('PASS' if c else 'FAIL', m))
    if not c: fails += 1

for tc in CUTS:
    n = int(round(tc * FPS)); tag = f'{tc:.2f}s'; k = KIND.get(tc, 'push')
    pre = [D(i) for i in range(n-PREP_LEN, n)]
    head, tail = float(np.mean(pre[:6])), float(np.mean(pre[-6:]))
    post = [D(i) for i in range(n+1, n+16)]
    pm = float(np.mean(post)); cutd = D(n)

    if k == 'page':                        # 整页滑动：段内持续运动、无单帧跳变主导
        seg = [D(i) for i in range(n-21, n+1)]
        ok(np.mean(seg) > 5.0, f'{tag} page sustained motion mean={np.mean(seg):.1f}')
        ok(max(seg) < 90, f'{tag} page no jump max={max(seg):.1f}')
        continue
    if k == 'black':                       # 黑场三段：切前压暗、切点最暗、切后亮起
        b_early = float(np.mean([load(i).mean() for i in range(n-18, n-12)]))
        b_pre   = float(np.mean([load(i).mean() for i in range(n-6, n)]))
        b_cut   = float(load(n).mean())
        b_p1    = float(np.mean([load(i).mean() for i in range(n+1, n+4)]))
        b_p2    = float(np.mean([load(i).mean() for i in range(n+10, n+15)]))
        ok(b_pre < b_early * 0.6, f'{tag} black darkens {b_early:.0f}->{b_pre:.0f}')
        ok(b_cut < 45, f'{tag} black frame darkest={b_cut:.0f} < 45')
        ok(b_p2 > b_p1 * 1.5 and b_cut < b_p2, f'{tag} black relights {b_cut:.0f}->{b_p1:.0f}->{b_p2:.0f}')
        ok(pm > 0.10, f'{tag} moves after cut pm={pm:.2f}')
        continue
    if k in ('straight', 'beat'):         # 切前完全静止 + 切后大入场
        ok(tail < 0.8, f'{tag} {k} prep still tail={tail:.2f} < 0.8')
        ok(pm > 0.10, f'{tag} moves after cut pm={pm:.2f}')
        thr = 40.0 if k == 'straight' else 6.0   # beat 同底色切点跳变天然中等（实测≈8）
        ok(cutd > thr, f'{tag} {k} cut diff={cutd:.1f} > {thr}')
        continue
    # push / blur / slide：预备加速 + 硬切相对跳变 + 切后立即动
    ok(tail > head * 1.5 and tail > 0.15, f'{tag} {k} prep accelerates {head:.2f}->{tail:.2f}')
    ok(pm > 0.10, f'{tag} moves after cut pm={pm:.2f}')
    ok(cutd > max(4.0, tail * 1.5, pm * 3), f'{tag} {k} cut diff={cutd:.1f} > {max(4.0, tail*1.5, pm*3):.1f}')
    rows.append(('INFO', f'{tag} {k} prep {head:.2f}->{tail:.2f} | cut {cutd:.1f} | post {pm:.2f}'))

for s, m in rows: print(f'{s}  {m}')
n_checks = len(rows) - sum(1 for r in rows if r[0] == 'INFO')
print(f'\ncut EKG: {n_checks} checks, {fails} fail')
sys.exit(1 if fails else 0)

# ---- 可选：运动量曲线图 ----
if curve:
    W, H = 1400, 460
    img = Image.new('RGB', (W, H), '#101318'); d = ImageDraw.Draw(img)
    mx = max(curve.values()) or 1
    for i in sorted(curve):
        x = int(i / (CUTS[-1] * FPS + 1) * (W-80)) + 60
        y = H - 40 - int(curve[i] / mx * (H-70))
        d.point((x, y), fill='#6cf')
    for tc in CUTS:
        x = int(tc * FPS / (CUTS[-1] * FPS + 1) * (W-80)) + 60
        d.line([(x, 20), (x, H-40)], fill='#ffd666')
    img.save('cut_ekg.png'); print('curve -> cut_ekg.png')
