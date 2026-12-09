"""在 Colab GPU 上微調凱哥 12 個打鬥動作的臉，讓五官接近母圖，保留側身、表情、特效與透明邊。

用法（Colab，A100/L4）：
  !wget -q -O kai_face_tune.py https://raw.githubusercontent.com/maybefishs/xinghong-brawl/main/tools/kai_face_tune.py
  !python kai_face_tune.py            # 12 個動作各出 4 個候選
  !python kai_face_tune.py attack,hurt # 只重跑指定動作
輸出 /content/kai/result.json：每個候選只存臉部那一塊（無損 WebP base64 + 左上座標），
在原圖貼回該區塊即得完整成品；另附對照圖 sheet（JPEG base64）。
母圖參考取自正式站的 art/select/kai-head.webp（即母圖頭部）。
"""
import base64, io, json, os, re, sys
import numpy as np, requests, torch
from PIL import Image, ImageDraw, ImageFilter
from diffusers import AutoPipelineForInpainting

BASE = 'https://maybefishs.github.io/xinghong-brawl/'
OUT = '/content/kai'; os.makedirs(OUT, exist_ok=True)
KAI = 8   # Q.CHARS 中凱哥的索引
# 臉部框（x0, y0, x1, y1），由膚色偵測取得、人工確認
BOX = {'idle': [14, 76, 127, 146], 'walk': [54, 81, 146, 153], 'run': [129, 85, 219, 161], 'jump': [77, 48, 183, 133],
       'sit': [36, 56, 164, 217], 'wave': [73, 54, 170, 142], 'cheer': [68, 35, 171, 124], 'attack': [78, 65, 171, 126],
       'block': [42, 68, 127, 155], 'slide': [34, 68, 123, 136], 'hurt': [22, 42, 110, 114], 'charge': [93, 46, 187, 118]}
LOOK = ('3d cartoon render, cute chibi boy, black baseball cap, short black hair with bangs, '
        'narrow almond-shaped monolid eyes, slim eyelids, small mole under one eye, soft studio lighting, detailed face')
NEG = 'big round eyes, anime, photo, deformed, blurry, extra eyes, double face, text, watermark, makeup, girl'
EXPR = {
    'idle': 'gentle closed-mouth smile, looking at viewer', 'walk': 'gentle smile, side view facing right',
    'run': 'happy smile, side view facing right', 'jump': 'laughing with wide open mouth, eyes squeezed shut',
    'sit': 'dreamy smile, chin resting on hands', 'wave': 'cheerful smile, looking at viewer',
    'cheer': 'laughing with open mouth, eyes closed', 'attack': 'angry shouting, open mouth, furrowed brows',
    'block': 'determined serious frown', 'slide': 'confident smirk',
    'hurt': 'painful grimace, eyes squeezed shut, open mouth', 'charge': 'calm, eyes closed, slight smile',
}
TRIES = [(0.38, 0.55), (0.38, 0.75), (0.5, 0.55), (0.5, 0.75)]   # (重繪強度, 母圖參考權重)

def get(path):
    r = requests.get(BASE + path, params={'v': 'kaiface'}, timeout=60); r.raise_for_status(); return r.content

def b64(im, fmt, **kw):
    buf = io.BytesIO(); im.save(buf, fmt, **kw); return base64.b64encode(buf.getvalue()).decode()

poses_js = get('js/poses.js').decode('utf-8')
meta = json.loads(re.search(r'Q\.POSES\[%d\] = (\{.*?\});\n' % KAI, poses_js).group(1))
head = Image.open(io.BytesIO(get('art/select/kai-head.webp'))).convert('RGBA')
ref = Image.new('RGB', head.size, 'white'); ref.paste(head, (0, 0), head); ref = ref.resize((512, 512), Image.LANCZOS)

pipe = AutoPipelineForInpainting.from_pretrained(
    'diffusers/stable-diffusion-xl-1.0-inpainting-0.1', torch_dtype=torch.float16, variant='fp16').to('cuda')
pipe.load_ip_adapter('h94/IP-Adapter', subfolder='sdxl_models',
                     weight_name='ip-adapter-plus-face_sdxl_vit-h.safetensors', image_encoder_folder='models/image_encoder')
pipe.set_progress_bar_config(disable=True)

only = sys.argv[1].split(',') if len(sys.argv) > 1 else list(BOX)
result, rows = {}, []
for pose in only:
    img = Image.open(io.BytesIO(get(meta[pose]['url']))).convert('RGBA')
    x0, y0, x1, y1 = BOX[pose]
    w = x1 - x0; h = min(y1 - y0, int(w * 1.15)); y1 = y0 + h
    mask = Image.new('L', img.size)   # 框內略縮的橢圓、羽化；只動臉，不動帽子輪廓與身體
    ImageDraw.Draw(mask).ellipse((x0 + w * .06, y0 + h * .02, x1 - w * .06, y1 - h * .04), fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(max(2, w * .05)))
    mask = Image.fromarray(np.minimum(np.asarray(mask), np.asarray(img)[:, :, 3]))
    mbox = mask.getbbox()
    side = int(max(w, h) * 2.2); cx, cy = (x0 + x1) // 2, (y0 + y1) // 2 - h // 8; pad = side
    big = Image.new('RGBA', (img.width + 2 * pad, img.height + 2 * pad), (128, 128, 128, 255)); big.alpha_composite(img, (pad, pad))
    bigm = Image.new('L', big.size); bigm.paste(mask, (pad, pad))
    box = (cx + pad - side // 2, cy + pad - side // 2, cx + pad + side // 2, cy + pad + side // 2)
    crop = big.crop(box).convert('RGB').resize((1024, 1024), Image.LANCZOS)
    cmask = bigm.crop(box).resize((1024, 1024), Image.LANCZOS).filter(ImageFilter.MaxFilter(9))
    row = [ref.resize((256, 256)), big.crop(box).convert('RGB').resize((256, 256), Image.LANCZOS)]
    cands = []
    for i, (s, ip) in enumerate(TRIES):
        pipe.set_ip_adapter_scale(ip)
        res = pipe(prompt=f'{LOOK}, {EXPR[pose]}', negative_prompt=NEG, image=crop, mask_image=cmask, ip_adapter_image=ref,
                   strength=s, guidance_scale=6.0, num_inference_steps=40, generator=torch.Generator('cuda').manual_seed(7 + i),
                   width=1024, height=1024).images[0]
        bigr = big.convert('RGB'); bigr.paste(res.resize((box[2] - box[0], box[3] - box[1]), Image.LANCZOS), box[:2])
        new = bigr.crop((pad, pad, pad + img.width, pad + img.height)).convert('RGBA'); new.putalpha(img.getchannel('A'))
        final = Image.composite(new, img, mask)
        cands.append(b64(final.crop(mbox), 'WEBP', lossless=True))
        fb = Image.new('RGBA', big.size, (128, 128, 128, 255)); fb.alpha_composite(final, (pad, pad))
        row.append(fb.crop(box).convert('RGB').resize((256, 256), Image.LANCZOS))
    result[pose] = {'url': meta[pose]['url'], 'at': list(mbox[:2]), 'cands': cands}
    rows.append(row); print('done', pose, flush=True)

sheet = Image.new('RGB', (256 * 6, 256 * len(rows)), '#333')
for r, row in enumerate(rows):
    for c, t in enumerate(row): sheet.paste(t, (c * 256, r * 256))
result['_sheet'] = b64(sheet, 'JPEG', quality=88)
json.dump(result, open(f'{OUT}/result.json', 'w'))
print('ALL DONE', len(only), os.path.getsize(f'{OUT}/result.json'))
