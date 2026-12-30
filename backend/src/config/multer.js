import multer from "multer";
import { ALLOWED_IMAGE_MIME_TYPES, ALLOWED_VIDEO_MIME_TYPES } from "../utils/fileType.js";

const storage = multer.memoryStorage();

function createUploadValidationError(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

// First gate: declared mimetype must be on the allowlist (SVG and other
// scriptable formats are blocked). The real gate is magic-byte
// validation in uploadBufferToCloudinary, which every upload passes
// through before anything is stored.
function imageOnlyFilter(_, file, callback) {
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.mimetype)) {
    callback(createUploadValidationError("Only JPEG, PNG, GIF, WebP, AVIF, or HEIC image uploads are allowed"));
    return;
  }
  callback(null, true);
}

function videoOnlyFilter(_, file, callback) {
  if (!ALLOWED_VIDEO_MIME_TYPES.includes(file.mimetype)) {
    callback(createUploadValidationError("Only MP4, MOV, WebM, MKV, or AVI video uploads are allowed"));
    return;
  }
  callback(null, true);
}

function chatMediaFilter(_, file, callback) {
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.mimetype) && !ALLOWED_VIDEO_MIME_TYPES.includes(file.mimetype)) {
    callback(createUploadValidationError("Only image and video attachments are allowed"));
    return;
  }
  callback(null, true);
}

export const upload = multer({
  storage,
  fileFilter: imageOnlyFilter,
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1
  }
});

export const uploadVideo = multer({
  storage,
  fileFilter: videoOnlyFilter,
  limits: {
    fileSize: 20 * 1024 * 1024,
    files: 1
  }
});

// Chat and repair attachments: max 4 files (matches every route and the
// frontend), 20MB each.
export const uploadChatMedia = multer({
  storage,
  fileFilter: chatMediaFilter,
  limits: {
    fileSize: 20 * 1024 * 1024,
    files: 4
  }
});
