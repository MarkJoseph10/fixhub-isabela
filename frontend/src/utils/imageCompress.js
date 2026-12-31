// Phone photos are often 4-12MB with EXIF location data. Before any
// upload, re-encode decodable pictures through a canvas at max
// 1600px: faster send on mobile data, under the server size cap, and
// EXIF (including GPS) is stripped by the re-encode even for small
// files. Animated GIFs keep their original bytes (canvas would freeze
// them; GIFs carry no EXIF GPS). Anything that cannot be decoded
// (HEIC on some browsers, videos) is sent as the original file and
// the server magic-byte check still applies.
const MAX_DIMENSION = 1600;

export async function compressImageFile(file) {
  if (!file || !String(file.type || "").startsWith("image/") || file.type === "image/gif") {
    return file;
  }
  if (typeof document === "undefined" || typeof createImageBitmap !== "function") {
    return file;
  }
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    // PNG keeps its alpha channel; everything else becomes JPEG.
    const outputType = file.type === "image/png" ? "image/png" : "image/jpeg";
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, outputType, 0.82));
    if (!blob) {
      return file;
    }
    // The re-encoded copy is used even when slightly larger: it is the
    // EXIF-free version. Only fall back when it would break the
    // server picture size cap while the original fits.
    if (blob.size > 5 * 1024 * 1024 && file.size <= 5 * 1024 * 1024 && scale >= 1) {
      return file;
    }
    const extension = outputType === "image/png" ? ".png" : ".jpg";
    const name = String(file.name || "photo").replace(/\.[^.]+$/, "") + extension;
    return new File([blob], name, { type: outputType, lastModified: Date.now() });
  } catch {
    return file;
  }
}

export async function compressImageFiles(files = []) {
  return Promise.all(Array.from(files || []).map((file) => compressImageFile(file)));
}
