/** The test version (`--mode next`) shares its address, and so its storage, with the real one. */
const PREFIX = import.meta.env.MODE === 'next' ? 'next.doublecheck' : 'doublecheck';

/** The key under which something is stored on this device. */
export const storageKey = (name: string): string => `${PREFIX}.${name}`;
