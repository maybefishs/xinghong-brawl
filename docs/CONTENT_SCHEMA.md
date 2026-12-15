# 世界契約 v1

主控維護 js/world/contract.js 的 Q.WORLD_V1。此版本由整合席確認，改欄位、單位、權限、載入順序需先更新此處、相容測試與共用任務。時間為伺服器 Unix 毫秒，數量為安全整數，位置為原有格座標。無資料用空陣列或明定的 null，0 和 false 不補預設。未知指令或多餘欄位拒絕。

## 研究接口

Town WebSocket 沿用 t=op、op=research、q、request。request 為以下互斥物件。Town 只傳認證得到的 actor 和原封 request 至 Players 的 POST /internal/research，外網不可直連。Players 回傳成功 {state,wallet?,draft?,replay?} 或非 2xx {error}。對本人回應 {t:'ok',q,research:state,wal:wallet,draft?,replay?}。同步以 {t:'research',catalog,events,offer,revision,before} 廣播，不含私人庫存。重連送 sync。錯誤沿用 err 與 e。

- {action:'sync'} 讀取快照。可喚醒一次受冷卻限制的居民決策，只能消耗居民自己的庫存。
- {action:'design',name,intent,budget} 只預覽。名稱 2 至 16 字中英數，intent 取 intents，budget 為 2 至 6 單位，both 至少 3。規劃器在預算內選材、組合效果與圖示。
- {action:'register',name,intent,budget,rid} 伺服器重新推導，從不採用客戶端配方。
- {action:'craft',id,rid} 依定義製作一件。
- {action:'use',id,rid} id 為實例 iid，持有者消耗。
- {action:'barter',id,rid} id 為當前居民報價的 iid，自願用明示材料交換該實例。
- rid 由客戶端產生 12 至 64 位 ASCII 英數、底線或連字號，同人同請求重送只回最新狀態，異內容重用拒絕。

state = {catalog:Definition[],instances:Instance[],active:{survey?:截止時間,visit?:截止時間,timber?:截止時間},events:Event[],offer:null|{iid,defId,cost},now}。wallet 沿用 {coins,mats,bag}。容量以 WORLD_V1 為準，合計 2,048 筆，居民預留 4 個用途。每位創作者上限 12，背包 24 件，單頁 24 筆，最近 12 則公開事件。舊定義按原順序補索引，不改 ID、來源或實例。達限拒絕新增，停用保留紀錄。歷史分開持久化。Definition = {id,version,name,creator,intent,budget,cost,components,icons,createdAt,firstAt,enabled}。draft 至少提供 name,intent,budget,cost,components,icons。cost 為非空 {wood?:正整數,stone?:正整數}。components 為 [{kind,seconds}]，僅本人使用一次且無產出，icons 為 1 至 2 個現有道具鍵，依 items 圖集疊合，無碰撞。Instance = {iid,defId,version}，owner 由伺服器私有存放。Event = {at,source,reason,impact}，公開只呈現可公開資訊。定義 ID 獨立命名空間，實例固定版本，舊版不可原地覆寫。

## 世界資料與責任

- 既有道具、裝備、配方與資源依 Q.ITEMS。動態項目首版為綁定消耗工具，製作設備為隨身工作室，科技無門檻，單次耐久、不可回收不可轉賣。延伸類別、材質、重量、硬度、設備、科技、交易、改良父版、審核來源、動畫及回收條件需升版審核，未實作不得生成。
- 建物沿用 WR.registry(assets)、WR.cells、layerOf 和 Store 的 id,d,x,y,ow 及土地權限。地標來源由 Q.LANDMARKS 統一提供，含 id、位置、範圍、入口、區域、種類、保護、互動、擴建、開放條件、來源及版本。地圖沿用 WR.CH、區域與地表座標，事件走 Town 的既有 ev。Q.LANDMARKS.denies(W,ev) 為扣款前的單事件保護檢查，true 表示拒絕。地標層在 rules、transit 之後、geography 之前載入。
- NPC 身分由伺服器建立，資源獨立且有限。事件由伺服器記錄，導演無自由寫入能力。素材只取既有本地白名單。產業、建物、NPC、配方與事件提案共用審核流程，首版只開放上述工具，其他型別拒絕。

## 分工與接點

Core 負責 relay-worker/worker.js、relay-worker/research.js 及 test/research*.js，內部端點含規劃、驗證、持久化及有限居民交換。Art 負責 js/world/landmarks.js、geography.js、rules.js 及 test/landmark*.js，提供登錄表及保護驗證。Life 負責 js/world/life/、test/life/，提供研究介面及居民需求策略。Q.LIFE.schedule(now) 回傳 {period,dialogue,need}，need 為單一 intent。Q.LIFE.mount(root,{send,getState,getWallet,close}) 回傳更新函式，send(request) 為 Promise，回應完整 ok 物件，失敗拋 Error。主控負責其餘共用入口、Town、效果顯示、整合與驗收。每席只從同一契約提交快轉，開發席不修改共用檔。

## 2026-12-15 v1 相容增補（優先於前段初版數量限制）

- Core 維護 relay-worker/research.js。舊雙用途 both 固定 survey + visit。新增 timber 只尋找樹木。材料屬性取 WORLD_V1.materialTraits。design 可由後端 Research.run(body, now, policy = {}) 的 policy.wood 選木材整數 1..budget-1。register 可選欄位 wood 在同範圍，石料補足，任何合法比例都須重算效果、成本和圖示。未指定沿用原規劃。定義格式不變，載入用 cost.wood 重驗。模組匯出 validateResearch(body) 做純驗證，拒絕偽造 NPC。伺服器模型永不直接寫庫。
- state.catalog 為最新一頁加本人持有及報價必要定義。state.revision 為非負變更序號，state.before 為下一頁正整數游標或 null。唯讀 {action:'page',before} 查較舊頁，或 {action:'page',since} 依非負序號查增量。後者 state.revision 為已交付位置，state.more 表示尚有增量，停用以 enabled=false 表示。首次製作及啟停都算變更。廣播只傳公開欄位，所有人重連可重建。既有角色、物品與地圖不變。
- Life 維護 relay-worker/society.js 匯出 advance(lab, now, policy = {})。主控於 Players 同步喚醒時在獨立 transactionSync 呼叫，有限批次依時間結算，不補無限步。policy 可選 need 為 survey/visit/both、event 為 market/trail，只能影響選擇。使用 lab.db.one/all、lab.sql.exec、lab.event、lab.craft/use、lab.definition。新增固定居民 npc:lin、npc:yu，Core 讓兩人共用 lab_resident 存量及原扣款使用機制。所有 NPC 不能由連線冒用。規則版仍能交易、使用玩家新定義與生產，保留小米管道。
- Art 維護 js/world/art.js，工作室前才載入。Q.WorldArt.render(canvas, definition) 畫固定種子像素外觀，definition 可為無 id 預覽。Life 在工作室各卡呼叫，無模組保留原圖。Life 登錄傳預覽的 cost.wood，配方頁呼叫 mount 傳入的 async loadMore()，依 getState().before 判斷。主控負責 js/world/research.js、meta、Town、Players、Provider、契約、整合及 CI。

### 讀取一致性

- 最新頁前段為公用配方，補入報價後由 publicCount 劃界。其後僅附本人背包與最近登錄所需定義。廣播不得傳後段、實例、效果或錢包。舊頁和增量用 page='older' 或 'delta' 區分，不廣播。
- 既有列表的 before 僅由 older 更新，補到 null 為止。增量以 revision 續傳並依 ID 覆蓋。工作室關閉時延後補抓。舊版無 revision 的連線只走原快照及原始選材。
- 登錄仍由伺服器推導。選材 wood 是玩家可以指定的合法設計變數，不能注入價格、秒數、程式或身分。模型只協助挑選，不是登錄權限來源。
- 模組外觀依 [WORLD_ART](WORLD_ART.md) 取原料、用途、種子與版本，沒有新增實例圖片欄位。

## 2026-12-15 居民補料契約 057

- 單一 Players 在既有 15 分鐘結算檢查木石缺口。阿林、小雨及小米各自最多一張待採單，每張一個來源，單次喚醒每人至多一次野外採集。離線跨班可補製作，不補採同一棵樹。缺料暫停，送達後下個班次才能投入。停用導演不派工。
- 內部 research 的 sync 可附 supply [{ticket,actor,node}]。由伺服器產生 UUID，actor 限三個固定居民，node 限 tree 或 rock。不接受玩家指令，不廣播採單。Town 尋路與核對當下地圖，沿用 gather 徒手數量及冷卻。只有自然區未佔用、未開採、無保護且走得到的格可以使用。每次採集在 Town 同筆保存 gone 與待交付收據，廣播既有 w/n 事件。
- Town 以內部 POST /internal/resupply 送 {receipts:[{ticket,node,x,y}]}。Players 按尚未結清的單號決定領料人，從 ITEMS.NODES 取得種類及數量。庫存、結清及歷史一併提交。傳送失敗可從同一收據重送，重送不重採或再入帳。採單及收據每居民各保留一列。若地圖更新，只有 Town 留存的舊收據可加 expired=true 通知作廢。Players 再核對地圖失效及待領單後，撤單留歷史，不入庫、不重採，等下一班重查需求。內部回傳公開 events、入帳數 delivered 和撤單數 cancelled。單筆無效不影響其餘收據，整批格式或位置不合法回 400。客戶端只收到公開事件，不傳單號、庫存或身分憑證。
- 手機、桌機沿用小米交換區的公開消息。Town 休眠後首次移動重新核對班次。正常按班次喚醒，有待交付或缺採集點時，連續移動下每 60 秒重試。重啟後可提前核對，依原單去重。世界閒置不輪詢。無額外資源請求、外部模型或自動付費。舊資料新增空表，不改玩家土地或既有配方。

## 058 居民外出畫面

- 既有 Town 廣播 `{t:"w",by,ev:[{e:"n",x,y,ms}],walk?:{at,steps}}`。僅首次成功採集可帶 walk，重送收據不播放。at 為伺服器毫秒，steps 是四鄰尋路方向字串，0 下、1 左、2 右、3 上，最後一碼只朝向目標，不踏入樹石。起點由目標逆推，不含玩家身分、收據及庫存。
- 這是採集完成的視覺回放。事件照常立即更新地圖，不延遲再生計時，不改金流或霧區。舊客戶端忽略 walk。新版只保留本次連線每位居民最近一段，斷線或離開清空。缺資料或不合法時僅略過動畫。
