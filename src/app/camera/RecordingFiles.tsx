import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { downloadFile, shareFile, type Recording, type ShareResult } from './recorder.ts';

const PARTS = ['video', 'log'] as const;

/**
 * Shares the two files of a recording one by one. They stay until the user lets go of
 * them, because even a share that seemed to work may not have arrived.
 */
export function RecordingFiles({ recording, onDone }: { recording: Recording; onDone: () => void }) {
  const { t } = useTranslation();
  const [results, setResults] = useState<Partial<Record<(typeof PARTS)[number], ShareResult>>>({});
  const [asked, setAsked] = useState(false);
  const allShared = PARTS.every((part) => results[part] === 'shared');
  const failed = PARTS.filter((part) => results[part] === 'failed');

  return (
    <>
      {PARTS.map((part) => (
        <button
          key={part}
          type="button"
          className={results[part] === 'shared' ? undefined : 'primary'}
          onClick={() => void shareFile(recording[part]).then((result) => {
            setAsked(false);
            // Closing the share sheet the second time doesn't undo the first.
            setResults((r) => (result === 'cancelled' ? r : { ...r, [part]: result }));
          })}
        >
          {t(results[part] === 'shared' ? `camera.recording.${part}Again` : `camera.recording.${part}`)}
        </button>
      ))}
      {failed.map((part) => (
        <button key={part} type="button" onClick={() => { downloadFile(recording[part]); }}>
          {t(`camera.recording.${part}Download`)}
        </button>
      ))}
      <button type="button" onClick={() => { if (allShared || asked) onDone(); else setAsked(true); }}>
        {t(allShared ? 'camera.recording.done' : asked ? 'camera.recording.discardSure' : 'camera.recording.discard')}
      </button>
      {failed.length > 0 && <p className="camera-error" role="alert">{t('camera.recording.failed')}</p>}
    </>
  );
}
