# 把這一版上傳到 Cloudflare（只有靜態檔、沒有程式的 Worker「xinghong-cdn」），網址 https://v<版號>-xinghong-cdn.xinghong-brawl.workers.dev/
# 取代 jsDelivr（整包超過 50 MB 會隨機 403）。CI 推 main 時自動跑；CI 沒設金鑰時，發布的人在本機跑：python -X utf8 tools/cdn_upload.py
# 只上傳 git 裡這個 commit 的檔案（不含工作區沒提交的東西），去掉玩家用不到的資料夾。同一份檔案 Cloudflare 只存一次，每版只傳有變的。
import io, os, re, shutil, subprocess, sys, tarfile, tempfile, pathlib, urllib.request, urllib.error

ROOT = pathlib.Path(__file__).resolve().parent.parent
SKIP = ('.github/', 'dev/', 'docs/', 'relay-worker/', 'test/', 'tools/')
html = (ROOT / 'index.html').read_text(encoding='utf-8')
v = sorted(set(re.findall(r'\?v=([0-9a-z]+)', html)))
assert len(v) == 1 and re.fullmatch(r'\d{4}[a-z]+', v[0]), f'?v= 版號不一致：{v}'
assert f'//v{v[0]}-xinghong-cdn.' in html, 'index.html 的 <base> 沒指到這一版'
# 同一版只傳一次：檔案回 immutable 一年，重傳同網址玩家會卡舊檔。要改內容就換 ?v= 版號（CI 也會擋）；確定前一次沒傳完才加 --force
try:
    urllib.request.urlopen(urllib.request.Request(f'https://v{v[0]}-xinghong-cdn.xinghong-brawl.workers.dev/index.html', headers={'User-Agent': 'xinghong-cdn-upload'}), timeout=20)   # 預設 UA 會被 Cloudflare 擋 403
    if '--force' not in sys.argv:
        print(f'v{v[0]} 已經在 CDN 上，跳過'); sys.exit(0)
except urllib.error.HTTPError as e:
    if e.code != 404: raise
tmp = pathlib.Path(tempfile.mkdtemp(prefix='xhcdn-'))
try:
    tar = subprocess.run(['git', 'archive', '--format=tar', 'HEAD'], cwd=ROOT, check=True, capture_output=True).stdout
    with tarfile.open(fileobj=io.BytesIO(tar)) as t:
        t.extractall(tmp, members=[m for m in t.getmembers() if not m.name.startswith(SKIP) and not m.name.endswith('.md')], **({'filter': 'data'} if hasattr(tarfile, 'data_filter') else {}))   # 舊版 Python 沒有 filter
    (tmp / '_headers').write_text('/*\n  Access-Control-Allow-Origin: *\n  Cache-Control: public, max-age=31536000, immutable\n', encoding='utf-8')
    (tmp / '.assetsignore').write_text('wrangler.jsonc\n', encoding='utf-8')
    (tmp / 'wrangler.jsonc').write_text('{"name":"xinghong-cdn","compatibility_date":"2026-12-01","workers_dev":true,"preview_urls":true,"assets":{"directory":"."}}', encoding='utf-8')
    npx = shutil.which('npx.cmd') or shutil.which('npx')
    cmd = ['versions', 'upload', '--preview-alias', 'v' + v[0]] if '--first' not in sys.argv else ['deploy']
    r = subprocess.run([npx, '--yes', 'wrangler@4', *cmd], cwd=tmp, env={**os.environ, 'WRANGLER_HIDE_BANNER': 'true'})
    sys.exit(r.returncode)
finally:
    shutil.rmtree(tmp, ignore_errors=True)