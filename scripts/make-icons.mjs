// Generates icons/icon-192.png and icons/icon-512.png without any dependencies.
// Draws the same house and sun as icons/icon.svg (full-bleed, so it works as maskable).
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { resolve } from 'node:path';

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const BG = hex('#11131f'), PAGE = hex('#5fb3f9'), MARK = hex('#f2b84b');

function png(size) {
  const s = size / 512;
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const px = (x + 0.5) / s, py = (y + 0.5) / s;
      const inRoof = py >= 130 && py <= 250 && Math.abs(px - 256) <= (py - 130) * (126 / 120);
      const inBody = px >= 160 && px <= 352 && py >= 250 && py <= 380;
      const inDoor = px >= 235 && px <= 277 && py >= 310 && py <= 380;
      const inPage = (inRoof || inBody) && !inDoor;
      const inMark = (px - 395) ** 2 + (py - 135) ** 2 < 28 ** 2;
      const [r, g, b] = inMark ? MARK : inPage ? PAGE : BG;
      const o = y * (size * 3 + 1) + 1 + x * 3;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const size of [192, 512]) {
  writeFileSync(resolve(import.meta.dirname, `../icons/icon-${size}.png`), png(size));
  console.log(`icons/icon-${size}.png`);
}
