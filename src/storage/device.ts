// What this device is called on the other ones, and how they recognise it when it comes back.

import { storageKey } from './name.ts';

const NAME_KEY = storageKey('deviceName');
const ID_KEY = storageKey('deviceId');

export const MAX_DEVICE_NAME = 30;

/** A name until the user gives one. Browsers don't tell what the owner called the device. */
export function defaultName(userAgent: string, touchPoints: number): string {
  if (userAgent.includes('iPhone')) return 'iPhone';
  // Safari on an iPad claims to be a Mac, but no Mac has a touch screen.
  if (userAgent.includes('iPad') || (userAgent.includes('Macintosh') && touchPoints > 1)) return 'iPad';
  if (userAgent.includes('Android')) return 'Android';
  return 'Computer';
}

const usual = () => defaultName(navigator.userAgent, navigator.maxTouchPoints);

export function readDeviceName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? usual();
  } catch {
    return usual();
  }
}

/** Keeps the name and returns what the device is called now: an empty one brings the usual name back. */
export function saveDeviceName(text: string): string {
  const name = text.trim().slice(0, MAX_DEVICE_NAME);
  try {
    if (name) localStorage.setItem(NAME_KEY, name);
    else localStorage.removeItem(NAME_KEY);
  } catch {
    // Good for this session only.
  }
  return name || usual();
}

let id: string | null = null;

/** Made up at random, and only ever sent to the phones this one is paired with. */
export function deviceId(): string {
  if (id) return id;
  try {
    id = localStorage.getItem(ID_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(ID_KEY, id);
    }
  } catch {
    id ??= crypto.randomUUID();
  }
  return id;
}

/** Tells devices of the same name apart: "iPhone", "iPhone 2". */
export function uniqueNames(names: readonly string[]): string[] {
  const taken = new Set<string>();
  return names.map((name) => {
    let label = name;
    for (let n = 2; taken.has(label); n++) label = `${name} ${n}`;
    taken.add(label);
    return label;
  });
}
