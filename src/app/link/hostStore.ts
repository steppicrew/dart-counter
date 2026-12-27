import { create } from 'zustand';
import { Fusion, type FusionEvent } from '../../fusion/fusion.ts';
import { note } from '../../storage/diary.ts';
import i18n from '../../i18n/i18n.ts';
import { readDeviceName, saveDeviceName, uniqueNames } from '../../storage/device.ts';
import { splitView, ViewJoiner, type CameraControl, type CameraView } from '../../protocol/control.ts';
import type { CameraEvent, CameraState, CameraStatus, Command, ProtocolMessage, Role, SharedCamera, SharedGame } from '../../protocol/messages.ts';
import { unlockByGroup, useSubscription } from '../../subscription/subscriptionStore.ts';
import { Peer } from '../../transport/peer.ts';
import type { Networks, Signal } from '../../transport/signal.ts';

// The host's side of the linked cameras and displays. Lives outside React, so the connections survive
// a change of screen: a rematch must not mean pairing all phones again.

/** Id of the host's own camera. */
export const OWN_CAMERA = 'own';

export interface LinkedCamera {
  id: string;
  n: number;
  /** What it calls itself; null until it has said so. */
  name: string | null;
  /** The same whenever this device is paired; null until it has said so. */
  device: string | null;
  alive: boolean;
  state: CameraState;
}

/** A tablet, say, that shows the score and takes corrections. */
export type LinkedDisplay = Omit<LinkedCamera, 'state'>;

interface HostStore {
  /** What this phone is called. */
  ownName: string;
  cameras: LinkedCamera[];
  displays: LinkedDisplay[];
  ownState: CameraState;
  /** How often the darts were taken out, for the host's own camera. */
  clears: number;
  /** This device is a controller, not a camera itself. */
  controller: boolean;
  /** The host's own camera can be controlled from a display. */
  ownReady: boolean;
  /** The last picture of each linked camera, by its number, once somebody here looked. */
  views: Record<number, CameraView>;
}

export const useHostStore = create<HostStore>()(() => ({ ownName: readDeviceName(), cameras: [], displays: [], ownState: 'off', clears: 0, controller: false, ownReady: false, views: {} }));

/** Names to show, each different: this phone's first, then those of all linked devices. */
export function namesOf({ ownName, cameras, displays }: Pick<HostStore, 'ownName' | 'cameras' | 'displays'>, unnamed: string): Record<string, string> {
  const devices = [...cameras, ...displays];
  const names = uniqueNames([ownName, ...devices.map((d) => d.name ?? unnamed)]);
  return Object.fromEntries([OWN_CAMERA, ...devices.map((d) => d.id)].map((id, i) => [id, names[i] ?? '']));
}

/** All cameras of the game with what players need to know about them. */
export function camerasOf(state: Pick<HostStore, 'ownName' | 'cameras' | 'displays' | 'ownState'>, unnamed: string): SharedCamera[] {
  const names = namesOf(state, unnamed);
  const list: SharedCamera[] = state.cameras.map((c) => ({ name: names[c.id] ?? '', state: !c.alive ? 'lost' : c.state === 'noBoard' ? 'blind' : 'ok' }));
  if (state.ownState !== 'off') list.unshift({ name: names[OWN_CAMERA] ?? '', state: state.ownState === 'noBoard' ? 'blind' : 'ok' });
  return list;
}

export function renameOwn(name: string): void {
  useHostStore.setState({ ownName: saveDeviceName(name) });
}

const fusion = new Fusion();
const peers = new Map<string, Peer>();
let pending: Peer | null = null;
const count: Record<Role, number> = { camera: 0, display: 0 };
/** What the displays show. */
let shown: SharedGame | null = null;
let commander: ((command: Command, n: number) => void) | null = null;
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

/** The play screen's subscription to what is tapped on a display. */
export function listenToDisplays(onCommand: (command: Command, n: number) => void): () => void {
  commander = onCommand;
  return () => {
    commander = null;
  };
}

/** Brings all displays up to date. */
export function showOnDisplays(game: SharedGame | null): void {
  shown = game;
  for (const { id } of useHostStore.getState().displays) peers.get(id)?.send({ v: 1, type: 'game', game });
}

// --- looking after the cameras ---

/** A controller or a second screen shows everything, so nobody has to look at the cameras' own screens. */
export const isControlled = ({ controller, displays }: HostStore): boolean => controller || displays.some((d) => d.alive);

/** The cameras that can be looked after, here and on the displays; 0 is the host's own. */
export function cameraStatus(state: Pick<HostStore, 'ownName' | 'cameras' | 'displays' | 'ownReady' | 'ownState'>): CameraStatus[] {
  const names = namesOf(state, i18n.t('link.unnamed'));
  return [
    ...(state.ownReady ? [{ n: 0, name: names[OWN_CAMERA] ?? '', state: state.ownState }] : []),
    ...state.cameras.map((c) => ({ n: c.n, name: names[c.id] ?? '', state: c.alive ? c.state : ('lost' as const) })),
  ];
}

let told = '[]';
useHostStore.subscribe((s, before) => {
  const on = isControlled(s);
  if (on !== isControlled(before)) for (const { id } of s.cameras) peers.get(id)?.send({ v: 1, type: 'controlled', on });
  const cameras = cameraStatus(s);
  const text = JSON.stringify(cameras);
  if (text === told) return;
  told = text;
  for (const { id } of s.displays) peers.get(id)?.send({ v: 1, type: 'cameras', cameras });
});

let ownControl: ((c: CameraControl) => void) | null = null;
/** Displays that wait for a picture of a camera, by its number. */
const lookers = new Map<number, Set<string>>();
let viewId = 0;

/** The host's own camera panel, for as long as it is there. */
export function listenToControl(onControl: (c: CameraControl) => void): () => void {
  ownControl = onControl;
  useHostStore.setState({ ownReady: true });
  return () => {
    ownControl = null;
    useHostStore.setState({ ownReady: false });
  };
}

export function controlCamera(n: number, control: CameraControl): void {
  if (control.do !== 'look') note('host', 'control', { camera: n, do: control.do });
  if (n === 0) ownControl?.(control);
  else peers.get(`camera-${n}`)?.send({ v: 1, type: 'control', camera: n, control });
}

/** Passes a picture on to the displays that asked for it. */
export function showView(n: number, view: CameraView): void {
  for (const id of lookers.get(n) ?? []) {
    for (const part of splitView(view, ++viewId)) peers.get(id)?.send({ v: 1, type: 'view', camera: n, ...part });
  }
  lookers.delete(n);
  if (n !== 0) useHostStore.setState((s) => ({ views: { ...s.views, [n]: view } }));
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
  fusion.clear(performance.now());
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

/** A device said who it is. If it was linked before, that connection is history. */
function introduce(id: string, device: string, name: string): void {
  const { cameras, displays } = useHostStore.getState();
  for (const old of [...cameras, ...displays]) if (old.device === device && old.id !== id) unlink(old.id);
  const named = <T extends LinkedDisplay>(d: T): T => (d.id === id ? { ...d, device, name } : d);
  useHostStore.setState((s) => ({ cameras: s.cameras.map(named), displays: s.displays.map(named) }));
}

/** Starts pairing one more device and returns the code to show it. */
export async function invite(role: Role, onConnected: () => void): Promise<string> {
  cancelInvite();
  const n = ++count[role];
  const id = `${role}-${n}`;
  const joiner = new ViewJoiner();
  const { peer, code } = await Peer.invite({
    onMessage: (msg: ProtocolMessage) => {
      if (msg.type === 'device') {
        introduce(id, msg.id, msg.name);
        return;
      }
      if (msg.type === 'unlock') {
        note(id, 'unlocks');
        unlockByGroup();
        return;
      }
      if (role === 'display') {
        if (msg.type === 'control') {
          if (msg.control.do === 'look') lookers.set(msg.camera, (lookers.get(msg.camera) ?? new Set()).add(id));
          controlCamera(msg.camera, msg.control);
        }
        if (msg.type !== 'command') return;
        // Without the names of a new game's players: the log is meant to be passed on.
        note(id, 'command', { n: msg.n, ...(msg.command.do === 'start' ? { do: 'start' } : msg.command) });
        commander?.(msg.command, msg.n);
        return;
      }
      if (msg.type === 'state') {
        note(id, 'state', { state: msg.state });
        update(id, { state: msg.state });
      } else if (msg.type === 'event') {
        note(id, 'report', msg.event);
        if (useSubscription.getState().unlocked) emit(fusion.report(id, msg.event, performance.now()));
      } else if (msg.type === 'view') {
        const view = joiner.add(msg);
        if (view) showView(n, view);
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
        useHostStore.setState((s) =>
          role === 'display' ? { displays: [...s.displays, { id, n, alive, name: null, device: null }] } : { cameras: [...s.cameras, { id, n, alive, name: null, device: null, state: 'off' }] },
        );
        onConnected();
      } else if (role === 'display') {
        useHostStore.setState((s) => ({ displays: s.displays.map((d) => (d.id === id ? { ...d, alive } : d)) }));
      } else update(id, { alive });
      if (!alive) return;
      if (role === 'display') {
        peer.send({ v: 1, type: 'game', game: shown });
        peer.send({ v: 1, type: 'cameras', cameras: cameraStatus(useHostStore.getState()) });
      } else {
        peer.send({ v: 1, type: 'turn', waiting });
        peer.send({ v: 1, type: 'controlled', on: isControlled(useHostStore.getState()) });
      }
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

export function unlink(id: string): void {
  const peer = peers.get(id);
  peers.delete(id);
  useHostStore.setState((s) => ({ cameras: s.cameras.filter((c) => c.id !== id), displays: s.displays.filter((d) => d.id !== id) }));
  fusion.removeCamera(id);
  peer?.close();
}
