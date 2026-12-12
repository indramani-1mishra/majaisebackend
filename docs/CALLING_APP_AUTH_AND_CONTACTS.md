# SafeHand Calling app: login sessions and saved contacts

## 30-day login (`/api/calling-auth`)

The calling app has its own sessions, separate from the web admin's `Admin.refreshToken`. Logging in on the phone therefore does not log the user out of the web panel, and the reverse is also true.

| Method & path | Body | Response |
|---|---|---|
| `POST /login` | `{ phone }` | Sends an OTP (same as the web login) |
| `POST /login` | `{ phone, otp, deviceId?, deviceModel?, appVersion? }` | `{ success, token, refreshToken, sessionDays: 30 }` |
| `POST /refresh` | `{ refreshToken, deviceId?, ... }` | New `{ token, refreshToken }`. The refresh token rotates, and the 30 days restart on every refresh |
| `POST /logout` | `{ refreshToken }` | Deletes the session |

- **Access token:** 45 minutes, signed with `JWT_SECRET`, claims `{ id, role, name }`. It works with every existing `authMiddleware` route.
- **Refresh token:** a JWT `{ id, sid, typ: 'calling-app', jti }` signed with `REFRESH_SECRET`, valid for 30 days. Only a SHA-256 hash of `jti` is stored, in `callingappsessions` (`src/modals/callingAppSessionModel.js`). That collection has a TTL index, so expired sessions disappear on their own. A session ends early if the admin is deactivated or logs out.
- **OTP rules** match the web login: 5 wrong attempts lock the account for 30 minutes, and expired OTPs are refused.
- **Migration:** a refresh token issued by the old `/api/auth` login is accepted once and exchanged for an app session, so users who are already logged in don't have to log in again.

Files: `src/routes/callingAuthRoutes.js`, `src/controllers/callingAuthController.js`, `src/services/callingAuthService.js`.

## Saved contacts (`/api/contacts`)

Each user's personal phone book in the app. Contacts belong to the user who saved them (`owner`), and only that user can list or change them. Every route needs the admin token.

| Method & path | Body / query | Notes |
|---|---|---|
| `GET /` | `q?` (name, phone or note), `page`, `limit` (≤200) | `{ contacts, total, page, limit, totalPages }`, sorted by name |
| `POST /` | `{ name, phone, note?, tags? }` | 201. `phone` must be a 10-digit Indian mobile (`+91`/`0` prefixes accepted). **409** if you already saved that number. Links the contact to a worker lead with the same number |
| `PATCH /:id` | any of `{ name, phone, note, tags }` | Your own contact only |
| `DELETE /:id` | — | `{ deleted: true }` |

Model: `savedcontacts` (`src/modals/savedContactModel.js`), with fields `owner`, `name`, `phone`, `rawPhone`, `note`, `tags`, `lead`, `lastCalledAt`, and a unique index on `{ owner, phone }`. Call sync links calls to these contacts (`leadcalllogs.contact`).

Files: `src/routes/savedContactRoutes.js`, `src/controllers/savedContactController.js`, `src/services/savedContactService.js`.
