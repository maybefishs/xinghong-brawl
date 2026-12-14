# 星鴻物語第一輪整合交接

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
