import bcrypt from "bcryptjs";
import { Schema, defineModel, ObjectId } from "../db/model.js";
import { stripPrivateUserFields } from "../utils/sanitizeUser.js";

const sellerApplicationSchema = new Schema(
  {
    status: {
      type: String,
      enum: ["none", "pending", "approved", "rejected", "suspended", "terminated"],
      default: "none"
    },
    businessName: String,
    displayName: String,
    phone: String,
    description: String,
    gcashNumber: String,
    bankName: String,
    bankAccountName: String,
    bankAccountNumber: String,
    submittedAt: Date,
    reviewedAt: Date,
    rejectionReason: String,
    adminNote: String
  },
  { _id: false }
);

const sellerPayoutRequestSchema = new Schema(
  {
    requestCode: String,
    requestedAmount: {
      type: Number,
      default: 0
    },
    status: {
      type: String,
      enum: ["pending", "approved", "paid", "rejected"],
      default: "pending"
    },
    note: String,
    adminNote: String,
    approvedReference: String,
    paidReference: String,
    requestedAt: Date,
    reviewedAt: Date,
    paidAt: Date
  },
  { timestamps: true }
);

const sellerPayoutDetailsSchema = new Schema(
  {
    gcashNumber: {
      type: String,
      default: ""
    },
    bankName: {
      type: String,
      default: ""
    },
    bankAccountName: {
      type: String,
      default: ""
    },
    bankAccountNumber: {
      type: String,
      default: ""
    }
  },
  { _id: false }
);

const sellerDisciplinaryEntrySchema = new Schema(
  {
    offenseNumber: {
      type: Number,
      default: 0
    },
    action: {
      type: String,
      enum: ["warning", "suspension", "termination"],
      default: "warning"
    },
    durationDays: {
      type: Number,
      default: 0
    },
    note: String,
    createdAt: Date,
    endsAt: Date
  },
  { _id: false }
);

const sellerAppealSchema = new Schema(
  {
    status: {
      type: String,
      enum: ["none", "pending", "approved", "rejected"],
      default: "none"
    },
    message: {
      type: String,
      default: ""
    },
    submittedAt: Date,
    reviewedAt: Date,
    adminNote: {
      type: String,
      default: ""
    }
  },
  { _id: false }
);

const technicianApplicationSchema = new Schema(
  {
    status: {
      type: String,
      enum: ["none", "pending", "approved", "rejected", "suspended"],
      default: "none"
    },
    specialties: {
      type: [String],
      default: []
    },
    experienceSummary: {
      type: String,
      default: ""
    },
    yearsExperience: {
      type: Number,
      default: 0
    },
    contactNumber: {
      type: String,
      default: ""
    },
    servicePoints: {
      type: [String],
      default: []
    },
    pickupMethods: {
      type: [String],
      default: ["drop_off"]
    },
    submittedAt: Date,
    reviewedAt: Date,
    approvedAt: Date,
    rejectionReason: {
      type: String,
      default: ""
    },
    adminNote: {
      type: String,
      default: ""
    }
  },
  { _id: false }
);

const userPresenceSchema = new Schema(
  {
    lastActiveAt: {
      type: Date,
      default: null
    }
  },
  { _id: false }
);

const userChatPreferenceSchema = new Schema(
  {
    emailAlertsEnabled: {
      type: Boolean,
      default: true
    }
  },
  { _id: false }
);

const userPushTokenSchema = new Schema(
  {
    token: {
      type: String,
      default: ""
    },
    platform: {
      type: String,
      default: "android"
    },
    deviceId: {
      type: String,
      default: ""
    },
    updatedAt: {
      type: Date,
      default: Date.now
    }
  },
  { _id: false }
);

const userSchema = new Schema(
  {
    firstName: {
      type: String,
      default: "",
      trim: true
    },
    lastName: {
      type: String,
      default: "",
      trim: true
    },
    name: {
      type: String,
      required: true,
      trim: true
    },
    email: {
      type: String,
      required: false,
      unique: true,
      sparse: true,
      lowercase: true,
      trim: true
    },
    password: {
      type: String,
      required: false
    },
    authProvider: {
      type: String,
      enum: ["local", "google", "facebook"],
      default: "local"
    },
    googleId: {
      type: String,
      default: ""
    },
    facebookId: {
      type: String,
      default: ""
    },
    role: {
      type: String,
      enum: ["admin", "customer", "seller"],
      default: "customer"
    },
    avatar: String,
    phone: String,
    birthDate: Date,
    gender: {
      type: String,
      enum: ["", "male", "female", "prefer_not_to_say"],
      default: ""
    },
    passwordResetToken: {
      type: String,
      default: ""
    },
    passwordResetExpiresAt: {
      type: Date,
      default: null
    },
    lastLoginAt: Date,
    tokenVersion: { type: Number, default: 0 },
    sellerProfile: {
      storeName: String,
      displayName: String,
      description: String,
      avatar: String,
      banner: String,
      servicePoints: {
        type: [String],
        default: []
      },
      statusNote: String,
      commissionRate: {
        type: Number,
        default: 10
      },
      isActive: {
        type: Boolean,
        default: false
      },
      approvedAt: Date,
      payoutDetails: {
        type: sellerPayoutDetailsSchema,
        default: () => ({})
      },
      payoutRequests: [sellerPayoutRequestSchema],
      totalPayoutApproved: {
        type: Number,
        default: 0
      },
      totalPayoutPaid: {
        type: Number,
        default: 0
      },
      discipline: {
        type: new Schema(
          {
            offenseCount: {
              type: Number,
              default: 0
            },
            currentStage: {
              type: String,
              enum: ["good_standing", "warning", "suspended", "terminated"],
              default: "good_standing"
            },
            suspendedAt: Date,
            suspendedUntil: Date,
            terminatedAt: Date,
            lastReason: {
              type: String,
              default: ""
            },
            history: {
              type: [sellerDisciplinaryEntrySchema],
              default: []
            }
          },
          { _id: false }
        ),
        default: () => ({})
      },
      appeal: {
        type: sellerAppealSchema,
        default: () => ({})
      }
    },
    sellerApplication: {
      type: sellerApplicationSchema,
      default: () => ({})
    },
    technicianApplication: {
      type: technicianApplicationSchema,
      default: () => ({})
    },
    presence: {
      type: userPresenceSchema,
      default: () => ({})
    },
    chatPreferences: {
      type: userChatPreferenceSchema,
      default: () => ({})
    },
    pushTokens: {
      type: [userPushTokenSchema],
      default: []
    },
    wishlist: [
      {
        type: ObjectId,
        ref: "Product"
      }
    ]
  },
  {
    timestamps: true,
    toJSON: { transform: stripPrivateUserFields }
  }
);

userSchema.pre("save", async function save(next) {
  if (!this.isModified("password") || !this.password) {
    next();
    return;
  }

  this.password = await bcrypt.hash(this.password, 10);
  next();
});

userSchema.methods.comparePassword = function comparePassword(candidatePassword) {
  if (!this.password) {
    return false;
  }

  return bcrypt.compare(candidatePassword, this.password);
};

export const User = defineModel("User", userSchema, { table: "users" });
