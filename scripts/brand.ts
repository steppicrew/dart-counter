// Generates the app icons from code, then renders them with Inkscape.
//
//   pnpm brand
//
// Writes the SVG sources to assets/brand/, the web icons to public/, the launcher icons to
// android/, and the Play icon to store-listing/graphics/. The other store pictures come from
// scripts/screenshots.ts.

import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ringSectors } from '../src/board/drawing.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const C = {
  bg: '#111418',
  bgLight: '#1f262e',
  red: '#e53935',
  green: '#43a047',
  check: '#f5f5f5',
  boardBlack: '#1b1b1b',
  boardCream: '#efe3c8',
  text: '#f5f5f5',
  textMuted: '#aab2bb',
  // Debug build ring, so the side-by-side debug app is unmistakable on the home screen.
  debugA: '#fb8c00',
  debugB: '#1e88e5',
} as const;

const f = (n: number) => Number(n.toFixed(2));

/** A ring of the 20 segments, coloured alternately starting with the 20. */
function ring(cx: number, cy: number, ri: number, ro: number, colors: [string, string], wire: string, wireW: number) {
  return ringSectors(cx, cy, ri, ro).map((d, i) => {
    const fill = colors[i % 2] ?? colors[0];
    return `<path d="${d}" fill="${fill}" stroke="${wire}" stroke-width="${f(wireW)}" stroke-linejoin="round"/>`;
  }).join('\n    ');
}

/**
 * The mark: the double ring with a check mark inside. Drawn in a 512 box around
 * (cx, cy), scaled by s. Ring outer radius is 196·s, so at s = 1 it sits inside the
 * 80 % maskable safe zone (radius 204.8).
 */
function mark(cx: number, cy: number, s: number, colors: [string, string] = [C.red, C.green]): string {
  const check = [
    [-84, 6],
    [-26, 64],
    [90, -62],
  ]
    .map(([x = 0, y = 0], i) => `${i === 0 ? 'M' : 'L'}${f(cx + x * s)} ${f(cy + y * s)}`)
    .join(' ');
  return `<g>
    ${ring(cx, cy, 150 * s, 196 * s, colors, C.bg, 5 * s)}
    <path d="${check}" fill="none" stroke="${C.check}" stroke-width="${f(44 * s)}" stroke-linecap="round" stroke-linejoin="round"/>
  </g>`;
}

/** Single-colour silhouette of the mark, for Android 13+ themed icons. */
function monochromeMark(cx: number, cy: number, s: number): string {
  const check = [
    [-84, 6],
    [-26, 64],
    [90, -62],
  ]
    .map(([x = 0, y = 0], i) => `${i === 0 ? 'M' : 'L'}${f(cx + x * s)} ${f(cy + y * s)}`)
    .join(' ');
  return `<g fill="none" stroke="#000">
    <circle cx="${cx}" cy="${cy}" r="${f(173 * s)}" stroke-width="${f(46 * s)}"/>
    <path d="${check}" stroke-width="${f(44 * s)}" stroke-linecap="round" stroke-linejoin="round"/>
  </g>`;
}

const svg = (w: number, h: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <radialGradient id="glow" cx="50%" cy="45%" r="70%">
      <stop offset="0" stop-color="${C.bgLight}"/>
      <stop offset="1" stop-color="${C.bg}"/>
    </radialGradient>
  </defs>
  ${body}
</svg>
`;

/** Full-bleed square: Play Store icon, maskable PWA icon, Apple touch icon (the OS masks it). */
const iconSquare = svg(512, 512, `<rect width="512" height="512" fill="url(#glow)"/>\n  ${mark(256, 256, 1)}`);

/** Rounded square with transparent corners: PWA "any" icon and favicon (shown unmasked). */
const iconRounded = svg(
  512,
  512,
  `<rect width="512" height="512" rx="112" fill="url(#glow)"/>\n  ${mark(256, 256, 1.12)}`,
);

/** Tiny sizes: no wire gaps, a thicker check, so it stays readable at 16–32 px. */
const favicon = svg(
  64,
  64,
  `<rect width="64" height="64" rx="14" fill="${C.bg}"/>
  <circle cx="32" cy="32" r="23" fill="none" stroke="${C.red}" stroke-width="6"/>
  <path d="M21 33 L28.5 40.5 L43 25" fill="none" stroke="${C.check}" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>`,
);

/** Android adaptive icon foreground: 108 dp canvas, art inside the 66 dp safe circle. */
const adaptiveForeground = svg(432, 432, mark(216, 216, 0.68));
const adaptiveForegroundDebug = svg(432, 432, mark(216, 216, 0.68, [C.debugA, C.debugB]));
const adaptiveMonochrome = svg(432, 432, monochromeMark(216, 216, 0.68));

function write(path: string, content: string): string {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
  return full;
}

function render(svgPath: string, pngPath: string, w: number, h = w): void {
  const out = join(root, pngPath);
  mkdirSync(dirname(out), { recursive: true });
  execFileSync('inkscape', [svgPath, '--export-type=png', `--export-filename=${out}`, `-w`, `${w}`, `-h`, `${h}`], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  console.log(`  ${pngPath}`);
}

const B = 'assets/brand';
const square = write(`${B}/icon-square.svg`, iconSquare);
const rounded = write(`${B}/icon-rounded.svg`, iconRounded);
const fav = write(`${B}/favicon.svg`, favicon);
write(`${B}/android/ic_launcher_foreground.svg`, adaptiveForeground);
write(`${B}/android/ic_launcher_foreground_debug.svg`, adaptiveForegroundDebug);
write(`${B}/android/ic_launcher_monochrome.svg`, adaptiveMonochrome);
write(`${B}/android/README.md`, `Adaptive icon layers for the Capacitor build (milestone 8).

- Background layer: solid ${C.bg}. Keep it opaque: HyperOS draws black corners or a
  black ring around a transparent background.
- \`ic_launcher_foreground.svg\`: release foreground, inside the 66 dp safe zone.
- \`ic_launcher_foreground_debug.svg\`: orange/blue ring for \`src/debug/res\`, so the
  side-by-side debug build is unmistakable on the home screen.
- \`ic_launcher_monochrome.svg\`: Android 13+ themed icon layer.

\`pnpm brand\` renders them into \`android/app/src/{main,debug}/res\`.
`);

console.log('Rendering:');
write('public/icon.svg', favicon);
render(rounded, 'public/pwa-192x192.png', 192);
render(rounded, 'public/pwa-512x512.png', 512);
render(square, 'public/pwa-maskable-512x512.png', 512);
render(square, 'public/apple-touch-icon-180x180.png', 180);
render(fav, 'public/favicon-32x32.png', 32);
render(square, 'store-listing/graphics/icon-512.png', 512);
// Android launcher icons: the layers are 108 dp, and minSdk 26 needs no other kind.
for (const [density, px] of [['mdpi', 108], ['hdpi', 162], ['xhdpi', 216], ['xxhdpi', 324], ['xxxhdpi', 432]] as const) {
  const layer = (source: string, build: string, name: string) => {
    render(join(root, `${B}/android/${source}.svg`), `android/app/src/${build}/res/mipmap-${density}/${name}.png`, px);
  };
  layer('ic_launcher_foreground', 'main', 'ic_launcher_foreground');
  layer('ic_launcher_foreground_debug', 'debug', 'ic_launcher_foreground');
  layer('ic_launcher_monochrome', 'main', 'ic_launcher_monochrome');
}
