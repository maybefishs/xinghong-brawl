# 星鴻物語素材工作流（artkit）

AI 產的圖**不能直接當遊戲素材**。任何來源的圖都要走同一條線：

```
需求單 → 生成（可換）→ 後製 → 驗證＋渲染預覽 → 人挑 → 登錄 assets.json → 遊戲內實測
```

| 分工 | 誰 | 在哪 |
|---|---|---|
| 需求判斷、提示詞、批次、登錄、遊戲整合 | Claude Code | `tools/artkit/__main__.py`、`jobs/*.json` |
| 生成：人物、建築、家具、道具 | Gemini 圖像 API（Nano Banana）／Google Flow（手動）／Colab SDXL | `tools/artkit/providers.py` |
| 後製：去背、裁切、像素對齊、色盤、動畫格校正、Tileset、Spritesheet、壓縮 | Python（本機，或貼到 Colab 跑同一份） | `tools/artkit/post.py` |
| 驗證：尺寸、透明、貼底、碰撞、色數、動畫一致、實際渲染 | Python ＋ 遊戲測試 | `tools/artkit/check.py`、`test/town.test.js` |

所有規格只寫在 `tools/artkit/spec.json`（唯一來源）；生成器設定與價格在 `tools/artkit/providers.json`。

## 規格（沿用已確認的星鴻物語像素規範）

- 一格 32×32。物件圖底部置中貼齊占地下緣，可往上高出（物件 2 格、建築 3 格），左右各可凸出半格（樹冠、屋簷）。
- 地板剛好 32×32、不透明、可無縫拼接；牆塊 32×48（上 16 列牆頂）。
- 角色走路表：每列 12 格（下、左、右、上 各 3 格），每格 64×64，腳底在第 60 列，身高約 58px，四方向同一人、同色盤。
- 透明度一律二值化（沒有半透明糊邊）；物件 ≤40 色、地板 ≤14 色、牆 ≤20 色。
- 生成時統一用洋紅 #FF00FF 底（物件不會用到洋紅，去背最乾淨）；白底、灰底也能自動判斷。
- **已確認的合格素材不重做**：已登錄在 assets.json 的 id 會自動略過；`spec.json` 的 `locked` 範圍內的檔案不會被覆寫（真要重做，在需求單寫 `"redo": true`）。
- 這套規則會套用到所有已登錄素材（`audit`），全部合格才算規則校準正確。

## 用法

```powershell
python tools/artkit plan furn2                       # 要做什麼、哪些略過、預估花費
python tools/artkit gen furn2 --provider colab       # 或 gemini / flow（=inbox）
python tools/artkit post furn2                       # 原始圖 → 候選
python tools/artkit check furn2                      # 驗證＋渲染預覽圖（貼在遊戲草地上、紅框＝碰撞占地、旁邊放角色比例尺）
python tools/artkit register furn2 sofa=1 rug_blue=0 # 挑候選登錄；驗證不合格會拒絕
node --test test/town.test.js                        # 登錄表、圖檔、尺寸
python tools/artkit audit                            # 全部已登錄素材重新驗證
python tools/artkit/selftest.py                      # 工作流自我測試（不花錢、不連網）
```

原始圖、候選、花費紀錄（`ledger.jsonl`）、渲染預覽放在 `ARTKIT_HOME`（預設 repo 旁的 `Colab美術/artkit`），不進公開 repo。
最後一步一定要進遊戲實際放一次：本機預覽開星鴻物語 → 建造 → 放置 → 看貼地、遮擋、碰撞、夜間燈光。

### 需求單（`tools/artkit/jobs/<包>.json`）

```json
{ "pack": "furn2", "name": "家具第二包", "provider": "colab",
  "items": [
    { "id": "sofa", "kind": "object", "w": 2, "h": 1, "n": 2,
      "desc": "a small two-seat fabric sofa, olive green cushions, wooden legs",
      "refs": "style_object",
      "reg": { "name": "沙發", "cat": "furn", "solid": false, "cost": { "coins": 24 }, "fn": [{ "type": "seat" }] } } ] }
```

- `kind`：object／building／floor／wall／character（對應 spec.json）。`n`：候選張數。
- `refs`：參考圖，可寫 spec.json 的群組名（預設 `style_<kind>`，都是已合格素材）或檔案路徑清單；只有支援參考圖的生成器（Gemini）會用。
- `reg`：登錄到 assets.json 的欄位（名稱、分類、費用、功能元件，見 docs/sandbox.md）。

## 生成器（可替換）

| 名稱 | 用途 | 花費 | 狀態 |
|---|---|---|---|
| `gemini` | Gemini 官方圖像 API（預設 `gemini-nano-banana-3`、1K），文字＋參考圖 | 每張約 US$0.034（1K）；**圖像模型沒有免費額度** | 已實作、離線測試過（重試、記帳、預算、回應解析）；**未用真金鑰打過** |
| `colab` | Colab T4 + SDXL pixel-art-xl：工作單寫到 Google Drive，Colab 讀單、出圖、寫回 Drive | 免費（Colab 額度） | 已實作；工作單寫到 Drive 已驗證，Colab 那格尚未實跑 |
| `flow`／`inbox` | Google Flow（網頁版，沒有查到公開 API）、手繪、其他工具：把圖放進 `inbox/<包>/<id>_*.png` 或 Drive 同一路徑 | Flow：會員方案下 Nano Banana 3 生圖 0 點數 | 已驗證；furn2 整包用 Flow 實跑（下面） |

**Google Flow 實際做法（furn2，2026-12-12）**
- 帳號用 `https://flow.google.com/u/1/`（maybefishs）；底部選 Nano Banana 3、每次 2 張。「協助改進 Flow」維持關閉。
- 參考圖：第一次上傳 `ref_table/chest/shelf`（8× 放大）進媒體庫，之後用輸入框的「＋」從媒體庫挑；同一包後面的素材改拿前面已生好的當風格參考，整包比較一致。每次送出後參考圖會被清掉，要重挑。
- 提示詞：「只當像素風格參考、不要照抄物件」＋ spec 的風格句＋物件描述＋「transparent background, no floor, no ground shadow」。地板改寫成「seamless tileable … fills the entire frame edge to edge」。
- 原圖：頁面上縮圖網址的 `=s512-rw` 換成 `=s0` 就是原始 2048² PNG、真透明背景（地板是 16:9 JPEG）。
- 傳回本機不觸發下載：Flow 的 CSP 擋 `fetch` 到 127.0.0.1、內建瀏覽器擋彈出視窗與剪貼簿；可行的是先跑 `node tools/artkit/flow_recv.js <收件夾>`，再在 Flow 頁面用隱藏表單 `POST` 到它（程式開頭附了要在 Flow 頁面執行的那段）（整頁導覽不受 CSP `connect-src` 限制），欄位 `n:<id>_flow1.png`＝base64，收完自動導回 Flow。每批 3 張（約 20MB）。之後照常 `gen --provider flow`。
- 地板後製會先用自相關找出花樣的重複週期、切一個單位再縮成 32×32（`post.period`/`tex32`）；整張直接縮會把花樣糊成一片。

**Gemini 的安全閥**（不會自動花錢）：
- 金鑰只讀環境變數 `GEMINI_API_KEY`，要使用者自己設；工具不代填、不存檔。
- 預算上限 `--budget 美元` 或 `ARTKIT_BUDGET_USD`，**預設 0＝不准花**；每張生成前先查 `ledger.jsonl` 累計花費，超過就停。
- 429／5xx 指數退避重試（最多 4 次），每次呼叫（含失敗）都記帳：時間、模型、素材、尺寸、美元、毫秒。
- 回應同時認得 Interactions API（`steps[].content[]`）與舊 generateContent（`candidates[].content.parts[]`）。
- 端點、版本、模型、價格都在 `providers.json`，Google 改版只改那裡。

**新增生成器**：在 `providers.py` 寫一個繼承 `Provider` 的類別，實作 `generate(item, prompt, refs, n, out_dir, ledger, **kw) -> [Path]`（只負責產原始圖），加進 `get()`。後製、驗證、登錄完全不用改。

## 驗證項目（`check.py`）

| 類型 | fail（不准登錄） | warn（人看一眼） |
|---|---|---|
| 全部 | 色數超過規格 | 半透明像素 |
| 物件／建築 | 寬超過占地＋凸出、高超過上限、底部空白（浮空）、背景沒去、殘留洋紅 | 太小、占地範圍內看不到東西（碰撞像撞空氣） |
| 地板 | 不是 32×32、有透明 | 接縫明顯 |
| 牆 | 不是 32×48、有透明 | |
| 角色表 | 格數不對、空格、腳底偏離（走路上下跳）、同方向 3 格身高差 >4px 或顏色差太多（動畫抖、不像同一人） | 沒置中、四方向身高差 |

後製的像素對齊（`post.grid/snap`）：偵測 AI 圖實際的放大倍率與起點，取每格中心點還原原生像素，不內插；原生尺寸放得進規格框就不再縮放。自我測試用「已合格素材放大＋偏移＋洋紅底」模擬 AI 輸出，還原結果必須和原圖逐像素一致。

CI（`.github/workflows/test.yml` 的 `art`）每次推送都跑 selftest 和 audit：規則或後製改壞、或有人塞進不合規的素材，都會擋下。

## 新增素材的完整步驟

1. 在 `tools/artkit/jobs/` 寫需求單（或加到現有的）。
2. `plan` 看預估 → `gen`（免費走 colab；要用 gemini 先自己設金鑰與預算）。
3. `post` → `check`，打開渲染預覽圖挑候選（不合格的不能登錄）。
4. `register <包> id=編號 …` → `node --test test/town.test.js`。
5. 本機預覽實際放一次；換 `?v=` 版號後推上線（見 docs/sandbox.md 發版流程）。

## 一格角色與圖集（Flow，1213 起）

遊戲用的角色表改成 `art/town/chars1.png`：每格 32×32、腳底 bbox 下緣在第 31 列、身高約 28px；每列一個角色（順序同 `Q.CHARS`，第 10 列小米），每列 44 格＝4 方向（0 下、1 左、2 右、3 上）× 11 格（idle0、idle1、walk0–3、run0–3、hit）。舊的 `chars.png`（64×64）只留給 artkit 測試與 Flow 參考圖，遊戲不再讀。

1. Flow（直接模式、Nano Banana 3、0 點數）：參考圖＝舊角色表的正面／左側／背面三格放大 6 倍；先產「走路表」（3 列×4 欄：正面、左側、背面各 4 格），再把走路表當第二張參考圖產「跑步表」。小米的提示詞用 little robot。每次 2 張候選。
2. 收件：`flow_recv.js` 收進 `Colab美術/artkit/inbox/chars1/<id>_walk1.png`、`<id>_run1.png`…（原圖 `=s0`，2720×1530 透明底；網址要帶 `?authuser=1`，不然拿到 2KB 錯誤頁）。
3. 後製：`python tools/artkit/chibi.py <收件夾> art/town/chars1.png xin niu geng jing ami xian wen qi kai xiaomi`（可寫 `id:走路檔:跑步檔` 指定候選）。連通區塊切 12 隻 → 全部用正面走路身高中位數縮到 28px → 腳底貼齊、以上半身置中 → 右＝左鏡像、idle1＝上半身下沉 1px、hit＝偏紅提亮 → 每列 48 色。`check_row` 檢查腳底、空格、碰邊、四方向身高差。
4. 道具圖示、採集點、怪物：同一個 Flow 專案各產一張表（提示詞在 artkit 記錄：5×4 道具、2×4 採集物、3×4 怪物面向左），`python tools/artkit/sheets.py <收件夾>` 產生 `art/world/items.png`（32 格）、`nodes.png`（64 格、底部貼齊、同一縮放）、`mobs.png`（48×40、每列 4 格移動＋受擊，右向由遊戲鏡像；一隻怪一個色盤）。
5. `python tools/artkit audit` 會檢查 chars1 每列與三張圖集（CI 也跑）。新增道具：圖補在 items.png 下一格，`js/world/items.js` 加一行 `ic`。

### 上線前壓縮（1213e 起）

產完圖（sheets.py、tiles2.py、Flow 素材入庫）後跑 `python tools/artkit/pngpal.py`：≤256 色的 PNG 無損轉調色盤 PNG（逐像素比對，不一樣就停），約小 50–70%。`audit` 讀圖時會轉 RGBA，不受影響。
