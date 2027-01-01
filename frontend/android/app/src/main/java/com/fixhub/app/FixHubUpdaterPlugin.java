package com.fixhub.app;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * In-app APK updater (MJ Jan 1 fix).
 *
 * The old flow handed the APK URL to Browser.open() (Chrome Custom Tab):
 * it cannot download/install an APK, showed no progress, and Back from
 * it exited the app, so Update looked broken. This plugin instead:
 * downloads inside the app with progress events, resumes a partial file
 * with an HTTP Range request, verifies SHA-256 (when the server pins
 * one) plus the APK package name and that its versionCode is newer than
 * the installed build, then installs through a PackageInstaller
 * session so Android reports the real result (success / aborted /
 * failed) instead of the old fire-and-forget ACTION_VIEW intent, after
 * which "nothing happened": no restart, no updated confirmation, and
 * the popup silently fell back to Install-ready.
 *
 * Install truth (MJ Jan 1): success exists ONLY when the installed
 * package versionCode increased past the build that started the
 * install. The pending install is persisted before the session is
 * committed, so it survives the process being killed by the update.
 * On the next launch/resume the plugin finalizes it: stale WebView
 * cache + downloaded APK are cleared, an "Updated to vX" state is
 * exposed to the UI, and if this old process somehow survived the
 * install it relaunches itself so the new code/shell actually runs.
 * Cancelled/failed clears the pending state and allows retry - never
 * a false success. Unknown-apps permission is reported back so the
 * UI can guide the user to the exact settings screen.
 */
@CapacitorPlugin(name = "FixHubUpdater")
public class FixHubUpdaterPlugin extends Plugin {
    private static final String APK_MIME = "application/vnd.android.package-archive";
    static final String ACTION_INSTALL_STATUS = "com.fixhub.app.INSTALL_STATUS";
    private static final String PREFS = "fixhub_updater";
    // When this process's plugin class loaded. A process that started
    // before the install began is the OLD build surviving in memory;
    // one that started after is already the new build.
    static final long PROCESS_STARTED_AT = System.currentTimeMillis();
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean downloading = new AtomicBoolean(false);
    private final AtomicBoolean cancelRequested = new AtomicBoolean(false);

    private File updatesDir() {
        File dir = new File(getContext().getCacheDir(), "updates");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    private String safeVersion(String version) {
        String value = version == null ? "" : version.trim();
        return value.matches("\\d+(\\.\\d+){0,3}") ? value : "latest";
    }

    private File partialFile(String version) {
        return new File(updatesDir(), "fixhub-" + safeVersion(version) + ".apk.part");
    }

    private File readyFile(String version) {
        return new File(updatesDir(), "fixhub-" + safeVersion(version) + ".apk");
    }

    private boolean canInstall() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true;
        return getContext().getPackageManager().canRequestPackageInstalls();
    }

    private long currentVersionCode() {
        return installedVersionCode(getContext());
    }

    private String sha256Hex(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new FileInputStream(file)) {
            byte[] buffer = new byte[64 * 1024];
            int read;
            while ((read = in.read(buffer)) != -1) digest.update(buffer, 0, read);
        }
        StringBuilder out = new StringBuilder();
        for (byte b : digest.digest()) out.append(String.format("%02x", b));
        return out.toString();
    }

    /** Validates package + newer version; returns archive info or throws. */
    private PackageInfo verifyApk(File file, String expectedSha256) throws Exception {
        if (!file.exists() || file.length() < 1024) {
            throw new IOException("Downloaded file is incomplete");
        }
        if (expectedSha256 != null && expectedSha256.matches("[a-fA-F0-9]{64}")) {
            String actual = sha256Hex(file);
            if (!actual.equalsIgnoreCase(expectedSha256)) {
                // Never install a file that is not the pinned official APK.
                file.delete();
                throw new IOException("Checksum mismatch: downloaded file is corrupt");
            }
        }
        PackageInfo archive = getContext().getPackageManager()
                .getPackageArchiveInfo(file.getAbsolutePath(), 0);
        if (archive == null) {
            file.delete();
            throw new IOException("Downloaded file is not a valid app package");
        }
        if (!getContext().getPackageName().equals(archive.packageName)) {
            file.delete();
            throw new IOException("Downloaded package is not FixHub");
        }
        long archiveCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? archive.getLongVersionCode() : archive.versionCode;
        if (archiveCode <= currentVersionCode()) {
            file.delete();
            throw new IOException("Downloaded version is not newer than the installed app");
        }
        return archive;
    }

    private JSObject readyResult(File file, PackageInfo archive) throws Exception {
        JSObject result = new JSObject();
        result.put("path", file.getAbsolutePath());
        result.put("bytes", file.length());
        result.put("sha256", sha256Hex(file));
        result.put("versionName", archive.versionName == null ? "" : archive.versionName);
        result.put("versionCode", Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? archive.getLongVersionCode() : archive.versionCode);
        result.put("canInstall", canInstall());
        return result;
    }

    private void emitProgress(long done, long total) {
        JSObject data = new JSObject();
        data.put("bytesDownloaded", done);
        data.put("totalBytes", total);
        data.put("percent", total > 0 ? (int) Math.min(100, (done * 100) / total) : 0);
        notifyListeners("downloadProgress", data);
    }


    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static long versionCodeOf(PackageInfo info) {
        if (info == null) return 0;
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? info.getLongVersionCode() : info.versionCode;
    }

    static long installedVersionCode(Context context) {
        try {
            return versionCodeOf(context.getPackageManager()
                    .getPackageInfo(context.getPackageName(), 0));
        } catch (Exception e) {
            return 0;
        }
    }

    static String installedVersionName(Context context) {
        try {
            PackageInfo info = context.getPackageManager()
                    .getPackageInfo(context.getPackageName(), 0);
            return info.versionName == null ? "" : info.versionName;
        } catch (Exception e) {
            return "";
        }
    }

    /** Delete the downloaded update files. User data (login, records)
     *  is never touched - only the updater's own cache folder. */
    static void clearDownloadedUpdates(Context context) {
        try {
            File dir = new File(context.getCacheDir(), "updates");
            File[] files = dir.listFiles();
            if (files != null) {
                for (File file : files) file.delete();
            }
        } catch (Exception ignored) {
            // Cache cleanup must never block the update result.
        }
    }

    /** Record a finished update for the UI banner and clear pending. */
    static void finalizeUpdated(Context context, String fromVersion, String toVersion) {
        prefs(context).edit()
                .remove("pendingFromCode").remove("pendingFromName")
                .remove("pendingTargetCode").remove("pendingTargetName")
                .remove("pendingStartedAt").remove("pendingSessionId")
                .remove("pendingPath").remove("installResult")
                .remove("installResultMessage")
                .putString("justUpdatedFrom", fromVersion == null ? "" : fromVersion)
                .putString("justUpdatedTo", toVersion == null ? "" : toVersion)
                .putLong("lastSeenVersionCode", installedVersionCode(context))
                .putString("lastSeenVersionName", installedVersionName(context))
                .apply();
        clearDownloadedUpdates(context);
    }

    /** Installer aborted/failed: keep the result for the UI to show
     *  once, clear the pending install so retry starts clean. The
     *  verified APK file is kept so Install can be retried at once. */
    static void finalizeInstallFailed(Context context, String result, String message) {
        prefs(context).edit()
                .remove("pendingFromCode").remove("pendingFromName")
                .remove("pendingTargetCode").remove("pendingTargetName")
                .remove("pendingStartedAt").remove("pendingSessionId")
                .remove("pendingPath")
                .putString("installResult", result)
                .putString("installResultMessage", message == null ? "" : message)
                .apply();
    }

    /** Relaunch MainActivity in a fresh task, then kill this process
     *  so no old code/shell survives in memory. */
    static void relaunchAndKill(Context context) {
        Intent intent = context.getPackageManager()
                .getLaunchIntentForPackage(context.getPackageName());
        if (intent == null) {
            intent = new Intent(context, MainActivity.class);
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_CLEAR_TASK
                | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        context.startActivity(intent);
        new Handler(Looper.getMainLooper()).postDelayed(
                () -> Process.killProcess(Process.myPid()), 350);
    }

    private void clearWebViewCache() {
        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getActivity().runOnUiThread(() -> {
                    try {
                        getBridge().getWebView().clearCache(true);
                    } catch (Exception ignored) {
                    }
                });
            }
        } catch (Exception ignored) {
        }
    }

    /** True when this package was updated over an earlier install
     *  (not a fresh install): Android keeps firstInstallTime across
     *  updates and bumps lastUpdateTime on every install. */
    static boolean wasUpdatedOverOlderBuild(Context context) {
        try {
            PackageInfo info = context.getPackageManager()
                    .getPackageInfo(context.getPackageName(), 0);
            return info.lastUpdateTime - info.firstInstallTime > 60_000;
        } catch (Exception e) {
            return false;
        }
    }

    @Override
    public void load() {
        super.load();
        // Fresh process after an update (Android normally kills the old
        // process during install): finalize the persisted pending
        // install and drop stale cache so the new shell runs. A manual
        // install over the old build (no pending record) is caught by
        // the last-seen version comparison.
        try {
            Context context = getContext();
            SharedPreferences prefs = prefs(context);
            long current = installedVersionCode(context);
            long pendingFrom = prefs.getLong("pendingFromCode", 0);
            long lastSeen = prefs.getLong("lastSeenVersionCode", 0);
            if (pendingFrom > 0 && current > pendingFrom) {
                finalizeUpdated(context,
                        prefs.getString("pendingFromName", ""),
                        installedVersionName(context));
                clearWebViewCache();
            } else if (lastSeen > 0 && current > lastSeen
                    && !prefs.contains("justUpdatedTo")) {
                finalizeUpdated(context,
                        prefs.getString("lastSeenVersionName", ""),
                        installedVersionName(context));
                clearWebViewCache();
            } else if (lastSeen == 0 && wasUpdatedOverOlderBuild(context)
                    && !prefs.contains("justUpdatedTo")) {
                // First run of a build that has this updater, installed
                // over an older build whose updater could not record a
                // pending install (the 1.2.8 -> 1.2.9 transition):
                // lastUpdateTime >> firstInstallTime proves an update,
                // so still clear stale cache and show the banner.
                finalizeUpdated(context, "", installedVersionName(context));
                clearWebViewCache();
            } else if (current > 0) {
                prefs.edit()
                        .putLong("lastSeenVersionCode", current)
                        .putString("lastSeenVersionName", installedVersionName(context))
                        .apply();
            }
        } catch (Exception ignored) {
            // Never let update bookkeeping crash app startup.
        }
    }

    @PluginMethod
    public void downloadUpdate(PluginCall call) {
        String url = call.getString("url", "");
        String version = call.getString("version", "");
        String expectedSha256 = call.getString("sha256", "");
        long expectedSize = call.getLong("size", 0L);
        if (url == null || url.isEmpty()) {
            call.reject("Missing update download URL", "network");
            return;
        }
        boolean secure = url.startsWith("https://")
                || url.startsWith("http://localhost")
                || url.startsWith("http://127.0.0.1");
        if (!secure) {
            call.reject("Update URL must use HTTPS", "network");
            return;
        }
        if (!downloading.compareAndSet(false, true)) {
            call.reject("An update download is already running", "busy");
            return;
        }
        cancelRequested.set(false);
        executor.execute(() -> {
            HttpURLConnection connection = null;
            try {
                File ready = readyFile(version);
                if (ready.exists()) {
                    try {
                        PackageInfo archive = verifyApk(ready, expectedSha256);
                        emitProgress(ready.length(), ready.length());
                        call.resolve(readyResult(ready, archive));
                        return;
                    } catch (Exception stale) {
                        ready.delete();
                    }
                }

                File partial = partialFile(version);
                long resumeFrom = partial.exists() ? partial.length() : 0;
                if (expectedSize > 0 && resumeFrom > expectedSize) {
                    partial.delete();
                    resumeFrom = 0;
                }
                long free = updatesDir().getUsableSpace();
                long needed = expectedSize > 0 ? expectedSize - resumeFrom : 0;
                if (needed > 0 && free > 0 && free < needed + 2_000_000L) {
                    call.reject("Not enough storage space for the update", "storage");
                    return;
                }

                connection = (HttpURLConnection) new URL(url).openConnection();
                connection.setConnectTimeout(20000);
                connection.setReadTimeout(30000);
                connection.setInstanceFollowRedirects(true);
                connection.setRequestProperty("Accept", APK_MIME);
                if (resumeFrom > 0) {
                    connection.setRequestProperty("Range", "bytes=" + resumeFrom + "-");
                }
                int status = connection.getResponseCode();
                boolean appending = status == HttpURLConnection.HTTP_PARTIAL && resumeFrom > 0;
                if (status == 416 && resumeFrom > 0) {
                    // Partial is already the whole file (or stale): verify it.
                    if (partial.renameTo(ready)) {
                        PackageInfo archive = verifyApk(ready, expectedSha256);
                        emitProgress(ready.length(), ready.length());
                        call.resolve(readyResult(ready, archive));
                        return;
                    }
                    partial.delete();
                    throw new IOException("Download could not resume, please retry");
                }
                if (status != HttpURLConnection.HTTP_OK && !appending) {
                    throw new IOException("Download failed (HTTP " + status + ")");
                }
                if (!appending) resumeFrom = 0;
                long contentLength = connection.getContentLengthLong();
                long total = expectedSize > 0 ? expectedSize
                        : (contentLength > 0 ? resumeFrom + contentLength : 0);
                emitProgress(resumeFrom, total);

                long done = resumeFrom;
                long lastEmit = 0;
                try (InputStream in = connection.getInputStream();
                     FileOutputStream out = new FileOutputStream(partial, appending)) {
                    byte[] buffer = new byte[64 * 1024];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        if (cancelRequested.get()) {
                            // Keep the .part file: Retry resumes from here.
                            call.reject("Download cancelled", "cancelled");
                            return;
                        }
                        out.write(buffer, 0, read);
                        done += read;
                        long now = System.currentTimeMillis();
                        if (now - lastEmit >= 150 || (total > 0 && done >= total)) {
                            lastEmit = now;
                            emitProgress(done, total);
                        }
                    }
                    out.flush();
                }
                if (total > 0 && done < total) {
                    throw new IOException("Connection interrupted during download");
                }
                if (ready.exists()) ready.delete();
                if (!partial.renameTo(ready)) {
                    throw new IOException("Could not finish the downloaded file");
                }
                PackageInfo archive = verifyApk(ready, expectedSha256);
                emitProgress(ready.length(), ready.length());
                call.resolve(readyResult(ready, archive));
            } catch (Exception e) {
                String message = e.getMessage() == null ? "Update download failed" : e.getMessage();
                String code = message.toLowerCase().contains("checksum") ? "checksum"
                        : message.toLowerCase().contains("storage") ? "storage" : "network";
                call.reject(message, code, e);
            } finally {
                if (connection != null) connection.disconnect();
                downloading.set(false);
            }
        });
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        cancelRequested.set(true);
        call.resolve();
    }

    /** Reopen path: a verified APK from an earlier session goes straight
     *  to Install instead of downloading again. */
    @PluginMethod
    public void checkDownloaded(PluginCall call) {
        String version = call.getString("version", "");
        String expectedSha256 = call.getString("sha256", "");
        executor.execute(() -> {
            try {
                File ready = readyFile(version);
                JSObject result = new JSObject();
                if (ready.exists()) {
                    PackageInfo archive = verifyApk(ready, expectedSha256);
                    result = readyResult(ready, archive);
                    result.put("downloaded", true);
                } else {
                    File partial = partialFile(version);
                    result.put("downloaded", false);
                    result.put("partialBytes", partial.exists() ? partial.length() : 0);
                    result.put("canInstall", canInstall());
                }
                call.resolve(result);
            } catch (Exception e) {
                JSObject result = new JSObject();
                result.put("downloaded", false);
                result.put("partialBytes", 0);
                result.put("canInstall", canInstall());
                call.resolve(result);
            }
        });
    }

    @PluginMethod
    public void installUpdate(PluginCall call) {
        String path = call.getString("path", "");
        File file = path == null || path.isEmpty() ? null : new File(path);
        if (file == null || !file.exists()) {
            call.reject("Downloaded update file is missing. Please download again.", "missing-file");
            return;
        }
        if (!canInstall()) {
            JSObject result = new JSObject();
            result.put("needsPermission", true);
            result.put("canInstall", false);
            call.resolve(result);
            return;
        }
        executor.execute(() -> {
            PackageInstaller.Session session = null;
            int sessionId = -1;
            try {
                // Re-verify right before install: package must be ours
                // and strictly newer, or this is not an update at all.
                PackageInfo archive = verifyApk(file, "");
                long targetCode = versionCodeOf(archive);
                String targetName = archive.versionName == null ? "" : archive.versionName;

                // Persist the pending install BEFORE committing, so the
                // result can be finalized even if Android kills this
                // process while replacing the package.
                prefs(getContext()).edit()
                        .putLong("pendingFromCode", currentVersionCode())
                        .putString("pendingFromName", installedVersionName(getContext()))
                        .putLong("pendingTargetCode", targetCode)
                        .putString("pendingTargetName", targetName)
                        .putLong("pendingStartedAt", System.currentTimeMillis())
                        .putString("pendingPath", file.getAbsolutePath())
                        .remove("installResult").remove("installResultMessage")
                        .apply();

                PackageInstaller installer =
                        getContext().getPackageManager().getPackageInstaller();
                PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(
                        PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                params.setAppPackageName(getContext().getPackageName());
                params.setSize(file.length());
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    // Ask Android to not require extra user action beyond
                    // the one confirmation; harmless where unsupported.
                    try {
                        params.setRequireUserAction(
                                PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
                    } catch (Exception ignored) {
                    }
                }
                sessionId = installer.createSession(params);
                prefs(getContext()).edit().putInt("pendingSessionId", sessionId).apply();
                session = installer.openSession(sessionId);
                try (InputStream in = new FileInputStream(file);
                     OutputStream out = session.openWrite("fixhub-update.apk", 0, file.length())) {
                    byte[] buffer = new byte[64 * 1024];
                    int read;
                    while ((read = in.read(buffer)) != -1) out.write(buffer, 0, read);
                    session.fsync(out);
                }
                Intent statusIntent = new Intent(getContext(), InstallStatusReceiver.class);
                statusIntent.setAction(ACTION_INSTALL_STATUS);
                PendingIntent pendingIntent = PendingIntent.getBroadcast(
                        getContext(), sessionId, statusIntent,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE);
                session.commit(pendingIntent.getIntentSender());
                JSObject result = new JSObject();
                result.put("needsPermission", false);
                result.put("canInstall", true);
                result.put("installerOpened", true);
                result.put("sessionId", sessionId);
                result.put("targetVersionCode", targetCode);
                result.put("targetVersionName", targetName);
                call.resolve(result);
            } catch (Exception e) {
                if (session != null) {
                    try { session.abandon(); } catch (Exception ignored) { }
                }
                // Nothing was committed: clear pending so no stale
                // "installing" state survives, UI shows Retry.
                prefs(getContext()).edit()
                        .remove("pendingFromCode").remove("pendingFromName")
                        .remove("pendingTargetCode").remove("pendingTargetName")
                        .remove("pendingStartedAt").remove("pendingSessionId")
                        .remove("pendingPath")
                        .apply();
                call.reject("Could not start the installer: " + e.getMessage(), "install", e);
            } finally {
                if (session != null) {
                    try { session.close(); } catch (Exception ignored) { }
                }
            }
        });
    }

    /**
     * The install truth for the UI, checked on launch and on resume.
     * "updated" only when the package versionCode increased past the
     * build that started the install; needsRestart when this old
     * process survived and must relaunch. "cancelled"/"failed" clears
     * the installing state for retry. "pending" changes nothing.
     */
    @PluginMethod
    public void getInstallState(PluginCall call) {
        try {
            Context context = getContext();
            SharedPreferences prefs = prefs(context);
            long current = installedVersionCode(context);
            JSObject result = new JSObject();
            result.put("currentVersionCode", current);
            result.put("currentVersionName", installedVersionName(context));
            long pendingFrom = prefs.getLong("pendingFromCode", 0);
            if (pendingFrom > 0 && current > pendingFrom) {
                String from = prefs.getString("pendingFromName", "");
                long startedAt = prefs.getLong("pendingStartedAt", 0);
                finalizeUpdated(context, from, installedVersionName(context));
                clearWebViewCache();
                boolean oldProcessSurvived = startedAt > 0 && PROCESS_STARTED_AT < startedAt;
                boolean restartAlreadyRequested =
                        prefs.getLong("restartRequestedForCode", 0) == current;
                result.put("status", "updated");
                result.put("needsRestart", oldProcessSurvived && !restartAlreadyRequested);
                result.put("fromVersion", from);
                result.put("versionName", installedVersionName(context));
                call.resolve(result);
                return;
            }
            String installResult = prefs.getString("installResult", "");
            if ("cancelled".equals(installResult) || "failed".equals(installResult)) {
                result.put("status", installResult);
                result.put("needsRestart", false);
                result.put("message", prefs.getString("installResultMessage", ""));
                call.resolve(result);
                return;
            }
            if (pendingFrom > 0) {
                int sessionId = prefs.getInt("pendingSessionId", -1);
                boolean sessionAlive = false;
                if (sessionId >= 0) {
                    try {
                        sessionAlive = context.getPackageManager().getPackageInstaller()
                                .getSessionInfo(sessionId) != null;
                    } catch (Exception ignored) {
                    }
                }
                long pendingAge = System.currentTimeMillis()
                        - prefs.getLong("pendingStartedAt", 0);
                if (!sessionAlive && sessionId >= 0 && pendingAge > 5000) {
                    // Session is gone and the version never changed:
                    // the user cancelled in the installer (or it failed
                    // without a status broadcast). Not a success.
                    finalizeInstallFailed(context, "cancelled",
                            "Install was cancelled, so FixHub was not updated. Tap Install to try again.");
                    result.put("status", "cancelled");
                    result.put("needsRestart", false);
                    result.put("message",
                            "Install was cancelled, so FixHub was not updated. Tap Install to try again.");
                    call.resolve(result);
                    return;
                }
                result.put("status", "pending");
                result.put("needsRestart", false);
                call.resolve(result);
                return;
            }
            if (prefs.contains("justUpdatedTo")) {
                result.put("status", "updated");
                result.put("needsRestart", false);
                result.put("fromVersion", prefs.getString("justUpdatedFrom", ""));
                result.put("versionName", prefs.getString("justUpdatedTo", ""));
                call.resolve(result);
                return;
            }
            result.put("status", "none");
            result.put("needsRestart", false);
            call.resolve(result);
        } catch (Exception e) {
            JSObject result = new JSObject();
            result.put("status", "none");
            result.put("needsRestart", false);
            call.resolve(result);
        }
    }

    /** UI consumed the updated/cancelled/failed state; do not show it
     *  again on the next launch. */
    @PluginMethod
    public void ackInstallState(PluginCall call) {
        prefs(getContext()).edit()
                .remove("justUpdatedFrom").remove("justUpdatedTo")
                .remove("installResult").remove("installResultMessage")
                .apply();
        call.resolve();
    }

    /** Force relaunch after a verified update: clear stale cache,
     *  start a fresh task, kill this (old) process. */
    @PluginMethod
    public void restartApp(PluginCall call) {
        Context context = getContext();
        prefs(context).edit()
                .putLong("restartRequestedForCode", installedVersionCode(context))
                .apply();
        clearDownloadedUpdates(context);
        clearWebViewCache();
        call.resolve();
        getActivity().runOnUiThread(() -> relaunchAndKill(context));
    }

    @PluginMethod
    public void openInstallSettings(PluginCall call) {
        try {
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getContext().getPackageName()));
            } else {
                intent = new Intent(Settings.ACTION_SECURITY_SETTINGS);
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not open install settings", "install", e);
        }
    }
}
