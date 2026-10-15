# Steam Tracker — Android (Kotlin)

Native Android client (Jetpack Compose) for the Steam Achievement Tracker API.

## Prerequisites

- [Android Studio](https://developer.android.com/studio) (bundled JDK 17+ is fine)
- Android SDK 35
- API running (`bun run dev:api` or Docker) reachable from the emulator/device

## Setup

```bash
cd apps/android
cp local.properties.example local.properties
# Edit sdk.dir and api.base.url if needed
```

Default `api.base.url` is `http://10.0.2.2:3001/` (Android emulator → host localhost).

On a physical device, set your machine’s LAN IP, e.g. `http://192.168.1.10:3001/`.

## Build debug APK

```bash
export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"  # macOS + Android Studio
./gradlew :app:assembleDebug
```

APK path:

`app/build/outputs/apk/debug/app-debug.apk`

## Install

```bash
# Emulator or USB device with debugging enabled
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Or copy the APK to the phone and open it (allow install from unknown sources).

## Open in Android Studio

**File → Open** → select `apps/android`.

## MVP screens

- Login / Register
- Link Steam ID
- Dashboard (+ sync all)
- Games list / search / add / remove
- Game detail + achievement filters + sync
- **Ebooks** — library + PDF/album reader + progress sync + mark read/unread  
  (upload / rename / delete ยังทำบนเว็บ)

## GitHub Release (Actions)

Push a tag matching `android-v*` — CI builds a release APK and attaches it to a GitHub Release.

```bash
# on main (or your release branch), after pushing commits:
git tag android-v0.1.0
git push origin android-v0.1.0
```

Then open: `https://github.com/<owner>/<repo>/releases`

### Optional secret

| Secret | Purpose |
|--------|---------|
| `ANDROID_API_BASE_URL` | API origin baked into the APK (must end with `/`). Default: `https://st-achievement.ctk-playground.cc/api/` |

Repo → **Settings → Secrets and variables → Actions → New repository secret**

### Notes

- Workflow: [`.github/workflows/android-release.yml`](../../.github/workflows/android-release.yml)
- APK is signed with the **debug keystore** for sideload (fine for personal/GitHub distribution; not for Play Store)
- Tag format: `android-vMAJOR.MINOR.PATCH` (e.g. `android-v0.1.0`) so `versionName` / `versionCode` are derived automatically
