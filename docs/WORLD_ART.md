# 星鴻物語像素部件 v1

本版只在進入物語後載入。研究工作室的提案與卡片以同一份公開設計產生工具。看圖能分辨尋材、尋訪、複合、找樹四種用途及投入較多的材料。其餘六類為可在本機預覽與組合的美術庫，未開放玩家登錄這些類型，不具有額外能力或碰撞效果。

## 接口

先載入 `js/world/contract.js`，再載入 `js/world/art.js`。主控負責載入順序，Life 的工作室呼叫 `Q.WorldArt.render(canvas, definition, frame = 0)`。失敗回傳 false，保留既有圖示。伺服器仍負責審核配方與功能。

- `plan(definition, category = 'tool', opts)` 只用分類、固定底座、公開名稱、木石用量重建種子。預覽不需要 ID。伺服器已核定的用途對應工具底座，不讀擁有者、時鐘、亂數或網址。木石比重相等時選木材，色盤沿用共用契約的材質色。其他色層包含輪廓、局部陰影、反光及點綴色。未傳 `opts` 時固定選取各分類第 1 個底座，完全維持 v1 17 組預設變體相容；非工具分類可透過 `opts.base`／`opts.part` 選用擴充台灣在地底座與相容配件。
- `draw(canvas, plan, frame)` 在 32 × 32 透明像素畫布依序繪製底座及受限配件，內建有界掃描線色塊快取（LRU 上限 256 筆）與 FNV-1a 內容雜湊去重。接點以左上角原點的整數像素定位，像素圖用等比例放大。frame 只接受 0 到 3，主畫面不新增排程。呼叫端可依既有節拍切換，靜態列表固定第 0 格，支援高光粒子、眼睛、葉芽、車輪、燈籠與招潮蟹揮螯等局部變化。
- `catalog()` 回傳凍結的 7 類 20 底座 37 變體目錄；`fingerprint(plan, frame)` 回傳去重用內容雜湊；`validate(plan, frame)` 與 `validateAll(plan)` 執行自動化美術一致性檢核（32×32 邊界、二值化透明純色色碼、非空像素占比、色數上限 ≤24、4 格動畫動態變化與輪廓穩定性）；`cacheStats()`／`clearCache()` 供效能與快取控管。
- `resolveVisual(entity)` 與 `drawVisual(canvas, visual, frame)` 提供動態實體統一視覺解析接口：支援 7 類模組組合、4 種世界事件徽章（`market`／`trail`／`harvest`／`festival`）與受限靜態本機白名單（禁止外部 URL），零網路請求。
- `createAtlas({ cols, rows, canvas })` 提供執行期有界精靈圖集快取（預設 `8×8`＝64 格 `32×32` 槽位，總計 `256×256`），依內容雜湊去重共用槽位、滿額自動 LRU 淘汰，大幅減少重繪並維持首頁零載入負擔。
- 需要保留特殊款時可另存 `{v, category, base, part, material, seed}`，一般工具直接由定義重建，不為每張配方存 PNG。現有種子算法、底座及配件順序要保留。後續有破壞性變更須另訂版本並維護 v1 重建途徑。

|分類|底座（首項為 v1 預設）|相容零件|
|---|---|---|
|tool|survey、visit、both、timber|放大鏡、羅盤、地圖配羅盤、環紋配單葉或幼苗|
|weapon|wand、blade|星或月造型配飾；鍛鐵刃配護手或紅穗|
|building|shop、temple、booth|瓦頂或山牆；紅磚古廟配燕尾脊或琉璃瓦；夜市攤車配紅白遮棚或燈籠串|
|furniture|chest、table、lantern_post|木蓋或金邊蓋；小吃木桌配茶壺或肉圓碗；懷舊燈柱配紅燈籠或木製路牌|
|vehicle|tram、bus、scooter|行李架或集電架；彰化客運配路線燈箱或車頂冷氣；台式速克達配擋風鏡或外送箱|
|person|hiker、vendor、artisan|便帽或頭巾；夜市頭家配廚師帽或汗巾；鹿港匠師配斗笠或護目鏡|
|monster|jelly、crab|嫩芽或花朵；伸港招潮蟹配巨螯或貝殼冠|

## 特殊美術與中斷

開發者可選用 `Q.WorldArt.createQueue(localStorage)`。用 `request(plan)` 加入需求，`list()` 回傳副本，交稿驗收後 `resolve(plan)` 移除。僅存在當前瀏覽器，最多 64 筆，去重且不記姓名、原文或圖片。無儲存權限時只保留在記憶體中。佇列只做記錄，不會傳送請求或阻擋玩家發明。開發者若要補件，先檢查既有訂閱可用額度，再以 Flow、Nano Banana、Colab 離線製作與裁切。只交付通過尺寸、風格及接點測試的部件，未通過沿用現有部件。禁止傳送私人資料與使用收費服務。

## 驗證

`node --test test/art.test.js` 驗證種子、版本、畫布邊界、色碼、動畫、非法組合、37 組擴充部件一致性、有界點陣快取去重及佇列持久化。已配置本機 Chrome 與測試目錄 Playwright 時執行 `node test/art-preview.cjs`，於隔離 QA 目錄的 `team/art/056-preview.png`（17 組 v1 預設變體）與 `team/art/059-preview.png`（全 37 組 7 類 20 底座變體）離線檢查零外部請求與視覺品質。繪圖時間包含大量像素讀回，不代表遊戲幀率。
