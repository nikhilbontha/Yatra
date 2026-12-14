/**
 * Lightweight, zero-dependency standard PKZIP (STORE method, CRC-32) archive builder
 * for exporting user trip backups, CSV expenses, and itinerary summaries as a real .zip file.
 */

export interface ZipEntryInput {
  name: string;
  content: string | Uint8Array;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function buildZipArchive(entries: ZipEntryInput[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes =
      typeof entry.content === 'string' ? encoder.encode(entry.content) : entry.content;
    const checksum = crc32(dataBytes);
    const size = dataBytes.length;

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed to extract (2.0)
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // Compression method: 0 (STORE)
    lv.setUint16(10, 0, true); // Mod time
    lv.setUint16(12, 0, true); // Mod date
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // Extra field length
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    // Central directory header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central directory signature
    cv.setUint16(4, 20, true); // Version made by
    cv.setUint16(6, 20, true); // Version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, 0, true); // STORE
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true); // Relative offset of local header
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  let centralSize = 0;
  for (const part of centralParts) centralSize += part.length;

  // End of central directory record (22 bytes)
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalSize);
  let cursor = 0;
  for (const part of localParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  out.set(eocd, cursor);
  return out;
}

export interface ZipBlobEntryInput {
  name: string;
  content: string | Uint8Array | Blob;
}

export function sanitizeZipEntryPath(rawPath: string): string {
  const normalized = (rawPath || '').replace(/\\/g, '/').trim();
  if (
    !normalized ||
    normalized.startsWith('/') ||
    /^[a-zA-Z]:/.test(normalized) ||
    normalized.includes('\0')
  ) {
    throw new Error(`Unsafe ZIP entry path rejected: ${rawPath}`);
  }
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length === 0 || parts.some((seg) => seg === '..' || seg === '.')) {
    throw new Error(`ZIP path traversal rejected: ${rawPath}`);
  }
  return parts.join('/');
}

/**
 * Low-memory PKZIP (STORE) builder returning a Blob so large media archives
 * do not concatenate all files into a single contiguous Uint8Array in RAM.
 */
export async function buildZipBlobArchive(entries: ZipBlobEntryInput[]): Promise<Blob> {
  const encoder = new TextEncoder();
  const blobParts: BlobPart[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const safeName = sanitizeZipEntryPath(entry.name);
    const nameBytes = encoder.encode(safeName);
    let dataBytes: Uint8Array;
    if (typeof entry.content === 'string') {
      dataBytes = encoder.encode(entry.content);
    } else if (entry.content instanceof Blob) {
      dataBytes = new Uint8Array(await entry.content.arrayBuffer());
    } else {
      dataBytes = entry.content;
    }

    const checksum = crc32(dataBytes);
    const size = dataBytes.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    const safeDataCopy = new Uint8Array(dataBytes);
    blobParts.push(localHeader, safeDataCopy);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + size;
  }

  let centralSize = 0;
  for (const part of centralParts) {
    centralSize += part.length;
    blobParts.push(new Uint8Array(part));
  }

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);
  blobParts.push(eocd);

  return new Blob(blobParts, { type: 'application/zip' });
}

/**
 * Safe PKZIP (STORE) parser with Zip-Slip path traversal protection,
 * entry count cap, decompression-bomb size cap, and CRC-32 verification.
 */
export function parseZipArchiveSafe(
  input: ArrayBuffer | Uint8Array,
  opts?: { maxEntries?: number; maxTotalBytes?: number }
): Map<string, Uint8Array> {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const maxEntries = opts?.maxEntries ?? 2500;
  const maxTotalBytes = opts?.maxTotalBytes ?? 512 * 1024 * 1024;

  if (bytes.length < 22) {
    throw new Error('Invalid ZIP archive: file too small.');
  }

  // Locate End of Central Directory (0x06054b50) near end of file
  let eocdOffset = -1;
  const minSearch = Math.max(0, bytes.length - 65557);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let pos = bytes.length - 22; pos >= minSearch; pos--) {
    if (dv.getUint32(pos, true) === 0x06054b50) {
      eocdOffset = pos;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Invalid ZIP archive: End of Central Directory not found.');
  }

  const entryCount = dv.getUint16(eocdOffset + 10, true);
  const cdOffset = dv.getUint32(eocdOffset + 16, true);
  if (entryCount > maxEntries) {
    throw new Error(`Archive exceeds maximum allowed entries (${maxEntries}).`);
  }

  const decoder = new TextDecoder();
  const files = new Map<string, Uint8Array>();
  let cursor = cdOffset;
  let totalExtractedBytes = 0;

  for (let i = 0; i < entryCount; i++) {
    if (cursor + 46 > bytes.length || dv.getUint32(cursor, true) !== 0x02014b50) {
      throw new Error('Corrupt ZIP central directory header.');
    }
    const method = dv.getUint16(cursor + 10, true);
    const expectedCrc = dv.getUint32(cursor + 16, true);
    const compSize = dv.getUint32(cursor + 20, true);
    const uncompSize = dv.getUint32(cursor + 24, true);
    const nameLen = dv.getUint16(cursor + 28, true);
    const extraLen = dv.getUint16(cursor + 30, true);
    const commentLen = dv.getUint16(cursor + 32, true);
    const localHeaderOffset = dv.getUint32(cursor + 42, true);

    if (method !== 0) {
      throw new Error(`Unsupported ZIP compression method (${method}); expected STORE (0).`);
    }
    if (compSize !== uncompSize) {
      throw new Error('ZIP entry size mismatch (potential archive tampering).');
    }

    totalExtractedBytes += uncompSize;
    if (totalExtractedBytes > maxTotalBytes) {
      throw new Error(`Archive exceeds maximum safe extraction size (${maxTotalBytes} bytes).`);
    }

    const rawName = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLen));
    const safeName = sanitizeZipEntryPath(rawName);

    if (
      localHeaderOffset + 30 > bytes.length ||
      dv.getUint32(localHeaderOffset, true) !== 0x04034b50
    ) {
      throw new Error(`Corrupt ZIP local file header for ${safeName}.`);
    }

    const localNameLen = dv.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = dv.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compSize;

    if (dataEnd > bytes.length) {
      throw new Error(`Truncated ZIP entry data for ${safeName}.`);
    }

    const slice = bytes.slice(dataStart, dataEnd);
    const actualCrc = crc32(slice);
    if (actualCrc !== expectedCrc) {
      throw new Error(`CRC-32 checksum mismatch for ${safeName}.`);
    }

    files.set(safeName, slice);
    cursor += 46 + nameLen + extraLen + commentLen;
  }

  return files;
}
