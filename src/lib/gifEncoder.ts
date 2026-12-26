/**
 * Pure TypeScript, Zero-Dependency Animated GIF89a Encoder
 * Uses a perceptually balanced 6×7×6 RGB color cube + 4-level grayscale global palette (256 colors)
 * with fast O(1) index quantization & standards-compliant variable-width LZW compression.
 */

function buildGlobalPalette(): Uint8Array {
  const pal = new Uint8Array(256 * 3);
  let idx = 0;
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 7; g++) {
      for (let b = 0; b < 6; b++) {
        pal[idx * 3] = Math.round((r * 255) / 5);
        pal[idx * 3 + 1] = Math.round((g * 255) / 6);
        pal[idx * 3 + 2] = Math.round((b * 255) / 5);
        idx++;
      }
    }
  }
  // Remaining 4 slots: smooth mid-grays
  const grays = [48, 108, 168, 224];
  for (const v of grays) {
    pal[idx * 3] = v;
    pal[idx * 3 + 1] = v;
    pal[idx * 3 + 2] = v;
    idx++;
  }
  return pal;
}

function quantizeFrameRgba(rgba: Uint8ClampedArray, pixelCount: number): Uint8Array {
  const out = new Uint8Array(pixelCount);
  for (let i = 0, p = 0; i < pixelCount; i++, p += 4) {
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];
    const ri = Math.min(5, Math.round((r * 5) / 255));
    const gi = Math.min(6, Math.round((g * 6) / 255));
    const bi = Math.min(5, Math.round((b * 5) / 255));
    out[i] = ri * 42 + gi * 6 + bi;
  }
  return out;
}

function lzwEncode(indices: Uint8Array, minCodeSize: number): Uint8Array {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let nextCode = eoiCode + 1;
  let codeSize = minCodeSize + 1;
  const maxTableSize = 4096;

  // Compact open-addressed hash table: key = (prefix << 8) | suffix -> code
  const HASH_SIZE = 8192;
  const HASH_MASK = HASH_SIZE - 1;
  const keys = new Int32Array(HASH_SIZE).fill(-1);
  const vals = new Int16Array(HASH_SIZE);

  const bytes: number[] = [];
  let bitBuf = 0;
  let bitCount = 0;

  const emitCode = (code: number) => {
    bitBuf |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      bytes.push(bitBuf & 0xff);
      bitBuf >>= 8;
      bitCount -= 8;
    }
  };

  const resetTable = () => {
    keys.fill(-1);
    nextCode = eoiCode + 1;
    codeSize = minCodeSize + 1;
  };

  emitCode(clearCode);
  if (indices.length === 0) {
    emitCode(eoiCode);
    if (bitCount > 0) bytes.push(bitBuf & 0xff);
    return new Uint8Array(bytes);
  }

  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    let h = ((key * 2654435761) >>> 19) & HASH_MASK;
    let found = -1;
    while (keys[h] !== -1) {
      if (keys[h] === key) {
        found = vals[h];
        break;
      }
      h = (h + 1) & HASH_MASK;
    }
    if (found !== -1) {
      prefix = found;
    } else {
      emitCode(prefix);
      if (nextCode < maxTableSize) {
        keys[h] = key;
        vals[h] = nextCode;
        if (nextCode === 1 << codeSize && codeSize < 12) {
          codeSize++;
        }
        nextCode++;
      } else {
        emitCode(clearCode);
        resetTable();
      }
      prefix = k;
    }
  }
  emitCode(prefix);
  emitCode(eoiCode);
  if (bitCount > 0) bytes.push(bitBuf & 0xff);
  return new Uint8Array(bytes);
}

export function encodeAnimatedGif(
  frames: ImageData[],
  width: number,
  height: number,
  delayCs = 10,
): Uint8Array {
  const palette = buildGlobalPalette();
  const chunks: Uint8Array[] = [];

  const pushBytes = (arr: number[]) => chunks.push(new Uint8Array(arr));

  // Header: GIF89a
  pushBytes([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
  // Logical Screen Descriptor
  pushBytes([
    width & 0xff,
    (width >> 8) & 0xff,
    height & 0xff,
    (height >> 8) & 0xff,
    0xf7, // Global Color Table flag=1, color res=7, sort=0, size=7 (256 colors)
    0x00,
    0x00,
  ]);
  // Global Color Table (768 bytes)
  chunks.push(palette);

  // NETSCAPE 2.0 Application Extension (infinite loop)
  pushBytes([
    0x21, 0xff, 0x0b,
    0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
    0x03, 0x01, 0x00, 0x00, 0x00,
  ]);

  const pixelCount = width * height;
  const minCodeSize = 8;

  for (const frame of frames) {
    // Graphic Control Extension
    pushBytes([
      0x21,
      0xf9,
      0x04,
      0x04, // dispose = do not dispose
      delayCs & 0xff,
      (delayCs >> 8) & 0xff,
      0x00,
      0x00,
    ]);
    // Image Descriptor
    pushBytes([
      0x2c,
      0x00,
      0x00,
      0x00,
      0x00,
      width & 0xff,
      (width >> 8) & 0xff,
      height & 0xff,
      (height >> 8) & 0xff,
      0x00,
    ]);
    // LZW Minimum Code Size
    pushBytes([minCodeSize]);

    const indices = quantizeFrameRgba(frame.data, pixelCount);
    const encoded = lzwEncode(indices, minCodeSize);
    // Split into <=255-byte sub-blocks
    let pos = 0;
    while (pos < encoded.length) {
      const len = Math.min(255, encoded.length - pos);
      pushBytes([len]);
      chunks.push(encoded.subarray(pos, pos + len));
      pos += len;
    }
    pushBytes([0x00]); // Block terminator
  }

  // Trailer
  pushBytes([0x3b]);

  const totalLen = chunks.reduce((s, c) => s + c.length, 0);
  const result = new Uint8Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    result.set(c, offset);
    offset += c.length;
  }
  return result;
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
