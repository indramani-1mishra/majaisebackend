# Call Tracking API (SafeHand Calling app)

Stores every call that a SafeHand Calling user makes or receives on their phone, plus the recording that the phone's dialer saved for it. The **SafeHand Calling** Android app reads the phone's call log, with the user's consent, and uploads entries and recordings here.

Base path: `/api/call-tracking`. Every route needs the normal admin token (`Authorization: Bearer <token>` or the `adminToken` cookie), except `GET /recordings/play/:token`, which is authorised by its short-lived token.

Related: [CALLING_APP_AUTH_AND_CONTACTS.md](CALLING_APP_AUTH_AND_CONTACTS.md) covers the app's 30-day login and saved contacts.

## Privacy model

- Nothing is uploaded until the user agrees in the app (consent version `2.0`: "save and record all calls"). Agreement is stored in `calltrackingconsents` and checked on every sync. Without it, the sync returns **403**.
- The app sends call-log rows since the moment of consent. **All** numbers are stored, including hidden numbers. Each row is linked to a worker lead when its number matches `workerleads.phone`, and to one of the caller's saved contacts when it matches `savedcontacts.phone` (last 10 digits; the `+91…`, `91…` and `0…` forms are accepted).
- Calls and recordings are visible to the caller and to members with `workerLead:performance` or `admin:view`.
- Recordings are stored in S3 under `call-recordings/<adminId>/<timestamp>-<random>.<ext>`. The S3 key is never returned by the API. Playback goes through `GET /recordings/:logId/link`, which returns a link valid for 10 minutes.
- The user can turn tracking off from Profile (`DELETE /consent`). Rows and recordings already stored are kept for reporting.

## How recordings arrive

Android does not let ordinary apps capture call audio. The app relies on the phone dialer's own **auto call recording** setting. After each call it searches the phone's audio files (MediaStore) for a file created around the call's end time whose name or folder looks like a call recording, then uploads it to `POST /recordings`. If no file appears within about 20 minutes, the app reports the call through `POST /recordings/missing`, and it counts as `recordingMissing` in stats.

## Collections

| Collection | Model file | Purpose |
|---|---|---|
| `leadcalllogs` | `src/modals/leadCallLogModel.js` | One row per call per caller per device. Unique on `{admin, deviceId, deviceCallId}`, so re-syncing is safe |
| `calltrackingconsents` | `src/modals/callTrackingConsentModel.js` | One row per admin: consent version and time, revoke time, device, last sync |

`leadcalllogs` fields:
- **Caller and links:** `admin`, `adminRole`, `lead` (or null), `contact` (a saved contact, or null).
- **Number:** `phone` (10 digits, or `""` for hidden numbers), `rawPhone`, `contactName`.
- **Call:** `direction` (`INCOMING`/`OUTGOING`/`MISSED`/`REJECTED`), `durationSeconds`, `connected` (true when an incoming or outgoing call lasted more than 0 s), `startedAt`, `endedAt`.
- **Device:** `deviceId` (SHA-256 of ANDROID_ID), `deviceCallId`, `simSlot`, `geocodedLocation`, `deviceModel`, `osVersion`, `appVersion`.
- **Source:** `source` (`call_log_sync`/`after_call`), `initiatedFromApp`, `leadStatusAtCall`, `leadActiveRoleAtCall`.
- **Outcome:** `outcome { status, callStatus, remark, scheduledCallDateAndTime, recordedAt }`.
- **Recording:** `recording { status: 'uploaded'|'missing', key, fileName, mimeType, sizeBytes, uploadedAt, checkedAt }`.

## Endpoints

| Method & path | Body / query | Notes |
|---|---|---|
| `GET /consent` | — | `{ consented, consentVersion, consentedAt, revokedAt, lastSyncAt }` |
| `POST /consent` | `{ consentVersion, deviceId, deviceModel?, appVersion? }` | Gives consent |
| `DELETE /consent` | — | Withdraws consent |
| `POST /sync` | `{ deviceId, appVersion?, deviceModel?, osVersion?, entries: [{ deviceCallId, phoneNumber, contactName?, direction, durationSeconds, startedAt, simSlot?, geocodedLocation?, initiatedFromApp? }] }` (max 500 entries) | Returns `{ received, invalid, stored, inserted, matchedLeads, matchedContacts }`. 403 without consent |
| `POST /after-call` | `{ deviceId, leadId?, entry: <one sync entry>, outcome?: { status, callStatus?, remark?, scheduledCallDateAndTime? } }` | Saves what the caller recorded after a call. Creates the call row if the sync hasn't yet |
| `POST /recordings?deviceId=&deviceCallId=` | `multipart/form-data`, field `file` (audio: m4a, mp3, amr, aac, wav, 3gp, ogg, opus, awb, mp4; ≤ 100 MB) | Attaches a recording to your own synced call. 404 if the call is not synced yet (the app retries later); 400 for a non-audio file |
| `POST /recordings/missing` | `{ deviceId, deviceCallIds: [...] }` | Marks calls as having no recording on the phone |
| `GET /recordings/:logId/link` | — | `{ path, expiresIn: 600 }`. The caller, or a member allowed to view others' calls |
| `GET /recordings/play/:token` | `Range` header supported | Streams the audio from S3 (200/206/416). No auth header needed; the token expires after 10 minutes |
| `GET /logs` | `page`, `limit` (≤100), `filter` (`today`/`yesterday`/`week`/`month`/`year`) or `startDate`/`endDate`, `direction`, `connected=true\|false`, `phone`, `recorded=true\|false`, `adminId?` | Own calls. Another member's (`adminId`) needs `workerLead:performance` or `admin:view`. Populates `lead` and `contact` |
| `GET /logs/lead/:leadId` | same paging/filters | Calls with one lead. All callers' calls with `workerLead:view`, otherwise only your own |
| `GET /stats` | `filter` or `startDate`/`endDate`, `adminId?` | `{ totalCalls, outgoing, incoming, missed, connected, notConnectedOutgoing, talkTimeSeconds, longestCallSeconds, uniqueLeads, uniqueNumbers, recorded, recordingMissing, avgConnectedCallSeconds, firstCallAt, lastCallAt, range }` |

Date filters are IST calendar days: `today` runs from 00:00 IST to now, and `week` and `month` cover the last 7 and 30 days including today.

## Files

- `src/routes/callTrackingRoutes.js` (mounted in `src/server.js`)
- `src/controllers/callTrackingController.js`
- `src/services/callTrackingService.js`
- `src/middleware/recordingUpload.js` (multer-s3)
- the two models above
