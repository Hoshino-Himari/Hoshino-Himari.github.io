export type FilterCategory = '人像' | '日系' | '底片' | '電影' | '城市' | '黑白';

export type HslColor = 'red' | 'orange' | 'yellow' | 'green' | 'aqua' | 'blue' | 'purple' | 'magenta';
export const HSL_COLORS: HslColor[] = ['red', 'orange', 'yellow', 'green', 'aqua', 'blue', 'purple', 'magenta'];

export type HslChannel = { hue: number; saturation: number; luminance: number };
export type ToneCurve = { amount: number; toe: number; shoulder: number };
export type ColorGrade = { hue: number; saturation: number; luminance: number };
export type GradingRecipe = {
  shadows: ColorGrade;
  midtones: ColorGrade;
  highlights: ColorGrade;
  balance: number;
  blending: number;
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
    balance: 0,
    blending: 0,
  },
  monochrome: 0,
  fade: 0,
  grain: { amount: 0, size: 1, roughness: 0.5, seed: 17 },
  vignette: { amount: 0, midpoint: 0.68, feather: 0.42 },
  bloom: { amount: 0, threshold: 0.74, radius: 10 },
  skinProtection: 0.86,
  highlightRollOff: 0.8,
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

const mergeRecipe = (overrides: RecipeOverrides): FilterRecipe => ({
  ...baseRecipe,
  ...overrides,
  hsl: Object.fromEntries(HSL_COLORS.map((color) => [
    color,
    { ...baseRecipe.hsl[color], ...(overrides.hsl?.[color] ?? {}) },
  ])) as Record<HslColor, HslChannel>,
  curve: { ...baseRecipe.curve, ...(overrides.curve ?? {}) },
  grading: {
    ...baseRecipe.grading,
    ...(overrides.grading ?? {}),
    shadows: { ...baseRecipe.grading.shadows, ...(overrides.grading?.shadows ?? {}) },
    midtones: { ...baseRecipe.grading.midtones, ...(overrides.grading?.midtones ?? {}) },
    highlights: { ...baseRecipe.grading.highlights, ...(overrides.grading?.highlights ?? {}) },
  },
  grain: { ...baseRecipe.grain, ...(overrides.grain ?? {}) },
  vignette: { ...baseRecipe.vignette, ...(overrides.vignette ?? {}) },
  bloom: { ...baseRecipe.bloom, ...(overrides.bloom ?? {}) },
});

const p = (
  id: string,
  name: string,
  category: FilterCategory,
  description: string,
  accent: string,
  recipe: RecipeOverrides,
): FilterPreset => ({ id, name, category, defaultIntensity: DEFAULT_INTENSITIES[id] ?? 68, description, accent, recipe: mergeRecipe(recipe) });

const DEFAULT_INTENSITIES: Record<string, number> = {
  cream: 66,
  skin: 68,
  peach: 64,
  clear: 62,
  tokyo: 66,
  kyoto: 64,
  airblue: 62,
  daily: 65,
  negative: 66,
  warmfilm: 64,
  faded: 60,
  snapshot: 62,
  tealorange: 58,
  midnight: 56,
  goldroad: 60,
  story: 54,
  neon: 64,
  street: 60,
  hongkong: 62,
  metro: 66,
  softmono: 84,
  documentary: 88,
  deepblack: 78,
  highkey: 82,
};

export const FILTERS: FilterPreset[] = [
  p('cream', '柔光奶油', '人像', '柔和高光與細緻膚色', '#ead8bd', {
    exposure: 0.08, contrast: -10, highlights: -16, shadows: 14, whites: -8, temperature: 11, tint: 1,
    vibrance: 6, saturation: 4, fade: 5, skinProtection: 0.92, highlightRollOff: 0.86, shadowLift: 0.12,
    curve: { amount: -5, toe: 0.08, shoulder: 0.16 }, grain: { amount: 2, size: 1, roughness: 0.45, seed: 11 },
    vignette: { amount: 5, midpoint: 0.72, feather: 0.5 }, bloom: { amount: 7, threshold: 0.76, radius: 13 },
    grading: { highlights: grade(38, 8, 1), midtones: grade(28, 3), blending: 74, balance: 4 },
    hsl: { orange: { saturation: 4, luminance: 3 }, red: { saturation: 2, luminance: 2 } },
  }),
  p('skin', '自然膚色', '人像', '保留真實質感與健康氣色', '#d49f79', {
    exposure: 0.04, contrast: 5, highlights: -12, shadows: 10, whites: -5, temperature: 6,
    vibrance: 8, saturation: 4, fade: 2, skinProtection: 0.97, highlightRollOff: 0.9, shadowLift: 0.06,
    curve: { amount: 4, toe: 0.04, shoulder: 0.18 }, grain: { amount: 1, size: 1, roughness: 0.4, seed: 19 },
    vignette: { amount: 3, midpoint: 0.74, feather: 0.5 }, bloom: { amount: 3, threshold: 0.8, radius: 9 },
    grading: { highlights: grade(34, 5, 1), midtones: grade(28, 2), blending: 80, balance: 3 },
    hsl: { orange: { saturation: 7, luminance: 2 }, red: { saturation: 3, luminance: 2 }, yellow: { saturation: 2 } },
  }),
  p('peach', '蜜桃暖陽', '人像', '溫暖透亮的蜜桃光澤', '#ef9a78', {
    exposure: 0.1, contrast: 5, highlights: -14, shadows: 12, whites: -6, temperature: 14, tint: 4,
    vibrance: 13, saturation: 7, fade: 2, skinProtection: 0.88, highlightRollOff: 0.88, shadowLift: 0.08,
    curve: { amount: 5, toe: 0.05, shoulder: 0.2 }, grain: { amount: 1, size: 1, roughness: 0.48, seed: 23 },
    vignette: { amount: 4, midpoint: 0.72, feather: 0.48 }, bloom: { amount: 6, threshold: 0.74, radius: 12 },
    grading: { highlights: grade(28, 13, 2), midtones: grade(18, 5, 1), blending: 70, balance: 7 },
    hsl: { orange: { hue: -2, saturation: 12, luminance: 4 }, red: { hue: -3, saturation: 7, luminance: 2 }, yellow: { hue: -8, saturation: 4 } },
  }),
  p('clear', '清透冷白', '人像', '清爽明亮的冷調人像', '#bad6db', {
    exposure: 0.16, contrast: -6, highlights: -18, shadows: 16, whites: -12, temperature: -13,
    vibrance: -4, saturation: -8, fade: 5, skinProtection: 0.9, highlightRollOff: 0.92, shadowLift: 0.14,
    curve: { amount: -6, toe: 0.14, shoulder: 0.22 }, grain: { amount: 1, size: 1, roughness: 0.4, seed: 29 },
    vignette: { amount: 2, midpoint: 0.76, feather: 0.52 }, bloom: { amount: 5, threshold: 0.78, radius: 11 },
    grading: { highlights: grade(205, 7, 2), midtones: grade(198, 3), blending: 74, balance: -3 },
    hsl: { orange: { saturation: -5, luminance: 4 }, blue: { saturation: 6, luminance: 4 }, aqua: { saturation: 5, luminance: 3 } },
  }),

  p('tokyo', '東京晴日', '日系', '明亮空氣感與輕柔藍色', '#bcd9d5', {
    exposure: 0.14, contrast: -12, highlights: -20, shadows: 18, whites: -10, temperature: -5,
    vibrance: -2, saturation: -8, fade: 10, skinProtection: 0.9, highlightRollOff: 0.9, shadowLift: 0.15,
    curve: { amount: -8, toe: 0.16, shoulder: 0.24 }, grain: { amount: 1, size: 1, roughness: 0.5, seed: 31 },
    vignette: { amount: 3, midpoint: 0.74, feather: 0.54 }, bloom: { amount: 5, threshold: 0.78, radius: 12 },
    grading: { highlights: grade(174, 7, 2), midtones: grade(190, 3), blending: 78, balance: -4 },
    hsl: { blue: { saturation: 8, luminance: 5 }, aqua: { hue: -8, saturation: 7, luminance: 3 }, green: { hue: -10, saturation: -5 } },
  }),
  p('kyoto', '京都暮色', '日系', '安靜溫柔的黃昏質感', '#ba9277', {
    exposure: -0.03, contrast: -8, highlights: -18, shadows: 14, whites: -7, temperature: 12, tint: 2,
    vibrance: -3, saturation: -10, fade: 18, skinProtection: 0.88, highlightRollOff: 0.88, shadowLift: 0.14,
    curve: { amount: -7, toe: 0.2, shoulder: 0.2 }, grain: { amount: 4, size: 1.2, roughness: 0.55, seed: 37 },
    vignette: { amount: 8, midpoint: 0.68, feather: 0.42 }, bloom: { amount: 2, threshold: 0.82, radius: 10 },
    grading: { shadows: grade(24, 6, 1), highlights: grade(34, 9, 1), midtones: grade(28, 3), blending: 74, balance: 7 },
    hsl: { orange: { hue: -3, saturation: 5, luminance: 2 }, yellow: { hue: -10, saturation: -3 }, blue: { saturation: -8 } },
  }),
  p('airblue', '淡藍空氣', '日系', '偏藍低飽和的透明感', '#8fafc3', {
    exposure: 0.08, contrast: -10, highlights: -16, shadows: 16, whites: -10, temperature: -16, tint: -2,
    vibrance: -6, saturation: -16, fade: 10, skinProtection: 0.88, highlightRollOff: 0.9, shadowLift: 0.14,
    curve: { amount: -8, toe: 0.18, shoulder: 0.24 }, grain: { amount: 2, size: 1, roughness: 0.5, seed: 41 },
    vignette: { amount: 5, midpoint: 0.7, feather: 0.46 }, bloom: { amount: 3, threshold: 0.8, radius: 12 },
    grading: { shadows: grade(205, 9, 0), highlights: grade(198, 6, 2), midtones: grade(200, 3), blending: 78, balance: -6 },
    hsl: { blue: { saturation: 8, luminance: 2 }, aqua: { saturation: 10, luminance: 2 }, green: { hue: -12, saturation: -12 } },
  }),
  p('daily', '米白日常', '日系', '乾淨柔和的生活色彩', '#d8ceb7', {
    exposure: 0.12, contrast: -14, highlights: -22, shadows: 20, whites: -12, temperature: 8, tint: 1,
    vibrance: -4, saturation: -12, fade: 17, skinProtection: 0.91, highlightRollOff: 0.92, shadowLift: 0.17,
    curve: { amount: -9, toe: 0.22, shoulder: 0.26 }, grain: { amount: 1, size: 1, roughness: 0.46, seed: 43 },
    vignette: { amount: 2, midpoint: 0.76, feather: 0.58 }, bloom: { amount: 6, threshold: 0.78, radius: 13 },
    grading: { shadows: grade(36, 3, 1), highlights: grade(38, 7, 2), midtones: grade(34, 2), blending: 80, balance: 5 },
    hsl: { orange: { saturation: 4, luminance: 4 }, yellow: { saturation: -6, luminance: 2 }, green: { saturation: -8 } },
  }),

  p('negative', '經典負片', '底片', '飽滿顏色與柔和反差', '#c2a879', {
    exposure: 0.01, contrast: 10, highlights: -17, shadows: 12, whites: -8, blacks: 3, temperature: 7, tint: 2,
    vibrance: 11, saturation: 4, fade: 8, skinProtection: 0.84, highlightRollOff: 0.84, shadowLift: 0.09,
    curve: { amount: 8, toe: 0.11, shoulder: 0.18 }, grain: { amount: 8, size: 1.1, roughness: 0.6, seed: 47 },
    vignette: { amount: 6, midpoint: 0.68, feather: 0.42 }, bloom: { amount: 0, threshold: 0.8, radius: 9 },
    grading: { shadows: grade(158, 6, 0), highlights: grade(32, 11, 2), midtones: grade(29, 3), blending: 70, balance: 3 },
    hsl: { orange: { saturation: 8, luminance: 2 }, yellow: { hue: -5, saturation: 6 }, green: { hue: -12, saturation: -4 }, blue: { saturation: 5 } },
  }),
  p('warmfilm', '暖調膠卷', '底片', '金黃色調與細緻顆粒', '#cf8b57', {
    exposure: 0.02, contrast: 8, highlights: -16, shadows: 11, whites: -7, blacks: 2, temperature: 17, tint: 3,
    vibrance: 9, saturation: 2, fade: 10, skinProtection: 0.82, highlightRollOff: 0.82, shadowLift: 0.09,
    curve: { amount: 7, toe: 0.12, shoulder: 0.19 }, grain: { amount: 11, size: 1.35, roughness: 0.63, seed: 53 },
    vignette: { amount: 8, midpoint: 0.67, feather: 0.4 }, bloom: { amount: 0, threshold: 0.8, radius: 10 },
    grading: { shadows: grade(28, 6, 0), highlights: grade(35, 14, 2), midtones: grade(30, 4, 1), blending: 68, balance: 7 },
    hsl: { orange: { hue: -2, saturation: 8, luminance: 3 }, yellow: { hue: -7, saturation: 10 }, blue: { saturation: -5 } },
  }),
  p('faded', '褪色底片', '底片', '被時間洗淡的懷舊色彩', '#a58f7b', {
    exposure: 0.03, contrast: -14, highlights: -20, shadows: 15, whites: -13, blacks: 8, temperature: 8, tint: 1,
    vibrance: -8, saturation: -18, fade: 28, skinProtection: 0.89, highlightRollOff: 0.94, shadowLift: 0.22,
    curve: { amount: -14, toe: 0.28, shoulder: 0.25 }, grain: { amount: 8, size: 1.25, roughness: 0.58, seed: 59 },
    vignette: { amount: 4, midpoint: 0.72, feather: 0.5 }, bloom: { amount: 0, threshold: 0.84, radius: 10 },
    grading: { shadows: grade(28, 4, 1), highlights: grade(39, 6, 2), midtones: grade(31, 2), blending: 78, balance: 8 },
    hsl: { orange: { saturation: 3, luminance: 3 }, yellow: { saturation: -12 }, green: { saturation: -14 }, blue: { saturation: -10 } },
  }),
  p('snapshot', '顆粒隨拍', '底片', '率性日常的粗顆粒感', '#9d8d79', {
    exposure: -0.02, contrast: 16, highlights: -15, shadows: 9, whites: -6, blacks: -2, temperature: 6,
    vibrance: -2, saturation: -8, fade: 7, skinProtection: 0.84, highlightRollOff: 0.82, shadowLift: 0.06,
    curve: { amount: 12, toe: 0.08, shoulder: 0.16 }, grain: { amount: 24, size: 1.8, roughness: 0.72, seed: 67 },
    vignette: { amount: 12, midpoint: 0.64, feather: 0.38 }, bloom: { amount: 0, threshold: 0.82, radius: 8 },
    grading: { shadows: grade(32, 4, 0), highlights: grade(37, 5, 1), midtones: grade(28, 2), blending: 68, balance: 4 },
    hsl: { orange: { saturation: 4 }, yellow: { saturation: -4 }, green: { saturation: -10 } },
  }),

  p('tealorange', '青橙劇場', '電影', '青色陰影與溫暖膚色', '#dd8a5e', {
    exposure: 0.01, contrast: 19, highlights: -18, shadows: -10, whites: -9, blacks: -2, temperature: 1, tint: -3,
    vibrance: 12, saturation: 6, fade: 4, skinProtection: 0.8, highlightRollOff: 0.78, shadowLift: 0.05,
    curve: { amount: 14, toe: 0.05, shoulder: 0.15 }, grain: { amount: 2, size: 1, roughness: 0.5, seed: 71 },
    vignette: { amount: 14, midpoint: 0.62, feather: 0.4 }, bloom: { amount: 6, threshold: 0.76, radius: 13 },
    grading: { shadows: grade(190, 15, -1), highlights: grade(32, 14, 2), midtones: grade(26, 3), blending: 74, balance: -5 },
    hsl: { orange: { hue: -2, saturation: 10, luminance: 3 }, aqua: { saturation: 12 }, blue: { hue: -8, saturation: 10 }, green: { hue: -18, saturation: -4 } },
  }),
  p('midnight', '午夜藍調', '電影', '深邃冷藍的夜景氛圍', '#526b91', {
    exposure: -0.08, contrast: 20, highlights: -19, shadows: -8, whites: -12, blacks: -3, temperature: -18, tint: 3,
    vibrance: 2, saturation: -4, fade: 8, skinProtection: 0.85, highlightRollOff: 0.84, shadowLift: 0.06,
    curve: { amount: 16, toe: 0.04, shoulder: 0.17 }, grain: { amount: 3, size: 1, roughness: 0.5, seed: 73 },
    vignette: { amount: 22, midpoint: 0.58, feather: 0.38 }, bloom: { amount: 2, threshold: 0.8, radius: 10 },
    grading: { shadows: grade(218, 17, -2), highlights: grade(210, 8, 1), midtones: grade(222, 4), blending: 72, balance: -8 },
    hsl: { blue: { hue: -8, saturation: 14, luminance: -3 }, aqua: { saturation: 8 }, orange: { saturation: -3 } },
  }),
  p('goldroad', '金色公路', '電影', '濃郁金光與公路電影感', '#d79a4c', {
    exposure: 0.04, contrast: 18, highlights: -18, shadows: -5, whites: -8, blacks: -2, temperature: 20, tint: 1,
    vibrance: 12, saturation: 7, fade: 4, skinProtection: 0.8, highlightRollOff: 0.78, shadowLift: 0.06,
    curve: { amount: 14, toe: 0.06, shoulder: 0.15 }, grain: { amount: 2, size: 1, roughness: 0.5, seed: 79 },
    vignette: { amount: 15, midpoint: 0.62, feather: 0.4 }, bloom: { amount: 7, threshold: 0.74, radius: 14 },
    grading: { shadows: grade(32, 6, 0), highlights: grade(39, 15, 2), midtones: grade(31, 5, 1), blending: 72, balance: 8 },
    hsl: { orange: { saturation: 9, luminance: 4 }, yellow: { hue: -8, saturation: 13, luminance: 2 }, blue: { saturation: -8 } },
  }),
  p('story', '低飽和敘事', '電影', '克制色彩與沉靜張力', '#788487', {
    exposure: -0.03, contrast: 14, highlights: -18, shadows: -5, whites: -10, blacks: -1, temperature: -6,
    vibrance: -14, saturation: -27, fade: 14, skinProtection: 0.89, highlightRollOff: 0.86, shadowLift: 0.1,
    curve: { amount: 9, toe: 0.12, shoulder: 0.2 }, grain: { amount: 3, size: 1.1, roughness: 0.54, seed: 83 },
    vignette: { amount: 16, midpoint: 0.62, feather: 0.4 }, bloom: { amount: 1, threshold: 0.84, radius: 9 },
    grading: { shadows: grade(199, 8, -1), highlights: grade(48, 4, 1), midtones: grade(207, 2), blending: 78, balance: -4 },
    hsl: { orange: { saturation: -9, luminance: 2 }, green: { saturation: -20 }, blue: { saturation: -14, luminance: -2 } },
  }),

  p('neon', '霓虹夜行', '城市', '強烈紫青霓虹與高反差', '#9e6bc4', {
    exposure: -0.07, contrast: 28, highlights: -18, shadows: -12, whites: -10, blacks: -3, temperature: -12, tint: 10,
    vibrance: 22, saturation: 16, fade: 4, skinProtection: 0.74, highlightRollOff: 0.74, shadowLift: 0.05,
    curve: { amount: 20, toe: 0.03, shoulder: 0.13 }, grain: { amount: 3, size: 1, roughness: 0.5, seed: 89 },
    vignette: { amount: 20, midpoint: 0.57, feather: 0.36 }, bloom: { amount: 8, threshold: 0.68, radius: 16 },
    grading: { shadows: grade(238, 18, -2), highlights: grade(312, 17, 2), midtones: grade(270, 4), blending: 72, balance: -8 },
    hsl: { purple: { saturation: 20, luminance: 2 }, magenta: { hue: -8, saturation: 18 }, aqua: { saturation: 18 }, blue: { saturation: 14 }, orange: { saturation: 4 } },
  }),
  p('street', '冷灰街頭', '城市', '冷靜俐落的街拍灰階', '#77858a', {
    exposure: -0.01, contrast: 25, highlights: -20, shadows: -6, whites: -12, blacks: -2, temperature: -15,
    vibrance: -9, saturation: -24, fade: 7, skinProtection: 0.91, highlightRollOff: 0.86, shadowLift: 0.08,
    curve: { amount: 17, toe: 0.08, shoulder: 0.18 }, grain: { amount: 9, size: 1.15, roughness: 0.6, seed: 97 },
    vignette: { amount: 11, midpoint: 0.62, feather: 0.4 }, bloom: { amount: 0, threshold: 0.84, radius: 9 },
    grading: { shadows: grade(205, 7, -1), highlights: grade(206, 3, 1), midtones: grade(210, 2), blending: 82, balance: -6 },
    hsl: { blue: { saturation: 8, luminance: -2 }, aqua: { saturation: 8 }, orange: { saturation: -6, luminance: 2 }, green: { saturation: -14 } },
  }),
  p('hongkong', '雨夜香港', '城市', '潮濕紅綠燈影與夜色', '#a4524e', {
    exposure: -0.08, contrast: 26, highlights: -18, shadows: -12, whites: -11, blacks: -3, temperature: 0, tint: 8,
    vibrance: 17, saturation: 8, fade: 5, skinProtection: 0.78, highlightRollOff: 0.74, shadowLift: 0.05,
    curve: { amount: 19, toe: 0.03, shoulder: 0.14 }, grain: { amount: 3, size: 1, roughness: 0.52, seed: 101 },
    vignette: { amount: 24, midpoint: 0.56, feather: 0.34 }, bloom: { amount: 6, threshold: 0.68, radius: 15 },
    grading: { shadows: grade(184, 14, -2), highlights: grade(4, 14, 2), midtones: grade(350, 4), blending: 70, balance: -6 },
    hsl: { red: { hue: -5, saturation: 17, luminance: 2 }, magenta: { saturation: 12 }, aqua: { saturation: 14 }, green: { hue: -18, saturation: 8 }, orange: { saturation: 8 } },
  }),
  p('metro', '都會高反差', '城市', '乾淨銳利的現代建築感', '#8d9395', {
    exposure: 0.01, contrast: 34, highlights: -20, shadows: -9, whites: -10, blacks: -2, temperature: -5,
    vibrance: -5, saturation: -10, fade: 2, skinProtection: 0.88, highlightRollOff: 0.8, shadowLift: 0.04,
    curve: { amount: 24, toe: 0.02, shoulder: 0.13 }, grain: { amount: 2, size: 1, roughness: 0.46, seed: 103 },
    vignette: { amount: 10, midpoint: 0.63, feather: 0.4 }, bloom: { amount: 0, threshold: 0.86, radius: 8 },
    grading: { shadows: grade(210, 5, -1), highlights: grade(42, 4, 1), midtones: grade(205, 2), blending: 84, balance: -3 },
    hsl: { blue: { saturation: 7, luminance: -2 }, orange: { saturation: -4, luminance: 2 }, yellow: { saturation: -8 } },
  }),

  p('softmono', '柔霧灰階', '黑白', '柔和低反差的灰階層次', '#aaa9a5', {
    exposure: 0.05, contrast: -11, highlights: -20, shadows: 14, whites: -12, blacks: 5, monochrome: 100, fade: 12,
    skinProtection: 0, highlightRollOff: 0.94, shadowLift: 0.16, curve: { amount: -8, toe: 0.2, shoulder: 0.24 },
    grain: { amount: 2, size: 1, roughness: 0.5, seed: 107 }, vignette: { amount: 4, midpoint: 0.72, feather: 0.5 },
    bloom: { amount: 4, threshold: 0.78, radius: 12 }, grading: { blending: 0, balance: 0 },
  }),
  p('documentary', '經典紀實', '黑白', '清楚直接的紀實黑白', '#858585', {
    contrast: 20, highlights: -18, shadows: 9, whites: -8, blacks: 1, monochrome: 100, fade: 2,
    skinProtection: 0, highlightRollOff: 0.88, shadowLift: 0.06, curve: { amount: 13, toe: 0.07, shoulder: 0.16 },
    grain: { amount: 8, size: 1.1, roughness: 0.62, seed: 109 }, vignette: { amount: 8, midpoint: 0.67, feather: 0.42 },
    bloom: { amount: 0, threshold: 0.84, radius: 9 }, grading: { blending: 0, balance: 0 },
  }),
  p('deepblack', '深黑戲劇', '黑白', '深沉暗部與強烈光影', '#575757', {
    exposure: -0.05, contrast: 34, highlights: -16, shadows: -8, whites: -8, blacks: -4, monochrome: 100, fade: 2,
    skinProtection: 0, highlightRollOff: 0.78, shadowLift: 0.02, curve: { amount: 24, toe: 0.02, shoulder: 0.13 },
    grain: { amount: 8, size: 1.2, roughness: 0.66, seed: 113 }, vignette: { amount: 23, midpoint: 0.57, feather: 0.36 },
    bloom: { amount: 0, threshold: 0.86, radius: 8 }, grading: { blending: 0, balance: 0 },
  }),
  p('highkey', '高調人像', '黑白', '明亮乾淨的高調膚色', '#d2d2cf', {
    exposure: 0.2, contrast: 6, highlights: -24, shadows: 20, whites: -15, blacks: 6, monochrome: 100, fade: 5,
    skinProtection: 0, highlightRollOff: 0.95, shadowLift: 0.22, curve: { amount: -5, toe: 0.22, shoulder: 0.28 },
    grain: { amount: 1, size: 1, roughness: 0.42, seed: 127 }, vignette: { amount: 1, midpoint: 0.78, feather: 0.6 },
    bloom: { amount: 4, threshold: 0.82, radius: 12 }, grading: { blending: 0, balance: 0 },
  }),
];

export const CATEGORIES: FilterCategory[] = ['人像', '日系', '底片', '電影', '城市', '黑白'];
