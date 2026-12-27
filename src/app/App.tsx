import { useEffect, useState } from 'react';
import { applyDevScreen } from './devNav.ts';
import { useGameStore } from './gameStore.ts';
import { useHostStore } from './link/hostStore.ts';
import { JoinScreen } from './link/JoinScreen.tsx';
import { PASS_LINK } from '../subscription/pass.ts';
import { roleIn, signalIn } from '../transport/signal.ts';
import { PlayScreen } from './PlayScreen.tsx';
import { useWizardBack } from './wizard/step.ts';
import { WizardScreen } from './wizard/WizardScreen.tsx';
import { UpdateBanner } from './UpdateBanner.tsx';

export function App() {
  const hydrated = useGameStore((s) => s.hydrated);
  const game = useGameStore((s) => s.game);

  // Opened by the host's QR code, or chosen in the wizard.
  const [joining, setJoining] = useState(() => roleIn(location.hash) !== null);
  const [offer, setOffer] = useState(() => signalIn(location.hash));
  const [role] = useState(() => roleIn(location.hash));

  useEffect(() => {
    // An invitation works once; a reload must not try it again.
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    // Same page, already open, when the QR code is scanned with the phone's camera app.
    const onHash = () => {
      if (roleIn(location.hash) || location.hash.includes(PASS_LINK)) location.reload();
    };
    window.addEventListener('hashchange', onHash);
    return () => {
      window.removeEventListener('hashchange', onHash);
    };
  }, []);

  const controller = useGameStore((s) => s.setup.mode === 'controller');
  useEffect(() => {
    useHostStore.setState({ controller });
  }, [controller]);

  useEffect(() => {
    if (hydrated) applyDevScreen();
  }, [hydrated]);

  useWizardBack(hydrated && !joining && !game);

  // Wait for the saved game, so a running game doesn't flash the setup screen first.
  if (!hydrated) return null;

  const screen = joining ? (
    <JoinScreen offer={offer} invitedAs={role} onLeave={() => { setJoining(false); setOffer(null); }} />
  ) : game ? (
    <PlayScreen game={game} />
  ) : (
    <WizardScreen onJoin={() => { setJoining(true); }} />
  );
  return (
    <>
      {screen}
      <UpdateBanner />
    </>
  );
}
