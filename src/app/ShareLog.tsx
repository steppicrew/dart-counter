import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { diaryText } from '../storage/diary.ts';
import { downloadFile, shareFile } from './camera/recorder.ts';

function logFile(): File {
  const now = new Date().toISOString();
  const about = `Doublecheck log, shared ${now}, version of ${import.meta.env.VITE_BUILT_AT as string}, ${navigator.userAgent}\n`;
  return new File([about, diaryText()], `doublecheck-log-${now.slice(0, 19).replaceAll(':', '-')}.txt`, { type: 'text/plain' });
}

/** Passes on the log, for when something was counted wrongly. */
export function ShareLog() {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  return (
    <div className="share-log">
      <button type="button" onClick={() => void shareFile(logFile()).then((result) => { setFailed(result === 'failed'); })}>
        {t('camera.shareLog')}
      </button>
      {failed && (
        <button type="button" onClick={() => { downloadFile(logFile()); }}>{t('camera.recording.logDownload')}</button>
      )}
      <p className={failed ? 'camera-error' : 'turn-hint'}>{t(failed ? 'camera.recording.failed' : 'camera.shareLogHint')}</p>
    </div>
  );
}
