import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  ImagePlus,
  LoaderCircle,
  RotateCcw,
  Trash2,
  Video
} from "lucide-react";
import api from "../../api/client";
import { apiErrorMessage } from "../../utils/apiError";
import { compressImageFile } from "../../utils/imageCompress";
import { resolveMediaUrl } from "../../utils/media";

// Buttons-only media adding (MJ Jan 1): nobody should type in a
// media address by hand. Every picture/video is added with Add picture,
// Take photo, or Add video, previewed as a thumbnail, and can be
// removed, replaced, or reordered. Stored URLs stay internal: legacy
// link-based media still displays as thumbnails and can be removed or
// replaced, but the URL itself is never shown as an editable field.

export const MAX_PICTURE_BYTES = 5 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 20 * 1024 * 1024;
const PICTURE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp", "image/avif", "image/heic", "image/heif"];
const VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm", "video/x-matroska", "video/x-msvideo"];

const buttonClass =
  "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50";
const smallButtonClass =
  "inline-flex min-h-[36px] items-center justify-center gap-1 rounded-full border border-white/10 bg-slate-950/60 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40";

export function validateMediaFile(file, kind) {
  if (!file) return "No file chosen.";
  const types = kind === "video" ? VIDEO_TYPES : PICTURE_TYPES;
  if (file.type && !types.includes(file.type)) {
    return kind === "video"
      ? "That file is not a supported video. Use MP4, MOV, WebM, MKV, or AVI."
      : "That file is not a supported picture. Use JPEG, PNG, GIF, WebP, AVIF, or HEIC.";
  }
  const limit = kind === "video" ? MAX_VIDEO_BYTES : MAX_PICTURE_BYTES;
  if (file.size > limit) {
    return kind === "video"
      ? "That video is too large (max 20 MB). Please send a shorter video."
      : "That picture is too large (max 5 MB). Please choose a smaller picture.";
  }
  return "";
}

function HiddenInput({ inputRef, accept, multiple, capture, onFiles }) {
  return (
    <input
      ref={inputRef}
      type="file"
      accept={accept}
      multiple={multiple}
      {...(capture ? { capture: "environment" } : {})}
      className="hidden"
      onChange={(event) => {
        const files = Array.from(event.target.files || []);
        event.target.value = "";
        if (files.length) onFiles(files);
      }}
    />
  );
}

// Deferred picker for booking/chat forms that send files with the form:
// Add picture / Take photo / Add video buttons only. Preview + remove
// are handled by the caller's pending-attachments list.
export function MediaButtons({ onFiles, disabled = false, showTakePhoto = true, showVideo = true, pictureLabel = "Add picture" }) {
  const galleryRef = useRef(null);
  const cameraRef = useRef(null);
  const videoRef = useRef(null);
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={disabled} onClick={() => galleryRef.current?.click()} className={buttonClass}>
        <ImagePlus size={15} /> {pictureLabel}
      </button>
      {showTakePhoto ? (
        <button type="button" disabled={disabled} onClick={() => cameraRef.current?.click()} className={buttonClass}>
          <Camera size={15} /> Take photo
        </button>
      ) : null}
      {showVideo ? (
        <button type="button" disabled={disabled} onClick={() => videoRef.current?.click()} className={buttonClass}>
          <Video size={15} /> Add video
        </button>
      ) : null}
      <HiddenInput inputRef={galleryRef} accept="image/*" multiple onFiles={onFiles} />
      <HiddenInput inputRef={cameraRef} accept="image/*" capture onFiles={onFiles} />
      <HiddenInput inputRef={videoRef} accept="video/*" multiple onFiles={onFiles} />
    </div>
  );
}

let pendingSeq = 0;

// Immediate-upload picker: files upload as soon as they are picked
// (compressed + EXIF-stripped first for pictures), with per-file
// progress, error + retry, preview thumbnails, remove/replace, and
// reorder for multiple pictures. `pictures` is [{ url, alt }] and
// `video` is a stored URL string; both stay internal data, never
// editable text fields.
export default function MediaPicker({
  label,
  help = "",
  pictures = [],
  onPicturesChange,
  maxPictures = 12,
  video = "",
  onVideoChange,
  allowVideo = false,
  pictureAlt = "",
  onBusyChange
}) {
  const [pending, setPending] = useState([]); // {id, kind, file, previewUrl, progress, error, replaceIndex}
  const galleryRef = useRef(null);
  const cameraRef = useRef(null);
  const videoRef = useRef(null);
  const replaceRef = useRef(null);
  const replaceVideoRef = useRef(null);
  const takeVideoRef = useRef(null);
  const replaceIndexRef = useRef(-1);
  const picturesRef = useRef(pictures);
  picturesRef.current = pictures;
  const single = maxPictures === 1;

  const busy = pending.some((item) => !item.error);
  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  useEffect(
    () => () => {
      pending.forEach((item) => item.previewUrl && URL.revokeObjectURL(item.previewUrl));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  function patchPending(id, patch) {
    setPending((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  async function uploadOne(item) {
    patchPending(item.id, { error: "", progress: 0 });
    try {
      const prepared = item.kind === "picture" ? await compressImageFile(item.file) : item.file;
      const invalid = validateMediaFile(prepared, item.kind);
      if (invalid) throw new Error(invalid);
      const payload = new FormData();
      payload.append(item.kind === "video" ? "video" : "image", prepared);
      const { data } = await api.post(item.kind === "video" ? "/uploads/video" : "/uploads", payload, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 120000,
        onUploadProgress: (event) => {
          if (event.total) patchPending(item.id, { progress: Math.round((event.loaded / event.total) * 100) });
        }
      });
      const url = data.url || data.imageUrl || "";
      if (!url) throw new Error("Upload finished but returned no file. Please try again.");
      if (item.kind === "video") {
        onVideoChange?.(url);
      } else if (item.replaceIndex >= 0) {
        const next = [...picturesRef.current];
        if (next[item.replaceIndex]) next[item.replaceIndex] = { ...next[item.replaceIndex], url };
        onPicturesChange(next);
      } else if (single) {
        onPicturesChange([{ url, alt: pictureAlt }]);
      } else {
        onPicturesChange([...picturesRef.current, { url, alt: pictureAlt }].slice(0, maxPictures));
      }
      setPending((current) => current.filter((entry) => entry.id !== item.id));
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    } catch (err) {
      patchPending(item.id, {
        error: apiErrorMessage(err, err?.message || "Upload failed. Check your connection and try again.")
      });
    }
  }

  function queueFiles(files, kind, replaceIndex = -1) {
    const room = kind === "picture" && replaceIndex < 0 && !single
      ? Math.max(0, maxPictures - picturesRef.current.length)
      : files.length;
    const items = files.slice(0, kind === "video" || single ? 1 : room).map((file) => ({
      id: ++pendingSeq,
      kind,
      file,
      previewUrl: URL.createObjectURL(file),
      progress: 0,
      error: "",
      replaceIndex
    }));
    if (!items.length) return;
    setPending((current) => [...current, ...items]);
    items.forEach((item) => uploadOne(item));
  }

  function removePicture(index) {
    onPicturesChange(pictures.filter((_, i) => i !== index));
  }

  function movePicture(index, direction) {
    const target = index + direction;
    if (target < 0 || target >= pictures.length) return;
    const next = [...pictures];
    [next[index], next[target]] = [next[target], next[index]];
    onPicturesChange(next);
  }

  const canAddPicture = single || pictures.length < maxPictures;

  return (
    <div>
      {label ? <p className="mb-1.5 block text-sm font-medium text-slate-200">{label}</p> : null}
      {help ? <p className="mb-2 text-xs leading-5 text-slate-500">{help}</p> : null}

      {pictures.length ? (
        <div className="mb-3 flex flex-wrap gap-3">
          {pictures.map((picture, index) => (
            <figure key={`${picture.url}-${index}`} className="w-28">
              <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-slate-950/40">
                <img
                  src={resolveMediaUrl(picture.url)}
                  alt={picture.alt || `Picture ${index + 1}`}
                  className="h-24 w-28 object-cover"
                  loading="lazy"
                  decoding="async"
                />
                {!single && index === 0 ? (
                  <span className="absolute left-1.5 top-1.5 rounded-full bg-brand-500 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                    Cover
                  </span>
                ) : null}
              </div>
              <figcaption className="mt-1.5 flex flex-wrap gap-1">
                {!single ? (
                  <>
                    <button type="button" aria-label={`Move picture ${index + 1} earlier`} disabled={index === 0} onClick={() => movePicture(index, -1)} className={smallButtonClass}>
                      <ArrowLeft size={12} />
                    </button>
                    <button type="button" aria-label={`Move picture ${index + 1} later`} disabled={index === pictures.length - 1} onClick={() => movePicture(index, 1)} className={smallButtonClass}>
                      <ArrowRight size={12} />
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    replaceIndexRef.current = index;
                    replaceRef.current?.click();
                  }}
                  className={smallButtonClass}
                >
                  Replace
                </button>
                <button type="button" aria-label={`Remove picture ${index + 1}`} onClick={() => removePicture(index)} className={smallButtonClass}>
                  <Trash2 size={12} /> Remove
                </button>
              </figcaption>
            </figure>
          ))}
        </div>
      ) : null}

      {allowVideo && video ? (
        <div className="mb-3 max-w-sm">
          <video src={resolveMediaUrl(video)} controls preload="metadata" className="w-full rounded-2xl border border-white/10 bg-slate-950 object-contain" />
          <div className="mt-1.5 flex flex-wrap gap-1">
            <button type="button" onClick={() => replaceVideoRef.current?.click()} className={smallButtonClass}>
              Replace video
            </button>
            <button type="button" onClick={() => onVideoChange?.("")} className={smallButtonClass}>
              <Trash2 size={12} /> Remove video
            </button>
          </div>
        </div>
      ) : null}

      {pending.length ? (
        <ul className="mb-3 space-y-2" aria-label="Uploading media">
          {pending.map((item) => (
            <li key={item.id} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-2.5">
              {item.kind === "video" ? (
                <video src={item.previewUrl} preload="metadata" className="h-14 w-20 shrink-0 rounded-xl bg-slate-950 object-cover" />
              ) : (
                <img src={item.previewUrl} alt="" className="h-14 w-20 shrink-0 rounded-xl object-cover" />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs text-slate-300">{item.file.name || (item.kind === "video" ? "Video" : "Picture")}</p>
                {item.error ? (
                  <p role="alert" className="mt-0.5 text-xs leading-5 text-rose-200">{item.error}</p>
                ) : (
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-950/60" role="progressbar" aria-valuenow={item.progress} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${Math.max(4, item.progress)}%` }} />
                  </div>
                )}
              </div>
              {item.error ? (
                <>
                  <button type="button" onClick={() => uploadOne(item)} className={smallButtonClass}>
                    <RotateCcw size={12} /> Retry
                  </button>
                  <button
                    type="button"
                    aria-label="Remove failed upload"
                    onClick={() => setPending((current) => current.filter((entry) => entry.id !== item.id))}
                    className={smallButtonClass}
                  >
                    <Trash2 size={12} />
                  </button>
                </>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                  <LoaderCircle size={13} className="animate-spin" /> {item.progress}%
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {canAddPicture ? (
          <>
            <button type="button" onClick={() => galleryRef.current?.click()} className={buttonClass}>
              <ImagePlus size={15} /> {single && pictures.length ? "Replace picture" : "Add picture"}
            </button>
            <button type="button" onClick={() => cameraRef.current?.click()} className={buttonClass}>
              <Camera size={15} /> Take photo
            </button>
          </>
        ) : (
          <p className="text-xs text-slate-500">Maximum {maxPictures} pictures. Remove one to add another.</p>
        )}
        {allowVideo && !video ? (
          <>
            <button type="button" onClick={() => videoRef.current?.click()} className={buttonClass}>
              <Video size={15} /> Add video
            </button>
            <button type="button" onClick={() => takeVideoRef.current?.click()} className={buttonClass}>
              <Camera size={15} /> Take video
            </button>
          </>
        ) : null}
      </div>

      <HiddenInput inputRef={galleryRef} accept="image/*" multiple={!single} onFiles={(files) => queueFiles(files, "picture")} />
      <HiddenInput inputRef={cameraRef} accept="image/*" capture onFiles={(files) => queueFiles(files, "picture")} />
      <HiddenInput inputRef={replaceRef} accept="image/*" onFiles={(files) => queueFiles(files, "picture", replaceIndexRef.current)} />
      <HiddenInput inputRef={videoRef} accept="video/*" onFiles={(files) => queueFiles(files, "video")} />
      <HiddenInput inputRef={replaceVideoRef} accept="video/*" onFiles={(files) => queueFiles(files, "video")} />
      <HiddenInput inputRef={takeVideoRef} accept="video/*" capture onFiles={(files) => queueFiles(files, "video")} />
    </div>
  );
}
