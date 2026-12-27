import { clsx } from 'clsx';
import { useTranslation } from 'react-i18next';
import type { SharedCamera } from '../../protocol/messages.ts';
import './link.scss';

/** Which cameras are watching. Always there, so that a lost one can't go unnoticed. */
export function CameraBar({ cameras }: { cameras: readonly SharedCamera[] }) {
  const { t } = useTranslation();
  return (
    <ul className="camera-bar" aria-label={t('link.cameras')}>
      {cameras.map(({ name, state }) => (
        <li key={name} className={clsx('camera-bar-item', `is-${state}`)}>
          {name}
          {state !== 'ok' && <span>{t(state === 'lost' ? 'link.state.lost' : 'link.state.noBoard')}</span>}
        </li>
      ))}
    </ul>
  );
}
