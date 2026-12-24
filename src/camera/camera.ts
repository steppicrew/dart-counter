// Camera access and frame grabbing. The only place that touches getUserMedia.

export type CameraError = 'unsupported' | 'denied' | 'notFound' | 'failed';

/** Opens the rear camera at up to 1080p. Rejects with a CameraError. */
export async function openCamera(): Promise<MediaStream> {
  // Missing on insecure origins (plain http) and in some in-app browsers.
  if (!('mediaDevices' in navigator)) throw new CameraFailure('unsupported');
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    });
  } catch (e) {
    const name = e instanceof DOMException ? e.name : '';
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
