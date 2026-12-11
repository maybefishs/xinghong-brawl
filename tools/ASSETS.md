# 第一階段素材清單（首頁、圖鑑、成就、排行榜）

## 沿用既有素材
| 用途 | 檔案 |
|---|---|
| 首頁入口封面：劇情／快打／玩命關頭／爆爆樂 | `art/story/ch1.webp`、`art/brawl/cover.webp`、`art/kart/cover.webp`、`art/pop/cover.webp` |
| 玩家頭像、排行榜頭像 | `art/select/<角色>-head.webp`（`Q.headEl`） |
| 圖鑑：角色立繪、技能圖示、卡丁車五視角 | `art/select/<角色>-still.webp`、`art/ui/<角色>_{atk,s1,s2}.webp`、`art/kart/<角色>-{f,fl,l,br,b}.webp` |
| 圖鑑：場景 | `maps/map_01..04.webp`（縮圖 `_s`）、`art/kart/cover.webp`、`art/pop/cover.webp` |
| 圖鑑：道具 | `art/items/*.webp`、`art/ui/i_*.webp`、`art/pop/items-*.webp` |
| 圖鑑：劇情插畫、神秘人物 | `art/story/*.webp`、`art/story/door/scene.webp`、`art/pop/enemy-0.webp` |
| 未解鎖剪影 | 同一張圖加 CSS `filter: brightness(0)`（不另外出圖） |

## Colab 新生成（`tools/meta-art.ipynb`，SDXL base 1.0＋rembg isnet，圖內無文字）
| 檔案 | 尺寸 | 內容 |
|---|---|---|
| `art/achv/story.webp` | 192px | 劇情：打開的故事書＋金星 |
| `art/achv/char.webp` | 192px | 角色：戴小皇冠的愛心 |
| `art/achv/brawl.webp` | 192px | 格鬥：交叉拳套 |
| `art/achv/kart.webp` | 192px | 卡丁車：方向盤＋格子旗 |
| `art/achv/pop.webp` | 192px | 爆爆樂：水球＋水花 |
| `art/achv/multi.webp` | 192px | 多人：擊掌 |
| `art/achv/egg.webp` | 192px | 彩蛋：神秘彩蛋 |
| `art/meta/coin.webp` | 128px | 金幣 |
| `art/meta/wood.webp` `stone.webp` `brick.webp` | 128px | 星鴻物語建材：木材、石材、磚塊 |
| `art/meta/world.webp` | 640×366 | 星鴻物語入口封面（建設中的小鎮） |

圖還沒載到時，CSS 會先用分類色的圓章／色塊頂著（`.badge[data-cat]`、`.w i`）。
