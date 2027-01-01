import { App as CapacitorApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { Download, LoaderCircle, Settings, ShieldCheck, Sparkles, TriangleAlert, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { useStoreSettings } from "../../context/StoreSettingsContext";
import { resolveAndroidDownloadUrl } from "../../utils/androidDownload";
import { isForceUpdateRequired, isUpdateAvailable } from "../../utils/appVersion";
import {
  cancelUpdateDownload,
  checkDownloadedUpdate,
  downloadUpdateInApp,
  fetchApkMetadata,
  installDownloadedUpdate,
  isNativeUpdaterAvailable,
  openInstallPermissionSettings
} from "../../utils/nativeUpdater";
import {
  backActionForUpdate,
  createUpdateState,
  formatBytes,
  isUpdateBusy,
  reduceUpdateState,
  updateErrorHint
} from "../../utils/updateFlow";

// In-app update flow (MJ Jan 1 fix). Tapping Update stays in the app:
// blocking "Updating..." popup with percent/size while the native
// plugin downloads (resumable) and verifies the APK, then an Install
// button opens the Android system installer. The old external-browser
// Custom Tab could not download/install and Back just exited.
export default function NativeAppUpdatePrompt() {
  const { settings } = useStoreSettings();
  // Admin preview: /?previewForceUpdate=1.1.4 shows exactly what an old
  // app build sees. &previewUpdateState=downloading|ready|permission|
  // error|cancelled renders that phase for screenshots. Visual only;
  // tapping Update in preview simulates progress to Install-ready.
  const previewParams =
    typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const previewVersion = previewParams?.get("previewForceUpdate") || "";
  const previewState = previewParams?.get("previewUpdateState") || "";
  const [currentVersion, setCurrentVersion] = useState(previewVersion);
  const [dismissedVersion, setDismissedVersion] = useState("");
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
        versionName: "1.2.4"
      };
    }
    if (previewState === "error") {
      return { ...initial, phase: "error", bytesDownloaded: 4_200_000, totalBytes: 11_200_000, percent: 37, error: "Connection interrupted during download", errorCode: "network" };
    }
    if (previewState === "cancelled") {
      return { ...initial, phase: "cancelled", bytesDownloaded: 4_200_000, totalBytes: 11_200_000, percent: 37 };
    }
    return initial;
  });
  const metadataRef = useRef({});
  const checkedVersionRef = useRef("");
  const previewTimerRef = useRef(null);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined;
    CapacitorApp.getInfo()
      .then((info) => setCurrentVersion(String(info.version || "")))
      .catch(() => {});
    try {
      setDismissedVersion(window.localStorage.getItem("fixhub-dismissed-update-version") || "");
    } catch {
      // Ignore local storage failures.
    }
    return undefined;
  }, []);

  const config = settings?.mobileApp || {};
  const latestVersion = String(config.androidLatestVersion || "").trim();
  const minimumVersion = String(config.androidMinimumVersion || "").trim();
  const updateUrl = resolveAndroidDownloadUrl(settings);
  const updateMessage = String(config.androidUpdateMessage || "").trim();
  const forceUpdate = isForceUpdateRequired(currentVersion, minimumVersion);
  const shouldRecommendUpdate = Boolean(
    isUpdateAvailable(currentVersion, latestVersion) && dismissedVersion !== latestVersion
  );
  const shouldShow =
    (Capacitor.isNativePlatform() || Boolean(previewVersion)) &&
    (forceUpdate || shouldRecommendUpdate);
  const busy = isUpdateBusy(update.phase);

  const dismissRecommend = useCallback(() => {
    try {
      window.localStorage.setItem("fixhub-dismissed-update-version", latestVersion);
    } catch {
      // Ignore local storage failures.
    }
    setDismissedVersion(latestVersion);
  }, [latestVersion]);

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

  // Returning from the system installer / unknown-apps settings: if the
  // app is still the old version, the install was cancelled there, so
  // show Install again. Permission granted in settings moves to ready.
  useEffect(() => {
    if (!shouldShow || !Capacitor.isNativePlatform()) return undefined;
    let removeListener = () => {};
    CapacitorApp.addListener("appStateChange", ({ isActive }) => {
      if (!isActive) return;
      dispatch({ type: "installReturned" });
      if (isNativeUpdaterAvailable()) {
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
  }, [shouldShow, latestVersion]);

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
          dispatch({ type: "downloaded", path: "/preview/fixhub.apk", bytes: 11_200_000, versionName: latestVersion || "1.2.4" });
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
    try {
      const result = await installDownloadedUpdate(update.filePath);
      if (result?.needsPermission) {
        dispatch({ type: "needsPermission" });
      } else {
        dispatch({ type: "installing" });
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
      } else if (action === "dismiss") {
        dismissRecommend();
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
  }, [shouldShow, forceUpdate, dismissRecommend]);

  const title = useMemo(() => {
    if (update.phase === "downloading" || update.phase === "confirmCancel") return "Updating...";
    if (update.phase === "verifying") return "Verifying update...";
    if (update.phase === "ready") return "Install ready";
    if (update.phase === "permission") return "Allow install to finish";
    if (update.phase === "installing") return "Installing...";
    if (update.phase === "cancelled") return "Update paused";
    if (update.phase === "error") return "Update did not finish";
    return forceUpdate ? "Update required" : "A newer app build is ready";
  }, [forceUpdate, update.phase]);

  if (!shouldShow) return null;

  const showProgress = ["downloading", "confirmCancel", "verifying", "cancelled", "error"].includes(update.phase)
    && update.totalBytes > 0;
  const primaryClass =
    "inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-brand-500 px-4 py-3 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60";
  const secondaryClass =
    "flex-1 rounded-full border border-white/10 bg-white/5 px-4 py-3 text-sm font-medium text-slate-200 transition hover:bg-white/10";

  return (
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
          {!forceUpdate && !busy && update.phase === "idle" ? (
            <button
              type="button"
              onClick={dismissRecommend}
              className="rounded-full border border-white/10 bg-white/5 p-2 text-slate-300 transition hover:bg-white/10"
              title="Maybe later"
            >
              <X size={14} />
            </button>
          ) : null}
        </div>

        <div className="px-5 py-5">
          {update.phase === "idle" ? (
            <>
              <p className="text-sm leading-6 text-slate-200">
                {forceUpdate
                  ? updateMessage || "This version of the FixHub app is no longer supported. Please update to continue using FixHub."
                  : updateMessage || "Install the latest Android build to keep login, uploads, and notifications working smoothly."}
              </p>
              <p className="mt-3 text-xs leading-5 text-slate-400">
                Tap Update and stay in the app. The download shows its progress here, then Install opens the Android installer.
              </p>
              {minimumVersion ? (
                <p className="mt-2 text-xs text-slate-400">Minimum supported version: {minimumVersion}</p>
              ) : null}
              {forceUpdate ? (
                <p className="mt-2 text-xs text-slate-400">Press Back to exit the app.</p>
              ) : null}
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
              {forceUpdate ? (
                <p className="mt-2 text-xs text-slate-400">Install is required to continue using FixHub.</p>
              ) : null}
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

          {update.phase === "installing" ? (
            <p className="flex items-center gap-2 text-sm leading-6 text-slate-200">
              <LoaderCircle size={16} className="animate-spin" />
              Follow the Android installer. If you cancel there, you will come back to this screen.
            </p>
          ) : null}

          {update.phase === "cancelled" ? (
            <p className="text-sm leading-6 text-slate-200">
              Download paused. Resume continues from {update.percent}% instead of starting over.
              {forceUpdate ? " Press Back to exit the app." : ""}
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
                {forceUpdate ? " Press Back to exit the app." : ""}
              </p>
            </div>
          ) : null}

          <div className="mt-5 flex gap-3">
            {update.phase === "idle" ? (
              <>
                {!forceUpdate ? (
                  <button type="button" onClick={dismissRecommend} className={secondaryClass}>
                    Later
                  </button>
                ) : null}
                <button type="button" onClick={startUpdate} className={primaryClass}>
                  <Download size={15} />
                  {forceUpdate ? "Update" : "Update now"}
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

            {update.phase === "verifying" || update.phase === "installing" ? (
              <button type="button" disabled className={primaryClass}>
                <LoaderCircle size={15} className="animate-spin" />
                {update.phase === "verifying" ? "Verifying..." : "Installing..."}
              </button>
            ) : null}

            {update.phase === "ready" ? (
              <>
                {!forceUpdate ? (
                  <button type="button" onClick={dismissRecommend} className={secondaryClass}>
                    Later
                  </button>
                ) : null}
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
                {!forceUpdate ? (
                  <button type="button" onClick={dismissRecommend} className={secondaryClass}>
                    Later
                  </button>
                ) : null}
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
  );
}
