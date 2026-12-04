import {
  bakeRecipeToLut3D,
  createIdentityLut,
  parseCubeLut,
  type Lut3D,
  type LutRecipe,
} from './lut-engine';

export type PresetCategory =
  | 'favorites'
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
  { id: 'favorites', label: '★ 收藏' },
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

export type SampleCategory = Exclude<PresetCategory, 'featured' | 'favorites' | 'custom'>;

export const CATEGORY_SAMPLES: Record<SampleCategory, { src: string; label: string }> = {
  film: { src: '/samples/film.jpg?v=sooc3', label: '底片街景範例' },
  cinema: { src: '/samples/cinema.jpg?v=sooc2', label: '電影黃昏範例' },
  japanese: { src: '/samples/japanese.jpg?v=sooc2', label: '日系濱海範例' },
  portrait: { src: '/samples/portrait.jpg?v=sooc2', label: '人像柔光範例' },
  vintage: { src: '/samples/vintage.jpg?v=sooc2', label: '復古咖啡範例' },
  bw: { src: '/samples/bw.jpg?v=sooc2', label: '黑白建築範例' },
  night: { src: '/samples/night.jpg?v=sooc2', label: '雨夜霓虹範例' },
};

export function getSampleCategoryForPreset(preset: LutPreset): SampleCategory {
  if (preset.category === 'custom') return 'film';
  return preset.category;
}

export type LutPreset = {
  id: string;
  name: string;
  nameEn: string;
  category: Exclude<PresetCategory, 'featured' | 'favorites'>;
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
 * 46 built-in looks: 37 real-world film & cinema 3D LUTs resampled to 17×17×17
 * .cube (YahiaAngelo/Film-Luts / G'MIC / Pat David, MIT License; slaycamera CC-BY-4.0;
 * FujifilmCameraProfiles) plus 9 baked cinematic/portrait recipes.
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
    name: 'Kodak 2383 經典院線',
    nameEn: 'Kodak 2383 Print',
    category: 'cinema',
    featured: true,
    tag: 'PRINT',
    description: '好萊塢院線標準拷貝印片，紮實暗部密度、溫潤琥珀高光與經典底片反差',
    defaultIntensity: 88,
    lutUrl: '/luts/kodak-2383.cube',
    defaultGrain: 12,
    defaultVignette: 14,
  },
  {
    id: 'fuji-bleach-bypass',
    name: '銀鹽漂白旁路',
    nameEn: 'Fuji Bleach Bypass',
    category: 'cinema',
    featured: true,
    tag: 'BLEACH',
    description: '真實富士 sRGB 漂白旁路，低飽和硬派高反差與冷峻金屬銀鹽質感',
    defaultIntensity: 95,
    lutUrl: '/luts/fuji-bleach-bypass.cube',
    defaultGrain: 18,
    defaultVignette: 18,
  },
  {
    id: 'slay-cinema-film',
    name: 'Slay 青影暖膚電影',
    nameEn: 'Slay 04 Cinema Film',
    category: 'cinema',
    tag: 'FILM',
    description: '經典深藍青影搭配通透暖膚高光，極適合人像街景與現代劇情片氛圍',
    defaultIntensity: 92,
    lutUrl: '/luts/slay-04-film.cube',
    defaultGrain: 12,
    defaultVignette: 12,
  },
  {
    id: 'cinema-teal-orange',
    name: '好萊塢青橙',
    nameEn: 'Teal & Orange',
    category: 'cinema',
    featured: true,
    tag: 'EPIC',
    description: '強烈深邃電影青藍陰影、暖琥珀高光與俐落 S 曲線反差，大片張力十足',
    defaultIntensity: 92,
    defaultGrain: 10,
    defaultVignette: 16,
    recipe: {
      masterCurve: [
        [0, 0.015],
        [0.2, 0.145],
        [0.5, 0.505],
        [0.82, 0.865],
        [1, 0.985],
      ],
      hsl: [
        { center: 215, width: 38, hue: -22, sat: 1.28, val: -0.04 },
        { center: 140, width: 36, hue: 34, sat: 0.72, val: -0.03 },
        { center: 30, width: 28, hue: 4, sat: 1.26, val: 0.03 },
        { center: 0, width: 22, hue: 12, sat: 1.12 },
      ],
      splitTone: {
        shadows: [-0.085, 0.032, 0.095],
        midtones: [-0.012, 0.008, 0.016],
        highlights: [0.072, 0.024, -0.062],
      },
      vibrance: 0.12,
    },
  },
  {
    id: 'cinema-wong-kar-wai',
    name: '王家衛港風青綠',
    nameEn: 'Wong Kar-wai',
    category: 'cinema',
    featured: true,
    tag: 'HK 90s',
    description: '90 年代香港霓虹祖母綠暗部與濃烈暖琥珀高光，自帶底片微光暈與顆粒感',
    defaultIntensity: 94,
    defaultGrain: 22,
    defaultHalation: 28,
    defaultVignette: 20,
    recipe: {
      masterCurve: [
        [0, 0.032],
        [0.22, 0.175],
        [0.52, 0.505],
        [0.82, 0.85],
        [1, 0.97],
      ],
      hsl: [
        { center: 125, width: 42, hue: 14, sat: 1.28, val: -0.02 },
        { center: 210, width: 40, hue: -30, sat: 1.08, val: -0.04 },
        { center: 42, width: 30, hue: -6, sat: 1.28, val: 0.02 },
        { center: 0, width: 24, hue: 8, sat: 1.22 },
      ],
      splitTone: {
        shadows: [-0.058, 0.064, 0.012],
        midtones: [-0.022, 0.030, -0.020],
        highlights: [0.082, 0.036, -0.056],
      },
      vibrance: 0.12,
    },
  },
  {
    id: 'cinema-wes-anderson',
    name: '魏斯安德森暖粉',
    nameEn: 'Wes Anderson',
    category: 'cinema',
    tag: 'PASTEL',
    description: '童話感復古暖黃奶油基調、柔和粉橘高光與淡湖水藍，溫柔低反差繪本氛圍',
    defaultIntensity: 92,
    defaultGrain: 14,
    defaultHalation: 12,
    defaultVignette: 8,
    recipe: {
      exposure: 0.14,
      masterCurve: [
        [0, 0.058],
        [0.24, 0.26],
        [0.54, 0.568],
        [0.84, 0.87],
        [1, 0.985],
      ],
      hsl: [
        { center: 215, width: 38, hue: -10, sat: 0.78, val: 0.08 },
        { center: 125, width: 36, hue: -16, sat: 0.78, val: 0.04 },
        { center: 52, width: 30, hue: -6, sat: 1.24, val: 0.04 },
        { center: 350, width: 28, hue: 6, sat: 1.24, val: 0.04 },
      ],
      splitTone: {
        shadows: [0.052, 0.018, 0.022],
        midtones: [0.072, 0.030, -0.012],
        highlights: [0.095, 0.038, 0.018],
      },
      vibrance: 0.12,
    },
  },
  {
    id: 'cinema-desert-epic',
    name: '沙丘史詩暖漠',
    nameEn: 'Desert Epic',
    category: 'cinema',
    tag: 'DUNE',
    description: '大幅壓低藍綠雜色、濃厚暖沙金與高張力光影反差，末日科幻史詩氣場',
    defaultIntensity: 94,
    defaultGrain: 16,
    defaultVignette: 22,
    recipe: {
      masterCurve: [
        [0, 0.012],
        [0.22, 0.145],
        [0.5, 0.495],
        [0.8, 0.848],
        [1, 0.975],
      ],
      hsl: [
        { center: 210, width: 48, hue: -35, sat: 0.22, val: -0.05 },
        { center: 125, width: 42, hue: -42, sat: 0.30, val: -0.04 },
        { center: 36, width: 34, hue: -2, sat: 1.34, val: 0.02 },
        { center: 0, width: 24, hue: 16, sat: 0.94 },
      ],
      splitTone: {
        shadows: [0.036, 0.014, -0.030],
        midtones: [0.076, 0.034, -0.062],
        highlights: [0.094, 0.044, -0.076],
      },
      saturation: -0.06,
    },
  },
  {
    id: 'cinema-nordic-noir',
    name: '北歐懸疑冷灰',
    nameEn: 'Nordic Noir',
    category: 'cinema',
    tag: 'NOIR',
    description: '冷冽低飽和岩灰青調與深邃陰影，壓低暖色雜訊的北歐犯罪影集質感',
    defaultIntensity: 94,
    defaultGrain: 16,
    defaultVignette: 20,
    recipe: {
      exposure: -0.08,
      masterCurve: [
        [0, 0.018],
        [0.22, 0.155],
        [0.5, 0.475],
        [0.82, 0.825],
        [1, 0.96],
      ],
      hsl: [
        { center: 32, width: 36, hue: -8, sat: 0.52, val: -0.02 },
        { center: 0, width: 26, hue: -6, sat: 0.62, val: -0.03 },
        { center: 120, width: 40, hue: 26, sat: 0.45, val: -0.04 },
        { center: 210, width: 42, hue: -8, sat: 0.88, val: -0.02 },
      ],
      splitTone: {
        shadows: [-0.048, 0.008, 0.068],
        midtones: [-0.034, 0.004, 0.044],
        highlights: [-0.022, 0.006, 0.032],
      },
      saturation: -0.34,
    },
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
    id: 'japanese-coastal-airy',
    name: '日系濱海空氣感',
    nameEn: 'Coastal Airy',
    category: 'japanese',
    featured: true,
    tag: 'AIRY',
    description: '清透低對比、輕盈提亮陰影與乾淨夏日海天藍，濱田英明風格空氣寫真感',
    defaultIntensity: 92,
    defaultGrain: 8,
    defaultHalation: 10,
    recipe: {
      exposure: 0.18,
      masterCurve: [
        [0, 0.045],
        [0.25, 0.3],
        [0.55, 0.62],
        [0.84, 0.89],
        [1, 0.99],
      ],
      hsl: [
        { center: 210, width: 38, hue: -12, sat: 1.24, val: 0.06 },
        { center: 122, width: 38, hue: 14, sat: 0.72, val: 0.04 },
        { center: 46, width: 28, hue: -4, sat: 0.82, val: 0.04 },
        { center: 22, width: 24, hue: -2, sat: 0.94, val: 0.03 },
      ],
      splitTone: {
        shadows: [-0.018, 0.022, 0.048],
        midtones: [-0.008, 0.012, 0.022],
        highlights: [0.012, 0.018, 0.024],
      },
      vibrance: 0.08,
    },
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
    id: 'portrait-seoul-ivory',
    name: '韓系清冷白皙',
    nameEn: 'Seoul Cool Ivory',
    category: 'portrait',
    featured: true,
    tag: 'SEOUL',
    description: '乾淨微冷亮白膚色、輕柔提亮並壓低背景暖黃雜色，韓系棚拍清冷透明感',
    defaultIntensity: 92,
    defaultHalation: 8,
    recipe: {
      exposure: 0.2,
      masterCurve: [
        [0, 0.032],
        [0.25, 0.275],
        [0.54, 0.595],
        [0.84, 0.885],
        [1, 0.99],
      ],
      hsl: [
        { center: 46, width: 26, hue: -6, sat: 0.56, val: 0.05 },
        { center: 24, width: 22, hue: -5, sat: 0.84, val: 0.06 },
        { center: 120, width: 38, hue: 14, sat: 0.72, val: 0.02 },
        { center: 210, width: 38, hue: -6, sat: 0.92, val: 0.04 },
      ],
      splitTone: {
        shadows: [-0.026, 0.004, 0.038],
        midtones: [-0.012, 0.002, 0.02],
        highlights: [0.006, 0.012, 0.026],
      },
      saturation: -0.08,
    },
  },
  {
    id: 'portrait-tokyo-peach',
    name: '日雜蜜桃柔光',
    nameEn: 'Tokyo Peach Glow',
    category: 'portrait',
    featured: true,
    tag: 'PEACH',
    description: '溫柔粉桃紅潤氣色、柔和低反差與奶油高光，日系時尚雜誌甜美柔光感',
    defaultIntensity: 92,
    defaultGrain: 8,
    defaultHalation: 18,
    recipe: {
      exposure: 0.14,
      masterCurve: [
        [0, 0.048],
        [0.24, 0.275],
        [0.52, 0.565],
        [0.84, 0.875],
        [1, 0.985],
      ],
      hsl: [
        { center: 356, width: 28, hue: 6, sat: 1.24, val: 0.04 },
        { center: 26, width: 24, hue: -4, sat: 1.12, val: 0.04 },
        { center: 120, width: 38, hue: -10, sat: 0.72, val: 0.02 },
        { center: 210, width: 36, hue: -10, sat: 0.82, val: 0.04 },
      ],
      splitTone: {
        shadows: [0.036, 0.014, 0.018],
        midtones: [0.054, 0.02, 0.012],
        highlights: [0.068, 0.03, 0.016],
      },
      vibrance: 0.08,
    },
  },
  {
    id: 'portrait-editorial-cool',
    name: '時裝雜誌冷調',
    nameEn: 'Editorial Cool',
    category: 'portrait',
    tag: 'VOGUE',
    description: '立體中高反差、大幅壓低環境綠藍雜色並突出人物膚色，高級時裝大片質感',
    defaultIntensity: 92,
    defaultGrain: 10,
    defaultVignette: 14,
    recipe: {
      masterCurve: [
        [0, 0.012],
        [0.22, 0.155],
        [0.5, 0.5],
        [0.82, 0.865],
        [1, 0.985],
      ],
      hsl: [
        { center: 120, width: 42, hue: 18, sat: 0.34, val: -0.05 },
        { center: 210, width: 44, hue: -8, sat: 0.42, val: -0.03 },
        { center: 55, width: 24, sat: 0.52 },
        { center: 24, width: 22, hue: 2, sat: 1.12, val: 0.02 },
      ],
      splitTone: {
        shadows: [-0.036, 0.002, 0.044],
        midtones: [-0.012, -0.002, 0.014],
        highlights: [0.008, 0.01, 0.018],
      },
      saturation: -0.1,
    },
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
const lutFailed = new Set<string>();
const IDENTITY_LUT = createIdentityLut(17);

export class LutLoadError extends Error {
  readonly presetId: string;
  readonly presetName: string;

  constructor(presetId: string, presetName: string, message?: string) {
    super(message ?? `LUT_LOAD_FAILED:${presetId}`);
    this.name = 'LutLoadError';
    this.presetId = presetId;
    this.presetName = presetName;
  }
}

export function didPresetLutFail(presetId: string): boolean {
  return lutFailed.has(presetId);
}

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
      lutFailed.delete(preset.id);
      lutInflight.delete(preset.id);
      return parsed;
    })
    .catch((err: unknown) => {
      lutInflight.delete(preset.id);
      lutFailed.add(preset.id);
      if (err instanceof LutLoadError) throw err;
      throw new LutLoadError(preset.id, preset.name, err instanceof Error ? err.message : undefined);
    });

  lutInflight.set(preset.id, promise);
  return promise;
}
