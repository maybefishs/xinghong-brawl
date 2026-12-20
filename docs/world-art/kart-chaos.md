# 玩命關頭混亂版美術交件 076

![裸背山豬、步輪車的兩個跑步相位、街頭事件與圖示](kart-chaos-overview.webp)

## 角色和載具對位

依 2026-12-20 最新美術指示，山豬裸背，眼睛微凸，沒有鞍、頭巾、護目鏡或改裝配件。步輪車由角色扛著車殼用腳跑。輪蓋只是紙箱上的裝飾。車身不含角色上半身。

- 以 [seats.json](../../art/kart/chaos/seats.json) 為唯一腰部定位來源。座標是原圖左上起算的像素，向右和向下為正，地面以畫布底部中央為準，車身與跑鞋下緣留 5 px。勿自動裁掉上方空間。
- 角度、鏡像沿用 world3d 的 KV 和 KFLIP。先完成合成再整張翻轉，避免重複鏡像腰點。角色上半身依腰點向上延伸，試合高度約 220 px。山豬正面及左前方先放角色再放山豬，讓鬃毛遮住腰部。側背視角則先放山豬。步輪車上半身落在開口內，前緣遮住衣襬。勿將原卡丁車整張疊上去。
- 步輪車共用兩幀錨點。移動時依行進距離在原檔及 -2 間輪替，停止時固定。山豬五個視角各一幀。角色、裝備、載具效果與物理尺寸由既有規則決定。
- 限速牌的黃色圓心約在寬 50%、高 29% 處，限速值取既有規則。看板須依各檔比例縮放，路面豬肉與 HUD 豬肉圖分開用。預警三類共用驚嘆牌，搭配對應事件外觀。
- 載入限定混亂版。請勿預載總覽圖。音效另見[需求清單](kart-chaos-sfx.md)。

## 檔案

以下路徑相對於專案根目錄。尺寸單位為像素，大小為原始檔案位元組。

| 檔案 | 寬 × 高 | Bytes |
|---|---:|---:|
| `art/kart/chaos/badge-boar.webp` | 128 × 128 | 19,726 |
| `art/kart/chaos/badge-walker.webp` | 128 × 128 | 16,494 |
| `art/kart/chaos/boar-b.webp` | 356 × 512 | 58,548 |
| `art/kart/chaos/boar-br.webp` | 356 × 512 | 69,552 |
| `art/kart/chaos/boar-f.webp` | 356 × 512 | 64,040 |
| `art/kart/chaos/boar-fl.webp` | 356 × 512 | 71,336 |
| `art/kart/chaos/boar-l.webp` | 356 × 512 | 75,194 |
| `art/kart/chaos/meat.webp` | 552 × 433 | 182,506 |
| `art/kart/chaos/police.webp` | 552 × 417 | 167,640 |
| `art/kart/chaos/scooter-down.webp` | 552 × 416 | 176,114 |
| `art/kart/chaos/scooter.webp` | 387 × 512 | 159,578 |
| `art/kart/chaos/sign-limit.webp` | 302 × 512 | 111,802 |
| `art/kart/chaos/truck.webp` | 552 × 461 | 229,998 |
| `art/kart/chaos/walker-b-2.webp` | 356 × 512 | 88,644 |
| `art/kart/chaos/walker-b.webp` | 356 × 512 | 87,894 |
| `art/kart/chaos/walker-br-2.webp` | 356 × 512 | 94,146 |
| `art/kart/chaos/walker-br.webp` | 356 × 512 | 100,588 |
| `art/kart/chaos/walker-f-2.webp` | 356 × 512 | 82,568 |
| `art/kart/chaos/walker-f.webp` | 356 × 512 | 82,666 |
| `art/kart/chaos/walker-fl-2.webp` | 356 × 512 | 96,174 |
| `art/kart/chaos/walker-fl.webp` | 356 × 512 | 99,978 |
| `art/kart/chaos/walker-l-2.webp` | 356 × 512 | 92,990 |
| `art/kart/chaos/walker-l.webp` | 356 × 512 | 93,894 |
| `art/kart/chaos/warn.webp` | 320 × 320 | 80,680 |
| `art/ui/i_meat.webp` | 192 × 192 | 38,714 |

合計 28 張無損透明 WebP，含定位 JSON 共 2,500,451 bytes。原圖與加工程式留在 Google Drive 的 xinghong-art/kart076-1220。pigB.jpg 為採用版本，舊款 boar.jpg 及 pigA.jpg 只留作比稿。最後三個山豬腰點已按試合修正，重製時以專案的 JSON 為準。

## 驗收範圍

2d5ea4b 測試快照只加入本批遊戲資源。perf-budget、kart-chaos、sim、achv、town、pop 共 94 項通過。每張檢查檔名、尺寸、透明邊界、容量及腳底高度。五組步態都只在腿部區域改變。

桌機 Chrome 以 844 × 390 觸控視窗各開一局，攔截測試圖請求，把同款載具套在全場檢查遠近比例。兩款各取 30 次畫面更新，間隔中位數均為 18.0 ms、P95 為 18.1 ms。此測量限測試機，含合成好的角色貼圖，沒有測正式的動態圖層效能。尚待整合席接線、驗收不同車種同場、連線同步、實機手機幀時間及快取更新。未改遊戲程式、入口或正式站。

## 1220j 追加：合併版坐騎、神轎、跑步幀

- 玩命關頭不再分普通／混亂兩版：一開始開普通車，路上兩排坐騎盲盒（約 s=214、728），吃到隨機變山豬、步輪車或神轎。
- 山豬、步輪車跑步幀改用 Flow（nano3）以原圖為參考重畫腿部：兩款五視角各 4 幀，依行進距離換幀（world3d CXGAIT）。
- 神轎：四名轎班（黃色立領對襟上衣、黃褲、黃帽、球鞋），粉紅轎頂、紅金轎身。五視角各 2 幀交替跨步（-2 為另一腳）。f／fl 視角在轎窗內合成角色上半身（seats.json 的 7 元素格式：錨點 x、y，轎窗裁切框 x0、y0、x1、y1，上半身高），b／br 不畫角色。神轎隨時左右、前後晃，加速、衝信徒、被撞時晃幅加大。
- 信徒 pray.webp：三人一排面向馬路／鏡頭叩頭。8+9 gang／gang-2：民生地下道前兩排六人攔轎。
- 坐騎頭頂不再顯示徽章或狀態圖示（fx-bolt、fx-pant、fx-eat 已刪除），badge-* 只用在路上的盲盒。
- 原圖由 Flow 產出，以洋紅背景去背（tools/artkit/post.py key_bg），沒有上傳任何真人照片。

| 檔案 | 寬 × 高 | Bytes |
|---|---:|---:|
| `art/kart/chaos/boar-b-2.webp` | 356 × 512 | 11,862 |
| `art/kart/chaos/boar-b-3.webp` | 356 × 512 | 11,464 |
| `art/kart/chaos/boar-b-4.webp` | 356 × 512 | 11,622 |
| `art/kart/chaos/boar-br-2.webp` | 356 × 512 | 14,464 |
| `art/kart/chaos/boar-br-3.webp` | 356 × 512 | 14,270 |
| `art/kart/chaos/boar-br-4.webp` | 356 × 512 | 13,714 |
| `art/kart/chaos/boar-f-2.webp` | 356 × 512 | 15,322 |
| `art/kart/chaos/boar-f-3.webp` | 356 × 512 | 13,968 |
| `art/kart/chaos/boar-f-4.webp` | 356 × 512 | 14,198 |
| `art/kart/chaos/boar-fl-2.webp` | 356 × 512 | 16,110 |
| `art/kart/chaos/boar-fl-3.webp` | 356 × 512 | 15,832 |
| `art/kart/chaos/boar-fl-4.webp` | 356 × 512 | 15,426 |
| `art/kart/chaos/boar-l-2.webp` | 356 × 512 | 16,282 |
| `art/kart/chaos/boar-l-3.webp` | 356 × 512 | 15,658 |
| `art/kart/chaos/boar-l-4.webp` | 356 × 512 | 15,340 |
| `art/kart/chaos/jiao-b-2.webp` | 512 × 512 | 49,606 |
| `art/kart/chaos/jiao-b.webp` | 512 × 512 | 49,552 |
| `art/kart/chaos/jiao-br-2.webp` | 512 × 512 | 65,012 |
| `art/kart/chaos/jiao-br.webp` | 512 × 512 | 68,230 |
| `art/kart/chaos/jiao-f-2.webp` | 512 × 512 | 56,996 |
| `art/kart/chaos/jiao-f.webp` | 512 × 512 | 59,404 |
| `art/kart/chaos/jiao-fl-2.webp` | 512 × 512 | 68,332 |
| `art/kart/chaos/jiao-fl.webp` | 512 × 512 | 68,350 |
| `art/kart/chaos/jiao-l-2.webp` | 512 × 512 | 66,916 |
| `art/kart/chaos/jiao-l.webp` | 512 × 512 | 67,696 |
| `art/kart/chaos/walker-b-3.webp` | 356 × 512 | 18,244 |
| `art/kart/chaos/walker-b-4.webp` | 356 × 512 | 17,250 |
| `art/kart/chaos/walker-br-3.webp` | 356 × 512 | 19,738 |
| `art/kart/chaos/walker-br-4.webp` | 356 × 512 | 19,500 |
| `art/kart/chaos/walker-f-3.webp` | 356 × 512 | 16,394 |
| `art/kart/chaos/walker-f-4.webp` | 356 × 512 | 16,498 |
| `art/kart/chaos/walker-fl-3.webp` | 356 × 512 | 19,174 |
| `art/kart/chaos/walker-fl-4.webp` | 356 × 512 | 22,360 |
| `art/kart/chaos/walker-l-3.webp` | 356 × 512 | 17,288 |
| `art/kart/chaos/walker-l-4.webp` | 356 × 512 | 16,080 |
| `art/kart/chaos/pray.webp` | 384 × 192 | 19,780 |
| `art/kart/chaos/gang.webp` | 256 × 320 | 22,230 |
| `art/kart/chaos/gang-2.webp` | 256 × 320 | 21,242 |
| `art/kart/chaos/badge-jiao.webp` | 128 × 128 | 9,604 |

本段共 39 張有損 WebP（q90）。
## 1220k 追加：速度表、狀態廣播、載入

- 速度表（卡丁車＝8 格，一格 = Q.KART.vmax ÷ 8，vmax 24→20 m/s）：卡丁車 8、加速（氮氣／咖啡／加速帶／甩尾／落地）+1 格、跳台飛天 +2 格；步輪車 3、山豬 7、神轎 5、神轎衝信徒 7。加速改成「加格數」（Q.KART.boostAdd、flyAdd），不再乘倍率，任何坐騎加速都多同樣的格數。限速牌仍是 60 km/h（照 vmax 換算）。
- 狀態：原本常駐的「轎班穩穩抬著走」等狀態列拿掉；狀態一變才在預警條下面喊一句 2.6 秒的口語大字（例：前方有信徒！轎班控制不住衝過去啦～／是肉！山豬不聽騎士使喚啦！）。變身、攔轎、起飛、落地、神明保佑沿用畫面中間的 kpop，不重複喊。體力、野性／收韁改顯示在速度表上方的量條。
- 預警條：黃黑施工條紋框、輕微脈動，文字縮短為「🛵 42 公尺 三寶！」。
- 事件圖、豬肉、限速牌、道具箱、坐騎盲盒放大約 1.3 倍。
- 載入：進玩命關頭選單／選角／大廳就開始下載 changhua.bin 與事件圖；坐騎只先載每個角度第一幀，步態後續幀用到才載；24 張舊的無損 WebP 改成有損 q88（2.3 MB → 0.6 MB，透明邊界保留）。

## 九人個人技（2026-12-20，1220o，任務 085）

規則在 `js/kart-powers.js`（`Q.KPOWERS` 數值表、`Q.kpow` 邏輯），只在獨立賽（`st.cx`）生效，房主權威、狀態跟著快照同步。測試：`test/kart-powers.test.js`。

- 按鍵：鍵盤 G（`K.S`）；觸控把原本第二顆加速鍵換成技能徽章，加速鍵改成火焰箭頭圖、存兩格標 2。
- 冷卻：開跑時 3 秒（倒數期間不轉），之後依角色 16～20 秒。
- 速度用「格」：一格＝該載具極速的 1/8，照載具比例加減（步輪車、山豬、神轎的差距保留），最低不低於 1/4。

| 角色 | 技能 | 效果 | 時長 | 冷卻 |
|---|---|---|---|---|
| 雯雯 | 飛天特斯拉 | +2 格、浮空，香蕉皮、三寶、行人、連環車禍都碰不到 | 3 秒 | 16 |
| 牛牛 | 酒駕上路 | +1 格、無敵，撞到人對方打轉被撞飛，警察、8+9 攔不住 | 3 秒 | 18 |
| 沛董 | 論命 | 30 公尺內對手抽大吉 +2／吉 +1／平／凶 −1／大凶 −2 | 4 秒 | 18 |
| 小昕 | 車膜強光 | 28 公尺內對手畫面一次漸白（不閃爍），電腦 −1 格 | 1.8 秒 | 18 |
| 小闲 | 豆花掐倒 | 沿路灑豆花（每 0.2 秒一灘、留 8 秒），別人踩到輕打滑 | 2.5 秒 | 16 |
| 阿米 | AI 代跑 | 自動駕駛、+2 格 | 3 秒 | 16 |
| 靖雯 | 超速審件 | 60 公尺內前車依序自動追、+2 格；真的超過才蓋「補件」−1 格 1 秒 | 最多 4 秒 | 18 |
| 凱哥 | 瞬間移動 | 沿賽道往前 35 公尺（不超過終點、不進分隔島） | 瞬間 | 20 |
| 琪琪 | 辣妹狂飆 | 28 公尺內對手 −1 格 | 3 秒 | 18 |

美術沿用 Codex 已生成的圖集切圖，放在 `art/kart/powers/`（九顆技能徽章、boost 加速圖、特效圖、九張受害驚嚇臉）。自己車上不疊頭頂圖示，改由畫面中間的徽章與公共廣播提示。選角與大廳在卡丁車模式顯示個人技介紹，角色圖換成坐在專車上的八角度旋轉圖（可拖曳，減少動態時不自動轉）。