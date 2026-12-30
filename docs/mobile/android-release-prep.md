# Android Release Prep

## Open in Android Studio
Open this folder in Android Studio:
- `frontend/android`

## Required Local Setup
- JDK: Android Studio bundled JBR
  - `C:\Program Files\Android\Android Studio\jbr`
- Android SDK:
  - `C:\Users\MJ\AppData\Local\Android\Sdk`
- Signing config:
  - `frontend/android/key.properties`
  - `frontend/android/keystore/fixhub-release.jks` (rename the existing
    keystore file to this name, or create it in Phase 4; keep the same
    signing key so future updates install over previous FixHub builds)

## Signed Build Outputs
- Signed AAB:
  - `frontend/android/app/build/outputs/bundle/release/app-release.aab`
- Signed APK:
  - `frontend/android/app/build/outputs/apk/release/app-release.apk`

## Play Store Metadata
See:
- `docs/mobile/android-play-store-metadata.md`
- Feature graphic draft:
  - `docs/mobile/assets/android-feature-graphic.png`

## Release Checklist
1. Open the Android project in Android Studio.
2. Sync Gradle.
3. Confirm signing config is present.
4. Build release AAB.
5. Build release APK for direct device testing.
6. Review app icon, label, and launcher appearance.
7. Prepare Play Console listing:
   - title
   - short description
   - full description
   - screenshots
   - feature graphic
   - privacy policy
   - support email
8. Upload signed AAB to Play Console.
9. Test internal release on a device.

## Notes
- Use the same branding assets as the web store for consistency.
- Keep version code incremented for every new Play Store release.

## Phase 4 Build (Dec 30, 2026)
- Version bumped to 1.1 (versionCode 2), package `com.fixhub.app`, app name FixHub.
- Launcher icons and splash regenerated from the FixHub "F" branding icon.
- Native API: `https://fixhub-isabela-api.onrender.com/api`
  (`VITE_NATIVE_API_URL` at frontend build time).
- APK built locally without Gradle (the build sandbox breaks Java loopback,
  so the Gradle daemon cannot connect) via `frontend/android/manual-apk-build.py`:
  Maven deps resolved with curl, resources with aapt2, Java 21 with javac,
  dex with d8, zipalign + apksigner.
- No `key.properties`/release keystore was present, so this APK is
  **debug-signed**. It installs for testing but is not Play Store ready, and
  a future release-signed build will need uninstall/reinstall (different key).
- Output: `backend/public/downloads/fixhub-release.apk`.
- GitHub Actions alternative: `.github/workflows/android-apk.yml`
  (manual dispatch, normal Gradle build).
