// Phone photos are often 4-12MB with EXIF location data. Before a
// chat/booking upload, shrink big images to max 1600px JPEG in the
// browser: faster send on mobile data, under the server size cap, and
// EXIF (including GPS) is stripped by the canvas re-encode. Anything
// that cannot be decoded (HEIC on some browsers, videos) is sent as
// the original file and the server magic-byte check still applies.
const MAX_DIMENSION = 1600;
const SKIP_BELOW_BYTES = 900 * 1024;

export async function compressImageFile(file) {
  if (!file || !String(file.type || "").startsWith("image/") || file.size <= SKIP_BELOW_BYTES) {
    return file;
  }
  if (typeof document === "undefined" || typeof createImageBitmap !== "function") {
    return file;
  }
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
    if (scale >= 1 && file.size <= 2 * 1024 * 1024) {
      bitmap.close?.();
      return file;
    }
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    if (!blob || blob.size >= file.size) {
      return file;
    }
    const name = String(file.name || "photo").replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], name, { type: "image/jpeg", lastModified: Date.now() });
  } catch {
    return file;
  }
}

export async function compressImageFiles(files = []) {
  return Promise.all(Array.from(files || []).map((file) => compressImageFile(file)));
}
