package com.fixhub.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;

/**
 * Receives the real PackageInstaller result for FixHub's self-update.
 *
 * STATUS_PENDING_USER_ACTION launches Android's confirmation screen.
 * STATUS_SUCCESS is only trusted together with the package
 * versionCode check in the plugin (finalize + relaunch here so the
 * updated app literally restarts/opens instead of "nothing
 * happened"). Aborted/failed is recorded for the UI to show with a
 * retry - never treated as success.
 */
public class InstallStatusReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null
                || !FixHubUpdaterPlugin.ACTION_INSTALL_STATUS.equals(intent.getAction())) {
            return;
        }
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS,
                PackageInstaller.STATUS_FAILURE);
        String message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirm != null) {
                confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(confirm);
            }
            return;
        }
        if (status == PackageInstaller.STATUS_SUCCESS) {
            String from = FixHubUpdaterPlugin.prefs(context)
                    .getString("pendingFromName", "");
            long pendingFrom = FixHubUpdaterPlugin.prefs(context)
                    .getLong("pendingFromCode", 0);
            long current = FixHubUpdaterPlugin.installedVersionCode(context);
            if (pendingFrom == 0 || current > pendingFrom) {
                FixHubUpdaterPlugin.finalizeUpdated(context, from,
                        FixHubUpdaterPlugin.installedVersionName(context));
                // Literal restart: open the updated app in a fresh task
                // and kill this process so no old shell/code survives.
                FixHubUpdaterPlugin.relaunchAndKill(context);
            }
            // Version did not increase: do not claim success. The
            // plugin's resume check will report cancelled/failed.
            return;
        }
        boolean aborted = status == PackageInstaller.STATUS_FAILURE_ABORTED;
        FixHubUpdaterPlugin.finalizeInstallFailed(context,
                aborted ? "cancelled" : "failed",
                aborted
                        ? "Install was cancelled, so FixHub was not updated. Tap Install to try again."
                        : "Install did not finish, so FixHub was not updated. Tap Install to try again."
                                + (message == null || message.isEmpty() ? "" : " (" + message + ")"));
    }
}
