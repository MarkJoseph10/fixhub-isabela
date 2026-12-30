// Magic-byte file type detection. The client-supplied mimetype is never
// trusted on its own: an upload is only accepted when its actual bytes
// match an allowed image/video format. SVG is deliberately not allowed
// (it is XML that can carry script).

function startsWithBytes(buffer, bytes, offset = 0) {
  if (!buffer || buffer.length < offset + bytes.length) {
    return false;
  }
  return bytes.every((byte, index) => buffer[offset + index] === byte);
}

function asciiAt(buffer, start, length) {
  if (!buffer || buffer.length < start + length) {
    return "";
  }
  return buffer.toString("ascii", start, start + length);
}

const IMAGE_TYPES = [
  { mimeType: "image/jpeg", test: (b) => startsWithBytes(b, [0xff, 0xd8, 0xff]) },
  { mimeType: "image/png", test: (b) => startsWithBytes(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  { mimeType: "image/gif", test: (b) => asciiAt(b, 0, 4) === "GIF8" },
  { mimeType: "image/webp", test: (b) => asciiAt(b, 0, 4) === "RIFF" && asciiAt(b, 8, 4) === "WEBP" },
  {
    mimeType: "image/avif",
    test: (b) => asciiAt(b, 4, 4) === "ftyp" && ["avif", "avis"].includes(asciiAt(b, 8, 4))
  },
  {
    mimeType: "image/heic",
    test: (b) =>
      asciiAt(b, 4, 4) === "ftyp" &&
      ["heic", "heix", "hevc", "hevx", "mif1", "msf1", "heim", "heis"].includes(asciiAt(b, 8, 4))
  }
];

const VIDEO_TYPES = [
  {
    mimeType: "video/mp4",
    test: (b) =>
      asciiAt(b, 4, 4) === "ftyp" &&
      ["isom", "iso2", "iso3", "iso4", "iso5", "iso6", "avc1", "mp41", "mp42", "dash", "M4V "].includes(asciiAt(b, 8, 4))
  },
  {
    mimeType: "video/quicktime",
    test: (b) => asciiAt(b, 4, 4) === "ftyp" && asciiAt(b, 8, 4) === "qt  "
  },
  // WebM and Matroska share the EBML header.
  { mimeType: "video/webm", test: (b) => startsWithBytes(b, [0x1a, 0x45, 0xdf, 0xa3]) },
  { mimeType: "video/x-msvideo", test: (b) => asciiAt(b, 0, 4) === "RIFF" && asciiAt(b, 8, 4) === "AVI " }
];

export function detectFileType(buffer) {
  if (!buffer || !buffer.length) {
    return null;
  }

  for (const type of IMAGE_TYPES) {
    if (type.test(buffer)) {
      return { kind: "image", mimeType: type.mimeType };
    }
  }

  for (const type of VIDEO_TYPES) {
    if (type.test(buffer)) {
      return { kind: "video", mimeType: type.mimeType };
    }
  }

  return null;
}

export const ALLOWED_IMAGE_MIME_TYPES = IMAGE_TYPES.map((type) => type.mimeType).concat("image/heif");
export const ALLOWED_VIDEO_MIME_TYPES = VIDEO_TYPES.map((type) => type.mimeType).concat("video/x-matroska");
