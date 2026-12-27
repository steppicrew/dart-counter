import { clsx } from 'clsx';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

/** Asks once more, because what it ends can't be brought back. */
export function EndButton({ label, disabled = false, onEnd }: { label?: string; disabled?: boolean; onEnd: () => void }) {
  const { t } = useTranslation();
  const [sure, setSure] = useState(false);
  return (
    <button
      type="button"
      className={clsx(sure && 'danger')}
      disabled={disabled}
      onClick={() => {
        if (sure) onEnd();
        else setSure(true);
      }}
      onBlur={() => { setSure(false); }}
    >
      {sure ? t('play.confirmEnd') : (label ?? t('play.endGame'))}
    </button>
  );
}
