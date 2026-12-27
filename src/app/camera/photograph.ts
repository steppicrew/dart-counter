/** Longer side of a picture for another device: sharp enough to see the wires, small enough to send. */
const SIDE = 960;
const QUALITY = 0.6;

/** The camera's picture as base64 JPEG. */
export function photograph(video: HTMLVideoElement): string | null {
  const scale = Math.min(1, SIDE / Math.max(video.videoWidth, video.videoHeight, 1));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx || !canvas.width || !canvas.height) return null;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', QUALITY).split(',')[1] ?? null;
}
