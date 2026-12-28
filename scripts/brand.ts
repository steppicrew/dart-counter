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
  redDark: '#b71c1c',
  green: '#43a047',
  boardBlack: '#22282f',
  boardCream: '#efe3c8',
  white: '#f5f5f5',
  // Debug build, so the side-by-side debug app is unmistakable on the home screen.
  debugA: '#fb8c00',
  debugADark: '#c25e00',
  debugB: '#1e88e5',
} as const;

const f = (n: number) => Number(n.toFixed(2));

interface BoardColors {
  dark: string;
  light: string;
  /** The rings on the dark fields and the 50, then those on the light fields and the 25. */
  a: string;
  b: string;
}

const COLOURED: BoardColors = { dark: C.boardBlack, light: C.boardCream, a: C.red, b: C.green };
const DEBUG: BoardColors = { ...COLOURED, a: C.debugA, b: C.debugB };
/** What the phone doesn't see. */
const GREY: BoardColors = { dark: '#363c43', light: '#a5aab0', a: '#797f87', b: '#575f69' };

/** A dart board around the origin. Not to scale: the rings are wide enough for a small icon. */
function board(r: number, { dark, light, a, b }: BoardColors): string {
  const ring = (ri: number, ro: number, colors: [string, string]) =>
    ringSectors(0, 0, ri * r, ro * r).map((d, i) => `<path d="${d}" fill="${colors[i % 2] ?? ''}"/>`).join('');
  return `${ring(0, 1, [dark, light])}${ring(0.518, 0.659, [a, b])}${ring(0.871, 1, [a, b])}` +
    `<circle r="${f(0.176 * r)}" fill="${b}"/><circle r="${f(0.088 * r)}" fill="${a}"/>`;
}

/** A dart with its tip at the origin and its flight at the top right. */
const DART = 'rotate(42) scale(.86)';
const DART_OUTLINE =
  'M0 0L7 -44H15Q18 -44 18 -50V-112Q18 -122 8 -122V-160L50 -200V-268L0 -238L-50 -268V-200L-8 -160V-122Q-18 -122 -18 -112V-50Q-18 -44 -15 -44H-7Z';

function dart(flight: string, shade: string, edge: string): string {
  return `<g transform="${DART}">
    <path d="${DART_OUTLINE}" fill="${edge}" stroke="${edge}" stroke-width="30" stroke-linejoin="round"/>
    <path d="M0 0L7 -46H-7Z" fill="${C.white}"/>
    <rect x="-18" y="-122" width="36" height="80" rx="9" fill="${C.white}"/>
    <rect x="-8" y="-175" width="16" height="60" fill="${C.white}"/>
    <path d="M0 -150L-50 -200V-268L0 -238Z" fill="${flight}"/>
    <path d="M0 -150L50 -200V-268L0 -238Z" fill="${shade}"/>
  </g>`;
}

const PHONE = 'x="-110" y="-200" width="220" height="400" rx="42"';
const SCREEN = 'x="-96" y="-186" width="192" height="372" rx="32"';
const GAP = 'x="-120" y="-210" width="240" height="420" rx="50"';

/**
 * The mark: a grey board that is in colour only where a phone sees it, and a dart in the bull.
 * Drawn around (cx, cy), scaled by s. The dart's flight reaches furthest, 234·s from the centre.
 */
function mark(cx: number, cy: number, s: number, debug = false): string {
  return `<clipPath id="screen"><rect ${SCREEN}/></clipPath>
  <g transform="translate(${cx} ${cy}) scale(${s})">
    ${board(218, GREY)}
    <rect ${GAP} fill="${C.bg}"/>
    <rect ${PHONE} fill="${C.white}"/>
    <rect ${SCREEN} fill="${C.boardCream}"/>
    <g clip-path="url(#screen)">${board(218, debug ? DEBUG : COLOURED)}</g>
    ${debug ? dart(C.debugA, C.debugADark, C.bg) : dart(C.red, C.redDark, C.bg)}
  </g>`;
}

/** The mark in one colour, for Android 13+ themed icons. Only the opacity counts there. */
function monochromeMark(cx: number, cy: number, s: number): string {
  const middle = `translate(${cx} ${cy}) scale(${s})`;
  return `<mask id="behind" maskUnits="userSpaceOnUse" x="-256" y="-256" width="512" height="512">
    <rect x="-256" y="-256" width="512" height="512" fill="#fff"/><rect ${GAP} fill="#000"/>
    <path transform="${DART}" d="${DART_OUTLINE}" stroke="#000" stroke-width="30" stroke-linejoin="round"/>
  </mask>
  <mask id="dart" maskUnits="userSpaceOnUse" x="-256" y="-256" width="512" height="512">
    <rect x="-256" y="-256" width="512" height="512" fill="#fff"/>
    <path transform="${DART}" d="${DART_OUTLINE}" stroke="#000" stroke-width="30" stroke-linejoin="round"/>
  </mask>
  <g transform="${middle}">
    <g mask="url(#behind)"><circle r="218" opacity=".4"/></g>
    <g mask="url(#dart)" fill="none" stroke="#000">
      <rect x="-101" y="-191" width="202" height="382" rx="35" stroke-width="20"/>
      <circle r="62" stroke-width="22"/><circle r="18" stroke-width="22"/>
    </g>
    <path transform="${DART}" d="${DART_OUTLINE}"/>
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

/** Full-bleed square: Play Store icon and Apple touch icon, which only get round corners. */
const iconSquare = svg(512, 512, `<rect width="512" height="512" fill="url(#glow)"/>\n  ${mark(256, 256, 1)}`);

/** For any mask, also a circle: everything within the safe zone (radius 204.8). */
const iconMaskable = svg(512, 512, `<rect width="512" height="512" fill="url(#glow)"/>\n  ${mark(256, 256, 0.87)}`);

/** Rounded square with transparent corners: PWA "any" icon and favicon (shown unmasked). */
const iconRounded = svg(
  512,
  512,
  `<rect width="512" height="512" rx="112" fill="url(#glow)"/>\n  ${mark(256, 256, 1)}`,
);

/** Tiny sizes: only the phone, the bull and a thick dart, so it stays readable at 16–32 px. */
const favicon = svg(
  64,
  64,
  `<rect width="64" height="64" rx="14" fill="${C.bg}"/>
  <rect x="14" y="5" width="32" height="54" rx="7" fill="${C.boardCream}" stroke="${C.white}" stroke-width="4"/>
  <circle cx="30" cy="34" r="11.5" fill="${C.green}"/>
  <circle cx="30" cy="34" r="6" fill="${C.red}"/>
  <path d="M30 34L46 17" stroke="${C.bg}" stroke-width="10" stroke-linecap="round"/>
  <path d="M43 20V9L50 3V13H61L54 21Z" fill="${C.red}" stroke="${C.bg}" stroke-width="3" stroke-linejoin="round" paint-order="stroke"/>
  <path d="M30 34L46 17" stroke="${C.white}" stroke-width="5" stroke-linecap="round"/>`,
);

/** Android adaptive icon foreground: 108 dp canvas, art inside the circle of 72 dp that every launcher shows. */
const adaptiveForeground = svg(432, 432, mark(216, 216, 0.57));
const adaptiveForegroundDebug = svg(432, 432, mark(216, 216, 0.57, true));
const adaptiveMonochrome = svg(432, 432, monochromeMark(216, 216, 0.57));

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
const maskable = write(`${B}/icon-maskable.svg`, iconMaskable);
const rounded = write(`${B}/icon-rounded.svg`, iconRounded);
const fav = write(`${B}/favicon.svg`, favicon);
write(`${B}/android/ic_launcher_foreground.svg`, adaptiveForeground);
write(`${B}/android/ic_launcher_foreground_debug.svg`, adaptiveForegroundDebug);
write(`${B}/android/ic_launcher_monochrome.svg`, adaptiveMonochrome);
write(`${B}/android/README.md`, `Adaptive icon layers for the Capacitor build (milestone 8).

- Background layer: solid ${C.bg}. Keep it opaque: HyperOS draws black corners or a
  black ring around a transparent background.
- \`ic_launcher_foreground.svg\`: release foreground, inside the 72 dp circle that is always visible.
- \`ic_launcher_foreground_debug.svg\`: orange and blue instead of red and green for \`src/debug/res\`, so the
  side-by-side debug build is unmistakable on the home screen.
- \`ic_launcher_monochrome.svg\`: Android 13+ themed icon layer.

\`pnpm brand\` renders them into \`android/app/src/{main,debug}/res\`.
`);

console.log('Rendering:');
write('public/icon.svg', favicon);
render(rounded, 'public/pwa-192x192.png', 192);
render(rounded, 'public/pwa-512x512.png', 512);
render(maskable, 'public/pwa-maskable-512x512.png', 512);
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
