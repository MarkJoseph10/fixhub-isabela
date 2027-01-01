// Booking archives + visible logout/buttons (MJ Jan 1, 2027):
// - Pending/active, Completed archive, Cancelled archive are separate
//   pages for admin and customer, with counts, search, filter, sort.
// - Finishing/cancelling moves a job out of Pending automatically
//   (status grouping); archived admin detail is read-only with Reopen.
// - Profile/Account + labeled Log out are visible on phone and
//   desktop for admin and customer; logout clears session/private data.
// - Important buttons are labeled and not hidden on phone.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  REPAIR_ARCHIVE_GROUPS,
  countRepairsByArchiveGroup,
  getRepairArchiveGroup,
  getRepairReopenStatus,
  isArchivedRepairStatus
} from "../../frontend/src/utils/repairs.js";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("archive grouping: pending/active vs completed vs cancelled", () => {
  for (const status of ["pending", "reviewing", "quoted", "approved", "scheduled", "in_progress", "waiting_parts", "ready_for_pickup"]) {
    assert.equal(getRepairArchiveGroup(status), "pending", status);
    assert.equal(isArchivedRepairStatus(status), false, status);
  }
  assert.equal(getRepairArchiveGroup("completed"), "completed");
  assert.equal(getRepairArchiveGroup("cancelled"), "cancelled");
  // Rejected quote is closed work: cancelled archive, never pending,
  // never mixed into completed.
  assert.equal(getRepairArchiveGroup("rejected"), "cancelled");
  assert.ok(!REPAIR_ARCHIVE_GROUPS.completed.statuses.includes("cancelled"));
  assert.ok(!REPAIR_ARCHIVE_GROUPS.cancelled.statuses.includes("completed"));
  const counts = countRepairsByArchiveGroup([
    { status: "pending" }, { status: "ready_for_pickup" }, { status: "completed" },
    { status: "cancelled" }, { status: "rejected" }
  ]);
  assert.deepEqual(counts, { pending: 2, completed: 1, cancelled: 2 });
  assert.equal(getRepairReopenStatus("completed"), "in_progress");
  assert.equal(getRepairReopenStatus("cancelled"), "reviewing");
  assert.equal(getRepairReopenStatus("rejected"), "reviewing");
});

test("separate archive pages routed for admin and customer", async () => {
  const app = await read("../../frontend/src/App.jsx");
  for (const route of [
    'path="/admin/repairs"',
    'path="/admin/repairs/completed"',
    'path="/admin/repairs/cancelled"',
    'path="/repairs"',
    'path="/repairs/completed"',
    'path="/repairs/cancelled"'
  ]) {
    assert.ok(app.includes(route), `route ${route}`);
  }
  // Archive routes must be declared before the :id detail route.
  assert.ok(app.indexOf('path="/admin/repairs/completed"') < app.indexOf('path="/admin/repairs/:id"'));
  const workspace = await read("../../frontend/src/pages/shared/RepairWorkspacePage.jsx");
  // List shows only its own group (auto-move on complete/cancel).
  assert.match(workspace, /getRepairArchiveGroup\(repairRequest\.status\) !== archiveGroup/);
  assert.match(workspace, /Moved to the Completed archive/);
  assert.match(workspace, /Moved to the Cancelled archive/);
  // Tabs with counts, search, group status filter, sort.
  assert.match(workspace, /aria-label="Booking pages"/);
  assert.match(workspace, /archiveCounts\[key\]/);
  assert.match(workspace, /groupStatusOptions/);
  assert.match(workspace, /Sort by/);
  assert.match(workspace, /Search request number, issue, device, customer/);
  // Pending cards first: one Open action per card, no Message/Call
  // shortcuts; search/filter behind one Filter button (audit gap 11/12).
  for (const label of ["Accept booking", "Open booking", "Reopen booking", "Filter", 'aria-label="Chat"']) {
    assert.ok(workspace.includes(label), `label ${label}`);
  }
  // Archived admin detail read-only (fieldset) + reopen with note.
  assert.match(workspace, /disabled=\{Boolean\(isAdminMode && selectedIsArchived\)\}/);
  assert.match(workspace, /Completed archive — read-only/);
  assert.match(workspace, /Cancelled archive — read-only/);
  assert.match(workspace, /Reason for reopening \(required\)/);
  assert.match(workspace, /getRepairReopenStatus\(target\.status\)/);
  // Booking form only on the pending page.
  assert.match(workspace, /archiveGroup === "pending" && bookingOpen/);
});

test("admin home: pending first, archives minimized with counts", async () => {
  const home = await read("../../frontend/src/pages/admin/AdminHomePage.jsx");
  assert.match(home, /New bookings/);
  assert.match(home, /Pending \/ active/);
  assert.match(home, /Ready for pickup/);
  assert.match(home, /<details className="fx-more fx-card[^"]*">\s*<summary[^>]*>\s*<span>\s*Archives/);
  assert.match(home, /completedArchive/);
  assert.match(home, /cancelledArchive/);
  assert.ok(home.indexOf('aria-label="New bookings"') < home.indexOf("Completed {counts?.completedArchive"), "pending renders before archives strip");
  const sidebar = await read("../../frontend/src/components/layout/AdminSidebar.jsx");
  assert.match(sidebar, /Pending bookings/);
  assert.match(sidebar, /Completed archive/);
  assert.match(sidebar, /Cancelled archive/);
  assert.match(sidebar, /<AccountCard/);
});

test("visible Profile/Log out: navbar, native header, bottom nav, profile, sidebar", async () => {
  const navbar = await read("../../frontend/src/components/layout/Navbar.jsx");
  assert.doesNotMatch(navbar, /hidden !px-4 !py-2 md:inline-flex/);
  assert.doesNotMatch(navbar, /hidden !px-5 !py-2 md:inline-flex/);
  assert.match(navbar, /<UserRound size=\{15\} \/> Profile/);
  assert.match(navbar, /Signed in as/);
  assert.match(navbar, /Log out/);
  assert.match(navbar, /navigate\("\/auth"\)/);

  const header = await read("../../frontend/src/components/layout/NativeAppHeader.jsx");
  assert.match(header, /<UserRound size=\{15\} \/> Profile/);
  assert.match(header, /Log in/);
  assert.doesNotMatch(header, /ThemePicker/);

  const bottom = await read("../../frontend/src/components/layout/MobileBottomNav.jsx");
  assert.equal((bottom.match(/label: "Profile"/g) || []).length, 3, "admin + customer + technician profile tabs");

  const profile = await read("../../frontend/src/pages/store/ProfilePage.jsx");
  assert.match(profile, /<AccountCard/);
  assert.match(profile, /Completed archive/);
  assert.match(profile, /Cancelled archive/);
  assert.match(profile, /id="account-settings"/);

  const card = await read("../../frontend/src/components/layout/AccountCard.jsx");
  assert.match(card, /Your account/);
  assert.match(card, /roleLabel/);
  assert.match(card, /Shop settings|Account settings/);
  assert.match(card, /Yes, log out/);
  assert.match(card, /Stay logged in/);
  assert.match(card, /navigate\("\/auth"\)/);
});

test("logout clears session and private local data, keeps public prefs", async () => {
  const auth = await read("../../frontend/src/context/AuthContext.jsx");
  assert.match(auth, /clearStoredAuthToken\(\)/);
  assert.match(auth, /clearStoredPushToken\(\)/);
  assert.match(auth, /clearPrivateLocalData\(\)/);
  const storage = await read("../../frontend/src/utils/authStorage.js");
  for (const key of ["fixhub-guest-repair", "fixhub-cart", "fixhub-recently-viewed", "fixhub-bidding-my-bids", "fixhub-bidding-guest"]) {
    assert.ok(storage.includes(key), `clears ${key}`);
  }
  assert.doesNotMatch(storage, /PRIVATE_LOCAL_KEYS = \[[^\]]*fixhub-theme/s);
  assert.match(storage, /sessionStorage\.clear\(\)/);
  // Chat + notifications already drop the previous user's data.
  const chat = await read("../../frontend/src/context/ChatContext.jsx");
  assert.match(chat, /setConversations\(\[\]\)/);
});

test("button audit: no important action hidden on phone, icon-only gets labels", async () => {
  const files = [
    "../../frontend/src/components/chat/RepairChatPanel.jsx",
    "../../frontend/src/pages/shared/MessagesPage.jsx"
  ];
  for (const file of files) {
    const source = await read(file);
    assert.doesNotMatch(source, /hidden (sm|md):inline-flex/, file);
  }
  const card = await read("../../frontend/src/components/auction/AuctionCard.jsx");
  assert.match(card, /<Share2 size=\{16\} \/> Share/);
  const layout = await read("../../frontend/src/layouts/AdminLayout.jsx");
  assert.equal((layout.match(/<Menu size=\{16\} \/> Menu/g) || []).length, 2);
  assert.match(layout, /Completed archive/);
  assert.match(layout, /Cancelled archive/);
});

test("v1.3.4 manifests agree, minimum equals latest, no Later", async () => {
  const gradle = await read("../../frontend/android/app/build.gradle");
  assert.match(gradle, /versionCode 26/);
  assert.match(gradle, /versionName "1\.3\.4"/);
  const manual = await read("../../frontend/android/manual-apk-build.py");
  assert.match(manual, /"--version-code", "26", "--version-name", "1\.3\.4"/);
  const download = await read("../../frontend/src/utils/androidDownload.js");
  assert.match(download, /ANDROID_APP_VERSION = "1\.3\.4"/);
  const settings = await read("../src/services/storeSettingsService.js");
  assert.match(settings, /androidLatestVersion: "1\.3\.4"/);
  assert.match(settings, /androidMinimumVersion: "1\.3\.4"/);
});
