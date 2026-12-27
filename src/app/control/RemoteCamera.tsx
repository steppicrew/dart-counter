import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { fromStandard, type BoardKind } from '../../board/electronic.ts';
import type { CameraControl, CameraView, CameraZoom } from '../../protocol/control.ts';
import type { CameraState } from '../../protocol/messages.ts';
import { HANDLE_POINTS } from '../../vision/calibration.ts';
import { fitHomography, MIN_VIEW_ANGLE_DEG, project, viewAngleDeg, type Homography, type Point } from '../../vision/homography.ts';
import type { Marker } from '../board/Board.tsx';
import { BoardOutline } from '../camera/BoardOutline.tsx';
import { Handles } from '../camera/Handles.tsx';
import { nearestHandle } from '../camera/nearestHandle.ts';
import './control.scss';

/** A camera as other devices see it. Number 0 is the master camera's own. */
export interface ControlledCamera {
  n: number;
  name: string;
  state: CameraState | 'lost';
}

const LOOK_MS = 1000;
/** The zoom slider sends its value once it rests. */
const ZOOM_MS = 400;
/** A finger this close to a point takes it, in screen pixels. */
const GRAB_PX = 44;
const KINDS: BoardKind[] = ['steel', 'electronic'];

/** What a camera sees, and everything needed to look after it without touching it. */
export function RemoteCamera({ camera: { state }, view, markers, onControl }: {
  camera: ControlledCamera;
  view: CameraView | undefined;
  markers: Marker[];
  onControl: (c: CameraControl) => void;
}) {
  const { t } = useTranslation();
  /** The points while somebody moves them. */
  const [draft, setDraft] = useState<Point[] | null>(null);
  /** All of the picture instead of the part with the board. */
  const [whole, setWhole] = useState(false);
  const drag = useRef<{ index: number; dx: number; dy: number } | null>(null);
  const onControlRef = useRef(onControl);
  useEffect(() => {
    onControlRef.current = onControl;
  }, [onControl]);

  const running = state !== 'off' && state !== 'lost';
  useEffect(() => {
    if (!running) return;
    const look = () => {
      if (document.visibilityState === 'visible') onControlRef.current({ do: 'look' });
    };
    look();
    const timer = window.setInterval(look, LOOK_MS);
    return () => { window.clearInterval(timer); };
  }, [running]);

  const handles = draft ?? view?.handles ?? [];
  const homography = view ? fitHomography(HANDLE_POINTS, handles) : null;
  const tooFlat = homography !== null && viewAngleDeg(homography) < MIN_VIEW_ANGLE_DEG;

  // The camera's own points, not those being dragged: the picture must not move under the finger.
  const found = view && !whole && state !== 'align' ? fitHomography(HANDLE_POINTS, view.handles) : null;
  const box = view && (found ? around(found) : { x: 0, y: 0, width: view.width, height: view.height });
  const viewBox = box && `${box.x} ${box.y} ${box.width} ${box.height}`;
  /** Points and darts keep their size on the screen. */
  const unit = box ? Math.max(box.width, box.height) / 100 : 1;

  const toPicture = (e: PointerEvent<SVGSVGElement>): (Point & { perPixel: number }) | null => {
    const ctm = e.currentTarget.getScreenCTM();
    if (!ctm) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y, perPixel: 1 / ctm.a };
  };
  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    const at = draft && e.isPrimary ? toPicture(e) : null;
    const index = at && nearestHandle(handles, at, GRAB_PX * at.perPixel);
    const handle = index === null ? undefined : handles[index];
    if (!at || index === null || !handle) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    // The point keeps its distance from the finger, so it stays visible.
    drag.current = { index, dx: handle.x - at.x, dy: handle.y - at.y };
  };
  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const at = drag.current && e.isPrimary ? toPicture(e) : null;
    const moving = drag.current;
    if (!at || !moving || !draft || !view) return;
    const moved = { x: Math.min(view.width, Math.max(0, at.x + moving.dx)), y: Math.min(view.height, Math.max(0, at.y + moving.dy)) };
    setDraft(draft.map((h, i) => (i === moving.index ? moved : h)));
  };
  const onPointerEnd = () => { drag.current = null; };

  if (!running) {
    return (
      <div className="remote-camera">
        <p role="status">{t(`link.state.${state}`)}</p>
        {state === 'off' && <button type="button" className="primary" onClick={() => { onControl({ do: 'on' }); }}>{t('control.on')}</button>}
      </div>
    );
  }

  return (
    <div className="remote-camera">
      <p className={`camera-status is-${state}`} role="status">{t(`link.state.${state}`)}</p>
      {view && box ? (
        <div className="remote-picture" style={{ aspectRatio: `${box.width} / ${box.height}`, '--shape': box.width / box.height } as React.CSSProperties}>
          <svg viewBox={viewBox} role="img" aria-label={t('control.picture')}>
            <image href={`data:image/jpeg;base64,${view.image}`} width={view.width} height={view.height} />
          </svg>
          <BoardOutline
            homography={homography}
            width={view.width}
            height={view.height}
            viewBox={viewBox}
            style={{ '--view-scale': 1, touchAction: draft ? 'none' : 'auto' } as React.CSSProperties}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
          >
            {draft ? (
              <Handles points={draft} unit={unit} />
            ) : (
              homography && markers.map((m) => {
                const board = fromStandard(view.kind, m.xMm, m.yMm);
                const p = project(homography, board.x, board.y);
                return <circle key={m.key} className="remote-dart" cx={p.x} cy={p.y} r={unit} />;
              })
            )}
          </BoardOutline>
        </div>
      ) : (
        <p>{t('control.waiting')}</p>
      )}
      {tooFlat && <p className="align-warning">{t('camera.align.tooFlat')}</p>}

      {draft && view ? (
        <>
          <p className="turn-hint">{t('control.dragHint')}</p>
          <div className="camera-buttons">
            <button type="button" onClick={() => { setDraft(null); }}>{t('play.cancel')}</button>
            <button type="button" className="primary" onClick={() => { onControl({ do: 'place', handles: draft, kind: view.kind }); setDraft(null); }}>
              {t('control.use')}
            </button>
          </div>
        </>
      ) : (
        view && (
          <>
            {state === 'align' && (
              <button type="button" className="primary" onClick={() => { onControl({ do: 'place', handles: view.handles, kind: view.kind }); }}>
                {t('control.start')}
              </button>
            )}
            <div className="camera-buttons">
              <button type="button" onClick={() => { onControl({ do: 'find' }); }}>{t('control.find')}</button>
              <button type="button" onClick={() => { setDraft(view.handles); }}>{t('control.adjust')}</button>
              {state !== 'align' && <button type="button" aria-pressed={whole} onClick={() => { setWhole(!whole); }}>{t('camera.align.whole')}</button>}
              {state === 'blocked' && <button type="button" onClick={() => { onControl({ do: 'empty' }); }}>{t('camera.boardEmpty')}</button>}
              <button type="button" onClick={() => { onControl({ do: 'off' }); }}>{t('camera.stop')}</button>
            </div>
            <div className="choice-row">
              {KINDS.map((k) => (
                <button key={k} type="button" className="kind" aria-pressed={k === view.kind} onClick={() => { if (k !== view.kind) onControl({ do: 'find', kind: k }); }}>
                  {t(`camera.align.kind.${k}`)}
                </button>
              ))}
            </div>
            {view.zoom && <ZoomSlider zoom={view.zoom} onZoom={(value) => { onControl({ do: 'zoom', value }); }} />}
          </>
        )
      )}
    </div>
  );
}

/** The part of the picture with the board and its flights. */
function around(h: Homography) {
  const points = Array.from({ length: 12 }, (_, i) => project(h, 250 * Math.cos((i * Math.PI) / 6), 250 * Math.sin((i * Math.PI) / 6)));
  const [xs, ys] = [points.map((p) => p.x), points.map((p) => p.y)];
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, width: Math.max(1, Math.max(...xs) - x), height: Math.max(1, Math.max(...ys) - y) };
}

function ZoomSlider({ zoom, onZoom }: { zoom: CameraZoom; onZoom: (value: number) => void }) {
  const { t } = useTranslation();
  /** Set while the camera hasn't taken it over yet. */
  const [wanted, setWanted] = useState<number | null>(null);
  const timer = useRef(0);
  useEffect(() => () => { window.clearTimeout(timer.current); }, []);
  const value = wanted ?? zoom.value;
  return (
    <label className="align-row">
      <span>{t('camera.align.zoom')}</span>
      <input
        type="range"
        min={zoom.min}
        max={zoom.max}
        step={zoom.step}
        value={value}
        onChange={(e) => {
          const next = Number(e.target.value);
          setWanted(next);
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => {
            onZoom(next);
            // By then a new picture has told what the camera made of it.
            timer.current = window.setTimeout(() => { setWanted(null); }, 2 * LOOK_MS);
          }, ZOOM_MS);
        }}
      />
      <span>{value.toFixed(1)}×</span>
    </label>
  );
}
