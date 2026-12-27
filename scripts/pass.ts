// Makes a pass: free camera scoring on the web for somebody we trust (src/subscription/pass.ts).
//
//   pnpm pass zissis2019                      for good
//   pnpm pass zissis2019 --until 2027-12-31   that day is the last
//   pnpm pass --new-key                       once: creates PASS_KEY_FILE and prints the public key
//
// Whoever has the link has the pass, so send it privately. A pass can't be taken back, except by
// a new key, which ends all of them. Back up the key file.

import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { env } from './env.ts';
import { PASS_LINK, passHolds, readPass } from '../src/subscription/pass.ts';

const usage = 'pass.ts <name> [--until YYYY-MM-DD] | --new-key';
const file = env('PASS_KEY_FILE');
const args = process.argv.slice(2);
const name = args[0] ?? '';
const option = args.at(1);
const until = args.at(2) ?? null;

if (name === '--new-key' && option === undefined) {
  if (existsSync(file)) throw new Error(`${file} exists. Replacing it would end all passes.`);
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  writeFileSync(file, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600, flag: 'wx' });
  console.log(`Private key in ${file}. PUBLIC_KEY in src/subscription/pass.ts:\n${publicKey.export({ type: 'spki', format: 'der' }).toString('base64url')}`);
} else {
  const dated = option === '--until' && until !== null && /^\d{4}-\d\d-\d\d$/.test(until) && !Number.isNaN(Date.parse(until));
  if (!name || name.startsWith('-') || args.length > 3 || (option !== undefined && !dated)) throw new Error(usage);
  const content = Buffer.from(JSON.stringify({ name, until })).toString('base64url');
  const key = createPrivateKey(readFileSync(file));
  const code = `${content}.${sign('sha256', Buffer.from(content), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
  const pass = await readPass(code);
  if (!pass) throw new Error(`${file} doesn't belong to PUBLIC_KEY in src/subscription/pass.ts (it is ${createPublicKey(key).export({ type: 'spki', format: 'der' }).toString('base64url')})`);
  if (!passHolds(pass, new Date())) throw new Error('That day is over');
  console.log(`Pass for ${name}, ${until ? `until ${until}` : 'for good'}:\n${env('WEBSITE_URL')}${PASS_LINK}${code}\nTest version:\n${env('WEBSITE_URL')}next/${PASS_LINK}${code}`);
}
