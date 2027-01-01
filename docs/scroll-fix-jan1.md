# FixHub phone scroll fix — Jan 1, 2027 (v1.2.3, local only)

MJ: "Hindi nag-i-scroll" + scroll lag on the phone, installed v1.2.2.
Not pushed, not deployed, not installed. Next version prepared locally:
**v1.2.3 / versionCode 15**, minimum gate unchanged (1.2.0).

## How it was measured

Headless Chromium, phone viewport 390x844, touch emulation, CPU
throttled 4x, mock API (30 repairs, 20 bidding listings, 30
conversations, 60 chat messages), real touch-swipe events
(CDP `Input.dispatchTouchEvent`) on all 29 routed pages, before and
after. Raw data: `docs/screenshots-scroll-jan1/before.json` and
`after.json`; screenshots in the same folder.

## Root causes found (exact pages)

1. **Chat thread (`/messages/:id`, `/admin/messages/:id`, guest and
   repair inline chat): the first jump to the latest message
   animated smoothly through the whole history and fought the
   swipe.** Two stacked bugs: `.fx-chat-scroll { scroll-behavior:
   smooth }` turned `behavior:"auto"` into an animated scroll, and
   the effect read `lastMessageCountRef.current` inside
   `requestAnimationFrame` after the ref was already updated, so the
   "initial" branch never fired. Measured: still mid-history
   (883/5960px) 1.6s after opening; swipe-down ended near the bottom
   instead of revealing older messages. Fixed: capture `wasInitial`
   before the ref update, `behavior:"instant"` for the first jump,
   CSS `scroll-behavior:auto` on the thread. Now at the bottom
   (5960/5960) immediately, swipe down/up both move the thread.
2. **Repairs list (`/repairs`, `/admin/repairs`): page was 708px
   wide on a 390px phone.** The nowrap quick-filter slide row blew
   its grid parent wider than the screen (row 650px, chips
   off-screen, row unswipeable, scrollLeft stayed 0). Fixed:
   `min-width:0; max-width:100%` on every slide/scroll/chip/gallery
   row plus `.grid > * { min-width:0 }`. Now document width is
   exactly 390px on every route and the row is 316px with a real
   754px scroll range.
3. **Page-level traps:** `overflow-x:hidden` on html+body+#root
   creates scroll containers (overflow-y computes to auto), which
   breaks sticky bars and can kill momentum scroll in Android
   WebView; `body { touch-action: pan-y }` blocked horizontal and
   diagonal gestures starting on the page; `background-attachment:
   fixed` repainted the full gradient every scroll frame. Fixed:
   `overflow-x:clip`, touch-action removed from body and declared
   `pan-x pan-y` on inner scrollers, fixed attachment removed (the
   fixed live-background layer already provides the stationary bg).
4. **Bidding (`/bidding`, `/admin/bidding`, home featured): every
   AuctionCard ran its own 1s interval and re-rendered the whole
   card every second.** 20 listings measured 26fps, frame p95 83ms,
   17 long tasks (50-81ms) during one scroll. Fixed: one shared
   ticker, countdown isolated in a small label component, card
   memoized with a field-level comparator, `content-visibility`
   on cards. Now 58-59fps, p95 17ms, zero long tasks.
5. **Chat polling re-rendered the thread mid-scroll.** The 3.5s
   fallback poll replaced the active conversation object and flipped
   the loading flag even when nothing changed, re-rendering 60
   bubbles and every context consumer. Same in guest/inline chat
   (4s). Fixed: unchanged-snapshot guards keep object identity;
   background refreshes stay silent. Chat scroll went 32fps/p95
   100ms/6 long tasks to 59fps/p95 17ms.
6. **Paint cost on every page:** backdrop blur 18-20px on sticky
   topbar/bottom nav/chat head/composer/bid bar, large card shadows,
   animated blurred background blobs compositing over the viewport.
   Phone-only reductions (blur 10px, smaller shadow, blob blur
   46->34px, no bubble animation/shadow, no hover transitions) and
   the live background now pauses while scrolling (passive listener,
   resumes 180ms after settle). Design/themes unchanged.
7. **Menus/modals that could not scroll on a short phone:**
   force-update, access-prompt and refund modals (panel taller than
   the viewport, buttons unreachable), notification dropdown,
   theme panel, seller drawer backdrop chaining scroll to the page,
   and the Messages "More" filter menu clipped inside the
   overflow-x slide row. Fixed: `.fx-modal-overlay/.fx-modal-panel`
   scroll caps, dropdown max-height with inner scroll, drawer
   backdrop `touch-action:none`, More expands a second slide row.
8. **Body scroll lock could be left behind:** overlapping chat
   surfaces saved/restored `body.style.overflow` per hook and could
   restore `"hidden"` forever, locking scroll app-wide after leaving
   chat. Fixed: ref-counted lock; only the last unlocker clears it.
   Verified: leaving chat restores page scroll.
9. **Inbox shell on short phones:** `min-height:26rem` outgrew the
   space under the title, stacking page scroll on list scroll.
   Capped with `min(26rem, calc(100dvh - 13rem))`.

Long lists (auction cards, admin bidding rows, repair queue cards,
notification items, inbox rows) also got `content-visibility:auto`
with intrinsic-size hints so off-screen items skip layout/paint.

## Before -> after (390x844, CPU 4x throttle, touch swipe)

| Route | FPS | Frame p95 | Long tasks | Verdict |
|---|---|---|---|---|
| / | 31 -> 57 | 67 -> 17ms | 0 -> 0 | scrolls |
| /bidding | 26 -> 58 | 83 -> 17ms | 17 -> 0 | scrolls |
| /bidding/:id | 38 -> 59 | 50 -> 17ms | 0 -> 0 | scrolls |
| /messages | 37 -> 59 | 50 -> 17ms | 0 -> 0 | list scrolls |
| /messages/:id | 32 -> 59 | 100 -> 17ms | 6 -> 1 | thread scrolls both ways |
| /admin | 41 -> 60 | 50 -> 17ms | 0 -> 0 | scrolls |
| /admin/repairs | 59 -> 61 | 17 -> 17ms | 0 -> 0 | scrolls, width 708->390px |
| /admin/bidding | 37 -> 59 | 67 -> 17ms | 5 -> 0 | scrolls |
| /admin/messages/:id | 42 -> 58 | 50 -> 17ms | 2 -> 1 | thread scrolls both ways |
| all other 20 routes | 36-60 -> 58-60 | 33-67 -> 17ms | 0 | scrolls or fits screen |

All 29 routes: document width exactly 390px, every page/inner list/
horizontal row moves under a real touch swipe; the 7 short pages
(estimate, queue, track, admin settings/inventory/queue/customers
with mock data) fit the screen and need no scroll.

## Preserved

Design, themes, features, fast-open shell (SW cache bumped to
`fixhub-shell-v7` so the web shell refreshes), force-update gate
(minimum 1.2.0), same signing key path. Backend tests 118/118 pass,
including new `backend/test/scroll-fix.test.js` contract checks for
every trap above. Frontend production build passes.

## Still MJ's call

- Push/deploy/install v1.2.3 (nothing was pushed or installed).
- On-device confirmation on the Infinix after install: chat swipe,
  repairs filter row, bidding scroll.
