import { bakeRecipeToLut3D, createIdentityLut, type Lut3D, type LutRecipe } from './lut-engine';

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
  recipe?: LutRecipe;
  customLut?: Lut3D;
};

export const BUILTIN_PRESETS: LutPreset[] = [
  // ===================== 底片模擬 (Film) =====================
  {
    id: 'fuji-classic-chrome',
    name: '富士經典正片',
    nameEn: 'Classic Chrome',
    category: 'film',
    featured: true,
    tag: 'FUJI',
    description: '紀實底片感，青藍天空、克制綠意與俐落暗部',
    defaultIntensity: 90,
    recipe: {
      exposure: 0.04,
      masterCurve: [[0, 0.025], [0.18, 0.16], [0.5, 0.51], [0.82, 0.85], [1, 0.975]],
      rCurve: [[0, 0], [0.5, 0.51], [1, 1]],
      bCurve: [[0, 0.012], [0.5, 0.49], [1, 0.965]],
      hsl: [
        { center: 215, width: 35, hue: -14, sat: 0.88, val: -0.06 },
        { center: 110, width: 38, hue: -12, sat: 0.62, val: -0.04 },
        { center: 32, width: 25, hue: -4, sat: 0.92, val: 0.02 },
        { center: 55, width: 25, hue: -8, sat: 0.80 },
      ],
      splitTone: { shadows: [-0.012, 0.002, 0.014], midtones: [0.004, 0.002, -0.004], highlights: [0.016, 0.010, -0.010] },
      vibrance: -0.04,
      saturation: -0.06,
      defaultGrain: 14,
      defaultVignette: 12,
    },
  },
  {
    id: 'fuji-classic-neg',
    name: '富士經典負片',
    nameEn: 'Classic Neg',
    category: 'film',
    featured: true,
    tag: 'FUJI',
    description: '強烈街拍反差、青綠暗部與濃郁暖紅棕',
    defaultIntensity: 88,
    recipe: {
      exposure: 0.02,
      masterCurve: [[0, 0.02], [0.16, 0.135], [0.5, 0.505], [0.82, 0.865], [1, 0.97]],
      rCurve: [[0, 0.005], [0.48, 0.51], [1, 0.99]],
      gCurve: [[0, 0.018], [0.5, 0.505], [1, 0.98]],
      bCurve: [[0, 0.022], [0.5, 0.475], [1, 0.945]],
      hsl: [
        { center: 10, width: 28, hue: 8, sat: 1.12, val: -0.03 },
        { center: 115, width: 38, hue: 18, sat: 0.72, val: -0.06 },
        { center: 215, width: 36, hue: -18, sat: 0.86, val: -0.05 },
      ],
      splitTone: { shadows: [-0.018, 0.016, 0.010], midtones: [0.008, 0.002, -0.008], highlights: [0.022, 0.012, -0.014] },
      saturation: -0.04,
      defaultGrain: 20,
      defaultVignette: 16,
    },
  },
  {
    id: 'fuji-pro-400h',
    name: '富士 Pro 400H',
    nameEn: 'Pro 400H',
    category: 'film',
    tag: 'FUJI',
    description: '清透柔和粉青調，自然膚色與優雅過曝高光',
    defaultIntensity: 90,
    recipe: {
      exposure: 0.15,
      masterCurve: [[0, 0.042], [0.2, 0.225], [0.5, 0.54], [0.82, 0.855], [1, 0.985]],
      rCurve: [[0, 0.004], [0.5, 0.495], [1, 0.99]],
      gCurve: [[0, 0.012], [0.5, 0.51], [1, 0.995]],
      bCurve: [[0, 0.018], [0.5, 0.505], [1, 0.985]],
      hsl: [
        { center: 115, width: 40, hue: 14, sat: 0.76, val: 0.04 },
        { center: 215, width: 36, hue: -12, sat: 0.86, val: 0.05 },
        { center: 30, width: 26, hue: 2, sat: 0.92, val: 0.04 },
      ],
      splitTone: { shadows: [-0.008, 0.012, 0.016], midtones: [0.0, 0.004, 0.004], highlights: [0.010, 0.012, 0.004] },
      saturation: -0.06,
      defaultGrain: 12,
    },
  },
  {
    id: 'kodak-portra-400',
    name: '柯達 Portra 400',
    nameEn: 'Portra 400',
    category: 'film',
    featured: true,
    tag: 'KODAK',
    description: '奶油高光、溫潤人像膚色與粉嫩青藍天空',
    defaultIntensity: 90,
    recipe: {
      exposure: 0.12,
      masterCurve: [[0, 0.045], [0.2, 0.215], [0.5, 0.535], [0.82, 0.855], [1, 0.975]],
      rCurve: [[0, 0.01], [0.5, 0.515], [1, 1]],
      gCurve: [[0, 0.005], [0.5, 0.505], [1, 0.99]],
      bCurve: [[0, 0.018], [0.5, 0.485], [1, 0.945]],
      hsl: [
        { center: 215, width: 35, hue: -12, sat: 0.84, val: 0.04 },
        { center: 110, width: 40, hue: -16, sat: 0.72, val: 0.02 },
        { center: 30, width: 26, hue: 3, sat: 0.95, val: 0.04 },
      ],
      splitTone: { shadows: [0.008, 0.004, 0.014], midtones: [0.014, 0.006, -0.008], highlights: [0.024, 0.015, -0.014] },
      vibrance: 0.05,
      saturation: -0.04,
      defaultGrain: 15,
      defaultVignette: 8,
    },
  },
  {
    id: 'kodak-gold-200',
    name: '柯達 Gold 200',
    nameEn: 'Gold 200',
    category: 'film',
    featured: true,
    tag: 'KODAK',
    description: '90 年代暖陽膠片，琥珀金黃高光與懷舊褪色',
    defaultIntensity: 88,
    recipe: {
      exposure: 0.08,
      masterCurve: [[0, 0.038], [0.2, 0.195], [0.5, 0.525], [0.82, 0.86], [1, 0.975]],
      rCurve: [[0, 0.012], [0.5, 0.53], [1, 1]],
      gCurve: [[0, 0.01], [0.5, 0.51], [1, 0.985]],
      bCurve: [[0, 0.01], [0.5, 0.455], [1, 0.90]],
      hsl: [
        { center: 215, width: 35, hue: -14, sat: 0.82, val: -0.02 },
        { center: 32, width: 30, hue: -2, sat: 1.15, val: 0.03 },
        { center: 105, width: 38, hue: -24, sat: 0.75, val: -0.02 },
      ],
      splitTone: { shadows: [0.006, 0.010, -0.006], midtones: [0.024, 0.012, -0.020], highlights: [0.036, 0.022, -0.028] },
      vibrance: 0.08,
      saturation: 0.02,
      defaultGrain: 18,
      defaultVignette: 10,
    },
  },
  {
    id: 'kodak-ektar-100',
    name: '柯達 Ektar 100',
    nameEn: 'Ektar 100',
    category: 'film',
    tag: 'KODAK',
    description: '超細膩顆粒與高飽和鮮明色彩，風景旅遊首選',
    defaultIntensity: 85,
    recipe: {
      exposure: 0.04,
      masterCurve: [[0, 0.012], [0.18, 0.15], [0.5, 0.51], [0.82, 0.87], [1, 0.985]],
      rCurve: [[0, 0], [0.5, 0.515], [1, 1]],
      bCurve: [[0, 0.008], [0.5, 0.50], [1, 0.985]],
      hsl: [
        { center: 215, width: 36, hue: -6, sat: 1.18, val: -0.05 },
        { center: 15, width: 28, hue: -4, sat: 1.22, val: 0.02 },
        { center: 110, width: 36, hue: -6, sat: 1.10 },
      ],
      splitTone: { shadows: [-0.008, 0.002, 0.014], highlights: [0.014, 0.008, -0.008] },
      vibrance: 0.14,
      saturation: 0.08,
      defaultGrain: 8,
    },
  },

  // ===================== 電影調色 (Cinema) =====================
  {
    id: 'cinema-teal-orange',
    name: '好萊塢青橙',
    nameEn: 'Teal & Orange',
    category: 'cinema',
    featured: true,
    tag: 'CINEMA',
    description: '大片感高反差，深邃電影青藍陰影與琥珀暖橙亮部',
    defaultIntensity: 85,
    recipe: {
      exposure: -0.04,
      masterCurve: [[0, 0.016], [0.18, 0.145], [0.5, 0.50], [0.82, 0.86], [1, 0.97]],
      rCurve: [[0, 0], [0.45, 0.46], [0.78, 0.82], [1, 1]],
      gCurve: [[0, 0.006], [0.5, 0.498], [1, 0.985]],
      bCurve: [[0, 0.028], [0.45, 0.48], [0.82, 0.81], [1, 0.94]],
      hsl: [
        { center: 215, width: 40, hue: -16, sat: 1.08, val: -0.12 },
        { center: 30, width: 30, hue: -4, sat: 1.24, val: 0.03 },
        { center: 105, width: 38, hue: -20, sat: 0.58, val: -0.05 },
      ],
      splitTone: { shadows: [-0.026, 0.010, 0.030], midtones: [0.008, 0.001, -0.010], highlights: [0.030, 0.012, -0.020] },
      vibrance: 0.06,
      saturation: 0.02,
      defaultVignette: 22,
      defaultGrain: 10,
    },
  },
  {
    id: 'cinema-wong-kar-wai',
    name: '王家衛青綠',
    nameEn: 'Wong Kar-wai',
    category: 'cinema',
    featured: true,
    tag: 'HK FILM',
    description: '港風藝術電影色調，冷冽祖母綠陰影與微暖琥珀高光',
    defaultIntensity: 88,
    recipe: {
      exposure: -0.06,
      masterCurve: [[0, 0.042], [0.18, 0.165], [0.5, 0.49], [0.82, 0.84], [1, 0.955]],
      rCurve: [[0, 0], [0.45, 0.46], [0.82, 0.85], [1, 0.98]],
      gCurve: [[0, 0.022], [0.5, 0.515], [1, 0.975]],
      bCurve: [[0, 0.018], [0.5, 0.48], [1, 0.91]],
      hsl: [
        { center: 215, width: 40, hue: -30, sat: 0.82, val: -0.10 },
        { center: 32, width: 28, hue: -6, sat: 1.12, val: -0.02 },
        { center: 110, width: 40, hue: 12, sat: 0.72, val: -0.06 },
      ],
      splitTone: { shadows: [-0.022, 0.024, 0.014], midtones: [-0.008, 0.012, -0.006], highlights: [0.030, 0.018, -0.022] },
      vibrance: -0.02,
      saturation: -0.05,
      defaultGrain: 22,
      defaultHalation: 24,
      defaultVignette: 24,
    },
  },
  {
    id: 'cinema-dune-warm',
    name: '沙丘暖漠',
    nameEn: 'Desert Epic',
    category: 'cinema',
    tag: 'CINEMA',
    description: '史詩感暖沙金調，收斂雜色並突出建築與光影張力',
    defaultIntensity: 86,
    recipe: {
      exposure: 0.0,
      masterCurve: [[0, 0.024], [0.2, 0.17], [0.5, 0.495], [0.82, 0.845], [1, 0.96]],
      rCurve: [[0, 0.01], [0.5, 0.525], [1, 0.99]],
      gCurve: [[0, 0.005], [0.5, 0.498], [1, 0.97]],
      bCurve: [[0, 0.0], [0.5, 0.445], [1, 0.89]],
      hsl: [
        { center: 215, width: 42, hue: -12, sat: 0.55, val: -0.08 },
        { center: 35, width: 35, hue: 2, sat: 1.05, val: 0.02 },
        { center: 115, width: 40, hue: -28, sat: 0.45 },
      ],
      splitTone: { shadows: [0.006, 0.002, -0.010], midtones: [0.022, 0.010, -0.022], highlights: [0.032, 0.020, -0.026] },
      saturation: -0.14,
      defaultVignette: 20,
      defaultGrain: 12,
    },
  },
  {
    id: 'cinema-nordic-slate',
    name: '北歐冷灰',
    nameEn: 'Nordic Slate',
    category: 'cinema',
    tag: 'MINIMAL',
    description: '極簡低飽和冷岩灰，陰鬱高級的歐陸電影質感',
    defaultIntensity: 85,
    recipe: {
      exposure: -0.06,
      masterCurve: [[0, 0.03], [0.18, 0.16], [0.5, 0.485], [0.82, 0.83], [1, 0.96]],
      rCurve: [[0, 0], [0.5, 0.478], [1, 0.955]],
      gCurve: [[0, 0.004], [0.5, 0.498], [1, 0.975]],
      bCurve: [[0, 0.02], [0.5, 0.52], [1, 0.99]],
      hsl: [
        { center: 215, width: 40, hue: -6, sat: 0.72, val: -0.06 },
        { center: 115, width: 42, hue: 14, sat: 0.42, val: -0.06 },
        { center: 32, width: 30, hue: 0, sat: 0.65 },
      ],
      splitTone: { shadows: [-0.016, 0.002, 0.024], midtones: [-0.008, 0.0, 0.010], highlights: [0.004, 0.006, 0.012] },
      saturation: -0.26,
      defaultVignette: 18,
      defaultGrain: 12,
    },
  },

  // ===================== 日系清新 (Japanese) =====================
  {
    id: 'jp-coastal-airy',
    name: '日系濱海空氣感',
    nameEn: 'Coastal Airy',
    category: 'japanese',
    featured: true,
    tag: 'JAPAN',
    description: '清透低對比、提亮陰影與乾淨夏日天藍，海邊必備',
    defaultIntensity: 90,
    recipe: {
      exposure: 0.17,
      masterCurve: [[0, 0.052], [0.22, 0.245], [0.5, 0.545], [0.8, 0.835], [1, 0.985]],
      rCurve: [[0, 0], [0.5, 0.49], [1, 0.988]],
      gCurve: [[0, 0.006], [0.5, 0.505], [1, 0.995]],
      bCurve: [[0, 0.024], [0.5, 0.525], [1, 1]],
      hsl: [
        { center: 212, width: 38, hue: -9, sat: 0.92, val: 0.04 },
        { center: 32, width: 28, hue: 4, sat: 0.80, val: 0.04 },
        { center: 110, width: 40, hue: 8, sat: 0.76, val: 0.03 },
      ],
      splitTone: { shadows: [-0.004, 0.008, 0.024], midtones: [-0.004, 0.003, 0.010], highlights: [0.006, 0.008, 0.012] },
      vibrance: -0.02,
      saturation: -0.08,
      defaultHalation: 14,
    },
  },
  {
    id: 'jp-kyoto-morning',
    name: '京都晨光',
    nameEn: 'Kyoto Morning',
    category: 'japanese',
    tag: 'JAPAN',
    description: '靜謐柔和微暖灰調，溫柔留住街景與木質紋理',
    defaultIntensity: 88,
    recipe: {
      exposure: 0.10,
      masterCurve: [[0, 0.045], [0.22, 0.23], [0.5, 0.53], [0.82, 0.845], [1, 0.975]],
      rCurve: [[0, 0.008], [0.5, 0.505], [1, 0.99]],
      gCurve: [[0, 0.01], [0.5, 0.508], [1, 0.99]],
      bCurve: [[0, 0.016], [0.5, 0.498], [1, 0.97]],
      hsl: [
        { center: 110, width: 40, hue: 6, sat: 0.68, val: 0.02 },
        { center: 215, width: 38, hue: -12, sat: 0.78, val: 0.03 },
        { center: 34, width: 30, hue: -2, sat: 0.88, val: 0.02 },
      ],
      splitTone: { shadows: [-0.004, 0.008, 0.014], midtones: [0.006, 0.005, -0.002], highlights: [0.016, 0.012, -0.004] },
      saturation: -0.12,
      defaultGrain: 10,
    },
  },
  {
    id: 'jp-summer-soda',
    name: '夏日汽水',
    nameEn: 'Summer Soda',
    category: 'japanese',
    tag: 'JAPAN',
    description: '透明感清涼青藍與明快亮部，適合晴天與校園街拍',
    defaultIntensity: 85,
    recipe: {
      exposure: 0.14,
      masterCurve: [[0, 0.032], [0.2, 0.215], [0.5, 0.535], [0.82, 0.865], [1, 0.99]],
      rCurve: [[0, 0], [0.5, 0.488], [1, 0.985]],
      gCurve: [[0, 0.008], [0.5, 0.512], [1, 1]],
      bCurve: [[0, 0.022], [0.5, 0.525], [1, 1]],
      hsl: [
        { center: 208, width: 38, hue: -14, sat: 1.14, val: 0.04 },
        { center: 112, width: 38, hue: 12, sat: 0.95, val: 0.04 },
        { center: 48, width: 28, hue: 4, sat: 1.04, val: 0.03 },
      ],
      splitTone: { shadows: [-0.010, 0.012, 0.024], highlights: [0.008, 0.014, 0.012] },
      vibrance: 0.08,
      defaultHalation: 12,
    },
  },

  // ===================== 人像柔光 (Portrait) =====================
  {
    id: 'portrait-creamy-skin',
    name: '奶油柔光肌',
    nameEn: 'Creamy Skin',
    category: 'portrait',
    featured: true,
    tag: 'PORTRAIT',
    description: '通透暖白膚色、柔化高光與減淡雜色背景',
    defaultIntensity: 85,
    recipe: {
      exposure: 0.12,
      masterCurve: [[0, 0.04], [0.2, 0.22], [0.5, 0.54], [0.82, 0.855], [1, 0.985]],
      rCurve: [[0, 0.008], [0.5, 0.515], [1, 1]],
      gCurve: [[0, 0.005], [0.5, 0.504], [1, 0.992]],
      bCurve: [[0, 0.012], [0.5, 0.492], [1, 0.968]],
      hsl: [
        { center: 26, width: 26, hue: 3, sat: 0.92, val: 0.06 },
        { center: 5, width: 20, hue: 4, sat: 0.90, val: 0.03 },
        { center: 115, width: 40, hue: -10, sat: 0.68 },
        { center: 215, width: 38, hue: -8, sat: 0.78, val: 0.03 },
      ],
      splitTone: { shadows: [0.006, 0.004, 0.010], midtones: [0.010, 0.004, -0.004], highlights: [0.018, 0.012, -0.006] },
      saturation: -0.05,
      defaultHalation: 22,
    },
  },
  {
    id: 'portrait-editorial',
    name: '雜誌時裝',
    nameEn: 'Editorial',
    category: 'portrait',
    tag: 'PORTRAIT',
    description: '高質感低飽和時裝大片，立體明暗突出人物焦點',
    defaultIntensity: 82,
    recipe: {
      exposure: 0.0,
      masterCurve: [[0, 0.018], [0.16, 0.14], [0.5, 0.50], [0.82, 0.86], [1, 0.975]],
      hsl: [
        { center: 26, width: 26, hue: 0, sat: 0.94, val: 0.03 },
        { center: 115, width: 40, hue: -14, sat: 0.48, val: -0.04 },
        { center: 215, width: 40, hue: -6, sat: 0.62, val: -0.05 },
      ],
      splitTone: { shadows: [-0.010, -0.002, 0.012], highlights: [0.012, 0.008, -0.004] },
      saturation: -0.14,
      defaultGrain: 14,
      defaultVignette: 18,
    },
  },
  {
    id: 'portrait-sunset-glow',
    name: '日落暖光',
    nameEn: 'Golden Hour',
    category: 'portrait',
    tag: 'PORTRAIT',
    description: '黃金時刻逆光暖橘，溫柔包覆膚色與環境高光',
    defaultIntensity: 85,
    recipe: {
      exposure: 0.08,
      masterCurve: [[0, 0.035], [0.2, 0.205], [0.5, 0.53], [0.82, 0.86], [1, 0.98]],
      rCurve: [[0, 0.015], [0.5, 0.535], [1, 1]],
      gCurve: [[0, 0.006], [0.5, 0.505], [1, 0.985]],
      bCurve: [[0, 0.008], [0.5, 0.455], [1, 0.90]],
      hsl: [
        { center: 28, width: 32, hue: -3, sat: 1.12, val: 0.04 },
        { center: 215, width: 38, hue: -12, sat: 0.72, val: 0.02 },
      ],
      splitTone: { shadows: [0.012, 0.004, 0.014], midtones: [0.022, 0.008, -0.014], highlights: [0.038, 0.018, -0.026] },
      defaultHalation: 28,
      defaultVignette: 12,
    },
  },

  // ===================== 復古懷舊 (Vintage) =====================
  {
    id: 'vintage-ccd-2000',
    name: '復古 CCD',
    nameEn: 'Y2K CCD',
    category: 'vintage',
    featured: true,
    tag: 'CCD',
    description: '千禧年數位相機冷青偏色、閃光對比與微光暈',
    defaultIntensity: 88,
    recipe: {
      exposure: 0.06,
      masterCurve: [[0, 0.028], [0.18, 0.175], [0.5, 0.515], [0.82, 0.87], [1, 0.985]],
      rCurve: [[0, 0], [0.5, 0.485], [1, 0.98]],
      gCurve: [[0, 0.014], [0.5, 0.514], [1, 0.995]],
      bCurve: [[0, 0.022], [0.5, 0.515], [1, 0.99]],
      hsl: [
        { center: 210, width: 38, hue: -18, sat: 1.06, val: 0.02 },
        { center: 10, width: 26, hue: -6, sat: 1.12 },
        { center: 115, width: 38, hue: 14, sat: 0.82 },
      ],
      splitTone: { shadows: [-0.014, 0.014, 0.022], highlights: [0.010, 0.016, 0.006] },
      saturation: -0.08,
      defaultGrain: 24,
      defaultHalation: 26,
      defaultVignette: 14,
    },
  },
  {
    id: 'vintage-polaroid-600',
    name: '拍立得 600',
    nameEn: 'Polaroid 600',
    category: 'vintage',
    tag: 'INSTANT',
    description: '明顯霧面褪黑、奶油微綠高光與相紙懷舊色偏',
    defaultIntensity: 88,
    recipe: {
      exposure: 0.08,
      masterCurve: [[0, 0.072], [0.22, 0.24], [0.5, 0.53], [0.82, 0.84], [1, 0.955]],
      rCurve: [[0, 0.018], [0.5, 0.512], [1, 0.97]],
      gCurve: [[0, 0.022], [0.5, 0.512], [1, 0.975]],
      bCurve: [[0, 0.026], [0.5, 0.482], [1, 0.92]],
      hsl: [
        { center: 215, width: 38, hue: -16, sat: 0.72, val: 0.02 },
        { center: 115, width: 40, hue: -14, sat: 0.65 },
      ],
      splitTone: { shadows: [0.012, 0.016, 0.012], midtones: [0.012, 0.008, -0.008], highlights: [0.022, 0.018, -0.016] },
      saturation: -0.14,
      defaultGrain: 18,
      defaultVignette: 16,
    },
  },
  {
    id: 'vintage-70s-fade',
    name: '70s 暖棕褪色',
    nameEn: '70s Fade',
    category: 'vintage',
    tag: 'VINTAGE',
    description: '泛黃暖棕老照片質感，柔化反差與厚實底片顆粒',
    defaultIntensity: 86,
    recipe: {
      exposure: 0.04,
      masterCurve: [[0, 0.065], [0.22, 0.225], [0.5, 0.52], [0.82, 0.84], [1, 0.95]],
      rCurve: [[0, 0.024], [0.5, 0.535], [1, 0.985]],
      gCurve: [[0, 0.016], [0.5, 0.505], [1, 0.965]],
      bCurve: [[0, 0.014], [0.5, 0.435], [1, 0.86]],
      hsl: [
        { center: 215, width: 42, hue: -18, sat: 0.55 },
        { center: 42, width: 35, hue: -6, sat: 1.08 },
      ],
      splitTone: { shadows: [0.018, 0.010, -0.004], midtones: [0.022, 0.012, -0.018], highlights: [0.032, 0.022, -0.028] },
      saturation: -0.16,
      defaultGrain: 28,
      defaultVignette: 20,
    },
  },

  // ===================== 黑白銀鹽 (B&W) =====================
  {
    id: 'bw-ilford-hp5',
    name: 'Ilford HP5 銀鹽',
    nameEn: 'Ilford HP5',
    category: 'bw',
    featured: true,
    tag: 'B&W',
    description: '經典橙鏡壓暗天空，豐富層次與微暖銀鹽相紙色調',
    defaultIntensity: 100,
    recipe: {
      monochrome: {
        weights: [0.50, 0.42, 0.08],
        curve: [[0, 0.028], [0.16, 0.13], [0.45, 0.47], [0.78, 0.84], [1, 0.975]],
        tint: [1.008, 1.0, 0.986],
      },
      defaultGrain: 22,
      defaultVignette: 14,
    },
  },
  {
    id: 'bw-kodak-trix',
    name: 'Kodak Tri-X 400',
    nameEn: 'Tri-X 400',
    category: 'bw',
    tag: 'B&W',
    description: '硬派街拍黑白，深邃純黑陰影、高反差與粗獷顆粒',
    defaultIntensity: 100,
    recipe: {
      monochrome: {
        weights: [0.36, 0.52, 0.12],
        curve: [[0, 0.008], [0.18, 0.095], [0.5, 0.49], [0.8, 0.875], [1, 0.985]],
        tint: [1.0, 1.0, 1.0],
      },
      defaultGrain: 34,
      defaultVignette: 26,
    },
  },
  {
    id: 'bw-leica-mono',
    name: '萊卡單色',
    nameEn: 'Monochrom',
    category: 'bw',
    tag: 'B&W',
    description: '美術館級細膩灰階過渡，極致純淨的現代黑白',
    defaultIntensity: 100,
    recipe: {
      monochrome: {
        weights: [0.28, 0.60, 0.12],
        curve: [[0, 0.015], [0.2, 0.17], [0.5, 0.51], [0.82, 0.85], [1, 0.985]],
        tint: [0.992, 0.998, 1.006],
      },
      defaultGrain: 6,
      defaultVignette: 10,
    },
  },

  // ===================== 夜景氛圍 (Night) =====================
  {
    id: 'night-cinestill-800t',
    name: 'CineStill 800T',
    nameEn: 'CineStill 800T',
    category: 'night',
    featured: true,
    tag: '800T',
    description: '經典鎢絲燈夜景底片，冷青城市夜色與暖紅高光光暈',
    defaultIntensity: 90,
    recipe: {
      exposure: -0.05,
      masterCurve: [[0, 0.025], [0.18, 0.155], [0.5, 0.495], [0.82, 0.86], [1, 0.975]],
      rCurve: [[0, 0], [0.5, 0.485], [0.84, 0.88], [1, 1]],
      gCurve: [[0, 0.012], [0.5, 0.505], [1, 0.985]],
      bCurve: [[0, 0.032], [0.5, 0.535], [1, 0.98]],
      hsl: [
        { center: 215, width: 42, hue: -18, sat: 1.14, val: -0.05 },
        { center: 8, width: 28, hue: -4, sat: 1.24, val: 0.04 },
        { center: 35, width: 28, hue: -6, sat: 1.15, val: 0.03 },
      ],
      splitTone: { shadows: [-0.024, 0.012, 0.034], midtones: [-0.008, 0.004, 0.014], highlights: [0.032, 0.010, -0.016] },
      defaultHalation: 42,
      defaultGrain: 20,
      defaultVignette: 22,
    },
  },
  {
    id: 'night-tokyo-neon',
    name: '東京霓虹',
    nameEn: 'Tokyo Neon',
    category: 'night',
    tag: 'NIGHT',
    description: '深夜冷藍暗部與鮮明霓虹紅青對比，雨夜街拍神器',
    defaultIntensity: 88,
    recipe: {
      exposure: -0.08,
      masterCurve: [[0, 0.015], [0.18, 0.14], [0.5, 0.49], [0.82, 0.87], [1, 0.98]],
      rCurve: [[0, 0.005], [0.5, 0.485], [0.85, 0.89], [1, 1]],
      bCurve: [[0, 0.035], [0.5, 0.54], [1, 0.99]],
      hsl: [
        { center: 215, width: 40, hue: -10, sat: 1.18, val: -0.06 },
        { center: 345, width: 32, hue: 4, sat: 1.28, val: 0.04 },
        { center: 185, width: 32, hue: 0, sat: 1.22, val: 0.03 },
      ],
      splitTone: { shadows: [-0.020, 0.006, 0.038], highlights: [0.026, 0.004, 0.018] },
      vibrance: 0.12,
      defaultHalation: 34,
      defaultGrain: 16,
      defaultVignette: 26,
    },
  },
];

// Lazy cache of baked 17x17x17 3D LUTs for instant GPU upload
const bakedCache = new Map<string, Lut3D>();
const IDENTITY_LUT = createIdentityLut(17);

export function getPresetLut(preset: LutPreset): Lut3D {
  if (preset.customLut) return preset.customLut;
  if (!preset.recipe) return IDENTITY_LUT;
  const cached = bakedCache.get(preset.id);
  if (cached) return cached;
  const baked = bakeRecipeToLut3D(preset.recipe, preset.nameEn, 17);
  bakedCache.set(preset.id, baked);
  return baked;
}
