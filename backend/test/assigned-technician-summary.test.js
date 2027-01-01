// Sequential Admin flow (Jan 1, 2027, v1.3.4 local): assigned
// summary is hidden after Assign; assignment lives in minimized
// completed summary and Change technician is a minimized correction.
// No feature removed: reassign, final approval, payout, and the
// admin / customer / technician progress UI all stay.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("assigned summary hidden, choices behind minimized Change technician", async () => {
  const panel = await read("../../frontend/src/components/technician/AssignTechnicianPanel.jsx");
  assert.doesNotMatch(panel, /Technician assigned summary/);
  assert.match(panel, /Change technician/);
  assert.match(panel, /variant = "all"/);
  assert.match(panel, /Waiting for technician to accept/);
  assert.match(panel, /sequential-main-action/);
  assert.match(panel, /ConfirmSheet/);
  assert.match(panel, /confirmKind === "assign"/);
  // Share-contact toggle may stay; assignment confirm is the sheet.
  // Choices render only when unassigned/Me or after expanding reassign.
  assert.match(panel, /const showAssignChoices = showAssignSection && \(!hasTechnician \|\| showReassign\)/);
  assert.match(panel, /\{showAssignChoices \? \(/);
  assert.match(panel, /Change technician/);
  assert.match(panel, /aria-expanded=\{showReassign\}/);
  assert.match(panel, /Change technician \/ reassign/);
  assert.match(panel, /Save assignment/);
  // Saving an assignment collapses back to the summary.
  assert.match(panel, /if \(key === "assign"\) setShowReassign\(false\)/);
  // Technician list is not fetched while the choices are hidden.
  assert.match(panel, /if \(showAssignChoices\) load\(\)/);
});

test("unassigned and Me (Admin) still show assign choices, nothing removed", async () => {
  const panel = await read("../../frontend/src/components/technician/AssignTechnicianPanel.jsx");
  for (const token of [
    "Me (Admin)", "Unassigned", "Pick one:",
    "Choose technician", "Job deadline (optional)",
    "Share customer contact with technician",
    "Reason for changing assignment (required)",
    "Assign technician",
    // Final approval + payout stay visible outside the hidden choices.
    "Admin final approval", "Approve for pickup", "Send back with note",
    "Earnings split (Admin)", "Mark technician payout paid",
    "Assignment locked."
  ]) {
    assert.ok(panel.includes(token), token);
  }
  const choicesEnd = panel.indexOf("Save assignment");
  const approvalStart = panel.indexOf(">Admin final approval<");
  assert.ok(choicesEnd > -1 && approvalStart > choicesEnd, "final approval after assign choices block");
});

test("admin, customer, technician progress UI + assigned summary", async () => {
  const workspace = await read("../../frontend/src/pages/shared/RepairWorkspacePage.jsx");
  assert.doesNotMatch(workspace, /RepairProcessWizard[^>]*role="admin"/); // MJ: no Admin step guide
  assert.match(workspace, /RepairProcessWizard repair=\{selectedRepair\} role="customer"/);
  assert.doesNotMatch(workspace, /Technician assigned summary/);
  assert.match(workspace, /Open booking/);
  assert.match(workspace, /getCustomerFriendlyStatusLabel\(selectedRepair\.status\)/);
  // Admin sticky button is short English now (Jan 1, 2027 simple
  // acceptance); the panel confirm still says Save assignment.
  assert.match(workspace, /assign: selectedRepair[\s\S]*?label: "Save"/);

  const tech = await read("../../frontend/src/pages/technician/TechnicianPages.jsx");
  assert.match(tech, /RepairProcessWizard repair=\{job\} role="technician"/);
  assert.doesNotMatch(tech, /Technician assigned summary/);
  assert.match(tech, /TechnicianProgressSummary/);
  assert.match(tech, /Repair progress summary/);
  assert.match(tech, /technicianNextAction\(job\)/);
  // Technician still cannot assign anyone.
  assert.doesNotMatch(tech, /AssignTechnicianPanel/);
});

test("v1.3.4 manifests agree, minimum equals latest", async () => {
  const gradle = await read("../../frontend/android/app/build.gradle");
  assert.match(gradle, /versionCode 26/);
  assert.match(gradle, /versionName "1\.3\.4"/);
  const manual = await read("../../frontend/android/manual-apk-build.py");
  assert.match(manual, /versionCode", "26"/);
  assert.match(manual, /"1\.3\.4"/);
  const download = await read("../../frontend/src/utils/androidDownload.js");
  assert.match(download, /ANDROID_APP_VERSION = "1\.3\.4"/);
  const settings = await read("../../backend/src/services/storeSettingsService.js");
  assert.match(settings, /androidLatestVersion: "1\.3\.4"/);
  assert.match(settings, /androidMinimumVersion: "1\.3\.4"/);
});
