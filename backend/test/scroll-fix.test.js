// Phone scroll fix (MJ Jan 1, 2027): "Hindi nag-i-scroll" + scroll
// lag on v1.2.2. Static contract checks for every scroll trap found
// in the audit, so none of them can quietly come back:
// - overflow-x:hidden scroll containers on html/body/#root
// - body touch-action:pan-y blocking horizontal slide rows
// - nowrap slide rows blowing grid parents wider than the phone
//   (repairs page measured 708px on a 390px screen)
// - chat CSS smooth auto-scroll fighting the user's swipe
// - body overflow lock left behind by overlapping chat surfaces
// - per-card countdown intervals re-rendering whole bidding cards
// - polling replacing unchanged conversation objects mid-scroll
// - modals/dropdowns taller than the phone with no scroll
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("page scroll: clip overflow, no touch-action lock, no fixed bg", async () => {
  const css = await read("../../frontend/src/index.css");
  assert.match(css, /overflow-x: clip;/);
  assert.doesNotMatch(css, /body \{\n  overscroll-behavior-y: none;\n  touch-action/);
  assert.doesNotMatch(css, /background-attachment: fixed/);
  // Inner scrollers declare both axes so a swipe starting on a row
  // can slide it sideways or scroll the page vertically.
  assert.match(css, /\.fx-slide-row \{[^}]*touch-action: pan-x pan-y;/s);
  assert.match(css, /\.fx-scroll,\n\.fx-scroll-x \{\n  touch-action: pan-x pan-y;/);
});

test("slide rows cannot blow the page wider than the phone", async () => {
  const css = await read("../../frontend/src/index.css");
  for (const row of [".fx-slide-row", ".fx-scroll-row", ".fx-chip-row"]) {
    const block = css.slice(css.indexOf(`${row} {`), css.indexOf("}", css.indexOf(`${row} {`)));
    assert.match(block, /min-width: 0;/, `${row} min-width`);
    assert.match(block, /max-width: 100%;/, `${row} max-width`);
  }
  assert.match(css, /\.grid > \* \{ min-width: 0; \}/);
});

test("chat thread: instant first jump, ref-counted body lock", async () => {
  const css = await read("../../frontend/src/index.css");
  assert.match(css, /\.fx-chat-scroll \{ scroll-behavior: auto;/);
  const page = await read("../../frontend/src/pages/shared/MessagesPage.jsx");
  assert.match(page, /const wasInitial = lastMessageCountRef\.current === 0;/);
  assert.match(page, /behavior: reduced \|\| wasInitial \? "instant" : "smooth"/);
  const panel = await read("../../frontend/src/components/chat/RepairChatPanel.jsx");
  assert.match(panel, /const wasInitial = lastCountRef\.current === 0;/);
  assert.match(panel, /scrollToLatest\(wasInitial \? "instant" : "smooth"\)/);
  const hook = await read("../../frontend/src/components/chat/useVisualViewportHeight.js");
  assert.match(hook, /bodyLockCount/);
  assert.match(hook, /if \(bodyLockCount === 0\)/);
  assert.doesNotMatch(hook, /previousOverflow/);
});

test("bidding cards: one shared ticker, label-only re-render, memo", async () => {
  const card = await read("../../frontend/src/components/auction/AuctionCard.jsx");
  assert.match(card, /const tickSubscribers = new Set\(\)/);
  assert.match(card, /function CountdownLabel/);
  assert.match(card, /export default memo\(AuctionCard, auctionCardPropsEqual\)/);
  assert.equal(card.match(/setInterval/g).length, 1, "exactly one interval in the card module");
  assert.match(card, /fx-cv/);
});

test("polling does not re-render unchanged chat threads", async () => {
  const context = await read("../../frontend/src/context/ChatContext.jsx");
  assert.match(context, /sameConversationSnapshot/);
  assert.match(context, /Only the first load shows a spinner/);
  for (const file of ["GuestRepairChat.jsx", "RepairInlineChat.jsx"]) {
    const source = await read(`../../frontend/src/components/chat/${file}`);
    assert.match(source, /keepIfUnchanged/, file);
  }
});

test("modals and dropdowns scroll inside the phone viewport", async () => {
  const css = await read("../../frontend/src/index.css");
  assert.match(css, /\.fx-modal-panel \{[^}]*max-height: calc\(100dvh - 2rem\);/s);
  assert.match(css, /\.fx-theme-panel \{[^}]*overflow-y: auto;/s);
  for (const file of [
    "../../frontend/src/components/common/AccessPromptModal.jsx",
    "../../frontend/src/components/store/RefundRequestModal.jsx",
    "../../frontend/src/components/layout/NativeAppUpdatePrompt.jsx"
  ]) {
    const source = await read(file);
    assert.match(source, /fx-modal-overlay/, file);
    assert.match(source, /fx-modal-panel/, file);
  }
  const bell = await read("../../frontend/src/components/layout/NotificationBell.jsx");
  assert.match(bell, /max-h-\[calc\(100dvh-6rem\)\]/);
});

test("phone scroll perf: cheaper blur/shadow, paused live background", async () => {
  const css = await read("../../frontend/src/index.css");
  assert.match(css, /@media \(max-width: 767px\) \{[\s\S]*backdrop-filter: blur\(10px\)/);
  assert.match(css, /\.fx-cv \{[^}]*content-visibility: auto;/s);
  const bg = await read("../../frontend/src/components/layout/BrandingBackground.jsx");
  assert.match(bg, /addEventListener\("scroll", onScroll, \{ passive: true, capture: true \}\)/);
});

test("v1.3.1 manifests agree, minimum equals latest, no Later", async () => {
  const gradle = await read("../../frontend/android/app/build.gradle");
  assert.match(gradle, /versionCode 23/);
  assert.match(gradle, /versionName "1\.3\.1"/);
  const manual = await read("../../frontend/android/manual-apk-build.py");
  assert.match(manual, /"--version-code", "23", "--version-name", "1\.3\.1"/);
  const download = await read("../../frontend/src/utils/androidDownload.js");
  assert.match(download, /ANDROID_APP_VERSION = "1\.3\.1"/);
  const settings = await read("../src/services/storeSettingsService.js");
  assert.match(settings, /androidLatestVersion: "1\.3\.1"/);
  assert.match(settings, /androidMinimumVersion: "1\.3\.1"/);
});
