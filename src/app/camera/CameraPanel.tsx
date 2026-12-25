import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { BoardKind } from '../../board/electronic.ts';
import { CameraFailure, FrameGrabber, keepAwake, openCamera, setZoom, type CameraError } from '../../camera/camera.ts';
import { loadCalibration } from '../../storage/calibration.ts';
import type { CameraState } from '../../protocol/messages.ts';
import type { DetectorEvent, DetectorStatus } from '../../vision/detector.ts';
import type { Homography } from '../../vision/homography.ts';
import type { FromWorker, ToWorker } from '../../vision/worker.ts';
import { AlignOverlay } from './AlignOverlay.tsx';
import { BoardOutline } from './BoardOutline.tsx';
import { WHOLE_PICTURE, type View } from './view.ts';
import './CameraPanel.scss';

/** About 8 pictures per second: enough to see when the board is still. */
const FRAME_INTERVAL_MS = 120;

type Phase =
  | { name: 'off'; error?: CameraError }
  | { name: 'opening' }
  | { name: 'align' }
  | { name: 'watch'; homography: Homography; kind: BoardKind; width: number; height: number };

/**
 * The phone's own camera as a scorer: open it, align the board, then report every
 * dart and takeout through `onEvent`.
 */
export function CameraPanel({ waiting, autoStart = false, onEvent, onState }: {
  waiting: boolean;
  /** Open the camera at once; only after the user allowed it. */
  autoStart?: boolean;
  onEvent: (e: DetectorEvent) => void;
  onState: (s: CameraState) => void;
}) {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [phase, setPhase] = useState<Phase>({ name: 'off' });
  const [status, setStatus] = useState<DetectorStatus>('moving');
  /** Enlarged part of the picture while aligning. */
  const [view, setView] = useState<View>(WHOLE_PICTURE);
  const [bar, setBar] = useState<HTMLDivElement | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const onEventRef = useRef(onEvent);
  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  // One effect owns the stream: whatever ends it, the camera light goes out.
  useEffect(() => {
    const video = videoRef.current;
    if (!stream || !video) return;
    video.srcObject = stream;
    const play = () => {
      // iOS pauses the video when the app goes to the background.
      if (document.visibilityState === 'visible') video.play().catch(() => undefined);
    };
    play();
    document.addEventListener('visibilitychange', play);
    const ended = () => {
      setStream(null);
      setPhase({ name: 'off', error: 'failed' });
    };
    const tracks = stream.getTracks();
    for (const track of tracks) track.addEventListener('ended', ended);
    const letSleep = keepAwake();
    return () => {
      document.removeEventListener('visibilitychange', play);
      letSleep();
      for (const track of tracks) {
        track.removeEventListener('ended', ended);
        track.stop();
      }
      video.srcObject = null;
    };
  }, [stream]);

  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const update = () => {
      setVisible(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', update);
    return () => {
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  const state: CameraState =
    phase.name === 'align' ? 'align' : phase.name !== 'watch' ? 'off' : visible ? status : 'paused';
  useEffect(() => {
    onState(state);
  }, [onState, state]);
  // Also when the panel goes away.
  useEffect(() => () => { onState('off'); }, [onState]);

  const watching = phase.name === 'watch' ? phase : null;
  useEffect(() => {
    const video = videoRef.current;
    if (!watching || !video) return;
    const worker = new Worker(new URL('../../vision/worker.ts', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    const post = (msg: ToWorker, transfer: Transferable[] = []) => {
      worker.postMessage(msg, transfer);
    };
    post({ type: 'start', homography: watching.homography, kind: watching.kind });

    const grabber = new FrameGrabber();
    let timer = 0;
    const next = () => {
      timer = window.setTimeout(() => {
        if (video.videoWidth && (video.videoWidth !== watching.width || video.videoHeight !== watching.height)) {
          // The phone was turned: the alignment no longer fits the picture.
          setPhase({ name: 'align' });
          return;
        }
        const image = document.visibilityState === 'visible' && !video.paused ? grabber.grab(video) : null;
        if (!image) {
          next();
          return;
        }
        const data = image.data.buffer;
        post({ type: 'frame', data, width: image.width, height: image.height, tMs: performance.now() }, [data]);
      }, FRAME_INTERVAL_MS);
    };
    worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      setStatus(data.status);
      for (const event of data.events) onEventRef.current(event);
      next();
    };
    worker.onerror = () => {
      setStream(null);
      setPhase({ name: 'off', error: 'failed' });
    };
    next();
    return () => {
      window.clearTimeout(timer);
      worker.terminate();
      workerRef.current = null;
    };
  }, [watching]);

  // Leaving while the permission prompt is open must not leave the camera running.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const open = async (camera?: string) => {
    if (!camera) setPhase({ name: 'opening' });
    // iPhones can't have two cameras open at once.
    for (const track of stream?.getTracks() ?? []) track.stop();
    try {
      const saved = camera ? null : await loadCalibration();
      const opened = await openCamera(camera ?? saved?.camera);
      if (saved?.zoom !== undefined) await setZoom(opened, saved.zoom);
      if (!mounted.current) {
        for (const track of opened.getTracks()) track.stop();
        return;
      }
      setView(WHOLE_PICTURE);
      setStream(opened);
      setPhase({ name: 'align' });
    } catch (e) {
      setStream(null);
      setPhase({ name: 'off', error: e instanceof CameraFailure ? e.reason : 'failed' });
    }
  };
  const close = () => {
    setStream(null);
    setPhase({ name: 'off' });
  };

  const autoStarted = useRef(false);
  useEffect(() => {
    if (!autoStart || autoStarted.current) return;
    autoStarted.current = true;
    void open();
  });

  const zoomed =
    phase.name === 'align'
      ? ({ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`, '--view-scale': view.scale } as CSSProperties)
      : undefined;
  const message = status === 'blocked' ? 'blocked' : waiting ? 'takeout' : status;

  return (
    <section className={`camera is-${phase.name}`}>
      {(phase.name === 'off' || phase.name === 'opening') && (
        <>
          <button type="button" className="primary" disabled={phase.name === 'opening'} onClick={() => void open()}>
            {t('camera.start')}
          </button>
          {phase.name === 'off' && phase.error && (
            <p className="camera-error" role="alert">
              {t(`camera.error.${phase.error}`)}
            </p>
          )}
        </>
      )}

      <div className="camera-stage" hidden={!stream}>
        <div className="camera-view">
          <video ref={videoRef} muted playsInline autoPlay style={zoomed} />
          {watching && <BoardOutline homography={watching.homography} width={watching.width} height={watching.height} />}
          {phase.name === 'align' && stream && (
            <AlignOverlay
              // A different camera is a different picture: start over.
              key={stream.id}
              stream={stream}
              videoRef={videoRef}
              bar={bar}
              view={view}
              style={zoomed}
              onView={setView}
              onCamera={(id) => void open(id)}
              onCancel={close}
              onDone={(result) => {
                setStatus('moving');
                setPhase({ name: 'watch', ...result });
              }}
            />
          )}
        </div>
        {phase.name === 'align' && <div ref={setBar} className="align-bar" />}
      </div>

      {watching && (
        <div className="camera-side">
          <p className={`camera-status is-${message}`} role="status">
            {t(`camera.status.${message}`)}
          </p>
          <div className="camera-buttons">
            {status === 'blocked' && (
              <button type="button" onClick={() => workerRef.current?.postMessage({ type: 'reset' } satisfies ToWorker)}>
                {t('camera.boardEmpty')}
              </button>
            )}
            <button type="button" onClick={() => { setPhase({ name: 'align' }); }}>
              {t('camera.realign')}
            </button>
            <button type="button" onClick={close}>
              {t('camera.stop')}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
