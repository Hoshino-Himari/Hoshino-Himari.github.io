export type FilterCategory = '人像' | '日系' | '底片' | '電影' | '城市' | '黑白';
export type FilterRecipe = { brightness: number; contrast: number; saturation: number; temperature: number; tint: number; fade: number; vignette: number; grain: number; monochrome?: number; shadowCast?: [number, number, number]; highlightCast?: [number, number, number]; castStrength?: number; glow?: number };
export type FilterPreset = { id: string; name: string; category: FilterCategory; description: string; accent: string; recipe: FilterRecipe };

const p = (id: string, name: string, category: FilterCategory, description: string, accent: string, recipe: Partial<FilterRecipe>): FilterPreset => ({
  id, name, category, description, accent,
  recipe: { brightness: 0, contrast: 0, saturation: 0, temperature: 0, tint: 0, fade: 0, vignette: 0, grain: 0, ...recipe },
});

export const FILTERS: FilterPreset[] = [
  p('cream', '柔光奶油', '人像', '柔和高光與細緻膚色', '#ead8bd', { brightness: 7, contrast: -14, saturation: 8, temperature: 15, fade: 3, glow: 16, highlightCast: [255, 217, 181], castStrength: 0.2 }),
  p('skin', '自然膚色', '人像', '保留真實質感與健康氣色', '#d49f79', { brightness: 4, contrast: 7, saturation: 12, temperature: 8, highlightCast: [255, 208, 164], castStrength: 0.12 }),
  p('peach', '蜜桃暖陽', '人像', '溫暖透亮的蜜桃光澤', '#ef9a78', { brightness: 8, contrast: 5, saturation: 24, temperature: 23, tint: 10, glow: 12, highlightCast: [255, 145, 122], castStrength: 0.28 }),
  p('clear', '清透冷白', '人像', '清爽明亮的冷調人像', '#bad6db', { brightness: 14, contrast: -7, saturation: -14, temperature: -24, fade: 5, highlightCast: [204, 236, 255], castStrength: 0.22 }),
  p('tokyo', '東京晴日', '日系', '明亮空氣感與輕柔藍色', '#bcd9d5', { brightness: 13, contrast: -18, saturation: -12, temperature: -8, fade: 12, highlightCast: [205, 245, 238], castStrength: 0.25 }),
  p('kyoto', '京都暮色', '日系', '安靜溫柔的黃昏質感', '#ba9277', { brightness: -4, contrast: -10, saturation: -18, temperature: 22, fade: 18, shadowCast: [95, 61, 54], castStrength: 0.18 }),
  p('airblue', '淡藍空氣', '日系', '偏藍低飽和的透明感', '#8fafc3', { brightness: 8, contrast: -14, saturation: -22, temperature: -26, tint: 8, fade: 12, shadowCast: [74, 111, 155], castStrength: 0.24 }),
  p('daily', '米白日常', '日系', '乾淨柔和的生活色彩', '#d8ceb7', { brightness: 12, contrast: -20, saturation: -16, temperature: 14, fade: 20, highlightCast: [250, 230, 201], castStrength: 0.2 }),
  p('negative', '經典負片', '底片', '飽滿顏色與柔和反差', '#c2a879', { contrast: 12, saturation: 20, temperature: 10, fade: 10, grain: 9, shadowCast: [47, 73, 62], highlightCast: [252, 190, 125], castStrength: 0.18 }),
  p('warmfilm', '暖調膠卷', '底片', '金黃色調與細緻顆粒', '#cf8b57', { contrast: 10, saturation: 16, temperature: 28, fade: 13, grain: 15, shadowCast: [79, 46, 32], highlightCast: [255, 181, 86], castStrength: 0.25 }),
  p('faded', '褪色底片', '底片', '被時間洗淡的懷舊色彩', '#a58f7b', { contrast: -20, saturation: -24, temperature: 12, fade: 34, grain: 12, shadowCast: [87, 74, 76], castStrength: 0.2 }),
  p('snapshot', '顆粒隨拍', '底片', '率性日常的粗顆粒感', '#9d8d79', { contrast: 20, saturation: -12, temperature: 10, fade: 8, grain: 34, vignette: 14, shadowCast: [57, 49, 43], castStrength: 0.16 }),
  p('tealorange', '青橙劇場', '電影', '青色陰影與溫暖膚色', '#dd8a5e', { contrast: 26, saturation: 22, temperature: 5, tint: -12, vignette: 18, shadowCast: [24, 88, 105], highlightCast: [255, 128, 71], castStrength: 0.4 }),
  p('midnight', '午夜藍調', '電影', '深邃冷藍的夜景氛圍', '#526b91', { brightness: -14, contrast: 30, saturation: 8, temperature: -32, tint: 12, vignette: 28, shadowCast: [25, 51, 117], highlightCast: [112, 151, 225], castStrength: 0.34 }),
  p('goldroad', '金色公路', '電影', '濃郁金光與公路電影感', '#d79a4c', { brightness: 5, contrast: 24, saturation: 18, temperature: 34, fade: 5, vignette: 16, glow: 10, highlightCast: [255, 172, 70], castStrength: 0.3 }),
  p('story', '低飽和敘事', '電影', '克制色彩與沉靜張力', '#788487', { brightness: -5, contrast: 20, saturation: -38, temperature: -8, fade: 13, vignette: 22, shadowCast: [46, 63, 73], castStrength: 0.24 }),
  p('neon', '霓虹夜行', '城市', '強烈紫青霓虹與高反差', '#9e6bc4', { brightness: -10, contrast: 38, saturation: 44, temperature: -18, tint: 28, vignette: 25, glow: 18, shadowCast: [32, 30, 125], highlightCast: [240, 67, 192], castStrength: 0.48 }),
  p('street', '冷灰街頭', '城市', '冷靜俐落的街拍灰階', '#77858a', { brightness: -2, contrast: 32, saturation: -34, temperature: -22, fade: 7, grain: 9, shadowCast: [31, 46, 62], castStrength: 0.22 }),
  p('hongkong', '雨夜香港', '城市', '潮濕紅綠燈影與夜色', '#a4524e', { brightness: -13, contrast: 36, saturation: 30, temperature: 2, tint: 22, vignette: 32, glow: 12, shadowCast: [12, 52, 75], highlightCast: [241, 57, 56], castStrength: 0.42 }),
  p('metro', '都會高反差', '城市', '乾淨銳利的現代建築感', '#8d9395', { brightness: 2, contrast: 48, saturation: -12, temperature: -10, vignette: 12, shadowCast: [26, 29, 32], castStrength: 0.16 }),
  p('softmono', '柔霧灰階', '黑白', '柔和低反差的灰階層次', '#aaa9a5', { brightness: 9, contrast: -16, fade: 16, monochrome: 100, glow: 8 }),
  p('documentary', '經典紀實', '黑白', '清楚直接的紀實黑白', '#858585', { contrast: 30, grain: 12, monochrome: 100 }),
  p('deepblack', '深黑戲劇', '黑白', '深沉暗部與強烈光影', '#575757', { brightness: -10, contrast: 54, vignette: 32, grain: 10, monochrome: 100 }),
  p('highkey', '高調人像', '黑白', '明亮乾淨的高調膚色', '#d2d2cf', { brightness: 24, contrast: 12, fade: 7, monochrome: 100 }),
];
export const CATEGORIES: FilterCategory[] = ['人像', '日系', '底片', '電影', '城市', '黑白'];
