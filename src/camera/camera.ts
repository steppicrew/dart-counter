// Camera access and frame grabbing. The only place that touches getUserMedia.

export type CameraError = 'unsupported' | 'denied' | 'notFound' | 'failed';

/** Opens the given camera, or the rear one, at up to 1080p. Rejects with a CameraFailure. */
export async function openCamera(deviceId?: string): Promise<MediaStream> {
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
    if (deviceId && name !== 'NotAllowedError') return openCamera();
    throw new CameraFailure(name === 'NotAllowedError' ? 'denied' : name === 'NotFoundError' ? 'notFound' : 'failed');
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
