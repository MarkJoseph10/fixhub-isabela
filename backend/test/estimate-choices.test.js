// Estimate choices (Jan 1, 2027): customers pick device -> service ->
// issue; admin sets rates with the same choices. Choice-key matching,
// legacy keyword/free-text matching, no-rate = no price, overlap and
// coverage helpers, bulk starter save, and front/back catalog parity.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import test from "node:test";

process.env.NODE_ENV = "test";

test("catalog: all 27 services have issue choices ending in Other / not sure", async () => {
  const choices = await import("../src/services/estimateChoices.js");
  const { REPAIR_SERVICES } = await import("../src/controllers/repairController.js");
  assert.equal(REPAIR_SERVICES.length, 27);
  for (const service of REPAIR_SERVICES) {
    const list = choices.issueChoicesForService(service.key);
    assert.ok(list.length >= 4, `${service.key} needs sensible choices`);
    assert.equal(list[list.length - 1].key, "other_not_sure", service.key);
    const keys = list.map((choice) => choice.key);
    assert.equal(new Set(keys).size, keys.length, `${service.key} duplicate issue keys`);
    assert.ok(choices.shortServiceLabel(service), service.key);
  }
  // MJ's examples are present.
  assert.ok(choices.issueChoiceFor("lcd", "cracked_screen"));
  assert.ok(choices.issueChoiceFor("lcd", "black_screen"));
  assert.ok(choices.issueChoiceFor("lcd", "touch_not_working"));
  assert.ok(choices.issueChoiceFor("battery", "bloated"));
  assert.ok(choices.issueChoiceFor("battery", "fast_drain"));
  assert.ok(choices.issueChoiceFor("software", "fresh_install"));
  assert.ok(choices.issueChoiceFor("checkup", "blue_screen"));
  assert.ok(choices.issueChoiceFor("pc_build", "gaming"));
  assert.ok(choices.issueChoiceFor("pc_build", "office_school"));
  // Device filtering: phone never shows PC build; laptop shows software.
  const phoneKeys = choices.servicesForDevice("phone", REPAIR_SERVICES).map((s) => s.key);
  assert.ok(phoneKeys.includes("lcd") && !phoneKeys.includes("pc_build") && !phoneKeys.includes("software"));
  const laptopKeys = choices.servicesForDevice("laptop", REPAIR_SERVICES).map((s) => s.key);
  assert.ok(laptopKeys.includes("keyboard") && laptopKeys.includes("software") && !laptopKeys.includes("lcd"));
  assert.equal(choices.servicesForDevice("not_sure", REPAIR_SERVICES).length, 27);
});

test("catalog parity: frontend mirror matches backend", async () => {
  const backend = await import("../src/services/estimateChoices.js");
  const frontend = await import("../../frontend/src/utils/estimateChoices.js");
  assert.deepEqual(frontend.ESTIMATE_CHOICES, backend.ESTIMATE_CHOICES);
});

test("matching: choice key beats all-issues, legacy keyword still matches picks and free text", async () => {
  const ops = await import("../src/services/repairOpsService.js");
  const rates = [
    { serviceKey: "lcd", deviceType: "phone", issueKey: "", issueKeyword: "", minPrice: 800, maxPrice: 1500, active: true },
    { serviceKey: "lcd", deviceType: "phone", issueKey: "cracked_screen", issueKeyword: "cracked", minPrice: 900, maxPrice: 1200, active: true },
    { serviceKey: "battery", deviceType: "", issueKey: "", issueKeyword: "bloated", minPrice: 700, maxPrice: 1000, active: true },
    { serviceKey: "keyboard", deviceType: "laptop", issueKey: "dead_keys", issueKeyword: "", minPrice: 600, maxPrice: 900, active: true },
    { serviceKey: "lcd", deviceType: "phone", issueKey: "black_screen", issueKeyword: "black", minPrice: 1, maxPrice: 2, active: false }
  ];
  // Exact choice wins over all-issues.
  assert.equal(
    ops.buildEstimate(rates, { serviceKey: "lcd", deviceType: "phone", issueKey: "cracked_screen" }).minPrice,
    900
  );
  // Other issue falls back to all-issues rate.
  assert.equal(
    ops.buildEstimate(rates, { serviceKey: "lcd", deviceType: "phone", issueKey: "ghost_touch" }).minPrice,
    800
  );
  // Legacy keyword-only rate matches the customer's pick (no typing).
  assert.equal(
    ops.buildEstimate(rates, { serviceKey: "battery", deviceType: "phone", issueKey: "bloated" }).minPrice,
    700
  );
  // Legacy free-text request matches a choice rate through saved keyword.
  assert.equal(
    ops.buildEstimate(rates, { serviceKey: "lcd", deviceType: "phone", issue: "cracked po screen" }).minPrice,
    900
  );
  // Choice rate without keyword does not match unproven free text.
  assert.equal(
    ops.buildEstimate(rates, { serviceKey: "keyboard", deviceType: "laptop", issue: "some keys" }).hasEstimate,
    false
  );
  // Inactive never matches; black screen falls back to all-issues.
  assert.equal(
    ops.buildEstimate(rates, { serviceKey: "lcd", deviceType: "phone", issueKey: "black_screen" }).minPrice,
    800
  );
  // No rate at all: no invented price.
  const none = ops.buildEstimate(rates, { serviceKey: "pc_build", deviceType: "computer", issueKey: "gaming" });
  assert.equal(none.hasEstimate, false);
  assert.equal(none.minPrice, null);
  assert.match(none.message, /No price range is set/);
  // Device-specific rate does not match a different/unknown device.
  assert.equal(
    ops.buildEstimate(rates, { serviceKey: "lcd", deviceType: "tablet", issueKey: "cracked_screen" }).hasEstimate,
    false
  );
  assert.equal(
    ops.buildEstimate(rates, { serviceKey: "lcd", deviceType: "", issueKey: "cracked_screen" }).hasEstimate,
    false
  );
});

test("legacy keyword mapping: exact choice only, random/ambiguous words unmapped", async () => {
  const choices = await import("../src/services/estimateChoices.js");
  assert.equal(choices.issueKeyForLegacyKeyword("lcd", "cracked"), "cracked_screen");
  assert.equal(choices.issueKeyForLegacyKeyword("battery", "bloated"), "bloated");
  assert.equal(choices.issueKeyForLegacyKeyword("lcd", "asdfqwer"), "");
  assert.equal(choices.issueKeyForLegacyKeyword("lcd", "screen"), "", "ambiguous");
  assert.equal(choices.issueKeyForLegacyKeyword("battery", "charging"), "", "ambiguous");
  assert.equal(choices.issueKeyForLegacyKeyword("lcd", ""), "");
});

test("overlap, duplicate, and coverage helpers", async () => {
  const choices = await import("../src/services/estimateChoices.js");
  const { REPAIR_SERVICES } = await import("../src/controllers/repairController.js");
  const allIssues = { _id: "1", serviceKey: "lcd", deviceType: "phone", issueKey: "", issueKeyword: "", active: true };
  const cracked = { _id: "2", serviceKey: "lcd", deviceType: "phone", issueKey: "cracked_screen", issueKeyword: "cracked", active: true };
  const black = { _id: "3", serviceKey: "lcd", deviceType: "phone", issueKey: "black_screen", issueKeyword: "black", active: true };
  const tabletCracked = { _id: "4", serviceKey: "lcd", deviceType: "tablet", issueKey: "cracked_screen", issueKeyword: "cracked", active: true };
  assert.equal(choices.ratesOverlap(allIssues, cracked), true);
  assert.equal(choices.ratesOverlap(cracked, black), false);
  assert.equal(choices.ratesOverlap(cracked, tabletCracked), false);
  assert.equal(choices.isDuplicateRate(cracked, { ...cracked, _id: "9" }), true);
  assert.equal(choices.isDuplicateRate(cracked, black), false);
  // Inactive rates do not warn.
  assert.equal(choices.overlappingRates([{ ...allIssues, active: false }], cracked).length, 0);

  const coverage = choices.estimateCoverage(REPAIR_SERVICES, [
    cracked,
    { serviceKey: "battery", deviceType: "phone", issueKey: "", issueKeyword: "", active: false }
  ]);
  assert.equal(coverage.length, 27);
  const lcd = coverage.find((row) => row.serviceKey === "lcd");
  assert.equal(lcd.hasActive, true);
  assert.deepEqual(lcd.issueKeysCovered, ["cracked_screen"]);
  const battery = coverage.find((row) => row.serviceKey === "battery");
  assert.equal(battery.hasActive, false);
  assert.equal(battery.inactive, 1);
});

function freePort() {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

test("HTTP: guided rate setup, choice estimate, legacy estimate, bulk starter, coverage", async () => {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}/api`;
  const child = spawn(process.execPath, ["src/server.js"], {
    cwd: new URL("..", import.meta.url).pathname,
    env: {
      ...process.env,
      NODE_ENV: "test",
      PORT: String(port),
      DATABASE_URL: "pg-mem://estimate-choices-test",
      JWT_SECRET: "estimate-choices-test-secret",
      CLIENT_URL: "http://localhost:5173",
      ADMIN_NAME: "Estimate Admin",
      ADMIN_EMAIL: "estimate-admin@example.com",
      ADMIN_PASSWORD: "AdminPass123",
      SEED_SAMPLE_DATA: ""
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let childLog = "";
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
  const request = async (method, route, { token, body } = {}) => {
    const response = await fetch(`${base}${route}`, {
      method,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: response.status, json, text };
  };
  try {
    let healthy = false;
    for (let i = 0; i < 60 && !healthy; i += 1) {
      try { healthy = (await request("GET", "/health")).json?.status === "ok"; } catch { /* boot */ }
      if (!healthy) await new Promise((r) => setTimeout(r, 250));
    }
    assert.equal(healthy, true, childLog);
    const admin = (await request("POST", "/auth/login", {
      body: { email: "estimate-admin@example.com", password: "AdminPass123" }
    })).json.token;
    assert.ok(admin);

    // No rates yet: choice pick shows no price.
    const noRate = await request("POST", "/repairs/estimate", {
      body: { serviceKey: "lcd", deviceType: "phone", issueKey: "cracked_screen" }
    });
    assert.equal(noRate.json.estimate.hasEstimate, false);
    assert.equal(noRate.json.estimate.minPrice, null);
    assert.ok(noRate.json.estimateChoices.issuesByService.lcd.length >= 5);

    // Invalid issue choice for the service is rejected.
    const badChoice = await request("POST", "/repairs/estimate", {
      body: { serviceKey: "lcd", deviceType: "phone", issueKey: "gaming" }
    });
    assert.equal(badChoice.status, 400);

    // Admin guided rate: phone + LCD + cracked screen.
    const created = await request("POST", "/repairs/admin/estimate-rates", {
      token: admin,
      body: { serviceKey: "lcd", deviceType: "phone", issueKey: "cracked_screen", minPrice: 900, maxPrice: 1400, note: "Depends on the exact model", active: true }
    });
    assert.equal(created.status, 201, created.text);
    assert.equal(created.json.rate.issueKey, "cracked_screen");
    assert.equal(created.json.rate.issueKeyword, "cracked", "keyword auto-saved for older builds");

    // Customer pick matches; legacy free text matches too; other issue does not.
    const byChoice = await request("POST", "/repairs/estimate", {
      body: { serviceKey: "lcd", deviceType: "phone", issueKey: "cracked_screen" }
    });
    assert.equal(byChoice.json.estimate.minPrice, 900);
    assert.equal(byChoice.json.estimate.maxPrice, 1400);

    // MJ Jan 1: Brand/Model are the only free text; they echo back for
    // the summary/booking handoff and never change the rate. A typed
    // random issue word next to a picked choice is ignored.
    const withUnit = await request("POST", "/repairs/estimate", {
      body: { serviceKey: "lcd", deviceType: "phone", issueKey: "cracked_screen", brand: " Infinix ", model: "Smart 8", issue: "randomword" }
    });
    assert.equal(withUnit.status, 200, withUnit.text);
    assert.equal(withUnit.json.brand, "Infinix");
    assert.equal(withUnit.json.model, "Smart 8");
    assert.equal(withUnit.json.issue, "Cracked / broken screen");
    assert.equal(withUnit.json.estimate.minPrice, 900);
    const longUnit = await request("POST", "/repairs/estimate", {
      body: { serviceKey: "lcd", deviceType: "phone", issueKey: "cracked_screen", brand: "x".repeat(200), model: "y".repeat(200) }
    });
    assert.equal(longUnit.json.brand.length, 60);
    assert.equal(longUnit.json.model.length, 60);
    const byText = await request("POST", "/repairs/estimate", {
      body: { serviceKey: "lcd", deviceType: "phone", issue: "cracked screen" }
    });
    assert.equal(byText.json.estimate.minPrice, 900);
    const otherIssue = await request("POST", "/repairs/estimate", {
      body: { serviceKey: "lcd", deviceType: "phone", issueKey: "ghost_touch" }
    });
    assert.equal(otherIssue.json.estimate.hasEstimate, false);

    // Overlapping all-issues rate saves with a warning; specific still wins.
    const overlap = await request("POST", "/repairs/admin/estimate-rates", {
      token: admin,
      body: { serviceKey: "lcd", deviceType: "phone", issueKey: "", minPrice: 800, maxPrice: 1600, active: true }
    });
    assert.equal(overlap.status, 201, overlap.text);
    assert.match(overlap.json.overlapWarning, /overlaps/);
    const stillSpecific = await request("POST", "/repairs/estimate", {
      body: { serviceKey: "lcd", deviceType: "phone", issueKey: "cracked_screen" }
    });
    assert.equal(stillSpecific.json.estimate.minPrice, 900);
    const fallback = await request("POST", "/repairs/estimate", {
      body: { serviceKey: "lcd", deviceType: "phone", issueKey: "ghost_touch" }
    });
    assert.equal(fallback.json.estimate.minPrice, 800);

    // Bulk starter template: two filled rows + one exact duplicate skipped.
    const bulk = await request("POST", "/repairs/admin/estimate-rates/bulk", {
      token: admin,
      body: {
        rates: [
          { serviceKey: "battery", deviceType: "phone", issueKey: "", minPrice: 600, maxPrice: 1100, active: true },
          { serviceKey: "software", deviceType: "", issueKey: "", minPrice: 500, maxPrice: 800, active: true },
          { serviceKey: "lcd", deviceType: "phone", issueKey: "", minPrice: 800, maxPrice: 1600, active: true }
        ]
      }
    });
    assert.equal(bulk.status, 201, bulk.text);
    assert.equal(bulk.json.created.length, 2);
    assert.equal(bulk.json.skippedDuplicates, 1);

    // Coverage + catalog in admin list payload.
    const list = await request("GET", "/repairs/admin/estimate-rates", { token: admin });
    assert.equal(list.json.coverage.length, 27);
    assert.equal(list.json.coverage.find((row) => row.serviceKey === "lcd").hasActive, true);
    assert.equal(list.json.coverage.find((row) => row.serviceKey === "pc_build").hasActive, false);
    assert.ok(list.json.estimateChoices.notePresets.length >= 3);

    // Edit to inactive: price disappears; delete still works.
    const batteryRate = list.json.rates.find((rate) => rate.serviceKey === "battery");
    const deactivated = await request("PATCH", `/repairs/admin/estimate-rates/${batteryRate._id}`, {
      token: admin,
      body: { ...batteryRate, active: false }
    });
    assert.equal(deactivated.status, 200, deactivated.text);
    const batteryEstimate = await request("POST", "/repairs/estimate", {
      body: { serviceKey: "battery", deviceType: "phone", issueKey: "bloated" }
    });
    assert.equal(batteryEstimate.json.estimate.hasEstimate, false);
    const deleted = await request("DELETE", `/repairs/admin/estimate-rates/${batteryRate._id}`, { token: admin });
    assert.equal(deleted.status, 200);

    // MJ Jan 1: admin cannot save a random typed issue word.
    const randomWord = await request("POST", "/repairs/admin/estimate-rates", {
      token: admin,
      body: { serviceKey: "lcd", deviceType: "phone", issueKeyword: "asdfqwer", minPrice: 100, maxPrice: 200, active: true }
    });
    assert.equal(randomWord.status, 400, randomWord.text);
    assert.match(randomWord.json.message, /picked from the issue choices/);
    const randomBulk = await request("POST", "/repairs/admin/estimate-rates/bulk", {
      token: admin,
      body: { rates: [{ serviceKey: "lcd", deviceType: "phone", issueKeyword: "randomword", minPrice: 100, maxPrice: 200, active: true }] }
    });
    assert.equal(randomBulk.status, 400, randomBulk.text);
    // A mappable older keyword converts to its choice key on save.
    const converted = await request("POST", "/repairs/admin/estimate-rates", {
      token: admin,
      body: { serviceKey: "battery", deviceType: "phone", issueKeyword: "bloated", minPrice: 650, maxPrice: 1150, active: true }
    });
    assert.equal(converted.status, 201, converted.text);
    assert.equal(converted.json.rate.issueKey, "bloated");
    // Choice key wins and any typed word beside it is ignored, not saved.
    const choiceWins = await request("POST", "/repairs/admin/estimate-rates", {
      token: admin,
      body: { serviceKey: "battery", deviceType: "phone", issueKey: "fast_drain", issueKeyword: "randomword", minPrice: 600, maxPrice: 1000, active: true }
    });
    assert.equal(choiceWins.status, 201, choiceWins.text);
    assert.equal(choiceWins.json.rate.issueKeyword, "drain");

    // Older unmappable keyword rate (via backup import): editing price
    // preserves it, changing the word is rejected, picking a choice converts.
    const imported = await request("POST", "/repairs/admin/backup/import", {
      token: admin,
      body: {
        format: "fixhub-backup",
        version: 1,
        repairs: [],
        inventory: [],
        estimateRates: [
          { serviceKey: "phone_camera", deviceType: "phone", issueKeyword: "oldword", minPrice: 500, maxPrice: 900, active: true }
        ]
      }
    });
    assert.equal(imported.status, 200, imported.text);
    const afterImport = await request("GET", "/repairs/admin/estimate-rates", { token: admin });
    const legacy = afterImport.json.rates.find((rate) => rate.issueKeyword === "oldword");
    assert.ok(legacy, "legacy rate imported");
    const preserved = await request("PATCH", `/repairs/admin/estimate-rates/${legacy._id}`, {
      token: admin,
      body: { ...legacy, minPrice: 550 }
    });
    assert.equal(preserved.status, 200, preserved.text);
    assert.equal(preserved.json.rate.issueKeyword, "oldword");
    const changedWord = await request("PATCH", `/repairs/admin/estimate-rates/${legacy._id}`, {
      token: admin,
      body: { ...legacy, issueKeyword: "newword" }
    });
    assert.equal(changedWord.status, 400, changedWord.text);
    const toChoice = await request("PATCH", `/repairs/admin/estimate-rates/${legacy._id}`, {
      token: admin,
      body: { ...legacy, issueKey: "blurry", issueKeyword: "" }
    });
    assert.equal(toChoice.status, 200, toChoice.text);
    assert.equal(toChoice.json.rate.issueKey, "blurry");
  } finally {
    child.kill("SIGTERM");
  }
});

test("frontend wiring: choice wizards, no required free text, no invented prices", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const repoDir = path.dirname(new URL("..", import.meta.url).pathname.replace(/\/$/, ""));
  const read = (relative) => fs.readFileSync(path.join(repoDir, relative), "utf8");
  const estimate = read("frontend/src/pages/store/EstimatePage.jsx");
  for (const marker of ["What device is it?", "What service do you need?", "What is the issue?", "Get estimate", "Book a repair", "Message us", "Brand (optional)", "Model (optional)", "issueKey", "bookParams"]) {
    assert.ok(estimate.includes(marker), marker);
  }
  assert.doesNotMatch(estimate, /₱\s?\d/);
  // MJ Jan 1: the only free text is unit Brand/Model. No generic
  // details/issue typing field in the public estimate.
  assert.doesNotMatch(estimate, /Add details|est-details|Device model or anything else/);
  assert.equal((estimate.match(/<input/g) || []).length, 2, "only Brand and Model inputs");
  assert.doesNotMatch(estimate, /<textarea/);
  const admin = read("frontend/src/pages/admin/AdminEstimatePage.jsx");
  for (const marker of [
    "How the estimate gets its data",
    "Coverage checklist",
    "Starter template",
    "Customer preview",
    "What this page does",
    "Your rate so far",
    "Step 1 of 4 — Device",
    "Step 3 of 4 — Issue type",
    "Step 4 of 4 — Price range",
    "Save rate",
    "All issues",
    "All devices",
    "notePresets",
    "/repairs/admin/estimate-rates/bulk"
  ]) {
    assert.ok(admin.includes(marker), marker);
  }
  assert.doesNotMatch(admin, /₱\s?\d/);
  // MJ Jan 1: no free-text issue keyword input in admin setup; issue type
  // is picked from choices (note text stays optional).
  assert.doesNotMatch(admin, /Custom issue keyword/);
  assert.doesNotMatch(admin, /aria-label="[^"]*keyword/i);
  assert.ok(admin.includes("Issue types are picked, never typed"));
  assert.ok(admin.includes("issueKeyForLegacyKeyword"));
});
