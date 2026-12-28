// The pictures for the Play Store, in every language: screenshots of a phone (1080 × 1920) and
// a tablet (2560 × 1440), and the feature graphic (1024 × 500). The icon comes from `pnpm brand`.
//
//   pnpm screenshots                          # everything
//   pnpm screenshots --scene 02-live --lang de   # some of it; scenes and languages by comma
//
// Output: store-listing/screenshots/<Play language>/NN-name.png, the same under tablet/, and
// store-listing/graphics/. The app runs for real: "02-live" lets it find the board and score darts
// in rendered camera pictures, and "tablet-game" pairs a controller with two such cameras. Needs the Fira Sans font, and Chromium: pnpm exec playwright install chromium.

import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer } from 'vite';
import { de } from '../src/i18n/de.ts';
import { en, type Messages } from '../src/i18n/en.ts';
import type { ThrownDart } from '../src/game/x01.ts';
import { Scene, type DartPose } from '../src/vision/testing/render.ts';
import { root } from './env.ts';
import { pngUrl } from './store/png.ts';
import { ART_STYLE, setupArt } from './store/setup-art.ts';

const OUT = join(root, 'store-listing');
const [WIDTH, HEIGHT] = [1080, 1920];
/** Play wants 16:9 for tablets too, though they are rarely that wide. */
const TABLET = { width: 1280, height: 720, scale: 2 };
const PORT = 5199;
const URL = `http://127.0.0.1:${PORT}/`;

interface Language {
  code: 'en' | 'de';
  play: string;
  t: Messages;
  headline: string;
  sub: string;
  tagline: [string, string];
  /** The names of the two cameras. */
  cameras: [string, string];
}

const LANGUAGES: Language[] = [
  { code: 'en', play: 'en-US', t: en, headline: 'Your phones watch.<br>The app keeps score.', sub: 'Two angles see every dart', tagline: ['Your phones watch the board.', 'The app keeps score.'], cameras: ['Left phone', 'Right phone'] },
  { code: 'de', play: 'de-DE', t: de, headline: 'Deine Handys schauen hin.<br>Die App zählt.', sub: 'Zwei Blickwinkel sehen jeden Dart', tagline: ['Deine Handys schauen hin.', 'Die App zählt.'], cameras: ['Handy links', 'Handy rechts'] },
];

const only = (name: string): string[] | null => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? null : (process.argv[i + 1] ?? '').split(',');
};
const scenes = only('scene');
const wanted = only('lang');
const wants = (scene: string) => !scenes || scenes.includes(scene);

// --- games -----------------------------------------------------------------------------------

const PLAYERS = ['Anna', 'Ben'];
const dart = (segment: number, multiplier: number, xMm: number, yMm: number) => ({ segment, multiplier, xMm, yMm }) as ThrownDart;
const T20 = dart(20, 3, -4, 103);
const S20 = dart(20, 1, 6, 130);
const S5 = dart(5, 1, -42, 122);
const T19 = dart(19, 3, -32, -98);
const S1 = dart(1, 1, 42, 125);
const S19 = dart(19, 1, -40, -125);
const D20 = dart(20, 2, 3, 166);

/** 501, two turns each: Anna has 181 left. */
const EARLY = [T20, T20, S20, T20, S20, S5, T20, T20, T20, T19, T19, S19];
/** Anna has 60 left, so the app shows her a way to finish. */
const LATE = [...EARLY, T20, T20, S1, T20, S20, S1];
const WON = [...LATE, S20, D20];
/** Cricket: Anna has closed the 20 and scores on it, Ben has closed the 19. */
const CRICKET = [T20, S20, S19, T19, S19, S5, dart(18, 3, 60, 85), dart(17, 1, 40, -125), S1, dart(18, 1, 75, 105), dart(17, 2, 52, -158), S5];

// --- the camera's pictures -------------------------------------------------------------------

const pose = (x: number, y: number, leanX: number, leanY: number): DartPose =>
  ({ x, y, leanX, leanY, body: [150, 152, 158], flight: [229, 57, 53], roll: 0.6 });

/** The empty board, then one more dart in each picture. */
function cameraPictures(position: [number, number, number]): string[] {
  const scene = new Scene({ width: 1080, height: 1920, focal: 1750, position });
  const darts = [pose(-7, 103, -10, -20), pose(9, 128, 14, -16)];
  return [0, 1, 2].map((n) => pngUrl(scene.render(darts.slice(0, n), { noise: 2 })));
}

/** Replaces the page's camera by a picture that `showPicture` can change. */
async function fakeCamera(page: Page, picture: string): Promise<void> {
  await page.addInitScript((first) => {
    const image = new Image();
    image.src = first;
    Object.assign(window, { showPicture: (url: string) => { image.src = url; } });
    navigator.mediaDevices.getUserMedia = async () => {
      await image.decode();
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [1080, 1920];
      const ctx = canvas.getContext('2d');
      setInterval(() => ctx?.drawImage(image, 0, 0), 50);
      return canvas.captureStream(20);
    };
  }, picture);
}

const showPicture = (page: Page, picture: string) =>
  page.evaluate((url) => { (window as unknown as { showPicture: (url: string) => void }).showPicture(url); }, picture);

// --- the app ---------------------------------------------------------------------------------

interface OpenOptions {
  /** What its camera sees. */
  picture?: string;
  mode?: 'simple' | 'controller' | 'master';
  scale?: number;
  game?: 'x01' | 'cricket';
  tablet?: boolean;
  theme?: 'dark' | 'light';
  /** Of the device. */
  name?: string;
}

/** Opens the app in the given language, with a running game if there are darts. A smaller `scale` shows more of a long screen. */
async function openApp(browser: Browser, language: Language, darts: ThrownDart[] | null, { picture, mode = 'simple', scale = 2.4, game = 'x01', tablet = false, theme = 'dark', name }: OpenOptions = {}): Promise<Page> {
  const context = await browser.newContext({
    viewport: tablet ? TABLET : { width: WIDTH / scale, height: HEIGHT / scale },
    deviceScaleFactor: tablet ? TABLET.scale : scale,
    isMobile: true,
    hasTouch: true,
    locale: language.play,
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  await page.addInitScript((stored) => {
    for (const [key, value] of Object.entries(stored)) localStorage.setItem(`doublecheck.${key}`, value);
  }, { language: language.code, theme, ...(name ? { deviceName: name } : {}) });
  if (picture) await fakeCamera(page, picture);
  await page.goto(URL);
  await page.waitForSelector('main');
  const setup = { players: PLAYERS, startScore: 501, inRule: 'straight', outRule: 'double', mode, game };
  const config = game === 'x01' ? setup : { game, players: PLAYERS };
  await page.evaluate(async (value) => {
    // Where idb-keyval keeps its values; the app has opened it already.
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('keyval-store');
      request.onsuccess = () => { resolve(request.result); };
      request.onerror = () => { reject(new Error('no database')); };
    });
    const change = db.transaction('keyval', 'readwrite');
    change.objectStore('keyval').put(value, 'doublecheck.game');
    await new Promise((resolve) => { change.oncomplete = resolve; });
    db.close();
  }, JSON.stringify({ state: { config: darts && config, darts: darts ?? [], setup }, version: 1 }));
  await page.reload();
  await page.waitForSelector(darts ? '.play, .display' : '.setup');
  await page.evaluate(() => document.fonts.ready);
  return page;
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** How many darts of this turn the screen shows. */
const seen = (page: Page, text: string) => page.locator('main.play').getByText(text, { exact: true }).first().waitFor();

const pictures = wants('02-live') || wants('04-pair') || wants('tablet-game') ? cameraPictures([-640, -480, 860]) : [];
const [empty = '', one = '', two = ''] = pictures;
/** The same darts at the same time, from the other side. */
const fromRight = wants('tablet-game') ? cameraPictures([700, -420, 840]) : [];

const APP_SCENES: Record<string, (browser: Browser, language: Language) => Promise<Page>> = {
  '02-live': async (browser, language) => {
    const { t } = language;
    const page = await openApp(browser, language, EARLY, { picture: empty, mode: 'master' });
    const ready = () => page.getByText(t.camera.status.ready).waitFor();
    await ready();
    await showPicture(page, one);
    await seen(page, 'T20');
    await showPicture(page, two);
    await seen(page, '20');
    await ready();
    return page;
  },
  '03-by-hand': (browser, language) => openApp(browser, language, LATE, { scale: 2 }),
  '04-pair': async (browser, language) => {
    const page = await openApp(browser, language, EARLY, { picture: empty, mode: 'master' });
    await page.getByText(language.t.camera.status.ready).waitFor();
    await button(page, language.t.play.settings).click();
    await button(page, language.t.link.add).click();
    await button(page, language.t.link.next).click();
    await page.getByLabel(language.t.link.qr).waitFor();
    return page;
  },
  '05-setup': (browser, language) => openApp(browser, language, null),
  '06-cricket': (browser, language) => openApp(browser, language, CRICKET, { scale: 2, game: 'cricket' }),
  '07-win': (browser, language) => openApp(browser, language, WON, { scale: 2 }),
};

// --- the tablet ------------------------------------------------------------------------------

/** Two phones join the game on the tablet, by scanning each other's codes like real ones. */
async function pairCamera(tablet: Page, phone: Page, t: Messages, view: string): Promise<void> {
  const code = async (page: Page) => {
    const qr = page.getByLabel(t.link.qr);
    await qr.waitFor();
    return `data:image/png;base64,${(await qr.screenshot()).toString('base64')}`;
  };
  await phone.getByText(t.wizard.camera.title, { exact: true }).click();
  await phone.getByText(t.wizard.who.other.title, { exact: true }).click();
  await button(tablet, t.link.add).click();
  await button(tablet, t.link.next).click();
  await showPicture(phone, await code(tablet));
  await button(phone, t.join.scan).click();
  await showPicture(tablet, await code(phone));
  await button(tablet, t.link.scanAnswer).click();
  await tablet.locator('.link-dialog').waitFor({ state: 'detached' });
  await showPicture(phone, view);
}

type Save = (page: Page, name: string) => Promise<void>;

const TABLET_SCENES: Record<string, (browser: Browser, language: Language, save: Save) => Promise<void>> = {
  'tablet-idea': async (browser, language) => {
    await picture(browser, tabletPage(language), TABLET.width, TABLET.height, join(OUT, 'screenshots', language.play, 'tablet/01-idea.png'), TABLET.scale);
  },
  'tablet-game': async (browser, language, save) => {
    const { t } = language;
    const [tablet, left, right] = await Promise.all([
      openApp(browser, language, EARLY, { picture: empty, mode: 'controller', tablet: true }),
      openApp(browser, language, null, { picture: empty, name: language.cameras[0] }),
      openApp(browser, language, null, { picture: empty, name: language.cameras[1] }),
    ]);
    await button(tablet, t.play.settings).click();
    await pairCamera(tablet, left, t, empty);
    await pairCamera(tablet, right, t, fromRight[0] ?? '');
    await Promise.all([left, right].map((phone) => phone.getByText(t.camera.status.ready).waitFor()));
    await tablet.locator('.sheet-body').getByLabel(t.play.close).click();
    for (const [i, views] of [[one, fromRight[1]], [two, fromRight[2]]].entries()) {
      await Promise.all([left, right].map((phone, n) => showPicture(phone, views[n] ?? '')));
      // Until the first dart, the last player's turn is shown.
      await tablet.getByText(t.play.turnScore.replace('{{points}}', String([60, 80][i])), { exact: true }).waitFor();
      // The board has to be still again, and the picture of it has to arrive.
      await tablet.waitForTimeout(2500);
    }
    await save(tablet, '02-board');
    await tablet.locator('.camera-tile').nth(1).click();
    await tablet.locator('.remote-dart').nth(1).waitFor();
    await tablet.waitForTimeout(1200);
    await save(tablet, '03-camera');
    await Promise.all([tablet, left, right].map((page) => page.context().close()));
  },
  'tablet-by-hand': async (browser, language, save) => {
    const page = await openApp(browser, language, LATE, { mode: 'controller', tablet: true, theme: 'light' });
    await save(page, '04-by-hand');
    await page.context().close();
  },
  'tablet-cricket': async (browser, language, save) => {
    const page = await openApp(browser, language, CRICKET, { mode: 'controller', tablet: true, game: 'cricket' });
    await save(page, '05-cricket');
    await page.context().close();
  },
};

// --- pictures without the app ----------------------------------------------------------------

const WALL = 'background: radial-gradient(circle at 50% 38%, #3d444d 0%, #22272e 45%, #111418 100%);';

const setupPage = (l: Language) => `<!doctype html><meta charset="utf-8"><style>
  body { margin: 0; width: 1080px; height: 1920px; overflow: hidden; ${WALL} font-family: "Fira Sans", sans-serif; color: #fff; text-align: center; }
  h1 { margin: 88px 40px 14px; font-size: 80px; line-height: 1.12; font-weight: 800; letter-spacing: -1px; }
  p { margin: 0 0 32px; font-size: 42px; color: #b5bdc6; }
  ${ART_STYLE}</style><h1>${l.headline}</h1><p>${l.sub}</p>${setupArt(true)}`;

/** Play often shows only the middle 889 px (16:9), so nothing important lies in the outer 90 px. */
const featurePage = (l: Language) => `<!doctype html><meta charset="utf-8"><style>
  body { margin: 0; width: 1024px; height: 500px; overflow: hidden; position: relative; background: radial-gradient(circle at 76% 40%, #3d444d 0%, #1b2026 48%, #111418 80%); font-family: "Fira Sans", sans-serif; color: #f5f5f5; }
  .text { position: absolute; left: 100px; top: 72px; width: 480px; }
  .text svg { width: 132px; height: 132px; }
  h1 { margin: 16px 0 10px; font-size: 74px; line-height: 1; font-weight: 800; letter-spacing: -1px; }
  p { margin: 0; font-size: 31px; line-height: 1.35; color: #b5bdc6; }
  .fit { position: absolute; right: 70px; top: 10px; transform: scale(.385); transform-origin: 100% 0; }
  ${ART_STYLE}</style>
  <div class="text">${readFileSync(join(root, 'assets/brand/icon-rounded.svg'), 'utf8')}<h1>Doublecheck</h1><p>${l.tagline.join('<br>')}</p></div>
  <div class="fit">${setupArt(false)}</div>`;

const tabletPage = (l: Language) => `<!doctype html><meta charset="utf-8"><style>
  body { margin: 0; width: 1280px; height: 720px; overflow: hidden; position: relative; background: radial-gradient(circle at 74% 40%, #3d444d 0%, #1b2026 48%, #111418 80%); font-family: "Fira Sans", sans-serif; color: #fff; }
  .text { position: absolute; left: 72px; top: 0; bottom: 0; width: 600px; display: flex; flex-direction: column; justify-content: center; }
  h1 { margin: 0 0 16px; font-size: 62px; line-height: 1.12; font-weight: 800; letter-spacing: -1px; }
  p { margin: 0; font-size: 30px; color: #b5bdc6; }
  .fit { position: absolute; right: 60px; top: 18px; transform: scale(.475); transform-origin: 100% 0; }
  ${ART_STYLE}</style><div class="text"><h1>${l.headline}</h1><p>${l.sub}</p></div><div class="fit">${setupArt(true)}</div>`;

async function picture(browser: Browser, html: string, width: number, height: number, path: string, scale = 1): Promise<void> {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale });
  const page = await context.newPage();
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path });
  await context.close();
}

// --- all of it -------------------------------------------------------------------------------

/** Playwright's own Chromium, else the newest that another project fetched. */
function chromePath(): string {
  if (existsSync(chromium.executablePath())) return chromium.executablePath();
  const cache = join(homedir(), '.cache/ms-playwright');
  const found = (existsSync(cache) ? readdirSync(cache) : [])
    .filter((name) => /^chromium-\d+$/.test(name))
    .sort((a, b) => Number(b.slice(9)) - Number(a.slice(9)))
    .map((name) => join(cache, name, 'chrome-linux64/chrome'))
    .find((path) => existsSync(path));
  if (!found) throw new Error('No Chromium: pnpm exec playwright install chromium');
  return found;
}

const server = await createServer({ root, server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({
  executablePath: chromePath(),
  // The devices find each other by their real address; the browser hides it from pages without a real camera.
  args: ['--disable-features=WebRtcHideLocalIpsWithMdns'],
});
try {
  mkdirSync(join(OUT, 'graphics'), { recursive: true });
  for (const language of LANGUAGES.filter((l) => !wanted || wanted.includes(l.code))) {
    const dir = join(OUT, 'screenshots', language.play);
    mkdirSync(join(dir, 'tablet'), { recursive: true });
    const save: Save = async (page, name) => {
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(dir, 'tablet', `${name}.png`) });
    };
    await Promise.all([
      wants('01-idea') && picture(browser, setupPage(language), WIDTH, HEIGHT, join(dir, '01-idea.png')),
      wants('feature') && picture(browser, featurePage(language), 1024, 500, join(OUT, `graphics/feature-graphic-${language.play}.png`)),
      ...Object.entries(APP_SCENES).filter(([name]) => wants(name)).map(async ([name, open]) => {
        const page = await open(browser, language).catch((e: unknown) => {
          throw new Error(`${language.play} ${name} failed`, { cause: e });
        });
        await page.waitForTimeout(400);
        await page.screenshot({ path: join(dir, `${name}.png`) });
        await page.context().close();
      }),
      ...Object.entries(TABLET_SCENES).filter(([name]) => wants(name)).map(([name, run]) => run(browser, language, save).catch((e: unknown) => {
        throw new Error(`${language.play} ${name} failed`, { cause: e });
      })),
    ]);
    console.log(`${language.play} done`);
  }
} finally {
  await browser.close();
  await server.close();
}
