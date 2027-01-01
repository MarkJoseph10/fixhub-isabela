// MJ Jan 1, 2027: button text one line only, never 2-line wrap,
// phone + desktop, customer/admin/technician. Rows wrap or labels
// shorten; no feature/button removed.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("global one-line button rule with card-button exception", async () => {
  const css = await read("../../frontend/src/index.css");
  const layer = css.slice(css.indexOf("One-line button labels"));
  assert.ok(layer.includes("button:not(.fx-chat-row):not(.fx-theme-option)"));
  assert.ok(layer.includes("white-space: nowrap"));
  assert.ok(layer.includes("button p, summary p"), "card descriptions still wrap");
  assert.ok(layer.includes(".flex:has(> button)"), "button rows wrap instead");
  assert.ok(layer.includes("flex-wrap: wrap"));
  assert.ok(layer.includes(".fx-admin-tile-label"), "admin tiles one line");
  assert.ok(layer.includes(".fx-wordmark-place { display: none; }"), "logo never clipped");
});

test("long labels shortened, features kept", async () => {
  const cases = [
    ["../../frontend/src/components/technician/AssignTechnicianPanel.jsx", "Assign technician", "Assign technician (Admin only)"],
    ["../../frontend/src/pages/technician/TechnicianPages.jsx", "Submit for Admin approval", "Mark done — submit for Admin approval"],
    ["../../frontend/src/pages/technician/TechnicianPages.jsx", "Accept & set password", "Accept invite and set password"],
    ["../../frontend/src/pages/store/ContactPage.jsx", "Continue chat", '"Continue conversation"}'],
    ["../../frontend/src/pages/store/ProfilePage.jsx", "Pending bookings", "My pending bookings"],
    ["../../frontend/src/pages/admin/SettingsPage.jsx", "Shop pictures", "Shop pictures (logo, banner, background)"],
    ["../../frontend/src/pages/admin/AdminEstimatePage.jsx", "Starter template", "Starter template: price many services at once"],
    ["../../frontend/src/pages/admin/AdminTechniciansPage.jsx", "Skills / cap / pay", "Edit skills / cap / commission"],
    ["../../frontend/src/pages/admin/AdminBiddingPage.jsx", "Advanced options", "Advanced options (reserve"],
    ["../../frontend/src/pages/shared/RepairWorkspacePage.jsx", "Message FixHub", 'label: "Message your repair desk"'],
    ["../../frontend/src/pages/store/BiddingDetailPage.jsx", 'label: "Min"', 'label: "Minimum"']
  ];
  for (const [file, kept, gone] of cases) {
    const src = await read(file);
    assert.ok(src.includes(kept), `${file} keeps ${kept}`);
    assert.ok(!src.includes(gone), `${file} dropped long label ${gone}`);
  }
  for (const file of ["../../frontend/src/utils/estimateChoices.js", "../src/services/estimateChoices.js"]) {
    const src = await read(file);
    assert.ok(src.includes("Final price after check-up"), file);
    assert.ok(!src.includes("Price may change if other parts are damaged"), file);
  }
});

test("important labels visible; technician job loads", async () => {
  const theme = await read("../../frontend/src/components/layout/ThemePicker.jsx");
  assert.ok(theme.includes("<span>Theme</span>"), "Theme label always visible");
  assert.ok(!theme.includes("hidden xl:inline"));
  const navbar = await read("../../frontend/src/components/layout/Navbar.jsx");
  assert.ok(navbar.includes("Light / dark / colors"));
  assert.ok(navbar.includes("Profile") && navbar.includes("Log out"));
  const bell = await read("../../frontend/src/components/layout/NotificationBell.jsx");
  assert.ok(bell.includes("fixed inset-x-2.5"), "alerts dropdown fits phone");
  const tech = await read("../../frontend/src/pages/technician/TechnicianPages.jsx");
  assert.ok(tech.includes("const jobData = await fetchRepairRequest(id); setJob(jobData)"));
  assert.ok(!tech.includes("data.repairRequest.technicianNotes"));
});
