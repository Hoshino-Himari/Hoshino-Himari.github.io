# 濾光室 Filterroom 2.0

純前端 WebGL GPU 3D LUT 暗房修圖工作站，100% 在瀏覽器本機處理相片，絕不上傳原圖、無浮水印。

線上網址：https://hoshino-himari.github.io/

## 主要功能

- **WebGL 3D LUT 即時渲染引擎**：60fps GPU 加速三線性 3D LUT 查表與即時 RGB 直方圖。
- **47 款真實開源底片與電影印片 3D LUT（含 16 款人像專項模擬）**：涵蓋 Kodak Portra 160 / 400 / 800（標準 / +1 過曝 / NC / VC）、Ektar 100、Kodachrome 64 / 25、Kodak 2383 / 2393、Fuji 3513 / 3510、Fuji Classic Chrome / Astia Soft / PRO Neg. Std & Hi / Nostalgic Neg / Reala Ace / Pro 400H / Provia / Velvia / Superia / Acros、Slay Portrait & Amber、Agfa Vista 200、Polaroid PX-680 / 669、Ilford HP5 Plus 400 / Delta 400、Kodak Tri-X 400 等經典底片實測 LUT，統一重採樣為輕量標準 `17×17×17` `.cube` 並採非同步延遲載入與記憶體快取。
- **膚色保護（Skin Protect 0–100）**：於 WebGL Shader 內建平滑 HSV 膚色偵測遮罩，套用任何強烈電影或底片風格 LUT 時皆可保護自然膚色，避免臉部發綠或過黃。
- **`.cube` 匯入與匯出**：支援拖放匯入外部標準 `.cube` 3D LUT，並可將目前調色匯出為 `33×33×33` `.cube` 檔。
- **主圖縮放平移與 Before / After 分割對比**：支援 50%–400% 縮放、拖曳平移與即時前後對比。
- **底片質感、相框與批次勾選 ZIP**：底片顆粒、柔焦光暈（Halation）、光學暗角、畫廊 / 拍立得 / 寬銀幕相框與石英日期印記，支援多圖個別勾選、全選 / 全不選 / 只選此張、一鍵單張下載與批次 ZIP 下載。

## 開源授權與致謝 (Credits & Licenses)

### 3D LUT 底片模擬庫
內建於 `public/luts/*.cube` 的 47 款真實底片與電影印片 3D LUT 皆經重採樣壓縮為 `17×17×17` `.cube` 格式使用，來源與授權如下：
- **[YahiaAngelo/Film-Luts](https://github.com/YahiaAngelo/Film-Luts)**（源自 [G'MIC](https://gmic.eu/) / Pat David Film Emulation Collection）— **MIT License**（完整條款見 [`public/luts/LICENSE-Film-Luts.txt`](./public/luts/LICENSE-Film-Luts.txt)）。
- **[slaycamera/luts](https://github.com/slaycamera/luts)**（`slay-05-portrait.cube`、`slay-01-amber.cube`）— **CC-BY-4.0**（授權說明見 [`public/luts/LICENSE-slaycamera-CC-BY-4.0.txt`](./public/luts/LICENSE-slaycamera-CC-BY-4.0.txt)）。
- **[abpy/FujifilmCameraProfiles](https://github.com/abpy/FujifilmCameraProfiles)**（`Nostalgic Neg`、`Reala Ace` sRGB 模擬）。

### 範例底圖
- `public/samples/film.jpg`：京都八坂通清晨街景，取材自 Wikimedia Commons Featured Picture（CC BY-SA 4.0）。
- `public/samples/portrait.jpg`：戶外自然光人像實拍，取材自 Wikimedia Commons / Unsplash（CC0）。
