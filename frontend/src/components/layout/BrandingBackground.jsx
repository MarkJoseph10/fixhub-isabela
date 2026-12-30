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

  // The drifting blobs cost GPU/battery; freeze them in a hidden tab.
  useEffect(() => {
    const onVisibility = () => setPaused(document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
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
