// generate-icon.js — Creates a simple 256x256 PNG icon for NextQuiz
// Uses raw PNG construction (no external dependencies)

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SIZE = 256;

function createPNG(width, height, pixels) {
  // PNG signature
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // IHDR chunk
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  const ihdrChunk = makeChunk('IHDR', ihdr);

  // IDAT chunk — raw pixel data with filter bytes
  const rawData = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    rawData[y * (1 + width * 4)] = 0; // filter: none
    for (let x = 0; x < width; x++) {
      const srcIdx = (y * width + x) * 4;
      const dstIdx = y * (1 + width * 4) + 1 + x * 4;
      rawData[dstIdx] = pixels[srcIdx];     // R
      rawData[dstIdx + 1] = pixels[srcIdx + 1]; // G
      rawData[dstIdx + 2] = pixels[srcIdx + 2]; // B
      rawData[dstIdx + 3] = pixels[srcIdx + 3]; // A
    }
  }
  const compressed = zlib.deflateSync(rawData);
  const idatChunk = makeChunk('IDAT', compressed);

  // IEND chunk
  const iendChunk = makeChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crcData = Buffer.concat([typeBuffer, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcData), 0);
  return Buffer.concat([len, typeBuffer, data, crc]);
}

function crc32(buf) {
  let table = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c;
  }
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) {
    crc = table[(crc ^ buf[i]) & 0xFF] ^ (crc >>> 8);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

// Draw the icon
const pixels = Buffer.alloc(SIZE * SIZE * 4);

for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const idx = (y * SIZE + x) * 4;
    const cx = SIZE / 2, cy = SIZE / 2;
    const dist = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);
    const outerR = SIZE / 2 - 4;
    const innerR = outerR - 12;

    if (dist <= outerR) {
      // Gradient background: #4361ee (top) to #3a0ca3 (bottom)
      const t = y / SIZE;
      const r = Math.round(67 + (58 - 67) * t);
      const g = Math.round(97 + (12 - 97) * t);
      const b = Math.round(238 + (163 - 238) * t);

      // Draw "Q" letter
      const qCx = cx - 5, qCy = cy - 8;
      const qOuterR = 55, qInnerR = 35;
      const qDist = Math.sqrt((x - qCx) ** 2 + (y - qCy) ** 2);

      // Q circle part
      const isQRing = qDist <= qOuterR && qDist >= qInnerR;

      // Q tail: diagonal line from bottom-right of circle
      const tailStartX = qCx + 20, tailStartY = qCy + 30;
      const tailEndX = qCx + 55, tailEndY = qCy + 70;
      const dx = tailEndX - tailStartX, dy = tailEndY - tailStartY;
      const len = Math.sqrt(dx * dx + dy * dy);
      const nx = -dy / len, ny = dx / len;
      const px = x - tailStartX, py = y - tailStartY;
      const proj = (px * dx + py * dy) / (len * len);
      const perpDist = Math.abs(px * nx + py * ny);
      const isQTail = proj >= -0.1 && proj <= 1.1 && perpDist <= 10;

      if (isQRing || isQTail) {
        // White letter
        pixels[idx] = 255;
        pixels[idx + 1] = 255;
        pixels[idx + 2] = 255;
        pixels[idx + 3] = 255;
      } else {
        pixels[idx] = r;
        pixels[idx + 1] = g;
        pixels[idx + 2] = b;
        pixels[idx + 3] = 255;
      }
    } else {
      // Transparent outside circle
      pixels[idx + 3] = 0;
    }
  }
}

const png = createPNG(SIZE, SIZE, pixels);
const outPath = path.join(__dirname, 'assets', 'icon.png');
fs.writeFileSync(outPath, png);
console.log(`Icon generated: ${outPath} (${png.length} bytes)`);

// Also create tray icon (32x32)
const TRAY_SIZE = 32;
const trayPixels = Buffer.alloc(TRAY_SIZE * TRAY_SIZE * 4);
for (let y = 0; y < TRAY_SIZE; y++) {
  for (let x = 0; x < TRAY_SIZE; x++) {
    const idx = (y * TRAY_SIZE + x) * 4;
    const cx = TRAY_SIZE / 2, cy = TRAY_SIZE / 2;
    const dist = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);
    if (dist <= TRAY_SIZE / 2 - 1) {
      trayPixels[idx] = 67;
      trayPixels[idx + 1] = 97;
      trayPixels[idx + 2] = 238;
      trayPixels[idx + 3] = 255;
    } else {
      trayPixels[idx + 3] = 0;
    }
  }
}
const trayPng = createPNG(TRAY_SIZE, TRAY_SIZE, trayPixels);
const trayPath = path.join(__dirname, 'assets', 'tray-icon.png');
fs.writeFileSync(trayPath, trayPng);
console.log(`Tray icon generated: ${trayPath} (${trayPng.length} bytes)`);
