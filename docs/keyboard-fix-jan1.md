# FixHub Android keyboard blank-page fix — Jan 1, 2027 (v1.2.5, local only)

MJ video (Vivo Y15, Book a repair): tap the name/input, keyboard
opens, the form disappears into blank blue, the bottom nav jumps up,
keyboard at the bottom. Not pushed, not deployed, not installed.
Next version prepared locally: **v1.2.5 / versionCode 17**, minimum
gate unchanged (1.2.0), same signing key as v1.2.4.

## Root causes found

1. **100vh shells under `adjustResize`.** Android shrinks the WebView
   when the keyboard opens, but the app root (`App.jsx`) and the
   seller/download layouts used `min-h-screen` (100vh), which keeps
   the full height including the keyboard area. That left a tall
   blank gradient region below the form, and the WebView focus
   scroll could land the page in it: form gone, blank blue.
   All shells now use `100dvh`.
2. **Fixed bottom nav rode up onto the keyboard.** `position: fixed;
   bottom: 8px` anchors to the shrunken viewport, so the nav jumped
   to sit on top of the keyboard, eating the little visible space.
   It now slides away while the keyboard is open (same for the bid
   bar and web update banner).
3. **Scroll-padding overshoot.** `html { scroll-padding-bottom: 6rem }`
   reserves bottom-nav space during focus scrolling; with the nav
   over the keyboard, the browser scrolled the field 6rem too far,
   past the form into blank background. Padding drops to 1rem while
   the keyboard is open, and smooth scrolling is disabled then so it
   stops fighting the WebView's own focus scroll.
4. **No post-resize correction.** Nothing verified the focused field
   was still visible after the resize settled. The new global
   manager (`frontend/src/utils/keyboardViewport.js`, mounted in
   `main.jsx` for every route) detects a real keyboard (editable
   focus + visual-viewport shrink ≥120px and ≥15% of baseline, so
   desktop focus and URL-bar show/hide never trigger it), then does
   one instant, minimal scroll correction only if the field is
   actually obscured (page or nearest scrollable ancestor, e.g.
   modal/drawer). Full-screen chat pages are excluded; they keep
   their own `--fx-vvh` sizing and the manager never touches that
   variable.
5. **Short pages had no scroll room.** Login/track/estimate fields
   near the page end could not lift above the keyboard. A temporary
   bottom pad (`--fx-kb-pad`, half the visible height) adds scroll
   room while the keyboard is open and is removed on close, with
   scroll clamped so the page never stays in the blank pad region.
6. **Chat `--fx-vvh` could overshoot.** The chat hook now clamps to
   the layout viewport and reapplies on `pageshow`; the ref-counted
   body lock and clear-on-unmount behavior are unchanged.
7. **Manifest:** `adjustResize` kept (correct mode; `adjustPan`
   would push the header off-screen), `stateHidden` added so the
   keyboard never auto-opens at launch.

Sticky action bars move to `bottom: 0.5rem` while the keyboard is
open (submit stays reachable above the keyboard); modals/dropdowns
cap at `--fx-vv-height` (space above the keyboard).

## How it was tested

Headless Chromium (CDP), touch emulation, mock API, real built
bundle. Keyboard emulated as the adjustResize viewport shrink
(focus field, then shrink height), 7 scenarios, screenshots +
`results.json` in `docs/screenshots-keyboard-jan1/`:

| Scenario | Viewport → keyboard | Result |
| --- | --- | --- |
| Booking name field | 390×844 → 484 | field visible + hit-test, nav hidden, close restores |
| Booking issue textarea | 360×780 → 410 | same |
| Login email | 390×844 → 484 | same |
| Contact message | 412×915 → 540 | same, scroll clamped on close |
| Estimate brand (wizard step 3) | 390×844 → 484 | same |
| Admin settings input | 390×844 → 484 | same |
| Chat composer (thread page) | 390×844 → 484 | composer above keyboard, no page scroll |

7/7 passed. Unit/contract tests: `backend/test/keyboard-viewport.test.js`
(9 tests: detection thresholds, minimal-delta math, no-100vh shells,
keyboard CSS, manager mounting, chat clamp, manifest, version
agreement). Full backend suite green. Frontend build green.

Real-device confirmation still pending: Vivo Y15 (and MJ's Infinix)
tap-through of booking/login/contact/estimate/admin/chat after
install. Emulation cannot reproduce a specific OEM keyboard's
animation, only the viewport contract Android guarantees.
