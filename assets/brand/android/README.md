Adaptive icon layers for the Capacitor build (milestone 8).

- Background layer: solid #111418. Keep it opaque: HyperOS draws black corners or a
  black ring around a transparent background.
- `ic_launcher_foreground.svg`: release foreground, inside the 72 dp circle that is always visible.
- `ic_launcher_foreground_debug.svg`: orange and blue instead of red and green for `src/debug/res`, so the
  side-by-side debug build is unmistakable on the home screen.
- `ic_launcher_monochrome.svg`: Android 13+ themed icon layer.

`pnpm brand` renders them into `android/app/src/{main,debug}/res`.
