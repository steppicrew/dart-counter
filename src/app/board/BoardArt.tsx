import { ringSectors } from '../../board/drawing.ts';
import { RADII, SEGMENTS } from '../../board/geometry.ts';
import { svgPoint } from '../../board/drawing.ts';

/** Drawn radius in mm: the scoring area plus the number ring. Taps beyond 170 mm are misses. */
export const VIEW_RADIUS = 200;
const NUMBER_RADIUS = 186;

const RINGS: { ri: number; ro: number; colors: [string, string] }[] = [
  { ri: RADII.outerBull, ro: RADII.trebleInner, colors: ['board-black', 'board-cream'] },
  { ri: RADII.trebleInner, ro: RADII.trebleOuter, colors: ['board-red', 'board-green'] },
  { ri: RADII.trebleOuter, ro: RADII.doubleInner, colors: ['board-black', 'board-cream'] },
  { ri: RADII.doubleInner, ro: RADII.doubleOuter, colors: ['board-red', 'board-green'] },
];

/** The static board, centred on (0, 0) in mm, SVG y down. Class names carry the colours. */
export function BoardArt() {
  return (
    <g className="board-art">
      <circle r={VIEW_RADIUS} className="board-surround" />
      {RINGS.map(({ ri, ro, colors }) =>
        ringSectors(0, 0, ri, ro).map((d, i) => <path key={`${ri}-${i}`} d={d} className={colors[i % 2]} />),
      )}
      <circle r={RADII.outerBull} className="board-green" />
      <circle r={RADII.innerBull} className="board-red" />
      {SEGMENTS.map((n, i) => {
        const [x = 0, y = 0] = svgPoint(0, 0, NUMBER_RADIUS, i * 18).split(' ').map(Number);
        return (
          <text key={n} x={x} y={y} className="board-number" textAnchor="middle" dominantBaseline="central">
            {n}
          </text>
        );
      })}
    </g>
  );
}
