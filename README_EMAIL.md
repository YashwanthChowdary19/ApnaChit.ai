# ApnaChit Transactional Email Setup & Deployment Guide

ApnaChit sends transactional emails strictly from **Firebase Cloud Functions (2nd gen, Node 20, TypeScript)** located in `/functions`. SMTP credentials never appear in frontend code or Git commits.

---

## Prerequisites

1. **Firebase CLI** (v13+):
   ```bash
   npm install -g firebase-tools
   firebase login
   ```
2. **Firebase Blaze Plan**: 2nd gen Cloud Functions, Cloud Secret Manager, and Cloud Scheduler (for daily 9:00 AM IST payment reminders) require the Firebase project (`strategic-shield-kv85f`) to be upgraded to a pay-as-you-go Blaze billing account in the Google Cloud / Firebase Console.
3. **Node.js 20** installed locally.
4. **An SMTP provider** (for example: Brevo, Resend SMTP, Postmark, Amazon SES, Mailgun, or Gmail with an App Password).

---

## 1. Install Function Dependencies

```bash
cd functions
npm install
npm run build
cd ..
```

---

## 2. Configure Non-Secret Environment Variables

Copy `functions/.env.example` to `functions/.env` and update the values for your domain:

```bash
cp functions/.env.example functions/.env
```

Edit `functions/.env`:

```dotenv
EMAIL_FROM="ApnaChit <no-reply@yourdomain.com>"
REPLY_TO="support@yourdomain.com"
SUPPORT_EMAIL="support@yourdomain.com"
ADMIN_NOTIFY_EMAIL="kothapalliyashwanth2005@gmail.com"
APP_URL="https://ais-pre-oywocncbqhzskxiotws4nd-624547596206.asia-northeast1.run.app"
FIRESTORE_DATABASE_ID="ai-studio-apnachit-658ff1ea-4340-4b00-9eee-b59ccb09b685"
BOOTSTRAP_ADMIN_EMAIL=""
```

- `FIRESTORE_DATABASE_ID` must match `firestoreDatabaseId` in `firebase-applet-config.json` so Firestore triggers and Admin SDK queries bind to the correct database.
- `BOOTSTRAP_ADMIN_EMAIL` (optional): set to your first admin's email address to guarantee they never receive the onboarding welcome email. Any user created with `role: "admin"` is already skipped automatically.
- Keep `functions/.env` out of version control if it contains environment-specific values, and **never** put SMTP passwords in it.

---

## 3. Set SMTP Credentials in Firebase Secret Manager

Run each command from the project root and paste the value when prompted:

```bash
firebase functions:secrets:set SMTP_HOST
firebase functions:secrets:set SMTP_PORT
firebase functions:secrets:set SMTP_USER
firebase functions:secrets:set SMTP_PASS
```

Common SMTP settings:
- **Port 587** (`STARTTLS`, recommended): `SMTP_PORT=587`
- **Port 465** (implicit TLS): `SMTP_PORT=465`
- **Gmail SMTP**: `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465` (or `587`), `SMTP_USER=your@gmail.com`, `SMTP_PASS=<16-character Google App Password>`

Verify stored secrets:

```bash
firebase functions:secrets:access SMTP_HOST
firebase functions:secrets:access SMTP_PORT
```

---

## 4. Deploy Security Rules & Cloud Functions

Deploy the updated Firestore rules (adding admin-only read access to `emailLogs` and owner updates to `users/{uid}.emailNotifications`) together with all 2nd gen Cloud Functions:

```bash
firebase deploy --only firestore:rules,functions
```

To deploy only functions after code updates:

```bash
firebase deploy --only functions
```

---

## 5. Deployed Functions Overview

| Function | Trigger | Purpose |
| :--- | :--- | :--- |
| `onUserCreated` | `users/{uid}` `onCreate` | Sends Welcome email (skips admins & disabled users) |
| `onKycCreated` | `kycSubmissions/{uid}` `onCreate` | Sends KYC received email + Admin new KYC alert |
| `onKycUpdated` | `kycSubmissions/{uid}` `onUpdate` | Sends KYC resubmitted, approved, needs more info, or rejected email on real status transitions |
| `onOrganizerRequestCreated` | `organizerRequests/{uid}` `onCreate` | Sends application received email + Admin organizer alert |
| `onOrganizerRequestUpdated` | `organizerRequests/{uid}` `onUpdate` | Sends organizer approved or rejected email on real status transitions |
| `onContactMessageCreated` | `contactMessages/{messageId}` `onCreate` | Sends acknowledgement to sender + Admin contact alert |
| `onGroupMemberUpdated` | `groups/{groupId}/members/{userId}` `onUpdate` | Sends join request approved or rejected email |
| `onInstallmentCreated` / `onInstallmentUpdated` | `groups/{groupId}/installments/{id}` | Sends INR payment receipt when marked `paid` (respects `emailNotifications`) |
| `onPayoutCreated` / `onPayoutUpdated` | `groups/{groupId}/payouts/{id}` | Sends payout recorded / paid congratulations email |
| `sendPaymentDueReminders` | Scheduled `0 9 * * *` (`Asia/Kolkata`) | Daily 9:00 AM IST check for installments due in <= 3 days (`due_soon`) or past due (`overdue`), sent once per stage (respects `emailNotifications`) |
| `resendFailedEmail` | HTTPS Callable (`onCall`) | Admin-only retry for failed `emailLogs` entries from `/admin/emails` |

---

## 6. Monitoring & Troubleshooting

- **View live logs in the app**: Sign in as an admin and open `/admin/emails` to inspect delivery status, filter by `sent` / `failed` / `pending`, view error details, and click **Resend** on failed messages.
- **View Cloud Functions logs via CLI**:
  ```bash
  firebase functions:log --only onKycUpdated,sendPaymentDueReminders,resendFailedEmail
  ```
- **Idempotency**: Every email reserves `emailLogs/{eventKey}` inside a Firestore transaction before sending. Once marked `status: "sent"`, duplicate triggers skip automatically.
- **Privacy & Compliance**: Emails never include full Aadhaar numbers, PAN numbers, bank account numbers, or private document links.
