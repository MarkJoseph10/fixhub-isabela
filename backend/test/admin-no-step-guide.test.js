// MJ Jan 1, 2027: alisin Admin step guide. Remove the Admin
// step/progress guide display only (also fixes the duplicate
// "Who will fix it?" heading). Sequential one-page/one-button flow,
// backend process protections, and customer/technician guides stay.
// Website only: no APK/version change.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("Admin has no step/progress guide; customer + technician keep theirs", async () => {
  const workspace = await read("../../frontend/src/pages/shared/RepairWorkspacePage.jsx");
  assert.doesNotMatch(workspace, /RepairProcessWizard[^>]*role="admin"/);
  assert.match(workspace, /RepairProcessWizard repair=\{selectedRepair\} role="customer"/);
  const tech = await read("../../frontend/src/pages/technician/TechnicianPages.jsx");
  assert.match(tech, /RepairProcessWizard repair=\{job\} role="technician"/);
});

test("sequential Admin flow + single Who will fix it heading stay", async () => {
  const workspace = await read("../../frontend/src/pages/shared/RepairWorkspacePage.jsx");
  // One current step page, one sticky main action, future hidden.
  for (const token of ["showStepPage", "sequentialStep", "sequential-main-action", "visibleAdminTabs", "isFutureAdminTab"]) {
    assert.ok(workspace.includes(token), token);
  }
  assert.match(workspace, /seqIn\("assign", "approve"\)/);
  const panel = await read("../../frontend/src/components/technician/AssignTechnicianPanel.jsx");
  assert.equal(panel.split("Who will fix it?").length - 1, 1, "single assign heading in panel");
  // Backend protections untouched by the display removal.
  const process = await read("../src/services/repairProcessService.js");
  assert.ok(process.length > 0, "backend process service present");
});
