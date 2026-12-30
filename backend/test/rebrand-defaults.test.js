// Phase 1 rebrand regression tests: brand defaults, env-driven URLs, and
// zero occurrences of the old brand names in repo text files.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const backendDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const repoDir = path.dirname(backendDir);

// Built dynamically so this test file does not match its own scan.
const oldBrandPattern = new RegExp(["migh" + "ty", "shop" + "verse"].join("|"), "i");

function readRepoFile(relativePath) {
  return fs.readFileSync(path.join(repoDir, relativePath), "utf8");
}

function importEnvClientUrls(vars) {
  const env = { ...process.env, ...vars };
  delete env.RENDER;
  delete env.RENDER_EXTERNAL_URL;
  if (!("CLIENT_URL" in vars)) {
    delete env.CLIENT_URL;
  }
  const result = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      "const { env } = await import('./src/config/env.js');" +
        "console.log(JSON.stringify({ clientUrl: env.clientUrl, clientUrls: env.clientUrls }));"
    ],
    { cwd: backendDir, env, encoding: "utf8" }
  );
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout.trim().split("\n").at(-1));
}

const productionEnv = {
  NODE_ENV: "production",
  JWT_SECRET: "test-secret-that-is-long-enough-123456",
  DATABASE_URL: "postgres://user:pass@db.example.com:6543/postgres"
};

test("CLIENT_URL env value wins over the brand fallback", () => {
  const { clientUrl, clientUrls } = importEnvClientUrls({
    ...productionEnv,
    CLIENT_URL: "https://current-live-site.example.com,http://localhost:5173"
  });
  assert.equal(clientUrl, "https://current-live-site.example.com");
  // Configured origins come first (clientUrl wins for links); the brand
  // and local origins stay allowed so the website/APK never break.
  assert.deepEqual(clientUrls, [
    "https://current-live-site.example.com",
    "http://localhost:5173",
    "https://fixhub-isabela.onrender.com"
  ]);
});

test("unset CLIENT_URL falls back to the brand website in production", () => {
  const { clientUrl, clientUrls } = importEnvClientUrls(productionEnv);
  assert.equal(clientUrl, "https://fixhub-isabela.onrender.com");
  assert.ok(clientUrls.includes("http://localhost:5173"));
});

test("brand defaults: store name, app identity, Render services, APK name", () => {
  assert.match(readRepoFile("backend/src/services/storeSettingsService.js"), /storeName: "FixHub Isabela"/);
  assert.match(readRepoFile("backend/src/models/StoreSettings.js"), /default: "FixHub Isabela"/);
  assert.match(readRepoFile("frontend/src/context/StoreSettingsContext.jsx"), /storeName: "FixHub Isabela"/);

  const capacitor = readRepoFile("frontend/capacitor.config.ts");
  assert.match(capacitor, /appId: "com\.fixhub\.app"/);
  assert.match(capacitor, /appName: "FixHub"/);

  const renderYaml = readRepoFile("render.yaml");
  assert.match(renderYaml, /name: fixhub-isabela-api/);
  assert.match(renderYaml, /name: fixhub-isabela\n/);

  assert.match(
    readRepoFile("frontend/src/utils/androidDownload.js"),
    /DEFAULT_ANDROID_DOWNLOAD_FILENAME = "fixhub-release\.apk"/
  );
  assert.ok(fs.existsSync(path.join(repoDir, "backend/public/downloads/fixhub-release.apk")));
  assert.ok(
    fs.existsSync(
      path.join(repoDir, "frontend/android/app/src/main/java/com/fixhub/app/MainActivity.java")
    )
  );
});

test("no old brand names remain in repo text files", () => {
  const skipDirs = new Set(["node_modules", ".git", "graphify-out", "dist"]);
  const offenders = [];

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!skipDirs.has(entry.name)) {
          walk(path.join(dir, entry.name));
        }
      } else if (entry.isFile()) {
        const filePath = path.join(dir, entry.name);
        let content;
        try {
          content = fs.readFileSync(filePath, "utf8");
        } catch {
          continue;
        }
        // Binary files (the pre-rebrand APK build, images) are replaced in
        // Phase 4; only text content is in scope for the rebrand grep.
        if (content.includes("\0")) {
          continue;
        }
        if (oldBrandPattern.test(content) || oldBrandPattern.test(entry.name)) {
          offenders.push(path.relative(repoDir, filePath));
        }
      }
    }
  }

  walk(repoDir);
  assert.deepEqual(offenders, []);
});
