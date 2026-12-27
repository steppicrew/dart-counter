import { useRef, useState, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { scoreAt } from '../../board/geometry.ts';
import { formatDart } from '../format.ts';
import type { ThrownDart } from '../../game/x01.ts';
import { BoardArt, VIEW_RADIUS } from './BoardArt.tsx';
import './Board.scss';

export interface Marker {
  key: string;
  xMm: number;
  yMm: number;
  selected: boolean;
}

interface Aim {
  xMm: number;
  yMm: number;
  clientX: number;
  clientY: number;
}

/** Half-width of the area shown in the loupe, in mm: 1/4 of the board → about 4× zoom. */
const LOUPE_RADIUS_MM = 25;

/**
 * Tap where the dart landed. While the finger is down a loupe shows the spot magnified
 * above it, with the field name; the dart counts where the finger lifts. On a phone
 * the treble ring is only about 7 px wide, so a plain tap is not precise enough.
 */
export function Board({ markers, disabled, locked = false, onDart }: {
  markers: Marker[];
  disabled: boolean;
  /** Only shows the darts: it looks as usual, but touching it does nothing. */
  locked?: boolean;
  onDart: (d: ThrownDart) => void;
}) {
  const { t } = useTranslation();
  const svgRef = useRef<SVGSVGElement>(null);
  const [aim, setAim] = useState<Aim | null>(null);

  const toBoard = (e: PointerEvent): Aim | null => {
    const ctm = svgRef.current?.getScreenCTM();
    if (!ctm) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { xMm: p.x, yMm: -p.y, clientX: e.clientX, clientY: e.clientY };
  };

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (disabled || locked || !e.isPrimary) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setAim(toBoard(e));
  };
  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (aim && e.isPrimary) setAim(toBoard(e));
  };
  const onPointerUp = (e: PointerEvent<SVGSVGElement>) => {
    if (!aim || !e.isPrimary) return;
    const at = toBoard(e) ?? aim;
    setAim(null);
    const { segment, multiplier } = scoreAt(at.xMm, at.yMm);
    onDart({ segment, multiplier, xMm: round(at.xMm), yMm: round(at.yMm) });
  };

  const aimHit = aim && scoreAt(aim.xMm, aim.yMm);

  return (
    <div className="board">
      <svg
        ref={svgRef}
        viewBox={`${-VIEW_RADIUS} ${-VIEW_RADIUS} ${2 * VIEW_RADIUS} ${2 * VIEW_RADIUS}`}
        role="img"
        aria-label={t('play.board')}
        className={disabled ? 'board-svg is-disabled' : 'board-svg'}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          setAim(null);
        }}
      >
        <BoardArt />
        <Markers markers={markers} radius={4} />
      </svg>

      {aim && aimHit && (
        <div className="loupe" style={loupePosition(aim)} aria-hidden="true">
          <svg
            viewBox={`${aim.xMm - LOUPE_RADIUS_MM} ${-aim.yMm - LOUPE_RADIUS_MM} ${2 * LOUPE_RADIUS_MM} ${2 * LOUPE_RADIUS_MM}`}
          >
            <BoardArt />
            <Markers markers={markers} radius={1.2} />
            <g className="loupe-crosshair">
              <line x1={aim.xMm - 4} y1={-aim.yMm} x2={aim.xMm + 4} y2={-aim.yMm} />
              <line x1={aim.xMm} y1={-aim.yMm - 4} x2={aim.xMm} y2={-aim.yMm + 4} />
            </g>
          </svg>
          <span className="loupe-label">{formatDart(aimHit, t)}</span>
        </div>
      )}
    </div>
  );
}

function Markers({ markers, radius }: { markers: Marker[]; radius: number }) {
  return (
    <g className="board-markers">
      {markers.map((m) => (
        <circle key={m.key} cx={m.xMm} cy={-m.yMm} r={radius} className={m.selected ? 'is-selected' : undefined} />
      ))}
    </g>
  );
}

const LOUPE_SIZE_PX = 128;
const LOUPE_OFFSET_PX = 96;

/** Above the finger, or below it near the top of the screen; never off the sides. */
function loupePosition(aim: Aim) {
  const above = aim.clientY - LOUPE_OFFSET_PX - LOUPE_SIZE_PX / 2 > 8;
  const top = above ? aim.clientY - LOUPE_OFFSET_PX - LOUPE_SIZE_PX : aim.clientY + LOUPE_OFFSET_PX;
  const left = Math.min(Math.max(aim.clientX - LOUPE_SIZE_PX / 2, 8), window.innerWidth - LOUPE_SIZE_PX - 8);
  return { top, left, width: LOUPE_SIZE_PX, height: LOUPE_SIZE_PX };
}

const round = (mm: number) => Math.round(mm * 10) / 10;
