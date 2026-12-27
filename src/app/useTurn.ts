import { useState } from 'react';
import { correctableTurn, type ThrownDart } from '../game/x01.ts';
import type { GameState } from '../game/games.ts';
import type { Marker } from './board/Board.tsx';

/** The darts of the last turn, and the one of them being corrected. */
export function useTurn(game: GameState, darts: readonly ThrownDart[]) {
  /** Index into the dart list. */
  const [selected, setCorrecting] = useState<number | null>(null);
  const turn = correctableTurn(game);
  // A camera may enter a dart, and so begin a new turn, while an older one is selected.
  const correcting = selected !== null && turn && selected >= turn.firstDart && selected < darts.length ? selected : null;
  const turnDarts = turn ? darts.slice(turn.firstDart, turn.firstDart + turn.darts.length) : [];
  const markers: Marker[] = turnDarts.flatMap((d, i) =>
    d.xMm !== undefined && d.yMm !== undefined
      ? [{ key: String(i), xMm: d.xMm, yMm: d.yMm, selected: turn?.firstDart !== undefined && turn.firstDart + i === correcting }]
      : [],
  );
  return { turnDarts, correcting, setCorrecting, markers };
}
