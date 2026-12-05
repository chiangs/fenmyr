import zlib from 'node:zlib';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function chunk(type: string, body: Buffer) {
  const length = Buffer.alloc(4),
    crc = Buffer.alloc(4);
  length.writeUInt32BE(body.length);
  crc.writeUInt32BE(zlib.crc32(Buffer.concat([Buffer.from(type), body])));
  return Buffer.concat([length, Buffer.from(type), body, crc]);
}

// a whole 8-bit PNG: colour type 0 is grey and 2 is red, green and blue; `rows` holds each row's filter byte then its pixels
function file(w: number, h: number, colour: 0 | 2, rows: Buffer) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0);
  header.writeUInt32BE(h, 4);
  header.writeUInt8(8, 8);
  header.writeUInt8(colour, 9);
  const bytes = Buffer.concat([
    SIGNATURE,
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${bytes.toString('base64')}`;
}

/** A picture of `w` by `h` pixels, all one grey, as a base64 data: URL. It is a whole PNG, which a page draws, and as small
 *  as its size lets it be. */
export const png = (w: number, h: number) => file(w, h, 0, Buffer.alloc((w + 1) * h));

/** A picture of `w` by `h` pixels in two colours, the left `left` columns one and the rest the other, as a data: URL. A
 *  page draws it with the colours exactly as they are, so what is measured from it is known. */
export function twoColours(w: number, h: number, left: number, from: readonly number[], to: readonly number[]) {
  const row = Buffer.concat([
    Buffer.from([0]),
    ...Array.from({ length: w }, (_, x) => Buffer.from(x < left ? from : to)),
  ]);
  return file(w, h, 2, Buffer.concat(Array.from({ length: h }, () => row)));
}
