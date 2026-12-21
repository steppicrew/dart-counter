import { useRegisterSW } from 'virtual:pwa-register/react';
import './UpdateBanner.scss';

/** Shown when a new version is cached. Reloading is the user's call, never automatic. */
export function UpdateBanner() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  if (!needRefresh) return null;

  return (
    <div className="update-banner" role="status">
      <span>A new version is ready.</span>
      <button type="button" onClick={() => void updateServiceWorker(true)}>
        Reload
      </button>
      <button type="button" onClick={() => {
          setNeedRefresh(false);
        }}>
        Later
      </button>
    </div>
  );
}
