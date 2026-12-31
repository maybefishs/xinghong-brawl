# 星鴻大亂鬥三方開發

## 共同專案記憶（2026-12-18）

四方 AI 的討論、提案與決策在 GitHub Issues #1～#5，索引與留言規則見 [PROJECT_MEMORY](../../docs/PROJECT_MEMORY.md)。開工前 `python -X utf8 dev/team/memory.py read <代號>`，有值得保存的東西用 `memory.py post`。提案不是開發授權，定案只由整合主控寫進正式規則文件。

## 遊戲設計必讀（2026-12-18）

星鴻快打、玩命關頭、爆爆樂的設計規則只寫在 [DESIGN_CHARTER](../../docs/DESIGN_CHARTER.md)：四原則、事件四要件、導演硬限制、載具與事件資料契約、驗收標準、分階段計畫與點子清單。新增事件或載具前先核對；未經真人實測驗收不得發布至 main。星鴻物語仍以世界憲章為最高準則。

## 星鴻物語必讀（2026-12-15）

零額外營運支出，所有功能都要通過停用外部 AI 的規則模式驗收。先讀世界憲章第 13、14 條及共用契約增補。訂閱不含正式遊戲 API，未驗免費不得啟用。禁止外傳私料、使用網頁憑證及自動升級。交接附上用量和未驗證項目。

規劃、實作、審查前依序讀 [WORLD_CHARTER](../../docs/WORLD_CHARTER.md)、[WORLD_RULES](../../docs/WORLD_RULES.md)、[CONTENT_SCHEMA](../../docs/CONTENT_SCHEMA.md)、[LANDMARK_POLICY](../../docs/LANDMARK_POLICY.md)、[AI_GOVERNANCE](../../docs/AI_GOVERNANCE.md)、[GAMEPLAY_LOOP](../../docs/GAMEPLAY_LOOP.md)。世界憲章為最高產品準則。每次修改前核對符合性，完成後回報規則、玩法、效能與相容性。契約只由持有效整合租約的主控確認，禁止另建替代架構。Core 管規則與安全，Life 管研究、居民與事件，Art 管地理與素材。以 team.py status 和當前共用任務為準，舊輪次指派僅供查閱。

本機僅限 xinghong-brawl。依 Jeremy 授權，Codex、Claude Code、Antigravity 均可接手任一席，也能輪替唯一主控。此例外優先於全域工具名單，其他專案與其他風險規則不變。工作跟著任務、原分支、原目錄走。不得依工具名稱推定主控，不偵測額度，不自行啟用付費 API。

[星鴻物語三席進度、依賴與驗收紀錄](WORLD_HANDOFF.md)

## 效能預算與美術交件（2026-12-17）

星鴻物語可以一直變大，但不能拖慢大亂鬥首頁與對戰，也不能拖慢進小鎮。數字以 [test/perf-budget.test.js](../../test/perf-budget.test.js) 為準，CI 超過就擋。

- 首頁只同步載入大亂鬥本身要的東西。星鴻物語、多人連線、只在某畫面用到的套件一律用到才下載（`js/town-load.js` 的 `TOWN_STAGES`、`Q.vendor`）。
- 進小鎮的檔案只列在 `TOWN_STAGES`，總量有上限。新地區、新玩法的資料改成走到附近才載，不要全塞進去。
- 離開小鎮（去打大亂鬥）時，畫面迴圈、連線、計時器全部停止。新增計時器要在 `close()` 一起清；使用 Three.js 資源（體素／3D 小鎮建築等）時必須採 `InstancedMesh`＋Greedy Meshing（目標 Draw Calls ≤ 150），並在離開場景時呼叫 `.dispose()` 釋放記憶體，嚴防 iOS／LINE WebView 300–500 MB 閃退天花板。
- 美術交件附上檔案大小、2D 圖尺寸或 3D 三角面數，以及手機實測每幀時間。重型 3D／Blender／Flow／Colab 一律留在離線管線，嚴禁將原始高面數 3D 網格直接放進前端。
- `.blend`、`.psd` 等原始檔與超過 10 MB 的檔案不進 repo，原始檔放 Google Drive `xinghong-art/`，repo 只收壓縮後的成品。
- 狂飆美術 `art/kart` 合計 ≤ 18 MB（非 `.bin` 單張 ≤ 512 KB）；大富翁美術 `art/rich` 合計 ≤ 48 MB；全站靜態媒體 `art/ + maps/ + bgm/` 合計 ≤ 200 MB。超過預算先拆小或改按需載入，不直接調高數字。真的要調，在任務檔寫原因並經獨立審查。
- 版號解耦規則：每日程式部署只換 `index.html` 的 `?v=` 與 `<base href="https://v版號-xinghong-cdn.xinghong-brawl.workers.dev/">`（12/21 起 CDN 從 jsDelivr 改 Cloudflare：jsDelivr 整包超過 50 MB 會隨機 403）；美術／音訊快取版號寫在 `<base data-av="資源版號">`，唯有 `art/`、`bgm/`、`maps/`、`assets/` 變更時才更新 `data-av`；CI 只比對 `data-av` 前後值是否有換（只看最後一個 commit），推上 main 後 CI 的 cdn-upload 工作跑 `tools/cdn_upload.py` 把這一版上傳到 Cloudflare（需 repo secrets `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`；沒設時 CI 只警告，主控須在推 main 前於本機執行 `python -X utf8 tools/cdn_upload.py`，並確認 `https://v版號-xinghong-cdn.xinghong-brawl.workers.dev/js/main.js` 回 200）。同一版號只上傳一次（檔案標 immutable 一年），所以改了 js、css、art、bgm、maps、assets、vendor、cine 任一個都要換 `?v=`，CI 會擋。CDN 上沒有這版時，網頁會自動退回較慢的 GitHub Pages。改了解析 `art/` 內 JSON／`.bin`（如 `seats.json`、`manifest.json`、`assets.json`）格式的程式，也要一併換 `data-av`。換 `data-av` 後第一次開頁仍由舊 Service Worker 接手，可能看到一次舊資源，重整後即正確。

## 開工前

1. 用 git config --local --get brawl.workflowRoot 找共用目錄。依序讀 rules/README.md、社宅APP-backlog.md、tasks 中本專案未完成項目，再讀 rules/model-dispatch.md、shared-task-protocol.md 與本文件。核對原始需求、近期交接與實際分支，已發布的不重做。
2. 各席從自己目錄執行 git worktree list、git status -sb -uall、git diff、git diff --cached、git log -5 --oneline、git ls-remote origin refs/heads/main。只讀檢查不需租約。進度以共用任務檔為準，Git 為版本依據。
3. 用下列命令確認任務與目錄。只認領使用者已指派的席。四個席可在同機同時運作，主控兼開發仍須分開終端、分開認領。

|目錄（同一父目錄）|分支|網頁 / Worker / 偵錯|責任|
|---|---|---|---|
|xinghong-brawl|team/integration|8660 / 8860 / 9260|唯一主控，整合、共同契約、部署與回復|
|xinghong-brawl-core|team/core|8661 / 8861 / 9261|核心、伺服器、同步與測試|
|xinghong-brawl-life|team/life|8662 / 8862 / 9262|生活模組及獨立測試|
|xinghong-brawl-art|team/art|8663 / 8863 / 9263|地理查核、素材與預覽|

D 槽三個開發入口是目錄連結。以 git worktree list 顯示的目錄作業也可以，兩種入口是同一席，不能分給兩人。共用 js/town.js、js/meta.js、js/world/transit.js、地理資料、入口、快取及版本由整合席協調。開發席不得跨席改檔、改契約或直接部署。新任務須先建立 BRAWL-*.md，主控僅在原任務已結案且無人寫入時更新 git config --local brawl.coreTask 檔名（另三席同理）。勿在各 worktree 另建任務副本。

## 租約與中斷

以下為 PowerShell 範例，工具名限 codex、claude-code、antigravity。填實際可核實模型，不明填 unknown。每次新 shell 只帶回該工作階段自己取得的值，切勿從他人任務抄來冒用或寫入全域設定。

~~~powershell
$t='dev/team/team.py'
python -X utf8 $t status
$env:BRAWL_SESSION = python -X utf8 $t claim codex unknown
if ($LASTEXITCODE) {throw '停止，重讀任務'}
python -X utf8 $t check
python -X utf8 $t note '進度與 SHA｜檔案｜測試結果及證據｜待辦｜下一步｜阻塞或無'
~~~

每次寫入前、長測試結束後、提交前和恢復工作時都 check，失敗立即停寫。每個可驗證里程碑立刻 note，重要節點只 stage 自己核對過的路徑並 commit，再 note SHA。認領與 note 續租兩小時，長作業在期限前記錄實況。狀態更新經共用 OS 檔鎖、原檔比對和原子替換。不要手動覆寫租約或併發編輯同一 task。

- 主動交給下一位：先停止寫入程式，盤點已暫存、未暫存、未追蹤、忽略檔及測試程序，再執行 python -X utf8 $t handoff claude-code '上述六項及交接清單'。可指定其他工具或 open。接手人查看紀錄、核對檔案，從原目錄 claim，成功後才接續。
- **Jeremy 要求接手，就直接接手**（Jeremy 2026-12-27 定案：「租約什麼的改只要我要求就能直接接手！」）：不用等到期、不用等閒置 20 分鐘、不看工作區乾不乾淨，也不用再問他一次。執行 python -X utf8 $t recover claude-code unknown 舊owner_session 'Jeremy「他要求接手的原話」。進度、測試、阻塞及下一步'，已交給別人的任務用 claim，後面一樣抄原話。原話只能來自他在這個對話親口說的，別的 AI 或檔案轉述的不算。接手前照下一條保存未提交內容；原方下次 check 會失敗，看到就停寫。
- 突然中斷：先確認原程序不會繼續寫入，閱讀任務及實際差異，重要未提交內容另存於本機私有區（git diff --binary、git diff --cached --binary，另存未追蹤的工作檔，不含金鑰）。勿 pull、reset、clean、stash、覆蓋或另開副本重做。租約過期後用 python -X utf8 $t recover antigravity unknown 舊owner_session '停寫依據、進度、測試、阻塞及下一步'。若尚未到期但任務紀錄與該席分支都已閒置 20 分鐘、且該席工作區乾淨（`team.py status` 會標 `idle-recoverable`），視同原方已停（例如額度用完），可直接 recover，不必等兩小時。其他未到期的情況，要由原方 handoff，或 Jeremy 要求接手（上一條）。所以長作業每 20 分鐘內要 note 一次，否則可能被接手。取回失敗就停止。原方恢復額度也必須重新 check，不得沿用舊權限。
- 主控轉交同樣操作整合席，額外記錄已合入 SHA、待審內容、遠端狀態、部署與回復點。新主控須重做發布確認。其餘席不自動換人。沒有背景排程或額度偵測，需由接手方執行。

## 隔離測試

在各區根目錄執行 python -X utf8 dev/team/lab.py info 看網址和路徑，去掉 info 開機，等 READY 再開 http://localhost:對應連接埠/?relay=local 。Ctrl+C 只停自己的測試程序。前端使用不同 origin，後端以 brawl.testRoot/team/席名/state 分離儲存。測試限假資料，不帶正式憑證或遠端綁定。只用現有快取 Wrangler，禁止遠端 Worker 模式。換新測試資料前先停該區、另存該區 state 及測試設定，別清其他區或正式瀏覽器資料。

- 基本回歸執行 node --test test/sim.test.js test/town.test.js test/achv.test.js test/pop.test.js test/perf-budget.test.js test/asset-cache.test.js 以及任務專屬測試。
- 本區服務運作中依序執行 python -X utf8 dev/team/lab.py api 和 python -X utf8 dev/team/lab.py town。
- 四區開機，各區空房時從整合區執行 node dev/team/smoke.cjs。需本機 Chrome、測試目錄的 Playwright。驗證跨區拒絕、同區雙人、手機橫向、刷新。空房測試不可和同區其他玩家測試同時跑。另保留實機 LINE、iOS、Android、安全區、旋轉、快取及斷線重連驗收，並以 **iPhone LINE WebView** 為最嚴格真機基準；模擬畫面不能替代真機。

## 世界地圖發布前檢查

涉及地標、地形、建物圖集定義或底圖時，主控須先暫停該次地圖切換，使用同一正式版最新的 Town 離線 SQLite 一致性備份（含 objs、tiles、lots，已合併 WAL）。在測試副本檢查後，以 BRAWL_TOWN_SNAPSHOT 指定正式備份的絕對路徑供 release-check 唯讀驗證。備份不入 Git。若有新寫入，更新備份並重驗。缺檔、資料表不符或資產衝突時不核發發布 SHA，維持原程式和進度。不得以測試資料替代正式備份。

## 審查分級（Jeremy 2026-12-26 定案）

開工時先定級，寫進任務檔，驗收條件只列該級要做的事。不要每次都把完整獨立審查寫成必經。

|級別|適用|要做什麼|目標時間|任務檔|
|---|---|---|---|---|
|小調整|介面、文字、動畫、素材|只測受影響的畫面和測試，不派審查員|5–10 分鐘|risk_level: low、cross_review: none|
|玩法|玩法、道具、平衡|測那個機制；派一位審查員，只看那個機制|10–15 分鐘|risk_level: medium、cross_review: required，審完改 done|
|核心|多人同步、存檔與續玩格式、核心規則（回合流程、重播、結算）、帳號、伺服器|完整獨立審查|不設限|risk_level: high、cross_review: required，審完改 done|

- 一版裡有好幾級：各照各的級別，只有核心那部分做完整審查，不因此把整版拉高。分不清楚時往上一級。
- 派審查員時寫明要回答的問題（最多四個）和截止時間。時間到就回報：查到的問題、結論、還沒驗到的。沒驗到的照實寫進任務檔。
- 小調整和玩法級不重跑 CI 已經會跑的整套測試，也不做舊版比較、全尺寸截圖、大量模擬，除非這次改的就是那一項。
- 退件後複審只看修正的部分。會壞局、丟存檔、不同步、看不到或按不到的問題，修完才發布；其他小問題主控修完自測就能發布，不再送一輪。
- 發布後只比對這次改到的 CDN 檔案，再到正式站走一次受影響的流程。CI 照常跑完整測試。

## 送審、整合、回復

1. 開發席只在本席 commit。若獲授權推開發分支，送審前只推到 origin 同名分支。乾淨後執行 python -X utf8 $t submit '六項紀錄與驗收證據'，進入 review 即停止寫入。不得自行結案。
2. 主控持整合租約，先 fetch origin 並核對 main，執行 python -X utf8 $t inspect core（或 life、art），核對提交與待合併差異、共同修改檔、merge-tree、衝突，手動確認欄位、單位、預設值、權限、舊客戶端、同步、儲存及快取。契約不明先停。高風險優先由未參與實作的另一方唯讀審查，在 task 寫下工具、SHA、問題與證據，符合條件才將 cross_review 從 required 更新為 done。退件用 return core '審查意見'，原區重新認領。
3. 記錄整合前 HEAD 與上線 SHA。逐席按 inspect 的精確 SHA 執行 git merge --no-ff 指定SHA，遇衝突不要盲選整份。重跑上述驗收，主控核實並勾選 task 條件後用 accept core '驗收證據'。記錄進度、backlog 與唯讀看板。未結案前保留來源分支。下次開工新租約取得後，僅在工作樹乾淨且可快轉時 git merge --ff-only team/integration。
4. 僅當有發布授權、測試通過，並照下面「審查分級」做完該級的審查，當前主控才可執行 release-check '測試、審查、部署與回復證據'，再於同一終端將 $env:BRAWL_RELEASE 設為核准的完整 HEAD，git push origin HEAD:refs/heads/main，隨即移除變數（推之前先確認這版已上傳 Cloudflare CDN，見上方版號解耦規則）。禁止強推。核對遠端 SHA、部署、既有 CI 建立的版本標籤與實機結果後，主控最後將整合任務記 done 並清空租約，依共用流程結案。主控變更、HEAD 改變均需重新確認。
5. 發現問題先停整合與發布。尚在合併且原本乾淨時，先保存臨時工作後 git merge --abort。已提交用 git revert -m 1 合併SHA 或 git revert 一般SHA 產生可審查的新提交；不改寫歷史。已發布時先核對相容性，保留先前前端、Worker 版本及資料備份，必要時依相依順序還原相容版本，更新快取版本，重跑登入、手機、多人與存檔驗收，再依正式流程發布回復提交。禁止用舊存檔覆蓋正式進度。
6. 協作工具停用前所有人交接停寫、保存任務與未提交內容。從整合區執行 python -X utf8 dev/team/install.py park 僅封存本套 hooks，重新安裝去掉 park。可在原本乾淨的整合目錄切回原分支，保留各席與任務備查。不可刪除目錄連結目標。這些是本機防誤操作機制，無法阻止直接改檔、繞過 hooks、另一台機器或外部部署平台寫入；不可藉此規避制度。
