import { clsx } from 'clsx';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import type { BoardKind } from '../../board/electronic.ts';
import { CameraFailure, FrameGrabber, keepAwake, openCamera, setZoom, watchSmall, zoomRange, type CameraError } from '../../camera/camera.ts';
import { loadCalibration, saveCalibration } from '../../storage/calibration.ts';
import type { CameraControl, CameraView } from '../../protocol/control.ts';
import type { CameraEvent, CameraState } from '../../protocol/messages.ts';
import type { DetectorStatus } from '../../vision/detector.ts';
import { HANDLE_POINTS } from '../../vision/calibration.ts';
import { fitHomography, project, viewAngleDeg, type Homography, type Point } from '../../vision/homography.ts';
import { MissWatch, SMALL_SIDE } from '../../vision/missWatch.ts';
import type { FromWorker, ToWorker } from '../../vision/worker.ts';
import { MAX_RECORDING_MS, Recorder, type Recording } from './recorder.ts';
import { RecordingFiles } from './RecordingFiles.tsx';
import { AlignOverlay } from './AlignOverlay.tsx';
import { BoardOutline } from './BoardOutline.tsx';
import { settle, type Aligned } from './settle.ts';
import { photograph } from './photograph.ts';
import { WHOLE_PICTURE, type View } from './view.ts';
import './CameraPanel.scss';

/** About 8 pictures per second: enough to see when the board is still. */
const FRAME_INTERVAL_MS = 120;
/** The board may be this much higher than the free part of the screen. */
const MAX_BEHIND = 1.35;

type Phase =
  | { name: 'off'; error?: CameraError }
  | { name: 'opening' }
  | { name: 'align' }
  | { name: 'watch'; homography: Homography; kind: BoardKind; width: number; height: number };

/**
 * The phone's own camera as a scorer: open it, align the board, then report every
 * dart, miss and takeout through `onEvent`.
 */
export function CameraPanel({ waiting, clears, autoStart = false, tools = null, small = false, listen, onView, onEvent, onState, onLog }: {
  waiting: boolean;
  /** Goes up when the host counted a takeout. */
  clears: number;
  /** Where to put the buttons that are rarely needed, while there is room for them. */
  tools?: HTMLElement | null;
  /** Only a thumbnail, while something else needs the room. */
  small?: boolean;
  /** Open the camera at once; only after the user allowed it. */
  autoStart?: boolean;
  /** Subscribes to what another device wants this camera to do. */
  listen: (onControl: (c: CameraControl) => void) => () => void;
  /** The answer to `look`. */
  onView: (v: CameraView) => void;
  onEvent: (e: CameraEvent) => void;
  onState: (s: CameraState) => void;
  /** Something worth a line in the log, see `storage/diary.ts`. */
  onLog: (what: string, data: object) => void;
}) {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [phase, setPhase] = useState<Phase>({ name: 'off' });
  const [status, setStatus] = useState<DetectorStatus>('moving');
  /** Enlarged part of the picture while aligning. */
  const [view, setView] = useState<View>(WHOLE_PICTURE);
  const [bar, setBar] = useState<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const sideRef = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage>({ width: 0, height: 0, top: 0, bottom: 0 });
  /** What the detector saw last, and where the board is now. */
  const [reading, setReading] = useState<Pick<FromWorker, 'motion' | 'changedMm2' | 'homography'> | null>(null);
  const recorderRef = useRef<Recorder | null>(null);
  const [recording, setRecording] = useState<'off' | 'on' | Recording>('off');
  const workerRef = useRef<Worker | null>(null);
  /** The points while aligning. */
  const handlesRef = useRef<{ handles: Point[]; kind: BoardKind } | null>(null);
  const onHandles = useCallback((handles: Point[], kind: BoardKind) => {
    handlesRef.current = { handles, kind };
  }, []);
  /** Goes up to look for the board afresh, only for one `kind` if somebody said which. */
  const [search, setSearch] = useState<{ n: number; kind: BoardKind | null }>({ n: 0, kind: null });
  const onEventRef = useRef(onEvent);
  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);
  const onLogRef = useRef(onLog);
  useEffect(() => {
    onLogRef.current = onLog;
  }, [onLog]);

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

    const { homography, kind, width, height } = watching;
    onLogRef.current('aligned', { kind, width, height, angle: viewAngleDeg(homography), homography });
    let logged = '';
    let sentAt = 0;

    const misses = new MissWatch(homography, width);
    const stopWatching = watchSmall(video, SMALL_SIDE, (small) => { misses.look(small, performance.now()); });
    const touched = () => { misses.touched(performance.now()); };
    window.addEventListener('pointerdown', touched);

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
        sentAt = performance.now();
        post({ type: 'frame', data, width: image.width, height: image.height, tMs: performance.now() }, [data]);
      }, FRAME_INTERVAL_MS);
    };
    worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      setStatus(data.status);
      setReading(data);
      recorderRef.current?.log(data);
      // The same finding again and again is worth one line.
      if (data.seen && data.seen !== logged) {
        logged = data.seen;
        const { seen, status, changedMm2, motion } = data;
        if (seen !== 'same') onLogRef.current('saw', { seen, status, changedMm2, motion, tookMs: performance.now() - sentAt, ...(data.events.length > 0 && { homography: data.homography }) });
      }
      for (const event of data.events) onEventRef.current(event);
      if (misses.judge(data, sentAt)) onEventRef.current({ type: 'miss' });
      next();
    };
    worker.onerror = () => {
      setStream(null);
      setPhase({ name: 'off', error: 'failed' });
    };
    next();
    return () => {
      window.clearTimeout(timer);
      stopWatching();
      window.removeEventListener('pointerdown', touched);
      worker.terminate();
      workerRef.current = null;
    };
  }, [watching]);

  useEffect(() => {
    if (clears > 0) workerRef.current?.postMessage({ type: 'cleared' } satisfies ToWorker);
  }, [clears]);

  // The phone may hang where nobody looks at it.
  const lost = state === 'noBoard';
  useEffect(() => {
    if (lost && 'vibrate' in navigator) navigator.vibrate([200, 100, 200]);
  }, [lost]);

  // Leaving while the permission prompt is open must not leave the camera running.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const homography = reading?.homography ?? watching?.homography;
  const find = (kind: BoardKind | null = null) => {
    handlesRef.current = null;
    setSearch(({ n }) => ({ n: n + 1, kind }));
    setPhase({ name: 'align' });
  };
  const watch = ({ handles, ...aligned }: Aligned) => {
    const { width, height, kind } = aligned;
    const camera = stream?.getVideoTracks()[0]?.getSettings().deviceId;
    const zoom = stream && zoomRange(stream)?.value;
    void saveCalibration({ width, height, handles, kind, ...(camera && { camera }), ...(typeof zoom === 'number' && { zoom }) });
    setStatus('moving');
    setReading(null);
    setPhase({ name: 'watch', ...aligned });
  };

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
      find();
    } catch (e) {
      setStream(null);
      setPhase({ name: 'off', error: e instanceof CameraFailure ? e.reason : 'failed' });
    }
  };
  const close = () => {
    setStream(null);
    setPhase({ name: 'off' });
  };

  const onControl = async (c: CameraControl) => {
    const video = videoRef.current;
    if (c.do === 'on') {
      if (phase.name === 'off') await open();
      return;
    }
    if (c.do === 'off') {
      close();
      return;
    }
    if (c.do === 'empty') {
      workerRef.current?.postMessage({ type: 'reset' } satisfies ToWorker);
      return;
    }
    if (!stream || !video?.videoWidth) return;
    if (c.do === 'look') {
      const now = homography && watching ? { handles: HANDLE_POINTS.map((p) => project(homography, p.x, p.y)), kind: watching.kind } : handlesRef.current;
      const image = now && photograph(video);
      if (image) onView({ ...now, width: video.videoWidth, height: video.videoHeight, zoom: zoomRange(stream), image });
    } else if (c.do === 'find') find(c.kind);
    else if (c.do === 'zoom') {
      await setZoom(stream, c.value);
      find(watching?.kind);
    } else {
      const image = new FrameGrabber().grab(video);
      const placed = fitHomography(HANDLE_POINTS, c.handles);
      if (image && placed) watch(settle(image, placed, c.kind) ?? { homography: placed, handles: c.handles, kind: c.kind, width: image.width, height: image.height });
    }
  };
  const onControlRef = useRef(onControl);
  useEffect(() => {
    onControlRef.current = onControl;
  });
  useEffect(() => listen((c) => void onControlRef.current(c)), [listen]);

  const stopRecording = async () => {
    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (recorder) setRecording(await recorder.stop());
  };
  const stopRecordingRef = useRef(stopRecording);
  useEffect(() => {
    stopRecordingRef.current = stopRecording;
  });
  useEffect(() => {
    if (recording !== 'on') return;
    const timer = setTimeout(() => void stopRecordingRef.current(), MAX_RECORDING_MS);
    return () => { clearTimeout(timer); };
  }, [recording]);
  // Leaving the alignment ends a recording, because its log ends too.
  useEffect(() => () => void stopRecordingRef.current(), [phase.name]);

  useEffect(() => {
    const [element, section, side] = [stageRef.current, sectionRef.current, sideRef.current];
    if (!element || !section) return;
    const observer = new ResizeObserver(() => {
      const all = element.getBoundingClientRect();
      // The picture may lie behind the whole screen; nothing covers it between the section's top and the buttons.
      const top = Math.max(0, section.getBoundingClientRect().top - all.top);
      const end = side && !small ? side.getBoundingClientRect().top : all.bottom;
      setStage({ width: all.width, height: all.height, top, bottom: Math.max(0, all.bottom - end) });
    });
    for (const e of [element, section, side]) if (e) observer.observe(e);
    return () => { observer.disconnect(); };
  }, [phase.name, small]);

  const autoStarted = useRef(false);
  useEffect(() => {
    if (!autoStart || autoStarted.current) return;
    autoStarted.current = true;
    void open();
  });

  // While watching, the board fills the panel; what is around it doesn't matter.
  const shown = phase.name === 'align' ? view : watching && homography ? boardView(homography, watching, stage) : WHOLE_PICTURE;
  const zoomed = {
    transform: `translate(${shown.x}px, ${shown.y}px) scale(${shown.scale})`,
    '--view-scale': shown.scale,
  } as CSSProperties;
  const message = status === 'blocked' || status === 'noBoard' ? status : waiting ? 'takeout' : status;

  // Also after the camera was turned off, so that the recording isn't lost.
  const recordingFiles = typeof recording === 'object' && (
    <RecordingFiles recording={recording} onDone={() => { setRecording('off'); }} />
  );

  return (
    <section ref={sectionRef} className={clsx('camera', `is-${phase.name}`, small && 'is-small')}>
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
          {recordingFiles && <div className="camera-buttons">{recordingFiles}</div>}
        </>
      )}

      <div ref={stageRef} className="camera-stage" hidden={!stream}>
        <div className="camera-view">
          <video ref={videoRef} muted playsInline autoPlay style={zoomed} />
          {watching && homography && <BoardOutline homography={homography} width={watching.width} height={watching.height} style={zoomed} />}
          {phase.name === 'align' && stream && (
            <AlignOverlay
              // A different camera is a different picture: start over.
              key={`${stream.id} ${search.n}`}
              only={search.kind}
              onHandles={onHandles}
              stream={stream}
              videoRef={videoRef}
              bar={bar}
              view={view}
              style={zoomed}
              onView={setView}
              onCamera={(id) => void open(id)}
              onCancel={close}
              onDone={watch}
            />
          )}
        </div>
        {phase.name === 'align' && <div ref={setBar} className="align-bar" />}
      </div>

      {watching && (
        <div ref={sideRef} className="camera-side">
          <p className={`camera-status is-${message}`} role={message === 'noBoard' ? 'alert' : 'status'}>
            {t(`camera.status.${message}`)}
          </p>
          <div className="camera-buttons">
            {status === 'blocked' && (
              <button type="button" onClick={() => workerRef.current?.postMessage({ type: 'reset' } satisfies ToWorker)}>
                {t('camera.boardEmpty')}
              </button>
            )}
            {/* Always in reach, so that a recording isn't forgotten. */}
            {recording === 'on' && (
              <button type="button" className="is-recording" onClick={() => void stopRecording()}>{t('camera.stopRecording')}</button>
            )}
            {recordingFiles}
          </div>
        </div>
      )}
      {watching && tools && createPortal(
        <>
          <div className="camera-buttons">
            <button type="button" onClick={() => { find(); }}>{t('camera.realign')}</button>
            <button type="button" onClick={close}>{t('camera.stop')}</button>
            {recording === 'off' && Recorder.supported && stream && (
              <button type="button" onClick={() => {
                try {
                  recorderRef.current = new Recorder(stream, watching);
                  setRecording('on');
                } catch {
                  // The browser can't record this camera.
                }
              }}>
                {t('camera.record')}
              </button>
            )}
          </div>
          {reading && (
            <p className="camera-reading">
              {t('camera.reading', { motion: (reading.motion * 100).toFixed(1), area: (reading.changedMm2 / 100).toFixed(1) })}
            </p>
          )}
        </>,
        tools,
      )}
    </section>
  );
}

/** The picture's place on the screen, and how much of its top and bottom lies behind something else. */
interface Stage {
  width: number;
  height: number;
  top: number;
  bottom: number;
}

/**
 * The part of the picture around the board, with room for flights, in the middle of what
 * is not covered. It may reach a bit behind the rest, which is see-through.
 */
function boardView(h: Homography, picture: { width: number; height: number }, stage: Stage): View {
  const fit = Math.min(stage.width / picture.width, stage.height / picture.height);
  if (!fit) return WHOLE_PICTURE;
  const points = Array.from({ length: 12 }, (_, i) => project(h, 235 * Math.cos((i * Math.PI) / 6), 235 * Math.sin((i * Math.PI) / 6)));
  const xs = points.map((p) => p.x * fit + (stage.width - picture.width * fit) / 2);
  const ys = points.map((p) => p.y * fit + (stage.height - picture.height * fit) / 2);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const free = Math.max(0, stage.height - stage.top - stage.bottom);
  const scale = Math.min(8, stage.width / (right - left), Math.min(stage.height, Math.max(free * MAX_BEHIND, 200)) / (bottom - top));
  const middle = stage.top + free / 2;
  return { scale, x: stage.width / 2 - ((left + right) / 2) * scale, y: middle - ((top + bottom) / 2) * scale };
}
