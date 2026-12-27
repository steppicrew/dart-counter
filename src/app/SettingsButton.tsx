import { useTranslation } from 'react-i18next';

/** The cogwheel: cameras, role and everything else that is rarely needed. */
export function SettingsButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <button type="button" className="icon-button settings-button" aria-haspopup="dialog" aria-label={t('play.settings')} onClick={onClick}>
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
        <circle cx="12" cy="12" r="5.5" fill="none" stroke="currentColor" strokeWidth="3.5" />
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="4" strokeDasharray="3.534 3.534" strokeDashoffset="1.767" />
      </svg>
    </button>
  );
}
