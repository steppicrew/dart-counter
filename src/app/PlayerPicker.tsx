import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { hasName, toggleName } from '../game/history.ts';
import { useGameStore } from './gameStore.ts';
import { useHistoryStore } from './historyStore.ts';
import { usePlayerName } from './usePlayerName.ts';

const MAX_PLAYERS = 8;

/** Everybody who was ever entered, with a tick for those who play the next game. They throw in the order they were ticked. */
export function PlayerPicker({ canForget = false }: { canForget?: boolean }) {
  const { t } = useTranslation();
  const players = useGameStore((s) => s.setup.players);
  const saved = useHistoryStore((s) => s.players);
  const { savePlayers, forgetPlayer } = useHistoryStore.getState();
  const nameOf = usePlayerName();
  const [typed, setTyped] = useState('');
  const [editing, setEditing] = useState(false);

  const setPlayers = (next: string[]) => { useGameStore.getState().setSetup({ players: next }); };
  const toggle = (name: string) => { setPlayers(toggleName(players, name, MAX_PLAYERS)); };
  const full = players.length >= MAX_PLAYERS && players.every((p) => p.trim());
  // Typed into an older version, and never saved because no game was started.
  const names = [...saved, ...players.filter((p) => p.trim() && !hasName(saved, p))];

  const add = () => {
    const name = typed.trim();
    if (!name) return;
    savePlayers([name]);
    if (!hasName(players, name)) toggle(name);
    setTyped('');
  };

  if (editing && saved.length > 0) {
    return (
      <div className="picker">
        <p className="setup-hint">{t('setup.forgetHint')}</p>
        <ul className="picker-list">
          {saved.map((name) => (
            <li key={name} className="picker-row">
              <span className="picker-name">{name}</span>
              <button
                type="button"
                className="icon-button"
                aria-label={t('setup.removePlayer', { name })}
                onClick={() => {
                  forgetPlayer(name);
                  // Or the next game would save the name again.
                  if (hasName(players, name)) toggle(name);
                }}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => { setEditing(false); }}>{t('setup.forgetDone')}</button>
      </div>
    );
  }

  return (
    <div className="picker">
      <ul className="picker-list">
        {names.map((name) => {
          const at = players.findIndex((p) => hasName([p], name));
          return <Row key={name} name={name} at={at} disabled={full && at < 0} onToggle={() => { toggle(name); }} />;
        })}
        {players.map((name, i) => !name.trim() && (
          <Row key={i} name={nameOf(name, i)} at={i} disabled={players.length === 1} onToggle={() => { setPlayers(players.filter((_, j) => j !== i)); }} />
        ))}
      </ul>
      {full && <p className="setup-hint">{t('setup.full', { max: MAX_PLAYERS })}</p>}
      <form
        className="picker-add"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input
          value={typed}
          placeholder={t('setup.newPlayer')}
          aria-label={t('setup.newPlayer')}
          enterKeyHint="done"
          autoComplete="off"
          onChange={(e) => { setTyped(e.target.value); }}
        />
        <button type="submit" disabled={!typed.trim()}>{t('setup.addPlayer')}</button>
      </form>
      <div className="choice-row">
        {players.length < MAX_PLAYERS && (
          <button type="button" className="picker-minor" onClick={() => { setPlayers([...players, '']); }}>{t('setup.addGuest')}</button>
        )}
        {canForget && saved.length > 0 && (
          <button type="button" className="picker-minor" onClick={() => { setEditing(true); }}>{t('setup.forget')}</button>
        )}
      </div>
    </div>
  );
}

/** `at` is the place in the next game, or -1. */
function Row({ name, at, disabled, onToggle }: { name: string; at: number; disabled: boolean; onToggle: () => void }) {
  return (
    <li>
      <label className="picker-row">
        <input type="checkbox" checked={at >= 0} disabled={disabled} onChange={onToggle} />
        <span className="picker-name">{name}</span>
        {at >= 0 && <span className="picker-place" aria-hidden="true">{at + 1}</span>}
      </label>
    </li>
  );
}
