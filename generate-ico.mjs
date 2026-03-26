// Generate .ico file from PNG using sharp
import sharp from 'sharp';
import { readFileSync, writeFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicDir = resolve(__dirname, 'public');

// ICO format: Header + Entries + PNG data
function createIco(pngBuffers) {
    const count = pngBuffers.length;
    const headerSize = 6;
    const entrySize = 16;
    const dataOffset = headerSize + entrySize * count;

    // Header: reserved(2) + type(2, 1=ico) + count(2)
    const header = Buffer.alloc(6);
    header.writeUInt16LE(0, 0);     // reserved
    header.writeUInt16LE(1, 2);     // type = ICO
    header.writeUInt16LE(count, 4); // image count

    let currentOffset = dataOffset;
    const entries = [];

    for (const { png, size } of pngBuffers) {
        const entry = Buffer.alloc(16);
        entry.writeUInt8(size >= 256 ? 0 : size, 0); // width (0 = 256)
        entry.writeUInt8(size >= 256 ? 0 : size, 1); // height
        entry.writeUInt8(0, 2);                        // palette
        entry.writeUInt8(0, 3);                        // reserved
        entry.writeUInt16LE(1, 4);                     // color planes
        entry.writeUInt16LE(32, 6);                    // bits per pixel
        entry.writeUInt32LE(png.length, 8);            // data size
        entry.writeUInt32LE(currentOffset, 12);        // data offset
        entries.push(entry);
        currentOffset += png.length;
    }

    return Buffer.concat([header, ...entries, ...pngBuffers.map(b => b.png)]);
}

function createIconSvg(size) {
    const r = Math.round(size * 0.21);
    const starSize = Math.round(size * 0.45);
    const cy = Math.round(size * 0.54);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#4a8cff"/>
      <stop offset="50%" stop-color="#6d6af5"/>
      <stop offset="100%" stop-color="#a855f7"/>
    </linearGradient>
  </defs>
  <rect width="${size}" height="${size}" rx="${r}" fill="url(#bg)"/>
  <g transform="translate(${size / 2}, ${cy})">
    <polygon points="0,${-starSize / 2} ${starSize * 0.12},${-starSize * 0.12} ${starSize / 2},0 ${starSize * 0.12},${starSize * 0.12} 0,${starSize / 2} ${-starSize * 0.12},${starSize * 0.12} ${-starSize / 2},0 ${-starSize * 0.12},${-starSize * 0.12}" fill="white" opacity="0.95"/>
  </g>
</svg>`;
}

async function generate() {
    const sizes = [16, 32, 48, 64, 128, 256];
    const pngBuffers = [];

    for (const size of sizes) {
        const svg = Buffer.from(createIconSvg(size));
        const png = await sharp(svg).resize(size, size).png().toBuffer();
        pngBuffers.push({ png, size });
        console.log(`  ✅ ${size}x${size}`);
    }

    const ico = createIco(pngBuffers);
    const icoPath = resolve(publicDir, 'favicon.ico');
    writeFileSync(icoPath, ico);
    console.log(`\n✅ favicon.ico (${(ico.length / 1024).toFixed(1)} KB)`);
}

generate().catch(console.error);
