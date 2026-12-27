import jsQR from 'jsqr';
import { useEffect, useRef } from 'react';
import type { Role } from '../../protocol/messages.ts';
import { roleIn, signalIn, type Signal } from '../../transport/signal.ts';

const SCAN_MS = 200;
/** Enough for our codes, and quick to search. */
const MAX_SIDE = 900;

/** Shows the camera picture and calls `onSignal` for every one of our codes it sees. An answer has no role. */
export function QrScanner({ stream, onSignal }: { stream: MediaStream; onSignal: (s: Signal, role: Role | null) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onSignalRef = useRef(onSignal);
  useEffect(() => {
    onSignalRef.current = onSignal;
  }, [onSignal]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = stream;
    video.play().catch(() => undefined);
    const canvas = document.createElement('canvas');
    // jsQR in the app for every phone: Safari has no BarcodeDetector.
    const timer = window.setInterval(() => {
      const scale = Math.min(1, MAX_SIDE / Math.max(video.videoWidth, video.videoHeight, 1));
      const width = Math.round(video.videoWidth * scale);
      const height = Math.round(video.videoHeight * scale);
      if (!width || !height) return;
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, width, height);
      const code = jsQR(ctx.getImageData(0, 0, width, height).data, width, height, { inversionAttempts: 'dontInvert' });
      const signal = code && signalIn(code.data);
      if (signal) onSignalRef.current(signal, roleIn(code.data));
    }, SCAN_MS);
    return () => {
      window.clearInterval(timer);
      video.srcObject = null;
    };
  }, [stream]);

  return <video ref={videoRef} className="qr-video" muted playsInline autoPlay />;
}
