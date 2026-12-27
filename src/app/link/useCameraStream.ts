import { useCallback, useEffect, useRef, useState } from 'react';
import { CameraFailure, borrowCamera, type CameraError } from '../../camera/camera.ts';

/** A camera stream that ends with the component. */
export function useCameraStream() {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<CameraError | null>(null);
  const mounted = useRef(true);
  const current = useRef<MediaStream | null>(null);

  const close = useCallback(() => {
    for (const track of current.current?.getTracks() ?? []) track.stop();
    current.current = null;
    setStream(null);
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      for (const track of current.current?.getTracks() ?? []) track.stop();
    };
  }, []);

  const open = useCallback(async (): Promise<boolean> => {
    setError(null);
    try {
      const opened = await borrowCamera();
      // Left while the permission prompt was open.
      if (!mounted.current) {
        for (const track of opened.getTracks()) track.stop();
        return false;
      }
      current.current = opened;
      setStream(opened);
      return true;
    } catch (e) {
      if (mounted.current) setError(e instanceof CameraFailure ? e.reason : 'failed');
      return false;
    }
  }, []);

  return { stream, error, open, close };
}
