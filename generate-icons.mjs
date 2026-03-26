import sharp from 'sharp';
import { readFileSync, writeFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicDir = resolve(__dirname, 'public');

// Create a better SVG programmatically (text rendering in SVGs is unreliable across platforms)
function createIconSvg(size) {
    const r = Math.round(size * 0.21); // corner radius ~21%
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
    // Generate 192x192
    const svg192 = Buffer.from(createIconSvg(192));
    await sharp(svg192).png().toFile(resolve(publicDir, 'icon-192.png'));
    console.log('✅ icon-192.png');

    // Generate 512x512
    const svg512 = Buffer.from(createIconSvg(512));
    await sharp(svg512).png().toFile(resolve(publicDir, 'icon-512.png'));
    console.log('✅ icon-512.png');

    // Generate favicon 32x32 PNG
    const svg32 = Buffer.from(createIconSvg(32));
    await sharp(svg32).png().toFile(resolve(publicDir, 'favicon.png'));
    console.log('✅ favicon.png (32x32)');

    console.log('Done!');
}

generate().catch(console.error);
