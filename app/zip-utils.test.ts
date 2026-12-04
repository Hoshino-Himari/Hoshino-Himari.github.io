import { describe, expect, it } from 'vitest';
import { buildZipBlob, estimateZipStoreSize, zipWouldOverflow, ZipTooLargeError } from './zip-utils';

describe('buildZipBlob', () => {
  it('creates a ZIP with a local file header signature', async () => {
    const blob = buildZipBlob([{ name: 'a.txt', data: new Uint8Array([1, 2, 3]) }]);
    const buf = new Uint8Array(await blob.arrayBuffer());
    expect(buf[0]).toBe(0x50);
    expect(buf[1]).toBe(0x4b);
    expect(buf[2]).toBe(0x03);
    expect(buf[3]).toBe(0x04);
    expect(estimateZipStoreSize([{ name: 'a.txt', data: new Uint8Array([1, 2, 3]) }])).toBeGreaterThan(22);
  });

  it('rejects archives that would overflow ZIP32', () => {
    const huge = { name: 'huge.bin', data: { length: 0xffffffff } as Uint8Array };
    expect(zipWouldOverflow([huge])).toBe(true);
    expect(() => buildZipBlob([huge])).toThrow(ZipTooLargeError);
  });
});
