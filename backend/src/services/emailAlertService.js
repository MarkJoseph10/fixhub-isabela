import axios from "axios";
import { env } from "../config/env.js";

export function isEmailAlertConfigured() {
  return Boolean(env.resendApiKey && env.alertFromEmail);
}

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function sendEmailAlert({ to, subject, html = "", text = "" }) {
  if (!isEmailAlertConfigured()) {
    return { skipped: true };
  }

  const recipient = String(to || "").trim().toLowerCase();
  const emailSubject = String(subject || "").trim();

  if (!recipient || !emailSubject) {
    return { skipped: true };
  }

  await axios.post(
    env.resendApiUrl,
    {
      from: env.alertFromEmail,
      to: [recipient],
      subject: emailSubject,
      html: html || `<p>${escapeHtml(text || emailSubject).replace(/\n/g, "<br>")}</p>`,
      text: text || subject,
      reply_to: env.alertReplyToEmail || undefined
    },
    {
      headers: {
        Authorization: `Bearer ${env.resendApiKey}`,
        "Content-Type": "application/json"
      },
      timeout: 10000
    }
  );

  return { skipped: false };
}
