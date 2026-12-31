import { Download, ImageOff, PlayCircle, RotateCcw, X } from "lucide-react";
import { useState } from "react";
import { resolveMediaUrl } from "../../utils/media";

// Chat pictures: thumbnail in the thread, tap for full view with a
// download action, and a visible retry when an image fails to load
// (slow connection) instead of a silent broken icon.
function AttachmentImage({ attachment, mediaUrl }) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [fullView, setFullView] = useState(false);
  const src = attempt ? `${mediaUrl}${mediaUrl.includes("?") ? "&" : "?"}retry=${attempt}` : mediaUrl;
  const downloadUrl = mediaUrl.includes("/api/media/")
    ? `${mediaUrl}${mediaUrl.includes("?") ? "&" : "?"}download=1`
    : mediaUrl;

  if (failed) {
    return (
      <div className="flex min-h-[120px] flex-col items-center justify-center gap-2 rounded-[18px] border border-white/10 bg-slate-950/40 px-3 py-4 text-center">
        <ImageOff size={20} className="text-slate-400" />
        <p className="text-xs text-slate-300">Picture could not load.</p>
        <button
          type="button"
          onClick={() => { setFailed(false); setAttempt((c) => c + 1); }}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white"
        >
          <RotateCcw size={13} /> Try again
        </button>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setFullView(true)}
        className="block w-full overflow-hidden rounded-[18px] border border-white/10 bg-slate-950/40 transition hover:border-white/25"
        aria-label="View picture full size"
      >
        <img
          loading="lazy"
          decoding="async"
          src={src}
          alt={attachment.originalName || "Chat picture"}
          className="max-h-[240px] w-full object-cover"
          onError={() => setFailed(true)}
        />
      </button>
      {fullView ? (
        <div
          className="fixed inset-0 z-[90] flex flex-col bg-black/95 p-3"
          role="dialog"
          aria-modal="true"
          aria-label="Picture full view"
          onClick={() => setFullView(false)}
        >
          <div className="flex items-center justify-between gap-2 pb-2">
            <p className="min-w-0 truncate text-sm text-white">{attachment.originalName || "Picture"}</p>
            <div className="flex shrink-0 gap-2">
              <a
                href={downloadUrl}
                download
                onClick={(event) => event.stopPropagation()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold text-white"
              >
                <Download size={14} /> Download
              </a>
              <button
                type="button"
                onClick={() => setFullView(false)}
                aria-label="Close picture"
                className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white"
              >
                <X size={17} />
              </button>
            </div>
          </div>
          <img
            src={mediaUrl}
            alt={attachment.originalName || "Chat picture full size"}
            className="min-h-0 w-full flex-1 object-contain"
          />
        </div>
      ) : null}
    </>
  );
}

export default function ChatMessageAttachments({ attachments = [] }) {
  const items = Array.isArray(attachments) ? attachments.filter((attachment) => attachment?.url) : [];

  if (!items.length) {
    return null;
  }

  return (
    <div className={`grid gap-2 ${items.length === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
      {items.map((attachment, index) => {
        const key = `${attachment.publicId || attachment.url}-${index}`;
        const mediaUrl = resolveMediaUrl(attachment.url);

        if (attachment.type === "video") {
          return (
            <div key={key} className="overflow-hidden rounded-[18px] border border-white/10 bg-slate-950/40">
              <video
                src={mediaUrl}
                controls
                preload="metadata"
                playsInline
                className="max-h-[240px] w-full bg-slate-950 object-cover"
              />
              <div className="flex items-center gap-2 px-3 py-2 text-xs text-slate-300">
                <PlayCircle size={14} className="text-brand-200" />
                <span className="truncate">{attachment.originalName || "Video attachment"}</span>
              </div>
            </div>
          );
        }

        return <AttachmentImage key={key} attachment={attachment} mediaUrl={mediaUrl} />;
      })}
    </div>
  );
}
