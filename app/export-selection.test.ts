import { describe, expect, it } from 'vitest';
import { formatSkippedVideosToast, splitByMediaType } from './export-selection';

describe('splitByMediaType', () => {
  it('separates videos from stills for batch export', () => {
    const { images, videos } = splitByMediaType([
      { id: 'a', mediaType: 'image' as const },
      { id: 'b', mediaType: 'video' as const },
      { id: 'c' },
    ]);
    expect(images.map((x) => x.id)).toEqual(['a', 'c']);
    expect(videos.map((x) => x.id)).toEqual(['b']);
  });
});

describe('formatSkippedVideosToast', () => {
  it('explains when only videos were selected', () => {
    expect(formatSkippedVideosToast(0, 2, '打包')).toContain('僅支援照片');
  });

  it('mentions skipped videos after packing photos', () => {
    const msg = formatSkippedVideosToast(3, 1, '已打包下載');
    expect(msg).toContain('3 張');
    expect(msg).toContain('1 段影片');
  });
});
