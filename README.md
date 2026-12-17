# EmoTalker Admin

The internal admin panel for EmoTalker, the live audio/video calling app by BigNext Technologies. Staff use it to find and manage app users, manage admin accounts, tune personalised coin offers, read the audit log and, once the backend is ready, moderate reports.

It's a static single-page app (Vite + React 18 + TypeScript) that talks to the FastAPI backend in `bignextio/talkbee-backend` under `/api/v1/admin`.

- [Setup](#setup)
- [Environment variables](#environment-variables)
- [Scripts](#scripts)
- [How it's built](#how-its-built)
- [Auth and sessions](#auth-and-sessions)
- [Roles and permissions](#roles-and-permissions) (incl. how to add one)
- [Look and feel](#look-and-feel)
- [Deploy on Coolify](#deploy-on-coolify)
- [Backend gaps](#backend-gaps)

## Setup

Needs Node 20+.

```bash
npm install
cp .env.example .env.local
npm run dev            # http://localhost:3000
```

**Without a backend:** set `VITE_USE_MOCKS=true` in `.env.local`. A fake API (MSW) answers every admin route with invented data. Sign in with any seeded account and the password `password123`:

| Email | Role |
|---|---|
| `super@emotalker.test` | super_admin |
| `support@emotalker.test` | support |
| `finance@emotalker.test` | finance |
| `admin@emotalker.test` | admin |

Mocks only run in `npm run dev`. Production builds never include them.

**Against the real API:** set `VITE_API_BASE_URL` and keep the dev server on port 3000. That's one of the few origins the backend's CORS allows today, so everything except deleting a user works from local dev.

## Environment variables

Vite bakes these into the bundle **at build time**.

| Variable | Example | What it does |
|---|---|---|
| `VITE_API_BASE_URL` | `https://api.emotalker.com` | Backend base URL, no trailing slash. Required. |
| `VITE_ENV_LABEL` | `STAGING` / `PRODUCTION` | Badge in the top bar and on sign-in. STAGING shows lilac, PRODUCTION rose. |
| `VITE_USE_MOCKS` | `false` | Dev only: use the fake API. |
| `VITE_FEATURE_REPORTS` | `false` | Show Reports moderation. Leave off until [backend gap #2](BACKEND_GAPS.md#2-reports-moderation-uses-app-user-auth) is fixed. |
| `VITE_FEATURE_PAYOUTS` | `false` | Enable the payout API stubs. The Payouts "Coming soon" page shows either way. |

## Scripts

| Command | |
|---|---|
| `npm run dev` | Dev server on port 3000 |
| `npm run build` | Typecheck and build to `dist/` |
| `npm run typecheck` / `npm run lint` / `npm test` | Keep all three green |
| `npm run api:fetch` | Download `{VITE_API_BASE_URL}/openapi.json` into `openapi.json` |
| `npm run api:types` | Regenerate `src/api/schema.d.ts` from `openapi.json` |

After a backend change, run `npm run api:fetch && npm run api:types`, then `npm run typecheck`. Anything the backend renamed shows up as a type error.

## How it's built

```
src/
  api/          schema.d.ts (generated), client.ts (apiFetch), session.ts (tokens), one module per area
  auth/         AuthProvider, permissions.ts, guards, <Can>
  components/   ui/ (shadcn-style Radix primitives), common/ (tables, pills, states, dialogs), layout/
  pages/        one folder per section
  mocks/        MSW fake backend for dev and tests
  lib/          formatting (IST, ₹, coins), URL state, form helpers
```

- **Types come from the spec.** Every request and response type is `Schemas['…']` or `QueryOf<path, method>` from the generated file. Don't hand-write one the spec already defines. The only hand-written API types are the planned payout endpoints in `src/api/payouts.ts`.
- **One HTTP wrapper**, `apiFetch`. It adds the bearer token and `Accept-Language`, parses JSON, and throws `ApiError` (`status`, `message`, `fieldErrors` for 422s, `retryAfterSeconds`). `apiEnvelope` unwraps `{success, message, data}`. The offers routes return bare objects, so they use `apiFetch` directly.
- **Server state** lives in TanStack Query. Mutations invalidate by key prefix (`['users']`, `['admins']`, `['offers']`, `['reports']`).
- **Filters live in the URL** (`useUrlState`), so any view can be shared as a link.
- **Dates**: the API sends and receives UTC; the panel shows Asia/Kolkata, with UTC on hover. Date pickers on the Users page are UTC dates because that's what the API filters on. Elsewhere they're IST days, sent as `+05:30` timestamps.
- **Money**: coins always show a marigold dot and the word "coins". Rupees use ₹ with en-IN grouping. They never share a column.

## Auth and sessions

Admin tokens come from `/api/v1/admin/auth/*`. They're separate from app-user tokens.

- The **access token** (15 minutes) is kept in memory only.
- The **refresh token** is kept in `sessionStorage`, so closing the tab ends the session. The backend **rotates** it on every refresh, and the panel always stores the new one.
- Refresh happens about **60 seconds before expiry**, and once more on any 401. Refreshes are **single-flight**: parallel 401s share one refresh request. Without that, two refreshes would race and the second would use a revoked token and sign the admin out.
- If a refresh fails, the session is cleared and the admin is sent to `/login?next=<where they were>`.
- After **30 minutes without input** the panel logs out (and revokes the refresh token). Activity in any tab counts.
- Logging out in one tab logs out every tab (`BroadcastChannel`; no tokens are sent between tabs).
- On reload the panel uses the refresh token to get a new access token, then calls `/auth/me`.

**Safer option (needs a backend change):** keeping the refresh token in an httpOnly, `SameSite=Strict` cookie scoped to the admin auth path would put it out of reach of any script on the page. The backend would need to set and read that cookie and add a CSRF check. See [BACKEND_GAPS.md](BACKEND_GAPS.md#8-smaller-items-found-while-building).

Tokens and personal data are never written to the console (ESLint blocks `console.log`).

## Roles and permissions

`/auth/me` returns only the admin's `role`, so `src/auth/permissions.ts` mirrors the backend's map in `app/core/admin_Permissions.py`. **Keep the two in sync.** The server's 403 is still what counts; the panel only hides what a role can't use.

- `useCan('users.block')` returns a boolean, and `<Can permission="users.block">…</Can>` renders its children only when allowed.
- Pages are wrapped in `<RequirePermission anyOf={[…]}>`, which shows "You don't have access to this" instead of a blank page.
- A role with no readable section sees "Your role has no pages yet. Ask a super admin."
- `UI_PERMISSIONS` holds panel-only grants for sections the backend doesn't guard with a permission yet (`payouts.view`, `reports.view`).

### Adding a permission

1. Add it to `ROLE_PERMISSIONS` in `app/core/admin_Permissions.py` (backend) and guard the route with `require_permission("…")`.
2. Add the same string to `BACKEND_PERMISSIONS` and to the right roles in `ROLE_PERMISSIONS` in `src/auth/permissions.ts`.
3. Add a plain-words line to `PERMISSION_DESCRIPTIONS` (shown on My account). TypeScript errors until you do.
4. Use it: `<Can permission="…">` for buttons, `anyOf` in `src/components/layout/nav.ts` and the route in `src/App.tsx` for pages.
5. Update the gating test in `src/auth/permissions.test.tsx` if the role's visible sections change.

## Look and feel

The panel uses EmoTalker's plum-night palette, defined once in `tailwind.config.ts` and as shadcn CSS variables in `src/index.css`. Components use token names (`bg-surface`, `text-soft`, `text-marigold`), never raw hex.

| Token | Job |
|---|---|
| night / deep / surface / line | background / sidebar and top bar / cards / borders |
| cream / soft / mute | primary / secondary / hint text |
| rose (+ magenta, berry) | primary actions, active nav; gradient ends |
| marigold | coins and the focus outline |
| lagoon | success, active, switches on |
| lilac | info, under review |

Fonts: Baloo 2 for titles and big numbers, Manrope for everything else, tabular numbers in tables. Tables turn into stacked cards under 640px. The sidebar collapses to icons under 1024px and becomes a drawer on phones.

The Offers chart uses rose, marigold, lagoon and lilac in that order. Validated against the card surface, the four pass colour-blind separation and contrast checks, but marigold and lagoon are brighter than the other two. So the chart always has a legend and tooltips, and the same numbers sit in a table under it.

## Deploy on Coolify

The repo has a two-stage `Dockerfile`: Node builds the bundle, and nginx serves it on port 80. nginx sends every unknown path to `index.html`, caches hashed assets for a year, never caches `index.html`, and adds security headers including a CSP.

1. **New resource → Public/Private repository**, build pack **Dockerfile**, port **80**.
2. **Build variables** (baked into the bundle):
   - `VITE_API_BASE_URL=https://api.emotalker.com`
   - `VITE_ENV_LABEL=PRODUCTION` (or `STAGING`)
   - `VITE_FEATURE_REPORTS=false`, `VITE_FEATURE_PAYOUTS=false`
3. **Runtime environment variable:** `API_ORIGIN=https://api.emotalker.com`. It goes into the CSP `connect-src`; if it's wrong, the browser blocks API calls.
4. Domain: e.g. `admin.emotalker.com`. **Add that origin to the backend's CORS first** ([gap #1](BACKEND_GAPS.md#1-cors-blocks-the-panels-origin-blocks-launch)), or sign-in fails in the browser.
5. Health check path: `/healthz`.

The site is `noindex,nofollow` (meta tag, `X-Robots-Tag` header and a `robots.txt` that disallows everything). Put it behind your VPN or IP allow-list too if you can.

## Backend gaps

See [BACKEND_GAPS.md](BACKEND_GAPS.md). In short: CORS must allow the panel's origin and `DELETE`; Reports need admin-panel auth; the role map leaves support and admin with nothing to open; `/auth/me` should return permissions; there are no wallet or payout endpoints; and audit logs aren't paginated.
