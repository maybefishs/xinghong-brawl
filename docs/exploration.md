## 星鴻物語的探索原則

玩家自己決定今天想做什麼。同事可以長期採集、合成、換車、建造、結伴或自由旅行。第一次來彰化的人也能從地圖選一處感興趣的景點，找到地方特色，再實際走到那裡。地標應該帶來可以操作的體驗，不把所有人導向同一條任務線。

- 左上角角色頭像或 P 開啟裝備頁。能力只列現有規則真的會使用的數值。自動最強沿用原有習慣，手選武器或空手會改變傷害。工具依採集目標選用，載具與道具列共用持有權。
- 足跡由地標入口位置判定，選擇目的地不算抵達。下車後才記入，開地圖或解鎖迷霧不會補蓋。與裝備偏好一樣，按玩家 ID 保存在本機。沒有獎勵、連續登入或每日重置。
- 景點介紹與遊戲動作分行呈現。新增景點前核對觀光資料、遊戲入口、可達位置、實際可操作內容及橫向手機版。遊戲時刻與格距僅作遊戲導航。

### 參考資料

介面參考 [牧場物語的快捷物品與背包](https://www.marv.jp/onlinemnl/bokujo/olive/page05.html)、[Stardew Valley 的玩家選單](https://stardewvalleywiki.com/Player_Menu) 與 [Don't Starve 的裝備與背包](https://dontstarve.wiki.gg/wiki/Inventory)。

地方特色依彰化縣旅遊網的[八卦山](https://tourism.chcg.gov.tw/AttractionsContent.aspx?chk=cbdf5fd9-0b1e-4e04-b514-c61b641a3b2e&id=10&l=TW)、[彰化肉圓](https://tourism.chcg.gov.tw/LocalTravelContent.aspx?chk=F9530232-8110-4FAA-A171-B99009510B69&id=145&l=TW)、[鹿港老街](https://tourism.chcg.gov.tw/LocalTravelContent.aspx?chk=F283CBD6-AD8B-422B-9116-BF498D7A078D&id=153&l=TW)、[牛舌餅](https://tourism.chcg.gov.tw/FoodContent.aspx?chk=f5ddd072-d5b9-4493-9c13-aaf5ac1abfea&id=178&l=TW)、[溪湖糖廠](https://tourism.chcg.gov.tw/AttractionsContent.aspx?chk=B11A2980-1154-43B4-BE28-59C39FB6E8C2&id=30&l=TW)與[王功漁港](https://tourism.chcg.gov.tw/AttractionsContent.aspx?chk=7ca73fbb-c3e0-4c87-ba52-e2b0b3b04065&id=80&l=TW)整理。

在整合測試環境啟動後，執行 `node dev/team/journal.cjs`。只對本機測試玩家注入背包、測試目標與地標位置。角色傷害使用遊戲本身的判定，足跡測試不代表實際走遍四條路線。
