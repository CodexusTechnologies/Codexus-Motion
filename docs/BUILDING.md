# Building Codexus Motion

This guide explains how to run Codexus Motion from source and how to produce the installers for every platform. The same editor code in `src/` powers all of them.

## Requirements

| Tool | Version | Needed for |
| :--- | :--- | :--- |
| Node.js | 24 or newer | Everything |
| Git | Any recent version | Everything |
| Android Studio with JDK 21 | Latest | Android app |
| Xcode on a Mac | 16 or newer | iOS app |
| DevEco Studio | 5 or newer | HarmonyOS NEXT app |

## Run the editor

```bash
npm install
npm run dev        # editor in the browser at http://localhost:5173
npm run desktop    # desktop app window
```

Useful scripts:

| Script | What it does |
| :--- | :--- |
| `npm run build` | Builds the editor into `dist/` |
| `npm run typecheck` | Checks all TypeScript code |
| `npm run dist:win` | Windows installer in `release/` |
| `npm run dist:mac` | macOS disk image in `release/` (run on a Mac) |
| `npm run dist:linux` | Linux AppImage in `release/` |
| `npm run mobile:sync` | Builds the editor and copies it into the Android and iOS projects |
| `npm run harmony:sync` | Builds the editor into the HarmonyOS project |

## Automatic builds on GitHub

Two workflows live in `.github/workflows/`:

* **release.yml** builds Windows, macOS, Linux, Android, iOS and HarmonyOS packages and publishes them on the Releases page. It runs whenever the version in `package.json` changes on `main`, when a version tag is pushed, or by hand from the Actions tab.
* **web.yml** publishes the browser version to GitHub Pages on every push to `main`.

Publish a new version:

```bash
npm version 1.0.1 --no-git-tag-version   # or edit "version" in package.json
git commit -am "Release 1.0.1"
git push
```

One time setting for the web version: open **Settings, Pages** in the repository and set **Source** to **GitHub Actions**.

## Windows

```bash
npm run dist:win
```

The result is `release/Codexus-Motion-Setup-Windows-x64.exe`. To remove the SmartScreen warning, sign the installer with a code signing certificate. The packaging tool signs it automatically when these repository secrets exist: `CSC_LINK` (the certificate as base64) and `CSC_KEY_PASSWORD`.

## macOS

```bash
npm run dist:mac
```

The result is a universal disk image for Apple silicon and Intel. For a release without the first launch warning, sign and notarize it with an Apple Developer ID. Add `CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID` as secrets, remove `"identity": null` from the `mac` section of `package.json`, and set `"hardenedRuntime": true` plus `"notarize": true`.

## Android

```bash
npm run build
npx cap add android                      # first time only
cp -r mobile/android/res/. android/app/src/main/res/
npx cap sync android
npx cap open android                     # opens Android Studio
```

In Android Studio choose **Build, Generate Signed App Bundle or APK**. For Google Play upload an App Bundle (AAB).

Release builds on GitHub are signed with your key when these secrets exist:

| Secret | Value |
| :--- | :--- |
| `ANDROID_KEYSTORE_BASE64` | Your keystore file encoded with `base64` |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore and key password |
| `ANDROID_KEY_ALIAS` | Key alias |

Without these secrets the workflow creates a temporary key so the APK still installs. Add your own key before publishing to a store, because Android only accepts updates signed with the same key.

The same APK installs on Huawei devices with HarmonyOS 2, 3 and 4.

## iOS

On a Mac with Xcode:

```bash
npm run build
npx cap add ios                          # first time only
cp mobile/ios/AppIcon.appiconset/AppIcon-512@2x.png ios/App/App/Assets.xcassets/AppIcon.appiconset/
cp mobile/ios/Splash.imageset/*.png ios/App/App/Assets.xcassets/Splash.imageset/
npx cap sync ios
npx cap open ios                         # opens Xcode
```

In Xcode select the **App** target, choose your team under **Signing and Capabilities**, then use **Product, Archive** to upload to TestFlight and the App Store.

Add these keys to `ios/App/App/Info.plist` (the release workflow adds them automatically): `NSPhotoLibraryUsageDescription`, `NSPhotoLibraryAddUsageDescription`, `NSCameraUsageDescription` and `NSMicrophoneUsageDescription`.

The `Codexus-Motion-iOS.ipa` file on the Releases page is built without a signature, because Apple requires each publisher to sign with their own account. Sign it with your certificate, or install it for personal use with a tool such as Sideloadly or AltStore.

## HarmonyOS NEXT

The `harmonyos/` folder is a native HarmonyOS project (Stage model, ArkTS). It hosts the editor in an ArkWeb view and adds native file import and file saving.

```bash
npm run harmony:sync       # copies the editor into harmonyos/entry/src/main/resources/rawfile/www
```

1. Open the `harmonyos` folder in DevEco Studio.
2. Sign in with your Huawei developer account and let DevEco Studio create the signing configuration (**File, Project Structure, Signing Configs, Automatically generate signature**).
3. Connect a device and press **Run**, or use **Build, Build Hap(s)/APP(s)** to create a package for AppGallery.

The `Codexus-Motion-HarmonyOS-Project.zip` file on the Releases page already contains the synced editor, so it opens in DevEco Studio directly.

## App icons

All icons and splash screens come from `assets/brand/codexus-motion-icon-256.png`. To refresh them after changing the icon:

```bash
python3 -m pip install pillow
python3 scripts/gen-brand-assets.py
```

For the sharpest store icons, replace the master file with a 1024 by 1024 pixel version of the same artwork before running the script.

## How the editor works

| Folder | Role |
| :--- | :--- |
| `src/core/store.ts` | Project model and every editing action (split, trim, keyframes, undo history) |
| `src/core/media.ts` | Importing media, thumbnails, waveforms, autosave in IndexedDB, project files |
| `src/engine/renderer.ts` | Real time compositor and playback clock that keeps video and audio in sync |
| `src/engine/glfx.ts` | WebGL shader for color grading, blur, vignette and chroma key |
| `src/engine/exporter.ts` | Renders the timeline and records MP4 or WebM with the audio mix |
| `src/engine/platform.ts` | Saving files on desktop, web, Android, iOS and HarmonyOS |
| `src/ui/` | The interface components |
