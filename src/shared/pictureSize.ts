import { PICTURE_TOKENS, pictureTokens } from './contextFit.ts';

// A picture's pixel size, read from the first bytes of its data: URL, which every format keeps in a header. Only the bytes
// asked for are decoded, since a JPEG's header can lie behind tens of kilobytes of profile and thumbnail and a picture
// can be megabytes.

// the bytes from `from` up to `to` of the base64 text's data, fewer when it ends first, or null when it isn't base64
function bytesAt(b64: string, from: number, to: number): Uint8Array | null {
  const first = Math.floor(from / 3),
    text = b64.slice(first * 4, Math.ceil(to / 3) * 4);
  try {
    const skip = from - first * 3;
    return Uint8Array.from(atob(text).slice(skip, skip + (to - from)), ch => ch.charCodeAt(0));
  } catch {
    return null;
  }
}

const be16 = (b: Uint8Array, at: number) => ((b[at] ?? 0) << 8) | (b[at + 1] ?? 0);
const le16 = (b: Uint8Array, at: number) => (b[at] ?? 0) | ((b[at + 1] ?? 0) << 8);
const le24 = (b: Uint8Array, at: number) => le16(b, at) | ((b[at + 2] ?? 0) << 16);
const be32 = (b: Uint8Array, at: number) => be16(b, at) * 65_536 + be16(b, at + 2);
const tag = (b: Uint8Array, at: number, text: string) => [...text].every((ch, i) => b[at + i] === ch.charCodeAt(0));

function pngSize(head: Uint8Array): [number, number] | null {
  return tag(head, 1, 'PNG') && tag(head, 12, 'IHDR') ? [be32(head, 16), be32(head, 20)] : null;
}

function gifSize(head: Uint8Array): [number, number] | null {
  return tag(head, 0, 'GIF8') ? [le16(head, 6), le16(head, 8)] : null;
}

function webpSize(head: Uint8Array): [number, number] | null {
  if (!tag(head, 0, 'RIFF') || !tag(head, 8, 'WEBP')) return null;
  // the first chunk is a lossy frame, a lossless one, or the extended header that holds the canvas
  if (tag(head, 12, 'VP8 ')) return [le16(head, 26) & 0x3fff, le16(head, 28) & 0x3fff];
  if (tag(head, 12, 'VP8L')) {
    const bits = le24(head, 21) + (head[24] ?? 0) * 16_777_216;
    return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
  }
  if (tag(head, 12, 'VP8X')) return [le24(head, 24) + 1, le24(head, 27) + 1];
  return null;
}

// Marker segments are walked to the first start-of-frame, C0 to CF but for the tables (C4, CC) and the extension (C8).
function jpegSize(b64: string): [number, number] | null {
  let at = 2;
  for (;;) {
    const head = bytesAt(b64, at, at + 4);
    if (!head || head.length < 4 || head[0] !== 0xff) return null;
    const marker = head[1] ?? 0;
    // fill bytes, then the markers that have no length
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      at += 2;
      continue;
    }
    // the scan and the end come with no frame before them
    if (marker === 0xd9 || marker === 0xda) return null;
    const length = be16(head, 2);
    if (length < 2) return null;
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const frame = bytesAt(b64, at + 5, at + 9);
      return frame && frame.length === 4 ? [be16(frame, 2), be16(frame, 0)] : null;
    }
    at += 2 + length;
  }
}

// the format is told by its first bytes, not by the URL's type, which can be anything
function headerSize(b64: string, head: Uint8Array): [number, number] | null {
  if (head[0] === 0x89) return pngSize(head);
  if (head[0] === 0xff && head[1] === 0xd8) return jpegSize(b64);
  if (head[0] === 0x47) return gifSize(head);
  return webpSize(head);
}

/** The width and height in pixels of a base64 `data:` URL's picture, read from its header: PNG, JPEG, GIF and WebP. Null
 *  for any other format, for a URL that isn't base64, and for bytes that don't hold a size. */
export function pictureSize(data: string): [w: number, h: number] | null {
  const comma = data.indexOf(',');
  if (!data.startsWith('data:') || comma < 0 || !data.slice(0, comma).endsWith(';base64')) return null;
  const b64 = data.slice(comma + 1),
    head = bytesAt(b64, 0, 30),
    size = head && headerSize(b64, head);
  return size && size[0] > 0 && size[1] > 0 ? size : null;
}

/** What a picture costs the model: by its size when the header says it, and at the most a picture can cost when it
 *  doesn't, since a picture whose size can't be read is counted at its worst. */
export function pictureCost(data: string): number {
  const size = pictureSize(data);
  return size ? pictureTokens(...size) : PICTURE_TOKENS;
}
