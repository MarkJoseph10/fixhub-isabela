import { Capacitor } from "@capacitor/core";
import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";

// Website/PWA: when a newer service worker is ready, show an update
// banner with Reload instead of silently serving the stale shell.
export default function WebUpdateBanner() {
  const [updateReady, setUpdateReady] = useState(false);

  useEffect(() => {
    if (Capacitor.isNativePlatform()) return undefined;
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return undefined;

    let registration = null;
    let onUpdateFound = null;
    const onControllerChange = () => setUpdateReady(true);

    navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        if (!reg) return;
        registration = reg;
        if (reg.waiting && navigator.serviceWorker.controller) setUpdateReady(true);
        onUpdateFound = () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) {
              setUpdateReady(true);
            }
          });
        };
        reg.addEventListener("updatefound", onUpdateFound);
        reg.update().catch(() => {});
      })
      .catch(() => {});
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    return () => {
      if (registration && onUpdateFound) registration.removeEventListener("updatefound", onUpdateFound);
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
    };
  }, []);

  if (!updateReady) return null;

  return (
    <div
      className="fx-web-update-banner fixed inset-x-3 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-[130] mx-auto flex max-w-md items-center gap-3 rounded-3xl border p-3.5 shadow-2xl sm:bottom-6"
      style={{ background: "var(--fx-card)", borderColor: "var(--fx-line)", color: "var(--fx-text)" }}
      role="status"
    >
      <p className="min-w-0 flex-1 text-sm leading-5">
        <strong>A newer FixHub version is ready.</strong>
        <span className="block text-xs" style={{ color: "var(--fx-dim)" }}>
          Reload to get the latest fixes.
        </span>
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-bold text-white"
        style={{ background: "linear-gradient(120deg, var(--fx-acc1), var(--fx-acc2))" }}
      >
        <RefreshCw size={14} /> Reload
      </button>
    </div>
  );
}
