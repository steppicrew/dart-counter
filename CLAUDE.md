# CLAUDE.md: Doublecheck (multi-phone camera scoring)

"Doublecheck" is the working title of the app, used in every user-visible place (manifest, title, store listing). It is a brand name and is not translated. The GitHub repo is still called `dart-counter`.

**Status, 2026-12-27.** The app is public (see "Public deployment") and does: X01, Around the Clock, Cricket, Shanghai and High Score with manual scoring, live scoring with one camera, several camera phones paired by QR code, a tablet as scoreboard, steel and electronic boards, recordings and a log for finding errors. What is confirmed how:

- **Real board, replayed:** the two videos we have of an electronic G-40C are scored correctly (two darts, a bounce-out and a takeout; three darts of which one knocks another). So are both videos of a two-phone game (six darts, a bounce-out and two takeouts).
- **Real steel-tip board, replayed:** five videos of a Winmau Masters Pro on a fence outdoors (2026-12-27). On the day, the app never found that board by itself, and hand alignment was up to 5 mm off. With the fixes since then it is found in nearly every frame, the darts, takeouts and three bounce-outs in the videos are scored plausibly (checked on stills), also when the picture is shifted artificially.
- **Real phones:** on 2026-12-27 four people played on a steel board with two phones and a tablet as scoreboard, and it worked well. Wrong were: some doubles counted as a miss, a 25 as 2, a 1 as 18, a miss for the next player after the darts were pulled out, and nobody noticed that a phone had lost its connection. The fixes (own rings of each board, faint points, `uncovered`, `NO_MISS_MS`, `LostDevices`) are tested on the videos of the outdoor test and in Chromium, not yet on phones; there is no recording of that game.
- **Not confirmed:** a phone hotspot, and those fixes on a phone. Earlier on 2026-12-27 two phones on the same Wi-Fi did not connect after both codes were scanned; the cause is unknown, see "WebRTC without internet".
- **Steel-tip boards matter most** to the people who test; electronic boards come second.

Read this file in full before you write any code, and keep it up to date as decisions change.

## Commands

Node 22 is pinned in `.node-version`; the system Node may be older, so in a fresh shell run `eval "$(fnm env)" && fnm use` first.

```bash
pnpm install
pnpm dev                 # http://localhost:5173
pnpm dev:https           # LAN, self-signed cert, for phones other than the adb one
                         # owner's Android phone: see "Testing on the owner's phone"
pnpm build               # tsc -b + vite build (includes the service worker)
pnpm preview --port 5173 # serve dist/; the service worker only runs here, not in dev
                         # (4173, preview's default, is used by another project's session)
pnpm lint
pnpm test                # vitest, all pure-TS tests
pnpm test:vision         # detector and fusion accuracy on synthetic darts (a few minutes)
pnpm vitest run src/board/geometry.test.ts -t "radial wires"   # one file / one test name
pnpm brand               # regenerate the icons for web, Android and Play (needs Inkscape)
pnpm privacy             # regenerate public/privacy/ after a change to scripts/privacy.ts or CONTACT_EMAIL
pnpm android debug       # build-output/…-debug.apk; also: apk, bundle (signed release). Needs .env
pnpm screenshots         # store screenshots (phone and tablet) and feature graphics (--scene 02-live --lang de for some)
pnpm pass <name>         # a free pass for the web version, see "Android app"; send the link privately
pnpm play:upload --status        # what Play holds. Without --status: uploads; see the script's header
pnpm play:subscription --dry-run # the subscription's prices and trial from .env; without --dry-run: sends them
```

Everything configurable (toolchain, addresses, prices, signing, Play access) is in `.env`, documented in `.env.example`. A password there can be `gopass:<entry>`: Gradle then takes it from the password store, for release builds only. On the owner's computer it always is; never write it back in plain text. **This repository is public, but not open source** (`LICENSE`): all rights are with Stephan Hantigk and zissis2019. `.env` and key files are ignored, never commit them or print their values. The web build needs no `.env`.

Run `pnpm lint`, `pnpm test` and `pnpm build` before every commit. TypeScript stays on 6.0 until typescript-eslint supports 7. New dependencies with install scripts must be approved or denied in `pnpm-workspace.yaml` (`allowBuilds`), or `pnpm add` fails.

## Goal

An app that watches a dart board (steel-tip, or an electronic soft-tip board) with one or more phone cameras and scores each dart automatically.

- **Main product: a PWA** that runs on Android (Chrome) and iPhone (Safari, "Add to Home Screen").
- **Multi-camera:** any number of phones look at the board from different angles. **Three is the target setup** (about 120° apart around the board), two (about 90° apart) are clearly better than one, and one works too. More than three is allowed but gains little. Each phone detects darts in its own view and sends only the result to one **host** phone, which combines the views and keeps score.
- **Works without internet:** phones connect peer-to-peer over local Wi-Fi or a phone hotspot (WebRTC, QR-code handshake, no server).
- **Android app:** the same web app in a thin native shell (Capacitor), sold on Google Play with a subscription for camera scoring (see "Android app"). Later it can also connect phones via **Google Nearby Connections**, for setups with no Wi-Fi and no hotspot.
- **One phone is enough to play:** it is host and camera at once. (This replaced the planned "take a photo after each throw" mode.)

### Non-goals for v1

- Online play against remote players, accounts, cloud sync.
- Native iOS app.

## Stack

- **Vite + TypeScript** (strict mode), **React 19** UI with **Zustand** for app state. Vision, transport and game logic are framework-free TypeScript; React only lives in `src/app/`.
- **vite-plugin-pwa** (Workbox): manifest, offline cache of the whole app.
- Image processing is **plain TypeScript in a Web Worker** (`src/vision/`), not OpenCV.js: what is needed is small, it runs in Vitest unchanged, and it saves about 10 MB of offline cache. Reconsider if the accuracy pass needs more. Later, an optional dart-tip keypoint model with **ONNX Runtime Web** (WASM / WebGPU).
- **WebRTC DataChannels** for phone-to-phone messages. **QR codes**: generate with `qrcode`, scan with `jsqr` on every phone (Safari has no `BarcodeDetector`, and one path is easier to test).
- **Capacitor 8** for the Android app, with small Kotlin plugins of our own. Not 9: its command line needs Node 24. Planned: one wrapping Nearby Connections.
- **IndexedDB** through `idb-keyval` for the running game, past games, saved players, the last alignment and the log. Language and theme are in `localStorage`.
- **Vitest** for tests. There are no end-to-end tests in the repository; browser checks (also two contexts talking over WebRTC) were done with throwaway **Playwright** scripts, see the end of "How single-camera live mode works".
- Package manager: `pnpm`.

**Follows the global `typescript-react-style` skill, except for the package manager:** use pnpm, not Yarn PnP. Capacitor's Android Gradle files reference `node_modules/@capacitor/...` paths directly, which PnP does not provide.

## Board geometry

Store in `src/board/geometry.ts` (millimetres, radius from center, standard steel-tip board; verify against the official WDF/PDC spec):

- Inner bull (50): r = 6.35 · Outer bull (25): r = 15.9
- Treble ring: 99 to 107 · Double ring: 162 to 170
- Segment order clockwise from top: 20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5

Coordinate system, as seen from the front of the board: origin at the bull, **+y towards 20 (up), +x towards 6 (right)**. Each segment is 18° wide, and 20 is centred on +y (spans ±9°). A wrong x direction mirrors the board, so test that (x > 0, y = 0) on the single ring scores 6 and (x < 0, y = 0) scores 11.

`scoreAt(x, y)` in board millimetres is a pure function with full unit tests, including wire edges.

**Exact-wire tie-break** (so tests and code agree; real throws hit a wire this exactly only through measurement noise, which fusion handles by flagging near-wire throws):

- Rings are half-open on the outside: `r < 6.35` inner bull, `r < 15.9` outer bull, `99 ≤ r < 107` treble, `162 ≤ r < 170` double, `r ≥ 170` miss. A point exactly on a ring wire scores the **outer** region.
- Segments are half-open going clockwise: a point exactly on a radial wire scores the segment **clockwise** of that wire (on the 20/1 wire → 1).

## Architecture

```
src/
  app/          React screens: wizard, play, joining as a camera or control center; app/control looks after cameras from afar
  board/        Geometry + scoreAt(), electronic boards, near-wire check (pure)
  game/         X01 (301/501, in and out rules, bust), checkout routes, mini games, autoScore, past games (pure, no DOM)
  camera/       getUserMedia, frame grabbing, zoom, choice of camera, wake lock
  vision/       Workers: finding the board, alignment, measuring its rings, following movement, dart + tip detection
  fusion/       Host-side: group per-camera reports into one throw, combine positions (pure)
  transport/    WebRTC peer and the QR code's content
  protocol/     Message types and their validation
  storage/      IndexedDB: game, past games and players, alignment, log
  native/       What the Android app does differently: sharing, screen, addresses
  subscription/ Who may score by camera; entitlement.ts is pure
  i18n/         German and English
scripts/        Icons, store pictures, privacy policy, Android build, Play upload
android/        Capacitor project with our Kotlin code
store-listing/  Texts and generated pictures for Google Play
```

### Roles

What a user chooses in the wizard. Use these names everywhere, in the app and when talking about it:

| English | German | Code | What it does |
|---|---|---|---|
| Simple mode | Einfacher Modus | `setup.mode: 'simple'` | no cameras, no setup, darts are entered by hand |
| Controller | Controller | `'controller'` | always the host; controls all cameras, doesn't film |
| Master camera | Hauptkamera | `'master'` | a camera that is the host too, when there is no controller |
| Camera | Kamera | `JoinScreen` | only films and sends what it sees |

- **Host** is the technical word for the one device that keeps the game and collects all data: the controller or the master camera. It runs game logic and fusion.
- **Camera:** runs capture + vision, sends detection reports to the host.
- **Display** (in the app: "second screen", only in Settings, not a role of its own): another device linked to the host by the same QR handshake (`#show=…` instead of `#join=…`; the host chooses the role). It shows the score, takes corrections, starts and ends games and looks after all cameras, so that nobody touches the phones that film.
  - **Cameras from afar** (`app/control/`, `protocol/control.ts`): the display sends `control` messages with a camera's number (0 is the host's own); the host passes them on, and `CameraPanel` carries them out: `look`, `find`, `place`, `zoom`, `empty`, `on`, `off`. The answer to `look` is one JPEG (960 px) with the board's five points, as `view` messages of 12 kB. `RemoteCamera` asks once a second while it is on screen. A controller uses the same view directly: `GameControl` is the screen of both, on a controller fed by `PlayScreen`.
  - **Tablets** (`useWide`): with room for it, `GameControl` shows scores, board and all cameras at once. `CameraTile` asks for a picture with every dart and else only every 4 s, because each costs the phone energy; a tap opens the camera large (`RemoteCamera`, every second). Up to three players also see their last turns. The players' rows share the height that the turn and the buttons leave (`--row`, `--rest` in `GameControl.scss`).
  - **Dark screens** (`DarkScreen.tsx`): while there is a controller or a second screen (`controlled`), the cameras' screens go black after 20 s without a touch. They can't be switched off, because the camera stops with the page. The Android app also turns the brightness down.
  - It keeps no game of its own. After every change the host sends the config, the darts and what the cameras do (`game`), and `DisplayScreen` replays them. `Score.tsx` and `useTurn.ts` are shared with the play screen.
  - Every tap goes to the host as a `command`, handled in `PlayScreen` (`onDisplay`). It carries the number of darts the display knew of, and is ignored if that has changed since, so a double tap or a dart seen meanwhile does no harm. Corrections go by the dart's index instead.
  - Commands count only from devices invited as a display. Displays are kept apart from cameras in `hostStore`, so fusion never waits for them.
  - While cameras score, the board on the display is locked until a dart is selected or "Enter by hand" is on. While no game runs, the display shows the form for a new one.

### Screens

- **Wizard** (`app/wizard/`): which role this device has (see "Roles"), how to set it up, then players and rules. The first step offers only simple mode, controller and camera; "Camera" then asks whether another device keeps score already, and only if not does the phone become the master camera. Nobody needs a master camera beside a controller, and people got that wrong when all four roles stood side by side. After a game it starts at the last step. A master camera's own camera opens with the game.
- **Settings** (`SettingsScreen`): name of the device, language, appearance, subscription or pass, log, privacy policy. One screen for the cogwheel in the wizard's first step and for the tile of the start screen, which adds the role and the cameras. The first step itself has only the choice of the role: anything else there was taken for one more role.
- **Appearance** (`themeStore.ts`): dark unless changed; light, or as the device has it. The colours are custom properties, set by the mixins `dark` and `light` in `vars.scss`; never write a colour elsewhere. What lies on the camera's picture stays dark in every theme (list in `global.scss`).
- **Play:** while the camera scores, its picture fills the screen, with the current player and their darts on top and all scores at the bottom. Everything rarely needed is in a `Sheet` behind the cogwheel ("Settings"): connecting and removing cameras during a game, changing this device's role (`RoleChoice`), ending the game; `CameraPanel` puts its own buttons there through a portal (`tools`).
- **Back** (`app/back.ts`): every wizard step, dialog and sheet calls `useBack` and so has an entry in the browser's history; in the Android app `MainActivity` passes Back on to it. During a game and on a connected camera, Back opens the settings, because leaving the page would cut the connections. Use `useBack` for every new screen or dialog that can be left.
- **Aligning needs no hand:** a board found four times in a row in the same place starts the scoring, unless somebody touched the picture or the view is too flat.

### From picture to score

1. **Align** (once per camera position): the app finds the board, or the user drags five points. That gives a homography from board millimetres to picture pixels, saved per phone as the starting point for the next time.
2. **Detect**, on each camera: compare the still board with how it looked before. A new dart gives `{ type: 'dart', xMm, yMm, axisX, axisY, confidence }`, its **tip** in millimetres on the standard board and the direction the dart lies in. Only the tip counts, never the fields the dart covers. When all darts are gone: `{ type: 'takeout' }`. When something flew but no dart is new: `{ type: 'miss' }`.
3. **Fuse**, on the host: reports of all cameras become one stream of darts and takeouts.
4. **Score**: `scoreAt` and the rules of the game.

### How single-camera live mode works today

- `vision/calibration.ts`: the user drags five handles, four onto the outer double wire and one onto the bull; `refineHomography` then snaps to the board's colour edges and refuses if too few match. Handles that somebody placed are then used as they are.
- `vision/findBoard.ts` finds the board without help, in `findWorker.ts`, and places the handles: it tries very many rough views on a small picture, looking for twenty light and dark fields in turn, and lets `refineHomography` decide. It assumes an upright board (less than half a segment of roll).
- **Real boards are painted differently from the rules:** thick bright wires and wider rings move all edges of one ring by the same 1.5 to 2.5 mm. So `refineHomography` judges each group of edges by its own median (`matchShare`) and takes that shift out before the last fits (`evenOut`). The renderer's `bold` board covers this.
- **Every steel board is measured** (`measureRadii` in `vision/boardColours.ts`), each time the alignment is checked on the empty board: a border is the middle of its wire. On a Winmau Masters Pro the double ends at 171.2 mm and the 25 at 17.4 mm, which by the rules would be a miss and a 2. `toStandard` maps positions with these radii onto the standard board, as for electronic boards. So nobody has to photograph or choose a board.
- **The alignment keeps correcting itself:** the detector refines it on the first view, after each takeout and every 5 s while the board is empty (`polish`), and searches the board if it doesn't fit at all. While aligning, the outline follows the board until the user drags a point.
- `vision/register.ts` follows small movements of phone or board (Lucas-Kanade on the top view, against the empty board). Without it every wire looks like a change after a step on the floor. `refineHomography` is only the fallback for bigger nudges.
- **Electronic boards** (`board/electronic.ts`): grey and black fields without red and green, and other ring radii. The user picks the kind while aligning; it selects the edges to look for, and `toStandard` stretches positions onto the standard board, so `scoreAt` and everything on the host stay the same. The radii and the 4 mm wide black webs between the fields were measured on a photo of a G-40C. Soft tips are black and often invisible on a dark field, so `followSoftTip` follows them by faint contrast, or adds the usual length.
- **Dark darts on black fields** leave only pieces: rings, edges and the point. `reachTip` looks for them beyond the end of the stem, first in a wide cone for what is clear, then close to the new line for what is faint, which may also be a shadow. Steel boards only.
- **A steel point in a black field** is too faint for the mask, which then ends at the wire or at the barrel. `followSteelPoint` follows it by a contrast of a few grey levels; if nothing shows, it adds most of the usual length and lowers the confidence. On light fields it asks for much more contrast, or it would follow the shadow.
- **Darts that were in the view taken for the empty board** look like new ones when they are pulled out. `isUncovered` notices that the field's own colour came back (`uncovered`, no event).
- **Motion** is judged on 4 mm cells within 190 mm of the bull, each compared with its neighbourhood, so noise, shaking and a blinking display don't count. Little motion that never ends doesn't stop the detector for longer than 1.5 s. `stress.test.ts` covers all of that; run it after any change to thresholds.
- **Nothing counts until it is seen twice** (`CONFIRM_MS`): the board can be looked at in the very frame in which a dart strikes, blurred and swinging, and one dart then looks like two. It is enough that the dart itself looks the same, because on a slow phone the next dart may be there before the first is confirmed.
- **A dart knocked by the next one** changes too. `isNudge` recognises it: its change lies mostly where that dart was before, and both ends lie on it.
- **A phone or board that moved further** than `register` can follow: after 1.5 s of a blocked but still view, the detector runs `findBoard` itself (at most every 4 s) and goes on (`realigned`), keeping the turn. From the new place, darts already in the board cover other parts of it, so they are looked up again (`findKnown`) and don't count as new. If the board can't be found, or more than a quarter of its edge is cut off, the state is `noBoard`: a red warning on that phone and on the host.
- **A takeout** is also seen when the reference is out of date: after a hand, it is enough that the board is back where the darts were (`GONE_SHARE`). The number of darts a camera reports is not limited: a phone that missed one takeout once stayed silent for the rest of the game. The host also sends `cleared` after each takeout, and a camera that still believes in darts starts afresh.
- **Throws that leave no dart** (`vision/missWatch.ts`): the detector only compares still views, so `watchSmall` looks at every video frame at 180×320, on the main thread. A throw is a stir that is at the board within 0.2 s and over within 1.9 s; hands come in slowly, cover whole cells or stay; flicker never changes a whole cell. If the detector then sees no new dart, it was a miss. The thresholds come from four recordings (13 throws, two of them bounce-outs, and three takeouts). Out to 650 mm from the bull (`lookFar`) only something small and very short counts, because people move there; no recording has such a throw yet. Touching the phone, a hand at the board in the last 3 s, a shaken phone, a switched lamp, the camera adapting to the light (a little in very many cells) and an arm that is taken away don't count.
- **Electronic boards are compared on a smoothed picture** (`smooth`), because their fields are full of dark holes in which a dark barrel disappears. `SHADOW_RATIO` is stricter there: only what keeps 60 % of the light is a shadow.
- **Recording** (`app/camera/recorder.ts`, "Settings" > "Record"): saves the camera's video and a text file with the alignment and every reading, to replay failures. The two are shared one by one (`RecordingFiles.tsx`) and kept until the user lets go of them. Recordings show people's homes: never commit them, this repository is public.
- **Log** (`storage/diary.ts`, "Share log"): always on, text only, never pictures or player names, the last 3000 lines, kept in IndexedDB. The host's log holds everything: what each camera reported, when it arrived, what fusion counted, what was entered, and what the player corrected (which is the truth to compare with). Camera phones send their own lines (alignment, what they saw) as `log` messages, and keep a copy.
- `app/camera/AlignOverlay.tsx`: two fingers enlarge the view (a CSS transform; the frames for detection are untouched), and the camera's own zoom and the choice of camera appear where the browser offers them. The bar and the hints lie on the picture, and one finger pulls it out from under them. While scoring (`.is-live`), the picture fills the screen on the host and on camera phones, and `boardView` centres the board in the part that nothing covers. A view less than 30° off the front gets a warning, because tests lose darts there.
- `vision/detector.ts`: warps each frame to a top view in mm (0.8 mm per pixel), waits until it is still, and compares with the last still view. Exposure changes, shadows and sub-pixel jitter are filtered out. A dart is the longest straight run across all changed pieces, because wires and same-coloured fields cut it up. The tip is the end nearer the camera, since everything above the board plane is displaced away from it. The camera therefore needs an oblique view (about 45°); straight from the front the dart hides its own tip. Known weak spot: a steel point lying along a wire of the same grey is partly lost, and the tip can be 20 mm off; a second camera angle is the real fix.
- `vision/testing/render.ts` draws the synthetic frames. To test the whole app without a board, render a sequence to MJPEG (`yuvj420p`, or Chrome shows green) and start Chromium with `--use-fake-device-for-media-stream --use-file-for-fake-video-capture=<file>`. For several phones, use one browser context per phone and replace `getUserMedia` with a canvas stream that the test script draws on (scenes and the other phone's QR code); still call the real one too, or Chrome hides the local address.

### Games

`game/games.ts` puts all games behind one interface (`GameConfig`, `GameState`, `replay`, `correctDart`); screens, cameras and displays use only that and `isX01` where X01 differs. A config without `game` is X01, because games saved earlier have none.

- `game/minigames.ts`: Around the Clock, Cricket, Shanghai (7 rounds) and High Score (8 rounds), for one or more players. Every turn is three darts unless the game is won (`checkout`), so takeouts and misses work as in X01.
- If several lead after the last round, only they play on, round by round, until one is ahead.
- To add a game: its name in `MINI_GAMES`, its rules in `replayMini`, the texts under `games` and `setup.rules` (`ModesScreen` lists it by itself), and how the list of past games shows it (`standings`, `HistoryScreen`). The protocol checks names against `MINI_GAMES`; an older display ignores a game it doesn't know, so it keeps showing what it showed before.

### Start screen

`app/HomeScreen.tsx` is the wizard's last step and shows everything about the next game: one screen per tile of the bar at the bottom (`HOME_TABS` in `homeStore.ts`).

- **Play** (`SetupScreen`) is only X01, ready to start, with the rules folded away. The other games are in **Other games** (`ModesScreen`), each with its own start button. Keep the first screen this short: new options belong in a tile.
- **Settings** has the device's role and the connected cameras too, the same as behind the cogwheel during a game.
- **Who plays** is set with `PlayerPicker`: all saved names with a tick for those in the next game, whichever it is. It is folded into `NextPlayers` on the screens that start a game, so that players can change between two games without leaving them, on a second screen, and is open under **Players**, the only place where names are removed. They throw in the order they were ticked. An empty string in `setup.players` is a player without a name.
- The line under the start button names this device's role and leads back to the choice, where a second device joins.
- The bar is not there during a game. `--bottom-bar` is its height, for whatever is fixed to the bottom.

### Misses, bounce-outs and busts

Handled in `game/autoScore.ts` and `PlayScreen`:

- **Dart bounced out or flew past the board:** the cameras report a `miss`, which counts as 0 and is always `unsure`. A dart that any camera finds in the board wins over it. With two or more cameras that see the board, at least two and at least half of them must have seen it fly. For 5 s after a takeout misses are ignored (`NO_MISS_MS`).
- **A miss no camera saw** (far beside the board, for example): when the darts are pulled out after fewer than three, the rest of the turn is filled with misses. The play screen says so, so that nobody throws a fourth dart.
- **All three missed:** if the cameras saw it, the next player's turn begins at once, because there is nothing to pull out. Else the player taps "Turn over, remaining darts missed" (`play.restMissed`).
- **Bust or checkout:** the turn is over after one, two or three darts. Never fill it with misses. Darts still thrown before the takeout are ignored, so they don't go to the next player.
- **A dart falls out by itself:** not a takeout, because no hand was in the picture (`HAND_SHARE` in the detector). The turn goes on. The dart keeps its score until the player corrects it.
- Three darts entered by hand leave the cameras waiting for a takeout they may never see: "Darts are out, next player" (`play.boardCleared`) is the way out.

### Past games and saved players

- `game/history.ts` (pure), `storage/history.ts`, `app/historyStore.ts`. Only on the host; displays and cameras keep nothing.
- A past game is `{ startedAt, endedAt, config, darts }`, and the list replays it, so no result is stored. A game that can't be replayed is left out of the list, not deleted. The last 200 are kept.
- `gameStore` saves a game the moment it is won (many close the app then) and takes it back if the last dart is undone or corrected. A game ended early is saved too, from three darts on.
- A name is saved as soon as it is added. "Player n" is not a name.
- Every change starts from what is stored (`update`), so lists that couldn't be read are never overwritten.

### Fusion on the host

`fusion/combine.ts` (one dart, N positions) and `fusion/fusion.ts` (grouping over time), both pure.

- Phones do not need synced clocks. The host groups reports by **its own arrival time**: a throw is complete when every camera that can see the board has reported it, or after 1.5 s (3.5 s for a camera that still sees movement). A camera that misses the dart is not needed. A camera reports each dart once, so a second report from the same camera is another dart, however close, unless it came from the same picture and another camera saw only one. A report from a camera that hasn't seen the throw yet is that dart if it comes within 4 s, **wherever it places it**, or later within 25 mm. A throw that is still open comes first, though, and such a late report goes to the next dart if that turns out to be closer (`takeBack`): in a game on 2026-12-29 a camera's report was lost to the dart before, which only the other camera had seen. (Until 2026-12-25 a late report further off counted as a second dart.) Two reports from one picture within 5 mm are one dart.
- Nothing in fusion, transport or the protocol may assume a fixed camera count. Write the code for N cameras and test it with 1, 2, 3 and 4.
- **A camera knows the line a dart lies on much better than where on it the tip is** (about 0.8 mm against 4 mm). So each report carries the axis direction, and the position is a least-squares crossing of the lines, weighted by confidence. This replaced the planned vote on the scoring field.
- With **three or more** cameras, one that contradicts the others is dropped. With **two** that contradict each other, the crossing of their lines counts if it is within 20 mm of one of the tips (the other took the wrong end), else the more confident camera. Never the average, and always flagged `unsure` for one-tap correction. So is every throw near a wire: 2 mm with one or two cameras, 1 mm with more. **A log can be replayed** through `Fusion` (its `state`, `report` and `lost` lines), and gives what was counted then; the `corrected` lines are the truth. The game of 2026-12-29 (90 darts, two cameras, 15 corrected) is what these rules were checked with.
- A **takeout** counts when all cameras that saw darts report it, or half of them after 2 s.
- Cameras exactly opposite each other see the dart on nearly the same line and gain little. About 90° apart is best for two.
- A **miss** waits up to 3 s for the other cameras, see "Misses, bounce-outs and busts".
- `fusion/accuracy.test.ts` compares camera sets (`pnpm test:vision` prints them). 60 synthetic darts on a steel board, 2026-12-25: one camera 90 % right score, two opposite 90 %, two at about 120° 100 %, three 98 %. On an electronic board one camera gets 85 % and two get 95 % (`electronic.test.ts`).
- The user can always tap the board image to correct a dart. Corrections are in the log.

### Transport layer

Today there is one implementation, `Peer` in `transport/peer.ts`: one WebRTC connection to one phone, with `invite` / `join` / `accept` for the handshake, `send`, `close`, and `onMessage` / `onAlive` callbacks. `app/link/hostStore.ts` holds the host's peers and feeds fusion; it lives outside React so that a rematch doesn't mean pairing again. When Nearby is added (milestone 8), extract an interface from `Peer`: only the handshake differs.

- `local`: host and camera on the same phone needs no transport; its reports go straight into fusion (`reportOwn`).
- `webrtc`: default, works in the PWA on Android and iPhone, and mixed.
- `nearby`: only available in the Capacitor Android build. Feature-detect with `Capacitor.isNativePlatform()` and the plugin's presence.

Messages are small JSON (a few hundred bytes per throw), with a `v` protocol version field. Types: `ping`, `device` (camera or display to host: its name), `unlock` (the same way: it has a subscription or a pass), `state`, `event`, `log` (camera to host), `view` (camera to host to display), `turn`, `cleared` and `controlled` (host to camera), `control` (display to host to camera), `cameras` (host to display), `game` (host to display, up to some 10 kB in a long game, with player names) and `command` (display to host). Unknown messages are ignored, so an older version keeps working when a type is added. Pictures are only sent when a display asks for them (`view`), and only between linked devices; the privacy policy says so.

### WebRTC without internet (QR handshake)

- No STUN/TURN server (`iceServers: []`). Phones must be on the same local network: a Wi-Fi router, or **one phone acting as hotspot** (mobile data can be off). Browsers cannot create true ad-hoc or Wi-Fi Direct networks, so the hotspot is the "no Wi-Fi" answer for the PWA.
- Handshake: host shows a QR with its offer, the camera scans it and shows a QR with its answer, the host scans that. The offer QR is a link (`#join=…`), so the phone's own camera app opens the app directly. `transport/signal.ts` sends only the parts of the SDP that differ (about 170 characters with the link) and fills in the rest from a template. An invitation works once.
- Keep a camera stream open **while** creating the peer connection. Chrome and Safari only expose real local IP candidates (instead of `.local` mDNS names) after media permission is granted, and mDNS may not resolve on a phone hotspot.
- **When it fails:** `compareNetworks` compares the addresses in both codes, so the app can say that the phones are on different networks; else it suggests a VPN, a Wi-Fi that keeps devices apart, and the hotspot. The log has the networks (without the last part of the address) and the ICE states as `networks`, `ice` and `connection`. Ask for it. Waiting up to 90 s before scanning the answer is no problem in Chromium.
- **Devices have names** (`storage/device.ts`): "iPhone", "iPad" or "Android" until somebody types another, kept on the device itself. `CameraBar` shows all cameras with their state on the host and on displays. A random id tells the host that a newly paired device replaces a lost one. Names are not written to the log.
- An iPhone can't open a second camera without ending the first, so the scanner shares the one that is running (`borrowCamera`).
- One DataChannel per camera, ordered + reliable. Both sides ping every 2 s; after 7 s of silence the camera counts as lost and fusion stops waiting for it. The warning stays on the host (`LostDevices`, with a button to pair again) and on displays until the device is back or the players go on without it.
- Two real phones were paired on 2026-12-25. Still to test systematically: home Wi-Fi, Android hotspot, iPhone Personal Hotspot, with Android + iPhone mixed. Some hotspots isolate clients from each other; document which ones work.

### Nearby Connections (Android build only, not started)

- A PWA cannot use Nearby Connections. The Android build is the same web app wrapped with **Capacitor**, plus a custom Capacitor plugin in Kotlin (`android/.../NearbyPlugin.kt`) that exposes advertise, discover, connect, send bytes and events to JavaScript. `NearbyTransport` implements the interface extracted from `Peer`.
- Use `Strategy.P2P_STAR` (host advertises, cameras discover and connect). Send messages as `BYTES` payloads.
- Handle runtime permissions per Android version (Bluetooth scan/advertise/connect, `NEARBY_WIFI_DEVICES` on Android 13+, location on older versions). Check the current Nearby Connections docs for the exact list.
- The Android build also keeps WebRTC, so an Android app user can still play with iPhone users over Wi-Fi or hotspot.
- A TWA (Trusted Web Activity) is not enough here, because it cannot call native APIs from the web page.

### iPhone / Safari limits to design around

- Less camera control (focus, exposure, frame rate) than on Android. Use what `getCapabilities()` offers and degrade gracefully.
- Use the Screen Wake Lock API to keep camera phones awake (`keepAwake`). A warning where it is unavailable is still to do.
- Camera stops when the PWA goes to background. Detect this and show "camera paused" on the host.

## Testing without an iPhone or a dart board

The owner has an Android phone, but **no iPhone and no dart board**. A contributor tests the public version with an iPhone, an Android phone and an electronic board (G-40C). Every round with them takes time, so find as much as possible without:

- **Something was counted wrongly:** ask for the host's log ("Settings" > "Share log") after the player corrected the dart. If that isn't enough, ask for a recording (video and text file) from each phone, and replay it through `findBoard` and `Detector`.

- **iPhone:** only friends can test, so iPhone checks are rare and batched at milestone ends. Until then, use Playwright's WebKit engine for layout and logic (it does not cover the camera, PWA install or iOS Safari quirks), and stick to well-supported APIs with feature detection. A diagnostics screen (what the device supports, with a "copy report" button) was planned and is not built. iPhone testers need the app on a public HTTPS URL (static hosting), not a LAN dev server.
- **No board:** `vision/testing/render.ts` draws **synthetic frames**: the board with darts at known positions, seen by a known camera, with noise, lighting changes and shadows. This gives exact ground truth, so `pnpm test:vision` can measure error in mm. Real boards still show what the renderer doesn't: the holes in electronic fields, swinging and knocked darts, motion blur. A printed full-size board (paper, 451 mm) on a wall is a cheap step towards real images of a steel-tip board. Real recordings can't be committed (see "Recording"), so what they teach has to become a synthetic test.

## Android app

The web app in a Capacitor shell, package `de.steppicrew.doublecheck` (permanent). `vite build --mode android` writes `dist-android/`, without the service worker. The version is in `package.json`: `version` and `androidVersionCode`; raise the code for every upload.

- **What is sold:** scoring by camera. Entering darts by hand, joining as a camera and the second screen are free. **One device of the group with a subscription or a pass is enough**, whatever its role: a linked one tells the host (`unlock` message), which believes it. Faking that is easy and accepted; the check runs on the user's device anyway.
- **On the web too:** nothing is sold there, so a group needs a device with the Android app and a subscription (planned: an iPhone app). `useSubscription().unlocked` is the only question the UI asks (`LockNotice`), and `hostStore` drops what cameras report without it. Once true it stays until the app is started again, so nothing ends a running game. `pnpm dev` is unlocked; add `?locked` to see the lock.
- **Passes** (`subscription/pass.ts`): free camera scoring on the web for people we trust, as a signed link or code, checked offline. `pnpm pass <name> [--until YYYY-MM-DD]` makes one with the owner's key (`PASS_KEY_FILE`). The web version only, because app stores don't want codes that unlock things.
- **No server.** Google Play runs the trial (so a new install doesn't start a new one) and `SubscriptionPlugin.kt` asks the Play Store app. If that can't answer at all, the last answer counts for 30 days (`entitlement.ts`). Somebody determined can fake it; that is accepted.
- **Plans:** product `camera`, base plans `yearly` and `monthly`, each with the offer `trial`. The app shows whatever prices Play reports. Never write prices or trial lengths into texts.
- **Debug build:** Play doesn't know its package, so `DemoStore.kt` sells demo plans; `adb shell pm clear` ends the demo. Things that must not reach a release live in `src/debug` with an empty twin in `src/release`.
- **System bars:** `keepClearOfSystemBars` in `MainActivity.kt` gives the page only the space between them, so `env(safe-area-inset-*)` is 0 in the app and only matters in the PWA. What is behind them and their icons follow the app's own theme, never the phone's (`colourBars` in `native/screen.ts`); until the page has loaded, both are set for dark. Android's own veil under the navigation buttons follows the phone, so it is switched off (`colourBehindBars`).
- **What a WebView lacks:** sharing and downloads (`native/share.ts`) and a reliable wake lock (`native/screen.ts`). QR codes for other devices carry `WEBSITE_URL`, because the app's own address is `https://localhost`.
- **targetSdk stays 36** until pairing is tested with 37: from there on, Android 17 asks for a permission before an app may reach the local network.
- **Privacy:** `scripts/privacy.ts` promises no telemetry, no backup and no server. Billing's telemetry library is therefore excluded in `build.gradle`. Check the policy with every new dependency or permission.
- **Tested** on 2026-12-27 on the owner's phone: camera, demo purchase and live scoring of rendered pictures (injected over CDP in place of the camera). The wizard, Back, scoring in both roles and pairing with Chromium over Wi-Fi work there too, and so does buying and cancelling through Play with a test card. Not tested: a real board in the app, and pairing two phones in the app.

## Public deployment (GitHub Pages)

`.github/workflows/pages.yml` lints, tests, builds and publishes every push to `main` to https://steppicrew.github.io/dart-counter/. A merge to `main` is therefore a release. Nothing checks pull requests, so run lint, tests and build before merging. (Settings > Pages > Source is set to "GitHub Actions"; only a repository admin can change that.)

- The site lives under `/dart-counter/`. Only the workflow passes `--base`, so dev and preview stay at `/`. Never hard-code root paths such as `/icon.svg` in TypeScript; use `import.meta.env.BASE_URL`.
- **Test version:** the branch `next` is published at https://steppicrew.github.io/dart-counter/next/, for trying out big changes without disturbing the real one. A push to `next` runs `next.yml` on that branch, which starts `pages.yml` on `main`; that builds both, without tests for `next`. **Rebase `next` on `main` before every push**, then `git push --force-with-lease origin next`. `--mode next` gives it its own name and storage, because both share one address. Delete the branch on GitHub to take it offline (with the next deployment).
- To check that build locally: `pnpm build --base /dart-counter/`, then `pnpm preview --base /dart-counter/ --port 5173`.

## Testing on the owner's phone

Read the global `android-device-testing` skill first. The same lessons are written up for a native app in `../health-connect-view/CLAUDE.md` ("Testing on hardware"). The phone is a Xiaomi on HyperOS: **no input injection** (`adb shell input` tap/keyevent/Back all fail), no `settings put`, no `wm size`, no forced rotation. `am start`, `adb exec-out screencap` and Chrome's DevTools socket work.

**The phone is shared with other Claude sessions** (for example `shotsnap`, another PWA). Before using it, ask them over SendMessage and agree on a slot. Afterwards, remove your forwards and tell them you're done.
- Ports: this project uses `adb reverse` **5173** and CDP forward **9333**. `shotsnap` uses 5174 and 9334.
- An emulator (`emulator-5554`) is often attached and belongs to neither. Always pass `-s <phone serial>`.
- Never run `adb kill-server`: it drops every other session's forwards.
- **If `adb devices` lists no phone but `lsusb` shows the Xiaomi**, another session's adb server has claimed the USB device. Only one server can own it. On 2026-12-21 that was a server on port 5038, started by the `beercounter` session. Find it with `ps -eo pid,args | grep "adb -L"`, then add `-P <port>` to every command below. Don't kill it.

**PWA phase (until the Capacitor build, milestone 8):**

```bash
P=<phone serial>                       # from `adb devices -l`
pnpm build && pnpm preview --port 5173 # or `pnpm dev` for hot reload (no service worker)
adb -s $P reverse tcp:5173 tcp:5173    # http://localhost:5173 on the phone is a secure context
adb -s $P shell am start -a android.intent.action.VIEW -d http://localhost:5173/ com.android.chrome
adb -s $P forward tcp:9333 localabstract:chrome_devtools_remote_$(adb -s $P shell pidof com.android.chrome)
curl -s localhost:9333/json            # Chrome's tabs, each with a webSocketDebuggerUrl
adb -s $P exec-out screencap -p > shot.png
# when done:
adb -s $P reverse --remove tcp:5173; adb -s $P forward --remove tcp:9333
```

- On this phone the generic `chrome_devtools_remote` socket accepts the forward, but HTTP requests to it hang. Use the PID-specific socket shown above, and forward it again after Chrome restarts. Chrome has the owner's own tabs open, so attach only to the tab whose URL is `http://localhost:5173/`.
- Drive and inspect the page over **CDP** from a small Node 22 script (global `WebSocket`): `Runtime.evaluate` with `returnByValue: true` for state and console checks, `Page.captureScreenshot` for the page only, and `Input.dispatchTouchEvent` for taps inside the page. CDP input goes through Chrome, not Android's input system, so the injection block doesn't apply.
- To open a screen directly, use the **dev-only URL parameter** `?screen=setup|options|camera|phone|devices|game|play|win|clock|cricket|shanghai|highscore|history|modes|players|settings` (`src/app/devNav.ts`; `play`, `win` and the names of games start a demo game). It only works with `pnpm dev`: production builds drop it because `import.meta.env.DEV` is a compile-time `false` there. Check with `grep -l URLSearchParams dist/assets/*.js` (no match = gone). Navigate with `Page.navigate` or `am start`, and add a case to `devNav.ts` for every new screen.
- Anything outside the page needs the owner, and you must tell them exactly what to tap: "Add to Home screen", the camera permission prompt, Chrome menus, Back, turning the phone.
- To seed state, write `localStorage` or IndexedDB with `Runtime.evaluate`, then `location.reload()`.
- **A service worker from a `pnpm preview` run keeps controlling `localhost:5173`** and serves the old build even after you switch to `pnpm dev` on the same port. It shows up as "my change isn't there". Clear it over CDP: `navigator.serviceWorker.getRegistrations()` → `unregister()` on each, `caches.keys()` → `caches.delete()` on each, then reload.
- The running game is in IndexedDB (`keyval-store` / `keyval`, key `doublecheck.game`). Each tapped dart has `xMm`/`yMm`, so you can read tap accuracy from the phone instead of asking the owner.

**Android app:** the debug build is `de.steppicrew.doublecheck.debug`, "[D] Doublecheck", with an orange/blue icon, and is installed since 2026-12-27.

```bash
pnpm android debug && adb -s $P install -r build-output/doublecheck-*-debug.apk
adb -s $P shell am start -n de.steppicrew.doublecheck.debug/de.steppicrew.doublecheck.MainActivity -e screen play   # setup | play | win
adb -s $P forward tcp:9333 localabstract:webview_devtools_remote_$(adb -s $P shell pidof de.steppicrew.doublecheck.debug)
```

Never uninstall it; use `pm clear` instead.

## Milestones

1. **Skeleton** (done): PWA, `board/` geometry and `scoreAt()`, X01.
2. **Manual scoring** (done): tap the board to enter darts.
3. **Single camera, photo mode** (dropped): live mode made it unnecessary.
4. **Single camera, live mode** (done, being improved with tests on a real board).
5. **Transport + pairing** (done over WebRTC). Open: a phone hotspot without internet.
6. **Multi-camera fusion** (done). Open: confirming the fixes with several real phones. Per-camera debug views were replaced by the log.
7. **Accuracy pass** (next): use recordings and logs from real boards, measure accuracy per segment area (especially treble 20 cluster), tune. Add an ONNX tip-detection model only if classic CV is not good enough.
8. **Android app** (shell, subscription and store listing done, see "Android app"). Open: release on Play, Nearby plugin, `NearbyTransport`, transport interface, transport picker in Setup.
9. Cricket and other games (Cricket, Around the Clock, Shanghai and High Score are done), statistics, history export.

## Languages (i18n)

German and English, via i18next + react-i18next, both bundled (offline, no loading step).

- `src/i18n/en.ts` is the source: add every new key there first. `de.ts` is typed as `Messages` (same shape as English), so a missing or extra key fails `tsc`; `messages.test.ts` also catches empty strings and `{{placeholders}}` that differ between languages. `t('…')` keys are type-checked.
- All UI text goes through `t()`. ESLint rejects letters in JSX text and in `aria-label`/`title`/`alt`/`placeholder` literals. The app name is the `APP_NAME` constant, never translated; language names in the picker are shown in their own language.
- German addresses the reader as **"du"** (casual, like the game: "Wirf deinen ersten Dart"), never "Sie". Capitalise "du"/"dein" only at the start of a sentence.
- Plurals use i18next's `_one`/`_other` keys with a `count` option, as in `win.stats_one`. Never build plurals by hand.
- Starting language: the choice in the settings, or by default ("as the device", nothing stored) the first supported browser language by base code (`de-AT` → de), else English. The choice lives in `localStorage` (not IndexedDB) because it must be known before the first render.
- A third language: add it to `LANGUAGES` in `languages.ts`, add `<code>.ts` typed as `Messages`, and register it in `resources` in `i18n.ts`. Languages with plural categories other than one/other (e.g. Polish) will need the `Messages` type loosened for `_few`/`_many` keys.
- The store listing (`store-listing/`), its pictures and the privacy policy exist in both languages too.

## Conventions

- TypeScript strict. `board/`, `game/`, `fusion/` and `protocol/` have no DOM or camera dependency, so they run in Vitest without a browser.
- All board positions are in millimetres in the board coordinate system (origin at the bull, +y towards 20, +x towards 6; see Board geometry). Pixels only exist inside `camera/` and `vision/`.
- Every protocol message is a typed, versioned union in `protocol/`. Validate incoming messages; never trust a peer blindly.
- Check vision changes with `pnpm test:vision`, which prints hit rate and mean position error in mm (synthetic frames only).
- Camera access needs a secure context. On the owner's Android phone use `adb reverse` and `http://localhost:5173` (localhost counts as secure, no certificate needed; see "Testing on the owner's phone"). Other phones on the LAN use `pnpm dev:https` (self-signed via `@vitejs/plugin-basic-ssl`; accept the warning once). A locally trusted CA such as mkcert does not help here, because every phone would need the CA installed.
- Test on the owner's Android phone before calling a milestone done. iPhone testing is batched (see "Testing without an iPhone or a dart board").
- No analytics and no runtime network requests other than peer connections and loading the app. (The Android app asks the Play Store app on the phone about the subscription.)
- Commit small, with clear messages. Keep this file updated when an architecture decision changes.
