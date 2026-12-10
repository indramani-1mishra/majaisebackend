# Call Tracking API (SafeHand Calling app)

Stores the calls that calling-team members (staff, jr staff, HR, admin) make to and receive from worker leads. The **SafeHand Calling** Android app reads the phone's call log, with the user's consent, and uploads entries here.

Base path: `/api/call-tracking`. Every route needs the normal admin token (`Authorization: Bearer <token>` or the `adminToken` cookie).

## Privacy model

- Nothing is uploaded until the user agrees in the app. Agreement is stored in `calltrackingconsents` and checked on every sync. Without it, the sync returns **403**.
- The app sends call-log rows since the moment of consent. The server keeps only rows whose number matches a `workerleads.phone`, comparing the last 10 digits and accepting the `+91…`, `91…` and `0…` forms. Every other number is dropped and **never stored**.
- The user can turn tracking off from Profile (`DELETE /consent`). Rows already stored are kept for reporting.

## Collections

| Collection | Model file | Purpose |
|---|---|---|
| `leadcalllogs` | `src/modals/leadCallLogModel.js` | One row per call per caller per device. Unique on `{admin, deviceId, deviceCallId}`, so re-syncing is safe |
| `calltrackingconsents` | `src/modals/callTrackingConsentModel.js` | One row per admin: consent version and time, revoke time, device, last sync |

`leadcalllogs` fields: `admin`, `adminRole`, `lead`, `phone` (10 digits), `rawPhone`, `contactName`, `direction` (`INCOMING`/`OUTGOING`/`MISSED`/`REJECTED`), `durationSeconds`, `connected` (true when an incoming or outgoing call lasted more than 0 s), `startedAt`, `endedAt`, `deviceId` (SHA-256 of ANDROID_ID), `deviceCallId`, `simSlot` (PHONE_ACCOUNT_ID), `geocodedLocation`, `deviceModel`, `osVersion`, `appVersion`, `source` (`call_log_sync`/`after_call`), `initiatedFromApp`, `leadStatusAtCall`, `leadActiveRoleAtCall`, and `outcome { status, callStatus, remark, scheduledCallDateAndTime, recordedAt }`.

## Endpoints

| Method & path | Body / query | Notes |
|---|---|---|
| `GET /consent` | — | `{ consented, consentVersion, consentedAt, revokedAt, lastSyncAt }` |
| `POST /consent` | `{ consentVersion, deviceId, deviceModel?, appVersion? }` | Gives consent |
| `DELETE /consent` | — | Withdraws consent |
| `POST /sync` | `{ deviceId, appVersion?, deviceModel?, osVersion?, entries: [{ deviceCallId, phoneNumber, contactName?, direction, durationSeconds, startedAt, simSlot?, geocodedLocation?, initiatedFromApp? }] }` (max 500 entries) | Returns `{ received, invalid, matchedLeads, inserted, ignoredNonLead }`. 403 without consent |
| `POST /after-call` | `{ deviceId, leadId, entry: <one sync entry>, outcome: { status, callStatus?, remark?, scheduledCallDateAndTime? } }` | Saves what the caller recorded after a call. Creates the call row if the sync hasn't yet |
| `GET /logs` | `page`, `limit` (≤100), `filter` (`today`/`yesterday`/`week`/`month`/`year`) or `startDate`/`endDate`, `direction`, `connected=true\|false`, `adminId?` | Own calls. Another member's (`adminId`) needs `workerLead:performance` or `admin:view` |
| `GET /logs/lead/:leadId` | same paging/filters | Calls with one lead. All callers' calls with `workerLead:view`, otherwise only your own |
| `GET /stats` | `filter` or `startDate`/`endDate`, `adminId?` | `{ totalCalls, outgoing, incoming, missed, connected, notConnectedOutgoing, talkTimeSeconds, longestCallSeconds, uniqueLeads, avgConnectedCallSeconds, firstCallAt, lastCallAt, range }` |

Date filters are IST calendar days: `today` runs from 00:00 IST to now, and `week` and `month` cover the last 7 and 30 days including today.

## Files

`src/routes/callTrackingRoutes.js` (mounted in `src/server.js`), `src/controllers/callTrackingController.js`, `src/services/callTrackingService.js`, plus the two models above.
