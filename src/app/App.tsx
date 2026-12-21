import { useEffect } from 'react';
import { applyDevScreen } from './devNav.ts';
import { useGameStore } from './gameStore.ts';
import { PlayScreen } from './PlayScreen.tsx';
import { SetupScreen } from './SetupScreen.tsx';
import { UpdateBanner } from './UpdateBanner.tsx';

export function App() {
  const hydrated = useGameStore((s) => s.hydrated);
  const game = useGameStore((s) => s.game);

  useEffect(() => {
    if (hydrated) applyDevScreen();
  }, [hydrated]);

  // Wait for the saved game, so a running game doesn't flash the setup screen first.
  if (!hydrated) return null;

  return (
    <>
      {game ? <PlayScreen game={game} /> : <SetupScreen />}
      <UpdateBanner />
    </>
  );
}
