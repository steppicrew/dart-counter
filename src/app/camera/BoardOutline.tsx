import { polarToBoard, RADII, SEGMENTS } from '../../board/geometry.ts';
import { project, type Homography } from '../../vision/homography.ts';

const RINGS = [RADII.outerBull, RADII.trebleInner, RADII.trebleOuter, RADII.doubleInner, RADII.doubleOuter];

/** The board's wires drawn over the camera picture, where the alignment says they are. */
export function BoardOutline({ homography, width, height, children, ...svg }: {
  homography: Homography | null;
  width: number;
  height: number;
  children?: React.ReactNode;
} & Omit<React.SVGProps<SVGSVGElement>, 'width' | 'height'>) {
  const at = (r: number, deg: number) => {
    const b = polarToBoard(r, deg);
    const p = homography ? project(homography, b.x, b.y) : { x: 0, y: 0 };
    return `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
  };
  const rings = RINGS.map((r) => `M${Array.from({ length: 72 }, (_, i) => at(r, i * 5)).join('L')}Z`);
  const wires = SEGMENTS.map((_, i) => `M${at(RADII.outerBull, i * 18 + 9)}L${at(RADII.doubleOuter, i * 18 + 9)}`);
  return (
    <svg {...svg} className="board-outline" viewBox={svg.viewBox ?? `0 0 ${width} ${height}`}>
      {homography && <path d={[...rings, ...wires].join('')} />}
      {children}
    </svg>
  );
}
