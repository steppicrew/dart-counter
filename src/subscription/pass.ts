// Passes: camera scoring for free for people we trust, for example testers with an iPhone, where
// there is no subscription to buy. scripts/pass.ts signs them with a key that only the owner has,
// and the app checks them offline. Pure, except for the browser's crypto.

/** Belongs to PASS_KEY_FILE in .env. A new pair makes all passes given out before invalid. */
const PUBLIC_KEY = 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE41uqyDpWQ9ntXes0sSkVBj2vRxYNWAX7TaxP0LZ1QGLT6ybMVyfliL8ThlA575_hz3z3v45x-jttIox7Wi3YkQ';

export interface Pass {
  /** Who got it. Shown in the app, so that it isn't handed around lightly. */
  name: string;
  /** Last day, `2027-12-31`. Null for good. */
  until: string | null;
}

const ALGORITHM = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' } as const;

/** In links: the part after `#` never reaches a server. */
export const PASS_LINK = '#pass=';

function bytes(base64url: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(base64url.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
}

/** The code in a pasted text: the bare code or the link with it. */
export function codeIn(text: string): string {
  const at = text.indexOf(PASS_LINK);
  return (at < 0 ? text : text.slice(at + PASS_LINK.length)).trim();
}

/** What the code grants, or null if we didn't sign it. Whether it has ended is for `passHolds`. */
export async function readPass(code: string, publicKey = PUBLIC_KEY): Promise<Pass | null> {
  try {
    const [content = '', signature = ''] = code.split('.');
    const key = await crypto.subtle.importKey('spki', bytes(publicKey), ALGORITHM, false, ['verify']);
    if (!(await crypto.subtle.verify(ALGORITHM, key, bytes(signature), new TextEncoder().encode(content)))) return null;
    const { name, until } = JSON.parse(new TextDecoder().decode(bytes(content))) as Partial<Record<keyof Pass, unknown>>;
    if (typeof name !== 'string' || (until !== null && typeof until !== 'string')) return null;
    return { name, until };
  } catch {
    return null; // Not a code at all.
  }
}

export function passHolds(pass: Pass | null, now: Date): boolean {
  if (!pass) return false;
  const two = (n: number) => String(n).padStart(2, '0');
  // The day where the player is, not in Greenwich.
  return pass.until === null || `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}` <= pass.until;
}
