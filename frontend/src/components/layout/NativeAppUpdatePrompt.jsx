import { App as CapacitorApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { Download, LoaderCircle, Settings, ShieldCheck, Sparkles, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { useStoreSettings } from "../../context/StoreSettingsContext";
import { resolveAndroidDownloadUrl } from "../../utils/androidDownload";
import { effectiveMinimumVersion, isForceUpdateRequired } from "../../utils/appVersion";
import {
  ackInstallState,
  cancelUpdateDownload,
  checkDownloadedUpdate,
  downloadUpdateInApp,
  fetchApkMetadata,
  getInstallState,
  installDownloadedUpdate,
  isNativeUpdaterAvailable,
  openInstallPermissionSettings,
  restartAppAfterUpdate
} from "../../utils/nativeUpdater";
import {
  backActionForUpdate,
  createUpdateState,
  formatBytes,
  reduceUpdateState,
  updateErrorHint
} from "../../utils/updateFlow";

// Force update, no Later (MJ Jan 1: "bakit may Later, dapat ma-force
// update sila"). Any installed version below the latest release gets
// this blocking popup: Update only, or Back to exit. No Later, no
// close X, no Escape, no recommend mode. Browser/PWA never sees it
// (native only, plus the admin preview param), and it only gates on
// verified live server settings, so API-down/offline never false-locks
// the current build. Tapping Update stays in the app:
// blocking "Updating..." popup with percent/size while the native
// plugin downloads (resumable) and verifies the APK, then an Install
// button opens the Android system installer. The old external-browser
// Custom Tab could not download/install and Back just exited.
export default function NativeAppUpdatePrompt() {
  const { settings, settingsVerified } = useStoreSettings();
  // Admin preview: /?previewForceUpdate=1.1.4 shows exactly what an old
  // app build sees. &previewUpdateState=downloading|ready|permission|
  // error|cancelled renders that phase for screenshots. Visual only;
  // tapping Update in preview simulates progress to Install-ready.
  const previewParams =
    typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const previewVersion = previewParams?.get("previewForceUpdate") || "";
  const previewState = previewParams?.get("previewUpdateState") || "";
  const [currentVersion, setCurrentVersion] = useState(
    previewState === "updated" ? "1.3.4" : previewVersion
  );
    const [update, dispatch] = useReducer(reduceUpdateState, undefined, () => {
    const initial = createUpdateState();
    if (!previewVersion) return initial;
    if (previewState === "downloading") {
      return { ...initial, phase: "downloading", bytesDownloaded: 6_800_000, totalBytes: 11_200_000, percent: 60 };
    }
    if (previewState === "ready" || previewState === "permission") {
      return {
        ...initial,
        phase: previewState,
        bytesDownloaded: 11_200_000,
        totalBytes: 11_200_000,
        percent: 100,
        filePath: "/preview/fixhub.apk",
        versionName: "1.3.4"
      };
    }
    if (previewState === "error") {
      return { ...initial, phase: "error", bytesDownloaded: 4_200_000, totalBytes: 11_200_000, percent: 37, error: "Connection interrupted during download", errorCode: "network" };
    }
    if (previewState === "cancelled") {
      return { ...initial, phase: "cancelled", bytesDownloaded: 4_200_000, totalBytes: 11_200_000, percent: 37 };
    }
    if (previewState === "installCancelled") {
      return {
        ...initial,
        phase: "ready",
        bytesDownloaded: 11_200_000,
        totalBytes: 11_200_000,
        percent: 100,
        filePath: "/preview/fixhub.apk",
        versionName: "1.3.4",
        notice: "Install was cancelled, so FixHub was not updated. Tap Install to try again."
      };
    }
    if (previewState === "restarting") {
      return { ...initial, phase: "restarting", versionName: "1.3.4", fromVersion: previewVersion };
    }
    return initial;
  });
  const metadataRef = useRef({});
  const checkedVersionRef = useRef("");
  const previewTimerRef = useRef(null);
  // "Updated to vX" banner after a verified install (native versionCode
  // actually increased). Shown once, then acked natively.
  const [justUpdated, setJustUpdated] = useState(
    previewState === "updated" ? { versionName: "1.3.4", fromVersion: previewVersion || "1.3.1" } : null
  );

  // Single install-truth check used on mount, on resume, and while the
  // installer runs. Updated + needsRestart = this old process survived
  // the install, so relaunch literally. Cancelled/failed goes back to
  // Install-ready with a plain notice - never a false success.
  const checkInstallState = useCallback(async () => {
    if (previewVersion || !isNativeUpdaterAvailable()) return null;
    const state = await getInstallState().catch(() => null);
    if (!state) return null;
    if (state.currentVersionName) setCurrentVersion(String(state.currentVersionName));
    if (state.status === "updated") {
      if (state.needsRestart) {
        dispatch({ type: "restarting", versionName: state.versionName, fromVersion: state.fromVersion });
        await restartAppAfterUpdate().catch(() => {});
      } else {
        setJustUpdated({ versionName: state.versionName, fromVersion: state.fromVersion });
      }
    } else if (state.status === "cancelled" || state.status === "failed") {
      dispatch({
        type: state.status === "cancelled" ? "installCancelled" : "installFailed",
        message: state.message || ""
      });
      await ackInstallState().catch(() => {});
    }
    return state;
  }, [previewVersion]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined;
    CapacitorApp.getInfo()
      .then((info) => setCurrentVersion(String(info.version || "")))
      .catch(() => {});
    checkInstallState();
    return undefined;
  }, [checkInstallState]);

  const config = settings?.mobileApp || {};
  const latestVersion = String(config.androidLatestVersion || "").trim();
  const minimumVersion = String(config.androidMinimumVersion || "").trim();
  const updateUrl = resolveAndroidDownloadUrl(settings);
  const updateMessage = String(config.androidUpdateMessage || "").trim();
  // Effective minimum = latest (force policy). A stored minimum below
  // the latest can never bring back a Later path for old builds.
  const gateVersion = effectiveMinimumVersion(latestVersion, minimumVersion);
  const forceUpdate = isForceUpdateRequired(currentVersion, latestVersion, minimumVersion);
  const shouldShow =
    (Capacitor.isNativePlatform() || Boolean(previewVersion)) &&
    (settingsVerified || Boolean(previewVersion)) &&
    forceUpdate;

  // Reopen/resume: if a verified APK was already downloaded in an
  // earlier session, go straight to Install instead of re-downloading.
  useEffect(() => {
    if (!shouldShow || previewVersion || !isNativeUpdaterAvailable()) return undefined;
    if (!latestVersion || checkedVersionRef.current === latestVersion) return undefined;
    checkedVersionRef.current = latestVersion;
    let cancelled = false;
    (async () => {
      const metadata = await fetchApkMetadata(updateUrl);
      metadataRef.current = metadata;
      const result = await checkDownloadedUpdate({ version: latestVersion, sha256: metadata.sha256 }).catch(() => null);
      if (!cancelled && result?.downloaded) {
        dispatch({ type: "downloaded", ...result });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [shouldShow, previewVersion, latestVersion, updateUrl]);

  // Returning from the system installer / unknown-apps settings:
  // ask the native side what really happened. Version increased =
  // updated (restart if this old process survived). Cancelled/failed
  // = back to Install with a notice. Permission granted in settings
  // moves to ready. Never assume success from merely returning.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined;
    let removeListener = () => {};
    CapacitorApp.addListener("appStateChange", async ({ isActive }) => {
      if (!isActive) return;
      CapacitorApp.getInfo()
        .then((info) => setCurrentVersion(String(info.version || "")))
        .catch(() => {});
      const state = await checkInstallState();
      if (state?.status === "updated" || state?.status === "pending") return;
      if (shouldShow && isNativeUpdaterAvailable()) {
        checkDownloadedUpdate({ version: latestVersion, sha256: metadataRef.current.sha256 })
          .then((result) => {
            if (result?.downloaded && result.canInstall) {
              dispatch({ type: "downloaded", ...result });
            }
          })
          .catch(() => {});
      }
    }).then((handle) => {
      removeListener = () => handle.remove();
    }).catch(() => {});
    return () => removeListener();
  }, [shouldShow, latestVersion, checkInstallState]);

  // While the installer session runs (it may need no extra tap), poll
  // the native truth so success/failure is caught even without a
  // resume event. The process is normally killed + relaunched by the
  // native receiver on success; this covers surviving-process cases.
  useEffect(() => {
    if (update.phase !== "installing" || previewVersion) return undefined;
    const timer = window.setInterval(() => { checkInstallState(); }, 2000);
    return () => window.clearInterval(timer);
  }, [update.phase, previewVersion, checkInstallState]);

  const startUpdate = useCallback(async () => {
    if (previewVersion) {
      // Preview-only simulation so the flow can be seen/tested on web.
      dispatch({ type: "start", totalBytes: 11_200_000 });
      let done = 0;
      window.clearInterval(previewTimerRef.current);
      previewTimerRef.current = window.setInterval(() => {
        done += 1_400_000;
        if (done >= 11_200_000) {
          window.clearInterval(previewTimerRef.current);
          dispatch({ type: "downloaded", path: "/preview/fixhub.apk", bytes: 11_200_000, versionName: latestVersion || "1.3.4" });
        } else {
          dispatch({ type: "progress", bytesDownloaded: done, totalBytes: 11_200_000 });
        }
      }, 350);
      return;
    }
    if (!isNativeUpdaterAvailable()) {
      dispatch({
        type: "error",
        code: "no-native-updater",
        message: "This build cannot update inside the app. Please download the latest FixHub from the download page, then install it once."
      });
      return;
    }
    dispatch({ type: "start", totalBytes: metadataRef.current.size || 0 });
    try {
      if (!metadataRef.current.sha256 && !metadataRef.current.size) {
        metadataRef.current = await fetchApkMetadata(updateUrl);
      }
      const result = await downloadUpdateInApp({
        url: updateUrl,
        version: latestVersion,
        sha256: metadataRef.current.sha256,
        size: metadataRef.current.size,
        onProgress: (progress) => dispatch({ type: "progress", ...progress })
      });
      dispatch({ type: "downloaded", ...result });
    } catch (error) {
      if (error?.code === "cancelled" || /cancelled/i.test(String(error?.message || ""))) {
        dispatch({ type: "cancelled" });
      } else {
        // A checksum failure can mean a newer APK was published after
        // the metadata was fetched; force a fresh pin on Retry.
        if (error?.code === "checksum") metadataRef.current = {};
        dispatch({ type: "error", code: error?.code || "", message: error?.message || "Update download failed." });
      }
    }
  }, [previewVersion, latestVersion, updateUrl]);

  const confirmCancel = useCallback(async () => {
    window.clearInterval(previewTimerRef.current);
    if (!previewVersion && isNativeUpdaterAvailable()) {
      await cancelUpdateDownload().catch(() => {});
      // The download promise rejects as cancelled and moves the state.
    } else {
      dispatch({ type: "cancelled" });
    }
  }, [previewVersion]);

  const startInstall = useCallback(async () => {
    if (previewVersion) {
      dispatch({ type: "installing" });
      window.setTimeout(() => dispatch({ type: "installReturned" }), 1600);
      return;
    }
    dispatch({ type: "installing" });
    try {
      const result = await installDownloadedUpdate(update.filePath);
      if (result?.needsPermission) {
        dispatch({ type: "needsPermission" });
      } else if (result?.targetVersionCode) {
        dispatch({ type: "installing", targetVersionCode: result.targetVersionCode });
      }
    } catch (error) {
      dispatch({ type: "error", code: error?.code || "install", message: error?.message || "Could not open the installer." });
    }
  }, [previewVersion, update.filePath]);

  // Single Back owner while the popup is up. The shared handler checks
  // __fixhubForceUpdate and does nothing, so Back can never both exit
  // and navigate. Force gate: exit only before the update starts;
  // during download Back asks to confirm cancel; once downloaded it is
  // Install only.
  const backStateRef = useRef({ forceUpdate, phase: update.phase });
  backStateRef.current = { forceUpdate, phase: update.phase };
  useEffect(() => {
    if (!shouldShow) return undefined;
    window.__fixhubForceUpdate = true;
    window.__fixhubUpdatePopup = true;
    let removeListener = () => {};
    CapacitorApp.addListener("backButton", () => {
      const action = backActionForUpdate(backStateRef.current);
      if (action === "exit") {
        CapacitorApp.exitApp();
      } else if (action === "confirm-cancel") {
        dispatch({ type: "requestCancel" });
      } else if (action === "keep-downloading") {
        dispatch({ type: "keepDownloading" });
      }
      // "ignore": verifying / installing / Install-ready force gate.
    }).then((handle) => {
      removeListener = () => handle.remove();
    }).catch(() => {});
    return () => {
      window.__fixhubForceUpdate = false;
      window.__fixhubUpdatePopup = false;
      removeListener();
    };
  }, [shouldShow, forceUpdate]);

  // Escape never dismisses the gate, wherever focus sits.
  useEffect(() => {
    if (!shouldShow) return undefined;
    const blockEscape = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("keydown", blockEscape, true);
    return () => window.removeEventListener("keydown", blockEscape, true);
  }, [shouldShow]);

  const title = useMemo(() => {
    if (update.phase === "downloading" || update.phase === "confirmCancel") return "Updating...";
    if (update.phase === "verifying") return "Verifying update...";
    if (update.phase === "ready") return "Install ready";
    if (update.phase === "permission") return "Allow install to finish";
    if (update.phase === "installing") return "Installing...";
    if (update.phase === "restarting") return "Restarting FixHub...";
    if (update.phase === "updated") return "FixHub updated";
    if (update.phase === "cancelled") return "Update paused";
    if (update.phase === "error") return "Update did not finish";
    return "Update required";
  }, [forceUpdate, update.phase]);

  const dismissJustUpdated = () => {
    setJustUpdated(null);
    if (!previewVersion && isNativeUpdaterAvailable()) {
      ackInstallState().catch(() => {});
    }
  };
  const updatedBanner = justUpdated ? (
    <div
      className="fixed inset-x-4 top-20 z-[210] mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-emerald-300/30 bg-slate-950/95 px-4 py-3 shadow-2xl"
      role="status"
      aria-label={`FixHub updated to version ${justUpdated.versionName}`}
    >
      <span className="rounded-xl bg-emerald-400/20 p-2 text-emerald-200">
        <ShieldCheck size={16} />
      </span>
      <p className="flex-1 text-sm font-medium text-white">
        FixHub updated to v{justUpdated.versionName}
        {justUpdated.fromVersion ? (
          <span className="block text-xs font-normal text-slate-400">
            Restarted on the new version (was v{justUpdated.fromVersion}).
          </span>
        ) : null}
      </p>
      <button
        type="button"
        onClick={dismissJustUpdated}
        className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-100"
      >
        OK
      </button>
    </div>
  ) : null;

  if (!shouldShow) return updatedBanner;

  const showProgress = ["downloading", "confirmCancel", "verifying", "cancelled", "error"].includes(update.phase)
    && update.totalBytes > 0;
  const primaryClass =
    "inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-brand-500 px-4 py-3 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60";
  const secondaryClass =
    "flex-1 rounded-full border border-white/10 bg-white/5 px-4 py-3 text-sm font-medium text-slate-200 transition hover:bg-white/10";

  return (
    <>
      {updatedBanner}
    <div
      className="fx-modal-overlay fixed inset-0 z-[200] flex items-end justify-center bg-slate-950/80 p-4 sm:items-center"
      role="alertdialog"
      aria-modal="true"
      aria-label={title}
      onKeyDown={(event) => {
        if (event.key === "Escape") event.preventDefault();
      }}
    >
      <div className="fx-modal-panel w-full max-w-md overflow-x-hidden rounded-[30px] border border-white/10 fx-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 bg-white/5 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="rounded-2xl bg-brand-500/20 p-2 text-brand-100">
              {update.phase === "ready" ? <ShieldCheck size={18} /> : <Sparkles size={18} />}
            </div>
            <div>
              <p className="text-base font-semibold text-white">{title}</p>
              <p className="text-xs text-slate-400">
                Current version {currentVersion || "unknown"}
                {latestVersion ? ` · Latest ${latestVersion}` : ""}
              </p>
            </div>
          </div>
        </div>

        <div className="px-5 py-5">
          {update.phase === "idle" ? (
            <>
              <p className="text-sm leading-6 text-slate-200">
                {updateMessage || "This version of the FixHub app is no longer supported. Please update to continue using FixHub."}
              </p>
              <p className="mt-3 text-xs leading-5 text-slate-400">
                Tap Update and stay in the app. The download shows its progress here, then Install opens the Android installer.
              </p>
              {gateVersion ? (
                <p className="mt-2 text-xs text-slate-400">Minimum supported version: {gateVersion}</p>
              ) : null}
              <p className="mt-2 text-xs text-slate-400">Press Back to exit the app.</p>
            </>
          ) : null}

          {["downloading", "confirmCancel", "verifying"].includes(update.phase) ? (
            <p className="text-sm leading-6 text-slate-200">
              {update.phase === "verifying"
                ? "Checking the downloaded file before install. Please wait."
                : "Downloading the latest FixHub. Please keep the app open."}
            </p>
          ) : null}

          {showProgress ? (
            <div className="mt-4">
              <div
                className="h-3 overflow-hidden rounded-full bg-white/10"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={update.percent}
                aria-label="Update download progress"
              >
                <div
                  className="h-full rounded-full bg-brand-500 transition-all duration-300"
                  style={{ width: `${update.percent}%` }}
                />
              </div>
              <p className="mt-2 text-xs font-medium text-slate-300">
                {update.percent}% · {formatBytes(update.bytesDownloaded)} of {formatBytes(update.totalBytes)}
              </p>
            </div>
          ) : null}

          {update.phase === "confirmCancel" ? (
            <div className="mt-4 rounded-2xl border border-amber-300/25 bg-amber-400/10 p-3.5">
              <p className="text-sm font-semibold text-amber-100">Cancel the update download?</p>
              <p className="mt-1 text-xs leading-5 text-amber-100/85">
                The part already downloaded is kept, so Resume continues where it stopped.
              </p>
            </div>
          ) : null}

          {update.phase === "ready" ? (
            <>
              <p className="text-sm leading-6 text-slate-200">
                FixHub {update.versionName || latestVersion} is downloaded and verified
                {update.totalBytes ? ` (${formatBytes(update.totalBytes)})` : ""}. Tap Install, then confirm in the Android installer.
              </p>
              <p className="mt-2 text-xs text-slate-400">Install is required to continue using FixHub.</p>
            </>
          ) : null}

          {update.phase === "permission" ? (
            <div className="text-sm leading-6 text-slate-200">
              <p>Android needs your permission before FixHub can install its own update:</p>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs leading-5 text-slate-300">
                <li>Tap Open settings below.</li>
                <li>Turn on “Allow from this source” for FixHub.</li>
                <li>Come back here and tap Install.</li>
              </ol>
            </div>
          ) : null}

          {update.notice && ["ready", "idle"].includes(update.phase) ? (
            <div className="mb-4 rounded-2xl border border-amber-300/25 bg-amber-400/10 p-3.5">
              <p className="flex items-start gap-2 text-sm font-medium text-amber-100">
                <TriangleAlert size={16} className="mt-0.5 shrink-0" />
                {update.notice}
              </p>
            </div>
          ) : null}

          {update.phase === "restarting" ? (
            <p className="flex items-center gap-2 text-sm leading-6 text-slate-200">
              <LoaderCircle size={16} className="shrink-0 animate-spin" />
              Update installed{update.versionName ? ` (v${update.versionName})` : ""}. Restarting FixHub on the new version...
            </p>
          ) : null}

          {update.phase === "installing" ? (
            <p className="flex items-center gap-2 text-sm leading-6 text-slate-200">
              <LoaderCircle size={16} className="shrink-0 animate-spin" />
              Follow the Android installer. When it finishes, FixHub restarts on the new version. If you cancel there, you will come back to this screen.
            </p>
          ) : null}

          {update.phase === "cancelled" ? (
            <p className="text-sm leading-6 text-slate-200">
              Download paused. Resume continues from {update.percent}% instead of starting over.
              {" Press Back to exit the app."}
            </p>
          ) : null}

          {update.phase === "error" ? (
            <div className="rounded-2xl border border-red-300/25 bg-red-400/10 p-3.5">
              <p className="flex items-start gap-2 text-sm font-semibold text-red-100">
                <TriangleAlert size={16} className="mt-0.5 shrink-0" />
                {update.error}
              </p>
              <p className="mt-1.5 text-xs leading-5 text-red-100/85">
                {updateErrorHint(update.errorCode, update.error)}
                {" Press Back to exit the app."}
              </p>
            </div>
          ) : null}

          <div className="mt-5 flex gap-3">
            {update.phase === "idle" ? (
              <>
                <button type="button" onClick={startUpdate} className={primaryClass}>
                  <Download size={15} />
                  Update
                </button>
              </>
            ) : null}

            {update.phase === "downloading" ? (
              <button
                type="button"
                onClick={() => dispatch({ type: "requestCancel" })}
                className={secondaryClass}
              >
                Cancel download
              </button>
            ) : null}

            {update.phase === "confirmCancel" ? (
              <>
                <button type="button" onClick={confirmCancel} className={secondaryClass}>
                  Cancel download
                </button>
                <button
                  type="button"
                  onClick={() => dispatch({ type: "keepDownloading" })}
                  className={primaryClass}
                >
                  Keep downloading
                </button>
              </>
            ) : null}

            {["verifying", "installing", "restarting"].includes(update.phase) ? (
              <button type="button" disabled className={primaryClass}>
                <LoaderCircle size={15} className="animate-spin" />
                {update.phase === "verifying"
                  ? "Verifying..."
                  : update.phase === "restarting"
                    ? "Restarting..."
                    : "Installing..."}
              </button>
            ) : null}

            {update.phase === "ready" ? (
              <>
                <button type="button" onClick={startInstall} className={primaryClass}>
                  <ShieldCheck size={15} />
                  Install
                </button>
              </>
            ) : null}

            {update.phase === "permission" ? (
              <>
                <button
                  type="button"
                  onClick={() => openInstallPermissionSettings().catch(() => {})}
                  className={secondaryClass}
                >
                  <span className="inline-flex items-center justify-center gap-2">
                    <Settings size={15} /> Open settings
                  </span>
                </button>
                <button type="button" onClick={startInstall} className={primaryClass}>
                  Install
                </button>
              </>
            ) : null}

            {update.phase === "cancelled" || update.phase === "error" ? (
              <>
                <button type="button" onClick={startUpdate} className={primaryClass}>
                  <Download size={15} />
                  {update.phase === "cancelled" ? "Resume update" : "Retry"}
                </button>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </div>
    </>
  );
}
