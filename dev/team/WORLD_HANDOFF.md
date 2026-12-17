# 星鴻物語交接紀錄

## 2026-12-17 角色圖按需下載 BRAWL-20261217-070 / 071（1217a）

- 首頁只載各角色待機、揮手、笑臉＋預設地圖（lab 首頁 56 個請求約 3.0 MB，原本約 6.9 MB、250 個以上）。整組對戰動作、表情、必殺借用圖、必殺動畫由 `Q.charArt(c)` 在選角／大廳背景下載，開打 `afterArt` 只等上場角色（選「？」才全等，魔王戰多等凱哥）。
- 新增 CI：首頁角色圖預算 768 KB（目前約 674 KB），且 `Q.artReady` 不能載整組動作或表情。
- verifier PASS；未修 minor：加入房間的客戶端魔王戰不預載凱哥、圖片下載失敗要重新整理才重試、爆爆樂／卡丁車選角也預載整組。
- 回復點 f1710d9（1216f），Worker 未改。

## 2026-12-17 效能護欄 BRAWL-20261217-068 / 069（`1216f`）

接續 `f07c804`（`1216d`），合入 `team/core` `fa386be`，回復點保留 `f07c804`；Worker 未變動。

- **CI 效能預算**：[test/perf-budget.test.js](../../test/perf-budget.test.js) 擋下列情況。
  - 首頁同步載入超過 1450 KB（現約 1320 KB）。
  - 首頁載入小鎮、peerjs、QR code。
  - 進小鎮超過 640 KB（現約 512 KB）。
  - 小鎮單張圖超過 384 KB，或 `art/town`＋`art/world` 合計超過 2 MB。
  - repo 收進美術原始檔，或有單檔超過 10 MB。
  - 居民每幀平均超過 0.5 ms。
  - 規則寫在 GUIDE「效能預算與美術交件」。
- **按需下載**：`vendor/peerjs`（只在中繼連不上改直連時才用）、`vendor/qrcode`（開房才用）改成 `Q.vendor()` 按需下載，首頁少 146 KB。
- **閒置預載小鎮**：已解鎖的玩家停在標題畫面閒置 5 秒以上，用低優先 `fetch` 預先抓 `TOWN_STAGES` 的檔案（不用 `<link rel=prefetch>`：失敗會觸發 index.html 的 CDN 退場重載），失敗就忽略。只下載不執行；省流量模式、對戰中不做。
- **`TOWN_STAGES`**：進小鎮的檔案改成 `meta.js` 裡唯一一份清單，載入、預載、預算測試共用。
- 獨立審查：Claude `verifier` PASS 附 1 major（預載失敗觸發整頁重載），改用 fetch 修正；`1216e` 未發布。
- 已確認原本就有的：地面只畫看得到的區塊（最多留 48 塊畫布）、建築與物件只畫畫面內的、世界資料按畫面跟伺服器要、離開小鎮後畫面迴圈與連線全停。
## 2026-12-16 小鎮統一時鐘與天氣、居民避雨與週末活動 BRAWL-20261216-065 / 066（`1216d`）

接續 `62e094c`（`1216b`），合入 `team/life` `4955d9b`、`013c039`（`BRAWL-20261216-065-town-env-events.md`），回復點保留 `62e094c`；Worker 未變動。

- **時間與天氣只有一個來源**：[town-life.js](../../js/world/life/town-life.js) 新增 `Q.LIFE.env(ms, { hour, weather })`，[town.js](../../js/town.js) `draw()` 的晝夜光影與天氣改用它。
  - 時間改為台灣時間＋伺服器時間，原本是裝置本地時間。
  - 天氣序列與舊公式逐格一致。
  - 所有玩家看到同一個白天黑夜，跟居民作息一致。
  - `Q.townHour`／`Q.townWeather` 覆寫照常。
- **居民避雨**：露天（點心攤前、噴水池、長椅）的居民在下雨時走去自己的躲雨處，雨停走回去。
- **週末活動（自願）**：
  - 週六 19–22 廣場夜市。
  - 週日 8–11 廟口下棋，可猜勝負，一天一次。
  - 居民生日傍晚慶生。
  - 在場就算參加，每場一次，好感 +10。
  - 總部委託板列出本週活動。
- **對話**：依天氣、季節、正在做的事換台詞。
- **獨立審查**：Claude `verifier`（Codex 額度用完）第 1 輪 PASS 附 2 major（散場原地消失、連續活動瞬移），`013c039` 修正後第 2 輪 PASS。`1216c` 未發布，最後一筆提交才升版，CI 版本檢查才會過。
## 2026-12-16 小鎮居民作息、好感、自願委託與建築玩法 BRAWL-20261216-063 / 064（`1216a`→`1216b`）

接續 `69455f3`（`1215zh`），合入 `team/life` `e7b32c3`、`fd32fc5`、`c197152`（`BRAWL-20261216-063-npc-daily-life.md`），回復點保留 `69455f3`；Worker 未變動。`1216a`（`7c357c1`）的最後一筆提交改了 js 沒換 `?v=`，CI 版本檢查不過，另以 `1216b` 升版提交補齊，內容相同。

- **居民系統接進正式小鎮**：[meta.js](../../js/meta.js) 進小鎮時才按需載入 `js/world/life/` 的 residents、town-life、town-life-view 與 css，首頁 0 請求。[town.js](../../js/town.js) 原本固定的小米換成 6 位居民（依伺服器時間決定位置，所有玩家看到一樣）；小米保留研究工作室、小鎮怎麼玩、彰化地圖三個選項與頭像；外出採集（伺服器重播）中的居民不在小鎮重複出現。
- **建築門口選單**：總部（委託板）、榮譽殿堂（人物誌）、紀念館（展品登錄）、土地公廟（籤詩、講古）、電玩遊樂場（反應力挑戰）、建材商店（阿林情報）、四戶住宅（敲門拜訪）先問要做什麼，再選「進去逛逛」；小米工作室照舊直接進。點心攤可互動。
- **共用經濟不在客戶端發東西**：送禮、點餐沒有 `Q.lifeApi` 時顯示「要等伺服器」；介面與收據規則見 [npc-daily-life.md](../../docs/life/npc-daily-life.md)「客戶端 api 介面」，伺服器需求 R1–R5 待 Codex 整合。
- **獨立審查**：Codex `gpt-5.6-terra` 唯讀審查 `c32c895` PASS 附 4 major／3 minor，由 `e7b32c3` 修正。Codex 額度用完後改由 Claude `verifier`（未參與實作、唯讀）審查整合差異：FAIL 1 blocker（存檔鍵在登入 id 到手前鎖死，重新整理會清空進度）。由 `c197152` 修正並加測試（修正前會失敗），lab 重新整理實測進度保留。
## 2026-12-15 四層地圖生成器與動態視覺精靈圖集 BRAWL-20261215-061 / 062（`1215zh`）

接續 `dcd0926`（`1215zg`），合入 `team/art` `8c75d7e`（`BRAWL-20261215-061-world-gen-atlas.md`），回復點保留 `dcd0926` 與 Worker `5b122939-a25e-465d-b63b-5d587e3dd07e`。

- **四層地圖生成器與台灣多區擴張架構**：新增 [mapgen.js](../../js/world/mapgen.js)（無 DOM 依賴）、[taiwan-region-architecture.md](../../docs/world-art/taiwan-region-architecture.md) 與 [mapgen.test.js](../../test/mapgen.test.js)，依 `LANDMARK_POLICY.md` 實作 `geo → nature → protected → mods` 四層決定性合成、16×16 `chunk` 按需合成與雜湊快取、區域三態迷霧分離（`locked`/`unexplored`/`explored`），並登錄彰化與南台中／西南投／北雲林 3 處預備擴張區（全數通過 `auditRegion` 與 `validateRegionExpansion` 預檢，不覆寫既有 `OLD` 建地與地標保護格）。
- **統一動態視覺解析與執行期有界精靈圖集**：[art.js](../../js/world/art.js) 在 100% 維持 v1（17 組）與 059（37 組）相容前提下，新增 `resolveVisual(entity)`（靜態白名單／7 類模組／4 類世界事件徽章 `market`/`trail`/`harvest`/`festival`，拒收外部 URL）、`drawVisual()` 與 `createAtlas()` 有界精靈圖集快取（預設 `256×256`＝64 槽位、內容雜湊去重與 LRU 槽位淘汰；離線 Chrome 實裝 41/64 槽位、0 外部請求，證據 `team/art/061-preview.png`）。
- **獨立審查**：唯讀審查員 `f11cbdaf-d195-4129-bb91-30793adcffe7` 核對 `dcd0926..8c75d7e` 回報 `PASS`（0 P0/P1，0 觸及核心經濟／NPC／DB／權限規則與首頁載入）。

## 2026-12-15 地標官方分層與可組合像素庫擴充 BRAWL-20261215-059 / 060（`1215zg`）

接續 `8dbb2dd`（`1215zf`），合入 `team/art` `db2f9a4`（`BRAWL-20261215-059-world-art-geo.md`），回復點保留 `8dbb2dd` 與 Worker `2cc950f9-1439-49a4-ad9f-e5b336fd62fb`。

- **真實地理與地標保護**：新增 [changhua-landmarks-audit.md](../../docs/world-art/changhua-landmarks-audit.md) 逐筆查核彰化 112 處地標（`103 geographic` / `9 fiction` / `0 unverified`，既有座標 SHA-256 `be764c4796...` 不變）；`Q.LANDMARKS.conflicts(W, opts)` 強化同層物件互撞與出生點阻塞偵測，新增只讀 `auditRegion(spec, W)`、`byId(id)`、`stats()`。
- **可組合像素美術與快取**：[art.js](../../js/world/art.js) 在 100% 維持 v1 預設 17 組種子與像素相容的前提下，擴充至 7 類 20 底座 37 組台灣在地模組變體；新增 LRU 256 筆有界掃描線快取、`fingerprint()` 雜湊去重、`catalog()` 目錄與 `validate()`／`validateAll()` 自動一致性檢核（1,480 影格 0 錯誤，離線 Chrome 0 外部請求，證據 `team/art/059-preview.png`）。
- **獨立審查**：唯讀審查員 `1face44f-e5d5-409e-b239-daad251514f7` 核對 `8dbb2dd..db2f9a4` 回報 `PASS`（0 P0/P1，0 觸及核心經濟／NPC／DB／權限規則與首頁載入）。

## 2026-12-15 居民外出與回放 BRAWL-20261215-058

接續 e24f583，整合席依 [憲章](../../docs/WORLD_CHARTER.md)、[共用契約](../../docs/CONTENT_SCHEMA.md) 與 GUIDE 執行，僅推 team/integration，main 3c2c9ab 不變。未部署。新任務請重新取得租約。

- 40972e7 由 Town 在完成採集後附上實際尋路方向。158f78b 在附近地圖與研究室顯示採集動畫。c1efa7b 加入材料從地面到手上的過程與小螢幕採石驗證。Antigravity 於 158f78b 靜態交審未見 P0，指出時間同步及短畫面問題。a1e1783 使用研究時鐘、單調時間備援，保留播放中的畫布及更新按鈕，補齊錯誤顯示與深度排序，完成雙端複測。較舊瀏覽器若不支援 Canvas filter，僅用姓名區分制服。
- 從「研究工作室 → 小米交換 → 採集回放」查看本次連線收到的最近一次各居民採集。沒有採集時隱藏按鈕。畫面可關閉，重連清除。這是短動畫，地圖資源與收據仍於採集當下生效。小米原本的小鎮服務照常運作。三名居民使用同一組助手四方向走路圖，依色彩與名稱識別。尚無獨立人物圖集或全日連續作息動畫。
- Core 維護 supply.js 路線；Life 與 Art 共用 forage.js、field.js，禁止另設客戶端結算。舊版忽略 walk。回復可先停用客戶端回放、再回退路線欄位，保留 057 採單與原有玩家資料。
- 本機 Node 133/133、API 13/13、Town 15/15。81 班 52 交易、59 次採集。2,048 配方同步 8,763 B，p50 1.05 ms、p95 2.18 ms。8 人 17 操作、7 人接收，最大 2,317 B，中位 165 ms、最慢 189 ms（含測試等待 130 ms）。
- 在兩套全新隔離資料分別執行 node dev/team/world-smoke.cjs --supply 和 --stone。手機 844×390、667×320 與 1280×720 桌面實際觀察小米採集，兩端路線相同、背包不因動畫改變、回程及關閉、重整和成品使用通過，首頁物語請求 0。地圖驗收在觀察端用測試鏡頭觀察真實事件，並刻意讓交通時鐘快五分鐘，未改人物座標。最終用採石檢查同步時保留原畫布，往返 17、20、19 ms。三居民木石動作的其餘組合用自動測試覆蓋。未實測 LINE 真機與雲端用量，未啟用外部模型。
- 隔離證據在本機測試根目錄 team/integration/forage-*.png、world058-final/snapshot-165731（兩庫 integrity_check 均為 ok），不可作正式備份。

## 2026-12-15 居民補料與復工 BRAWL-20261215-057

本輪在 team/integration 接續 207c312，沒有其他席位待整合，正式 main 仍為 3c2c9ab，未部署。後續先讀 [世界憲章](../../docs/WORLD_CHARTER.md)、[共用契約](../../docs/CONTENT_SCHEMA.md)、其餘世界文件和 GUIDE，依 task 取得新租約。以下舊紀錄僅供追溯。

- a3eb3ce 定契約，e91720e 接入 Town、Players、研究室與 CI，2a89cd7 修復休眠後移動、交付重試、單筆收據隔離及模組依賴，78bd488 修復地圖改版後失效舊單並補停用與復工測試。該版公車錯站連發實測曾失敗一次。重現舊版休眠後無效移動會觸發居民查詢，af38b35 改成有效移動才喚醒，保留 40 ms 限流與原測試。9539f44 限制同時只能有一次背景班次查詢，失敗後等一分鐘再試。
- 玩家可試作高木材成本的採集工具，從研究工作室「小米交換」查看居民補料。玩家與三名居民共用木石再生點。地圖按可達路徑結算，沒有逐步行走動畫。15 分鐘一班，只在同步或移動喚醒，離線最多補四班製作，不補採。無新外部 AI、輪詢或付費服務。
- Core 維護 relay-worker/supply.js 內部契約與兩庫交易。Life 讀取已公開的 events，不接觸 ticket 與庫存。Art 延用現有像素素材。停用導演時保留待交單，恢復後同單只結清一次，地圖失效時兩端驗證作廢並記錄。回復先停派單、備份兩庫及核對未結清單，依 GUIDE 以相容版本回退，勿清空收據或覆寫現有資產。
- Antigravity 唯讀交審紀錄存本機測試根目錄 team/integration/antigravity-{e91720e,2a89cd7,78bd488,af38b35,9539f44}.txt。最後差異複查未見 P0、P1、P2。
- 9539f44 本機 Node 測試 131/131，81 班有 52 次交易及 59 次採集，木石收支吻合。2,048 配方同步 8,763 B，p50 2.02 ms、p95 3.63 ms。研究室 4 尺寸各 4 頁。API 13/13、Town 15/15。八人同時連線 17 次操作，廣播到其餘 7 人，最大同步 2,316 B，p50 191 ms、最慢 233 ms，含測試等待 130 ms。原公車測試最後兩版都通過。雙端重整測得 13、20、17 ms，首頁物語請求 0。
- 78bd488 隔離新世界執行 node dev/team/world-smoke.cjs --supply --restart，待 RESTART_READY 時關閉 lab、備份、用原資料目錄重開，READY 後按 Enter。兩帳號同步看見小米帶回木材，製作前木 5 石 5，消耗後木 0 石 4，未因居民採集改變。重啟後可用原成品，同步往返 50、28、53 ms，首頁物語請求 0，兩端外觀一致。證據位於 team/integration/supply-{mobile,desktop}.png、world057-78bd488/snapshot-145508 及 snapshot-145746。已核對重啟前後同張採集收據及一次入帳。最終版本另存 world057-9539f44/snapshot-150632，兩庫完整性檢查通過。這些是隔離測試資料，不可替代正式備份。
- 未驗正式 Cloudflare 休眠行為、長期用量或 LINE 真機。實測為本機 Wrangler、SQLite 與 Chromium 觸控模擬。正式發布須另外依 GUIDE 辦理。

## 2026-12-15 零額外支出整合

本節接續 5648c6f。第一輪紀錄僅供追溯。未改 main 或部署。下一位先讀 [憲章](../../docs/WORLD_CHARTER.md)、[治理](../../docs/AI_GOVERNANCE.md)、[契約](../../docs/CONTENT_SCHEMA.md) 和其餘規章，再依 GUIDE 取得相應席位。禁止接用舊憑證或租約。

|席位|工作與版本|本輪所有權|
|---|---|---|
|053 整合|7da7ba8、d6e1c2a、b9a53ad、5efccb9、7219fef|共用契約、Provider、Players、Town、客戶端、CI、審查與驗收|
|054 Core|1677d53|研究驗證、資料索引、配方分頁、容量防護及舊資料相容|
|055 Life|54384e0、0b723ec|工作室與多居民離線結算|
|056 Art|c71d110|[模組化像素外觀](../../docs/WORLD_ART.md)、七類部件及開發用佇列|

Antigravity 獨立審查 b9a53ad 後，修正樹木單獨導引、重疊及配方游標前移。同步修正重複定義、同人霸佔佇列、工作室關閉時重抓、導演停用與首頁載入測試。複核 b9a53ad..7219fef 無阻斷。兩份報告存於測試根目錄 team/integration/antigravity-{b9a53ad,7219fef}.txt。

### 驗收與解讀

- 帳戶確認無訂閱，直接呼叫清單內的 Llama 3.3 70B FP8 Fast，沒有指定付費 Gateway。人工 QA 透過隔離的 Players 與實際 Workers AI REST 回應驗證一次，非正式綁定。1,297 ms、輸入 143、輸出 28 tokens。依 [官方單價](https://developers.cloudflare.com/workers-ai/platform/pricing/) 換算約 9.55 Neurons，非帳務報表。模型以繁中問題產出合法 JSON 3 木、3 石、visit、trail。鹿港潮汐鏡可用 120 秒。材料分配合法但沒有最大化尋訪時間，不能由單筆推論繁中對話品質。遊戲預設規則，正式環境未配置模型。Gemini 未驗免費專案，關閉。
- SQLite 後端驗收涵蓋玩家登錄、製作、消耗、另一帳戶同步、居民依玩家配方製作及交易、逾時、無效輸出、停用、餘額不足、50 次失敗仍鎖額與跨 UTC 日重開。離線兩小時由時鐘前推測試，喚醒時回補四班。未啟用背景輪詢。規則服在沒有任何模型時仍通過建設、合成及交易測試。
- Node 116/116。本機 SQLite 2,048 筆定義的快照 8,763 bytes，60 次 p50 1.53 ms、p95 1.79 ms。選配的 Qwen2.5-0.5B-Instruct 另跑 8/8 含七個重疊測例，CUDA 批次選擇預熱後 281 ms，含啟動測例 44.85 秒。木材 3、石材 1、visit、market，成功經過同一 Players 製作、消耗、轉手、四班結算。另測五木超過小米庫存時不得憑空出貨。本機模型只在隔離工具呼叫，模型、權重與認證均未入庫。
- API 13 項，小鎮 15 項。八條實際本機 WebSocket 送出 17 個命令，七人收到新配方，沒有私人實例。同步回應最大 3,265 bytes，中位 165 ms、最大 184 ms，包含測試端固定等待 130 ms。此為本機樣本，非雲端容量上限。
- Chrome 工作室 390、667、844、1280 寬。手機模擬與桌機同服，做成品後重啟 Worker，原帳戶重連使用。預覽、旁觀、重載成品像素一致，木石 5/5 變 4/3，使用後同步 18、12、18 ms。首頁物語 JS 請求 0。靜態測試另鎖首頁與 SW。正式 LINE、iOS、Android 和外網延遲未驗。
- 隔離目錄 world053-final/snapshot-100155 以 SQLite backup 複製。Players 229,376 bytes，109 個測試帳戶、7 配方、24 歷史、16 收據。Town 77,824 bytes，8 物件、4 土地。兩份 integrity_check 都為 ok。這是整批本機樣本，非正式世界用量。只驗本機副本，禁止回寫正式資料。
- 回復先停用模型設定，再沿用團隊 revert 制度。保留 lab_index、world_ai、實例與帳本。舊版讀不到新成分或大目錄，避免直接用舊程式寫新庫。正式回復前先離線備份，驗相容讀取再切換，禁止把測試庫當正式快照。
- 後續仍需實測上線前的雲端 CPU、日用量及限額、免費資格異動與網路壓力。持續產業需要可稽核的補料機制。其他六類外觀是零件庫，沒有新增六套遊戲系統。

## 第一輪整合交接（歷史紀錄）

本輪只交付 team/integration。程式碼、三方租約、任務狀態依 [GUIDE](GUIDE.md) 和 team.py status 查詢。修改或審查前先讀[世界憲章與細則](../../docs/WORLD_CHARTER.md)。不要直接沿用上一位的 session。整合席是唯一共同契約與發布窗口。

## 版本與工作邊界

|工作|任務及基線|介面與檔案責任|交付及再驗|
|---|---|---|---|
|整合|050，正式基線 3c2c9ab，共用契約 6625949|docs、契約、meta、town、play、入口、CI、測試|整合 828ffb4，安全修正 44c0de9、a872cc1，未發布|
|生活|041，3d9090d|js/world/life、test/life|三時段需求、玩家介面、交換。先合入 schedule，供 Players 使用|
|地理|052，058bdff|landmarks、geography、rules、test/landmark|112 處、479 格、290 塊舊可認領地，無重疊。新增地區前跑離線預檢|
|核心|051，5585383|relay-worker/research、worker、test/research|以人物實際庫存扣款，驗重送、多人、交換、停用、版本、資源與復原。依賴 Life 作息|

下一輪從最新整合 SHA 按任務快轉，勿從單獨的 051 啟動 Worker。原始核心分支沒有 Life 作息。先完成主控審核的共用契約才可改動依賴端。

## 實際進入方式

保留劇情解鎖條件。進星鴻物語，點背包與研究，或找小米交談。命名並選用途和預算，先預覽，確認後登錄。其他人看到配方可自己製作。成品頁使用後回到地圖，畫面上方出現方向、距離和剩餘秒數。尋材避開已採完及需要特定工具的採集點。方向是直線方位，不提供自動導航。持有和使用由 Players 決定，其他模式不接收生成物品。

## 重跑

1. Node 24 執行 `node --test test/{sim,pop,achv,town,landmark,research,world-contract}.test.js test/life/*.test.js`。PowerShell 需逐項展開大括號。
2. 依 GUIDE 啟動本機隔離環境。依序使用 `python -X utf8 dev/team/lab.py api`、`python -X utf8 dev/team/lab.py town`。需要獨立無其他玩家的測試世界。
3. 執行 `node dev/team/world-smoke.cjs --restart`。收到 RESTART_READY 時用原終端停止 lab，沿用相同資料目錄啟動，等 READY 後回測試端按 Enter。無參數版測重載。只用本機合成帳號，不退回正式網址。瀏覽器測試用本機已安裝的 Chrome 和測試區 Playwright。
4. 停服後將 Town 和 Players 各用 SQLite 一致備份複製至獨立目錄，還原於隔離副本，檢驗 integrity_check 與來源資料表逐列一致。執行 `node dev/team/landmark-check.cjs <Town副本>`。不得把含帳號或私有存檔的檔案放進 Git。
5. 保留舊前端與 Worker 成對版本。若有異常先停新提案、停止居民生成，保留所有新增表、交易紀錄和角色進度。從隔離副本驗證相容回復，按 GUIDE 建立審查過的還原提交。正式發布另依主控授權與備份預檢處理。

## 2026-12-15 驗收紀錄

- 44c0de9 本機 93 項 Node 測試、13 項 API、14 項小鎮 WebSocket 測試通過。實際兩個 Chrome 工作階段在 844×390、1280×720 完成預覽、同步、扣料、使用和重進。另用 667×320、390×844 做介面模擬。並未代替實機 LINE 驗收。
- 第一輪樣本從木 5 石 5 到木 4 石 3。停止並重啟本機 Worker、重載後仍持有，使用後尋材 50 秒、尋訪 70 秒。第二輪三次回應時間 20、13、16 ms。進入物語前沒有 js/world 請求。64 定義的 SQLite 測試快照 19,939 B，60 次同步 p50 2.99 ms、p95 9.87 ms，非正式站負載數據。
- 本機測試根目錄 team/integration 內 research-mobile.png、research-desktop.png、research-field.png 為實際操作截圖。world050-check/verified-20261215-004319 為兩庫的隔離備份。正式存檔未讀取，未變更正式 Worker、資料或 Git main。

## 交叉審查與修正

Antigravity Gemini 4 Neon High 在唯讀模式審查 44c0de9，另核對 3386be7..a872cc1，兩輪均無整合阻擋。審查紀錄保留在本機測試根目錄 team/integration/antigravity-44c0de9.txt 與 antigravity-a872cc1.txt。已改為只交易可用庫存，停用原物不消失，復用時依製作順序排隊。離線快照拒絕非空 WAL。重送有個別提示，收到餘額訊息會刷新工作室。

a872cc1（1214wd）補測至 95/95。再次測得 19,939 B、p50 2.34 ms、p95 3.20 ms。全新隔離環境 API 13/13，雙人 Chrome 同步三次 12、16、19 ms。正式環境仍需確認離線快照確實來自當前世界、正式併發時 Town 共用操作佇列的延遲、LINE 真機操作及正式部署順序。地圖預檢只驗地標與保護地形衝突，日後更改素材足跡或實心地形須擴充物件互撞與玩家出生位置驗證。

## 下一批依賴與通過條件

- Core 先為公開配方設計分頁、版本替換與停用隔離，讓長期使用不受首批 61 個玩家藍圖上限影響。跨頁實例仍可使用，重連不漏資料，停用不鎖住居民庫存。擴充元件前加上循環成本及故障復原測試。
- Life 在主控確認新版介面後加入需求記憶、多居民與發明改良。既有作息、庫存交換與玩家自願參與須維持。導演以同步喚醒為起點，新增事件前先量測冷卻、預算和停止行為。
- Art 可先補地理來源、補查 unverified 項目，再依核准的素材介面提供可重組像素圖。新增地區先比對舊建物與土地。當前沿用道具圖集，沒有新生圖服務或虛構景點認證。
- 以上為後續建議，非新租約或部署授權。未啟用外部生成模型，現階段由伺服器在預算內搜尋既有元件組合。
