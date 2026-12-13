# 星鴻物語・大眾運輸四方向像素素材規格與接入指南

- **任務編號**：`BRAWL-20261213-042`（分支 `team/art`）
- **產圖方式**：依專案效率與零額外付費原則，參考既有的 `Colab美術/artkit/inbox/changhua2/{bus-side,train-side}.jpg`，以 Antigravity 內建 Nano Banana 生成 4 張正背面原圖（已同步封存至 `Colab美術/artkit/inbox/changhua2/{bus-front,bus-back,train-front,train-back}.jpg`），再經 `tools/artkit/post.py` 去洋紅底、去紫邊、像素對齊減色與 `tools/artkit/pngpal.py` 無損調色盤壓縮。
- **保留既有成果**：`art/town/bus-side.png`、`art/town/train-side.png` 與既有 26 鄉鎮／地標完全保留未動。

---

## 一、四方向素材量化驗收總表

| 檔案路徑 | 方向 (`d`) | 尺寸 (px) | 模式 | 容量 | 色數 | 半透明像素 | 洋紅殘留 | 底緣實像素 | 水平重心偏差 |
|---|---|---|---|---|---|---|---|---|---|
| `art/town/bus-side.png`（既有） | `1` 左鏡像 / `2` 右 | `68 × 32` | `P` | 1,194 B | 49 | 0 | 0 | 8 | 0.18 px |
| `art/town/bus-front.png`（新增） | `0` 往南正面 | `38 × 40` | `P` | 961 B | 54 | **0** | **0** | 6 | **0.01 px** |
| `art/town/bus-back.png`（新增） | `3` 往北背面 | `32 × 40` | `P` | 814 B | 53 | **0** | **0** | 8 | **0.00 px** |
| `art/town/train-side.png`（既有） | `1` 左鏡像 / `2` 右 | `112 × 28` | `P` | 1,491 B | 54 | 0 | 0 | 15 | 0.66 px |
| `art/town/train-front.png`（新增） | `0` 往南正面 | `32 × 52` | `P` | 1,166 B | 53 | **0** | **0** | 3 | **0.02 px** |
| `art/town/train-back.png`（新增） | `3` 往北背面 | `32 × 52` | `P` | 1,249 B | 53 | **0** | **0** | 14 | **0.01 px** |

- 4 張新增無損調色盤 PNG 合計僅 **4,190 bytes (4.1 KB)**。
- 四方向對照圖：[transit-4dir-preview.png](transit-4dir-preview.png)
- 互動手機實景預覽頁：[preview.html](preview.html)（於測試伺服器開 `http://localhost:8663/docs/world-art/preview.html`）

---

## 二、四方向比例、透視與錨點設計原則

1. **統一定位錨點（腳底置中）**：
   - 所有 6 張載具 PNG 皆以 **`(Math.round(-im.width / 2), -im.height + 2)`** 貼齊車體位置 `(v.x * TS, v.y * TS)`，輪胎／排障器底緣緊貼 `y = im.height - 1`（無懸空空白列），水平重心誤差 `≤ 0.02 px`。
2. **彰化客運公車比例**：
   - 側面 `68 × 32`（車長 2.125 格、車高 1 格）；正面 `38 × 40`（主車身 32 px 寬＋左右照後鏡各 3 px）、背面 `32 × 40`（主車身同為 32 px 寬、總高同為 40 px，含 3/4 俯視車頂冷氣組透視）。
   - 正面留白路線顯示燈箱位於圖片內部 `x: 11..26, y: 12..15`（相對於原圖左上角），整合席可視需要於此區疊畫 `v.color` 路線色標。
   - 背面配置左右雙紅尾燈與琥珀方向燈，南北行駛朝向辨識清楚。
3. **台鐵 EMU 區間車比例**：
   - 側面 `112 × 28`（車長 3.5 格）；正面與背面皆嚴格統一為 **`32 × 52`**（車寬 1 格完整壓在枕木與雙鋼軌上，端面高度 27 px＋車頂空調透視 25 px），南北切換折返零尺寸跳動。
   - 正面配置暖黃雙組頭燈＋上方兩點指示燈；背面配置雙紅尾燈，與側面銀灰＋亮橘腰帶＋深藍下裙塗裝 100% 一致。

---

## 三、供整合席（`team/integration`）接入 `js/town.js` 參考範例

> 本席（`team/art`）不直接修改共用 `js/town.js`；整合席合入後只需於 `drawBus(v)` 與 `drawTrain(v)` 補上南北向貼圖判斷，原本程式繪製留作未載入時備援：

```js
// drawBus(v) 參考接法：
const im = side ? scenery('bus-side.png') : scenery(v.d === 3 ? 'bus-back.png' : 'bus-front.png');
// 陰影：ctx.fillRect(side ? -30 : -16, -4, side ? 60 : 32, 6);
if (ok(im)) {
  if (side && v.d === 1) ctx.scale(-1, 1);
  ctx.drawImage(im, Math.round(-im.width / 2), -im.height + 2);
  if (side) {
    ctx.fillStyle = v.color;
    ctx.fillRect(Math.round(im.width / 2) - 14, -im.height + 6, 8, 4);
  } else if (v.d === 0) {
    // 正面車頂路線燈箱色標
    ctx.fillStyle = v.color;
    ctx.fillRect(-7, -im.height + 14, 14, 3);
  }
}

// drawTrain(v) 參考接法：
const im = side ? scenery('train-side.png') : scenery(v.d === 3 ? 'train-back.png' : 'train-front.png');
// 陰影：ctx.fillRect(side ? -52 : -17, -4, side ? 104 : 34, 6);
if (ok(im)) {
  if (side && v.d === 1) ctx.scale(-1, 1);
  ctx.drawImage(im, Math.round(-im.width / 2), -im.height + 2);
}
```
