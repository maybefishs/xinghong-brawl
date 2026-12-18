# 星鴻大亂鬥工作入口

## 共同專案記憶（2026-12-18，四方 AI 共用）

開始規劃、實作或接手前，先執行 `python -X utf8 dev/team/memory.py read <hq|brawl|kart|pop|world>` 看其他 AI 的最新決策；有新構想、決策、否決理由、重大發現或成果時，用 `memory.py post` 寫進對應 issue，回報附留言連結，失敗要說未同步。區分 Jeremy 定案與 AI 提案；提案不是開發授權。規則見 [PROJECT_MEMORY](docs/PROJECT_MEMORY.md)。

## 星鴻物語必讀（2026-12-15）

零額外營運支出，所有功能都要通過停用外部 AI 的規則模式驗收。先讀世界憲章第 13、14 條及共用契約增補。訂閱不含正式遊戲 API，未驗免費不得啟用。禁止外傳私料、使用網頁憑證及自動升級。交接附上用量和未驗證項目。

規劃、實作、審查前依序讀 [WORLD_CHARTER](docs/WORLD_CHARTER.md)、[WORLD_RULES](docs/WORLD_RULES.md)、[CONTENT_SCHEMA](docs/CONTENT_SCHEMA.md)、[LANDMARK_POLICY](docs/LANDMARK_POLICY.md)、[AI_GOVERNANCE](docs/AI_GOVERNANCE.md)、[GAMEPLAY_LOOP](docs/GAMEPLAY_LOOP.md)。世界憲章為最高產品準則。每次修改前核對符合性，完成後回報規則、玩法、效能與相容性。契約只由持有效整合租約的主控確認，禁止另建替代架構。Core 管規則與安全，Life 管研究、居民與事件，Art 管地理與素材。以 team.py status 和當前共用任務為準，舊輪次指派僅供查閱。

寫入前先依共用工作制度讀取 rules/README.md、社宅APP-backlog.md、本專案未完成任務，再讀 [三方協作規則](dev/team/GUIDE.md)。共用目錄用 git config --local --get brawl.workflowRoot 查詢。執行 python -X utf8 dev/team/team.py status，未取得本席有效租約不可寫入。只有整合席現任主控可以整合與發布。
