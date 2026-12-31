// Full-screen chat thread page (MJ Jan 1, 2027): "full screen mo na
// yang chat sa page hindi yung naka head lang dapat may sariling
// page yan". The thread is its own route outside the store/admin
// layouts (no title card, navbar, or bottom nav), the customer
// track chat opens as a full-screen modal route, old
// ?conversation=<id> deep links redirect, and notification links
// point at the thread page. Static contract checks, no DB needed.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("thread routes render outside store/admin layouts", async () => {
  const app = await read("../../frontend/src/App.jsx");
  const customerThread = app.indexOf('path="/messages/:conversationId"');
  const adminThread = app.indexOf('path="/admin/messages/:conversationId"');
  const storeLayout = app.indexOf("<StoreLayout />");
  assert.ok(customerThread > -1, "customer thread route exists");
  assert.ok(adminThread > -1, "admin thread route exists");
  assert.ok(customerThread < storeLayout, "customer thread is outside StoreLayout");
  assert.ok(adminThread < storeLayout, "admin thread is outside AdminLayout");
  assert.match(app, /path="\/admin\/messages\/:conversationId"[\s\S]{0,200}adminOnly/);
  // Inbox routes stay in their layouts.
  assert.match(app, /path="\/messages"/);
  assert.match(app, /path="\/admin\/messages"/);
});

test("MessagesPage: full-screen thread, legacy redirect, back to inbox", async () => {
  const page = await read("../../frontend/src/pages/shared/MessagesPage.jsx");
  assert.match(page, /fx-chat-page/, "thread page fills the viewport");
  assert.match(page, /useVisualViewportHeight\(isThreadPage\)/, "keyboard-safe height");
  assert.match(page, /legacyConversationId/, "old ?conversation= links handled");
  assert.match(page, /navigate\(`\$\{inboxBase\}\/\$\{legacyConversationId\}/, "legacy link redirects to thread page");
  assert.match(page, /function backToInbox\(\)/);
  assert.match(page, /aria-label="Back to inbox"/);
  assert.match(page, /openThread\(conversation\._id\)/, "inbox rows open the thread page");
  // No page title/head card on the thread page.
  assert.match(page, /\{!isThreadPage \? \(/);
  // Preserved chat features.
  for (const label of ["Add picture", "Add video", "Send message", "More actions"]) {
    assert.ok(page.includes(label), `keeps ${label}`);
  }
  assert.match(page, /quickReplies\.map/, "quick replies kept");
  assert.match(page, /activeTypingLabel/, "typing indicator kept");
  assert.match(page, /tel:/, "call action kept");
});

test("customer track chat opens full-screen via ?chat=1 modal route", async () => {
  const guest = await read("../../frontend/src/components/chat/GuestRepairChat.jsx");
  assert.match(guest, /fx-chat-overlay/, "full-screen overlay");
  assert.match(guest, /searchParams\.get\("chat"\) === "1"/, "modal route param");
  assert.match(guest, /Open chat/, "compact opener card on track page");
  assert.match(guest, /aria-label="Back to repair tracking"/);
  assert.match(guest, /<RepairChatPanel\s+fill/, "panel fills the page");
  const panel = await read("../../frontend/src/components/chat/RepairChatPanel.jsx");
  assert.match(panel, /fx-chat-fill/);
  assert.match(panel, /Add picture/);
  assert.match(panel, /Add video/);
});

test("chat CSS: viewport height, safe area, composer above keyboard", async () => {
  const css = await read("../../frontend/src/index.css");
  assert.match(css, /\.fx-chat-page \{[^}]*height: var\(--fx-vvh, 100dvh\)/s);
  assert.match(css, /\.fx-chat-overlay \{[^}]*position: fixed/s);
  assert.match(css, /env\(safe-area-inset-top/);
  assert.match(css, /\.fx-chat-composer \{[^}]*env\(safe-area-inset-bottom/s);
  assert.match(css, /\.fx-chat-iconbtn\.hidden \{ display: none; \}/);
});

test("notification links point at the thread page; polling covers it", async () => {
  const conversation = await read("../src/controllers/conversationController.js");
  assert.match(conversation, /return `\/admin\/messages\/\$\{conversationId\}`/);
  assert.match(conversation, /return `\/messages\/\$\{conversationId\}`/);
  const contact = await read("../src/controllers/contactController.js");
  assert.match(contact, /link: `\/admin\/messages\/\$\{conversation\._id\}`/);
  const chatContext = await read("../../frontend/src/context/ChatContext.jsx");
  assert.match(chatContext, /location\.pathname\.startsWith\("\/messages"\)/);
});

test("v1.2.2 manifests agree", async () => {
  const gradle = await read("../../frontend/android/app/build.gradle");
  assert.match(gradle, /versionCode 14/);
  assert.match(gradle, /versionName "1\.2\.2"/);
  const manual = await read("../../frontend/android/manual-apk-build.py");
  assert.match(manual, /"--version-code", "14", "--version-name", "1\.2\.2"/);
  assert.match(manual, /versionCode", "14"/);
  assert.match(manual, /versionName", "1\.2\.2"/);
  const download = await read("../../frontend/src/utils/androidDownload.js");
  assert.match(download, /ANDROID_APP_VERSION = "1\.2\.2"/);
  const settings = await read("../src/services/storeSettingsService.js");
  assert.match(settings, /androidLatestVersion: "1\.2\.2"/);
  assert.match(settings, /androidMinimumVersion: "1\.2\.0"/);
});
