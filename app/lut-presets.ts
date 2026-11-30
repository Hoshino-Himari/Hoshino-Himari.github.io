import {
  bakeRecipeToLut3D,
  createIdentityLut,
  parseCubeLut,
  type Lut3D,
  type LutRecipe,
} from './lut-engine';

export type PresetCategory =
  | 'featured'
  | 'film'
  | 'cinema'
  | 'japanese'
  | 'portrait'
  | 'vintage'
  | 'bw'
  | 'night'
  | 'custom';

export const CATEGORY_LIST: { id: PresetCategory; label: string }[] = [
  { id: 'featured', label: '精選' },
  { id: 'film', label: '底片模擬' },
  { id: 'cinema', label: '電影調色' },
  { id: 'japanese', label: '日系清新' },
  { id: 'portrait', label: '人像柔光' },
  { id: 'vintage', label: '復古懷舊' },
  { id: 'bw', label: '黑白銀鹽' },
  { id: 'night', label: '夜景氛圍' },
  { id: 'custom', label: '自訂 .cube' },
];

export type SampleCategory = Exclude<PresetCategory, 'featured' | 'custom'>;

export const CATEGORY_SAMPLES: Record<SampleCategory, { src: string; label: string }> = {
  film: { src: '/samples/film.jpg', label: '底片街景範例' },
  cinema: { src: '/samples/cinema.jpg', label: '電影黃昏範例' },
  japanese: { src: '/samples/japanese.jpg', label: '日系濱海範例' },
  portrait: { src: '/samples/portrait.jpg', label: '人像柔光範例' },
  vintage: { src: '/samples/vintage.jpg', label: '復古咖啡範例' },
  bw: { src: '/samples/bw.jpg', label: '黑白建築範例' },
  night: { src: '/samples/night.jpg', label: '雨夜霓虹範例' },
};

export function getSampleCategoryForPreset(preset: LutPreset): SampleCategory {
  if (preset.category === 'custom') return 'film';
  return preset.category;
}

export type LutPreset = {
  id: string;
  name: string;
  nameEn: string;
  category: Exclude<PresetCategory, 'featured'>;
  featured?: boolean;
  tag: string;
  description: string;
  defaultIntensity: number;
  lutUrl?: string;
  defaultGrain?: number;
  defaultHalation?: number;
  defaultVignette?: number;
  recipe?: LutRecipe;
  customLut?: Lut3D;
};

/**
 * 35 real-world film & cinema 3D LUTs resampled to 17×17×17 .cube from
 * YahiaAngelo/Film-Luts (G'MIC / Pat David Film Emulation Collection, MIT License).
 */
export const BUILTIN_PRESETS: LutPreset[] = [
  // ===================== 底片模擬 (Film) =====================
  {
    id: 'fuji-classic-chrome',
    name: '富士經典正片',
    nameEn: 'Fuji Classic Chrome',
    category: 'film',
    featured: true,
    tag: 'FUJI',
    description: '實測 X-Trans III 經典正片，紀實青藍天空與內斂沉穩暗部',
    defaultIntensity: 95,
    lutUrl: '/luts/fuji-classic-chrome.cube',
    defaultGrain: 12,
    defaultVignette: 8,
  },
  {
    id: 'kodak-portra-400',
    name: '柯達 Portra 400',
    nameEn: 'Kodak Portra 400',
    category: 'film',
    featured: true,
    tag: 'KODAK',
    description: '人像與日常封神負片，溫潤奶油高光與自然膚色還原',
    defaultIntensity: 95,
    lutUrl: '/luts/kodak-portra-400.cube',
    defaultGrain: 14,
  },
  {
    id: 'kodak-portra-160',
    name: '柯達 Portra 160',
    nameEn: 'Kodak Portra 160',
    category: 'film',
    tag: 'KODAK',
    description: '低感光度細膩階調，清透柔和高對比控制與乾淨色彩',
    defaultIntensity: 95,
    lutUrl: '/luts/kodak-portra-160.cube',
    defaultGrain: 8,
  },
  {
    id: 'kodak-portra-800',
    name: '柯達 Portra 800',
    nameEn: 'Kodak Portra 800',
    category: 'film',
    featured: true,
    tag: 'KODAK',
    description: '濃郁暖金高光與迷人飽和度，黃昏街拍與室內光影首選',
    defaultIntensity: 95,
    lutUrl: '/luts/kodak-portra-800.cube',
    defaultGrain: 18,
    defaultVignette: 10,
  },
  {
    id: 'kodak-ektar-100',
    name: '柯達 Ektar 100',
    nameEn: 'Kodak Ektar 100',
    category: 'film',
    tag: 'KODAK',
    description: '超細顆粒與高飽和鮮明紅藍表現，旅遊與風景攝影經典',
    defaultIntensity: 90,
    lutUrl: '/luts/kodak-ektar-100.cube',
    defaultGrain: 8,
  },
  {
    id: 'kodak-elite-200',
    name: '柯達 Elite 200',
    nameEn: 'Kodak Elite Color 200',
    category: 'film',
    tag: 'KODAK',
    description: '經典消費級暖陽膠卷，明亮琥珀色調與濃厚生活感',
    defaultIntensity: 92,
    lutUrl: '/luts/kodak-elite-200.cube',
    defaultGrain: 16,
  },
  {
    id: 'kodak-kodachrome-64',
    name: '柯達 Kodachrome 64',
    nameEn: 'Kodak Kodachrome 64',
    category: 'film',
    featured: true,
    tag: 'SLIDE',
    description: '國家地理傳奇反轉片，紮實暗部反差與經典深紅暖調',
    defaultIntensity: 95,
    lutUrl: '/luts/kodak-kodachrome-64.cube',
    defaultGrain: 12,
    defaultVignette: 10,
  },
  {
    id: 'fuji-provia-100f',
    name: '富士 Provia 100F',
    nameEn: 'Fuji Provia 100F',
    category: 'film',
    tag: 'SLIDE',
    description: '專業日光正片標準，極致通透清冷藍調與精準階調層次',
    defaultIntensity: 92,
    lutUrl: '/luts/fuji-provia-100f.cube',
    defaultGrain: 8,
  },
  {
    id: 'fuji-velvia-50',
    name: '富士 Velvia 50',
    nameEn: 'Fuji Velvia 50',
    category: 'film',
    tag: 'SLIDE',
    description: '風景大師御用高飽和反轉片，濃烈翠綠、寶藍與深邃反差',
    defaultIntensity: 88,
    lutUrl: '/luts/fuji-velvia-50.cube',
    defaultGrain: 6,
  },

  // ===================== 電影調色 (Cinema) =====================
  {
    id: 'kodak-2383',
    name: 'Kodak 2383 電影印片',
    nameEn: 'Kodak 2383 Print',
    category: 'cinema',
    featured: true,
    tag: 'CINEMA',
    description: '好萊塢院線標準拷貝印片，深邃青黑暗部與立體琥珀高光',
    defaultIntensity: 88,
    lutUrl: '/luts/kodak-2383.cube',
    defaultGrain: 12,
    defaultVignette: 16,
  },
  {
    id: 'kodak-2393',
    name: 'Kodak 2393 電影拷貝',
    nameEn: 'Kodak 2393 Print',
    category: 'cinema',
    tag: 'CINEMA',
    description: '高密度對比電影印片，濃郁戲劇張力與紮實陰影密度',
    defaultIntensity: 86,
    lutUrl: '/luts/kodak-2393.cube',
    defaultGrain: 12,
    defaultVignette: 18,
  },
  {
    id: 'fuji-3513',
    name: 'Fuji 3513 電影印片',
    nameEn: 'Fuji 3513 Print',
    category: 'cinema',
    featured: true,
    tag: 'CINEMA',
    description: '日系與亞洲藝術電影愛用拷貝，冷冽青綠陰影與細膩膚色',
    defaultIntensity: 88,
    lutUrl: '/luts/fuji-3513.cube',
    defaultGrain: 14,
    defaultHalation: 14,
    defaultVignette: 16,
  },
  {
    id: 'fuji-3510',
    name: 'Fuji 3510 電影拷貝',
    nameEn: 'Fuji 3510 Print',
    category: 'cinema',
    tag: 'CINEMA',
    description: '溫潤低調的富士院線印片，柔和反差與自然冷暖過渡',
    defaultIntensity: 88,
    lutUrl: '/luts/fuji-3510.cube',
    defaultGrain: 12,
    defaultVignette: 14,
  },

  // ===================== 日系清新 (Japanese) =====================
  {
    id: 'fuji-pro-400h',
    name: '富士 Pro 400H',
    nameEn: 'Fuji Pro 400H',
    category: 'japanese',
    featured: true,
    tag: 'FUJI',
    description: '日系清新代名詞，粉青通透高光、輕盈陰影與清涼空氣感',
    defaultIntensity: 95,
    lutUrl: '/luts/fuji-pro-400h.cube',
    defaultGrain: 10,
  },
  {
    id: 'fuji-astia-100f',
    name: '富士 Astia 100F',
    nameEn: 'Fuji Astia 100F',
    category: 'japanese',
    tag: 'FUJI',
    description: '柔和自然正片，細膩明暗過渡與乾淨清爽的夏日晴空',
    defaultIntensity: 92,
    lutUrl: '/luts/fuji-astia-100f.cube',
    defaultGrain: 8,
  },
  {
    id: 'fuji-superia-200',
    name: '富士 Superia 200',
    nameEn: 'Fuji Superia 200',
    category: 'japanese',
    tag: 'FUJI',
    description: '日常輕快日系底片，清澈青綠草木與明朗自然色調',
    defaultIntensity: 92,
    lutUrl: '/luts/fuji-superia-200.cube',
    defaultGrain: 12,
  },
  {
    id: 'fuji-superia-reala-100',
    name: '富士 Superia Reala 100',
    nameEn: 'Fuji Superia Reala 100',
    category: 'japanese',
    tag: 'FUJI',
    description: '四層感光傳奇底片，忠實通透還原自然光與細緻綠意',
    defaultIntensity: 92,
    lutUrl: '/luts/fuji-superia-reala-100.cube',
    defaultGrain: 8,
  },
  {
    id: 'fuji-160c',
    name: '富士 Pro 160C',
    nameEn: 'Fuji Pro 160C',
    category: 'japanese',
    tag: 'FUJI',
    description: '清透柔和商業人像與日常底片，乾淨藍綠與溫柔亮部',
    defaultIntensity: 94,
    lutUrl: '/luts/fuji-160c.cube',
    defaultGrain: 8,
  },

  // ===================== 人像柔光 (Portrait) =====================
  {
    id: 'fuji-pro-neg-std',
    name: '富士 PRO Neg. Std',
    nameEn: 'Fuji PRO Neg Std',
    category: 'portrait',
    featured: true,
    tag: 'FUJI',
    description: '柔光棚拍與自然光人像首選，柔和階調與溫潤奶油膚色',
    defaultIntensity: 95,
    lutUrl: '/luts/fuji-pro-neg-std.cube',
    defaultHalation: 12,
  },
  {
    id: 'fuji-pro-neg-hi',
    name: '富士 PRO Neg. Hi',
    nameEn: 'Fuji PRO Neg Hi',
    category: 'portrait',
    tag: 'FUJI',
    description: '時尚雜誌立體人像調色，俐落明暗反差同時保留柔美膚質',
    defaultIntensity: 92,
    lutUrl: '/luts/fuji-pro-neg-hi.cube',
    defaultGrain: 10,
    defaultVignette: 10,
  },
  {
    id: 'fuji-astia-soft',
    name: '富士 Astia 柔和',
    nameEn: 'Fuji Astia Soft',
    category: 'portrait',
    featured: true,
    tag: 'FUJI',
    description: 'X-Trans 人像專用柔和模式，粉嫩通透膚色與輕盈亮部過渡',
    defaultIntensity: 94,
    lutUrl: '/luts/fuji-astia-soft.cube',
    defaultHalation: 10,
  },
  {
    id: 'fuji-nostalgic-neg',
    name: '富士懷舊負片',
    nameEn: 'Fuji Nostalgic Neg',
    category: 'portrait',
    featured: true,
    tag: 'FUJI',
    description: '富士 GFX 經典琥珀高光與溫潤陰影，自帶日雜故事感人像調色',
    defaultIntensity: 90,
    lutUrl: '/luts/fuji-nostalgic-neg.cube',
    defaultGrain: 12,
    defaultHalation: 14,
  },
  {
    id: 'fuji-reala-ace',
    name: '富士 Reala Ace',
    nameEn: 'Fuji Reala Ace',
    category: 'portrait',
    tag: 'FUJI',
    description: '新一代忠實自然顯色模擬，立體階調與乾淨精準的亞洲人像膚色',
    defaultIntensity: 90,
    lutUrl: '/luts/fuji-reala-ace.cube',
    defaultGrain: 8,
  },
  {
    id: 'slay-portrait',
    name: 'Slay 柔光人像',
    nameEn: 'Slay 05 Portrait',
    category: 'portrait',
    featured: true,
    tag: 'PORTRAIT',
    description: '專為人像微調的開源溫潤電影感 LUT，柔順高光與自然紅潤氣色',
    defaultIntensity: 90,
    lutUrl: '/luts/slay-portrait.cube',
    defaultHalation: 12,
  },
  {
    id: 'slay-amber',
    name: 'Slay 琥珀暖光',
    nameEn: 'Slay 01 Amber',
    category: 'portrait',
    tag: 'PORTRAIT',
    description: '黃金時刻逆光人像暖琥珀色調，柔化陰影並突顯陽光層次',
    defaultIntensity: 88,
    lutUrl: '/luts/slay-amber.cube',
    defaultHalation: 18,
    defaultVignette: 10,
  },
  {
    id: 'kodak-portra-400-plus',
    name: '柯達 Portra 400+ 奶油',
    nameEn: 'Kodak Portra 400+',
    category: 'portrait',
    featured: true,
    tag: 'KODAK',
    description: '經典過曝 +1 檔婚紗人像配方，極致奶油亮白膚色與柔和背景',
    defaultIntensity: 92,
    lutUrl: '/luts/kodak-portra-400-plus.cube',
    defaultGrain: 12,
    defaultHalation: 12,
  },
  {
    id: 'kodak-portra-160-plus',
    name: '柯達 Portra 160+ 柔白',
    nameEn: 'Kodak Portra 160+',
    category: 'portrait',
    tag: 'KODAK',
    description: '清透明亮 +1 檔細膩人像負片，乾淨低反差與自然粉白肌理',
    defaultIntensity: 92,
    lutUrl: '/luts/kodak-portra-160-plus.cube',
    defaultGrain: 8,
  },
  {
    id: 'kodak-portra-800-plus',
    name: '柯達 Portra 800+ 暖金',
    nameEn: 'Kodak Portra 800+',
    category: 'portrait',
    tag: 'KODAK',
    description: '溫潤高感 +1 檔暖陽膚色，傍晚與室內窗光人像氛圍感滿分',
    defaultIntensity: 92,
    lutUrl: '/luts/kodak-portra-800-plus.cube',
    defaultGrain: 16,
  },
  {
    id: 'kodak-portra-160-nc',
    name: '柯達 Portra 160 NC',
    nameEn: 'Kodak Portra 160 NC',
    category: 'portrait',
    tag: 'KODAK',
    description: 'Natural Color 自然原色配方，低飽和克制優雅的婚紗人像感',
    defaultIntensity: 95,
    lutUrl: '/luts/kodak-portra-160-nc.cube',
    defaultGrain: 8,
  },
  {
    id: 'kodak-portra-400-nc',
    name: '柯達 Portra 400 NC',
    nameEn: 'Kodak Portra 400 NC',
    category: 'portrait',
    tag: 'KODAK',
    description: '經典老版 Portra 柔色負片，自然通透膚色與寬容高光過渡',
    defaultIntensity: 95,
    lutUrl: '/luts/kodak-portra-400-nc.cube',
    defaultGrain: 12,
  },
  {
    id: 'kodak-portra-160-vc',
    name: '柯達 Portra 160 VC',
    nameEn: 'Kodak Portra 160 VC',
    category: 'portrait',
    tag: 'KODAK',
    description: 'Vivid Color 鮮明版 Portra 160，明亮活潑膚色與飽和服裝細節',
    defaultIntensity: 90,
    lutUrl: '/luts/kodak-portra-160-vc.cube',
    defaultGrain: 8,
  },
  {
    id: 'kodak-portra-400-vc',
    name: '柯達 Portra 400 VC',
    nameEn: 'Kodak Portra 400 VC',
    category: 'portrait',
    tag: 'KODAK',
    description: '鮮明對比版 Portra 400，戶外街拍人像色彩飽滿且膚色不偏黃',
    defaultIntensity: 90,
    lutUrl: '/luts/kodak-portra-400-vc.cube',
    defaultGrain: 12,
  },
  {
    id: 'fuji-pro-400h-plus',
    name: '富士 Pro 400H+ 清透',
    nameEn: 'Fuji Pro 400H+',
    category: 'portrait',
    tag: 'FUJI',
    description: '日系寫真最愛過曝 +1 檔 400H，通透白皙膚色與清新粉青陰影',
    defaultIntensity: 92,
    lutUrl: '/luts/fuji-pro-400h-plus.cube',
    defaultGrain: 10,
    defaultHalation: 12,
  },
  {
    id: 'fuji-160c-plus',
    name: '富士 Pro 160C+ 柔膚',
    nameEn: 'Fuji Pro 160C+',
    category: 'portrait',
    tag: 'FUJI',
    description: '明亮清雅 +1 檔商業人像負片，乾淨暖白膚質與柔和背景色調',
    defaultIntensity: 92,
    lutUrl: '/luts/fuji-160c-plus.cube',
    defaultGrain: 8,
  },

  // ===================== 復古懷舊 (Vintage) =====================
  {
    id: 'agfa-vista-200',
    name: '愛克發 Vista 200',
    nameEn: 'Agfa Vista 200',
    category: 'vintage',
    featured: true,
    tag: 'AGFA',
    description: '已停產人氣德系膠卷，標誌性暖紅偏色與復古濃郁對比',
    defaultIntensity: 92,
    lutUrl: '/luts/agfa-vista-200.cube',
    defaultGrain: 16,
    defaultVignette: 12,
  },
  {
    id: 'polaroid-px-680-warm',
    name: '拍立得 PX-680 暖調',
    nameEn: 'Polaroid PX-680 Warm',
    category: 'vintage',
    featured: true,
    tag: 'POLAROID',
    description: '經典拍立得暖黃相紙色偏、霧面褪黑暗部與迷人懷舊感',
    defaultIntensity: 92,
    lutUrl: '/luts/polaroid-px-680-warm.cube',
    defaultGrain: 18,
    defaultVignette: 14,
  },
  {
    id: 'polaroid-669',
    name: '拍立得 669 撕拉片',
    nameEn: 'Polaroid 669',
    category: 'vintage',
    tag: 'POLAROID',
    description: '傳奇撕拉片微青褪色質感，柔和低飽和與藝術暗房氛圍',
    defaultIntensity: 92,
    lutUrl: '/luts/polaroid-669.cube',
    defaultGrain: 18,
    defaultVignette: 16,
  },
  {
    id: 'fuji-fp-100c',
    name: '富士 FP-100C 撕拉片',
    nameEn: 'Fuji FP-100C',
    category: 'vintage',
    tag: 'INSTANT',
    description: '細膩鮮活的即影即有撕拉片，微暖高光與經典日系暗角',
    defaultIntensity: 92,
    lutUrl: '/luts/fuji-fp-100c.cube',
    defaultGrain: 14,
    defaultVignette: 12,
  },
  {
    id: 'kodak-kodachrome-25',
    name: '柯達 Kodachrome 25',
    nameEn: 'Kodak Kodachrome 25',
    category: 'vintage',
    tag: 'VINTAGE',
    description: '60-70 年代經典老彩色幻燈片，厚實暖棕與濃厚時代質感',
    defaultIntensity: 92,
    lutUrl: '/luts/kodak-kodachrome-25.cube',
    defaultGrain: 14,
    defaultVignette: 14,
  },

  // ===================== 黑白銀鹽 (B&W) =====================
  {
    id: 'ilford-hp5-plus-400',
    name: 'Ilford HP5 Plus 400',
    nameEn: 'Ilford HP5 Plus 400',
    category: 'bw',
    featured: true,
    tag: 'ILFORD',
    description: '紀實街拍經典黑白底片，豐富中間調灰階與寬容暗部細節',
    defaultIntensity: 100,
    lutUrl: '/luts/ilford-hp5-plus-400.cube',
    defaultGrain: 20,
    defaultVignette: 12,
  },
  {
    id: 'ilford-delta-400',
    name: 'Ilford Delta 400',
    nameEn: 'Ilford Delta 400',
    category: 'bw',
    tag: 'ILFORD',
    description: '現代扁平銀鹽顆粒黑白，純淨細膩過渡與優雅建築反差',
    defaultIntensity: 100,
    lutUrl: '/luts/ilford-delta-400.cube',
    defaultGrain: 14,
    defaultVignette: 10,
  },
  {
    id: 'kodak-trix-400',
    name: 'Kodak Tri-X 400',
    nameEn: 'Kodak Tri-X 400',
    category: 'bw',
    tag: 'KODAK',
    description: '硬派傳奇街拍黑白，深沉純黑陰影、高反差與粗獷銀鹽感',
    defaultIntensity: 100,
    lutUrl: '/luts/kodak-trix-400.cube',
    defaultGrain: 28,
    defaultVignette: 18,
  },
  {
    id: 'fuji-acros-100',
    name: '富士 Acros 100',
    nameEn: 'Fuji Acros 100',
    category: 'bw',
    tag: 'FUJI',
    description: '美術館級極細膩單色銀鹽，銳利高光質感與純淨深邃灰階',
    defaultIntensity: 100,
    lutUrl: '/luts/fuji-acros-100.cube',
    defaultGrain: 8,
    defaultVignette: 10,
  },

  // ===================== 夜景氛圍 (Night) =====================
  {
    id: 'fuji-superia-800',
    name: '富士 Superia 800',
    nameEn: 'Fuji Superia X-TRA 800',
    category: 'night',
    featured: true,
    tag: 'NIGHT',
    description: '高感光夜拍街頭負片，迷人青綠暗部與鮮明霓虹燈牌色彩',
    defaultIntensity: 95,
    lutUrl: '/luts/fuji-superia-800.cube',
    defaultGrain: 20,
    defaultHalation: 24,
    defaultVignette: 16,
  },
  {
    id: 'fuji-superia-1600',
    name: '富士 Superia 1600',
    nameEn: 'Fuji Superia HG 1600',
    category: 'night',
    tag: 'NIGHT',
    description: '絕版超高感夜色神卷，濃烈暗夜反差、粗獷顆粒與冷青夜空',
    defaultIntensity: 95,
    lutUrl: '/luts/fuji-superia-1600.cube',
    defaultGrain: 26,
    defaultHalation: 28,
    defaultVignette: 20,
  },
  {
    id: 'fuji-800z',
    name: '富士 Pro 800Z',
    nameEn: 'Fuji Pro 800Z',
    category: 'night',
    tag: 'NIGHT',
    description: '室內弱光與夜拍人像名卷，柔順高光光暈與沉穩暗部色彩',
    defaultIntensity: 95,
    lutUrl: '/luts/fuji-800z.cube',
    defaultGrain: 18,
    defaultHalation: 20,
    defaultVignette: 14,
  },
  {
    id: 'kodak-ektachrome-100-vs',
    name: '柯達 Ektachrome 100VS',
    nameEn: 'Kodak Ektachrome 100VS',
    category: 'night',
    tag: 'NIGHT',
    description: '高飽和鮮明正片，雨夜霓虹紅青對比與俐落電影夜景層次',
    defaultIntensity: 90,
    lutUrl: '/luts/kodak-ektachrome-100-vs.cube',
    defaultGrain: 14,
    defaultHalation: 24,
    defaultVignette: 18,
  },
];

// Memory cache + inflight deduplication for lazily fetched .cube 3D LUTs
const lutCache = new Map<string, Lut3D>();
const lutInflight = new Map<string, Promise<Lut3D>>();
const IDENTITY_LUT = createIdentityLut(17);

export function getCachedPresetLut(preset: LutPreset): Lut3D | null {
  if (preset.customLut) return preset.customLut;
  const cached = lutCache.get(preset.id);
  if (cached) return cached;
  if (preset.recipe) {
    const baked = bakeRecipeToLut3D(preset.recipe, preset.nameEn, 17);
    lutCache.set(preset.id, baked);
    return baked;
  }
  return null;
}

export function getPresetLut(preset: LutPreset): Lut3D {
  return getCachedPresetLut(preset) ?? IDENTITY_LUT;
}

export async function loadPresetLut(preset: LutPreset): Promise<Lut3D> {
  const existing = getCachedPresetLut(preset);
  if (existing) return existing;
  if (!preset.lutUrl) return IDENTITY_LUT;

  const inflight = lutInflight.get(preset.id);
  if (inflight) return inflight;

  const promise = fetch(preset.lutUrl)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.text();
    })
    .then((text) => {
      const parsed = parseCubeLut(text, preset.nameEn);
      lutCache.set(preset.id, parsed);
      lutInflight.delete(preset.id);
      return parsed;
    })
    .catch(() => {
      lutInflight.delete(preset.id);
      return IDENTITY_LUT;
    });

  lutInflight.set(preset.id, promise);
  return promise;
}
