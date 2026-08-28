import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // 濾光室完全在瀏覽器處理照片，輸出成靜態檔後可部署到任何靜態主機。
  output: 'export',
};

export default nextConfig;
