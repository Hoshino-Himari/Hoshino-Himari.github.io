import type { Metadata, Viewport } from 'next';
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
  metadataBase: new URL('https://hoshino-himari.github.io'),
  title: '濾光室 Filterroom｜專業 3D LUT 電影底片修圖工作台',
  description:
    'WebGL GPU 即時加速、46 款電影感與底片模擬 3D LUT（.cube），支援匯入與匯出 .cube、批次修圖打包下載、照片拼貼、底片顆粒光暈與拍立得相框。所有照片只在你的裝置本機處理。',
  manifest: '/manifest.json',
  robots: { index: true, follow: true },
  alternates: { canonical: '/' },
  icons: {
    icon: [
      { url: '/favicon.svg?v=2', type: 'image/svg+xml' },
      { url: '/favicon-32x32.png?v=2', sizes: '32x32', type: 'image/png' },
      { url: '/icon-192.png?v=2', sizes: '192x192', type: 'image/png' },
    ],
    shortcut: '/favicon.ico?v=2',
    apple: [{ url: '/apple-touch-icon.png?v=2', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    title: '濾光室',
    statusBarStyle: 'black-translucent',
  },
  openGraph: {
    title: '濾光室 Filterroom｜專業 3D LUT 電影底片修圖工作台',
    description:
      'WebGL 即時調色、46 款底片與電影 3D LUT、照片拼貼、支援 .cube 匯入匯出與批次打包下載，免登入、無浮水印、照片不上傳。',
    type: 'website',
    locale: 'zh_TW',
    images: [
      {
        url: '/og-image.png',
        width: 1200,
        height: 630,
        alt: '濾光室 Filterroom',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: '濾光室 Filterroom｜3D LUT 電影底片修圖工作台',
    description: 'WebGL 即時調色、支援 .cube 3D LUT、照片拼貼與批次修圖，照片完全本機處理。',
    images: ['/og-image.png'],
  },
};

export const viewport: Viewport = {
  themeColor: '#0b0c0e',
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
