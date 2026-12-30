import { Readable } from "stream";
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

export function uploadBufferToCloudinary(file, type, options = {}) {
  // Magic-byte validation: the declared mimetype is not trusted. The
  // bytes must match an allowed format of the expected kind, otherwise
  // nothing is stored. This also blocks SVG/script uploads renamed as
  // images.
  const detected = detectFileType(file?.buffer);
  const expectedKind = type === "video" ? "video" : "image";
  if (!detected || detected.kind !== expectedKind) {
    return Promise.reject(
      new ApiError(400, expectedKind === "video"
        ? "Uploaded file is not a valid MP4, MOV, WebM, MKV, or AVI video"
        : "Uploaded file is not a valid JPEG, PNG, GIF, WebP, AVIF, or HEIC image")
    );
  }
  file.mimetype = detected.mimeType;

  const resourceType = options.resourceType || (type === "video" ? "video" : "image");
  const folder = options.folder || (type === "video" ? "shopverse/videos" : "shopverse/images");

  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: resourceType
      },
      (error, result) => {
        if (error) {
          reject(error);
          return;
        }

        resolve(result);
      }
    );

    Readable.from(file.buffer).pipe(uploadStream);
  });
}

export const uploadImage = asyncHandler(async (req, res) => {
  if (!req.file) {
    res.status(400).json({ message: "No image uploaded" });
    return;
  }

  if (!isCloudinaryConfigured) {
    throw new ApiError(500, "Cloudinary is not configured on the server");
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

  if (!isCloudinaryConfigured) {
    throw new ApiError(500, "Cloudinary is not configured on the server");
  }

  const result = await uploadBufferToCloudinary(req.file, "video");
  res.status(201).json(buildUploadResponse(req.file, "video", result));
});
