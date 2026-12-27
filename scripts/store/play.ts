import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { google } from 'googleapis';
import { env, root } from '../env.ts';

const read = (file: string): unknown => JSON.parse(readFileSync(join(root, file), 'utf8'));

export const { appId: packageName } = read('capacitor.config.json') as { appId: string };
export const { version, androidVersionCode: versionCode } = read('package.json') as { version: string; androidVersionCode: number };

/** The Play Developer API with the service account from .env. */
export function playApi() {
  const keyFile = env('PLAY_SERVICE_ACCOUNT_JSON');
  if (!existsSync(keyFile)) throw new Error(`${keyFile} not found, see PLAY_SERVICE_ACCOUNT_JSON in .env`);
  const { client_email, private_key } = JSON.parse(readFileSync(keyFile, 'utf8')) as Record<'client_email' | 'private_key', string>;
  const auth = new google.auth.JWT({ email: client_email, key: private_key, scopes: ['https://www.googleapis.com/auth/androidpublisher'] });
  return google.androidpublisher({ version: 'v3', auth });
}
