import { useEffect, useState } from 'react';
import { applyDevScreen } from './devNav.ts';
import { useGameStore } from './gameStore.ts';
import { HistoryScreen } from './HistoryScreen.tsx';
import { useHistoryStore } from './historyStore.ts';
import { JoinScreen } from './link/JoinScreen.tsx';
import { roleIn, signalIn } from '../transport/signal.ts';
import { PlayScreen } from './PlayScreen.tsx';
import { SetupScreen } from './SetupScreen.tsx';
import { UpdateBanner } from './UpdateBanner.tsx';

export function App() {
  const hydrated = useGameStore((s) => s.hydrated);
  const game = useGameStore((s) => s.game);
  const showHistory = useHistoryStore((s) => s.open);

  // Opened by the host's QR code, or chosen on the setup screen.
  const [joining, setJoining] = useState(() => roleIn(location.hash) !== null);
  const [offer] = useState(() => signalIn(location.hash));
  const [role] = useState(() => roleIn(location.hash));

  useEffect(() => {
    // An invitation works once; a reload must not try it again.
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    // Same page, already open, when the QR code is scanned with the phone's camera app.
    const onHash = () => {
      if (roleIn(location.hash)) location.reload();
    };
    window.addEventListener('hashchange', onHash);
    return () => {
      window.removeEventListener('hashchange', onHash);
    };
  }, []);

  useEffect(() => {
    if (hydrated) applyDevScreen();
  }, [hydrated]);

  // Wait for the saved game, so a running game doesn't flash the setup screen first.
  if (!hydrated) return null;

  const screen = joining ? (
    <JoinScreen offer={offer} invitedAs={role} onLeave={() => { setJoining(false); }} />
  ) : game ? (
    <PlayScreen game={game} />
  ) : showHistory ? (
    <HistoryScreen />
  ) : (
    <SetupScreen onJoin={() => { setJoining(true); }} />
  );
  return (
    <>
      {screen}
      <UpdateBanner />
    </>
  );
}
