import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import type { BoardKind } from '../../board/electronic.ts';
import { FrameGrabber, listCameras, setZoom, zoomRange, type CameraChoice } from '../../camera/camera.ts';
import { loadCalibration, saveCalibration } from '../../storage/calibration.ts';
import { HANDLE_POINTS, refineHomography } from '../../vision/calibration.ts';
import type { Found } from '../../vision/findBoard.ts';
import type { FindRequest } from '../../vision/findWorker.ts';
import { fitHomography, project, viewAngleDeg, type Homography, type Point } from '../../vision/homography.ts';
import { BoardOutline } from './BoardOutline.tsx';
import { WHOLE_PICTURE, type View } from './view.ts';

/** The two numbers on either side of each handle's wire, in HANDLE_POINTS order; then the bull. */
const HANDLE_LABELS = ['20|1', '6|10', '3|19', '11|14', ''];
const KINDS: BoardKind[] = ['steel', 'electronic'];

const LOUPE_PX = 120;
/** Picture pixels shown across the loupe. */
const LOUPE_SOURCE = 90;
/** A finger this close to a handle takes it, in screen pixels. */
const GRAB_PX = 36;
const MAX_SCALE = 8;
/** Pause before looking again whether the board is still where it was found. */
const FOLLOW_MS = 1000;
/** Below this, tests on synthetic frames lose darts. */
const MIN_VIEW_ANGLE_DEG = 30;

export interface Aligned {
  homography: Homography;
  kind: BoardKind;
  width: number;
  height: number;
}

type Gesture =
  | { type: 'drag'; pointer: number; index: number; dx: number; dy: number; before: Point[] }
  | { type: 'pan'; pointer: number; from: Point; view: View }
  | { type: 'pinch'; centre: Point; distance: number; view: View };

/**
 * The user drags five handles onto the board; then the board's edges pull the outline
 * exactly into place. Two fingers enlarge the picture, one moves it.
 */
export function AlignOverlay({ stream, videoRef, bar, view, style, onView, onCamera, onDone, onCancel }: {
  stream: MediaStream;
  videoRef: RefObject<HTMLVideoElement | null>;
  /** Where the controls go, below the picture. */
  bar: HTMLElement | null;
  view: View;
  style: CSSProperties | undefined;
  onView: (v: View) => void;
  onCamera: (id: string) => void;
  onDone: (a: Aligned) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [picture, setPicture] = useState<{ width: number; height: number } | null>(null);
  const [handles, setHandles] = useState<Point[]>([]);
  const [kind, setKind] = useState<BoardKind>('steel');
  const [chosenKind, setChosenKind] = useState<BoardKind | null>(null);
  const [active, setActive] = useState<number | null>(null);
  /** Whose points these are. Nobody placed the default ones, so they can't be trusted. */
  const [placed, setPlaced] = useState<'default' | 'saved' | 'found' | 'user'>('default');
  const [failed, setFailed] = useState(false);
  const [cameras, setCameras] = useState<CameraChoice[]>([]);
  const [zoom, setZoomState] = useState(() => zoomRange(stream));
  const loupeRef = useRef<HTMLCanvasElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture | null>(null);
  const camera = stream.getVideoTracks()[0]?.getSettings().deviceId;

  useEffect(() => {
    let stale = false;
    void listCameras().then((list) => {
      if (!stale) setCameras(list);
    });
    return () => {
      stale = true;
    };
  }, []);

  // Start from the last alignment when the picture has the same shape; it changes when the phone is turned.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let stale = false;
    const update = async () => {
      const { videoWidth: width, videoHeight: height } = video;
      if (!width || !height) return;
      const saved = await loadCalibration();
      if (stale || video.videoWidth !== width) return;
      const same = saved?.width === width && saved.height === height && (!saved.camera || saved.camera === camera);
      setPicture({ width, height });
      setHandles(same ? saved.handles : defaultHandles(width, height));
      setPlaced(same ? 'saved' : 'default');
      if (saved) setKind(saved.kind);
      // Some browsers know the zoom only once the picture runs.
      setZoomState(zoomRange(stream));
    };
    const onResize = () => void update();
    onResize();
    video.addEventListener('loadedmetadata', onResize);
    video.addEventListener('resize', onResize);
    return () => {
      stale = true;
      video.removeEventListener('loadedmetadata', onResize);
      video.removeEventListener('resize', onResize);
    };
  }, [videoRef, stream, camera]);

  const searching = picture !== null && (placed === 'default' || placed === 'saved');
  // Look for the board until the user takes over: the phone may still be moved after it was found.
  const following = picture !== null && placed !== 'user';
  useEffect(() => {
    const video = videoRef.current;
    if (!following || !video) return;
    const worker = new Worker(new URL('../../vision/findWorker.ts', import.meta.url), { type: 'module' });
    const grabber = new FrameGrabber();
    let timer = 0;
    const look = () => {
      const image = grabber.grab(video);
      if (!image) {
        timer = window.setTimeout(look, 300);
        return;
      }
      const data = image.data.buffer;
      worker.postMessage({ data, width: image.width, height: image.height, ...(chosenKind && { kind: chosenKind }) } satisfies FindRequest, [data]);
    };
    worker.onmessage = ({ data: found }: MessageEvent<Found | null>) => {
      if (found) {
        setHandles(HANDLE_POINTS.map((p) => project(found.h, p.x, p.y)));
        setKind(found.kind);
        setPlaced('found');
        setFailed(false);
      } else setPlaced((before) => (before === 'found' ? 'saved' : before));
      timer = window.setTimeout(look, found ? FOLLOW_MS : 500);
    };
    look();
    return () => {
      window.clearTimeout(timer);
      worker.terminate();
    };
  }, [following, videoRef, chosenKind]);

  const activePoint = active === null ? undefined : handles[active];
  useEffect(() => {
    const video = videoRef.current;
    const ctx = loupeRef.current?.getContext('2d');
    if (!activePoint || !video || !ctx) return;
    const size = ctx.canvas.width;
    const source = LOUPE_SOURCE / view.scale;
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(video, activePoint.x - source / 2, activePoint.y - source / 2, source, source, 0, 0, size, size);
    ctx.strokeStyle = '#ffd600';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(size / 2, size * 0.35);
    ctx.lineTo(size / 2, size * 0.65);
    ctx.moveTo(size * 0.35, size / 2);
    ctx.lineTo(size * 0.65, size / 2);
    ctx.stroke();
  }, [activePoint, videoRef, view.scale]);

  if (!picture) return null;
  const { width, height } = picture;
  const homography = fitHomography(HANDLE_POINTS, handles);
  // Handles keep their size on screen, roughly, whatever the camera's resolution.
  const unit = Math.max(width, height) / 100 / view.scale;

  /** Screen to picture. By hand, since getScreenCTM ignores CSS transforms in some Safari versions. */
  const toPicture = (svg: Element, p: Point): Point & { perPixel: number } => {
    const box = svg.getBoundingClientRect();
    const k = Math.min(box.width / width, box.height / height);
    return {
      x: (p.x - box.left - (box.width - width * k) / 2) / k,
      y: (p.y - box.top - (box.height - height * k) / 2) / k,
      perPixel: 1 / k,
    };
  };

  const moveView = (svg: Element, next: View) => {
    const area = svg.parentElement?.getBoundingClientRect();
    if (!area) return;
    const scale = Math.min(MAX_SCALE, Math.max(1, next.scale));
    // Never past the picture's edge, except to pull it out from under the bar.
    const clamp = (v: number, size: number, covered = 0) => Math.min(0, Math.max(size * (1 - scale) - covered, v));
    onView({ scale, x: clamp(next.x, area.width), y: clamp(next.y, area.height, bar?.offsetHeight) });
  };

  const twoFingers = () => {
    const [a, b] = [...pointers.current.values()];
    if (!a || !b) return null;
    return { centre: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
  };

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    const svg = e.currentTarget;
    svg.setPointerCapture(e.pointerId);
    const p = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, p);
    const two = twoFingers();
    if (two) {
      // The first finger may have started to drag a handle: put it back.
      if (gesture.current?.type === 'drag') setHandles(gesture.current.before);
      setActive(null);
      gesture.current = { type: 'pinch', ...two, view };
      return;
    }
    const at = toPicture(svg, p);
    const distances = handles.map((h) => Math.hypot(h.x - at.x, h.y - at.y));
    const index = distances.indexOf(Math.min(...distances));
    const handle = handles[index];
    if (handle && (distances[index] ?? Infinity) < GRAB_PX * at.perPixel) {
      setActive(index);
      setPlaced('user');
      // Grabbing beside the centre must not make the handle jump, and keeps it visible beside the finger.
      gesture.current = { type: 'drag', pointer: e.pointerId, index, dx: handle.x - at.x, dy: handle.y - at.y, before: handles };
    } else gesture.current = { type: 'pan', pointer: e.pointerId, from: p, view };
  };

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    const svg = e.currentTarget;
    const p = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, p);
    const g = gesture.current;
    if (g?.type === 'pinch') {
      const two = twoFingers();
      const area = svg.parentElement?.getBoundingClientRect();
      if (!two || !area) return;
      const scale = Math.min(MAX_SCALE, Math.max(1, (g.view.scale * two.distance) / g.distance));
      // What was between the fingers stays between them.
      const x = (g.centre.x - area.left - g.view.x) / g.view.scale;
      const y = (g.centre.y - area.top - g.view.y) / g.view.scale;
      moveView(svg, { scale, x: two.centre.x - area.left - x * scale, y: two.centre.y - area.top - y * scale });
    } else if (g?.type === 'pan' && g.pointer === e.pointerId) {
      moveView(svg, { scale: g.view.scale, x: g.view.x + p.x - g.from.x, y: g.view.y + p.y - g.from.y });
    } else if (g?.type === 'drag' && g.pointer === e.pointerId) {
      const at = toPicture(svg, p);
      const moved = { x: Math.min(width, Math.max(0, at.x + g.dx)), y: Math.min(height, Math.max(0, at.y + g.dy)) };
      setHandles(g.before.map((h, i) => (i === g.index ? moved : h)));
    }
  };

  const onPointerEnd = (e: PointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId);
    // After a pinch the remaining finger does nothing until it is lifted.
    gesture.current = null;
    setActive(null);
  };

  const changeZoom = (value: number) => {
    if (!zoom) return;
    // The picture grows from its centre, and the points go with it.
    const k = value / zoom.value;
    setHandles(handles.map((h) => ({ x: width / 2 + (h.x - width / 2) * k, y: height / 2 + (h.y - height / 2) * k })));
    setZoomState({ ...zoom, value });
    void setZoom(stream, value);
  };

  const accept = (h: Homography, points: Point[], kind: BoardKind) => {
    void saveCalibration({ width, height, handles: points, kind, ...(camera && { camera }), ...(zoom && { zoom: zoom.value }) });
    onDone({ homography: h, kind, width, height });
  };

  const finish = () => {
    const video = videoRef.current;
    const image = video && new FrameGrabber().grab(video);
    if (!homography || !image) return;
    for (const k of [kind, ...KINDS.filter((other) => other !== kind)]) {
      const refined = refineHomography(image, homography, k);
      if (refined) {
        accept(refined.h, HANDLE_POINTS.map((p) => project(refined.h, p.x, p.y)), k);
        return;
      }
    }
    // Points that somebody placed are good enough to start with.
    if (placed === 'default') setFailed(true);
    else accept(homography, handles, kind);
  };

  const tooFlat = homography !== null && viewAngleDeg(homography) < MIN_VIEW_ANGLE_DEG;

  return (
    <>
      <BoardOutline
        homography={homography}
        width={width}
        height={height}
        style={style}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        {handles.map((p, i) => (
          <g key={i} className="align-handle" data-handle={i} transform={`translate(${p.x} ${p.y})`}>
            <circle r={unit * 2.2} className="align-halo" />
            <circle r={unit * 2.2} />
            <path d={cross(unit)} />
            <text {...labelOffset(i, unit)} fontSize={unit * 3} textAnchor="middle" dominantBaseline="central">
              {HANDLE_LABELS[i]}
            </text>
          </g>
        ))}
      </BoardOutline>
      <canvas ref={loupeRef} className="align-loupe" width={LOUPE_PX * 2} height={LOUPE_PX * 2} hidden={active === null} />
      {/* Out of the way during a drag: it may cover a point. */}
      {active === null && (
        <div className="align-hints">
          <p role={failed ? 'alert' : undefined} className={failed ? 'camera-error' : undefined}>
            {t(`camera.align.${failed ? 'failed' : searching ? 'searching' : placed === 'found' ? 'found' : 'hint'}`)}
          </p>
          {tooFlat && <p className="align-warning">{t('camera.align.tooFlat')}</p>}
        </div>
      )}
      {(view.scale > 1 || view.y !== 0) && (
        <button type="button" className="align-whole" onClick={() => { onView(WHOLE_PICTURE); }}>
          {t('camera.align.whole')}
        </button>
      )}
      {bar &&
        createPortal(
          <>
            <div className="align-row">
              {KINDS.map((k) => (
                <button key={k} type="button" aria-pressed={k === kind} onClick={() => { setKind(k); setChosenKind(k); setFailed(false); }}>
                  {t(`camera.align.kind.${k}`)}
                </button>
              ))}
              {cameras.length > 1 && (
                <select aria-label={t('camera.align.camera')} value={camera ?? ''} onChange={(e) => { onCamera(e.target.value); }}>
                  {cameras.map((c, i) => (
                    <option key={c.id} value={c.id}>{c.label || `${t('camera.align.camera')} ${i + 1}`}</option>
                  ))}
                </select>
              )}
            </div>
            {zoom && (
              <label className="align-row">
                <span>{t('camera.align.zoom')}</span>
                <input type="range" min={zoom.min} max={zoom.max} step={zoom.step} value={zoom.value} onChange={(e) => { changeZoom(Number(e.target.value)); }} />
                <span>{zoom.value.toFixed(1)}×</span>
              </label>
            )}
            <div className="camera-buttons">
              <button type="button" onClick={onCancel}>{t('play.cancel')}</button>
              <button type="button" className="primary" disabled={!homography} onClick={finish}>
                {t('camera.align.done')}
              </button>
            </div>
          </>,
          bar,
        )}
    </>
  );
}

/** Four short lines that leave the exact spot free. */
function cross(unit: number): string {
  const [a, b] = [unit * 0.5, unit * 2.2];
  return `M${a} 0H${b}M${-a} 0H${-b}M0 ${a}V${b}M0 ${-a}V${-b}`;
}

function defaultHandles(width: number, height: number): Point[] {
  const scale = (Math.min(width, height) * 0.36) / 170;
  return HANDLE_POINTS.map((p) => ({ x: width / 2 + p.x * scale, y: height / 2 - p.y * scale }));
}

/** Labels sit outside the board: above, right, below, left. */
function labelOffset(i: number, unit: number): { x: number; y: number } {
  const p = HANDLE_POINTS[i] ?? { x: 0, y: 0 };
  return { x: (p.x / 170) * unit * 6, y: (-p.y / 170) * unit * 4.5 };
}
