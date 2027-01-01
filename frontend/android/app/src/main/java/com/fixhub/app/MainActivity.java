package com.fixhub.app;

import android.content.SharedPreferences;
import android.os.Bundle;
import android.webkit.WebSettings;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Local in-app updater plugin (download progress + system
        // installer). Must register before the bridge starts.
        registerPlugin(FixHubUpdaterPlugin.class);
        super.onCreate(savedInstanceState);

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebSettings webSettings = getBridge().getWebView().getSettings();
            webSettings.setBuiltInZoomControls(false);
            webSettings.setDisplayZoomControls(false);
            webSettings.setSupportZoom(false);
            webSettings.setTextZoom(100);

            // Stale-shell guard: WebView HTTP cache survives an APK
            // update (app data is kept), so the new build could keep
            // serving the old index/assets and look like it never
            // updated. When the package versionCode changed since the
            // shell last ran, clear the WebView cache and reload once
            // so the bundled new shell is what actually loads. Login
            // and local records are not touched.
            try {
                SharedPreferences prefs =
                        getSharedPreferences("fixhub_updater", MODE_PRIVATE);
                long current = FixHubUpdaterPlugin.installedVersionCode(this);
                long shellVersion = prefs.getLong("shellVersionCode", 0);
                if (current > 0 && shellVersion != current) {
                    prefs.edit().putLong("shellVersionCode", current).apply();
                    // Clear even when shellVersion is 0: updating from
                    // a build without this guard (1.2.8) leaves the old
                    // shell in WebView cache. Reload only if a shell
                    // already ran, to avoid a pointless first-load loop.
                    getBridge().getWebView().clearCache(true);
                    if (shellVersion > 0) {
                        getBridge().getWebView().reload();
                    }
                }
            } catch (Exception ignored) {
                // Cache housekeeping must never block startup.
            }
        }
    }
}
