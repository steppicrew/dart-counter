import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MAX_DEVICE_NAME } from '../../storage/device.ts';

/** What this device is called on the others. */
export function DeviceName({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const { t } = useTranslation();
  /** Null while nobody types. */
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="device-name">
      <span>{t('link.ownName')}</span>
      <input
        value={draft ?? name}
        maxLength={MAX_DEVICE_NAME}
        onChange={(e) => { setDraft(e.target.value); }}
        onBlur={() => {
          if (draft !== null) onRename(draft);
          setDraft(null);
        }}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      />
    </label>
  );
}
