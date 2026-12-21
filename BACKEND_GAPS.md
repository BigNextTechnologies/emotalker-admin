# Backend gaps for the EmoTalker admin panel

Changes the panel needs in `bignextio/talkbee-backend`. None of them were made as part of building the panel. Checked against `origin/main` at `e9b1328` (17 Dec 2026) and the live spec at `https://api.emotalker.com/openapi.json`.

## 1. CORS blocks the panel's origin (blocks launch)

`app/main.py` allows only `localhost:5500/5501`, `127.0.0.1:5500/5501` and `localhost:3000`, with methods `GET, POST, PUT, PATCH, OPTIONS`.

Live preflight checks on 18 Dec 2026:

| Origin | POST | DELETE |
|---|---|---|
| `http://localhost:3000` | allowed | **400** (method not allowed) |
| `https://admin.emotalker.com` | **400** | **400** |

Needed:
- Add the panel origin(s), e.g. `https://admin.emotalker.com` and the staging one. Ideally read them from settings, like `account_deletion_allowed_origins`.
- Add `DELETE` to `allow_methods` (user delete).
- Add `Retry-After` to `expose_headers` so the panel can show how long to wait after a 429.
- `Accept-Language` with a plain value such as `en` is a CORS-safelisted header, so it works today. Adding it to `allow_headers` is still worth doing in case a browser sends a longer value.
- `allow_credentials=True` isn't needed by the panel, which uses bearer tokens.

## 2. Reports moderation uses app-user auth

`/api/v1/admin/reports/*` (`app/api/routes/admin_reports.py`) depend on `app.core.dependencies.get_current_admin`, which needs an **app-user** token with `role == "admin"`. Admin-panel tokens get 401/403.

Needed: switch to `require_permission("reports.read")` for the GETs and `require_permission("reports.moderate")` for PATCH and `/moderate`. Add both permissions to the role map, and set `reviewed_by` / the moderation `admin_id` from the `AdminUser`. Until then the panel keeps Reports behind the `VITE_FEATURE_REPORTS` flag, off by default.

## 3. Role map leaves most roles with nothing to open

`app/core/admin_Permissions.py` today:

| Role | Permissions | What it can open in the panel |
|---|---|---|
| super_admin | everything | everything |
| admin | none | nothing |
| support | `users.block` | nothing: it can't list or open users, so it can't find anyone to block |
| finance | `wallets.adjust`, `offers.read` | Offers (read only) |

Suggested:
- **support**: `users.read`, `users.block`, `reports.read`, `reports.moderate`
- **finance**: `users.read`, `wallets.read`, `wallets.adjust`, `offers.read`
- **admin**: everything except `admins.*` and `audit_logs.read`

Also note: `DELETE /users/{id}` checks `users.delete` **and** `role == "super_admin"`. Granting `users.delete` to another role would still return 403.

## 4. `/auth/me` doesn't return permissions

The panel mirrors the role map in `src/auth/permissions.ts`, which can drift. Add `permissions: list[str]` to `AdminPublic` (or a `/auth/me/permissions` endpoint) so the panel can read them instead.

## 5. No wallet endpoints for `wallets.read` / `wallets.adjust`

The permissions exist, but there is no admin endpoint to read a wallet ledger beyond the user transactions list, or to credit/debit coins with a reason. Finance can't do anything wallet-related yet.

## 6. Audit logs aren't paginated

`GET /audit-logs` returns every matching row. The panel pages it client-side, which will get slow as the table grows. Add `page`/`limit` (and a total) like the users list.

Related: list and detail **reads** are audited too (`user.list`, `user.detail.read`, `user.calls.read`, `user.transactions.read`). The Overview page's four KPI tiles each call `GET /users?limit=1`, so every Overview load writes four `user.list` rows. Consider a `GET /admin/stats` endpoint (counts only, not audited), or skipping the audit row when only counts are asked for.

## 7. Host payout admin endpoints

Nothing exists yet. The panel has typed stubs in `src/api/payouts.ts` (behind `VITE_FEATURE_PAYOUTS`) for:
- `GET /api/v1/admin/payouts/flagged-hosts`
- `POST /api/v1/admin/payouts/hosts/{host_id}/withhold` `{reason}`
- `POST /api/v1/admin/payouts/hosts/{host_id}/release` `{reason}`
- `GET /api/v1/admin/payouts?status&page&limit` → gross / TDS / net in ₹
- `POST /api/v1/admin/payouts/runs` `{period_start, period_end}`

Plus a `payouts.read` / `payouts.manage` permission pair. The panel uses a UI-only `payouts.view` (super_admin, finance) until then.

## 8. Smaller items found while building

- **Login rate limit by IP behind a proxy**: `_login_attempts` uses `request.client.host`. Behind Coolify/Traefik that may be the proxy's address, so every admin shares one 5-per-minute bucket. It's also in-process memory, so it resets on deploy and isn't shared across workers. Use the real client IP (`app/core/client_ip.py` exists) and Redis.
- **Inactive vs wrong password**: login returns the same 401 for both. That's fine for security; the panel's message says "wrong email or password, or this account is inactive".
- **No `Retry-After` on 429**: login's 429 has no `Retry-After` header, so the panel assumes 60 seconds.
- **Refresh token in the response body**: the panel keeps it in `sessionStorage`. An httpOnly, `SameSite=Strict` cookie scoped to `/api/v1/admin/auth` would keep it out of reach of any XSS. That needs backend changes (set and read the cookie, CSRF check on refresh/logout).
- **Export filename**: `Content-Disposition` still says `talkbee-users.csv` (the panel names the download itself).
- **Spec title**: the OpenAPI `info.title` still says "TalkBee Backend API".
- **Request models with defaults**: `OfferRuleUpdate.clear_max_bonus_coins` / `clear_templates` have defaults, but the generated TypeScript marks them required (openapi-typescript treats defaulted fields as present). The panel always sends `false`; harmless.

## 9. User detail and KYC (found 2026-12-21)

- **`user_profiles` table was never created**: `app/models/user_profile.py` maps it, but no migration created it, so `GET /api/v1/admin/users/{id}` answers 500 for every user (and, without CORS headers, the panel shows "Connection problem"). Fix on branch `fix/create-user-profiles-table`; after deploy run `alembic upgrade head`.
- **Admin KYC summary**: the panel's KYC card calls `GET /api/v1/admin/kyc/users/{user_id}` (latest PAN and UPI results, provider names, `has_pan_document`; requires `kyc_documents.read`, audited). It's on branch `feat/admin-kyc-summary`. Until it's deployed the card says the backend update is missing. The PAN PDF itself uses the existing `GET /api/v1/admin/kyc/users/{user_id}/pan-document`.
