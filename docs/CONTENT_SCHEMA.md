# 世界契約 v1

主控維護 js/world/contract.js 的 Q.WORLD_V1。此版本由整合席確認，改欄位、單位、權限、載入順序需先更新此處、相容測試與共用任務。時間為伺服器 Unix 毫秒，數量為安全整數，位置為原有格座標。無資料用空陣列或明定的 null，0 和 false 不補預設。未知指令或多餘欄位拒絕。

## 研究接口

Town WebSocket 沿用 t=op、op=research、q、request。request 為以下互斥物件。Town 只傳認證得到的 actor 和原封 request 至 Players 的 POST /internal/research，外網不可直連。Players 回傳成功 {state,wallet?,draft?,replay?} 或非 2xx {error}。對本人回應 {t:'ok',q,research:state,wal:wallet,draft?,replay?}。同步以 {t:'research',catalog,events,offer} 廣播，不含私人庫存。重連送 sync。錯誤沿用 err 與 e。

- {action:'sync'} 讀取快照。可喚醒一次受冷卻限制的居民決策，只能消耗居民自己的庫存。
- {action:'design',name,intent,budget} 只預覽。名稱 2 至 16 字中英數，intent 取 intents，budget 為 2 至 6 單位，both 至少 3。規劃器在預算內選材、組合效果與圖示。
- {action:'register',name,intent,budget,rid} 伺服器重新推導，從不採用客戶端配方。
- {action:'craft',id,rid} 依定義製作一件。
- {action:'use',id,rid} id 為實例 iid，持有者消耗。
- {action:'barter',id,rid} id 為當前居民報價的 iid，自願用明示材料交換該實例。
- rid 由客戶端產生 12 至 64 位 ASCII 英數、底線或連字號，同人同請求重送只回最新狀態，異內容重用拒絕。

state = {catalog:Definition[],instances:Instance[],active:{survey?:截止時間,visit?:截止時間},events:Event[],offer:null|{iid,defId,cost},now}。wallet 沿用 {coins,mats,bag}。整合驗證版暫限 61 筆玩家與 3 筆居民定義，每人 6 筆設計、24 件實例，公開最近 12 筆事件。達限拒絕新增，停用不刪紀錄。正式擴容前須改用分頁或增量同步。歷史分開持久化。Definition = {id,version,name,creator,intent,budget,cost,components,icons,createdAt,firstAt,enabled}。draft 至少提供 name,intent,budget,cost,components,icons。cost 為非空 {wood?:正整數,stone?:正整數}。components 為 [{kind,seconds}]，僅本人使用一次且無產出，icons 為 1 至 2 個現有道具鍵，依 items 圖集疊合，無碰撞。Instance = {iid,defId,version}，owner 由伺服器私有存放。Event = {at,source,reason,impact}，公開只呈現可公開資訊。定義 ID 獨立命名空間，實例固定版本，舊版不可原地覆寫。

## 世界資料與責任

- 既有道具、裝備、配方與資源依 Q.ITEMS。動態項目首版為綁定消耗工具，製作設備為隨身工作室，科技無門檻，單次耐久、不可回收不可轉賣。延伸類別、材質、重量、硬度、設備、科技、交易、改良父版、審核來源、動畫及回收條件需升版審核，未實作不得生成。
- 建物沿用 WR.registry(assets)、WR.cells、layerOf 和 Store 的 id,d,x,y,ow 及土地權限。地標來源由 Q.LANDMARKS 統一提供，含 id、位置、範圍、入口、區域、種類、保護、互動、擴建、開放條件、來源及版本。地圖沿用 WR.CH、區域與地表座標，事件走 Town 的既有 ev。Q.LANDMARKS.denies(W,ev) 為扣款前的單事件保護檢查，true 表示拒絕。地標層在 rules、transit 之後、geography 之前載入。
- NPC 身分由伺服器建立，資源獨立且有限。事件由伺服器記錄，導演無自由寫入能力。素材只取既有本地白名單。產業、建物、NPC、配方與事件提案共用審核流程，首版只開放上述工具，其他型別拒絕。

## 分工與接點

Core 負責 relay-worker/worker.js、relay-worker/research.js 及 test/research*.js，內部端點含規劃、驗證、持久化及有限居民交換。Art 負責 js/world/landmarks.js、geography.js、rules.js 及 test/landmark*.js，提供登錄表及保護驗證。Life 負責 js/world/life/、test/life/，提供研究介面及居民需求策略。Q.LIFE.schedule(now) 回傳 {period,dialogue,need}，need 為單一 intent。Q.LIFE.mount(root,{send,getState,getWallet,close}) 回傳更新函式，send(request) 為 Promise，回應完整 ok 物件，失敗拋 Error。主控負責其餘共用入口、Town、效果顯示、整合與驗收。每席只從同一契約提交快轉，開發席不修改共用檔。
