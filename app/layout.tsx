import type { Metadata } from 'next';
import { Noto_Sans_TC, Playfair_Display } from 'next/font/google';
import './globals.css';
const sans = Noto_Sans_TC({ variable: '--font-sans', subsets: ['latin'], weight: ['400', '500', '600', '700'] });
const serif = Playfair_Display({ variable: '--font-serif', subsets: ['latin'], weight: ['500', '600'] });
export const metadata: Metadata = { title: '濾光室 Filterroom｜免費線上照片濾鏡', description: '免登入、即時預覽，36 款原創照片濾鏡。所有照片只在你的裝置上處理，不上傳、不保存。', openGraph: { title: '濾光室 Filterroom｜讓每張照片找到它的光', description: '36 款免費線上照片濾鏡，免登入、無浮水印、照片不上傳。', type: 'website', locale: 'zh_TW' }, twitter: { card: 'summary_large_image', title: '濾光室 Filterroom', description: '免費線上照片濾鏡，所有照片只在你的裝置上處理。' } };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="zh-Hant"><body className={`${sans.variable} ${serif.variable}`}>{children}</body></html>; }
