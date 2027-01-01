// Android keyboard blank-page fix (MJ Jan 1, 2027, Vivo Y15 video:
// tap booking name field, keyboard opens, form disappears into
// blank blue, bottom nav jumps above the keyboard). Contract checks
// for every root cause so none can quietly come back:
// - 100vh shells kept full height under adjustResize (blank region)
// - fixed bottom nav rode up onto the keyboard
// - 6rem scroll-padding reserve made focus scroll overshoot
// - no post-resize correction to keep the focused field visible
// - short pages had no scroll room above the keyboard
// - chat --fx-vvh could size taller than the layout viewport
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  focusedScrollDelta,
  isEditableElement,
  keyboardState
} from "../../frontend/src/utils/keyboardViewport.js";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("keyboard detection: real shrink + focus only", () => {
  // Vivo-class phone: 780px viewport, keyboard leaves ~430px.
  assert.deepEqual(
    keyboardState({ baselineHeight: 780, visualHeight: 430, hasEditableFocus: true }),
    { open: true, keyboardHeight: 350, shrink: 350 }
  );
  // URL bar show/hide (~60px) is not a keyboard.
  assert.equal(
    keyboardState({ baselineHeight: 780, visualHeight: 720, hasEditableFocus: true }).open,
    false
  );
  // Desktop focus with no shrink is not a keyboard.
  assert.equal(
    keyboardState({ baselineHeight: 900, visualHeight: 900, hasEditableFocus: true }).open,
    false
  );
  // Shrink without an editable focus (rotation, split-screen) is not.
  assert.equal(
    keyboardState({ baselineHeight: 780, visualHeight: 430, hasEditableFocus: false }).open,
    false
  );
  // Small phone, smaller keyboard still counts.
  assert.equal(
    keyboardState({ baselineHeight: 640, visualHeight: 400, hasEditableFocus: true }).open,
    true
  );
});

test("focus correction is minimal and zero when already visible", () => {
  const band = { visibleTop: 72, visibleBottom: 418 };
  assert.equal(focusedScrollDelta({ rectTop: 200, rectBottom: 248, ...band }), 0);
  // Field under the keyboard: scroll down exactly enough.
  assert.equal(focusedScrollDelta({ rectTop: 500, rectBottom: 548, ...band }), 130);
  // Field hidden under the sticky header: scroll up exactly enough.
  assert.equal(focusedScrollDelta({ rectTop: 20, rectBottom: 68, ...band }), -52);
});

test("editable detection covers form fields, not buttons/checkboxes", () => {
  const fake = (matches) => ({ matches: () => matches });
  assert.equal(isEditableElement(fake(true)), true);
  assert.equal(isEditableElement(fake(false)), false);
  assert.equal(isEditableElement(null), false);
  assert.equal(isEditableElement({}), false);
});

test("no 100vh shell can leave a blank region under adjustResize", async () => {
  for (const file of [
    "../../frontend/src/App.jsx",
    "../../frontend/src/layouts/SellerLayout.jsx",
    "../../frontend/src/layouts/WebDownloadLayout.jsx",
    "../../frontend/src/layouts/StoreLayout.jsx",
    "../../frontend/src/layouts/AdminLayout.jsx"
  ]) {
    const source = await read(file);
    assert.doesNotMatch(source, /min-h-screen/, file);
    assert.doesNotMatch(source, /(?<!d)100vh/, file);
    assert.match(source, /100dvh/, file);
  }
});

test("keyboard-open CSS: nav hides, no overshoot reserve, scroll room", async () => {
  const css = await read("../../frontend/src/index.css");
  assert.match(css, /html\.fx-keyboard-open \.fx-bottomnav \{[^}]*translateY\(calc\(100% \+ 24px\)\)/s);
  assert.match(css, /html\.fx-keyboard-open \.fx-bottomnav \{[^}]*pointer-events: none;/s);
  assert.match(css, /html\.fx-keyboard-open \{[^}]*scroll-padding-bottom: 1rem;/s);
  assert.match(css, /html\.fx-keyboard-open \{[^}]*scroll-behavior: auto;/s);
  assert.match(css, /html\.fx-kb-pad #root \{[^}]*padding-bottom: var\(--fx-kb-pad/s);
  assert.match(css, /html\.fx-keyboard-open \.fx-sticky-actions \{[^}]*bottom: 0\.5rem;/s);
  assert.match(css, /html\.fx-keyboard-open \.fx-modal-panel \{[^}]*--fx-vv-height/s);
});

test("manager is mounted app-wide and never fights full-screen chat", async () => {
  const main = await read("../../frontend/src/main.jsx");
  assert.match(main, /installKeyboardViewport\(\)/);
  const manager = await read("../../frontend/src/utils/keyboardViewport.js");
  assert.match(manager, /FULLSCREEN_CHAT_SELECTOR = "\.fx-chat-page, \.fx-chat-overlay"/);
  assert.doesNotMatch(manager, /setProperty\("--fx-vvh"/, "manager must not touch the chat variable");
  assert.match(manager, /behavior: "instant"/);
  // Close restores layout: pad removed and scroll clamped out of it.
  assert.match(manager, /classList\.remove\("fx-kb-pad"\)/);
  assert.match(manager, /window\.scrollY > maxScroll/);
});

test("chat --fx-vvh is clamped and cleared on unmount", async () => {
  const hook = await read("../../frontend/src/components/chat/useVisualViewportHeight.js");
  assert.match(hook, /Math\.min\(/);
  assert.match(hook, /root\.style\.removeProperty\("--fx-vvh"\)/);
  assert.match(hook, /bodyLockCount/);
});

test("Android manifest: adjustResize kept, keyboard hidden at launch", async () => {
  const manifest = await read(
    "../../frontend/android/app/src/main/AndroidManifest.xml"
  );
  assert.match(manifest, /android:windowSoftInputMode="adjustResize\|stateHidden"/);
  assert.doesNotMatch(manifest, /adjustPan/);
});

test("v1.3.1 manifests agree, minimum equals latest, no Later", async () => {
  const gradle = await read("../../frontend/android/app/build.gradle");
  assert.match(gradle, /versionCode 23/);
  assert.match(gradle, /versionName "1\.3\.1"/);
  const manual = await read("../../frontend/android/manual-apk-build.py");
  assert.match(manual, /"--version-code", "23", "--version-name", "1\.3\.1"/);
  assert.match(manual, /versionCode", "23"/);
  const download = await read("../../frontend/src/utils/androidDownload.js");
  assert.match(download, /ANDROID_APP_VERSION = "1\.3\.1"/);
  const settings = await read("../src/services/storeSettingsService.js");
  assert.match(settings, /androidLatestVersion: "1\.3\.1"/);
  assert.match(settings, /androidMinimumVersion: "1\.3\.1"/);
});
