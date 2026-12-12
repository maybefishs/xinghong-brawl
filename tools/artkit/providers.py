# 生成器（可替換）：每個生成器只負責「產出原始候選圖」，不碰後製、驗證、登錄。
# 介面：Provider.generate(item, prompt, refs, n, out_dir) -> [Path]；新增生成器＝寫一個類別、加進 PROVIDERS。
# 付費生成器一律要：使用者自己設定金鑰（環境變數）＋明確預算上限；超過預算就停，不會自動續費。
import base64, json, os, time, urllib.error, urllib.request
from pathlib import Path

CONF = json.loads((Path(__file__).parent / 'providers.json').read_text(encoding='utf-8'))


class Ledger:
    """每次呼叫都記一行（時間、生成器、模型、素材、張數、估計花費、成功或錯誤）；預算從這份紀錄累加"""
    def __init__(self, path):
        self.path = Path(path); self.path.parent.mkdir(parents=True, exist_ok=True)

    def add(self, **row):
        row = {'at': time.strftime('%Y-%m-%dT%H:%M:%S'), **row}
        with self.path.open('a', encoding='utf-8') as f: f.write(json.dumps(row, ensure_ascii=False) + '\n')

    def spent(self, provider):
        if not self.path.exists(): return 0.0
        rows = [json.loads(l) for l in self.path.read_text(encoding='utf-8').splitlines() if l.strip()]
        return sum(r.get('usd', 0) for r in rows if r.get('provider') == provider and r.get('ok'))


class Provider:
    name = 'base'
    paid = False
    def estimate(self, n): return 0.0
    def generate(self, item, prompt, refs, n, out_dir, ledger): raise NotImplementedError


class Gemini(Provider):
    """Gemini 官方圖像 API（Nano Banana 系列）。金鑰：環境變數 GEMINI_API_KEY；預算：--budget 或 ARTKIT_BUDGET_USD（預設 0＝不准花錢）"""
    name, paid = 'gemini', True

    def __init__(self):
        c = CONF['gemini']; self.c = c
        self.model = os.environ.get('ARTKIT_GEMINI_MODEL', c['model'])
        self.size = c['size']

    def estimate(self, n): return n * self.c['usd_per_image'][self.model][self.size]

    def _body(self, prompt, refs, ratio):
        parts = [{'type': 'text', 'text': prompt}]
        for r in refs:
            parts.append({'type': 'image', 'mime_type': 'image/png', 'data': base64.b64encode(Path(r).read_bytes()).decode()})
        return {'model': self.model, 'input': parts,
                'response_format': {'type': 'image', 'mime_type': 'image/png', 'aspect_ratio': ratio, 'image_size': self.size}}

    @staticmethod
    def _images(j):
        """從回應挑出圖片（Interactions API 的 steps；舊 generateContent 的 candidates 也認得）"""
        out = []
        for s in j.get('steps', []):
            if s.get('type') == 'model_output':
                out += [c['data'] for c in s.get('content', []) if c.get('type') == 'image' and c.get('data')]
        for cand in j.get('candidates', []):
            for p in cand.get('content', {}).get('parts', []):
                d = p.get('inlineData') or p.get('inline_data')
                if d and d.get('data'): out.append(d['data'])
        return out

    def _call(self, body, key):
        req = urllib.request.Request(self.c['endpoint'], data=json.dumps(body).encode(), method='POST', headers={
            'x-goog-api-key': key, 'Content-Type': 'application/json', 'Api-Revision': self.c['api_revision']})
        with urllib.request.urlopen(req, timeout=180) as r: return json.loads(r.read())

    def generate(self, item, prompt, refs, n, out_dir, ledger, budget=0.0, dry=False):
        key = os.environ.get('GEMINI_API_KEY', '')
        each = self.estimate(1)
        if dry: return []
        if not key: raise SystemExit('沒有 GEMINI_API_KEY：請自己在系統環境變數設定金鑰（工具不會代填）')
        files = []
        for i in range(n):
            if ledger.spent(self.name) + each > budget:
                raise SystemExit(f'預算用完：已花 ${ledger.spent(self.name):.3f}，上限 ${budget:.2f}（--budget 或 ARTKIT_BUDGET_USD）')
            body = self._body(prompt, refs, item.get('ratio', '1:1'))
            for attempt in range(self.c['retries'] + 1):   # 429／5xx 指數退避重試；4xx 其他錯誤直接記錄跳過
                t0 = time.time()
                try:
                    imgs = self._images(self._call(body, key))
                    if not imgs: raise ValueError('回應沒有圖片（可能被安全過濾）')
                    p = Path(out_dir) / f"{item['id']}_g{int(time.time())}_{i}.png"; p.write_bytes(base64.b64decode(imgs[0]))
                    ledger.add(provider=self.name, model=self.model, item=item['id'], size=self.size, usd=each, ok=True, ms=int((time.time() - t0) * 1000), file=p.name)
                    files.append(p); break
                except urllib.error.HTTPError as e:
                    retry = e.code in (429, 500, 502, 503, 504) and attempt < self.c['retries']
                    ledger.add(provider=self.name, model=self.model, item=item['id'], usd=0, ok=False, err=f'HTTP {e.code}', retry=retry)
                    if not retry: break
                    time.sleep(min(60, 2 ** attempt * 4))
                except (urllib.error.URLError, ValueError, TimeoutError) as e:
                    ledger.add(provider=self.name, model=self.model, item=item['id'], usd=0, ok=False, err=str(e)[:200], retry=attempt < self.c['retries'])
                    if attempt >= self.c['retries']: break
                    time.sleep(2 ** attempt * 4)
        return files


class Inbox(Provider):
    """手動／外部來源：把圖放進 inbox/<包>/<素材id>_*.png 就會被收進來。
    Google Flow（網頁版，未見公開 API）、手繪、其他工具產的圖都走這條；Colab 也是（見 Colab）"""
    name = 'inbox'

    def __init__(self, inbox, drive=None):
        self.inbox = Path(inbox); self.dirs = [self.inbox] + ([Path(drive)] if drive else [])

    def generate(self, item, prompt, refs, n, out_dir, ledger, **_):
        files = []
        for src in [s for d in self.dirs if d.exists() for ext in ('png', 'webp', 'jpg') for s in sorted(d.glob(f"{item['id']}_*.{ext}"))]:
            p = Path(out_dir) / f"{item['id']}_in_{src.stem[len(item['id']) + 1:]}.png"   # 檔名只看來源，換生成器名稱也不會重複收
            if not p.exists():
                from PIL import Image
                Image.open(src).save(p); files.append(p)
                ledger.add(provider=self.name, item=item['id'], usd=0, ok=True, file=p.name, src=src.name)
        return files


class Colab(Inbox):
    """Colab GPU（SDXL）：先輸出工作單 inbox/<包>/colab_job.json（提示詞＋種子），
    Colab 讀 MyDrive/xinghong-art/artkit/<包>/colab_job.json（tools/town-art.ipynb「artkit 工作單」那格），圖寫回同一資料夾；Drive 同步到本機後再跑一次 gen 收進來"""
    name = 'colab'

    def generate(self, item, prompt, refs, n, out_dir, ledger, **kw):
        job = self.dirs[-1] / 'colab_job.json'; job.parent.mkdir(parents=True, exist_ok=True)   # 有 Drive 同步就寫到 Drive，Colab 直接讀
        jobs = json.loads(job.read_text(encoding='utf-8')) if job.exists() else []
        if not any(j['id'] == item['id'] for j in jobs):
            jobs.append({'id': item['id'], 'prompt': prompt, 'negative': kw.get('negative', ''), 'n': n, 'seed': 9500 + 10 * len(jobs), 'ratio': item.get('ratio', '1:1')})
            job.write_text(json.dumps(jobs, ensure_ascii=False, indent=1), encoding='utf-8')
        return super().generate(item, prompt, refs, n, out_dir, ledger)


def get(name, inbox, drive=None):
    """drive：Google Drive 同步資料夾裡的 xinghong-art/artkit/<包>（Colab 寫圖到 MyDrive 同一路徑）"""
    if name == 'gemini': return Gemini()
    if name == 'colab': return Colab(inbox, drive)
    if name in ('inbox', 'manual', 'flow'): return Inbox(inbox, drive)
    raise SystemExit(f'沒有這個生成器：{name}（可用：gemini、colab、inbox）')
