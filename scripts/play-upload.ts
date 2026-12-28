// Sends the app to Google Play. Everything happens in one edit that is committed at the end, so
// a failure leaves Play untouched.
//
//   pnpm play:upload                      # build-output/*.aab to the track PLAY_TRACK of .env
//   pnpm play:upload --track alpha        # another track
//   pnpm play:upload --promote internal --track alpha   # what is on one track to another (alpha: closed test)
//   pnpm play:upload --draft              # leave the release as a draft; Play accepts nothing
//                                         # else until the app was published for the first time
//   pnpm play:upload --listing            # texts, screenshots, icon and feature graphic only
//   pnpm play:upload --status             # what Play holds; changes nothing
//
// Build first: pnpm android bundle. A versionCode (package.json) can be uploaded only once.
// Texts: store-listing/<language>/{title,short-description,full-description,release-notes}.txt.

import { createReadStream, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { env, root } from './env.ts';
import { packageName, playApi, version, versionCode } from './store/play.ts';

const LANGUAGES = ['en-US', 'de-DE'];
const LIMITS = { title: 30, 'short-description': 80, 'full-description': 4000, 'release-notes': 500 };

const usage = 'play-upload.ts [--track <name>] [--draft] [--promote <from>] | --listing | --status';
const args = process.argv.slice(2);
// Anything unknown must not end in an upload.
if (args.some((a, i) => !['--track', '--draft', '--promote', '--listing', '--status'].includes(a) && !['--track', '--promote'].includes(args[i - 1] ?? ''))) throw new Error(usage);
const has = (name: string) => process.argv.includes(`--${name}`);
const track = has('track') ? (process.argv[process.argv.indexOf('--track') + 1] ?? '') : env('PLAY_TRACK');

function text(language: string, name: keyof typeof LIMITS): string {
  const value = readFileSync(join(root, 'store-listing', language, `${name}.txt`), 'utf8').trim();
  if (value.length > LIMITS[name]) throw new Error(`${language}/${name}.txt has ${value.length} characters, Play allows ${LIMITS[name]}`);
  return value;
}

const play = playApi();
const { data: edit } = await play.edits.insert({ packageName });
const at = { packageName, editId: edit.id ?? '' };

async function showStatus(): Promise<void> {
  const { data } = await play.edits.tracks.list(at);
  for (const t of data.tracks ?? []) {
    const releases = (t.releases ?? []).map((r) => `${r.name ?? '?'} [${(r.versionCodes ?? []).join()}] ${r.status ?? ''}`);
    console.log(`${t.track ?? '?'}: ${releases.join(', ') || '-'}`);
  }
  const listings = await play.edits.listings.list(at);
  for (const l of listings.data.listings ?? []) {
    const count = async (imageType: string) => (await play.edits.images.list({ ...at, language: l.language ?? '', imageType })).data.images?.length ?? 0;
    console.log(`${l.language ?? '?'}: "${l.title ?? ''}", ${l.fullDescription?.length ?? 0} characters, ${await count('phoneScreenshots')} screenshots, ${await count('tenInchScreenshots')} for tablets`);
  }
}

async function sendListing(): Promise<void> {
  const details = { contactEmail: env('CONTACT_EMAIL'), contactWebsite: env('WEBSITE_URL'), defaultLanguage: 'en-US' };
  await play.edits.details.update({ ...at, requestBody: details });
  for (const language of LANGUAGES) {
    const requestBody = { language, title: text(language, 'title'), shortDescription: text(language, 'short-description'), fullDescription: text(language, 'full-description') };
    await play.edits.listings.update({ ...at, language, requestBody });
    const shots = join(root, 'store-listing/screenshots', language);
    const pngs = (dir: string) => readdirSync(dir).filter((name) => name.endsWith('.png')).sort().map((name) => join(dir, name));
    const tablet = pngs(join(shots, 'tablet'));
    const images = {
      icon: [join(root, 'store-listing/graphics/icon-512.png')],
      featureGraphic: [join(root, `store-listing/graphics/feature-graphic-${language}.png`)],
      phoneScreenshots: pngs(shots),
      sevenInchScreenshots: tablet,
      tenInchScreenshots: tablet,
    };
    for (const [imageType, files] of Object.entries(images)) {
      await play.edits.images.deleteall({ ...at, language, imageType });
      // One after the other: Play shows them in the order they arrive.
      for (const file of files) await play.edits.images.upload({ ...at, language, imageType, media: { mimeType: 'image/png', body: createReadStream(file) } });
    }
    console.log(`${language}: texts and ${images.phoneScreenshots.length} screenshots, ${tablet.length} for tablets`);
  }
}

async function sendBundle(): Promise<void> {
  const aab = join(root, `build-output/doublecheck-${version}.aab`);
  if (!existsSync(aab)) throw new Error(`${aab} not found: pnpm android bundle`);
  const { data } = await play.edits.bundles.upload({ ...at, media: { mimeType: 'application/octet-stream', body: createReadStream(aab) } });
  if (data.versionCode !== versionCode) throw new Error(`The bundle has versionCode ${data.versionCode ?? '?'}, package.json ${versionCode}: build again`);
  await play.edits.deobfuscationfiles.upload({
    ...at, apkVersionCode: versionCode, deobfuscationFileType: 'proguard',
    media: { mimeType: 'application/octet-stream', body: createReadStream(`${aab}.mapping.txt`) },
  });
  const releaseNotes = LANGUAGES.map((language) => ({ language, text: text(language, 'release-notes') }));
  const release = { name: version, versionCodes: [String(versionCode)], status: has('draft') ? 'draft' : 'completed', releaseNotes };
  await play.edits.tracks.update({ ...at, track, requestBody: { track, releases: [release] } });
}

/** The release of one track, with its notes, on another track too. Returns its name. */
async function promote(from: string): Promise<string> {
  const { data } = await play.edits.tracks.get({ ...at, track: from });
  const release = data.releases?.find((r) => r.status === 'completed');
  if (!release) throw new Error(`Nothing is released on track "${from}"`);
  const { name, versionCodes, releaseNotes } = release;
  await play.edits.tracks.update({ ...at, track, requestBody: { track, releases: [{ name, versionCodes, releaseNotes, status: has('draft') ? 'draft' : 'completed' }] } });
  return `${name ?? '?'} (${(versionCodes ?? []).join()})`;
}

try {
  if (has('status')) {
    await showStatus();
    await play.edits.delete(at);
  } else {
    let sent = `${version} (${versionCode})`;
    if (has('listing')) await sendListing();
    else if (has('promote')) sent = await promote(args[args.indexOf('--promote') + 1] ?? '');
    else await sendBundle();
    await play.edits.commit(at);
    console.log(has('listing') ? 'Store listing sent.' : `${sent} is on track "${track}"${has('draft') ? ' as a draft' : ''}.`);
  }
} catch (e) {
  await play.edits.delete(at).catch(() => undefined);
  throw e;
}
