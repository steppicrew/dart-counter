import { HANDLE_POINTS } from '../../vision/calibration.ts';
import type { Point } from '../../vision/homography.ts';

/** The two numbers on either side of each handle's wire, in HANDLE_POINTS order; then the bull. */
const HANDLE_LABELS = ['20|1', '6|10', '3|19', '11|14', ''];

/** The five points that mark the board. `unit` is their size in picture pixels. */
export function Handles({ points, unit }: { points: readonly Point[]; unit: number }) {
  return points.map((p, i) => (
    <g key={i} className="align-handle" data-handle={i} transform={`translate(${p.x} ${p.y})`}>
      <circle r={unit * 2.2} className="align-halo" />
      <circle r={unit * 2.2} />
      <path d={cross(unit)} />
      <text {...labelOffset(i, unit)} fontSize={unit * 3} textAnchor="middle" dominantBaseline="central">
        {HANDLE_LABELS[i]}
      </text>
    </g>
  ));
}

/** Four short lines that leave the exact spot free. */
function cross(unit: number): string {
  const [a, b] = [unit * 0.5, unit * 2.2];
  return `M${a} 0H${b}M${-a} 0H${-b}M0 ${a}V${b}M0 ${-a}V${-b}`;
}

/** Labels sit outside the board: above, right, below, left. */
function labelOffset(i: number, unit: number): Point {
  const p = HANDLE_POINTS[i] ?? { x: 0, y: 0 };
  return { x: (p.x / 170) * unit * 6, y: (-p.y / 170) * unit * 4.5 };
}
