// The picture that explains the app: a board on the wall with three darts, and two phones that
// watch it from two sides. Their screens show what a phone in that place really sees, drawn by
// the renderer of the vision tests. HTML, for scripts/screenshots.ts.

import { ringSectors, svgPoint } from '../../src/board/drawing.ts';
import { polarToBoard, RADII, SEGMENTS } from '../../src/board/geometry.ts';
import { project, type Homography } from '../../src/vision/homography.ts';
import { Scene, type CameraSetup, type DartPose } from '../../src/vision/testing/render.ts';
import { pngUrl } from './png.ts';

const RED = '#d32f2f';
const GREEN = '#2e7d32';
const MARK = '#ffd600';

/** Two treble 20 and a single 20: 140. */
const DARTS: DartPose[] = [
  { x: -9, y: 103, leanX: -14, leanY: -4, body: [60, 62, 70], flight: [229, 57, 53], roll: 0.5 },
  { x: 8, y: 102, leanX: 16, leanY: -6, body: [60, 62, 70], flight: [229, 57, 53], roll: 0.8 },
  { x: 1, y: 132, leanX: 2, leanY: 2, body: [60, 62, 70], flight: [229, 57, 53], roll: 0.3 },
];
export const FIELDS = ['T20', 'T20', '20'];
export const TOTAL = 140;

/** Close and well below the board, or nobody can tell whether a picture is taken from above or below. */
const PHONES: { side: 'left' | 'right'; cam: CameraSetup }[] = [
  { side: 'left', cam: { width: 540, height: 1080, focal: 900, position: [-330, -420, 400] } },
  { side: 'right', cam: { width: 540, height: 1080, focal: 900, position: [330, -420, 400] } },
];

function outline(h: Homography, { width, height }: CameraSetup): string {
  const at = (r: number, deg: number) => {
    const b = polarToBoard(r, deg);
    const p = project(h, b.x, b.y);
    return `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
  };
  const rings = [RADII.outerBull, RADII.trebleInner, RADII.trebleOuter, RADII.doubleInner, RADII.doubleOuter]
    .map((r) => `M${Array.from({ length: 72 }, (_, i) => at(r, i * 5)).join('L')}Z`);
  const tips = DARTS.map((d) => project(h, d.x, d.y));
  return `<svg viewBox="0 0 ${width} ${height}"><path d="${rings.join('')}" fill="none" stroke="${MARK}" stroke-width="2.5" opacity=".85"/>
    ${tips.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="15" fill="none" stroke="#fff" stroke-width="4"/>`).join('')}</svg>`;
}

function phone({ side, cam }: (typeof PHONES)[number]): string {
  const scene = new Scene(cam);
  return `<div class="phone ${side}"><div class="screen"><img src="${pngUrl(scene.render(DARTS, { noise: 1 }))}">${outline(scene.homography, cam)}</div></div>`;
}

/** Board coordinates in mm, y down, as SVG has it. */
function board(): string {
  const ring = (ri: number, ro: number, colours: [string, string]) =>
    ringSectors(0, 0, ri, ro).map((d, i) => `<path d="${d}" fill="${colours[i % 2] ?? ''}" stroke="#a9a9a9" stroke-width=".9"/>`).join('');
  const numbers = SEGMENTS.map((n, i) => {
    const [x, y] = svgPoint(0, 0, 196, i * 18).split(' ');
    return `<text x="${x}" y="${y}" dy="9">${n}</text>`;
  }).join('');
  return `<circle r="262" fill="#0c0d0f"/><circle r="262" fill="none" stroke="#2b3036" stroke-width="3"/>
    <circle r="${RADII.board}" fill="#141414"/>
    ${ring(RADII.doubleInner, RADII.doubleOuter, [RED, GREEN])}${ring(RADII.trebleOuter, RADII.doubleInner, ['#1b1b1b', '#efe3c8'])}
    ${ring(RADII.trebleInner, RADII.trebleOuter, [RED, GREEN])}${ring(RADII.outerBull, RADII.trebleInner, ['#1b1b1b', '#efe3c8'])}
    <circle r="${RADII.outerBull}" fill="${GREEN}" stroke="#a9a9a9"/><circle r="${RADII.innerBull}" fill="${RED}" stroke="#a9a9a9"/>
    <g font-family="Fira Sans" font-size="27" font-weight="600" fill="#e8e8e8" text-anchor="middle">${numbers}</g>`;
}

/** A dart seen from the oche, a bit from above: its flight comes towards the viewer. */
function dart({ x, y }: DartPose, i: number): string {
  const [dx, dy] = [[-34, 66], [40, 60], [6, 58]][i] ?? [0, 60];
  const turn = (Math.atan2(-dx, dy) * 180) / Math.PI;
  const length = Math.hypot(dx, dy) / 70;
  const body = `<path d="M-1 0h2l.6 14h-3.2z" fill="#c9ccd1"/>
    <rect x="-3.6" y="13" width="7.2" height="27" rx="2.4" fill="url(#barrel)"/>
    <path d="M-3.6 19h7.2M-3.6 23h7.2M-3.6 27h7.2M-3.6 31h7.2" stroke="#24272b" stroke-width="1"/>
    <rect x="-1.9" y="39" width="3.8" height="17" fill="#1d1f22"/>
    <path d="M0 50L15 60L17 82L0 88L-17 82L-15 60Z" fill="#e53935"/><path d="M0 50L15 60L17 82L0 88Z" fill="#b71c1c"/>
    <path d="M0 50V88" stroke="#ff8a80" stroke-width="1.6"/>`;
  return `<g transform="translate(${x} ${-y})">
    <g transform="translate(5 5) rotate(${turn - 9}) scale(${length})" opacity=".38" filter="url(#soft)"><path d="M-1 0L-3 40L-15 60L-17 84H17L15 60L3 40L1 0Z"/></g>
    <g transform="rotate(${turn}) scale(${length})">${body}</g></g>`;
}

const tripod = (x: number, y: number) => `<g stroke="#4b545f" stroke-linecap="round" fill="none">
  <path d="M${x} ${y}V${y + 90}" stroke-width="20"/><path d="M${x} ${y + 80}L${x - 78} ${y + 330}M${x} ${y + 80}L${x + 78} ${y + 330}M${x} ${y + 80}V${y + 350}" stroke-width="13"/></g>
  <circle cx="${x}" cy="${y + 82}" r="17" fill="#6b7683"/>`;

/** 1080 × 1460 px. `score` shows what was counted, between the phones. */
export function setupArt(score: boolean): string {
  /** What a phone at this point sees: everything out to the numbers. */
  const beam = (x: number, y: number, id: string) => {
    const [cx, cy, r] = [540, 400, 300];
    const away = Math.atan2(y - cy, x - cx);
    const half = Math.acos(r / Math.hypot(x - cx, y - cy));
    const edge = (w: number) => `${(cx + r * Math.cos(w)).toFixed(1)} ${(cy + r * Math.sin(w)).toFixed(1)}`;
    return `<path d="M${x} ${y}L${edge(away - half)}A${r} ${r} 0 1 0 ${edge(away + half)}Z" fill="url(#${id})"/>`;
  };
  return `<div class="art">
  <svg viewBox="0 0 1080 1460">
    <defs>
      <linearGradient id="barrel"><stop offset="0" stop-color="#4a4e55"/><stop offset=".45" stop-color="#d5d8dd"/><stop offset="1" stop-color="#3c4046"/></linearGradient>
      <filter id="soft"><feGaussianBlur stdDeviation="2.2"/></filter>
      <filter id="drop" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="14" stdDeviation="16" flood-opacity=".6"/></filter>
      <linearGradient id="left" x1="0" y1="1" x2=".7" y2="0"><stop offset="0" stop-color="#81c784" stop-opacity=".6"/><stop offset=".4" stop-color="#81c784" stop-opacity=".13"/><stop offset="1" stop-color="#81c784" stop-opacity=".03"/></linearGradient>
      <linearGradient id="right" x1="1" y1="1" x2=".3" y2="0"><stop offset="0" stop-color="#81c784" stop-opacity=".6"/><stop offset=".4" stop-color="#81c784" stop-opacity=".13"/><stop offset="1" stop-color="#81c784" stop-opacity=".03"/></linearGradient>
    </defs>
    <g transform="translate(540 400) scale(1.45)"><g filter="url(#drop)">${board()}</g></g>
    ${beam(222, 740, 'left')}${beam(858, 800, 'right')}
    <g transform="translate(540 400) scale(1.45)">${DARTS.map(dart).join('')}</g>
    ${tripod(205, 1110)}${tripod(875, 1170)}
  </svg>
  ${PHONES.map(phone).join('')}
  ${score ? `<div class="score"><div>${FIELDS.map((f) => `<span>${f}</span>`).join('')}</div><b>${TOTAL}</b></div>` : ''}
</div>`;
}

export const ART_STYLE = `
  .art { position: relative; width: 1080px; height: 1460px; font-family: "Fira Sans", sans-serif; }
  .art > svg { position: absolute; inset: 0; width: 100%; height: 100%; }
  .phone { position: absolute; width: 270px; height: 540px; padding: 11px; border-radius: 42px; background: #06070a;
    border: 3px solid #59616c; box-shadow: 0 26px 60px rgb(0 0 0 / 65%); }
  /* Their backs, where the cameras are, point at the board: inwards and up. */
  .phone.left { left: 66px; top: 700px; transform: perspective(1300px) rotateZ(5deg) rotateY(-28deg) rotateX(-14deg); }
  .phone.right { left: 720px; top: 760px; transform: perspective(1300px) rotateZ(-5deg) rotateY(28deg) rotateX(-14deg); }
  .screen { position: relative; height: 100%; overflow: hidden; border-radius: 31px; }
  .screen > * { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .score { position: absolute; left: 380px; top: 905px; width: 320px; text-align: center; color: #fff; }
  .score span { display: inline-block; margin: 0 5px; padding: 8px 16px; border: 2px solid #4caf50; border-radius: 14px; background: #1f3a24; font-size: 32px; font-weight: 600; }
  .score b { display: block; margin-top: 4px; font-size: 150px; line-height: 1.1; font-weight: 800; letter-spacing: -4px; }`;
