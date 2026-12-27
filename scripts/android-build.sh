#!/usr/bin/env bash
# Builds the Android app into build-output/.
#
#   scripts/android-build.sh debug    # .apk "[D] Doublecheck", package ….debug, demo subscription
#   scripts/android-build.sh apk      # release .apk
#   scripts/android-build.sh bundle   # release .aab for Play
#
# Toolchain, addresses and signing come from .env (see .env.example).
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
TARGET="${1:-debug}"

[ -f .env ] || { echo "No .env: copy .env.example and fill it in." >&2; exit 1; }
set -a; . ./.env; set +a
if command -v fnm >/dev/null 2>&1; then eval "$(fnm env)"; fnm use >/dev/null; fi

case "$TARGET" in
  debug)  MODE=android-debug; TASK=assembleDebug;   SRC=apk/debug/app-debug.apk;        SUFFIX=-debug.apk ;;
  apk)    MODE=android;       TASK=assembleRelease; SRC=apk/release/app-release.apk;    SUFFIX=.apk ;;
  bundle) MODE=android;       TASK=bundleRelease;   SRC=bundle/release/app-release.aab; SUFFIX=.aab ;;
  *) echo "unknown target: $TARGET" >&2; exit 2 ;;
esac
if [ "$TARGET" != debug ]; then
  [ -f "${ANDROID_KEYSTORE_FILE:-}" ] || { echo "ANDROID_KEYSTORE_FILE in .env is missing: a release must be signed." >&2; exit 1; }
fi

OUT="build-output/doublecheck-$(node -p "require('./package.json').version")$SUFFIX"
pnpm exec tsc -b
pnpm exec vite build --mode "$MODE"
pnpm exec cap sync android
(cd android && ./gradlew --quiet "$TASK")
mkdir -p build-output
cp "android/app/build/outputs/$SRC" "$OUT"
# R8's mapping: Play needs it for readable crash reports.
if [ "$TARGET" != debug ]; then cp android/app/build/outputs/mapping/release/mapping.txt "$OUT.mapping.txt"; fi
echo "→ $ROOT/$OUT"
