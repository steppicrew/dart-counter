import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { hasName, toggleName } from '../game/history.ts';
import { useHistoryStore } from './historyStore.ts';

/** People who played before: one tap puts them into the next game, another takes them out. */
export function SavedPlayers({ players, max, onChange }: { players: string[]; max: number; onChange: (players: string[]) => void }) {
  const { t } = useTranslation();
  const saved = useHistoryStore((s) => s.players);
  const forget = useHistoryStore((s) => s.forgetPlayer);
  const [editing, setEditing] = useState(false);

  if (saved.length === 0) return <p className="setup-hint">{t('setup.savedHint')}</p>;
  const full = players.length >= max && players.every((p) => p.trim());
  return (
    <div className="setup-saved">
      <div className="setup-saved-header">
        <span>{t(editing ? 'setup.savedForget' : 'setup.saved')}</span>
        <button type="button" onClick={() => { setEditing(!editing); }}>{t(editing ? 'setup.savedDone' : 'setup.savedEdit')}</button>
      </div>
      <div className="choice-row">
        {saved.map((name) => {
          const playing = hasName(players, name);
          return editing ? (
            <button key={name} type="button" className="player-chip" aria-label={t('setup.removePlayer', { name })} onClick={() => { forget(name); }}>
              {name} ✕
            </button>
          ) : (
            <button
              key={name}
              type="button"
              className="player-chip"
              aria-pressed={playing}
              disabled={full && !playing}
              onClick={() => { onChange(toggleName(players, name, max)); }}
            >
              {name}
            </button>
          );
        })}
      </div>
    </div>
  );
}
