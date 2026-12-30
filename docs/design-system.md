# FixHub design system (Dec 30, 2026)

Redesign modeled on MJ's personal finance dashboard: attractive
gradient cards, sidebar on desktop/admin, floating bottom nav on
phone, named themes, live animated background. English UI only.

## Themes

Six themes, saved per device in `localStorage` (`fixhub-theme-v1`),
applied before first paint by the inline script in
`frontend/index.html`, and switched from the navbar palette button,
admin sidebar, admin Settings, and Profile:

| Theme   | Mode  | Accent        |
|---------|-------|---------------|
| Navy    | dark  | sky/blue (default) |
| Light   | light | blue          |
| Pink    | light | pink          |
| Emerald | dark  | green         |
| Violet  | dark  | purple        |
| Sunset  | dark  | orange        |

Theme definitions live in `frontend/src/theme/themes.js`; CSS
variables (`--fx-*`) per theme live in `frontend/src/index.css`.
Legacy dark-only Tailwind utilities (`text-white`, `bg-white/5`,
`text-slate-*`, `bg-slate-950/*`, pale status text) are remapped to
theme variables there, so every routed page (public, auth, admin,
messages, profile) follows the theme with readable contrast.
New UI should use the `fx-*` classes (`fx-card`, `fx-hero`,
`fx-btn-primary`, `fx-btn-ghost`, `fx-stat`, `fx-nav-pill`,
`fx-side-link`, `fx-bottomnav`) instead of hardcoded colors.

## Logo

`FixHubLogo` / `FixHubMark` (`frontend/src/components/common/FixHubLogo.jsx`):
phone outline + wrench + spark on a theme-gradient tile, with the
"FixHub ISABELA" wordmark. Same artwork in `public/favicon.svg`,
PWA icons (`public/branding/pwa-icon-*.png`, manifest at
`public/manifest.webmanifest`), Android launcher/round/foreground
mipmaps + adaptive-icon vector + splash screens, and the iOS
AppIcon. Regenerate PNG assets with
`python3 frontend/scripts/generate-logo-assets.py`.

## Live background

`BrandingBackground` renders per-theme mesh gradients, three slowly
drifting accent blobs, and a faint grid pattern (CSS transforms
only, phone-cheap). `prefers-reduced-motion` disables the motion.
A custom shop background photo from admin settings still shows,
faded under the theme layers.

## Login / API reliability

- API base URL: `https://fixhub-isabela-api.onrender.com/api` for
  the APK and deployed web. A localhost/LAN API URL baked in from a
  dev `.env` is ignored outside local web development
  (`frontend/src/api/baseUrl.js`) — that was the "couldn't reach
  the server" login failure on the APK.
- Every API call has a 30s timeout; login shows a clear English
  error with a Retry button, and loading always resets.
- The 401 interceptor never redirects during a login attempt and
  understands hash routing in the APK.
- Token saving to native Preferences is best-effort with a timeout;
  it can never hang a successful login.
- Guest flows need no account: book repair, track repair,
  estimate, walk-in queue. Only admin/account pages require login.
