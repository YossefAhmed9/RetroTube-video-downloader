const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ASSETS_DIR = path.join(__dirname, '..', 'assets');

// CRC32 table for PNG chunks
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function sdCircle(px, py, cx, cy, r) {
  return Math.hypot(px - cx, py - cy) - r;
}

function pointInTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const v0x = cx - ax, v0y = cy - ay;
  const v1x = bx - ax, v1y = by - ay;
  const v2x = px - ax, v2y = py - ay;
  const dot00 = v0x * v0x + v0y * v0y;
  const dot01 = v0x * v1x + v0y * v1y;
  const dot02 = v0x * v2x + v0y * v2y;
  const dot11 = v1x * v1x + v1y * v1y;
  const dot12 = v1x * v2x + v1y * v2y;
  const inv = 1 / (dot00 * dot11 - dot01 * dot01);
  const u = (dot11 * dot02 - dot01 * dot12) * inv;
  const v = (dot00 * dot12 - dot01 * dot02) * inv;
  return u >= 0 && v >= 0 && u + v <= 1;
}

function renderRetroIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const aa = 2; // 2x2 supersampling for crisp edges
  const invTotal = 1 / (aa * aa);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let rAcc = 0, gAcc = 0, bAcc = 0, aAcc = 0;

      for (let sy = 0; sy < aa; sy++) {
        for (let sx = 0; sx < aa; sx++) {
          const u = ((x + (sx + 0.5) / aa) / size) * 2 - 1; // -1..1
          const v = ((y + (sy + 0.5) / aa) / size) * 2 - 1; // -1..1

          // Outer hardware chassis rounded square
          const dOuter = sdRoundedBox(u, v, 0.90, 0.90, 0.24);
          if (dOuter > 0) continue;

          // Base obsidian gradient
          const grad = clamp((v + 1) * 0.5, 0, 1);
          let r = mix(34, 18, grad);
          let g = mix(31, 17, grad);
          let b = mix(29, 16, grad);
          let a = 255;

          // Metallic chamfer rim
          if (dOuter > -0.055) {
            r = mix(82, 48, grad);
            g = mix(76, 44, grad);
            b = mix(70, 40, grad);
          }

          // Top warm cream/orange tape deck stripe
          const dTopStripe = sdRoundedBox(u, v + 0.58, 0.66, 0.08, 0.04);
          if (dTopStripe <= 0) {
            r = 255; g = 90; b = 31; // safety orange
          }

          // Amber indicator LED (top right)
          if (sdCircle(u, v, 0.56, -0.58, 0.045) <= 0) {
            r = 52; g = 211; b = 153; // emerald ready LED
          }

          // Recessed dark CRT/cassette screen bay
          const dScreen = sdRoundedBox(u, v + 0.02, 0.68, 0.42, 0.12);
          if (dScreen <= 0) {
            r = 12; g = 16; b = 15;
            // Subtle inner bezel highlight
            if (dScreen > -0.03) {
              r = 46; g = 43; b = 40;
            }
            // Faint scanlines
            if (((Math.floor((v + 1) * 48)) & 1) === 0 && dScreen <= -0.03) {
              r += 5; g += 7; b += 6;
            }
          }

          // Orange play/download emblem inside screen
          // Left play chevron + down arrow combo -> crisp retro play/download badge
          const inPlay = pointInTriangle(u, v, -0.26, -0.22, -0.26, 0.20, 0.14, -0.01);
          if (inPlay) {
            r = 255; g = 90; b = 31;
          }

          // Downward download bar + chevron on right side of screen
          const inStem = Math.abs(u - 0.30) <= 0.055 && v >= -0.20 && v <= 0.06;
          const inHead = pointInTriangle(u, v, 0.17, 0.02, 0.43, 0.02, 0.30, 0.20);
          if (inStem || inHead) {
            r = 242; g = 236; b = 225; // warm bone
          }

          // Bottom VU meter segments (5 glowing bars)
          if (v >= 0.54 && v <= 0.68) {
            for (let seg = 0; seg < 5; seg++) {
              const cx = -0.52 + seg * 0.26;
              if (Math.abs(u - cx) <= 0.095) {
                if (seg < 3) {
                  r = 52; g = 211; b = 153; // emerald
                } else if (seg === 3) {
                  r = 255; g = 179; b = 71; // amber
                } else {
                  r = 255; g = 90; b = 31; // safety orange peak
                }
              }
            }
          }

          rAcc += r; gAcc += g; bAcc += b; aAcc += a;
        }
      }

      const idx = (y * size + x) * 4;
      buf[idx] = Math.round(rAcc * invTotal);
      buf[idx + 1] = Math.round(gAcc * invTotal);
      buf[idx + 2] = Math.round(bAcc * invTotal);
      buf[idx + 3] = Math.round(aAcc * invTotal);
    }
  }

  return encodePNG(size, size, buf);
}

function buildIco(entries) {
  // entries: [{ size, pngBuffer }]
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // ICO type
  header.writeUInt16LE(entries.length, 4);

  const dirEntries = [];
  let offset = 6 + entries.length * 16;

  for (const e of entries) {
    const dir = Buffer.alloc(16);
    dir[0] = e.size >= 256 ? 0 : e.size;
    dir[1] = e.size >= 256 ? 0 : e.size;
    dir[2] = 0; // palette
    dir[3] = 0; // reserved
    dir.writeUInt16LE(1, 4); // planes
    dir.writeUInt16LE(32, 6); // bpp
    dir.writeUInt32LE(e.pngBuffer.length, 8);
    dir.writeUInt32LE(offset, 12);
    dirEntries.push(dir);
    offset += e.pngBuffer.length;
  }

  return Buffer.concat([header, ...dirEntries, ...entries.map((e) => e.pngBuffer)]);
}

const SVG_CONTENT = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#24211E"/>
      <stop offset="100%" stop-color="#121110"/>
    </linearGradient>
  </defs>
  <rect x="12" y="12" width="232" height="232" rx="44" fill="url(#bg)" stroke="#4A443E" stroke-width="6"/>
  <rect x="44" y="42" width="168" height="20" rx="8" fill="#FF5A1F"/>
  <circle cx="200" cy="52" r="7" fill="#34D399"/>
  <rect x="40" y="76" width="176" height="104" rx="18" fill="#0B0F0E" stroke="#36322E" stroke-width="4"/>
  <polygon points="88,100 88,154 140,127" fill="#FF5A1F"/>
  <rect x="159" y="102" width="14" height="34" rx="3" fill="#F2ECE1"/>
  <polygon points="146,130 186,130 166,154" fill="#F2ECE1"/>
  <rect x="48" y="196" width="24" height="16" rx="4" fill="#34D399"/>
  <rect x="82" y="196" width="24" height="16" rx="4" fill="#34D399"/>
  <rect x="116" y="196" width="24" height="16" rx="4" fill="#34D399"/>
  <rect x="150" y="196" width="24" height="16" rx="4" fill="#FFB347"/>
  <rect x="184" y="196" width="24" height="16" rx="4" fill="#FF5A1F"/>
</svg>
`;

function main() {
  fs.mkdirSync(ASSETS_DIR, { recursive: true });
  const sizes = [256, 64, 48, 32, 16];
  const entries = sizes.map((size) => ({
    size,
    pngBuffer: renderRetroIcon(size)
  }));

  fs.writeFileSync(path.join(ASSETS_DIR, 'icon.png'), entries[0].pngBuffer);
  fs.writeFileSync(path.join(ASSETS_DIR, 'icon.ico'), buildIco(entries));
  fs.writeFileSync(path.join(ASSETS_DIR, 'icon.svg'), SVG_CONTENT, 'utf8');

  console.log('[RetroTube] Generated assets/icon.png, assets/icon.ico, and assets/icon.svg');
}

if (require.main === module) {
  main();
}
