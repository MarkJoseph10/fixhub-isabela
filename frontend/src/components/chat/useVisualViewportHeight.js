import { useEffect } from "react";

// Full-screen chat pages size themselves with --fx-vvh so the
// composer stays above the on-screen keyboard: visualViewport
// shrinks when the keyboard opens (iOS Safari, Android Chrome),
// while 100dvh alone can lag or not shrink at all. Android
// adjustResize also resizes the WebView, and the variable simply
// tracks whichever height is real. Inactive pages clear it so
// normal pages keep their regular dvh sizing.
// Ref-counted: two chat surfaces can overlap during a route change
// (thread page unmounting while the guest overlay mounts). Saving and
// restoring the previous inline overflow per-hook could restore
// "hidden" forever and lock page scroll app-wide, so only the first
// locker sets it and only the last unlocker clears it.
let bodyLockCount = 0;

export default function useVisualViewportHeight(active) {
  useEffect(() => {
    if (!active || typeof window === "undefined") return undefined;
    const root = document.documentElement;
    const viewport = window.visualViewport;

    const apply = () => {
      // Clamp to the layout viewport: a stale/oversized visual
      // height must never size the chat taller than the screen
      // (that pushed the composer under the keyboard on resize).
      const height = Math.min(
        viewport?.height || window.innerHeight,
        window.innerHeight || viewport?.height || 0
      );
      if (height > 0) root.style.setProperty("--fx-vvh", `${Math.round(height)}px`);
    };
    apply();
    viewport?.addEventListener("resize", apply);
    viewport?.addEventListener("scroll", apply);
    window.addEventListener("resize", apply);
    window.addEventListener("orientationchange", apply);
    window.addEventListener("pageshow", apply);

    bodyLockCount += 1;
    if (bodyLockCount === 1) {
      document.body.style.overflow = "hidden";
      window.scrollTo(0, 0);
    }

    return () => {
      viewport?.removeEventListener("resize", apply);
      viewport?.removeEventListener("scroll", apply);
      window.removeEventListener("resize", apply);
      window.removeEventListener("orientationchange", apply);
      window.removeEventListener("pageshow", apply);
      bodyLockCount = Math.max(0, bodyLockCount - 1);
      if (bodyLockCount === 0) {
        root.style.removeProperty("--fx-vvh");
        document.body.style.overflow = "";
      }
    };
  }, [active]);
}
