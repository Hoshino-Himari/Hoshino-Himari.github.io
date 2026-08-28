export type FilterCategory = '人像' | '日系' | '底片' | '電影' | '城市' | '黑白';
export type FilterRecipe = { brightness: number; contrast: number; saturation: number; temperature: number; tint: number; fade: number; vignette: number; grain: number; monochrome?: number };
export type FilterPreset = { id: string; name: string; category: FilterCategory; description: string; accent: string; recipe: FilterRecipe };

const p = (id: string, name: string, category: FilterCategory, description: string, accent: string, recipe: Partial<FilterRecipe>): FilterPreset => ({
  id, name, category, description, accent,
  recipe: { brightness: 0, contrast: 0, saturation: 0, temperature: 0, tint: 0, fade: 0, vignette: 0, grain: 0, ...recipe },
});

export const FILTERS: FilterPreset[] = [
  p('cream', '柔光奶油', '人像', '柔和高光與細緻膚色', '#ead8bd', { brightness: 5, contrast: -8, saturation: -4, temperature: 8, fade: 5 }),
  p('skin', '自然膚色', '人像', '保留真實質感與健康氣色', '#d49f79', { brightness: 2, contrast: 4, saturation: 4, temperature: 4 }),
  p('peach', '蜜桃暖陽', '人像', '溫暖透亮的蜜桃光澤', '#ef9a78', { brightness: 4, contrast: 2, saturation: 8, temperature: 15, tint: 4 }),
  p('clear', '清透冷白', '人像', '清爽明亮的冷調人像', '#bad6db', { brightness: 8, contrast: -2, saturation: -6, temperature: -10 }),
  p('tokyo', '東京晴日', '日系', '明亮空氣感與輕柔藍色', '#bcd9d5', { brightness: 8, contrast: -8, saturation: -8, temperature: -4, fade: 8 }),
  p('kyoto', '京都暮色', '日系', '安靜溫柔的黃昏質感', '#ba9277', { brightness: -2, contrast: -3, saturation: -10, temperature: 10, fade: 10 }),
  p('airblue', '淡藍空氣', '日系', '偏藍低飽和的透明感', '#8fafc3', { brightness: 4, contrast: -6, saturation: -14, temperature: -14, tint: 2, fade: 6 }),
  p('daily', '米白日常', '日系', '乾淨柔和的生活色彩', '#d8ceb7', { brightness: 7, contrast: -10, saturation: -10, temperature: 6, fade: 12 }),
  p('negative', '經典負片', '底片', '飽滿顏色與柔和反差', '#c2a879', { contrast: 6, saturation: 5, temperature: 4, fade: 8, grain: 6 }),
  p('warmfilm', '暖調膠卷', '底片', '金黃色調與細緻顆粒', '#cf8b57', { contrast: 4, saturation: -2, temperature: 16, fade: 10, grain: 10 }),
  p('faded', '褪色底片', '底片', '被時間洗淡的懷舊色彩', '#a58f7b', { contrast: -12, saturation: -18, temperature: 6, fade: 22, grain: 8 }),
  p('snapshot', '顆粒隨拍', '底片', '率性日常的粗顆粒感', '#9d8d79', { contrast: 10, saturation: -12, temperature: 4, fade: 6, grain: 24, vignette: 8 }),
  p('tealorange', '青橙劇場', '電影', '青色陰影與溫暖膚色', '#dd8a5e', { contrast: 16, saturation: 8, temperature: 5, tint: -6, vignette: 12 }),
  p('midnight', '午夜藍調', '電影', '深邃冷藍的夜景氛圍', '#526b91', { brightness: -8, contrast: 18, saturation: -8, temperature: -24, tint: 5, vignette: 20 }),
  p('goldroad', '金色公路', '電影', '濃郁金光與公路電影感', '#d79a4c', { brightness: 2, contrast: 14, saturation: 6, temperature: 22, fade: 4, vignette: 10 }),
  p('story', '低飽和敘事', '電影', '克制色彩與沉靜張力', '#788487', { brightness: -2, contrast: 10, saturation: -28, temperature: -4, fade: 8, vignette: 14 }),
  p('neon', '霓虹夜行', '城市', '強烈紫青霓虹與高反差', '#9e6bc4', { brightness: -5, contrast: 24, saturation: 20, temperature: -12, tint: 18, vignette: 18 }),
  p('street', '冷灰街頭', '城市', '冷靜俐落的街拍灰階', '#77858a', { contrast: 16, saturation: -22, temperature: -12, fade: 5, grain: 5 }),
  p('hongkong', '雨夜香港', '城市', '潮濕紅綠燈影與夜色', '#a4524e', { brightness: -7, contrast: 22, saturation: 14, temperature: 2, tint: 12, vignette: 22 }),
  p('metro', '都會高反差', '城市', '乾淨銳利的現代建築感', '#8d9395', { contrast: 28, saturation: -8, temperature: -5, vignette: 8 }),
  p('softmono', '柔霧灰階', '黑白', '柔和低反差的灰階層次', '#aaa9a5', { brightness: 4, contrast: -8, fade: 10, monochrome: 100 }),
  p('documentary', '經典紀實', '黑白', '清楚直接的紀實黑白', '#858585', { contrast: 18, grain: 8, monochrome: 100 }),
  p('deepblack', '深黑戲劇', '黑白', '深沉暗部與強烈光影', '#575757', { brightness: -5, contrast: 34, vignette: 22, grain: 6, monochrome: 100 }),
  p('highkey', '高調人像', '黑白', '明亮乾淨的高調膚色', '#d2d2cf', { brightness: 14, contrast: 8, fade: 4, monochrome: 100 }),
];
export const CATEGORIES: FilterCategory[] = ['人像', '日系', '底片', '電影', '城市', '黑白'];
