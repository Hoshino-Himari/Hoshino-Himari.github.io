export type FilterCategory =
  | 'natural'
  | 'portrait'
  | 'film'
  | 'cinematic'
  | 'vintage'
  | 'black-and-white'
  | 'landscape'
  | 'food'
  | 'mood'
  | 'night'
  | 'dreamy'
  | 'creative';

export type FilterTab = FilterCategory | 'popular';

export const CATEGORIES: FilterCategory[] = [
  'natural', 'portrait', 'film', 'cinematic', 'vintage', 'black-and-white',
  'landscape', 'food', 'mood', 'night', 'dreamy', 'creative',
];

export const CATEGORY_LABELS: Record<FilterCategory, string> = {
  natural: '自然',
  portrait: '人像',
  film: '底片',
  cinematic: '電影',
  vintage: '復古',
  'black-and-white': '黑白',
  landscape: '風景',
  food: '美食',
  mood: '情緒',
  night: '夜景',
  dreamy: '夢幻',
  creative: '創意',
};

export const FILTER_TABS: FilterTab[] = ['popular', ...CATEGORIES];
export const FILTER_TAB_LABELS: Record<FilterTab, string> = { popular: '熱門', ...CATEGORY_LABELS };

export type HslColor = 'red' | 'orange' | 'yellow' | 'green' | 'aqua' | 'blue' | 'purple' | 'magenta';
export const HSL_COLORS: HslColor[] = ['red', 'orange', 'yellow', 'green', 'aqua', 'blue', 'purple', 'magenta'];

export type HslChannel = { hue: number; saturation: number; luminance: number };
export type ToneCurve = { amount: number; toe: number; shoulder: number };
export type ColorGrade = { hue: number; saturation: number; luminance: number };
export type GradingRecipe = {
  shadows: ColorGrade;
  midtones: ColorGrade;
  highlights: ColorGrade;
  strength: number;
  blending: number;
  balance: number;
};
export type GrainRecipe = { amount: number; size: number; roughness: number; seed: number };
export type VignetteRecipe = { amount: number; midpoint: number; feather: number };
export type BloomRecipe = { amount: number; threshold: number; radius: number };

export type FilterRecipe = {
  exposure: number;
  contrast: number;
  highlights: number;
  shadows: number;
  whites: number;
  blacks: number;
  temperature: number;
  tint: number;
  vibrance: number;
  saturation: number;
  hsl: Record<HslColor, HslChannel>;
  curve: ToneCurve;
  grading: GradingRecipe;
  monochrome: number;
  fade: number;
  grain: GrainRecipe;
  vignette: VignetteRecipe;
  bloom: BloomRecipe;
  skinProtection: number;
  highlightRollOff: number;
  shadowLift: number;
  lutIntensity?: number;
};

export type FilterPreset = {
  id: string;
  name: string;
  nameEn: string;
  category: FilterCategory;
  defaultIntensity: number;
  description: string;
  accent: string;
  recipe: FilterRecipe;
};

const neutralHsl = (): Record<HslColor, HslChannel> => Object.fromEntries(
  HSL_COLORS.map((color) => [color, { hue: 0, saturation: 0, luminance: 0 }]),
) as Record<HslColor, HslChannel>;

const grade = (hue: number, saturation: number, luminance = 0): ColorGrade => ({ hue, saturation, luminance });

const baseRecipe: FilterRecipe = {
  exposure: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  whites: 0,
  blacks: 0,
  temperature: 0,
  tint: 0,
  vibrance: 0,
  saturation: 0,
  hsl: neutralHsl(),
  curve: { amount: 0, toe: 0, shoulder: 0 },
  grading: {
    shadows: grade(220, 0),
    midtones: grade(35, 0),
    highlights: grade(42, 0),
    strength: 0,
    blending: 50,
    balance: 0,
  },
  monochrome: 0,
  fade: 0,
  grain: { amount: 0, size: 1, roughness: 0.5, seed: 17 },
  vignette: { amount: 0, midpoint: 0.68, feather: 0.42 },
  bloom: { amount: 0, threshold: 0.74, radius: 10 },
  skinProtection: 0.86,
  highlightRollOff: 0,
  shadowLift: 0.08,
};

type RecipeOverrides = Partial<Omit<FilterRecipe, 'hsl' | 'curve' | 'grading' | 'grain' | 'vignette' | 'bloom'>> & {
  hsl?: Partial<Record<HslColor, Partial<HslChannel>>>;
  curve?: Partial<ToneCurve>;
  grading?: Partial<Omit<GradingRecipe, 'shadows' | 'midtones' | 'highlights'>> & {
    shadows?: Partial<ColorGrade>;
    midtones?: Partial<ColorGrade>;
    highlights?: Partial<ColorGrade>;
  };
  grain?: Partial<GrainRecipe>;
  vignette?: Partial<VignetteRecipe>;
  bloom?: Partial<BloomRecipe>;
};

const mergeRecipe = (overrides: RecipeOverrides): FilterRecipe => {
  const gradingOverrides = overrides.grading ?? {};
  // `blending` was the old global grading amount. Migrate it to strength while
  // giving the new mask-overlap control its neutral 50% starting point.
  const hasExplicitStrength = gradingOverrides.strength !== undefined;
  const migratedStrength = gradingOverrides.strength ?? gradingOverrides.blending ?? baseRecipe.grading.strength;
  const migratedBlending = hasExplicitStrength ? (gradingOverrides.blending ?? 50) : 50;
  return {
    ...baseRecipe,
    ...overrides,
    hsl: Object.fromEntries(HSL_COLORS.map((color) => [
      color,
      { ...baseRecipe.hsl[color], ...(overrides.hsl?.[color] ?? {}) },
    ])) as Record<HslColor, HslChannel>,
    curve: { ...baseRecipe.curve, ...(overrides.curve ?? {}) },
    grading: {
      ...baseRecipe.grading,
      ...gradingOverrides,
      strength: migratedStrength,
      blending: migratedBlending,
      shadows: { ...baseRecipe.grading.shadows, ...(gradingOverrides.shadows ?? {}) },
      midtones: { ...baseRecipe.grading.midtones, ...(gradingOverrides.midtones ?? {}) },
      highlights: { ...baseRecipe.grading.highlights, ...(gradingOverrides.highlights ?? {}) },
    },
    grain: { ...baseRecipe.grain, ...(overrides.grain ?? {}) },
    vignette: { ...baseRecipe.vignette, ...(overrides.vignette ?? {}) },
    bloom: { ...baseRecipe.bloom, ...(overrides.bloom ?? {}) },
  };
};

const p = (
  id: string,
  name: string,
  nameEn: string,
  category: FilterCategory,
  description: string,
  accent: string,
  defaultIntensity: number,
  recipe: RecipeOverrides,
): FilterPreset => ({ id, name, nameEn, category, defaultIntensity, description, accent, recipe: mergeRecipe(recipe) });

export const FILTERS: FilterPreset[] = [
  // Natural / 自然
  p('natural-clean', '乾淨', 'Clean', 'natural', '輕微提亮，保留原本的光線與色彩', '#d5c29c', 65, {
    exposure: 0.05, contrast: 2, highlights: -10, shadows: 8, whites: -4, blacks: 1, vibrance: 4, saturation: 2,
    skinProtection: 0.96, highlightRollOff: 0.55, curve: { amount: 2, toe: 0.02, shoulder: 0.12 },
    grading: { highlights: grade(40, 2, 1), midtones: grade(28, 1), strength: 4, blending: 50, balance: 0 },
    vignette: { amount: 1, midpoint: 0.76, feather: 0.56 }, grain: { amount: 0, seed: 131 },
  }),
  p('natural-fresh', '清新', 'Fresh', 'natural', '明亮微冷的乾淨白色與自然綠意', '#b8d8d2', 65, {
    exposure: 0.1, contrast: -3, highlights: -14, shadows: 12, whites: -6, temperature: -4, vibrance: 8, saturation: 2,
    skinProtection: 0.94, highlightRollOff: 0.68, curve: { amount: -3, toe: 0.08, shoulder: 0.16 },
    hsl: { green: { hue: -7, saturation: 5, luminance: 2 }, blue: { saturation: 5, luminance: 2 }, yellow: { saturation: -3 } },
    grading: { highlights: grade(190, 4, 2), midtones: grade(195, 2), strength: 7, blending: 54, balance: -2 },
    bloom: { amount: 2, threshold: 0.82, radius: 10 }, grain: { amount: 0, seed: 137 },
  }),
  p('natural-soft', '柔和自然', 'Soft Natural', 'natural', '低反差、微暖且柔軟的日常光線', '#d9c9ad', 68, {
    exposure: 0.06, contrast: -12, highlights: -20, shadows: 18, whites: -9, blacks: 5, temperature: 5, vibrance: 2, fade: 8,
    skinProtection: 0.95, highlightRollOff: 0.76, shadowLift: 0.13, curve: { amount: -7, toe: 0.15, shoulder: 0.2 },
    grading: { shadows: grade(32, 2, 1), highlights: grade(38, 6, 2), midtones: grade(30, 2), strength: 8, blending: 60, balance: 3 },
    bloom: { amount: 3, threshold: 0.78, radius: 12 }, vignette: { amount: 2, midpoint: 0.74, feather: 0.52 }, grain: { amount: 1, seed: 139 },
  }),

  // Portrait / 人像
  p('portrait-skin-glow', '柔光肌', 'Skin Glow', 'portrait', '柔和提亮並保留自然膚色', '#e3ad8e', 65, {
    exposure: 0.09, contrast: 1, highlights: -14, shadows: 11, whites: -6, temperature: 8, vibrance: 7, saturation: 3,
    skinProtection: 0.98, highlightRollOff: 0.8, curve: { amount: 4, toe: 0.04, shoulder: 0.18 },
    hsl: { orange: { saturation: 5, luminance: 5 }, red: { saturation: -2, luminance: 2 }, yellow: { saturation: 2 } },
    grading: { highlights: grade(34, 7, 2), midtones: grade(27, 3, 1), strength: 11, blending: 58, balance: 4 },
    bloom: { amount: 7, threshold: 0.76, radius: 13 }, grain: { amount: 1, seed: 149 }, vignette: { amount: 3, midpoint: 0.74, feather: 0.5 },
  }),
  p('portrait-cream', '奶油人像', 'Cream Portrait', 'portrait', '奶油高光、提起黑位與柔和背景色', '#e2c59e', 68, {
    exposure: 0.05, contrast: -8, highlights: -18, shadows: 15, whites: -8, blacks: 5, temperature: 11, tint: 1, fade: 9,
    skinProtection: 0.97, highlightRollOff: 0.82, shadowLift: 0.11, curve: { amount: -6, toe: 0.15, shoulder: 0.2 },
    hsl: { orange: { saturation: 3, luminance: 4 }, yellow: { hue: -6, saturation: -5 }, green: { saturation: -8 }, blue: { saturation: -6 } },
    grading: { shadows: grade(28, 3), midtones: grade(30, 3), highlights: grade(39, 10, 2), strength: 13, blending: 62, balance: 5 },
    bloom: { amount: 5, threshold: 0.77, radius: 13 }, grain: { amount: 1, seed: 151 }, vignette: { amount: 4, midpoint: 0.7, feather: 0.46 },
  }),
  p('portrait-editorial', '編輯人像', 'Editorial', 'portrait', '中高反差與克制色彩的時裝感', '#9c9f9b', 60, {
    exposure: 0.02, contrast: 18, highlights: -16, shadows: -5, whites: -8, blacks: -2, temperature: -1, vibrance: -4, saturation: -6,
    skinProtection: 0.95, highlightRollOff: 0.74, curve: { amount: 14, toe: 0.05, shoulder: 0.16 },
    hsl: { orange: { saturation: -2, luminance: 3 }, green: { saturation: -18 }, aqua: { saturation: -8 }, blue: { saturation: -14 } },
    grading: { shadows: grade(210, 5, -1), midtones: grade(30, 2), highlights: grade(43, 5, 1), strength: 10, blending: 55, balance: -3 },
    grain: { amount: 5, size: 1.1, roughness: 0.58, seed: 157 }, vignette: { amount: 8, midpoint: 0.65, feather: 0.4 },
  }),

  // Film / 底片
  p('film-kodak-warm', '暖棕膠卷', 'Kodak Warm', 'film', '暖高光、銹紅傾向與柔和藍色', '#c98f67', 65, {
    exposure: 0.02, contrast: 9, highlights: -16, shadows: 11, whites: -8, blacks: 3, temperature: 10, tint: 2, vibrance: 7, saturation: 3, fade: 7,
    skinProtection: 0.9, highlightRollOff: 0.84, shadowLift: 0.08, curve: { amount: 10, toe: 0.1, shoulder: 0.19 },
    hsl: { orange: { hue: -2, saturation: 8, luminance: 3 }, red: { hue: -4, saturation: 4 }, yellow: { hue: -6, saturation: 6 }, blue: { saturation: -6 } },
    grading: { shadows: grade(24, 7), midtones: grade(30, 3), highlights: grade(38, 13, 2), strength: 20, blending: 52, balance: 6 },
    grain: { amount: 10, size: 1.2, roughness: 0.62, seed: 163 }, vignette: { amount: 7, midpoint: 0.67, feather: 0.42 },
  }),
  p('film-fuji-green', '青綠膠卷', 'Fuji Green', 'film', '青綠偏色、柔膚與清涼陰影', '#91b59d', 62, {
    exposure: 0.01, contrast: 6, highlights: -15, shadows: 10, whites: -7, blacks: 2, temperature: -4, tint: -2, vibrance: 2, saturation: -4, fade: 6,
    skinProtection: 0.9, highlightRollOff: 0.8, shadowLift: 0.07, curve: { amount: 8, toe: 0.09, shoulder: 0.18 },
    hsl: { green: { hue: -12, saturation: 8, luminance: 2 }, yellow: { saturation: -7 }, aqua: { hue: -8, saturation: 6 }, blue: { saturation: 5 }, orange: { luminance: 2 } },
    grading: { shadows: grade(166, 8, -1), midtones: grade(188, 3), highlights: grade(44, 6, 1), strength: 18, blending: 54, balance: -4 },
    grain: { amount: 9, size: 1.05, roughness: 0.58, seed: 167 }, vignette: { amount: 5, midpoint: 0.69, feather: 0.44 },
  }),
  p('film-portra-soft', '粉霧膠卷', 'Portra Soft', 'film', '柔桃膚色、低中反差與平滑高光', '#d9ae93', 68, {
    exposure: 0.04, contrast: -5, highlights: -19, shadows: 13, whites: -9, blacks: 5, temperature: 7, tint: 2, vibrance: 3, saturation: -2, fade: 6,
    skinProtection: 0.95, highlightRollOff: 0.9, shadowLift: 0.12, curve: { amount: 2, toe: 0.14, shoulder: 0.22 },
    hsl: { orange: { hue: -2, saturation: 6, luminance: 5 }, red: { hue: -4, saturation: 2, luminance: 2 }, green: { saturation: -12 }, blue: { saturation: -10 } },
    grading: { shadows: grade(28, 4), midtones: grade(26, 3, 1), highlights: grade(35, 8, 2), strength: 14, blending: 66, balance: 4 },
    grain: { amount: 6, size: 1.05, roughness: 0.5, seed: 173 }, bloom: { amount: 2, threshold: 0.8, radius: 10 }, vignette: { amount: 4, midpoint: 0.71, feather: 0.48 },
  }),

  // Cinematic / 電影
  p('cinematic-teal-orange', '青橙劇場', 'Teal & Orange', 'cinematic', '青色陰影、溫暖膚色與克制高光', '#d58b68', 55, {
    exposure: 0.01, contrast: 20, highlights: -18, shadows: -9, whites: -9, blacks: -2, temperature: 1, tint: -3, vibrance: 10, saturation: 4, fade: 3,
    skinProtection: 0.9, highlightRollOff: 0.8, shadowLift: 0.04, curve: { amount: 15, toe: 0.05, shoulder: 0.15 },
    hsl: { orange: { hue: -2, saturation: 8, luminance: 3 }, aqua: { saturation: 12 }, blue: { hue: -8, saturation: 10 }, green: { hue: -16, saturation: -6 } },
    grading: { shadows: grade(190, 16, -1), midtones: grade(24, 3), highlights: grade(32, 14, 2), strength: 25, blending: 54, balance: -5 },
    bloom: { amount: 5, threshold: 0.77, radius: 13 }, grain: { amount: 3, seed: 179 }, vignette: { amount: 13, midpoint: 0.63, feather: 0.4 },
  }),
  p('cinematic-moody', '情緒電影', 'Moody Cinema', 'cinematic', '深色陰影、低飽和環境與溫和亮部', '#71828a', 58, {
    exposure: -0.08, contrast: 18, highlights: -19, shadows: -10, whites: -11, blacks: -3, temperature: -6, tint: -2, vibrance: -5, saturation: -16, fade: 5,
    skinProtection: 0.94, highlightRollOff: 0.86, shadowLift: 0.04, curve: { amount: 15, toe: 0.04, shoulder: 0.17 },
    hsl: { green: { saturation: -20 }, aqua: { saturation: -5 }, blue: { saturation: -12, luminance: -2 }, orange: { saturation: -4, luminance: 2 } },
    grading: { shadows: grade(205, 16, -2), midtones: grade(215, 3), highlights: grade(44, 7, 1), strength: 22, blending: 58, balance: -6 },
    bloom: { amount: 2, threshold: 0.82, radius: 10 }, grain: { amount: 4, size: 1.1, roughness: 0.56, seed: 181 }, vignette: { amount: 18, midpoint: 0.6, feather: 0.38 },
  }),
  p('cinematic-warm', '暖色電影', 'Warm Cinema', 'cinematic', '暖高光、微暖中間調與冷靜陰影', '#c89b66', 60, {
    exposure: 0.03, contrast: 16, highlights: -18, shadows: -5, whites: -8, blacks: -2, temperature: 10, tint: 1, vibrance: 6, saturation: 2, fade: 3,
    skinProtection: 0.91, highlightRollOff: 0.82, curve: { amount: 13, toe: 0.06, shoulder: 0.16 },
    hsl: { orange: { saturation: 8, luminance: 3 }, yellow: { hue: -6, saturation: 7 }, blue: { saturation: -10 } },
    grading: { shadows: grade(210, 7), midtones: grade(32, 6, 1), highlights: grade(36, 14, 2), strength: 21, blending: 56, balance: 5 },
    bloom: { amount: 4, threshold: 0.77, radius: 12 }, grain: { amount: 3, seed: 191 }, vignette: { amount: 12, midpoint: 0.63, feather: 0.41 },
  }),

  // Vintage / 復古
  p('vintage-70s', '70 年代', '70s', 'vintage', '暖黃、褪黑與有手感的底片顆粒', '#c9a16b', 68, {
    exposure: 0.02, contrast: -9, highlights: -18, shadows: 15, whites: -10, blacks: 8, temperature: 17, tint: 3, vibrance: -3, saturation: -9, fade: 20,
    skinProtection: 0.9, highlightRollOff: 0.87, shadowLift: 0.16, curve: { amount: -10, toe: 0.25, shoulder: 0.22 },
    hsl: { yellow: { hue: -8, saturation: 8, luminance: 2 }, orange: { saturation: 5 }, blue: { saturation: -22 }, green: { hue: -10, saturation: -8 } },
    grading: { shadows: grade(34, 7), midtones: grade(38, 5), highlights: grade(45, 10, 2), strength: 16, blending: 62, balance: 8 },
    grain: { amount: 12, size: 1.35, roughness: 0.66, seed: 197 }, vignette: { amount: 8, midpoint: 0.67, feather: 0.4 },
  }),
  p('vintage-90s', '90 年代', '90s', 'vintage', '微冷偏綠、閃光感與明顯顆粒', '#9ea98d', 65, {
    exposure: 0.04, contrast: 7, highlights: -15, shadows: 10, whites: -6, blacks: 2, temperature: -4, tint: -3, vibrance: -5, saturation: -13, fade: 14,
    skinProtection: 0.88, highlightRollOff: 0.78, curve: { amount: 7, toe: 0.13, shoulder: 0.16 },
    hsl: { green: { hue: 8, saturation: -8 }, yellow: { saturation: -8 }, red: { hue: -4, saturation: 6 }, blue: { saturation: 5 } },
    grading: { shadows: grade(158, 9, -1), midtones: grade(190, 3), highlights: grade(42, 5, 1), strength: 13, blending: 52, balance: -3 },
    grain: { amount: 18, size: 1.55, roughness: 0.7, seed: 199 }, vignette: { amount: 5, midpoint: 0.7, feather: 0.48 },
  }),
  p('vintage-polaroid', '拍立得奶油', 'Polaroid', 'vintage', '奶油高光、抬起黑位與輕柔褪色', '#dfc9a8', 68, {
    exposure: 0.08, contrast: -12, highlights: -19, shadows: 17, whites: -12, blacks: 10, temperature: 9, tint: 1, vibrance: -4, saturation: -9, fade: 22,
    skinProtection: 0.92, highlightRollOff: 0.92, shadowLift: 0.2, curve: { amount: -12, toe: 0.3, shoulder: 0.24 },
    hsl: { orange: { saturation: 4, luminance: 3 }, yellow: { hue: -5, saturation: -4 }, green: { saturation: -15 }, blue: { saturation: -13 } },
    grading: { shadows: grade(34, 4, 1), midtones: grade(33, 2), highlights: grade(40, 9, 2), strength: 14, blending: 66, balance: 7 },
    bloom: { amount: 4, threshold: 0.78, radius: 13 }, grain: { amount: 7, size: 1.2, roughness: 0.54, seed: 211 }, vignette: { amount: 3, midpoint: 0.73, feather: 0.54 },
  }),

  // Black & White / 黑白
  p('bw-classic', '經典黑白', 'Classic B&W', 'black-and-white', '自然灰階、均衡反差與清楚層次', '#a9aaa6', 100, {
    exposure: 0.02, contrast: 8, highlights: -15, shadows: 10, whites: -7, blacks: 2, monochrome: 100, fade: 2,
    skinProtection: 0, highlightRollOff: 0.88, shadowLift: 0.05, curve: { amount: 8, toe: 0.08, shoulder: 0.17 },
    grain: { amount: 4, size: 1.05, roughness: 0.52, seed: 223 }, vignette: { amount: 5, midpoint: 0.7, feather: 0.46 },
  }),
  p('bw-noir', '黑色電影', 'Film Noir', 'black-and-white', '深黑、高反差與帶重量的電影陰影', '#5d5d5b', 100, {
    exposure: -0.1, contrast: 30, highlights: -18, shadows: -10, whites: -9, blacks: -5, monochrome: 100, fade: 1,
    skinProtection: 0, highlightRollOff: 0.8, shadowLift: 0.01, curve: { amount: 22, toe: 0.02, shoulder: 0.14 },
    grain: { amount: 11, size: 1.25, roughness: 0.67, seed: 227 }, vignette: { amount: 25, midpoint: 0.56, feather: 0.34 },
  }),
  p('bw-silver', '銀鹽高光', 'Silver', 'black-and-white', '明亮高光、豐富中灰與細緻顆粒', '#d0d0ca', 100, {
    exposure: 0.12, contrast: 4, highlights: -24, shadows: 18, whites: -13, blacks: 4, monochrome: 100, fade: 4,
    skinProtection: 0, highlightRollOff: 0.94, shadowLift: 0.16, curve: { amount: -4, toe: 0.18, shoulder: 0.25 },
    grain: { amount: 3, size: 0.95, roughness: 0.46, seed: 229 }, bloom: { amount: 2, threshold: 0.8, radius: 11 }, vignette: { amount: 2, midpoint: 0.77, feather: 0.58 },
  }),

  // Landscape / 風景
  p('landscape-nature', '自然風景', 'Nature', 'landscape', '自然綠意、受控黃綠與保留藍天', '#87ae79', 64, {
    exposure: 0.04, contrast: 8, highlights: -12, shadows: 9, whites: -4, temperature: -1, vibrance: 10, saturation: 4,
    highlightRollOff: 0.7, curve: { amount: 6, toe: 0.05, shoulder: 0.15 },
    hsl: { green: { saturation: 10, luminance: 5 }, yellow: { saturation: -6 }, blue: { saturation: 5, luminance: 2 }, aqua: { saturation: 3 } },
    grading: { shadows: grade(152, 4), midtones: grade(112, 3), highlights: grade(48, 3, 1), strength: 8, blending: 50, balance: -1 },
    vignette: { amount: 3, midpoint: 0.71, feather: 0.48 }, grain: { amount: 1, seed: 233 },
  }),
  p('landscape-forest', '深林', 'Forest', 'landscape', '深綠、微冷陰影與更有深度的樹林', '#3f7254', 62, {
    exposure: -0.02, contrast: 16, highlights: -16, shadows: -6, whites: -8, blacks: -2, temperature: -6, vibrance: 8, saturation: 3,
    highlightRollOff: 0.78, shadowLift: 0.04, curve: { amount: 12, toe: 0.04, shoulder: 0.17 },
    hsl: { green: { hue: -10, saturation: 16, luminance: -2 }, yellow: { saturation: -12, luminance: -2 }, aqua: { saturation: 5 }, blue: { saturation: 5 } },
    grading: { shadows: grade(190, 9, -1), midtones: grade(150, 4), highlights: grade(43, 4), strength: 12, blending: 56, balance: -5 },
    vignette: { amount: 10, midpoint: 0.64, feather: 0.4 }, grain: { amount: 2, seed: 239 },
  }),
  p('landscape-ocean', '清透海洋', 'Ocean', 'landscape', '乾淨水色、豐富藍色與明亮海面', '#65a9bd', 66, {
    exposure: 0.05, contrast: 10, highlights: -16, shadows: 8, whites: -6, temperature: -6, vibrance: 9, saturation: 5,
    highlightRollOff: 0.84, curve: { amount: 8, toe: 0.06, shoulder: 0.19 },
    hsl: { aqua: { hue: -8, saturation: 16, luminance: 4 }, blue: { saturation: 12, luminance: 3 }, green: { saturation: -5 }, yellow: { saturation: -4 } },
    grading: { shadows: grade(205, 8), midtones: grade(194, 3), highlights: grade(191, 5, 2), strength: 11, blending: 54, balance: -4 },
    bloom: { amount: 2, threshold: 0.82, radius: 11 }, vignette: { amount: 2, midpoint: 0.74, feather: 0.52 }, grain: { amount: 0, seed: 241 },
  }),

  // Food / 美食
  p('food-delicious', '好吃', 'Delicious', 'food', '暖色食物、紅橙重點與自然白盤', '#d78858', 64, {
    exposure: 0.08, contrast: 8, highlights: -14, shadows: 10, whites: -8, temperature: 12, vibrance: 8, saturation: 4,
    skinProtection: 0.18, highlightRollOff: 0.78, curve: { amount: 6, toe: 0.05, shoulder: 0.18 },
    hsl: { orange: { saturation: 14, luminance: 4 }, red: { saturation: 8, luminance: 2 }, yellow: { hue: -8, saturation: -3 }, green: { saturation: 3 } },
    grading: { shadows: grade(28, 4), midtones: grade(33, 4), highlights: grade(40, 8, 1), strength: 10, blending: 50, balance: 5 },
    bloom: { amount: 2, threshold: 0.82, radius: 10 }, vignette: { amount: 4, midpoint: 0.7, feather: 0.46 }, grain: { amount: 1, seed: 251 },
  }),
  p('food-cafe', '咖啡館', 'Cafe', 'food', '溫暖棕色、奶油高光與舒適陰影', '#a67b5d', 62, {
    exposure: 0.02, contrast: -8, highlights: -18, shadows: 14, whites: -10, blacks: 6, temperature: 18, tint: 2, vibrance: 2, saturation: -3, fade: 6,
    skinProtection: 0.2, highlightRollOff: 0.84, shadowLift: 0.13, curve: { amount: -5, toe: 0.16, shoulder: 0.2 },
    hsl: { orange: { saturation: 7, luminance: 3 }, yellow: { hue: -12, saturation: -4 }, red: { saturation: 3 }, blue: { saturation: -12 } },
    grading: { shadows: grade(27, 5), midtones: grade(33, 4), highlights: grade(40, 10, 2), strength: 12, blending: 62, balance: 7 },
    bloom: { amount: 3, threshold: 0.78, radius: 12 }, vignette: { amount: 6, midpoint: 0.68, feather: 0.42 }, grain: { amount: 3, seed: 257 },
  }),
  p('food-fresh', '鮮食', 'Fresh Food', 'food', '明亮中性、清爽綠意與乾淨白色', '#a4bf89', 66, {
    exposure: 0.1, contrast: 2, highlights: -12, shadows: 12, whites: -8, temperature: 3, vibrance: 8, saturation: 4,
    skinProtection: 0.18, highlightRollOff: 0.72, curve: { amount: 3, toe: 0.04, shoulder: 0.16 },
    hsl: { green: { saturation: 10, luminance: 4 }, yellow: { saturation: 2 }, orange: { saturation: 6, luminance: 2 }, blue: { saturation: 3 } },
    grading: { shadows: grade(150, 3), midtones: grade(42, 2), highlights: grade(48, 4, 1), strength: 7, blending: 48, balance: 2 },
    vignette: { amount: 1, midpoint: 0.76, feather: 0.58 }, grain: { amount: 0, seed: 263 },
  }),

  // Mood / 情緒
  p('mood-cozy', '療癒', 'Cozy', 'mood', '暖、柔和而有安全感的色彩包覆', '#cba878', 62, {
    exposure: 0.05, contrast: -9, highlights: -18, shadows: 16, whites: -9, blacks: 5, temperature: 15, tint: 2, vibrance: 2, saturation: -3, fade: 8,
    skinProtection: 0.88, highlightRollOff: 0.86, shadowLift: 0.13, curve: { amount: -6, toe: 0.17, shoulder: 0.2 },
    hsl: { orange: { saturation: 6, luminance: 3 }, yellow: { hue: -6, saturation: 2 }, blue: { saturation: -12 } },
    grading: { shadows: grade(32, 5), midtones: grade(30, 4), highlights: grade(41, 9, 2), strength: 13, blending: 64, balance: 6 },
    bloom: { amount: 5, threshold: 0.76, radius: 14 }, vignette: { amount: 5, midpoint: 0.69, feather: 0.45 }, grain: { amount: 1, seed: 269 },
  }),
  p('mood-melancholy', '微憂', 'Melancholy', 'mood', '低飽和、偏冷與帶藍的陰影情緒', '#71869b', 58, {
    exposure: -0.04, contrast: 8, highlights: -15, shadows: 8, whites: -8, blacks: 1, temperature: -14, tint: -2, vibrance: -7, saturation: -20, fade: 7,
    skinProtection: 0.92, highlightRollOff: 0.8, shadowLift: 0.07, curve: { amount: 8, toe: 0.11, shoulder: 0.18 },
    hsl: { blue: { saturation: 10, luminance: -2 }, aqua: { saturation: 5 }, green: { saturation: -8 }, orange: { saturation: -6, luminance: 2 } },
    grading: { shadows: grade(215, 15, -2), midtones: grade(205, 3), highlights: grade(220, 4, 1), strength: 15, blending: 56, balance: -7 },
    grain: { amount: 4, size: 1.1, roughness: 0.58, seed: 271 }, vignette: { amount: 9, midpoint: 0.64, feather: 0.4 },
  }),
  p('mood-romantic', '浪漫', 'Romantic', 'mood', '柔暖玫瑰、高光柔化與輕微夢幻感', '#d39ca0', 60, {
    exposure: 0.08, contrast: -4, highlights: -20, shadows: 13, whites: -10, temperature: 10, tint: 6, vibrance: 6, saturation: 2, fade: 4,
    skinProtection: 0.94, highlightRollOff: 0.88, shadowLift: 0.1, curve: { amount: -2, toe: 0.11, shoulder: 0.22 },
    hsl: { red: { hue: -5, saturation: 8, luminance: 2 }, orange: { saturation: 6, luminance: 3 }, magenta: { saturation: 5 }, blue: { saturation: -5 } },
    grading: { shadows: grade(330, 6), midtones: grade(28, 4, 1), highlights: grade(348, 10, 2), strength: 12, blending: 62, balance: 5 },
    bloom: { amount: 8, threshold: 0.75, radius: 15 }, vignette: { amount: 3, midpoint: 0.72, feather: 0.5 }, grain: { amount: 1, seed: 277 },
  }),

  // Night / 夜景
  p('night-tokyo', '東京夜色', 'Tokyo Night', 'night', '冷色城市陰影、受控紅色招牌與深夜黑', '#637ca0', 60, {
    exposure: -0.12, contrast: 22, highlights: -22, shadows: -8, whites: -12, blacks: -3, temperature: -12, tint: 3, vibrance: 10, saturation: 3, fade: 2,
    skinProtection: 0.82, highlightRollOff: 0.88, shadowLift: 0.03, curve: { amount: 18, toe: 0.03, shoulder: 0.15 },
    hsl: { red: { saturation: 12, luminance: 2 }, aqua: { saturation: 11 }, blue: { saturation: 8, luminance: -2 }, orange: { saturation: 5 } },
    grading: { shadows: grade(210, 18, -2), midtones: grade(224, 4), highlights: grade(7, 12, 2), strength: 24, blending: 52, balance: -7 },
    bloom: { amount: 8, threshold: 0.67, radius: 16 }, vignette: { amount: 18, midpoint: 0.58, feather: 0.36 }, grain: { amount: 3, seed: 281 },
  }),
  p('night-cyberpunk', '霓虹脈衝', 'Cyberpunk', 'night', '青紫霓虹、高反差但避免大面積偏色', '#a26dcc', 58, {
    exposure: -0.08, contrast: 28, highlights: -18, shadows: -14, whites: -10, blacks: -3, temperature: -16, tint: 12, vibrance: 20, saturation: 8, fade: 2,
    skinProtection: 0.78, highlightRollOff: 0.8, shadowLift: 0.02, curve: { amount: 21, toe: 0.02, shoulder: 0.13 },
    hsl: { aqua: { saturation: 20 }, magenta: { saturation: 18 }, purple: { saturation: 14, luminance: 2 }, blue: { saturation: 12 }, red: { saturation: 5 } },
    grading: { shadows: grade(212, 20, -2), midtones: grade(275, 5), highlights: grade(316, 22, 2), strength: 30, blending: 48, balance: -8 },
    bloom: { amount: 14, threshold: 0.64, radius: 18 }, vignette: { amount: 22, midpoint: 0.56, feather: 0.34 }, grain: { amount: 4, seed: 283 },
  }),
  p('night-city-lights', '城市燈火', 'City Lights', 'night', '暖色燈光、冷色環境與高光回收', '#c38d5c', 62, {
    exposure: -0.04, contrast: 18, highlights: -24, shadows: -5, whites: -13, blacks: -2, temperature: 4, tint: -1, vibrance: 8, saturation: 3, fade: 3,
    skinProtection: 0.82, highlightRollOff: 0.94, shadowLift: 0.03, curve: { amount: 14, toe: 0.04, shoulder: 0.19 },
    hsl: { red: { saturation: 10, luminance: 2 }, orange: { saturation: 10, luminance: 3 }, yellow: { saturation: 5 }, blue: { saturation: 6 }, aqua: { saturation: 5 } },
    grading: { shadows: grade(205, 10, -1), midtones: grade(215, 3), highlights: grade(38, 16, 2), strength: 23, blending: 58, balance: 4 },
    bloom: { amount: 10, threshold: 0.68, radius: 17 }, vignette: { amount: 16, midpoint: 0.59, feather: 0.38 }, grain: { amount: 3, seed: 293 },
  }),

  // Dreamy / 夢幻
  p('dreamy-soft-glow', '柔光暈', 'Soft Glow', 'dreamy', '低反差與真正亮部 Bloom，保留影像細節', '#ead6c1', 58, {
    exposure: 0.12, contrast: -14, highlights: -24, shadows: 18, whites: -12, blacks: 5, temperature: 5, vibrance: 1, saturation: -2, fade: 6,
    skinProtection: 0.94, highlightRollOff: 0.92, shadowLift: 0.15, curve: { amount: -10, toe: 0.2, shoulder: 0.26 },
    grading: { shadows: grade(32, 2), midtones: grade(30, 2), highlights: grade(42, 7, 2), strength: 8, blending: 70, balance: 4 },
    bloom: { amount: 18, threshold: 0.64, radius: 19 }, vignette: { amount: 2, midpoint: 0.76, feather: 0.58 }, grain: { amount: 0, seed: 307 },
  }),
  p('dreamy-pastel', '粉彩', 'Pastel', 'dreamy', '提亮色彩、降低飽和與粉藍色的輕盈感', '#d3b8c7', 60, {
    exposure: 0.08, contrast: -12, highlights: -16, shadows: 20, whites: -11, blacks: 8, temperature: 4, tint: 2, vibrance: -5, saturation: -12, fade: 10,
    skinProtection: 0.92, highlightRollOff: 0.86, shadowLift: 0.18, curve: { amount: -12, toe: 0.25, shoulder: 0.25 },
    hsl: { red: { hue: -8, saturation: 6, luminance: 2 }, magenta: { saturation: 6 }, blue: { hue: 8, saturation: 4, luminance: 3 }, green: { saturation: -8 }, yellow: { saturation: -5 } },
    grading: { shadows: grade(300, 5), midtones: grade(28, 3), highlights: grade(345, 6, 2), strength: 12, blending: 64, balance: 3 },
    bloom: { amount: 5, threshold: 0.76, radius: 14 }, grain: { amount: 1, seed: 311 }, vignette: { amount: 2, midpoint: 0.74, feather: 0.54 },
  }),
  p('dreamy-angel', '天使', 'Angel', 'dreamy', '明亮暖白高光、柔膚與極低顆粒', '#efe4d1', 55, {
    exposure: 0.16, contrast: -8, highlights: -26, shadows: 20, whites: -15, blacks: 6, temperature: 8, vibrance: 2, saturation: -2, fade: 5,
    skinProtection: 0.97, highlightRollOff: 0.96, shadowLift: 0.2, curve: { amount: -5, toe: 0.22, shoulder: 0.28 },
    hsl: { orange: { saturation: 4, luminance: 5 }, red: { saturation: 2 }, blue: { saturation: -8 } },
    grading: { shadows: grade(32, 2), midtones: grade(32, 2, 1), highlights: grade(43, 6, 2), strength: 9, blending: 72, balance: 4 },
    bloom: { amount: 12, threshold: 0.68, radius: 17 }, vignette: { amount: 1, midpoint: 0.78, feather: 0.62 }, grain: { amount: 0.5, seed: 313 },
  }),

  // Creative / 創意
  p('creative-infrared', '紅外線', 'Infrared', 'creative', '紅外線式的紅綠分離與創意色彩', '#d27676', 58, {
    exposure: 0.04, contrast: 12, highlights: -10, shadows: 10, whites: -4, temperature: -5, tint: 8, vibrance: 12, saturation: 8,
    skinProtection: 0.18, highlightRollOff: 0.7, curve: { amount: 12, toe: 0.04, shoulder: 0.17 },
    hsl: { red: { hue: -8, saturation: 18, luminance: 4 }, orange: { saturation: 8 }, green: { hue: 48, saturation: 35, luminance: 18 }, yellow: { hue: 26, saturation: 18 }, blue: { saturation: -35 }, aqua: { saturation: -20 } },
    grading: { shadows: grade(300, 10, -1), midtones: grade(330, 4), highlights: grade(8, 14, 2), strength: 18, blending: 50, balance: 0 },
    grain: { amount: 4, size: 1.1, roughness: 0.58, seed: 317 }, vignette: { amount: 5, midpoint: 0.68, feather: 0.44 },
  }),
  p('creative-duotone', '雙色映射', 'Duotone', 'creative', '以深藍與暖金建立雙色影調', '#aa8bcb', 62, {
    exposure: 0.02, contrast: 10, highlights: -16, shadows: 11, whites: -8, blacks: 3, temperature: 2, saturation: -8, monochrome: 100,
    skinProtection: 0, highlightRollOff: 0.84, curve: { amount: 8, toe: 0.1, shoulder: 0.19 },
    grading: { shadows: grade(250, 32, -2), midtones: grade(270, 8), highlights: grade(40, 28, 2), strength: 70, blending: 58, balance: 0 },
    grain: { amount: 3, size: 1.1, roughness: 0.54, seed: 331 }, vignette: { amount: 8, midpoint: 0.64, feather: 0.42 },
  }),
  p('creative-vhs', 'VHS 復古', 'VHS', 'creative', '褪色、顆粒與柔對比的錄影帶色彩', '#9c9d6c', 58, {
    exposure: 0.01, contrast: -8, highlights: -14, shadows: 13, whites: -8, blacks: 6, temperature: -3, tint: 2, vibrance: -2, saturation: -7, fade: 20,
    skinProtection: 0.76, highlightRollOff: 0.76, shadowLift: 0.12, curve: { amount: -6, toe: 0.18, shoulder: 0.18 },
    hsl: { red: { hue: -5, saturation: 6 }, green: { hue: -9, saturation: 5 }, aqua: { saturation: 9 }, blue: { saturation: 7 }, yellow: { saturation: -8 } },
    grading: { shadows: grade(184, 8), midtones: grade(55, 3), highlights: grade(45, 7, 1), strength: 11, blending: 52, balance: -2 },
    grain: { amount: 22, size: 1.7, roughness: 0.72, seed: 337 }, vignette: { amount: 6, midpoint: 0.66, feather: 0.4 },
  }),
];

export const POPULAR_FILTER_IDS = [
  'natural-clean', 'portrait-skin-glow', 'film-portra-soft', 'cinematic-teal-orange',
  'vintage-90s', 'bw-classic', 'landscape-nature', 'food-delicious',
  'mood-cozy', 'night-tokyo', 'dreamy-soft-glow', 'creative-vhs',
] as const;

export const POPULAR_FILTERS = POPULAR_FILTER_IDS.map((id) => FILTERS.find((filter) => filter.id === id)!).filter(Boolean);
