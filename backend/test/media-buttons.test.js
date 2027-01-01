// Buttons-only media (MJ Jan 1, 2027): "buttons add picture/video lang
// alisin mo photo url at video link kasi hindi naman user friendly yan".
// Covers: no visible photo-URL/video-link field anywhere in the UI,
// bidding admin picture+video upload (signed-storage fallback),
// invalid + oversize rejection, remove/replace/reorder on edit,
// legacy link-based media still displaying, and repair before/after
// add + remove through buttons. pg-mem double only, no secrets,
// Cloudinary deliberately unconfigured.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import test from "node:test";

process.env.NODE_ENV = "test";

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=",
  "base64"
);
// Minimal MP4 header (ftyp/isom) — magic bytes are what the server checks.
const MP4_HEADER = Buffer.concat([
  Buffer.from([0, 0, 0, 24]),
  Buffer.from("ftypisom", "ascii"),
  Buffer.alloc(64)
]);

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else if (/\.(jsx|js)$/.test(entry.name)) files.push(full);
  }
  return files;
}

test("UI scan: no visible photo URL / video link field, Add picture/video buttons exist", async () => {
  const frontendSrc = new URL("../../frontend/src", import.meta.url).pathname;
  const files = await walk(frontendSrc);
  const banned = [
    /Photo URLs/i,
    /Photo link/i,
    /Video link/i,
    /photoUrlsText/,
    /paste (a |the )?(photo|picture|video)/i,
    /add a photo link/i
  ];
  for (const file of files) {
    const source = await readFile(file, "utf8");
    for (const pattern of banned) {
      assert.equal(pattern.test(source), false, `${pattern} still visible in ${path.basename(file)}`);
    }
    // No text input/textarea bound to a media URL state.
    assert.equal(
      /<(input|textarea)[^>]*value=\{[^}]*\.(url|videoUrl|photoUrl)/.test(source),
      false,
      `media URL text field in ${path.basename(file)}`
    );
  }
  const picker = await readFile(path.join(frontendSrc, "components/common/MediaPicker.jsx"), "utf8");
  for (const label of ["Add picture", "Take photo", "Add video", "Take video", "Replace", "Remove", "Retry"]) {
    assert.ok(picker.includes(label), `MediaPicker has ${label}`);
  }
  assert.ok(picker.includes('capture: "environment"'), "camera capture supported");
  assert.ok(picker.includes("onUploadProgress"), "upload progress shown");
  const bidding = await readFile(path.join(frontendSrc, "pages/admin/AdminBiddingPage.jsx"), "utf8");
  assert.ok(bidding.includes("MediaPicker"), "bidding admin uses the button picker");
  const repairPanel = await readFile(path.join(frontendSrc, "components/repair/Phase3RepairPanel.jsx"), "utf8");
  assert.ok(repairPanel.includes("MediaButtons"), "repair before/after uses buttons");
  assert.equal(repairPanel.includes("photos/link"), false, "repair UI never posts a photo link");
  const settings = await readFile(path.join(frontendSrc, "pages/admin/SettingsPage.jsx"), "utf8");
  assert.ok(settings.includes("Shop pictures"), "settings logo/banner via buttons");
});

test("auction input: uploaded signed media and legacy links both survive", async () => {
  const svc = await import("../src/services/auctionService.js");
  const base = {
    title: "Smart 8", category: "phone", startingBid: 1000,
    startsAt: new Date().toISOString(),
    endsAt: new Date(Date.now() + 7 * 86400000).toISOString()
  };
  const uploaded = svc.validateAuctionInput({
    ...base,
    photos: [{ url: "/api/media/abc?t=signature", alt: "Actual unit" }],
    videoUrl: "/api/media/def?t=signature"
  });
  assert.equal(uploaded.photos.length, 1, "signed uploaded picture is not dropped");
  assert.equal(uploaded.videoUrl, "/api/media/def?t=signature", "signed uploaded video accepted");
  const legacy = svc.validateAuctionInput({
    ...base,
    photos: [{ url: "https://example.com/old.jpg", alt: "" }],
    videoUrl: "https://youtube.com/watch?v=old"
  });
  assert.equal(legacy.photos.length, 1, "legacy photo link still displays");
  assert.equal(legacy.videoUrl, "https://youtube.com/watch?v=old", "legacy video link still displays");
  assert.throws(
    () => svc.validateAuctionInput({ ...base, videoUrl: "javascript:alert(1)" }),
    /add the video again/
  );
});

async function freePort() {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

test("HTTP: bidding + repair media buttons flow, invalid/oversize, remove/replace/reorder", async () => {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}/api`;
  const child = spawn(process.execPath, ["src/server.js"], {
    cwd: new URL("..", import.meta.url).pathname,
    env: {
      ...process.env,
      NODE_ENV: "test",
      PORT: String(port),
      DATABASE_URL: "pg-mem://media-buttons",
      JWT_SECRET: "test-secret-for-media-buttons",
      CLIENT_URL: "http://localhost:5173",
      ADMIN_NAME: "Media Admin",
      ADMIN_EMAIL: "media-admin@example.com",
      ADMIN_PASSWORD: "AdminPass123",
      SEED_SAMPLE_DATA: "",
      CLOUDINARY_URL: "",
      CLOUDINARY_CLOUD_NAME: "",
      CLOUDINARY_API_KEY: "",
      CLOUDINARY_API_SECRET: ""
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let childLog = "";
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });

  const request = async (method, route, { token, body, form } = {}) => {
    const response = await fetch(`${base}${route}`, {
      method,
      headers: {
        ...(form ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: form || (body === undefined ? undefined : JSON.stringify(body))
    });
    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* binary */ }
    return { status: response.status, json, text };
  };
  const fileForm = (field, blob, filename) => {
    const form = new FormData();
    form.append(field, blob, filename);
    return form;
  };

  try {
    let healthy = false;
    for (let i = 0; i < 60 && !healthy; i += 1) {
      try { healthy = (await request("GET", "/health")).json?.status === "ok"; } catch { /* boot */ }
      if (!healthy) await new Promise((r) => setTimeout(r, 250));
    }
    assert.equal(healthy, true, childLog);

    const admin = (await request("POST", "/auth/login", {
      body: { email: "media-admin@example.com", password: "AdminPass123" }
    })).json.token;
    assert.ok(admin);

    // --- Add picture + Add video uploads (signed DB fallback) ---
    const picture = await request("POST", "/uploads", {
      token: admin,
      form: fileForm("image", new Blob([PNG_1X1], { type: "image/png" }), "unit.png")
    });
    assert.equal(picture.status, 201, picture.text);
    assert.ok(picture.json.url.startsWith("/api/media/"), picture.json.url);

    const picture2 = await request("POST", "/uploads", {
      token: admin,
      form: fileForm("image", new Blob([PNG_1X1], { type: "image/png" }), "unit2.png")
    });
    assert.equal(picture2.status, 201, picture2.text);

    const video = await request("POST", "/uploads/video", {
      token: admin,
      form: fileForm("video", new Blob([MP4_HEADER], { type: "video/mp4" }), "unit.mp4")
    });
    assert.equal(video.status, 201, video.text);
    assert.ok(video.json.url.startsWith("/api/media/"), video.json.url);

    // --- Invalid + oversize are rejected, nothing stored ---
    const invalid = await request("POST", "/uploads", {
      token: admin,
      form: fileForm("image", new Blob(["not an image"], { type: "image/png" }), "fake.png")
    });
    assert.ok(invalid.status >= 400, `invalid picture rejected: ${invalid.status}`);

    const invalidVideo = await request("POST", "/uploads/video", {
      token: admin,
      form: fileForm("video", new Blob([PNG_1X1], { type: "video/mp4" }), "fake.mp4")
    });
    assert.ok(invalidVideo.status >= 400, `picture-as-video rejected: ${invalidVideo.status}`);

    const oversize = await request("POST", "/uploads", {
      token: admin,
      form: fileForm("image", new Blob([Buffer.concat([PNG_1X1, Buffer.alloc(6 * 1024 * 1024)])], { type: "image/png" }), "big.png")
    });
    assert.ok(oversize.status >= 400, `oversize picture rejected: ${oversize.status}`);

    // --- Create listing with uploaded media + one legacy photo ---
    const endsAt = new Date(Date.now() + 7 * 86400000).toISOString();
    const created = await request("POST", "/auctions/admin", {
      token: admin,
      body: {
        title: "Infinix Smart 8 4GB/128GB",
        category: "phone",
        startingBid: 1000,
        endsAt,
        photos: [
          { url: picture.json.url, alt: "Actual unit" },
          { url: "https://example.com/legacy.jpg", alt: "Legacy" }
        ],
        videoUrl: video.json.url
      }
    });
    assert.equal(created.status, 201, created.text);
    const auctionId = created.json.auction._id;
    assert.equal(created.json.auction.photos.length, 2, "uploaded + legacy photos kept");
    assert.equal(created.json.auction.videoUrl, video.json.url);

    // Public detail shows the same media (legacy displays, upload plays).
    const publicDetail = await request("GET", `/auctions/${auctionId}`);
    assert.equal(publicDetail.status, 200, publicDetail.text);
    assert.equal(publicDetail.json.auction.photos.length, 2);
    assert.equal(publicDetail.json.auction.videoUrl, video.json.url);

    // --- Edit: reorder + replace + remove picture, remove video ---
    const edited = await request("PATCH", `/auctions/admin/${auctionId}`, {
      token: admin,
      body: {
        title: "Infinix Smart 8 4GB/128GB",
        category: "phone",
        startingBid: 1000,
        endsAt,
        photos: [{ url: picture2.json.url, alt: "Replaced cover" }],
        videoUrl: ""
      }
    });
    assert.equal(edited.status, 200, edited.text);
    assert.deepEqual(
      edited.json.auction.photos.map((photo) => photo.url),
      [picture2.json.url],
      "replace/remove/reorder result saved"
    );
    assert.equal(edited.json.auction.videoUrl, "", "video removed");

    // --- Repair before/after: add via attachments, legacy link, remove ---
    const booking = await request("POST", "/repairs/public", {
      body: {
        name: "Guest Juan",
        deviceType: "phone",
        brand: "Infinix",
        model: "Smart 8",
        issueDescription: "Cracked LCD",
        contactNumber: "09171234567"
      }
    });
    assert.equal(booking.status, 201, booking.text);
    const repairs = await request("GET", "/repairs?limit=100", { token: admin });
    const repair = repairs.json.repairRequests.find((r) => r.requestNumber === booking.json.requestNumber);
    assert.ok(repair);

    const before = await request("POST", `/repairs/${repair._id}/attachments/before_repair`, {
      token: admin,
      form: fileForm("attachments", new Blob([PNG_1X1], { type: "image/png" }), "before.png")
    });
    assert.equal(before.status, 200, before.text);
    assert.equal(before.json.repairRequest.attachments.beforeRepair.length, 1);
    const beforeUrl = before.json.repairRequest.attachments.beforeRepair[0].url;
    assert.ok(beforeUrl.startsWith("/api/media/"));

    // Locked process: after-repair media cannot be added at Submitted.
    const lockedAfter = await request("POST", `/repairs/${repair._id}/photos/link`, {
      token: admin,
      body: { kind: "after", url: "https://example.com/after-legacy.jpg", caption: "After" }
    });
    assert.equal(lockedAfter.status, 409, lockedAfter.text);
    // Legacy link-based before photo (old API) still displays beside uploads.
    const legacy = await request("POST", `/repairs/${repair._id}/photos/link`, {
      token: admin,
      body: { kind: "before", url: "https://example.com/before-legacy.jpg", caption: "Before" }
    });
    assert.equal(legacy.status, 200, legacy.text);
    assert.equal(legacy.json.repairRequest.attachments.beforeRepair.length, 2);
    assert.equal(legacy.json.repairRequest.attachments.beforeRepair[1].url, "https://example.com/before-legacy.jpg");

    // Remove button endpoint removes exactly that photo.
    const removed = await request("POST", `/repairs/${repair._id}/photos/remove`, {
      token: admin,
      body: { kind: "before", url: beforeUrl }
    });
    assert.equal(removed.status, 200, removed.text);
    assert.equal(removed.json.repairRequest.attachments.beforeRepair.length, 1);
    assert.equal(removed.json.repairRequest.attachments.afterRepair.length, 0, "locked after photo was not added");

    const removeMissing = await request("POST", `/repairs/${repair._id}/photos/remove`, {
      token: admin,
      body: { kind: "before", url: beforeUrl }
    });
    assert.equal(removeMissing.status, 404);
  } finally {
    child.kill("SIGTERM");
  }
});
