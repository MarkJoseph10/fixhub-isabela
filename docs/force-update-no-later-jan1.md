# FixHub force update: no Later (Jan 1, 2027)

MJ: "bakit may Later, dapat ma-force update sila."

## Root cause

Live settings were latest 1.2.6 / minimum 1.2.0. Builds 1.2.0-1.2.5 were
above the minimum but below the latest, so they got the recommend popup
with a Later button (and close X). Only below-1.2.0 builds were blocked.

## Policy now

- ANY installed version below the latest release = blocking
  "Update required" popup. Update only, or Back to exit.
  No Later, no close X, no Escape, no recommend mode.
- Current latest build always passes. Newer builds pass.
- The gate only applies on verified live server settings in the native
  app. API down / invalid settings / offline / browser / PWA never lock
  anyone (no false lockout of the current build). Coming back online
  re-verifies settings, then the gate applies to below-latest builds.
- Updating flow preserved: in-app download with percent/MB progress,
  resume, SHA-256 + size verify, Install button opens the Android
  installer, unknown-apps permission guidance. Back during download asks
  to confirm cancel; once downloaded it is Install only.

## Layers

1. Server (`storeSettingsService.effectiveMobileAppVersions`): effective
   minimum always equals the effective latest. The existing DB row
   (latest 1.2.6 / minimum 1.2.0) cannot keep a Later path open; after
   deploy it serves latest 1.2.7 / minimum 1.2.7. Installed old builds
   gate on that minimum, so 1.2.0-1.2.6 are forced too.
2. Admin save (`storeSettingsController`): a minimum below the latest is
   raised to the latest on save; raising only the latest drags the
   minimum with it; minimum above latest is rejected (400); bad version
   format is rejected (400).
3. Admin form (`SettingsPage`): minimum auto-follows the latest field,
   warning shown if minimum is typed below latest, validation before save.
4. New client (`appVersion.effectiveMinimumVersion` +
   `NativeAppUpdatePrompt`): below-latest blocks even if a future stored
   minimum is lower; Later/X/dismiss removed entirely.

## Release

- v1.2.7, versionCode 19. Latest = minimum = 1.2.7 in backend defaults,
  frontend fallback defaults, download page, and APK manifest.
- APK: `FixHub-v1.2.7.apk` = `backend/public/downloads/fixhub-release.apk`,
  11,224,850 bytes, SHA-256
  `b1570d3bff80caa09dc39957a5216c4d200f2de44177bf2b07e0793087bd08e7`.
  apk-parts (18) regenerated; reassembled bytes hash-match the APK.
- Same signing key as v1.2.6 (cert SHA-256
  `5abc1b91e3bed5786056fb21964fa1f8196f9d3d59cc1b1d1ab492c6f5f91ce1`),
  so it installs over the old app without uninstall. Still debug-signed.
- Screenshots: `docs/screenshots-force-update-no-later-jan1/` (idle
  Update-only, downloading progress, Install-ready, error, and current
  1.2.7 with no popup).
- Tests: backend suite 138/138, including force-update 6/6 (below-latest
  matrix, current passes, API-down/invalid no lock, old DB row, admin
  save normalization, Back matrix with no dismiss action).
- NOT pushed/deployed/installed. Local only, per MJ instruction.

## Deploy consequence (read before deploying)

Deploying this makes every phone below 1.2.7 blocking-update on its next
online open, including 1.2.6. That is the point, but:

- Builds with the old broken external-browser Update button (pre-in-app
  updater) cannot complete the update from the popup. Those users need
  one manual download from the download page, then install once. The
  popup text already says to update; support may need to point them to
  the download page link.
- A phone that is offline/API-down is not locked until it can verify
  settings online; then the gate applies. It cannot download the update
  while offline anyway.
- Do not raise "latest" in Admin before the matching APK is the one
  served at the download URL, or phones will be blocked toward a build
  they cannot get yet.
