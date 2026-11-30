import type { Metadata } from 'next';
import { Noto_Sans_TC, Playfair_Display } from 'next/font/google';
import './globals.css';

const sans = Noto_Sans_TC({
  variable: '--font-sans',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
});

const serif = Playfair_Display({
  variable: '--font-serif',
  subsets: ['latin'],
  weight: ['500', '600'],
});

export const metadata: Metadata = {
  title: '濾光室 Filterroom｜專業 3D LUT 電影底片修圖工作台',
  description:
    'WebGL GPU 即時加速、24 款電影感與底片模擬 3D LUT（.cube），支援匯入與匯出 .cube、批次修圖打包下載、底片顆粒光暈與拍立得相框。所有照片只在你的裝置本機處理。',
  openGraph: {
    title: '濾光室 Filterroom｜專業 3D LUT 電影底片修圖工作台',
    description:
      'WebGL 即時調色、24 款底片與電影 3D LUT、支援 .cube 匯入匯出與批次打包下載，免登入、無浮水印、照片不上傳。',
    type: 'website',
    locale: 'zh_TW',
  },
  twitter: {
    card: 'summary_large_image',
    title: '濾光室 Filterroom｜3D LUT 電影底片修圖工作台',
    description: 'WebGL 即時調色、支援 .cube 3D LUT 與批次修圖，照片完全本機處理。',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-Hant">
      <body className={`${sans.variable} ${serif.variable}`}>{children}</body>
    </html>
  );
}
