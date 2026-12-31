import { Schema, defineModel } from "../db/model.js";

// DB-backed media fallback (Jan 1, 2027): customer/admin chat and
// booking pictures must arrive even when Cloudinary env vars are not
// set on the host. Files are stored base64 in Postgres and served
// only through a signed URL (see uploadController.serveMediaAsset),
// so a picture link never works without its signature.
const mediaAssetSchema = new Schema(
  {
    kind: {
      type: String,
      enum: ["image", "video"],
      required: true
    },
    mimeType: {
      type: String,
      required: true,
      trim: true
    },
    sizeBytes: {
      type: Number,
      default: 0
    },
    originalName: {
      type: String,
      default: "",
      trim: true
    },
    folder: {
      type: String,
      default: "",
      trim: true
    },
    dataBase64: {
      type: String,
      required: true
    }
  },
  { timestamps: true }
);

export const MediaAsset = defineModel("MediaAsset", mediaAssetSchema, { table: "media_assets" });
