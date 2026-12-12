# 星鴻物語沙盒世界：架構與擴充指南

給之後接手的 Claude Code、Codex 或其他 agent。第三階段第一批（1210y）上線的範圍、資料結構、怎麼新增素材／功能／NPC，都在這份。

## 1. 檔案地圖

| 檔案 | 做什麼 |
|---|---|
| `js/town-map.js` | 中心小鎮（48×36）原始地圖、建築、小物件。前後端共用（worker 也 import）。 |
| `js/world/rules.js` | **沙盒規則唯一來源**：世界範圍、chunk／土地大小、原始地形產生、可鋪地形與費用、權限、放置判定、功能元件型別與資料格式、素材定義檢查、世界狀態 `store()` 與事件。前後端共用同一份。 |
| `art/world/assets.json` | **素材登錄表唯一來源**：所有可放置物件（素材包 → 物件定義）。前端 fetch、worker `import`。 |
| `art/world/<包>/*.png` | 素材圖。 |
| `js/town.js` | 小鎮畫面：chunk 地面、物件繪製、碰撞、連線、互動（功能元件的處理器）。 |
| `js/world/build.js` | 建造模式介面：放置／移動／翻轉／拆除／設定／鋪地／土地／復原，預覽紅綠框。 |
| `relay-worker/town.js` | Durable Object `Town`：WebSocket、世界資料 SQLite、所有建造動作的伺服器驗證、扣款、紀錄、復原。 |
| `relay-worker/worker.js` | `Players`：玩家檔案、金幣、建材（**錢的唯一來源**）。`/internal/pay` 只有 Town 能呼叫。 |
| `tools/artkit/` | **素材工作流**（可換生成器：Gemini／Colab／Flow 手動）→ 後製 → 驗證 → 登錄。見 `docs/art-pipeline.md`。 |
| `tools/pack_build1.py` | build1 包當時的後製腳本（歷史紀錄；新素材用 artkit）。 |
| `tools/town-art.ipynb` | 所有小鎮／沙盒素材的 Colab 生成程式（可重跑）。 |
| `test/town.test.js` | 地圖、規則、登錄表檢查（CI 會跑）。 |
| `relay-worker/test-town.mjs` | 伺服器實測：土地、權限、扣款、復原、永久保存、併發、亂送資料（本機 wrangler dev）。 |

## 2. 世界模型

- 座標單位是「格」（32×32 像素）。世界範圍 `WR.WORLD = {x0:-64, y0:-48, x1:112, y1:96}`，中心小鎮在 (0,0)–(47,35)。要擴張世界只改 `WORLD`，既有資料座標不變。
- **chunk**：16×16 格，是按需載入的單位。客戶端只跟伺服器要看得到的 chunk（`{t:'ch'}`），伺服器回 `{t:'chunk', cx, cy, tl, o, l}`。
- **原始地形**：`WR.baseTile(x,y)` 用決定性雜訊算，前後端一樣、不用存。只有玩家改過的格子存在 `tiles` 表（覆寫）。
- **土地（lot）**：8×8 格。和中心小鎮重疊的是公共土地（不能認領）；其餘荒地可認領（50 金幣、每人最多 4 塊、每塊最多授權 4 人）。
- **圖層**：每格最多一個 `floor`（地板、橋）＋一個 `main`（牆、門、家具、整棟建築）。

### 資料結構（Town DO SQLite）

```
objs  (id, d 素材id, x, y, r 左右翻轉, ow 放的人, n 自訂名稱, dt 功能設定 JSON, pd 付了多少 JSON, at)
tiles (x, y, t 地形編號, ow, at)                       -- 只存覆寫
lots  (lx, ly, ow 地主, co 授權名單 JSON, n 名稱, use 用途, at)
log   (id, at, who, op, ev 世界事件 JSON, inv 反向動作 JSON, undone)   -- 每個成功動作；復原、稽核、之後的快照都靠它
pos   (id, x, y, d, at)                                 -- 玩家最後位置
```
Players DO 多了 `ledger (player, at, why, delta)`：每一筆建造扣款／退款。

### 世界事件（前後端共用 `store.apply(ev)`）

| 事件 | 意思 |
|---|---|
| `{e:'o+', o}` | 新增／覆蓋物件 |
| `{e:'o~', id, x?, y?, r?, n?, dt?}` | 改物件 |
| `{e:'o-', id}` | 刪物件 |
| `{e:'t', x, y, t}` | 地形覆寫（`t:null` 回原始） |
| `{e:'l', lx, ly, l}` | 土地（`l:null` 放棄） |

伺服器每次成功的動作都把事件廣播 `{t:'w', ev:[…], by}`；客戶端用同一個 `apply` 更新。之後的 NPC、管理工具、離線模擬，**只要產生同樣的事件**就能跟玩家共用整套顯示與儲存。

### 建造動作（客戶端送 `{t:'op', q, op, …}`）

`place {d,x,y,r}`、`move {id,x,y}`、`rot {id}`、`del {id}`、`set {id,n?,dt?}`、`paint {k,c:[[x,y]…≤32]}`、`claim {lx,ly}`、`unclaim {lx,ly}`、`lot {lx,ly,n?,use?,add?,rm?}`、`undo {}`。
回應 `{t:'ok', q, wal?, id?, undid?}` 或 `{t:'err', q, e}`；`e` 的中文說明在 `WR.ERR`。

伺服器流程（`relay-worker/town.js`）：`plan()` 用 `rules.js` 驗證 → 算出事件＋費用＋反向動作 → `Players /internal/pay` 在同一個交易裡檢查餘額扣款 → 寫 SQLite＋紀錄 → 廣播。動作一次只處理一個（佇列），驗證到寫入之間不會被插隊；寫入失敗會重讀狀態並退款。

### 防刷規則

- 放置付 `cost`；5 分鐘內拆或復原全額退，之後自己拆退一半（無條件捨去）→ 拆了再蓋不會變多錢。
- 退款永遠退給放的人；被地主拆掉也一樣。
- 每人最多 800 個物件、每秒最多 8 個動作、每次鋪地最多 32 格。
- 公共土地只能放 `pub:true` 的物件、馬路上不能放、出生點周圍 1 格不能放、小鎮建築與門口不能蓋。

## 3. 新增素材（不用改程式）

1. 走 `tools/artkit`（**流程、規格、生成器、驗證全部見 `docs/art-pipeline.md`**）：寫需求單 → gen → post → check → register。AI 圖不經驗證不准登錄。
2. register 會把圖放到 `art/world/<包>/` 並寫進 assets.json；也可以手動編，欄位如下。
3. `art/world/assets.json` 的一個 item：

```json
{ "id": "lantern", "name": "燈籠", "cat": "fac", "img": "art/world/build2/lantern.png",
  "w": 1, "h": 1, "layer": "main", "solid": true, "pub": true,
  "cost": { "coins": 12 }, "fn": [{ "type": "light", "on": true }] }
```

| 欄位 | 說明 |
|---|---|
| `id` | 小寫英數底線，全表唯一；**上線後不要改**（存檔用它） |
| `cat` | `assets.json` 的 `cats` 之一（建造面板分頁） |
| `img` | `art/…/*.png`；`main` 層底部置中貼齊占地下緣，可高出占地；`floor` 層必須剛好 `w*32 × h*32` |
| `w`,`h` | 占地格數 1–8 |
| `layer` | `main`（預設）或 `floor` |
| `solid` | 擋不擋路（`main` 預設擋、`floor` 預設不擋） |
| `pub` | 公共土地也能放 |
| `on` | 只能放在哪些地形（`WR.PAINT` 的 key，例：橋 `["water"]`） |
| `bridge` | 地板層蓋在水上可以走 |
| `cost` | `coins/wood/stone/brick` |
| `fn` | 功能元件陣列，`type` 必須是 `WR.FN` 有的；可帶預設值（例：`{"type":"portal","to":"kart"}`） |
| `off` | `true` 停用：不能再放，已放的保留 |
| `glow` | 燈光半徑（格，預設 2.4） |

4. 跑 `node --test test/town.test.js`（會檢查欄位、圖檔存在、尺寸）。
5. 升版號發布（index.html 的 `?v=` 和 `<base>`），**worker 也要重新部署**（它 import 同一份 assets.json；伺服器不認得的素材不能放）。

## 4. 新增功能元件型別（要改程式，兩處）

1. `js/world/rules.js` 的 `FN`：加型別、版本、可設定欄位格式（`'s40'` 最多 40 字、`'b'` 是非、陣列＝選項）。
2. `js/town.js` 的 `ACTIVE` 和 `useObj()`：加互動處理器（玩家按 E 時做什麼）。要改伺服器狀態的功能一律走 `op()`，不要在客戶端自己改。

既有物件的設定在 `dt`，用 `WR.cleanData(def, dt)` 過濾；改了欄位格式要往後相容（版本 `v` 加一，舊資料讀得進來）。

## 5. 新增 NPC（第三批會做的事，先寫好約定）

- NPC 是一份設定（個性、住處、工作、作息、目標、記憶、關係），放在 `art/world/npcs.json`（之後建立），由 Town DO 的 alarm 低頻推進（例：每 5 分鐘一步）。
- NPC 只能透過跟玩家**同一組 op**改世界（`plan()` 驗證、要有土地權限、要付錢），身分用 `npc:<id>`；小米是管理員，但同樣不能動私人土地。
- AI 只負責對話與「提案」，輸出必須是白名單 op；要有每日預算、次數上限、冷卻、失敗停用；AI 掛了規則引擎照跑。**不自動啟用付費 API**。

## 6. 尚未完成（之後的批次）

- 第 2 批：背包倉庫（`storage` 功能）、採集加工製作、交易贈送委託、玩家商店（`shop` 功能）、公共募資、藍圖複製分享、玩家任務。
- 第 3 批：NPC 引擎、離線世界演化（DO alarm）、AI 對話接口。
- 第 4 批：提案投票（公共土地地形、公共建設）、封鎖檢舉、管理員工具（素材啟用停用、修復、回溯）、快照備份還原、效能（物件很多時的 chunk 訂閱廣播）。
- 室內與多樓層、屋頂、高度地形、旋轉四方向素材：還沒做；目前「翻轉」是左右鏡像。

## 7. 彰化地圖與擴充到台灣其他地區（第四批，1213d 起）

**權威來源**：`js/world/rules.js`（前後端共用）。地圖畫法在 `js/world/map.js`（只有客戶端）。

- 座標：1 格 ≈ 140 公尺（示意比例，南北有拉長）。星鴻辦公室（中心小鎮）在 (0,0)–(47,35)，出生點 (24.5, 28.5)。
- `WORLD = {x0:-240, y0:-104, x1:224, y1:264}`：整個彰化。`OLD = {x0:-64, y0:-48, x1:112, y1:96}`：第一～三批的世界＝**建地區**，只有這裡能認領土地（`lotInside`），地形雜訊完全照舊（只多了道路格）。
- 邊界：`northY(x)` 大肚溪、`southY(x)` 濁水溪、`coastX(y)` 海岸線（`COAST` 折線）、`hillX(y)` 八卦山山腳、`ridgeX(y)` 稜線。`locked(x,y)`＝過了大肚溪、濁水溪、稜線（未開放，`solid` 擋住，畫面蓋霧＋「未開放」字）。海 `T.sea` 是實心。
- 地形編號：`js/town-map.js` 的 `T`，13 起是彰化用的新格（沙 13、海 14／15 動畫、水田 16、丘陵 17、岩地 18、河床 19），由 `tools/artkit/tiles2.py` 從前 13 格重新上色產生（保留同一套像素筆觸）。水、海的下一格固定是動畫第二格。
- 地形算法：`base0(x,y)` → 以 16×16 chunk 為單位快取在 `TCACHE`（一格 1 byte，第 7 位元＝未開放）；`baseTile`／`locked` 只讀快取。
- 鄉鎮 `PLACES`（村落廣場＝安全區 `VSAFE` 9 格，不生怪、不長採集點）、地名 `LABELS`、道路 `ROADS_V`／`ROADS_H`（寬 2 格泥土路，從河岸到河岸、海岸到稜線）。
- 區域 `zoneAt(x,y)`：`town`、`safe`、`road`、`build`、`wild`、`locked`；中文名 `ZONES`。
- 生態 `biome()`：河床＝岩地、八卦山＝森林／岩地、海邊 20 格＝草原，其他照雜訊。採集點可長在 `NODE_T`（草、丘陵、岩地、河床），怪物不生在水田、廣場、泥土路。

**客戶端地圖（js/world/map.js）**
- 迷霧：玩家附近 3×3 chunk 標為探索過，存 `localStorage['qsj.fog.changhua']`（位元組 base64，約 90 bytes），3 秒存一次、離開時存。
- 底圖：1 格 1 像素的 canvas，每張最多算 2 個 chunk（先算玩家附近），打開世界地圖時一次補完。
- 小地圖 `#townMini`：右上，80×80 格（窄螢幕 64）、0.2 秒重畫一次；點一下或按 M 開世界地圖 `#townMap`（彰化／台灣兩頁，Esc 關）。
- 台灣頁：`TAIWAN` 外框、`REGIONS` 18 個縣市（只有彰化 `open`），點未開放縣市顯示「還沒開放」。

**開放下一個縣市的步驟（例：台中）**
1. 一個縣市＝一個世界＝一個 Town DO 名稱（現在是 `idFromName('main')`；之後用 `idFromName('taichung')`），資料互不影響、伺服器負載分開。
2. 把 rules.js 的地理（`WORLD`、`OLD`、`COAST`、`HILL`、`northY`…、`PLACES`、`ROADS_*`）抽成一個 `REGION` 物件，依連線時帶的地區 id 選；彰化的值就是現在這些常數。
3. 世界地圖台灣頁把那個縣市 `open: 1`，點下去走「換世界」流程（斷線 → 用新地區 id 重新連線 → 出生在那個縣市的出生點）。
4. 迷霧 key 用 `qsj.fog.<地區 id>`。邊界河流（例如大肚溪）兩邊各自一份，過河＝換世界。
5. 測試：複製 `test/town.test.js`「彰化地圖」那一段，換成新縣市的邊界檢查。
## 8. 效能與分包（第五批，1213e 起）

- **首頁不碰星鴻物語**：首頁只載 `style.css`（小鎮樣式已拆到 `css/town.css`，用 `tools/split-town-css.js` 拆，`url()` 會自動補 `../`）；`index.html` 裡小米頭像 `<img>` 不帶 `src`（第一次對話才由 town.js 設），首頁零個 `art/town`、`art/world` 請求。新的小鎮樣式**直接寫在 `css/town.css`**，不要再加回 `style.css`。
- **分包載入**：點進物語才載入 css/town.css、素材登錄表、中心小鎮、物品與區塊助手。接著依序準備共用規則及小鎮，最後平行載入建造、玩法與地圖。成功資源重用，失敗資源重新請求，所有依賴就緒才可開啟。一個連線每包最多索取 16 區塊，逾時 4 秒補漏，重新連線重新索取。
- **圖片**：`tools/artkit/pngpal.py` 把 ≤256 色的像素圖無損轉成調色盤 PNG（逐像素比對），`art/town`＋`art/world` 合計 688KB → 532KB。產圖腳本輸出後要再跑一次。`chars1.png`（468 色）、`xiaomi.png` 顏色太多維持原樣。道具／採集點／怪物本來就是圖集（items、nodes、mobs.png 各一張）。
- **地圖畫布**：地面以 16×16 chunk 畫成離屏畫布快取，上限 `GR_MAX` 48 塊，超過就重用離鏡頭最遠的那塊（世界變大不會一直吃記憶體）。地形本身以 chunk 快取在 `TCACHE`（前後端都只算走過的地方）。小地圖先畫玩家附近的底圖，展開彰化地圖才補遠景，與多人建物載入分開。以世界邊界向外取整得到 29×24 個區塊，沿用 1213d 地形座標。探索紀錄升級為 qsj.fog.changhua.v2，保留舊檔。
- **距離啟用**：怪物只在玩家 16 格內生出來（`ACT`）、22 格外刪掉（`DROP`）；11 格外（畫面外）閒晃的怪物每 0.25 秒才算一次，在追人的每張算。小地圖 0.2 秒畫一次、迷霧 3 秒存一次、提示文字變了才寫 DOM。
- **模擬與畫面分離**（`js/town.js`）：`step` = `tick`（模擬）＋ `draw`（畫面）。分頁在背景時 rAF 停止，改由 `setInterval` 每秒跑一次 `tick(now, true)`：不畫、不移動、怪物停住（不會趁你不在打你），回血與採集繼續計時，切背景時儲存迷霧；切回來 dt 上限 0.1 秒，不會一次補一大段。
- **快取**：`sw.js` 不預載任何星鴻物語檔案；正式站分包帶 `?v=版號` 或 jsDelivr `@版號`，換版時新 SW 只刪舊版號檔案，不會新舊混用。版號一律改 `index.html`（含 `<base>` 的 `@版號`），`meta.js` 從自己的 `?v=` 取版號給分包用。
- **音效**：星鴻物語目前沒有音效檔；之後加音效請放 `art/world/sfx/`，在 `play.js` 第一次用到時才 `new Audio()`，不要放進首頁。