import { describe, expect, it } from 'vitest';
import { parseTiffExif } from './exif-utils';

function buildMinimalTiff(): DataView {
  // Little-endian TIFF with IFD0 containing Make "ACME" (tag 0x010F, ASCII)
  const buf = new ArrayBuffer(64);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);
  view.setUint16(0, 0x4949, false); // II
  view.setUint16(2, 42, true);
  view.setUint32(4, 8, true); // first IFD offset
  view.setUint16(8, 1, true); // 1 entry
  view.setUint16(10, 0x010f, true); // Make
  view.setUint16(12, 2, true); // ASCII
  view.setUint32(14, 5, true); // count including NUL
  view.setUint32(18, 22, true); // offset to string (tiffStart + 22)
  bytes.set([65, 67, 77, 69, 0], 22); // ACME
  return view;
}

describe('parseTiffExif', () => {
  it('reads Make from a tiny TIFF', () => {
    const exif = parseTiffExif(buildMinimalTiff(), 0);
    expect(exif?.make).toBe('ACME');
  });

  it('returns undefined for non-TIFF buffers', () => {
    const view = new DataView(new ArrayBuffer(16));
    expect(parseTiffExif(view, 0)).toBeUndefined();
  });
});
