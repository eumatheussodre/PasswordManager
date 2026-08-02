// One-off generator for the extension PNG icons (no external deps).
// Builds a rounded-square gradient badge with a keyhole. Run: node gen-icons.js
const zlib = require("zlib");
const fs = require("fs");
const path = require("path");

function lerp(a, b, t) {
  return Math.round(a + (b - a) * t);
}

// Palette matches styles.css: coral -> navy gradient.
const CORAL = [255, 107, 94];
const NAVY = [61, 106, 224];
const WHITE = [255, 255, 255];

function makeIcon(size) {
  const px = Buffer.alloc(size * size * 4); // RGBA
  const r = size * 0.22; // corner radius
  const cx = size / 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;

      // Rounded-square mask (distance from nearest corner region).
      let inside = true;
      const rx = Math.min(x, size - 1 - x);
      const ry = Math.min(y, size - 1 - y);
      if (rx < r && ry < r) {
        const dx = r - rx;
        const dy = r - ry;
        if (dx * dx + dy * dy > r * r) inside = false;
      }

      if (!inside) {
        px[i] = px[i + 1] = px[i + 2] = px[i + 3] = 0; // transparent
        continue;
      }

      // Diagonal gradient coral -> navy.
      const t = (x + y) / (2 * size);
      let cr = lerp(CORAL[0], NAVY[0], t);
      let cg = lerp(CORAL[1], NAVY[1], t);
      let cb = lerp(CORAL[2], NAVY[2], t);

      // Keyhole: circle + tapered stem, drawn in white.
      const holeR = size * 0.16;
      const holeCy = size * 0.42;
      const dcx = x - cx;
      const dcy = y - holeCy;
      const inCircle = dcx * dcx + dcy * dcy <= holeR * holeR;
      const stemTop = holeCy;
      const stemBottom = size * 0.72;
      const stemHalf = size * 0.07 * (1 - (y - stemTop) / (stemBottom - stemTop) * 0.4);
      const inStem =
        y >= stemTop && y <= stemBottom && Math.abs(dcx) <= stemHalf;

      if (inCircle || inStem) {
        cr = WHITE[0];
        cg = WHITE[1];
        cb = WHITE[2];
      }

      px[i] = cr;
      px[i + 1] = cg;
      px[i + 2] = cb;
      px[i + 3] = 255;
    }
  }
  return px;
}

// --- Minimal PNG encoder ---
function crc32(buf) {
  let c = ~0;
  for (let n = 0; n < buf.length; n++) {
    c ^= buf[n];
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const body = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePNG(size, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  // Add filter byte (0) per scanline.
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const idat = zlib.deflateSync(raw);

  return Buffer.concat([
    sig,
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const outDir = path.join(__dirname, "icons");
for (const size of [16, 32, 48, 128]) {
  const png = encodePNG(size, makeIcon(size));
  fs.writeFileSync(path.join(outDir, `icon${size}.png`), png);
  console.log("wrote icon" + size + ".png");
}
