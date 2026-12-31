import crypto from "node:crypto";
import { ContactMessage } from "../models/ContactMessage.js";
import { Conversation } from "../models/Conversation.js";
import { RepairRequest } from "../models/RepairRequest.js";
import { createNotifications } from "../services/notificationService.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { isValidEmail } from "../utils/validators.js";

// Contact form end-to-end (MJ bug Jan 1: message sent but admin never
// received it). A submission now creates a real conversation in Admin
// Messages with an unread badge + admin notification, not just a
// stored row nobody sees. Reply path: admin replies in Messages; the
// guest gets an email alert at the address they gave (when email
// alerts are configured), and a linked repair can be followed on the
// track page.
export const submitContactMessage = asyncHandler(async (req, res) => {
  // Honeypot: real customers never fill the hidden "website" field.
  if (String(req.body?.website || "").trim()) {
    throw new ApiError(400, "Your message could not be sent. Please try again.");
  }

  const name = String(req.body?.name || "").trim();
  const email = String(req.body?.email || "").trim().toLowerCase();
  const contactNumber = String(req.body?.contactNumber || "").trim().slice(0, 30);
  const requestNumber = String(req.body?.requestNumber || "").trim().toUpperCase().slice(0, 30);
  const message = String(req.body?.message || "").trim();

  if (!name || name.length > 120) {
    throw new ApiError(400, "Please enter your name");
  }
  if (!isValidEmail(email)) {
    throw new ApiError(400, "Please enter a valid email address so we can reply");
  }
  if (message.length < 10 || message.length > 4000) {
    throw new ApiError(400, "Message must be between 10 and 4000 characters");
  }

  let repairRequest = null;
  if (requestNumber) {
    repairRequest = await RepairRequest.findOne({ requestNumber });
    if (!repairRequest) {
      throw new ApiError(
        400,
        "That request number was not found. Check it, or leave it blank and send again."
      );
    }
  }

  const reference = `MSG-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const signedInCustomer = req.user && req.user.role === "customer" ? req.user : null;
  const now = new Date();
  const preview = message.length > 120 ? `${message.slice(0, 117)}...` : message;

  const conversation = await Conversation.create({
    contextType: repairRequest ? "repair" : "contact",
    repairRequest: repairRequest?._id || null,
    customer: signedInCustomer?._id || repairRequest?.customer || null,
    guestName: signedInCustomer ? "" : name,
    guestEmail: email,
    guestContact: contactNumber,
    contactReference: reference,
    subject: repairRequest
      ? `Contact message about ${repairRequest.requestNumber}`
      : "Contact form message",
    status: "waiting_admin",
    lastMessageAt: now,
    lastMessageSenderRole: "customer",
    lastMessagePreview: preview,
    unread: { customer: 0, seller: 0, admin: 1 },
    messages: [
      {
        sender: signedInCustomer?._id || null,
        senderName: name,
        senderRole: "customer",
        text: message,
        attachments: [],
        createdAt: now
      }
    ]
  });

  await ContactMessage.create({
    name,
    email,
    contactNumber,
    requestNumber,
    reference,
    conversationId: String(conversation._id),
    message
  });

  await createNotifications({
    recipients: [
      {
        role: "admin",
        title: `New contact message from ${name}`,
        message: preview,
        link: `/admin/messages/${conversation._id}`,
        data: { conversationId: String(conversation._id), reference }
      }
    ],
    type: "contact_message",
    title: `New contact message from ${name}`,
    message: preview,
    link: `/admin/messages/${conversation._id}`,
    data: { conversationId: String(conversation._id), reference },
    createdBy: signedInCustomer?._id || null
  });

  res.status(201).json({
    message:
      "Your message has been sent to FixHub. We will reply to your email" +
      (repairRequest ? " and in your repair chat on the track page." : "."),
    reference,
    conversationId: String(conversation._id),
    requestNumber: repairRequest?.requestNumber || ""
  });
});

export const getContactMessages = asyncHandler(async (_, res) => {
  const messages = await ContactMessage.find().sort({ createdAt: -1 });
  res.json(messages);
});
