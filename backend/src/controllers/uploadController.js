import crypto from "crypto";
import { Readable } from "stream";
import { env } from "../config/env.js";
import { MediaAsset } from "../models/MediaAsset.js";
import { cloudinary, isCloudinaryConfigured } from "../config/cloudinary.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { detectFileType } from "../utils/fileType.js";

function buildUploadResponse(file, type, cloudinaryResult = null) {
  return {
    message: `${type === "video" ? "Video" : "Image"} uploaded successfully`,
    type,
    url: cloudinaryResult?.secure_url || "",
    mimeType: file.mimetype,
    sizeBytes: file.size,
    publicId: cloudinaryResult?.public_id || "",
    width: cloudinaryResult?.width || null,
    height: cloudinaryResult?.height || null,
    durationSeconds: cloudinaryResult?.duration || 0
  };
}

// Pictures must arrive even when Cloudinary is not configured on the
// host (that silently broke customer chat/booking photos: every
// upload answered 500). Cloudinary stays the first choice when set;
// otherwise the file is stored in Postgres and served through a
// signed /api/media URL. Magic bytes are validated either way.
const MAX_DB_MEDIA_BYTES = 10 * 1024 * 1024;

export function signMediaAssetId(id) {
  return crypto.createHmac("sha256", env.jwtSecret).update(`media:${id}`).digest("hex").slice(0, 32);
}

export function mediaAssetUrl(id) {
  return `/api/media/${id}?t=${signMediaAssetId(id)}`;
}

async function storeMediaInDatabase(file, type, folder) {
  if (file.buffer.length > MAX_DB_MEDIA_BYTES) {
    throw new ApiError(413, "That file is too large to send. Please send a smaller photo or a shorter video.");
  }
  const asset = await MediaAsset.create({
    kind: type === "video" ? "video" : "image",
    mimeType: file.mimetype,
    sizeBytes: file.buffer.length,
    originalName: String(file.originalname || "").slice(0, 180),
    folder: folder || "",
    dataBase64: file.buffer.toString("base64")
  });
  return {
    secure_url: mediaAssetUrl(asset._id),
    public_id: String(asset._id),
    width: null,
    height: null,
    duration: 0
  };
}

export async function uploadBufferToCloudinary(file, type, options = {}) {
  // Magic-byte validation: the declared mimetype is not trusted. The
  // bytes must match an allowed format of the expected kind, otherwise
  // nothing is stored. This also blocks SVG/script uploads renamed as
  // images.
  const detected = detectFileType(file?.buffer);
  const expectedKind = type === "video" ? "video" : "image";
  if (!detected || detected.kind !== expectedKind) {
    throw new ApiError(400, expectedKind === "video"
      ? "Uploaded file is not a valid MP4, MOV, WebM, MKV, or AVI video"
      : "Uploaded file is not a valid JPEG, PNG, GIF, WebP, AVIF, or HEIC image");
  }
  file.mimetype = detected.mimeType;

  const resourceType = options.resourceType || (type === "video" ? "video" : "image");
  const folder = options.folder || (type === "video" ? "fixhub/videos" : "fixhub/images");

  if (!isCloudinaryConfigured) {
    return storeMediaInDatabase(file, type, folder);
  }

  try {
    return await new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        { folder, resource_type: resourceType },
        (error, result) => (error ? reject(error) : resolve(result))
      );
      Readable.from(file.buffer).pipe(uploadStream);
    });
  } catch {
    // Cloudinary configured but failing must not lose the customer's
    // picture either; fall back to database storage.
    return storeMediaInDatabase(file, type, folder);
  }
}

// Signed media delivery: the signature is only ever handed to people
// authorized for the repair/chat that contains the picture.
export const serveMediaAsset = asyncHandler(async (req, res) => {
  const id = String(req.params.id || "");
  const provided = String(req.query.t || "");
  const expected = signMediaAssetId(id);
  const valid = provided.length === expected.length
    && crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
  if (!valid) {
    throw new ApiError(404, "Media not found");
  }
  const asset = await MediaAsset.findById(id);
  if (!asset) {
    throw new ApiError(404, "Media not found");
  }
  const buffer = Buffer.from(asset.dataBase64 || "", "base64");
  res.setHeader("Content-Type", asset.mimeType || "application/octet-stream");
  res.setHeader("Content-Length", buffer.length);
  res.setHeader("Cache-Control", "private, max-age=86400");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const safeName = String(asset.originalName || "fixhub-media").replace(/[^a-zA-Z0-9._-]/g, "_");
  res.setHeader(
    "Content-Disposition",
    `${req.query.download === "1" ? "attachment" : "inline"}; filename="${safeName}"`
  );
  res.send(buffer);
});

export const uploadImage = asyncHandler(async (req, res) => {
  if (!req.file) {
    res.status(400).json({ message: "No image uploaded" });
    return;
  }

  const result = await uploadBufferToCloudinary(req.file, "image");

  res.status(201).json({
    ...buildUploadResponse(req.file, "image", result),
    imageUrl: result.secure_url
  });
});

export const uploadVideoFile = asyncHandler(async (req, res) => {
  if (!req.file) {
    res.status(400).json({ message: "No video uploaded" });
    return;
  }

  const result = await uploadBufferToCloudinary(req.file, "video");
  res.status(201).json(buildUploadResponse(req.file, "video", result));
});
