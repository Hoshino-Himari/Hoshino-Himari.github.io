/**
 * Zero-dependency EXIF parser for JPEG APP1 and PNG eXIf.
 * Reads the first 512 KB of a File to extract camera Make/Model,
 * FocalLength, FNumber, ExposureTime, ISO, and DateTimeOriginal.
 * WebP / HEIC / AVIF camera tags are not parsed.
 */

export type PhotoExif = {
  make?: string;
  model?: string;
  focalLength?: number;
  focalLength35?: number;
  fNumber?: number;
  exposureTime?: number;
  iso?: number;
  dateTimeOriginal?: string; // "YYYY:MM:DD HH:MM:SS"
};

function readAscii(view: DataView, offset: number, length: number): string {
  let out = '';
  const end = Math.min(view.byteLength, offset + length);
  for (let i = offset; i < end; i += 1) {
    const code = view.getUint8(i);
    if (code === 0) break;
    out += String.fromCharCode(code);
  }
  return out.trim();
}

function readRational(view: DataView, offset: number, littleEndian: boolean): number | undefined {
  if (offset + 8 > view.byteLength) return undefined;
  const num = view.getUint32(offset, littleEndian);
  const den = view.getUint32(offset + 4, littleEndian);
  if (den === 0) return undefined;
  return num / den;
}

function parseIfd(
  view: DataView,
  tiffStart: number,
  ifdOffset: number,
  littleEndian: boolean,
): Map<number, { type: number; count: number; valueOffset: number }> {
  const map = new Map<number, { type: number; count: number; valueOffset: number }>();
  const dirStart = tiffStart + ifdOffset;
  if (dirStart + 2 > view.byteLength) return map;

  const entryCount = view.getUint16(dirStart, littleEndian);
  for (let i = 0; i < entryCount; i += 1) {
    const entryOff = dirStart + 2 + i * 12;
    if (entryOff + 12 > view.byteLength) break;
    const tag = view.getUint16(entryOff, littleEndian);
    const type = view.getUint16(entryOff + 2, littleEndian);
    const count = view.getUint32(entryOff + 4, littleEndian);
    const typeSize = type === 1 || type === 2 ? 1 : type === 3 ? 2 : type === 4 ? 4 : type === 5 ? 8 : 1;
    const byteCount = count * typeSize;
    const valueOffset =
      byteCount <= 4
        ? entryOff + 8
        : tiffStart + view.getUint32(entryOff + 8, littleEndian);
    map.set(tag, { type, count, valueOffset });
  }
  return map;
}

function finalizeExif(exif: PhotoExif): PhotoExif | undefined {
  const hasAny = Boolean(
    exif.make ||
      exif.model ||
      exif.focalLength ||
      exif.fNumber ||
      exif.exposureTime ||
      exif.iso ||
      exif.dateTimeOriginal,
  );
  return hasAny ? exif : undefined;
}

export function parseTiffExif(view: DataView, tiffStart: number): PhotoExif | undefined {
  if (tiffStart + 8 > view.byteLength) return undefined;
  const byteOrder = view.getUint16(tiffStart, false);
  const littleEndian = byteOrder === 0x4949; // 'II'
  if (!littleEndian && byteOrder !== 0x4d4d) return undefined;
  if (view.getUint16(tiffStart + 2, littleEndian) !== 42) return undefined;

  const firstIfdOffset = view.getUint32(tiffStart + 4, littleEndian);
  const ifd0 = parseIfd(view, tiffStart, firstIfdOffset, littleEndian);

  const exif: PhotoExif = {};
  const makeEntry = ifd0.get(0x010f);
  if (makeEntry) exif.make = readAscii(view, makeEntry.valueOffset, makeEntry.count);
  const modelEntry = ifd0.get(0x0110);
  if (modelEntry) exif.model = readAscii(view, modelEntry.valueOffset, modelEntry.count);

  const exifPtrEntry = ifd0.get(0x8769);
  if (exifPtrEntry && exifPtrEntry.valueOffset + 4 <= view.byteLength) {
    const exifIfdOffset = view.getUint32(exifPtrEntry.valueOffset, littleEndian);
    const exifIfd = parseIfd(view, tiffStart, exifIfdOffset, littleEndian);

    const expEntry = exifIfd.get(0x829a);
    if (expEntry) exif.exposureTime = readRational(view, expEntry.valueOffset, littleEndian);

    const fEntry = exifIfd.get(0x829d);
    if (fEntry) exif.fNumber = readRational(view, fEntry.valueOffset, littleEndian);

    const isoEntry = exifIfd.get(0x8827);
    if (isoEntry && isoEntry.valueOffset + 2 <= view.byteLength) {
      exif.iso =
        isoEntry.type === 3
          ? view.getUint16(isoEntry.valueOffset, littleEndian)
          : view.getUint32(isoEntry.valueOffset, littleEndian);
    }

    const dtEntry = exifIfd.get(0x9003) ?? ifd0.get(0x0132);
    if (dtEntry) exif.dateTimeOriginal = readAscii(view, dtEntry.valueOffset, dtEntry.count);

    const flEntry = exifIfd.get(0x920a);
    if (flEntry) exif.focalLength = readRational(view, flEntry.valueOffset, littleEndian);

    const fl35Entry = exifIfd.get(0xa405);
    if (fl35Entry && fl35Entry.valueOffset + 2 <= view.byteLength) {
      exif.focalLength35 = view.getUint16(fl35Entry.valueOffset, littleEndian);
    }
  }

  return finalizeExif(exif);
}

function parseJpegExifFromView(view: DataView): PhotoExif | undefined {
  if (view.byteLength < 12) return undefined;
  if (view.getUint16(0, false) !== 0xffd8) return undefined;

  let offset = 2;
  while (offset + 4 < view.byteLength) {
    const marker = view.getUint16(offset, false);
    offset += 2;
    if (marker === 0xffe1) {
      const segLen = view.getUint16(offset, false);
      const exifHeaderOffset = offset + 2;
      if (exifHeaderOffset + 6 <= view.byteLength && readAscii(view, exifHeaderOffset, 4) === 'Exif') {
        return parseTiffExif(view, exifHeaderOffset + 6);
      }
      offset += segLen;
    } else if ((marker & 0xff00) !== 0xff00) {
      break;
    } else if (marker === 0xffda || marker === 0xffd9) {
      break;
    } else {
      const len = view.getUint16(offset, false);
      if (len < 2) break;
      offset += len;
    }
  }
  return undefined;
}

function parsePngExifFromView(view: DataView): PhotoExif | undefined {
  if (view.byteLength < 16) return undefined;
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i += 1) {
    if (view.getUint8(i) !== sig[i]) return undefined;
  }
  let offset = 8;
  while (offset + 12 <= view.byteLength) {
    const length = view.getUint32(offset, false);
    const type = readAscii(view, offset + 4, 4);
    const dataStart = offset + 8;
    if (dataStart + length + 4 > view.byteLength) break;
    if (type === 'eXIf' && length >= 8) {
      const tiffBytes = new Uint8Array(view.buffer, view.byteOffset + dataStart, length);
      return parseTiffExif(new DataView(tiffBytes.buffer, tiffBytes.byteOffset, tiffBytes.byteLength), 0);
    }
    if (type === 'IEND') break;
    offset = dataStart + length + 4;
  }
  return undefined;
}

const EXIF_HEAD_BYTES = 512 * 1024;

export async function parsePhotoExif(file: File): Promise<PhotoExif | undefined> {
  try {
    const slice = file.slice(0, EXIF_HEAD_BYTES);
    const buf = await slice.arrayBuffer();
    const view = new DataView(buf);
    return parseJpegExifFromView(view) ?? parsePngExifFromView(view);
  } catch {
    return undefined;
  }
}

/** @deprecated Use parsePhotoExif — kept as an alias. */
export async function parseJpegExif(file: File): Promise<PhotoExif | undefined> {
  return parsePhotoExif(file);
}

export function formatExifCamera(exif?: PhotoExif): string {
  if (!exif) return '';
  const make = (exif.make ?? '').trim();
  const model = (exif.model ?? '').trim();
  if (!make && !model) return '';
  if (!make) return model;
  if (!model) return make;
  if (model.toLowerCase().startsWith(make.toLowerCase())) return model;
  // Shorten verbose maker names like "NIKON CORPORATION" or "FUJIFILM"
  const shortMake = make.replace(/\s+(CORPORATION|CO\.,?\s*LTD\.?|INC\.?|IMAGING)$/i, '').trim();
  if (model.toLowerCase().startsWith(shortMake.toLowerCase())) return model;
  return `${shortMake} ${model}`;
}

export function formatExifSummary(exif?: PhotoExif): string {
  if (!exif) return '';
  const parts: string[] = [];
  const cam = formatExifCamera(exif);
  if (cam) parts.push(cam);

  const fl = exif.focalLength35 && exif.focalLength35 > 0 ? exif.focalLength35 : exif.focalLength;
  if (fl && fl > 0) {
    parts.push(`${Math.round(fl)}mm`);
  }
  if (exif.fNumber && exif.fNumber > 0) {
    const fStr = Number.isInteger(exif.fNumber) ? String(exif.fNumber) : exif.fNumber.toFixed(1);
    parts.push(`f/${fStr}`);
  }
  if (exif.exposureTime && exif.exposureTime > 0) {
    if (exif.exposureTime < 0.4) {
      parts.push(`1/${Math.max(1, Math.round(1 / exif.exposureTime))}s`);
    } else {
      const s = exif.exposureTime >= 10 ? Math.round(exif.exposureTime) : Number(exif.exposureTime.toFixed(1));
      parts.push(`${s}s`);
    }
  }
  if (exif.iso && exif.iso > 0) {
    parts.push(`ISO ${exif.iso}`);
  }
  return parts.join(' · ');
}

export function formatExifQuartzDate(exif?: PhotoExif): string | null {
  const raw = exif?.dateTimeOriginal;
  if (!raw) return null;
  const m = raw.match(/^(\d{4})[:/-](\d{2})[:/-](\d{2})/);
  if (!m) return null;
  const yy = m[1].slice(-2);
  return `'${yy} ${m[2]} ${m[3]}`;
}
