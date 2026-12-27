import { beforeAll, describe, expect, it } from 'vitest';
import { codeIn, passHolds, readPass } from './pass.ts';

const b64 = (data: ArrayBuffer | Uint8Array<ArrayBuffer>) => Buffer.from(data as ArrayBuffer).toString('base64url');
const ALGORITHM = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' };
let publicKey = '';
let make: (pass: object) => Promise<string>;

beforeAll(async () => {
  const pair = await crypto.subtle.generateKey(ALGORITHM, true, ['sign', 'verify']);
  publicKey = b64(await crypto.subtle.exportKey('spki', pair.publicKey));
  make = async (pass) => {
    const content = b64(new TextEncoder().encode(JSON.stringify(pass)));
    return `${content}.${b64(await crypto.subtle.sign(ALGORITHM, pair.privateKey, new TextEncoder().encode(content)))}`;
  };
});

describe('a pass', () => {
  it('is read when we signed it, umlauts included', async () => {
    const pass = { name: 'Jürgen', until: '2027-12-31' };
    expect(await readPass(await make(pass), publicKey)).toEqual(pass);
  });

  it('is refused when changed, signed by somebody else, or no pass', async () => {
    const code = await make({ name: 'Anna', until: '2027-12-31' });
    const longer = b64(new TextEncoder().encode(JSON.stringify({ name: 'Anna', until: null })));
    expect(await readPass(`${longer}.${code.split('.')[1] ?? ''}`, publicKey)).toBeNull();
    expect(await readPass(code)).toBeNull();
    for (const bad of ['', 'hello', 'a.b', '.']) expect(await readPass(bad, publicKey)).toBeNull();
    expect(await readPass(await make({ until: null }), publicKey)).toBeNull();
  });

  it('is found in a link', () => {
    expect(codeIn(' https://example.org/dart/#pass=abc.def\n')).toBe('abc.def');
    expect(codeIn(' abc.def ')).toBe('abc.def');
  });

  it('holds up to and including its last day', () => {
    const pass = { name: 'Anna', until: '2027-01-31' };
    expect(passHolds(pass, new Date(2027, 0, 31, 23, 59))).toBe(true);
    expect(passHolds(pass, new Date(2027, 1, 1))).toBe(false);
    expect(passHolds({ name: 'Anna', until: null }, new Date(2090, 0, 1))).toBe(true);
    expect(passHolds(null, new Date())).toBe(false);
  });
});
