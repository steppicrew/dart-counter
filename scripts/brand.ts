// Generates the app icons and store graphics from code, then renders them with Inkscape.
//
//   pnpm brand
//
// Writes the SVG sources to assets/brand/, the web icons to public/, and the Play
// Store graphics to assets/store/. The board art uses src/board/geometry.ts, so it
// always matches the real board. Inkscape converts text to paths when rendering,
// so the feature graphic does not depend on fonts on the viewer's machine.

import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RADII, SEGMENT_ANGLE_DEG, SEGMENTS } from '../src/board/geometry.ts';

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

/** Point at radius r and clockwise angle deg from the top, in SVG coordinates (y down). */
function pt(cx: number, cy: number, r: number, deg: number): string {
  const rad = (deg * Math.PI) / 180;
  return `${f(cx + r * Math.sin(rad))} ${f(cy - r * Math.cos(rad))}`;
}

function sector(cx: number, cy: number, ri: number, ro: number, a0: number, a1: number): string {
  return (
    `M${pt(cx, cy, ro, a0)} A${f(ro)} ${f(ro)} 0 0 1 ${pt(cx, cy, ro, a1)} ` +
    `L${pt(cx, cy, ri, a1)} A${f(ri)} ${f(ri)} 0 0 0 ${pt(cx, cy, ri, a0)} Z`
  );
}

/** A ring of the 20 segments, coloured alternately starting with the 20. */
function ring(cx: number, cy: number, ri: number, ro: number, colors: [string, string], wire: string, wireW: number) {
  return SEGMENTS.map((_, i) => {
    const mid = i * SEGMENT_ANGLE_DEG;
    const d = sector(cx, cy, ri, ro, mid - SEGMENT_ANGLE_DEG / 2, mid + SEGMENT_ANGLE_DEG / 2);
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

/** A full board drawn from the real geometry, for backgrounds. */
function board(cx: number, cy: number, mmToPx: number): string {
  const r = (mm: number) => mm * mmToPx;
  const w = 0.6 * mmToPx;
  return `<g>
    <circle cx="${cx}" cy="${cy}" r="${f(r(RADII.board))}" fill="#0b0b0b"/>
    ${ring(cx, cy, r(RADII.doubleInner), r(RADII.doubleOuter), [C.red, C.green], '#999', w)}
    ${ring(cx, cy, r(RADII.trebleOuter), r(RADII.doubleInner), [C.boardBlack, C.boardCream], '#999', w)}
    ${ring(cx, cy, r(RADII.trebleInner), r(RADII.trebleOuter), [C.red, C.green], '#999', w)}
    ${ring(cx, cy, r(RADII.outerBull), r(RADII.trebleInner), [C.boardBlack, C.boardCream], '#999', w)}
    <circle cx="${cx}" cy="${cy}" r="${f(r(RADII.outerBull))}" fill="${C.green}" stroke="#999" stroke-width="${f(w)}"/>
    <circle cx="${cx}" cy="${cy}" r="${f(r(RADII.innerBull))}" fill="${C.red}" stroke="#999" stroke-width="${f(w)}"/>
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

const TAGLINES = {
  en: ['Steel-tip darts, scored', 'by your phone cameras'],
  de: ['Steeldarts automatisch', 'gezählt – per Handykamera'],
} as const;

/** Play Store feature graphic, 1024 × 500. Google may crop edges, so text stays well inside. */
function featureGraphic(lang: keyof typeof TAGLINES): string {
  const [l1, l2] = TAGLINES[lang];
  return svg(
    1024,
    500,
    `<rect width="1024" height="500" fill="${C.bg}"/>
  <g opacity="0.16">${board(1010, 500, 1.6)}</g>
  <circle cx="250" cy="250" r="230" fill="url(#glow)"/>
  ${mark(250, 250, 0.96)}
  <g font-family="Fira Sans" fill="${C.text}">
    <text x="480" y="228" font-size="76" font-weight="800" letter-spacing="-1">Doublecheck</text>
    <text x="484" y="292" font-size="32" font-weight="400" fill="${C.textMuted}">${l1}</text>
    <text x="484" y="336" font-size="32" font-weight="400" fill="${C.textMuted}">${l2}</text>
  </g>`,
  );
}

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

/** Plain SVG with text converted to paths, for anyone opening the source without the font. */
function flatten(svgPath: string): void {
  execFileSync('inkscape', [svgPath, '--export-text-to-path', '--export-plain-svg', `--export-filename=${svgPath}`], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });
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

Import with Android Studio's Image Asset tool. Regenerate with \`pnpm brand\`.
`);

console.log('Rendering:');
write('public/icon.svg', favicon);
render(rounded, 'public/pwa-192x192.png', 192);
render(rounded, 'public/pwa-512x512.png', 512);
render(square, 'public/pwa-maskable-512x512.png', 512);
render(square, 'public/apple-touch-icon-180x180.png', 180);
render(fav, 'public/favicon-32x32.png', 32);
render(square, 'assets/store/play-icon-512.png', 512);
for (const lang of ['en', 'de'] as const) {
  const p = write(`${B}/feature-graphic-${lang}.svg`, featureGraphic(lang));
  flatten(p);
  render(p, `assets/store/feature-graphic-${lang}.png`, 1024, 500);
}
