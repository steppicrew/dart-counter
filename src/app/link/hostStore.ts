import { create } from 'zustand';
import { Fusion, type FusionEvent } from '../../fusion/fusion.ts';
import { note } from '../../storage/diary.ts';
import type { CameraEvent, CameraState, ProtocolMessage } from '../../protocol/messages.ts';
import { Peer } from '../../transport/peer.ts';
import type { Networks, Signal } from '../../transport/signal.ts';

// The host's side of the camera phones. Lives outside React, so the connections survive
// a change of screen: a rematch must not mean pairing all phones again.

/** Id of the host's own camera. */
export const OWN_CAMERA = 'own';

export interface LinkedCamera {
  id: string;
  /** Number shown to the user. */
  n: number;
  alive: boolean;
  state: CameraState;
}

interface HostStore {
  cameras: LinkedCamera[];
  ownState: CameraState;
  /** How often the darts were taken out, for the host's own camera. */
  clears: number;
}

export const useHostStore = create<HostStore>()(() => ({ cameras: [], ownState: 'off', clears: 0 }));

const fusion = new Fusion();
const peers = new Map<string, Peer>();
let pending: Peer | null = null;
let count = 0;
let waiting = false;
let listener: ((e: FusionEvent) => void) | null = null;

/** So that a camera that missed the takeout doesn't wait for it for ever. */
function tellCleared(): void {
  useHostStore.setState((s) => ({ clears: s.clears + 1 }));
  for (const peer of peers.values()) peer.send({ v: 1, type: 'cleared' });
}

const emit = (events: FusionEvent[]) => {
  for (const e of events) {
    note('host', 'counted', e);
    if (e.type === 'takeout') tellCleared();
    listener?.(e);
  }
};

/** The play screen's subscription to darts and takeouts. */
export function listen(onEvent: (e: FusionEvent) => void): () => void {
  listener = onEvent;
  const timer = window.setInterval(() => {
    emit(fusion.tick(performance.now()));
  }, 200);
  return () => {
    window.clearInterval(timer);
    listener = null;
  };
}

const canSee = (state: CameraState) => state === 'ready' || state === 'moving';

function setState(id: string, alive: boolean, state: CameraState): void {
  if (alive && state !== 'off' && state !== 'align') fusion.setCamera(id, canSee(state), state === 'moving');
  else fusion.removeCamera(id);
}

export function setOwnState(state: CameraState): void {
  if (useHostStore.getState().ownState === state) return;
  note(OWN_CAMERA, 'state', { state });
  useHostStore.setState({ ownState: state });
  setState(OWN_CAMERA, true, state);
}

export function reportOwn(event: CameraEvent): void {
  note(OWN_CAMERA, 'report', event);
  emit(fusion.report(OWN_CAMERA, event, performance.now()));
}

/** For when the player says that the board is empty. */
export function clearBoard(): void {
  note('host', 'board cleared by hand');
  fusion.clear();
  tellCleared();
}

/** Tells the camera phones whether the darts have to come out. */
export function setWaiting(value: boolean): void {
  waiting = value;
  for (const peer of peers.values()) peer.send({ v: 1, type: 'turn', waiting });
}

function update(id: string, patch: Partial<LinkedCamera>): void {
  const cameras = useHostStore.getState().cameras.map((c) => (c.id === id ? { ...c, ...patch } : c));
  useHostStore.setState({ cameras });
  const camera = cameras.find((c) => c.id === id);
  if (camera) setState(id, camera.alive, camera.state);
}

/** Starts pairing one more camera phone and returns the code to show it. */
export async function invite(onConnected: () => void): Promise<string> {
  cancelInvite();
  const n = ++count;
  const id = `camera-${n}`;
  const { peer, code } = await Peer.invite({
    onMessage: (msg: ProtocolMessage) => {
      if (msg.type === 'state') {
        note(id, 'state', { state: msg.state });
        update(id, { state: msg.state });
      } else if (msg.type === 'event') {
        note(id, 'report', msg.event);
        emit(fusion.report(id, msg.event, performance.now()));
      } else if (msg.type === 'log') note(id, msg.what, msg.data);
    },
    onTrace: (what, data) => {
      note(id, what, data);
    },
    onAlive: (alive) => {
      note(id, alive ? 'connected' : 'lost');
      if (alive && !peers.has(id)) {
        peers.set(id, peer);
        if (pending === peer) pending = null;
        useHostStore.setState((s) => ({ cameras: [...s.cameras, { id, n, alive, state: 'off' }] }));
        onConnected();
      } else update(id, { alive });
      if (alive) peer.send({ v: 1, type: 'turn', waiting });
    },
  });
  pending = peer;
  return code;
}

export async function acceptAnswer(answer: Signal): Promise<boolean> {
  return (await pending?.accept(answer)) ?? false;
}

/** Whether the phone that is being paired is on this phone's network. */
export const pendingNetworks = (): Networks => pending?.networks ?? 'unknown';

export function cancelInvite(): void {
  pending?.close();
  pending = null;
}

export function removeCamera(id: string): void {
  const peer = peers.get(id);
  peers.delete(id);
  useHostStore.setState((s) => ({ cameras: s.cameras.filter((c) => c.id !== id) }));
  fusion.removeCamera(id);
  peer?.close();
}
