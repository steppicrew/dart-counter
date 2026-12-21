import { useTranslation } from 'react-i18next';
import { useRegisterSW } from 'virtual:pwa-register/react';
import './UpdateBanner.scss';

/** Shown when a new version is cached. Reloading is the user's call, never automatic. */
export function UpdateBanner() {
  const { t } = useTranslation();
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  if (!needRefresh) return null;

  return (
    <div className="update-banner" role="status">
      <span>{t('update.ready')}</span>
      <button type="button" onClick={() => void updateServiceWorker(true)}>
        {t('update.reload')}
      </button>
      <button type="button" onClick={() => {
          setNeedRefresh(false);
        }}>
        {t('update.later')}
      </button>
    </div>
  );
}
