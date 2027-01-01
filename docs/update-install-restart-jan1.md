# FixHub update install/restart fix (Jan 1, 2027) - v1.2.9 / versionCode 21

MJ report (live v1.2.8): after install/update "walang nangyayari,
hindi nagre-restart app at hindi literal nag-update."

## Audit findings (root cause)
1. Installer was fire-and-forget: `installUpdate` opened the APK with
   `Intent.ACTION_VIEW` + `FLAG_NEW_TASK` and resolved immediately.
   Android never reported success/cancel/failure back to the app.
2. Current version was read once on mount (`CapacitorApp.getInfo()`)
   and never re-read, so even a successful install was invisible to
   the running UI.
3. Returning from the installer unconditionally dispatched
   `installReturned` -> back to "Install ready", success or cancel
   alike. No restart, no updated confirmation, false-looking state.
4. Stale shell risk: WebView HTTP cache / any old service worker +
   Cache Storage survive an APK update (app data is kept), so the new
   build could keep serving the old shell. SW was not registered on
   native, but nothing cleaned leftovers from older builds either.
5. Version surfaces were consistent at 1.2.8/code 20 (gradle, manual
   build, backend/frontend defaults, download page); metadata
   size/SHA-256 pinning and Range resume were already correct.

## Fix
- Native install now uses a PackageInstaller session
  (`FixHubUpdaterPlugin.installUpdate` + `InstallStatusReceiver`):
  Android reports pending-user-action / success / aborted / failed.
- Pending install (from/to versionCode+name, startedAt, sessionId) is
  persisted before commit, so it survives the process being killed
  by the package replacement.
- Success exists ONLY when the installed package versionCode
  increased past the build that started the install
  (`getInstallState`, checked on launch, resume, and polled while
  installing). Opening/returning from the installer is never success.
- On verified update: downloaded APK + WebView cache cleared,
  "FixHub updated to v1.2.9 (was v1.2.8)" banner shown once, and the
  app literally relaunches (fresh task + process kill) - from the
  status receiver, or via `restartApp` when the old process survived
  in memory. Restart-loop guard via restartRequestedForCode.
- Cancelled/failed: pending state cleared, verified APK kept,
  back to Install-ready with a plain "not updated, tap Install to
  try again" notice. Session-gone-with-unchanged-version is treated
  as cancelled (with a startup grace period). No false success.
- Stale shell: MainActivity clears WebView cache + reloads once when
  the package versionCode changed; native JS unregisters any service
  worker and clears Cache Storage; web SW cache bumped to
  fixhub-shell-v8. Login/local records are never touched.
- 1.2.8 -> 1.2.9 transition: the old build's updater cannot record a
  pending install, so the new build detects the update on first run
  via lastUpdateTime >> firstInstallTime and still clears stale
  cache + shows the updated banner. (Literal auto-relaunch on that
  one transition depends on Android's installer Open/Done; every
  update after 1.2.9 relaunches from the status receiver.)
- Version bumped to 1.2.9 / versionCode 21 on every surface
  (gradle, manual APK build, backend + frontend defaults, download
  page). Force gate unchanged: below-latest blocked, no Later,
  browser/PWA/offline never locked.

## Tests
- New `backend/test/update-install-restart.test.js`: simulated
  old->new (new process banner, surviving old process restart,
  no restart loop), pending != success, cancelled/failed retry,
  same-version != update, native/UI source contract.
- Full backend suite: 152/152 pass. Frontend build green.
- Screenshots: `docs/screenshots-update-restart-jan1/` (updated
  banner, restarting, install-cancelled notice, install-ready).

## Release state
- APK rebuilt locally only (same signing key as v1.2.8). NOT
  deployed, NOT installed on MJ's phone, pending report/approval.
- Real-phone check still needed after deploy: update 1.2.8 -> 1.2.9
  in-app, confirm installer -> literal restart -> updated banner;
  cancel once in the installer and confirm the cancelled notice +
  Install retry.
