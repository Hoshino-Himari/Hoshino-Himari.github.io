'use client';

import { ChangeEvent, DragEvent, PointerEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CATEGORIES, FILTERS, type FilterCategory } from './filters';
import { canvasToBlob, DEFAULT_ADJUSTMENTS, loadImageFile, renderFiltered, type AdjustmentState } from './image-engine';

const MAX_FILE = 20 * 1024 * 1024;
const MAX_PIXELS = 24_000_000;
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];
const SLIDERS: { key: keyof AdjustmentState; label: string; min: number; max: number }[] = [
  { key: 'intensity', label: '濾鏡強度', min: 0, max: 100 }, { key: 'exposure', label: '曝光', min: -100, max: 100 },
  { key: 'contrast', label: '對比', min: -100, max: 100 }, { key: 'saturation', label: '飽和度', min: -100, max: 100 },
  { key: 'temperature', label: '色溫', min: -100, max: 100 }, { key: 'fade', label: '淡化', min: 0, max: 100 },
];
type LoadedImage = { source: ImageBitmap | HTMLImageElement; width: number; height: number; name: string; type: string; custom: boolean };

export default function Home() {
  const [image, setImage] = useState<LoadedImage | null>(null);
  const [category, setCategory] = useState<FilterCategory>('人像');
  const [adjustments, setAdjustments] = useState<AdjustmentState>(DEFAULT_ADJUSTMENTS);
  const [compare, setCompare] = useState(false); const [split, setSplit] = useState(50); const [draggingSplit, setDraggingSplit] = useState(false);
  const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null); const canvasRef = useRef<HTMLCanvasElement>(null); const originalRef = useRef<HTMLCanvasElement>(null); const stageRef = useRef<HTMLDivElement>(null);
  const selected = FILTERS.find((filter) => filter.id === adjustments.filterId) || FILTERS[1];
  const visibleFilters = useMemo(() => FILTERS.filter((filter) => filter.category === category), [category]);

  const paint = useCallback(() => {
    if (!image || !canvasRef.current || !originalRef.current) return;
    renderFiltered(image.source, image.width, image.height, canvasRef.current, selected, adjustments);
    renderFiltered(image.source, image.width, image.height, originalRef.current, selected, { ...DEFAULT_ADJUSTMENTS, filterId: selected.id });
  }, [image, selected, adjustments]);

  useEffect(() => {
    let cancelled = false; const sample = new Image();
    sample.onload = () => { if (!cancelled) setImage({ source: sample, width: sample.naturalWidth, height: sample.naturalHeight, name: 'filterroom-sample', type: 'image/jpeg', custom: false }); };
    sample.onerror = () => setNotice('GPT Image 2 範例照片尚未加入，請先上傳你的照片開始體驗。'); sample.src = '/sample-fitness.jpg';
    return () => { cancelled = true; };
  }, []);
  useEffect(() => { paint(); }, [paint]);

  const pickFile = async (file?: File) => {
    if (!file) return; setNotice('');
    if (!ACCEPTED.includes(file.type)) return setNotice('目前僅支援 JPEG、PNG 與 WebP，HEIC 或 RAW 請先轉檔。');
    if (file.size > MAX_FILE) return setNotice('照片超過 20 MB，請選擇較小的檔案。');
    setBusy(true);
    try {
      let { bitmap, width, height } = await loadImageFile(file);
      if (width * height > MAX_PIXELS) {
        const scale = Math.sqrt(MAX_PIXELS / (width * height)); const resized = document.createElement('canvas'); resized.width = Math.round(width * scale); resized.height = Math.round(height * scale);
        resized.getContext('2d')?.drawImage(bitmap, 0, 0, resized.width, resized.height); bitmap.close(); bitmap = await createImageBitmap(resized); width = bitmap.width; height = bitmap.height;
        setNotice('照片已等比例縮小至 2400 萬像素，以確保流暢處理。');
      }
      if (image?.source instanceof ImageBitmap) image.source.close();
      setImage({ source: bitmap, width, height, name: file.name.replace(/\.[^.]+$/, ''), type: file.type, custom: true });
      setAdjustments({ ...DEFAULT_ADJUSTMENTS, intensity: 70 });
    } catch { setNotice('無法讀取這張照片，檔案可能已損壞或格式不完整。'); } finally { setBusy(false); }
  };
  const chooseFilter = (id: string) => setAdjustments((state) => ({ ...state, filterId: id, intensity: state.intensity === 0 ? 70 : state.intensity }));
  const exportImage = async () => {
    if (!image) return; setBusy(true);
    try {
      const canvas = document.createElement('canvas'); renderFiltered(image.source, image.width, image.height, canvas, selected, adjustments, Math.max(image.width, image.height));
      const png = image.type === 'image/png'; const url = URL.createObjectURL(await canvasToBlob(canvas, png ? 'image/png' : 'image/jpeg'));
      const link = document.createElement('a'); link.href = url; link.download = `filterroom-${image.name}-${selected.name}.${png ? 'png' : 'jpg'}`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
      setNotice('成品已下載，你可以繼續試試其他風格。');
    } catch { setNotice('下載時發生錯誤，請稍後再試。'); } finally { setBusy(false); }
  };
  const updateSplit = (event: PointerEvent<HTMLDivElement>) => { if (!draggingSplit || !stageRef.current) return; const rect = stageRef.current.getBoundingClientRect(); setSplit(Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100))); };
  const goStudio = () => document.getElementById('studio')?.scrollIntoView({ behavior: 'smooth' });
  const onInput = (e: ChangeEvent<HTMLInputElement>) => pickFile(e.target.files?.[0]); const onDrop = (e: DragEvent) => { e.preventDefault(); pickFile(e.dataTransfer.files?.[0]); };

  return <main>
    <header className="topbar"><a className="brand" href="#top"><b>F</b><span>濾光室<small>FILTERROOM</small></span></a><nav><a href="#looks">濾鏡風格</a><a href="#how">使用方式</a><a href="#privacy">隱私</a></nav><button onClick={goStudio}>開始調色</button></header>

    <section id="top" className="hero"><div className="hero-copy"><p className="eyebrow">24 款原創濾鏡・完全免費</p><h1>讓每張照片，<br />找到它的<em>光。</em></h1><p className="lead">不用下載 App，不用建立帳號。上傳照片、一鍵套用、即時微調，你的影像全程留在自己的裝置裡。</p><div className="hero-actions"><button className="primary" onClick={() => fileRef.current?.click()}>＋　上傳我的照片</button><button className="secondary" onClick={goStudio}>用範例照試玩</button></div><div className="trust"><span>✓ 免登入</span><span>✓ 無浮水印</span><span>✓ 照片不上傳</span></div></div>
      <div className="hero-visual"><div className="hero-frame">{image ? <HeroCanvas image={image} /> : <div className="photo-await"><small>IMAGE 02</small><strong>範例照片<br />準備中</strong></div>}<i>LIGHT / COLOR / STORY</i></div><div className="floating-card"><span />自然膚色 <b>00</b></div></div>
    </section>

    <section id="studio" className="studio-section"><div className="section-heading"><div><p className="eyebrow">THE FILTER STUDIO</p><h2>你的照片，你的色調。</h2></div><p>選一種風格，再微調成自己的樣子。</p></div>
      <div className="studio-shell"><aside className="category-rail"><p>風格分類</p>{CATEGORIES.map((item, index) => <button key={item} className={category === item ? 'active' : ''} onClick={() => setCategory(item)}><span>0{index + 1}</span>{item}</button>)}<div className="privacy-mini"><b>◉</b><span><strong>100% 裝置端處理</strong><small>照片不會離開你的瀏覽器</small></span></div></aside>
        <div className="workspace"><div className="workspace-toolbar"><div><span className="status-dot" />{image?.custom ? image.name : 'GPT Image 2 範例照片'}</div><div><button onPointerDown={() => setCompare(true)} onPointerUp={() => setCompare(false)} onPointerLeave={() => setCompare(false)}>按住看原圖</button><button onClick={() => setAdjustments({ ...DEFAULT_ADJUSTMENTS, filterId: selected.id })}>重設</button><button onClick={() => fileRef.current?.click()}>換照片</button></div></div>
          <div ref={stageRef} className={`canvas-stage ${!image ? 'empty' : ''}`} onDragOver={(e) => e.preventDefault()} onDrop={onDrop} onPointerMove={updateSplit} onPointerUp={() => setDraggingSplit(false)}>
            {image ? <><canvas ref={canvasRef} className="preview-canvas" /><div className="original-layer" style={{ clipPath: compare ? 'inset(0)' : `inset(0 ${100 - split}% 0 0)` }}><canvas ref={originalRef} className="preview-canvas" /></div>{!compare && <button aria-label="拖曳比較原圖與濾鏡" className="split-handle" style={{ left: `${split}%` }} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setDraggingSplit(true); }}><span>‹ ›</span></button>}<span className="image-label original">原圖</span><span className="image-label after">{selected.name}</span></> : <button className="dropzone" onClick={() => fileRef.current?.click()}>＋<strong>拖放照片到這裡</strong><span>或點擊選擇 JPEG、PNG、WebP</span></button>}
          </div>{notice && <p className="notice" role="status">{notice}</p>}
          <div className="filter-strip"><div className="strip-title"><span>{category}</span><small>4 LOOKS</small></div><div className="filter-cards">{visibleFilters.map((filter) => <button key={filter.id} className={selected.id === filter.id ? 'active' : ''} onClick={() => chooseFilter(filter.id)}><span className="swatch" style={{ background: `linear-gradient(145deg, ${filter.accent}, #252525)` }}>{filter.name.slice(0, 1)}</span><strong>{filter.name}</strong><small>{filter.description}</small></button>)}</div></div>
        </div>
        <aside className="adjust-panel"><div className="panel-title"><span>精細調整</span><small>ADJUSTMENTS</small></div>{SLIDERS.map((s) => <label key={s.key}><span>{s.label}<output>{adjustments[s.key]}</output></span><input type="range" min={s.min} max={s.max} value={adjustments[s.key]} onChange={(e) => setAdjustments((state) => ({ ...state, [s.key]: Number(e.target.value) }))} /></label>)}<button className="download" onClick={exportImage} disabled={!image || busy}>{busy ? '處理中…' : '下載成品'}<span>↓</span></button><p>JPG 92% 高畫質・PNG 保留透明背景</p></aside></div>
    </section>

    <section id="looks" className="looks-section"><div className="section-heading light"><div><p className="eyebrow">SIX SIGNATURE MOODS</p><h2>六種風格，二十四種光。</h2></div><p>從真實膚色到深邃電影感，每一款都為不同故事而調製。</p></div><div className="look-grid">{CATEGORIES.map((item, index) => { const group = FILTERS.filter((f) => f.category === item); return <button key={item} onClick={() => { setCategory(item); goStudio(); }}><span>0{index + 1}</span><div style={{ background: `linear-gradient(135deg, ${group[0].accent}, ${group[2].accent}, #151515)` }} /><h3>{item}</h3><p>{group.map((f) => f.name).join('・')}</p><b>探索風格 ↗</b></button>; })}</div></section>
    <section id="how" className="how-section"><p className="eyebrow">THREE SIMPLE STEPS</p><h2>三步驟，完成你的作品。</h2><div className="steps"><article><span>01</span><i>＋</i><h3>上傳照片</h3><p>拖放或選擇裝置裡的照片，支援 JPEG、PNG 與 WebP。</p></article><article><span>02</span><i>◐</i><h3>選擇與微調</h3><p>即時試套 24 款濾鏡，再調整強度、光線與色彩。</p></article><article><span>03</span><i>↓</i><h3>高畫質下載</h3><p>保留可用解析度輸出，乾淨無浮水印。</p></article></div></section>
    <section id="privacy" className="privacy-section"><div><p className="eyebrow">PRIVATE BY DESIGN</p><h2>你的照片，<br />只有你看得到。</h2></div><div><p>所有濾鏡運算都直接在你的瀏覽器裡完成。照片不會上傳到伺服器，也不會被儲存或拿去訓練模型。</p><ul><li><span>01</span>不需建立帳號</li><li><span>02</span>沒有雲端儲存</li><li><span>03</span>關閉頁面即清除</li></ul></div></section>
    <section className="faq"><p className="eyebrow">QUESTIONS, ANSWERED</p><h2>常見問題</h2><details open><summary>濾鏡會降低照片畫質嗎？<span>＋</span></summary><p>預覽會為了速度縮小，但下載時會使用照片的原始可用解析度處理；超過 2400 萬像素時才會等比例縮小。</p></details><details><summary>我的照片會被上傳或保存嗎？<span>＋</span></summary><p>不會。照片與所有運算都只存在你的瀏覽器記憶體，重新整理或關閉頁面後即清除。</p></details><details><summary>為什麼不支援 HEIC 或 RAW？<span>＋</span></summary><p>這些格式在瀏覽器中的支援不一致。請先轉成 JPEG、PNG 或 WebP，再上傳使用。</p></details></section>
    <footer><a className="brand" href="#top"><b>F</b><span>濾光室<small>FILTERROOM</small></span></a><p>讓每張照片，找到它的光。</p><span>© 2026 FILTERROOM</span></footer>
    <input ref={fileRef} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={onInput} />
  </main>;
}

function HeroCanvas({ image }: { image: LoadedImage }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const canvas = ref.current; if (!canvas) return; canvas.width = 720; canvas.height = 900; const ctx = canvas.getContext('2d'); if (!ctx) return; const scale = Math.max(720 / image.width, 900 / image.height); const w = image.width * scale, h = image.height * scale; ctx.drawImage(image.source, (720 - w) / 2, (900 - h) / 2, w, h); }, [image]);
  return <canvas ref={ref} />;
}
