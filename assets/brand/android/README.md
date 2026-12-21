Adaptive icon layers for the Capacitor build (milestone 8).

- Background layer: solid #111418. Keep it opaque: HyperOS draws black corners or a
  black ring around a transparent background.
- `ic_launcher_foreground.svg`: release foreground, inside the 66 dp safe zone.
- `ic_launcher_foreground_debug.svg`: orange/blue ring for `src/debug/res`, so the
  side-by-side debug build is unmistakable on the home screen.
- `ic_launcher_monochrome.svg`: Android 13+ themed icon layer.

Import with Android Studio's Image Asset tool. Regenerate with `pnpm brand`.
