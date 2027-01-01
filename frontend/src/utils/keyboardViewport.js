// Global on-screen-keyboard viewport handling (MJ Jan 1, 2027, Vivo
// Y15 video: tap the booking name field, keyboard opens, the form
// disappears into blank blue and the bottom nav jumps up above the
// keyboard). Root causes this fixes app-wide, every form/page:
// - Android adjustResize shrinks the WebView, but shells sized with
//   100vh (min-h-screen) kept the full height, leaving a tall blank
//   region the focus scroll could land in (shells now use 100dvh).
// - The fixed bottom nav rode up to sit on top of the keyboard,
//   eating the little visible space and looking "jumped".
//   It now hides while the keyboard is open.
// - html scroll-padding-bottom reserved 6rem for that nav, so the
//   browser's focus scroll overshot past the form into blank space.
//   Padding now shrinks with the keyboard state (index.css).
// - Nothing scrolled the focused field back into the shrunken
//   viewport after the resize settled, and smooth scrolling fought
//   the WebView's own focus scroll. This manager does one instant,
//   minimal correction after the resize, only when the field is
//   actually obscured.
// - Short pages (login, track, estimate) had no scroll room to lift
//   a low field above the keyboard; a temporary bottom pad adds it
//   while the keyboard is open and is removed on close.
// Chat thread/overlay pages keep their own --fx-vvh sizing
// (useVisualViewportHeight); this manager never touches that
// variable and never scrolls the page under a full-screen chat.

export const KEYBOARD_MIN_SHRINK_PX = 120;
export const KEYBOARD_MIN_SHRINK_RATIO = 0.15;

const EDITABLE_SELECTOR =
  "input:not([type='hidden']):not([type='checkbox']):not([type='radio']):not([type='file']):not([type='button']):not([type='submit']), textarea, select, [contenteditable='true']";

// Full-screen chat surfaces size themselves to the visual viewport;
// page-level focus scrolling under them would fight the composer.
const FULLSCREEN_CHAT_SELECTOR = ".fx-chat-page, .fx-chat-overlay";

export function isEditableElement(element) {
  if (!element || typeof element.matches !== "function") return false;
  return element.matches(EDITABLE_SELECTOR);
}

// Pure decision so the open/close thresholds are unit-testable.
// baselineHeight is the tallest visual-viewport height seen at this
// width/orientation with no keyboard; a shrink past both thresholds
// while an editable field is focused means the keyboard is open.
// Browser-chrome show/hide (~60px) never reaches either threshold.
export function keyboardState({ baselineHeight, visualHeight, hasEditableFocus }) {
  const baseline = Number(baselineHeight) || 0;
  const visual = Number(visualHeight) || 0;
  const shrink = Math.max(0, baseline - visual);
  const open = Boolean(
    hasEditableFocus &&
      baseline > 0 &&
      shrink >= KEYBOARD_MIN_SHRINK_PX &&
      shrink >= baseline * KEYBOARD_MIN_SHRINK_RATIO
  );
  return { open, keyboardHeight: open ? shrink : 0, shrink };
}

// Minimal scroll delta that brings a focused field fully inside the
// visible band. 0 when already visible (never scroll for fun: that
// overshoot is what blanked the booking form).
export function focusedScrollDelta({ rectTop, rectBottom, visibleTop, visibleBottom }) {
  if (rectBottom > visibleBottom) return Math.ceil(rectBottom - visibleBottom);
  if (rectTop < visibleTop) return Math.floor(rectTop - visibleTop);
  return 0;
}

function scrollableAncestor(element) {
  let node = element?.parentElement;
  while (node && node !== document.body) {
    const style = window.getComputedStyle(node);
    if (
      (style.overflowY === "auto" || style.overflowY === "scroll") &&
      node.scrollHeight > node.clientHeight + 1
    ) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

function instantScrollBy(scroller, delta) {
  try {
    scroller.scrollBy({ top: delta, behavior: "instant" });
  } catch {
    scroller.scrollBy(0, delta);
  }
}

export function installKeyboardViewport() {
  if (typeof window === "undefined" || typeof document === "undefined") return () => {};
  const root = document.documentElement;
  const viewport = window.visualViewport;
  let baselineHeight = viewport?.height || window.innerHeight || 0;
  let baselineWidth = window.innerWidth || 0;
  let keyboardOpen = false;
  let settleTimers = [];

  const focusedEditable = () =>
    isEditableElement(document.activeElement) ? document.activeElement : null;

  const visualHeight = () => viewport?.height || window.innerHeight || 0;
  const visualTop = () => viewport?.offsetTop || 0;

  function ensureFocusedVisible() {
    const field = focusedEditable();
    if (!field || !keyboardOpen) return;
    if (field.closest(FULLSCREEN_CHAT_SELECTOR)) return;
    const rect = field.getBoundingClientRect();
    if (!rect.height && !rect.width) return;
    // Visible band: below the sticky header, above the keyboard.
    const header = document.querySelector(".fx-topbar");
    const headerBottom = header ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
    const visibleTop = visualTop() + Math.max(headerBottom, 0) + 8;
    const visibleBottom = visualTop() + visualHeight() - 12;

    const ancestor = scrollableAncestor(field);
    if (ancestor) {
      const box = ancestor.getBoundingClientRect();
      const delta = focusedScrollDelta({
        rectTop: rect.top,
        rectBottom: rect.bottom,
        visibleTop: Math.max(visibleTop, box.top + 8),
        visibleBottom: Math.min(visibleBottom, box.bottom - 8)
      });
      if (delta) instantScrollBy(ancestor, delta);
      // The ancestor itself (modal/drawer) may still sit under the
      // keyboard; fall through to the page correction if so.
      const after = field.getBoundingClientRect();
      if (after.bottom <= visibleBottom && after.top >= visibleTop) return;
    }
    const fresh = field.getBoundingClientRect();
    const delta = focusedScrollDelta({
      rectTop: fresh.top,
      rectBottom: fresh.bottom,
      visibleTop,
      visibleBottom
    });
    if (delta) instantScrollBy(window, delta);
  }

  function scheduleEnsure() {
    settleTimers.forEach((timer) => window.clearTimeout(timer));
    // Android resizes the WebView in steps while the keyboard
    // animates; correct once it settles, not on every frame.
    settleTimers = [60, 320].map((delay) =>
      window.setTimeout(ensureFocusedVisible, delay)
    );
  }

  function update() {
    const width = window.innerWidth || 0;
    const height = visualHeight();
    if (Math.abs(width - baselineWidth) > 40) {
      // Rotation / split-screen: old baseline is meaningless.
      baselineWidth = width;
      baselineHeight = height;
    }
    const field = focusedEditable();
    if (!field && height > baselineHeight) baselineHeight = height;
    if (field && !keyboardOpen && height > baselineHeight) baselineHeight = height;

    const state = keyboardState({
      baselineHeight,
      visualHeight: height,
      hasEditableFocus: Boolean(field)
    });
    const wasOpen = keyboardOpen;
    keyboardOpen = state.open;

    root.classList.toggle("fx-keyboard-open", keyboardOpen);
    if (keyboardOpen) {
      root.style.setProperty("--fx-vv-height", `${Math.round(height)}px`);
      root.style.setProperty("--fx-kb-height", `${Math.round(state.keyboardHeight)}px`);
      // Scroll room so even a field at the very end of a short page
      // can lift above the keyboard. Never under full-screen chat
      // (body scroll is locked there; the pad would break its size).
      const inFullscreenChat = Boolean(field?.closest(FULLSCREEN_CHAT_SELECTOR));
      root.classList.toggle("fx-kb-pad", !inFullscreenChat);
      if (!inFullscreenChat) {
        root.style.setProperty("--fx-kb-pad", `${Math.round(height * 0.5)}px`);
      }
      scheduleEnsure();
    } else {
      root.classList.remove("fx-kb-pad");
      root.style.removeProperty("--fx-vv-height");
      root.style.removeProperty("--fx-kb-height");
      root.style.removeProperty("--fx-kb-pad");
      if (wasOpen) {
        // Layout restored: never leave the page scrolled into the
        // blank pad region that just disappeared.
        const maxScroll = Math.max(
          0,
          document.documentElement.scrollHeight - window.innerHeight
        );
        if (window.scrollY > maxScroll) {
          try {
            window.scrollTo({ top: maxScroll, behavior: "instant" });
          } catch {
            window.scrollTo(0, maxScroll);
          }
        }
      }
    }
  }

  const onFocusIn = () => {
    // Keyboard animation starts after focus; check as it opens and
    // once more after it settles.
    update();
    window.setTimeout(update, 350);
  };
  const onFocusOut = () => {
    // Moving field-to-field keeps the keyboard open; only close
    // when focus truly leaves editable fields.
    window.setTimeout(update, 80);
  };

  viewport?.addEventListener("resize", update);
  viewport?.addEventListener("scroll", update);
  window.addEventListener("resize", update);
  window.addEventListener("orientationchange", update);
  document.addEventListener("focusin", onFocusIn, true);
  document.addEventListener("focusout", onFocusOut, true);
  update();

  return () => {
    settleTimers.forEach((timer) => window.clearTimeout(timer));
    viewport?.removeEventListener("resize", update);
    viewport?.removeEventListener("scroll", update);
    window.removeEventListener("resize", update);
    window.removeEventListener("orientationchange", update);
    document.removeEventListener("focusin", onFocusIn, true);
    document.removeEventListener("focusout", onFocusOut, true);
    root.classList.remove("fx-keyboard-open", "fx-kb-pad");
    root.style.removeProperty("--fx-vv-height");
    root.style.removeProperty("--fx-kb-height");
    root.style.removeProperty("--fx-kb-pad");
  };
}
