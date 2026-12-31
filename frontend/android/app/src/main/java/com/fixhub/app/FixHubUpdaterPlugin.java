package com.fixhub.app;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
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
 * the installed build, then opens the Android system installer through
 * a FileProvider URI. Unknown-apps permission is reported back so the
 * UI can guide the user to the exact settings screen.
 */
@CapacitorPlugin(name = "FixHubUpdater")
public class FixHubUpdaterPlugin extends Plugin {
    private static final String APK_MIME = "application/vnd.android.package-archive";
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
        try {
            PackageInfo info = getContext().getPackageManager()
                    .getPackageInfo(getContext().getPackageName(), 0);
            return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? info.getLongVersionCode() : info.versionCode;
        } catch (Exception e) {
            return 0;
        }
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
        try {
            Uri uri = FileProvider.getUriForFile(getContext(),
                    getContext().getPackageName() + ".fileprovider", file);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, APK_MIME);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject result = new JSObject();
            result.put("needsPermission", false);
            result.put("canInstall", true);
            result.put("installerOpened", true);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Could not open the installer: " + e.getMessage(), "install", e);
        }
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
