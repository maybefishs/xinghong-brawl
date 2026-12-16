# 《星鴻物語》方案 A：高密度立體像素雕塑建築樣板（純建築與街景模組）

> **交付範圍說明**：本目錄僅收錄 **方案 A（高密度立體像素雕塑）彰化「星鴻辦公室門口至街角」純建築場景與 8 組模組化建築／街景道具**；**人物角色模型已依指示完全移除、暫不納入**，正式遊戲首頁與共用核心程式皆未更動。

## 收錄資產清單

| 檔案 | 格式 / 用途 | 說明 |
|---|---|---|
| `style_a_architecture_voxel.blend` | Blender 5.3 原始檔（`13.15 MB`） | 「星鴻辦公室門口至街角」完整高密度立體像素雕塑建築場景（無人物） |
| `style_a_architecture_voxel.glb` | glTF 2.0 二進位模型（`31.10 MB`） | 完整純建築場景 GLB（含騎樓、磁磚外牆、鐵窗、鐵捲門、直橫招牌、電線桿、變電箱、郵筒、三台機車、行道樹與柏油馬路） |
| `modular_voxel_architecture_kit.blend` | Blender 5.3 模組庫（`1.12 MB`） | 8 組可重複拼裝之方案 A 建築與街景立體像素物件（已清除人物與方案 B） |
| `modular_voxel_architecture_kit.glb` | glTF 2.0 模組庫（`3.20 MB`） | 8 組 `MOD_A_*` 建築與街景獨立物件 GLB（`ChanghuaArcadeUnit`, `ArcadeSign_HiRes`, `TaiwanMailbox`, `TaipowerTransformer`, `Scooter_Mint`, `Scooter_Red`, `StreetTree`, `PottedPlant`） |
| `style_a_architecture_voxel_16x9.png` | Cycles 16:9 實拍圖（`1.40 MB`） | 無人物純建築斜俯視電影級光影實拍效果圖 |
| `scripts/common_layout.py` | Python 共用佈局腳本 | 彰化街角座標、騎樓柱距與燈光配置基準 |
| `scripts/build_style_a.py` | Blender Python 生成腳本 | 高密度立體像素建築與街景建置腳本 |
| `scripts/build_modular_kit.py` | Blender Python 模組庫腳本 | 模組化立體像素建築物件庫產出腳本 |

## 規格與後續整合注意
- **像素體素精度**：建築主體與街景道具採高密度微體素＋微倒角（Bevel）避免粗大方塊感；中文招牌（`星鴻社宅 包租代管`、`古早味茶`、`彰化肉圓`）採微體素發光燈箱。
- **首頁載入保護**：本目錄位於 `docs/world-art/voxel-architecture/`，不影響《星鴻大亂鬥》首頁載入速度；後續接入 Three.js／WebGL 遊戲運行時，建議以 `modular_voxel_architecture_kit.glb` 進行實例化拼裝並視需求加上 Draco／Greedy Meshing 壓縮。
