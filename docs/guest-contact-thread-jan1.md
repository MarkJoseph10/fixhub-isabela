# FixHub guest Contact reply reachability — Jan 1, 2027 (v1.2.6, local only)

MJ received a guest contact-form message and replied in Admin
Messages, but the guest could not see or answer the reply: they have
no account, and there was no guest route into that thread. Not
pushed, not deployed, not installed. Next version prepared locally:
**v1.2.6 / versionCode 18** (includes the pending v1.2.5 keyboard
fix), minimum gate unchanged (1.2.0), same signing key as v1.2.5.

## Audit (what was broken)

- Contact submit created a conversation with `guestEmail`,
  `guestContact`, and a weak 6-hex reference, but issued **no token**
  and the guest had **no endpoint/page** to read it:
  `/conversations/*` requires an account and access is by customer
  id, so a plain contact guest (no repair, no account) was locked
  out of their own thread.
- Admin reply to a plain contact thread created **no guest
  notification** (notifications only addressed account customers and
  guest repairs).
- The email alert (only when Resend is configured) said "open the
  contact page" — a dead end with no way into the thread.
- A contact message linked to a repair could be reached only via
  the track page with request number + contact, if the guest knew
  to go there.

## Fix: secure guest thread, no account required

- **Submit** returns reference (`MSG-XXXXXXXX`, unambiguous alphabet,
  uniqueness-checked) + a private access token. Only the token's
  SHA-256 hash is stored on the conversation
  (`guestAccessTokenHash/IssuedAt/ExpiresAt/RevokedAt`); the
  plaintext is returned once. 90-day expiry. The private link puts
  the token in the URL fragment (`/contact/thread?ref=...#t=...`),
  which browsers never send to the server; the page saves it on the
  device and strips it from the address bar.
- **Guest thread page** `/contact/thread`: sees admin replies,
  replies back (text + pictures), unread badge, alerts list,
  realtime stream with 4s polling fallback, copy private link,
  forget device, revoke link. Contact page confirmation now has
  **View replies** + **Copy private link**; saved conversations list
  with unread badges; navbar Contact badge and mobile **Replies**
  tab badge poll saved threads every 30s.
- **Recovery** (`POST /api/contact/recover`): reference + email OR
  contact number from the form (`+63`/`0` formats both work),
  rate-limited per IP + per reference + per proof (8/15min each).
  Wrong proof and unknown reference return the same generic 404.
  Recovery **rotates** the token — old private links stop working.
- **Existing guest threads**: threads created before this fix already
  carry reference + guest email/contact, so recovery issues their
  first token with no migration. MJ can read the reference in Admin
  Messages (now shown beside "Contact form") and give it to the
  guest. Legacy contact messages that never became a conversation
  are migrated into Admin Messages on first recovery, keeping the
  original message/date.
- **Admin reply** now creates a guest notification addressed to that
  one conversation (`recipientConversation`), streams realtime to
  `guest-contact:<conversationId>`, and emails the guest when Resend
  is configured (`RESEND_API_KEY` + `ALERT_FROM_EMAIL`) with a
  **safe reference-only link**: no token (only its hash exists), no
  reply text, no contact details. Same device opens directly; a new
  device recovers with reference + email/contact.
- **Privacy**: token opens exactly one conversation; naming another
  conversation id with it returns 404; another guest's notification
  id returns 404; account JWTs and guest repair tokens never match;
  hash/token/email/contact are never serialized to the guest; admin
  sees only `guestAccess.hasPrivateLink/expiresAt/revokedAt` and can
  revoke a guest link (`POST /conversations/:id/guest-access/revoke`).
  Saved guest threads are cleared on account logout like other
  private device data.
- Schema: JSONB fields need no column change; expression indexes
  added for `contactReference`, `guestAccessTokenHash`,
  `recipientConversation`, `recipientRepair`, contact-message
  `reference` (idempotent, runs on boot like the rest).

## Tests

`backend/test/guest-contact-thread.test.js` (pg-mem + mock Resend):
token hash/expiry/revoke/proof units; guest submit → admin reply →
guest unread/notification/email-mock assertions (safe link, no reply
text, no token) → guest sees + replies → admin sees with unread;
cross-thread 404s; wrong-proof vs unknown-reference identical 404;
recovery rotation (old token 401); guest self-revoke; admin revoke +
recovery of the existing thread; recovery rate limit 429; legacy
contact-message migration on recovery. Existing contact-form test
updated for the new reference format and UI. Full backend suite and
frontend build green; screenshots in
`docs/screenshots-guest-contact-jan1/`.

## Still needs MJ / real device

- Deploy + install are MJ's call (nothing pushed). After deploy, the
  guest who already messaged can recover with the reference from
  Admin Messages + their email/contact number — or MJ can tell them
  to open Contact → View replies and enter those.
- Email alerts only fire if Resend env is set on Render; in-app/web
  badge + thread work regardless.
- Real-phone check after install: submit as guest, admin reply,
  badge on Replies tab, reply back.
