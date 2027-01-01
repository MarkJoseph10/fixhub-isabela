// MJ scope correction (Jan 1, 2027): clean design ONLY on technician
// pages + Admin technician management/assign panel. Customer/admin
// non-technician pages keep the previous (live) design and navy
// default theme. Technician assignment feature stays.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("clean palette is scoped, never global", async () => {
  const css = await read("../../frontend/src/index.css");
  const clean = css.slice(css.indexOf("Clean design — TECHNICIAN SCOPE ONLY"));
  assert.ok(clean.includes(".fx-clean-scope{"));
  assert.ok(clean.includes("#F6F7F9") && clean.includes("#0B9484"));
  // No global clean overrides left.
  assert.doesNotMatch(css, /:root, html\[data-theme="light"\] \{\s*\n\s*--fx-win:#F6F7F9/);
  assert.doesNotMatch(css, /\.fx-live-bg \.fx-blob[^{]*\{display:none/);
  assert.doesNotMatch(css, /fx-rolebar-customer|fx-bidding-card|fx-bidding-accent/);
  // Previous design tokens still the global defaults.
  assert.ok(css.includes("--fx-acc1: #38bdf8"));
  assert.ok(css.includes("radial-gradient(900px 560px"));
});

test("clean scope wraps technician + admin-technician surfaces only", async () => {
  const scoped = [
    "../../frontend/src/layouts/TechnicianLayout.jsx",
    "../../frontend/src/pages/admin/AdminTechniciansPage.jsx",
    "../../frontend/src/components/technician/AssignTechnicianPanel.jsx",
    "../../frontend/src/pages/technician/TechnicianPages.jsx"
  ];
  for (const file of scoped) assert.ok((await read(file)).includes("fx-clean-scope"), file);
  const app = await read("../../frontend/src/App.jsx");
  assert.match(app, /fx-clean-scope"><LazyBoundary label="Loading chat/);
  const unscoped = [
    "../../frontend/src/pages/store/HomePage.jsx",
    "../../frontend/src/pages/admin/AdminHomePage.jsx",
    "../../frontend/src/components/auction/AuctionCard.jsx",
    "../../frontend/src/layouts/StoreLayout.jsx",
    "../../frontend/src/layouts/AdminLayout.jsx"
  ];
  for (const file of unscoped) {
    const src = await read(file);
    assert.ok(!src.includes("fx-clean-scope"), file);
    assert.ok(!src.includes("fx-rolebar"), file);
  }
});

test("previous default theme restored; force update no Later intact", async () => {
  const themes = await read("../../frontend/src/theme/themes.js");
  assert.ok(themes.includes('DEFAULT_THEME_ID = "navy"'));
  const html = await read("../../frontend/index.html");
  assert.ok(html.includes('themes[saved] ? saved : "navy"'));
  assert.ok(!html.includes("#F6F7F9"));
  const settings = await read("../src/services/storeSettingsService.js");
  assert.ok(settings.includes('androidLatestVersion: "1.3.4"'));
  assert.ok(settings.includes('androidMinimumVersion: "1.3.4"'));
});

test("customer/admin old design: important actions labeled and visible, nothing removed", async () => {
  const navbar = await read("../../frontend/src/components/layout/Navbar.jsx");
  assert.match(navbar, /> Profile/); assert.match(navbar, /Log out/);
  assert.match(navbar, /Light \/ dark \/ colors/);
  assert.match(navbar, /isTechnician \? "\/technician\/profile" : "\/profile"/);
  const bell = await read("../../frontend/src/components/layout/NotificationBell.jsx");
  assert.match(bell, />Alerts</);
  const theme = await read("../../frontend/src/components/layout/ThemePicker.jsx");
  assert.match(theme, />Theme</);
  const adminLayout = await read("../../frontend/src/layouts/AdminLayout.jsx");
  assert.match(adminLayout, /\["\/admin\/technicians", "Technicians"\]/);
  const workspace = await read("../../frontend/src/pages/shared/RepairWorkspacePage.jsx");
  for (const label of ["Accept booking", "Check, then Accept", "Message", "Call", "Who will fix it?"]) {
    assert.ok(workspace.includes(label), label);
  }
  const assignPanel = await read("../../frontend/src/components/technician/AssignTechnicianPanel.jsx");
  assert.match(assignPanel, /assign-technician-panel/);
  assert.match(assignPanel, /Assign technician/);
  const native = await read("../../frontend/src/components/layout/NativeAppHeader.jsx");
  for (const label of ["Back", "Messages", "Alerts", "Profile"]) assert.ok(native.includes(label), label);
});
