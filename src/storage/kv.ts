// Key-value storage on IndexedDB, as a Zustand persist backend. IndexedDB rather than
// localStorage: it survives better under storage pressure, and game history and
// calibration data will outgrow localStorage's few megabytes.

import { del, get, set } from 'idb-keyval';
import type { StateStorage } from 'zustand/middleware';

export const idbStorage: StateStorage = {
  getItem: async (key) => (await get<string>(key)) ?? null,
  setItem: (key, value) => set(key, value),
  removeItem: (key) => del(key),
};
