import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { FrameGrabber } from '../../camera/camera.ts';
import { loadCalibration, saveCalibration } from '../../storage/calibration.ts';
import { HANDLE_POINTS, refineHomography } from '../../vision/calibration.ts';
import { fromFourPoints, project, type Homography, type Point } from '../../vision/homography.ts';
import { BoardOutline } from './BoardOutline.tsx';

/** The two numbers on either side of each handle's wire, in HANDLE_POINTS order. */
const HANDLE_LABELS = ['20|1', '6|10', '3|19', '11|14'];

const LOUPE_PX = 120;
/** Picture pixels shown across the loupe. */
const LOUPE_SOURCE = 90;

interface Picture {
  width: number;
  height: number;
}

/**
 * The user drags four handles to the outer edge of the double ring; then the board's
 * colours pull the outline exactly into place.
 */
export function AlignOverlay({ videoRef, onDone, onCancel }: {
  videoRef: RefObject<HTMLVideoElement | null>;
  onDone: (h: Homography, width: number, height: number) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [picture, setPicture] = useState<Picture | null>(null);
  const [handles, setHandles] = useState<Point[]>([]);
  const [dragging, setDragging] = useState<{ index: number; dx: number; dy: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const loupeRef = useRef<HTMLCanvasElement>(null);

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
      setPicture({ width, height });
      setHandles(saved?.width === width && saved.height === height ? saved.handles : defaultHandles(width, height));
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
  }, [videoRef]);

  const active = dragging ? handles[dragging.index] : undefined;
  useEffect(() => {
    const video = videoRef.current;
    const ctx = loupeRef.current?.getContext('2d');
    if (!active || !video || !ctx) return;
    const size = ctx.canvas.width;
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(video, active.x - LOUPE_SOURCE / 2, active.y - LOUPE_SOURCE / 2, LOUPE_SOURCE, LOUPE_SOURCE, 0, 0, size, size);
    ctx.strokeStyle = '#ffd600';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(size / 2, size * 0.35);
    ctx.lineTo(size / 2, size * 0.65);
    ctx.moveTo(size * 0.35, size / 2);
    ctx.lineTo(size * 0.65, size / 2);
    ctx.stroke();
  }, [active, videoRef]);

  if (!picture) return null;
  const { width, height } = picture;
  const homography = fromFourPoints(HANDLE_POINTS, handles);
  // Handles keep their size on screen, roughly, whatever the camera's resolution.
  const unit = Math.max(width, height) / 100;

  const toPicture = (e: PointerEvent<SVGElement>): Point | null => {
    const svg = e.currentTarget.ownerSVGElement;
    const ctm = svg?.getScreenCTM();
    if (!ctm) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  };

  const finish = () => {
    const video = videoRef.current;
    const image = video && new FrameGrabber().grab(video);
    const refined = homography && image && refineHomography(image, homography);
    if (!refined) {
      setFailed(true);
      return;
    }
    const exact = HANDLE_POINTS.map((p) => project(refined.h, p.x, p.y));
    void saveCalibration({ width, height, handles: exact });
    onDone(refined.h, width, height);
  };

  return (
    <>
      <BoardOutline homography={homography} width={width} height={height}>
        {handles.map((p, i) => (
          <g
            key={HANDLE_LABELS[i]}
            className="align-handle"
            data-handle={i}
            transform={`translate(${p.x} ${p.y})`}
            onPointerDown={(e) => {
              const at = toPicture(e);
              if (!at) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              setFailed(false);
              // Grabbing beside the centre must not make the handle jump.
              setDragging({ index: i, dx: p.x - at.x, dy: p.y - at.y });
            }}
            onPointerMove={(e) => {
              const at = dragging?.index === i ? toPicture(e) : null;
              if (!at || !dragging) return;
              const moved = {
                x: Math.min(width, Math.max(0, at.x + dragging.dx)),
                y: Math.min(height, Math.max(0, at.y + dragging.dy)),
              };
              setHandles(handles.map((h, j) => (j === i ? moved : h)));
            }}
            onPointerUp={() => { setDragging(null); }}
            onPointerCancel={() => { setDragging(null); }}
          >
            <circle r={unit * 5} className="align-touch" />
            <circle r={unit * 1.2} />
            <text {...labelOffset(i, unit)} fontSize={unit * 3} textAnchor="middle" dominantBaseline="central">
              {HANDLE_LABELS[i]}
            </text>
          </g>
        ))}
      </BoardOutline>
      <canvas ref={loupeRef} className="align-loupe" width={LOUPE_PX * 2} height={LOUPE_PX * 2} hidden={!dragging} />
      <div className="align-bar">
        <p role={failed ? 'alert' : undefined} className={failed ? 'camera-error' : undefined}>
          {failed ? t('camera.align.failed') : t('camera.align.hint')}
        </p>
        <div className="camera-buttons">
          <button type="button" onClick={onCancel}>{t('play.cancel')}</button>
          <button type="button" className="primary" disabled={!homography} onClick={finish}>
            {t('camera.align.done')}
          </button>
        </div>
      </div>
    </>
  );
}

function defaultHandles(width: number, height: number): Point[] {
  const scale = (Math.min(width, height) * 0.36) / 170;
  return HANDLE_POINTS.map((p) => ({ x: width / 2 + p.x * scale, y: height / 2 - p.y * scale }));
}

/** Labels sit outside the board: above, right, below, left. */
function labelOffset(i: number, unit: number): { x: number; y: number } {
  const p = HANDLE_POINTS[i] ?? { x: 0, y: 0 };
  return { x: (p.x / 170) * unit * 5, y: (-p.y / 170) * unit * 4 };
}
