import { Schema, defineModel, ObjectId } from "../db/model.js";

const conversationAttachmentSchema = new Schema(
  {
    type: {
      type: String,
      enum: ["image", "video"],
      required: true
    },
    url: {
      type: String,
      required: true
    },
    originalName: {
      type: String,
      default: ""
    },
    mimeType: {
      type: String,
      default: ""
    },
    sizeBytes: {
      type: Number,
      default: 0
    },
    publicId: {
      type: String,
      default: ""
    },
    width: {
      type: Number,
      default: null
    },
    height: {
      type: Number,
      default: null
    },
    durationSeconds: {
      type: Number,
      default: 0
    }
  },
  { _id: false }
);

const conversationTypingStateSchema = new Schema(
  {
    isTyping: {
      type: Boolean,
      default: false
    },
    user: {
      type: ObjectId,
      ref: "User",
      default: null
    },
    role: {
      type: String,
      enum: ["admin", "customer", "seller", "technician", null],
      default: null
    },
    updatedAt: {
      type: Date,
      default: null
    }
  },
  { _id: false }
);

const conversationReportSchema = new Schema(
  {
    reporter: {
      type: ObjectId,
      ref: "User",
      required: true
    },
    reporterRole: {
      type: String,
      enum: ["admin", "customer", "seller", "technician"],
      required: true
    },
    reason: {
      type: String,
      default: "",
      trim: true
    },
    message: {
      type: String,
      default: "",
      trim: true
    },
    createdAt: {
      type: Date,
      default: Date.now
    },
    resolvedAt: {
      type: Date,
      default: null
    },
    resolvedBy: {
      type: ObjectId,
      ref: "User",
      default: null
    },
    resolutionNote: {
      type: String,
      default: "",
      trim: true
    }
  },
  { _id: true }
);

const conversationMessageSchema = new Schema(
  {
    // Null for a guest customer (public booking, no account): the
    // message is tied to the repair and signed with senderName.
    sender: {
      type: ObjectId,
      ref: "User",
      default: null
    },
    senderName: {
      type: String,
      default: "",
      trim: true
    },
    senderRole: {
      type: String,
      enum: ["admin", "customer", "seller", "technician"],
      required: true
    },
    text: {
      type: String,
      default: "",
      trim: true
    },
    attachments: {
      type: [conversationAttachmentSchema],
      default: []
    },
    createdAt: {
      type: Date,
      default: Date.now
    }
  },
  { _id: true }
);

const conversationSchema = new Schema(
  {
    contextType: {
      type: String,
      enum: ["product", "order", "repair", "contact"],
      default: "product"
    },
    product: {
      type: ObjectId,
      ref: "Product",
      default: null
    },
    order: {
      type: ObjectId,
      ref: "Order",
      default: null
    },
    repairRequest: {
      type: ObjectId,
      ref: "RepairRequest",
      default: null
    },
    // Null for a guest repair (public booking without an account).
    // The thread is then owned by the repairRequest and reached with
    // the guest session token issued by request number + contact.
    customer: {
      type: ObjectId,
      ref: "User",
      default: null
    },
    guestName: {
      type: String,
      default: "",
      trim: true
    },
    // Contact-form guests (no account, no repair yet): reply path is
    // the email/contact they gave. Admin-only in serializers.
    guestEmail: {
      type: String,
      default: "",
      trim: true,
      lowercase: true
    },
    guestContact: {
      type: String,
      default: "",
      trim: true
    },
    contactReference: {
      type: String,
      default: "",
      trim: true
    },
    // Private guest access link for a contact thread (no account):
    // only the SHA-256 hash of the token is stored, never the token
    // itself. Expires, and revoking (or recovery rotating it) kills
    // the old link. Never serialized to any client.
    guestAccessTokenHash: {
      type: String,
      default: "",
      trim: true
    },
    guestAccessTokenIssuedAt: {
      type: Date,
      default: null
    },
    guestAccessTokenExpiresAt: {
      type: Date,
      default: null
    },
    guestAccessTokenRevokedAt: {
      type: Date,
      default: null
    },
    seller: {
      type: ObjectId,
      ref: "User",
      default: null
    },
    // Assigned technician for a repair thread. Set/cleared by admin
    // assignment only; a technician can open exactly this thread
    // while they are the current assignee.
    technician: {
      type: ObjectId,
      ref: "User",
      default: null
    },
    subject: {
      type: String,
      default: ""
    },
    status: {
      type: String,
      enum: ["open", "waiting_customer", "waiting_seller", "waiting_technician", "waiting_admin", "resolved", "blocked"],
      default: "open"
    },
    lastMessageAt: {
      type: Date,
      default: Date.now
    },
    lastMessageSenderRole: {
      type: String,
      enum: ["", "admin", "customer", "seller", "technician"],
      default: ""
    },
    lastMessagePreview: {
      type: String,
      default: ""
    },
    hasAttachments: {
      type: Boolean,
      default: false
    },
    unread: {
      customer: {
        type: Number,
        default: 0
      },
      seller: {
        type: Number,
        default: 0
      },
      technician: {
        type: Number,
        default: 0
      },
      admin: {
        type: Number,
        default: 0
      }
    },
    lastReadAt: {
      customer: {
        type: Date,
        default: null
      },
      seller: {
        type: Date,
        default: null
      },
      technician: {
        type: Date,
        default: null
      },
      admin: {
        type: Date,
        default: null
      }
    },
    typing: {
      customer: {
        type: conversationTypingStateSchema,
        default: () => ({})
      },
      seller: {
        type: conversationTypingStateSchema,
        default: () => ({})
      },
      technician: {
        type: conversationTypingStateSchema,
        default: () => ({})
      },
      admin: {
        type: conversationTypingStateSchema,
        default: () => ({})
      }
    },
    escalation: {
      active: {
        type: Boolean,
        default: false
      },
      reason: {
        type: String,
        default: "",
        trim: true
      },
      createdAt: {
        type: Date,
        default: null
      },
      createdBy: {
        type: ObjectId,
        ref: "User",
        default: null
      },
      createdByRole: {
        type: String,
        enum: ["admin", "customer", "seller", "technician", null],
        default: null
      },
      resolvedAt: {
        type: Date,
        default: null
      },
      resolvedBy: {
        type: ObjectId,
        ref: "User",
        default: null
      }
    },
    moderation: {
      blockedAt: {
        type: Date,
        default: null
      },
      blockedBy: {
        type: ObjectId,
        ref: "User",
        default: null
      },
      blockedByRole: {
        type: String,
        enum: ["admin", "customer", "seller", "technician", null],
        default: null
      },
      blockReason: {
        type: String,
        default: "",
        trim: true
      },
      reports: {
        type: [conversationReportSchema],
        default: []
      }
    },
    messages: {
      type: [conversationMessageSchema],
      default: []
    }
  },
  { timestamps: true }
);

conversationSchema.index({ customer: 1, lastMessageAt: -1 });
conversationSchema.index({ seller: 1, lastMessageAt: -1 });
conversationSchema.index({ technician: 1, lastMessageAt: -1 });
conversationSchema.index({ product: 1, customer: 1, lastMessageAt: -1 });
conversationSchema.index({ order: 1, customer: 1, lastMessageAt: -1 });
conversationSchema.index({ repairRequest: 1, customer: 1, lastMessageAt: -1 });
conversationSchema.index({ contextType: 1, status: 1, lastMessageAt: -1 });

export const Conversation = defineModel("Conversation", conversationSchema, { table: "conversations" });
