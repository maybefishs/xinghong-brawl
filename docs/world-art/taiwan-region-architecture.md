# 星鴻物語・台灣多區地理架構與四層地圖生成器規格

- **任務編號**：`BRAWL-20261215-061`（分支 `team/art`，基線 `dcd0926`）
- **依據文件**：[WORLD_CHARTER.md](../WORLD_CHARTER.md)、[LANDMARK_POLICY.md](../LANDMARK_POLICY.md)、[WORLD_RULES.md](../WORLD_RULES.md)
- **對應模組**：`js/world/mapgen.js`（純資料決定性模組，無 DOM 依賴，瀏覽器與 Worker 皆可共用）、`test/mapgen.test.js`

---

## 一、四層地圖合成順序（嚴格遵循地標政策）

依據 [LANDMARK_POLICY.md](../LANDMARK_POLICY.md)，任何世界座標 `(x, y)` 或 16×16 區塊 `chunk(cx, cy)` 均按固定四層由下而上決定性合成，確保前後端一致、不覆寫既有資產且支援按需載入：

| 層級 | 名稱 | 資料來源 | 不可變／覆寫規則 |
| --- | --- | --- | --- |
| **L0** | 固定地理底圖 | `Q.WR.baseTile`、`coastX`、`northY`、省道、鐵路、橋梁 | 定義真實海岸、河川、山脈、省道與既有彰化中心小鎮；不可由程序自然層或玩家覆蓋 |
| **L1** | 固定種子程序化自然層 | `Q.MAPGEN.sampleNature(x, y, region)`（依 `region.seed` + `region.version` + 座標雜湊） | 產出生態群系（`biome`）、地表細部裝飾（草叢／野花／碎石／浪紋／竹林）、濕度與高程係數；**強制避開 `OLD` 既建區、道路、橋梁與所有 `Q.LANDMARKS.reserved` 保護格** |
| **L2** | 受保護公共設施與地標層 | `Q.LANDMARKS.at(x, y)`、`Q.WR.bridgeAt(x, y)` | 保護所有真實地標占地、入口 `door` 與公有橋梁；真實地標隨區域開放即存在，不受個人迷霧影響 |
| **L3** | 持久化合法玩家修改層 | `store.tiles`、`store.objs`、`store.lots` | 疊加合法土地、鋪面與建築物件；若讀到落於 `reserved` 的異常舊覆寫，自動標記 `protectedBlocked: true` 且不得抹除 L2 保護格 |

---

## 二、區域三態與迷霧分離規則

`Q.MAPGEN.regionState(regionId, seen)` 嚴格區分三種狀態，確保探索迷霧僅影響個人揭露、不影響真實地理與地標存在：

1. **`locked`**：區域尚未開放（`region.state !== 'open'`）或不存在。
2. **`unexplored`**：區域已開放（`region.state === 'open'`），真實地標已存在於世界，但該玩家尚未踏訪揭露。
3. **`explored`**：區域已開放且該玩家已實際踏訪（`seen === true`、集合包含 `regionId` 或自訂判斷函式回傳真）。

---

## 三、台灣多區擴張原型登錄（不改動既有彰化座標與 290 塊可認領地）

| 區域 ID | 名稱 | 狀態 | 種子 / 版本 | 銜接通道 | 地理錨點與界域 |
| --- | --- | --- | --- | --- | --- |
| `changhua` | 彰化縣 | `open` | `20261213` / `v4` | 中心小鎮出生點 `[24, 28]` | 北大肚溪、南濁水溪、西台灣海峽、東八卦山脈（112 處地標已查核，290 塊 `OLD` 建地完整保留） |
| `taichung_south` | 南台中走廊（大肚／烏日／霧峰） | `locked` | `20261220` / `v1` | 大肚溪四橋入口 `[-28, -78]` | 銜接大肚和美大橋、中彰大橋、大度橋、溪尾大橋；台鐵山海線北端延伸 |
| `nantou_west` | 西南投麓（草屯／南投／名間） | `locked` | `20261221` / `v1` | 二水源泉集集線交界 `[104, 215]` | 銜接八卦山脈東側、台 14 線（6916 東向）與集集線支線延伸 |
| `yunlin_north` | 北雲林平原（西螺／二崙／林內） | `locked` | `20261222` / `v1` | 溪州南端濁水溪口 `[12, 210]` | 銜接濁水溪南岸、西螺大橋走廊與縱貫線南下延伸 |

所有新增預備區域之 `bounds` 均嚴格避開彰化既有 `OLD` 建地區（`[-64,-48]..[112,96)`）與已登錄區域範圍，並於 `test/mapgen.test.js` 逐一通過 `Q.LANDMARKS.auditRegion` 與 `Q.MAPGEN.validateRegionExpansion` 離線預檢。
