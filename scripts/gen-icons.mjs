// Generates PWA icons (PNG) procedurally — no native image deps needed.
// Draws a cartoony pool-float ring on a water gradient.
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
mkdirSync(outDir, { recursive: true });

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  // scanlines with filter byte 0
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function drawIcon(size, maskable) {
  const px = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;
  // maskable icons need content within the inner 80% safe zone
  const scale = maskable ? 0.72 : 0.92;
  const ringR = size * 0.30 * scale;
  const ringT = size * 0.115 * scale;
  const cornerR = maskable ? 0 : size * 0.2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      // rounded-rect alpha mask (full square for maskable)
      let alpha = 255;
      if (cornerR > 0) {
        const dx = Math.max(Math.abs(x - cx) - (size / 2 - cornerR), 0);
        const dy = Math.max(Math.abs(y - cy) - (size / 2 - cornerR), 0);
        const d = Math.hypot(dx, dy) - cornerR;
        alpha = d < -1 ? 255 : d > 1 ? 0 : Math.round(255 * (0.5 - d / 2));
      }
      // water gradient background with a wave band
      const t = y / size;
      let r = mix(64, 10, t);
      let g = mix(196, 110, t);
      let b = mix(255, 195, t);
      const wave = Math.sin((x / size) * Math.PI * 3 + Math.sin((y / size) * 6) * 0.8) * size * 0.02;
      const waveY = size * 0.68 + wave;
      if (y > waveY && y < waveY + size * 0.045) {
        r = mix(r, 255, 0.55);
        g = mix(g, 255, 0.55);
        b = mix(b, 255, 0.55);
      }
      // pool float ring with red/white quadrant stripes
      const dx = x - cx;
      const dy = y - cy * 0.98;
      const dist = Math.hypot(dx, dy);
      const ringD = Math.abs(dist - ringR) - ringT;
      if (ringD < 1) {
        const ang = Math.atan2(dy, dx);
        const quad = Math.floor(((ang + Math.PI) / (Math.PI / 2)) % 4 + 4) % 2;
        const rr = quad === 0 ? 255 : 250;
        const gg = quad === 0 ? 92 : 248;
        const bb = quad === 0 ? 88 : 245;
        // inner highlight to fake 3D tube shading
        const shade = 1 - Math.min(Math.abs(dist - ringR) / ringT, 1) * 0.35;
        const blend = ringD < -1 ? 1 : 0.5 - ringD / 2;
        r = mix(r, rr * shade, blend);
        g = mix(g, gg * shade, blend);
        b = mix(b, bb * shade, blend);
      }
      px[i] = Math.max(0, Math.min(255, Math.round(r)));
      px[i + 1] = Math.max(0, Math.min(255, Math.round(g)));
      px[i + 2] = Math.max(0, Math.min(255, Math.round(b)));
      px[i + 3] = alpha;
    }
  }
  return encodePNG(size, size, px);
}

writeFileSync(path.join(outDir, 'icon-192.png'), drawIcon(192, false));
writeFileSync(path.join(outDir, 'icon-512.png'), drawIcon(512, false));
writeFileSync(path.join(outDir, 'icon-maskable-512.png'), drawIcon(512, true));
console.log('icons written to', outDir);
