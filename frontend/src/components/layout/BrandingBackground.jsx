import { useEffect, useState } from "react";
import { useStoreSettings } from "../../context/StoreSettingsContext";
import { resolveMediaUrl } from "../../utils/media";

// Live animated background, finance-dashboard style: per-theme mesh
// gradient, slowly drifting accent blobs, and a faint grid pattern.
// Pure CSS transforms (GPU-cheap on phones), respects
// prefers-reduced-motion in index.css. If MJ uploads a custom shop
// background in settings it stays, faded under the theme layers so
// text contrast never depends on the photo.
export default function BrandingBackground() {
  const { settings, loading } = useStoreSettings();
  const [paused, setPaused] = useState(false);

  // The drifting blobs cost GPU/battery; freeze them in a hidden tab
  // and while the user is scrolling (Jan 1, 2027 scroll-lag fix:
  // animated blurred layers compositing over the viewport compete
  // with the scroll itself on a mid-range phone). Passive listener,
  // resume shortly after the scroll settles.
  useEffect(() => {
    let resumeTimer = 0;
    const onVisibility = () => setPaused(document.hidden);
    const onScroll = () => {
      setPaused(true);
      window.clearTimeout(resumeTimer);
      resumeTimer = window.setTimeout(() => {
        if (!document.hidden) setPaused(false);
      }, 180);
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    return () => {
      window.clearTimeout(resumeTimer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("scroll", onScroll, { capture: true });
    };
  }, []);
  const customUrl = !loading ? settings.backgroundImage?.url || "" : "";
  const isCustomPhoto = customUrl && !customUrl.includes("default-background");
  const photoUrl = isCustomPhoto ? resolveMediaUrl(customUrl) : "";

  return (
    <div aria-hidden className={`fx-live-bg${paused ? " fx-paused" : ""}`}>
      {photoUrl ? (
        <div className="fx-custom-photo" style={{ backgroundImage: `url("${photoUrl}")` }} />
      ) : null}
      <div className="fx-blob fx-blob-a" />
      <div className="fx-blob fx-blob-b" />
      <div className="fx-blob fx-blob-c" />
      <div className="fx-grid" />
    </div>
  );
}
