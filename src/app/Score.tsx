import { clsx } from 'clsx';
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { isX01, type GameState } from '../game/games.ts';
import { CLOCK_TARGETS, CRICKET_NUMBERS, MARKS_TO_CLOSE, targetOf, type MiniState } from '../game/minigames.ts';
import { correctableTurn, DARTS_PER_TURN, threeDartAverage, type Dart, type ThrownDart } from '../game/x01.ts';
import { formatAverage, formatDart, formatTarget } from './format.ts';
import './Score.scss';

// What all devices with a score show alike.

/** Who is throwing, and how they stand: large, over the camera's picture. */
export function CurrentPlayer({ game }: { game: GameState }) {
  return (
    <p className="current-player">
      <span className="scoreboard-name">{game.players[game.current]?.name}</span>
      <Standing game={game} player={game.current} />
    </p>
  );
}

/** All players: a list, or `compact` side by side at the bottom of the camera's picture. */
export function Scoreboard({ game, compact = false, history = false }: { game: GameState; compact?: boolean; history?: boolean }) {
  return (
    <ol className={clsx('scoreboard', compact && 'is-compact')} style={{ '--players': game.players.length } as CSSProperties}>
      {game.players.map((p, i) => {
        const isCurrent = i === game.current && game.winner === null;
        return (
          <li key={i} className={clsx('scoreboard-row', isCurrent && 'is-current')} aria-current={isCurrent || undefined}>
            <span className="scoreboard-name">{p.name}</span>
            <Standing game={game} player={i} />
            {history && <Turns game={game} player={i} />}
          </li>
        );
      })}
    </ol>
  );
}

const RECENT_TURNS = 6;

/** What a player's last turns scored, the newest first. */
function Turns({ game, player }: { game: GameState; player: number }) {
  const { t } = useTranslation();
  // Marks and targets say more than points there.
  if (!isX01(game) && (game.config.game === 'cricket' || game.config.game === 'clock')) return null;
  const done = game.turns.filter((turn, i) => turn.player === player && (i < game.turns.length - 1 || game.dartsInTurn === 0));
  return (
    <span className="scoreboard-turns" role="img" aria-label={t('play.lastTurns', { points: done.slice(-RECENT_TURNS).map((turn) => turn.scored).join(', ') })}>
      {done.slice(-RECENT_TURNS).reverse().map((turn) => <span key={turn.firstDart} className={clsx(turn.bust && 'is-bust')}>{turn.scored}</span>)}
    </span>
  );
}

/** The right-hand side of a player's row: the number that matters, and a detail beside it. */
function Standing({ game, player }: { game: GameState; player: number }) {
  const { t, i18n } = useTranslation();
  let detail = '';
  let value: string | number;
  if (isX01(game)) {
    const p = game.players[player];
    if (!p) return null;
    detail = t('play.average', { avg: formatAverage(threeDartAverage(p, game.config.startScore), i18n.language) });
    value = p.remaining;
  } else {
    const p = game.players[player];
    if (!p) return null;
    value = p.score;
    if (game.config.game === 'clock') {
      detail = t('play.targetsDone', { done: p.score, all: CLOCK_TARGETS });
      value = p.score === CLOCK_TARGETS ? '✓' : formatTarget(targetOf(game, player) ?? 0, t);
    } else if (game.config.game === 'highscore') {
      detail = t('play.average', { avg: formatAverage(p.dartsThrown === 0 ? null : (p.score / p.dartsThrown) * DARTS_PER_TURN, i18n.language) });
    }
    if (game.config.game === 'cricket') {
      return (
        <>
          <Marks marks={p.marks} />
          <span className="scoreboard-remaining">{value}</span>
        </>
      );
    }
  }
  return (
    <>
      {detail && <span className="scoreboard-avg">{detail}</span>}
      <span className="scoreboard-remaining">{value}</span>
    </>
  );
}

/** Cricket: each number with a dot per hit, green once it is closed. */
function Marks({ marks }: { marks: readonly number[] }) {
  const { t } = useTranslation();
  return (
    <span className="marks">
      {CRICKET_NUMBERS.map((segment, i) => {
        const hits = marks[i] ?? 0;
        const number = segment === 25 ? 'B' : segment;
        return (
          <span
            key={segment}
            role="img"
            className={clsx('marks-number', hits === MARKS_TO_CLOSE && 'is-closed')}
            aria-label={t('play.marks', { number: formatTarget(segment, t), marks: hits })}
          >
            {number}
            <span className="marks-dots">
              {Array.from({ length: MARKS_TO_CLOSE }, (_, n) => <span key={n} className={clsx(n < hits && 'is-hit')} />)}
            </span>
          </span>
        );
      })}
    </span>
  );
}

/** What to throw at now, and how far the game is. */
function Goal({ game }: { game: MiniState }) {
  const { t } = useTranslation();
  const target = targetOf(game);
  const names = game.tied.map((i) => game.players[i]?.name).join(', ');
  const progress = names ? t('play.tieBreak', { names }) : game.rounds !== null && t('play.round', { n: game.round, all: game.rounds });
  if (game.winner !== null || (!progress && target === null)) return null;
  return (
    <p className="turn-goal">
      {progress && <span>{progress}</span>}
      {target !== null && <strong>{t('play.target', { target: formatTarget(target, t) })}</strong>}
    </p>
  );
}

export function TurnView({ game, darts, checkout, correcting, onSelect, canMiss, disabled = false }: {
  game: GameState;
  darts: readonly ThrownDart[];
  checkout: Dart[] | null;
  correcting: number | null;
  onSelect: (index: number | null) => void;
  /** Cameras are waiting for the next dart, which may miss the board. */
  canMiss: boolean;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const turn = correctableTurn(game);
  const turnDarts = turn ? darts.slice(turn.firstDart, turn.firstDart + turn.darts.length) : [];
  const won = isX01(game) ? 'play.checkout' : game.config.game === 'shanghai' ? 'play.shanghai' : 'play.done';
  /** The score counts targets, not points. */
  const hits = game.config.game === 'clock';
  const turnPlayer = game.players[turn?.player ?? game.current];
  const current = game.players[game.current];
  return (
    <section className="turn" aria-live="polite">
      {!isX01(game) && <Goal game={game} />}
      <div className="turn-header">
        <span>{turnPlayer?.name}</span>
        {turn?.bust && <strong className="turn-bust">{t('play.bust')}</strong>}
        {turn?.checkout && <strong className="turn-checkout">{t(won)}</strong>}
        {turn && !turn.bust && !turn.checkout && <span>{hits ? t('play.turnHits', { count: turn.scored }) : t('play.turnScore', { points: turn.scored })}</span>}
      </div>
      <div className="turn-darts">
        {Array.from({ length: DARTS_PER_TURN }, (_, i) => {
          const dart = turnDarts[i];
          const index = (turn?.firstDart ?? 0) + i;
          return dart ? (
            <button
              key={i}
              type="button"
              className={clsx('turn-dart', correcting === index && 'is-selected')}
              aria-label={`${formatDart(dart, t)}, ${t('play.correctDart', { n: i + 1 })}`}
              aria-pressed={correcting === index}
              disabled={disabled}
              onClick={() => {
                onSelect(correcting === index ? null : index);
              }}
            >
              {formatDart(dart, t)}
              {dart.unsure && ' ?'}
            </button>
          ) : (
            <span key={i} className="turn-dart is-empty" />
          );
        })}
      </div>
      {correcting === null && turnDarts.some((d) => d.unsure) && <p className="turn-hint">{t('play.unsureHint')}</p>}
      <p className="turn-hint">
        {correcting !== null
          ? t('play.correctHint', { n: correcting - (turn?.firstDart ?? 0) + 1 })
          : checkout
            ? t('play.checkoutRoute', { name: current?.name ?? '', route: checkout.map((d) => formatDart(d, t)).join(' ') })
            : game.dartsInTurn === 0 && game.winner === null && current
              ? t('play.upNext', { name: current.name })
              : canMiss && game.winner === null
                ? t('play.missHint')
                : ''}
      </p>
    </section>
  );
}
