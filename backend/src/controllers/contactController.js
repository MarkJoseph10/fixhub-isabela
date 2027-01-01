import { ContactMessage } from "../models/ContactMessage.js";
import { Conversation } from "../models/Conversation.js";
import { RepairRequest } from "../models/RepairRequest.js";
import { createNotifications } from "../services/notificationService.js";
import {
  generateContactReference,
  guestContactAccessPath,
  guestContactProofMatches,
  guestContactThreadPath,
  issueGuestContactToken,
  normalizeContactReference
} from "../services/guestContactAccess.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { isValidEmail } from "../utils/validators.js";

// Contact form end-to-end. A submission creates a real conversation in
// Admin Messages with an unread badge + admin notification, and the
// guest (no account) gets a reference + private access link saved on
// their device so they can reopen the thread, see admin replies, and
// reply back. The token is stored only as a hash; recovery with
// reference + email/contact rotates it. See guestContactAccess.js.
async function uniqueContactReference() {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const reference = generateContactReference();
    const [conversation, contactMessage] = await Promise.all([
      Conversation.findOne({ contactReference: reference }),
      ContactMessage.findOne({ reference })
    ]);
    if (!conversation && !contactMessage) return reference;
  }
  throw new ApiError(500, "Your message could not be sent. Please try again.");
}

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

  const reference = await uniqueContactReference();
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

  // Private guest access link: plaintext returned once, hash stored.
  const { token, expiresAt } = issueGuestContactToken(conversation, now);
  await conversation.save();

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
      "Your message has been sent to FixHub. Tap View replies to see our answer and reply back — no account needed.",
    reference,
    conversationId: String(conversation._id),
    requestNumber: repairRequest?.requestNumber || "",
    guestAccessToken: token,
    guestAccessExpiresAt: expiresAt,
    accessPath: guestContactAccessPath(reference, token),
    threadPath: guestContactThreadPath(reference)
  });
});

// Recovery / existing-thread access: reference + the email or contact
// number from the original form. Works for threads created before the
// private link existed (they have reference + guest email/contact but
// no token) and for old contact messages that never became a
// conversation (migrated here on first recovery). Issuing a token
// rotates it, so any older private link stops working. Wrong proof
// and unknown reference get the same answer, so this cannot be used
// to probe which references exist.
export const recoverGuestContactThread = asyncHandler(async (req, res) => {
  const reference = normalizeContactReference(req.body?.reference || "");
  const proof = {
    email: req.body?.email || "",
    contact: req.body?.contact || req.body?.contactNumber || "",
    proof: req.body?.proof || ""
  };
  const notFound = () =>
    new ApiError(
      404,
      "We could not find a conversation with that reference and email/contact number. Check both and try again."
    );

  if (!/^MSG-[A-Z0-9]{6,12}$/.test(reference)) {
    throw notFound();
  }

  let conversation = await Conversation.findOne({ contactReference: reference });

  if (!conversation) {
    const contactMessage = await ContactMessage.findOne({ reference });
    if (!contactMessage) throw notFound();
    if (
      !guestContactProofMatches(
        { guestEmail: contactMessage.email, guestContact: contactMessage.contactNumber },
        proof
      )
    ) {
      throw notFound();
    }
    if (contactMessage.conversationId) {
      conversation = await Conversation.findById(contactMessage.conversationId);
    }
    if (!conversation) {
      // Legacy contact message with no thread: migrate it into Admin
      // Messages now, keeping the original message and date.
      const createdAt = contactMessage.createdAt ? new Date(contactMessage.createdAt) : new Date();
      conversation = await Conversation.create({
        contextType: "contact",
        repairRequest: null,
        customer: null,
        guestName: contactMessage.name || "",
        guestEmail: contactMessage.email || "",
        guestContact: contactMessage.contactNumber || "",
        contactReference: reference,
        subject: "Contact form message",
        status: "waiting_admin",
        lastMessageAt: createdAt,
        lastMessageSenderRole: "customer",
        lastMessagePreview: String(contactMessage.message || "").slice(0, 120),
        unread: { customer: 0, seller: 0, admin: contactMessage.status === "new" ? 1 : 0 },
        messages: [
          {
            sender: null,
            senderName: contactMessage.name || "",
            senderRole: "customer",
            text: contactMessage.message || "",
            attachments: [],
            createdAt
          }
        ]
      });
      contactMessage.conversationId = String(conversation._id);
      await contactMessage.save().catch(() => {});
    } else if (!conversation.contactReference) {
      conversation.contactReference = reference;
      if (!conversation.guestEmail) conversation.guestEmail = contactMessage.email || "";
      if (!conversation.guestContact) conversation.guestContact = contactMessage.contactNumber || "";
    }
  } else if (
    !guestContactProofMatches(
      { guestEmail: conversation.guestEmail, guestContact: conversation.guestContact },
      proof
    )
  ) {
    throw notFound();
  }

  const { token, expiresAt } = issueGuestContactToken(conversation);
  await conversation.save();

  res.json({
    message: "Conversation found. Your private link on this device is ready.",
    reference,
    conversationId: String(conversation._id),
    guestAccessToken: token,
    guestAccessExpiresAt: expiresAt,
    accessPath: guestContactAccessPath(reference, token),
    threadPath: guestContactThreadPath(reference)
  });
});

export const getContactMessages = asyncHandler(async (_, res) => {
  const messages = await ContactMessage.find().sort({ createdAt: -1 });
  res.json(messages);
});
