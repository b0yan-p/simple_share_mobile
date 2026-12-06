// Regenerate with `node scripts/build-app-icon.mjs`, then `npx capacitor-assets generate`.
// Keep this color in sync with $lp-bg in src/theme/_palette.scss.
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const logo = resolve(root, 'src/assets/images/logo.png');
const output = resolve(root, 'assets');
const background = '#f7f6fb';

async function compose(
  size,
  width,
  file,
  transparent = false,
  destination = output,
) {
  const mascot = await sharp(logo).resize({ width, fit: 'inside' }).png().toBuffer();
  const { width: w, height: h } = await sharp(mascot).metadata();
  await sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: transparent ? '#00000000' : background,
    },
  })
    .composite([
      { input: mascot, left: Math.round((size - w) / 2), top: Math.round((size - h) / 2) },
    ])
    .png()
    .toFile(resolve(destination, file));
}

await mkdir(output, { recursive: true });
// iOS and legacy Android launcher icons must be opaque. Adaptive foregrounds
// keep alpha, and the logo fits inside the mask's centered safe area.
await compose(1024, 720, 'icon-only.png');
await compose(1024, 860, 'icon-foreground.png', true);
await sharp({ create: { width: 1024, height: 1024, channels: 4, background } })
  .png()
  .toFile(resolve(output, 'icon-background.png'));
await compose(2732, 760, 'splash.png');
await compose(2732, 760, 'splash-dark.png');

// Android 12 constrains its centered splash icon more tightly than adaptive
// launcher masks. Give it its own transparent resource from the same logo.
const androidSplash = resolve(root, 'android/app/src/main/res/drawable-nodpi');
await mkdir(androidSplash, { recursive: true });
await compose(1024, 620, 'shareorb_splash_icon.png', true, androidSplash);
