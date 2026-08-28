'use client';

import { ChangeEvent, DragEvent, PointerEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FILTERS, FILTER_TAB_LABELS, FILTER_TABS, POPULAR_FILTERS, type FilterPreset, type FilterTab } from './filters';
import { canvasToBlob, DEFAULT_ADJUSTMENTS, loadImageFile, renderFiltered, type AdjustmentState } from './image-engine';

const MAX_FILE = 20 * 1024 * 1024;
const MAX_PIXELS = 24_000_000;
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];
const INTENSITY_SLIDER: SliderDefinition = { key: 'intensity', label: 'Intensity', min: 0, max: 100 };
const ADVANCED_SLIDERS: SliderDefinition[] = [
  { key: 'exposure', label: '曝光', min: -100, max: 100 },
  { key: 'contrast', label: '對比', min: -100, max: 100 },
  { key: 'saturation', label: '飽和度', min: -100, max: 100 },
  { key: 'temperature', label: '色溫', min: -100, max: 100 },
  { key: 'fade', label: '淡化', min: 0, max: 100 },
];

type SliderDefinition = { key: keyof AdjustmentState; label: string; min: number; max: number };
type LoadedImage = { source: ImageBitmap | HTMLImageElement; width: number; height: number; name: string; type: string; custom: boolean };

export default function Home() {
  const [image, setImage] = useState<LoadedImage | null>(null);
  const [tab, setTab] = useState<FilterTab>('popular');
  const [adjustments, setAdjustments] = useState<AdjustmentState>(DEFAULT_ADJUSTMENTS);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [compare, setCompare] = useState(false);
  const [split, setSplit] = useState(18);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const [imageFrame, setImageFrame] = useState({ left: 0, width: 0, stageWidth: 0 });
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const originalRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const selected = FILTERS.find((filter) => filter.id === adjustments.filterId) || FILTERS[0];
  const visibleFilters = useMemo(() => tab === 'popular' ? POPULAR_FILTERS : FILTERS.filter((filter) => filter.category === tab), [tab]);
  const tabLabel = FILTER_TAB_LABELS[tab];

  const paint = useCallback(() => {
    if (!image || !canvasRef.current || !originalRef.current) return;
    renderFiltered(image.source, image.width, image.height, canvasRef.current, selected, adjustments);
    renderFiltered(image.source, image.width, image.height, originalRef.current, selected, { ...DEFAULT_ADJUSTMENTS, filterId: selected.id });
  }, [image, selected, adjustments]);

  useEffect(() => {
    let cancelled = false;
    const sample = new Image();
    sample.onload = () => {
      if (!cancelled) setImage({ source: sample, width: sample.naturalWidth, height: sample.naturalHeight, name: 'filterroom-sample', type: 'image/png', custom: false });
    };
    sample.onerror = () => setNotice('範例照載入失敗，請上傳自己的照片。');
    sample.src = '/sample-fitness.png';
    return () => { cancelled = true; };
  }, []);

  useEffect(() => { paint(); }, [paint]);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    const updateImageFrame = () => {
      const stageRect = stage.getBoundingClientRect();
      const canvasRect = canvas.getBoundingClientRect();
      setImageFrame((previous) => {
        const next = { left: canvasRect.left - stageRect.left, width: canvasRect.width, stageWidth: stageRect.width };
        return previous.left === next.left && previous.width === next.width && previous.stageWidth === next.stageWidth ? previous : next;
      });
    };
    updateImageFrame();
    const observer = new ResizeObserver(updateImageFrame);
    observer.observe(stage);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [image]);

  const pickFile = async (file?: File) => {
    if (!file) return;
    setNotice('');
    if (!ACCEPTED.includes(file.type)) { setNotice('目前僅支援 JPEG、PNG 與 WebP。'); return; }
    if (file.size > MAX_FILE) { setNotice('照片超過 20 MB，請選擇較小的檔案。'); return; }
    setBusy(true);
    try {
      let { bitmap, width, height } = await loadImageFile(file);
      if (width * height > MAX_PIXELS) {
        const scale = Math.sqrt(MAX_PIXELS / (width * height));
        const resized = document.createElement('canvas');
        resized.width = Math.round(width * scale);
        resized.height = Math.round(height * scale);
        resized.getContext('2d')?.drawImage(bitmap, 0, 0, resized.width, resized.height);
        bitmap.close();
        bitmap = await createImageBitmap(resized);
        width = bitmap.width;
        height = bitmap.height;
        setNotice('照片已等比例縮小至 2400 萬像素。');
      }
      if (image?.source instanceof ImageBitmap) image.source.close();
      setImage({ source: bitmap, width, height, name: file.name.replace(/\.[^.]+$/, ''), type: file.type, custom: true });
      setAdjustments({ ...DEFAULT_ADJUSTMENTS, filterId: selected.id, intensity: selected.defaultIntensity });
    } catch { setNotice('無法讀取這張照片，請確認檔案沒有損壞。'); }
    finally { setBusy(false); }
  };

  const chooseFilter = (id: string) => setAdjustments((state) => {
    const nextPreset = FILTERS.find((filter) => filter.id === id) || FILTERS[0];
    return { ...state, filterId: nextPreset.id, intensity: nextPreset.defaultIntensity };
  });

  const chooseTab = (nextTab: FilterTab) => {
    const first = nextTab === 'popular' ? POPULAR_FILTERS[0] : FILTERS.find((filter) => filter.category === nextTab);
    if (!first) return;
    setTab(nextTab);
    setAdjustments((state) => ({ ...state, filterId: first.id, intensity: first.defaultIntensity }));
  };

  const reset = () => {
    setTab('popular');
    setAdvancedOpen(false);
    setAdjustments(DEFAULT_ADJUSTMENTS);
  };

  const exportImage = async () => {
    if (!image) return;
    setBusy(true);
    try {
      const canvas = document.createElement('canvas');
      renderFiltered(image.source, image.width, image.height, canvas, selected, adjustments, Math.max(image.width, image.height));
      const png = image.type === 'image/png';
      const url = URL.createObjectURL(await canvasToBlob(canvas, png ? 'image/png' : 'image/jpeg'));
      const link = document.createElement('a');
      link.href = url;
      link.download = `filterroom-${image.name}-${selected.name}.${png ? 'png' : 'jpg'}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      setNotice('已下載成品。');
    } catch { setNotice('下載失敗，請再試一次。'); }
    finally { setBusy(false); }
  };

  const updateSplit = (event: PointerEvent<HTMLDivElement>) => {
    if (!draggingSplit || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    setSplit(Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100)));
  };
  const onInput = (event: ChangeEvent<HTMLInputElement>) => pickFile(event.target.files?.[0]);
  const onDrop = (event: DragEvent) => { event.preventDefault(); pickFile(event.dataTransfer.files?.[0]); };
  const renderSlider = (slider: SliderDefinition) => <label key={slider.key} className={slider.key === 'intensity' ? 'intensity-control' : undefined}>
    <span>{slider.label}<output>{adjustments[slider.key]}</output></span>
    <input aria-label={slider.label} type="range" min={slider.min} max={slider.max} value={adjustments[slider.key]} onChange={(event) => setAdjustments((state) => ({ ...state, [slider.key]: Number(event.target.value) }))} />
  </label>;

  return <main className="editor-app">
    <header className="editor-topbar">
      <a className="brand" href="#studio" aria-label="濾光室 Filterroom"><b>F</b><span>濾光室<small>FILTERROOM</small></span></a>
      <div className="topbar-center"><span className="live-dot" />線上濾鏡工作台 <small>36 LOOKS</small></div>
      <div className="topbar-actions"><button onClick={() => fileRef.current?.click()}>換照片</button><button className="top-download" onClick={exportImage} disabled={!image || busy}>下載成品 <span>↓</span></button></div>
    </header>

    <section id="studio" className="editor-layout">
      <aside className="category-rail">
        <div className="rail-label">FILTERS</div>
        <div className="category-tabs" role="tablist" aria-label="濾鏡分類">
          {FILTER_TABS.map((item, index) => <button key={item} role="tab" aria-selected={tab === item} className={tab === item ? 'active' : ''} onClick={() => chooseTab(item)}>
            <span>{item === 'popular' ? '★' : String(index).padStart(2, '0')}</span>{FILTER_TAB_LABELS[item]}
          </button>)}
        </div>
        <div className="rail-footer"><span>●</span>照片只在<br />你的裝置處理</div>
      </aside>

      <section className="workspace">
        <div className="workspace-toolbar"><div className="file-name"><span className="status-dot" />{image?.custom ? image.name : 'GPT Image 2・亞洲偶像範例照'}</div><div className="workspace-actions"><button onPointerDown={() => setCompare(true)} onPointerUp={() => setCompare(false)} onPointerLeave={() => setCompare(false)} onPointerCancel={() => setCompare(false)}>按住看原圖</button><button onClick={reset}>重設</button></div></div>
        <div ref={stageRef} className={`canvas-stage ${!image ? 'empty' : ''}`} onDragOver={(event) => event.preventDefault()} onDrop={onDrop} onPointerMove={updateSplit} onPointerUp={() => setDraggingSplit(false)}>
          {image ? <><canvas ref={canvasRef} className="preview-canvas" /><div className="original-layer" style={{ clipPath: compare || !imageFrame.width ? 'inset(0)' : `inset(0 ${Math.max(0, imageFrame.stageWidth - (imageFrame.left + imageFrame.width * split / 100))}px 0 0)` }}><canvas ref={originalRef} className="preview-canvas" /></div>{!compare && <button aria-label="拖曳比較原圖與濾鏡" className="split-handle" style={{ left: imageFrame.width ? `${imageFrame.left + imageFrame.width * split / 100}px` : '50%' }} onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); setDraggingSplit(true); }}><span>‹ ›</span></button>}<span className="image-label original">原圖</span><span className="image-label after">{selected.name}</span></> : <button className="dropzone" onClick={() => fileRef.current?.click()}>＋<strong>放入照片</strong><small>拖放或點擊上傳 JPEG、PNG、WebP</small></button>}
        </div>
        {notice && <p className="notice" role="status">{notice}</p>}
        <div className="filter-dock"><div className="dock-heading"><div><span className="eyebrow">{tabLabel}</span><strong>{tab === 'popular' ? '編輯室精選' : '熱門風格'}</strong></div><small>{visibleFilters.length.toString().padStart(2, '0')} LOOKS</small></div><div className="filter-cards">{visibleFilters.map((filter) => <FilterCard key={filter.id} filter={filter} image={image} active={selected.id === filter.id} onClick={() => chooseFilter(filter.id)} />)}</div></div>
      </section>

      <aside className={`adjust-panel ${advancedOpen ? 'advanced-open' : ''}`}>
        <div className="panel-header"><span>{selected.name}</span><small>ADJUSTMENTS</small></div>
        {renderSlider(INTENSITY_SLIDER)}
        <button className="advanced-toggle" aria-expanded={advancedOpen} onClick={() => setAdvancedOpen((open) => !open)}>進階調整 <span>{advancedOpen ? '收合 ↑' : '展開 ↓'}</span></button>
        {advancedOpen && <div className="advanced-controls">{ADVANCED_SLIDERS.map(renderSlider)}</div>}
        <button className="download" onClick={exportImage} disabled={!image || busy}>{busy ? '處理中…' : '下載成品'}<span>↓</span></button>
        <p className="format-note">JPG 92%・PNG 保留透明背景</p>
      </aside>
    </section>
    <input ref={fileRef} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={onInput} />
  </main>;
}

function FilterCard({ filter, image, active, onClick }: { filter: FilterPreset; image: LoadedImage | null; active: boolean; onClick: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !image) return;
    try { renderFiltered(image.source, image.width, image.height, canvas, filter, { ...DEFAULT_ADJUSTMENTS, filterId: filter.id, intensity: filter.defaultIntensity }, 360); } catch { /* image may be decoding */ }
  }, [image, filter]);
  return <button className={`filter-card ${active ? 'active' : ''}`} aria-label={`${filter.name} ${filter.nameEn}`} onClick={onClick}><span className="filter-thumb">{image ? <canvas ref={ref} /> : <i style={{ background: filter.accent }} />}</span><strong>{filter.name}</strong><small>{filter.nameEn}</small><em>{filter.description}</em></button>;
}
