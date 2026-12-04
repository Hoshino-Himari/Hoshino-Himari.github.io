import { describe, expect, it } from 'vitest';
import {
  describeHeicRejection,
  isHeicFile,
  isSupportedImageFile,
  isVideoFile,
} from './media-utils';

describe('file type helpers', () => {
  it('detects HEIC by extension and MIME', () => {
    expect(isHeicFile({ name: 'IMG_0001.HEIC', type: '' })).toBe(true);
    expect(isHeicFile({ name: 'photo.jpg', type: 'image/heic' })).toBe(true);
    expect(isHeicFile({ name: 'photo.png', type: 'image/png' })).toBe(false);
  });

  it('does not treat HEIC as a supported image', () => {
    expect(isSupportedImageFile({ name: 'a.heic', type: 'image/heic' })).toBe(false);
    expect(isSupportedImageFile({ name: 'a.gif', type: 'image/gif' })).toBe(true);
    expect(isSupportedImageFile({ name: 'a.avif', type: '' })).toBe(true);
  });

  it('detects video files', () => {
    expect(isVideoFile({ name: 'clip.mp4', type: '' })).toBe(true);
    expect(isVideoFile({ name: 'clip.bin', type: 'video/webm' })).toBe(true);
    expect(isVideoFile({ name: 'photo.jpg', type: 'image/jpeg' })).toBe(false);
  });

  it('describes HEIC rejection in Traditional Chinese', () => {
    expect(describeHeicRejection(1)).toContain('HEIC');
    expect(describeHeicRejection(3)).toContain('3');
  });
});
