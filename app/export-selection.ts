export type MediaKindItem = { mediaType?: 'image' | 'video' };

export function splitByMediaType<T extends MediaKindItem>(items: T[]): { images: T[]; videos: T[] } {
  const images: T[] = [];
  const videos: T[] = [];
  for (const item of items) {
    if (item.mediaType === 'video') videos.push(item);
    else images.push(item);
  }
  return { images, videos };
}

export function formatSkippedVideosToast(imageCount: number, videoCount: number, action: string): string {
  if (videoCount <= 0) return `${action} ${imageCount} 張照片`;
  if (imageCount <= 0) {
    return `批次${action}僅支援照片，已略過 ${videoCount} 段影片（請用「下載此張」單獨匯出）`;
  }
  return `${action} ${imageCount} 張照片，已略過 ${videoCount} 段影片（請用「下載此張」單獨匯出）`;
}
