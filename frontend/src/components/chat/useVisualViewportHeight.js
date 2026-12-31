import { useEffect } from "react";

// Full-screen chat pages size themselves with --fx-vvh so the
// composer stays above the on-screen keyboard: visualViewport
// shrinks when the keyboard opens (iOS Safari, Android Chrome),
// while 100dvh alone can lag or not shrink at all. Android
// adjustResize also resizes the WebView, and the variable simply
// tracks whichever height is real. Inactive pages clear it so
// normal pages keep their regular dvh sizing.
export default function useVisualViewportHeight(active) {
  useEffect(() => {
    if (!active || typeof window === "undefined") return undefined;
    const root = document.documentElement;
    const viewport = window.visualViewport;

    const apply = () => {
      const height = viewport?.height || window.innerHeight;
      if (height > 0) root.style.setProperty("--fx-vvh", `${Math.round(height)}px`);
    };
    apply();
    viewport?.addEventListener("resize", apply);
    viewport?.addEventListener("scroll", apply);
    window.addEventListener("resize", apply);
    window.addEventListener("orientationchange", apply);

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.scrollTo(0, 0);

    return () => {
      viewport?.removeEventListener("resize", apply);
      viewport?.removeEventListener("scroll", apply);
      window.removeEventListener("resize", apply);
      window.removeEventListener("orientationchange", apply);
      root.style.removeProperty("--fx-vvh");
      document.body.style.overflow = previousOverflow;
    };
  }, [active]);
}
