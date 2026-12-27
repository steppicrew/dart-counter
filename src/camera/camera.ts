// Camera access and frame grabbing. The only place that touches getUserMedia.

import { isNative } from '../native/platform.ts';
import { keepScreenOn } from '../native/screen.ts';

export type CameraError = 'unsupported' | 'denied' | 'deniedApp' | 'notFound' | 'failed';

/** Opens the given camera, or the rear one, at up to 1080p. Rejects with a CameraFailure. */
export async function openCamera(deviceId?: string): Promise<MediaStream> {
  const stream = await requestCamera(deviceId);
  running.push(...stream.getVideoTracks());
  return stream;
}

let running: MediaStreamTrack[] = [];

/**
 * For looking at something else for a moment, such as a QR code. If the app has a camera
 * open already, this shares it: on an iPhone, opening a second one would end the first.
 */
export async function borrowCamera(): Promise<MediaStream> {
  running = running.filter((track) => track.readyState === 'live');
  const track = running.at(-1);
  return track ? new MediaStream([track.clone()]) : openCamera();
}

async function requestCamera(deviceId?: string): Promise<MediaStream> {
  // Missing on insecure origins (plain http) and in some in-app browsers.
  if (!('mediaDevices' in navigator)) throw new CameraFailure('unsupported');
  const size = { width: { ideal: 1920 }, height: { ideal: 1080 } };
  const rear = { ...size, facingMode: { ideal: 'environment' } };
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: deviceId ? { ...size, deviceId: { exact: deviceId } } : rear,
    });
  } catch (e) {
    // OverconstrainedError is not a DOMException in every browser.
    const name = e instanceof Error || e instanceof DOMException ? e.name : '';
    // A remembered camera can be gone: browsers change the ids from time to time.
    if (deviceId && name !== 'NotAllowedError') return requestCamera();
    throw new CameraFailure(name === 'NotAllowedError' ? (isNative ? 'deniedApp' : 'denied') : name === 'NotFoundError' ? 'notFound' : 'failed');
  }
}

export class CameraFailure extends Error {
  readonly reason: CameraError;
  constructor(reason: CameraError) {
    super(reason);
    this.reason = reason;
  }
}

export interface CameraChoice {
  id: string;
  label: string;
}

/** The phone's cameras. Their names are only known while one of them is open. */
export async function listCameras(): Promise<CameraChoice[]> {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'videoinput' && d.deviceId).map((d) => ({ id: d.deviceId, label: d.label }));
  } catch {
    return [];
  }
}

export interface ZoomRange {
  min: number;
  max: number;
  step: number;
  value: number;
}

/** More magnification than this is only a crop. */
const MAX_ZOOM = 8;

/** The camera's own zoom, or null where the browser doesn't offer it. */
export function zoomRange(stream: MediaStream): ZoomRange | null {
  const [track] = stream.getVideoTracks();
  // Zoom is missing from TypeScript's DOM types, and getCapabilities from some browsers.
  if (!track || !('getCapabilities' in track)) return null;
  const { zoom } = track.getCapabilities() as { zoom?: { min?: number; max?: number; step?: number } };
  if (zoom?.min === undefined || zoom.max === undefined || zoom.max <= zoom.min) return null;
  const { zoom: value = zoom.min } = track.getSettings() as { zoom?: number };
  return { min: zoom.min, max: Math.max(value, Math.min(zoom.max, MAX_ZOOM)), step: zoom.step || 0.1, value };
}

export async function setZoom(stream: MediaStream, zoom: number): Promise<void> {
  try {
    await stream.getVideoTracks()[0]?.applyConstraints({ advanced: [{ zoom } as MediaTrackConstraintSet] });
  } catch {
    // Refused: the picture stays as it is, and so does the slider after the next look.
  }
}

/** Looks at the video as often as this at most: enough for a dart in flight, and cheap. */
const SMALL_INTERVAL_MS = 45;

/**
 * Calls `onFrame` with a small grey copy of the video's new frames, its longest side `side`
 * pixels, until the returned function is called.
 */
export function watchSmall(video: HTMLVideoElement, side: number, onFrame: (small: { data: Uint8Array; width: number; height: number }) => void): () => void {
  // Missing in some older browsers; they do without.
  if (!('requestVideoFrameCallback' in video)) return () => undefined;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let last = 0;
  let handle = 0;
  const next = () => {
    handle = video.requestVideoFrameCallback((now) => {
      next();
      const { videoWidth, videoHeight } = video;
      if (!ctx || !videoWidth || now - last < SMALL_INTERVAL_MS) return;
      last = now;
      const scale = side / Math.max(videoWidth, videoHeight);
      const width = Math.round(videoWidth * scale);
      const height = Math.round(videoHeight * scale);
      // Twice as large, then the mean of four pixels: a browser's own shrinking skips pixels, which looks like noise.
      if (canvas.width !== width * 2 || canvas.height !== height * 2) {
        canvas.width = width * 2;
        canvas.height = height * 2;
      }
      ctx.drawImage(video, 0, 0, width * 2, height * 2);
      const { data: rgba } = ctx.getImageData(0, 0, width * 2, height * 2);
      const data = new Uint8Array(width * height);
      const row = width * 8;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          // Green alone is close enough to brightness.
          const p = y * 2 * row + x * 8 + 1;
          data[y * width + x] = ((rgba[p] ?? 0) + (rgba[p + 4] ?? 0) + (rgba[p + row] ?? 0) + (rgba[p + row + 4] ?? 0)) >> 2;
        }
      }
      onFrame({ data, width, height });
    });
  };
  next();
  return () => { video.cancelVideoFrameCallback(handle); };
}

export class FrameGrabber {
  private readonly canvas = document.createElement('canvas');

  /** The current picture, or null while the video has none. */
  grab(video: HTMLVideoElement): ImageData | null {
    const { videoWidth: width, videoHeight: height } = video;
    if (!width || !height || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return null;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    const ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0);
    return ctx.getImageData(0, 0, width, height);
  }
}

/**
 * Keeps the screen on until the returned function is called. The lock is lost whenever
 * the page is hidden, so it is requested again on return.
 */
export function keepAwake(): () => void {
  if (isNative) return keepScreenOn();
  let lock: WakeLockSentinel | null = null;
  let done = false;
  const request = async () => {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    try {
      const got = await navigator.wakeLock.request('screen');
      if (done) await got.release();
      else lock = got;
    } catch {
      // Refused, for example in low-power mode. The camera still works while the screen is on.
    }
  };
  const onVisible = () => void request();
  document.addEventListener('visibilitychange', onVisible);
  void request();
  return () => {
    done = true;
    document.removeEventListener('visibilitychange', onVisible);
    void lock?.release();
  };
}
