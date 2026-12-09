// Genera los íconos de la PWA a partir de public/brand/isologo.(svg|png).
// Uso: npm run icons
import { existsSync, mkdirSync } from 'node:fs';
import sharp from 'sharp';

const src = ['public/brand/isologo.svg', 'public/brand/isologo.png'].find(existsSync);
if (!src) {
  console.error('No encontré public/brand/isologo.svg ni isologo.png');
  process.exit(1);
}
mkdirSync('public/icons', { recursive: true });

const BG = { top: '#1E1B4B', bottom: '#7B2D8E' };
const gradient = (size) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">` +
      `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${BG.top}"/>` +
      `<stop offset="1" stop-color="${BG.bottom}"/></linearGradient></defs>` +
      `<rect width="100%" height="100%" fill="url(#g)"/></svg>`,
  );

const render = (size) => sharp(src, { density: 384 }).resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();

async function plain(size, out) {
  await sharp(await render(size)).toFile(out);
}

/** Fondo de marca a sangre + isologo dentro de la zona segura (80 %). */
async function fullBleed(size, out, ratio = 0.8) {
  const inner = Math.round(size * ratio);
  const logo = await render(inner);
  const off = Math.round((size - inner) / 2);
  await sharp(gradient(size)).composite([{ input: logo, left: off, top: off }]).png().toFile(out);
}

await plain(192, 'public/icons/icon-192.png');
await plain(512, 'public/icons/icon-512.png');
await plain(32, 'public/icons/favicon-32.png');
await fullBleed(512, 'public/icons/icon-maskable-512.png');
await fullBleed(180, 'public/icons/apple-touch-icon.png', 0.86);
console.log(`✔ Íconos generados desde ${src} en public/icons/`);
