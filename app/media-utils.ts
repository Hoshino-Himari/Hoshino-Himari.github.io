/** Shared file-type helpers for darkroom upload, collage, and clipboard paste. */

export const SUPPORTED_IMG_EXT = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;
export const SUPPORTED_VIDEO_EXT = /\.(mp4|mov|webm|m4v)$/i;
export const HEIC_EXT = /\.(heic|heif)$/i;

export const PHOTO_FILE_ACCEPT =
  'image/jpeg,image/png,image/webp,image/gif,image/bmp,image/avif,video/mp4,video/quicktime,video/webm';
export const COLLAGE_FILE_ACCEPT = PHOTO_FILE_ACCEPT;
export const WATERMARK_FILE_ACCEPT = 'image/png,image/webp,image/jpeg';

export type NamedBlob = { name: string; type: string };

export function isVideoFile(file: NamedBlob): boolean {
  return file.type.startsWith('video/') || SUPPORTED_VIDEO_EXT.test(file.name);
}

export function isHeicFile(file: NamedBlob): boolean {
  const type = (file.type || '').toLowerCase();
  return (
    HEIC_EXT.test(file.name) ||
    type === 'image/heic' ||
    type === 'image/heif' ||
    type.includes('heic') ||
    type.includes('heif')
  );
}

export function isSupportedImageFile(file: NamedBlob): boolean {
  if (isHeicFile(file) || isVideoFile(file)) return false;
  return file.type.startsWith('image/') || SUPPORTED_IMG_EXT.test(file.name);
}

export function describeHeicRejection(count: number): string {
  const n = Math.max(1, count);
  return `${n} 個 HEIC／HEIF 尚不支援，請先轉成 JPG 或 PNG`;
}
