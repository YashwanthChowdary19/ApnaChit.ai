import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { SMTP_SECRETS } from '../config';
import { getDb } from '../db';
import { sendEmail, type EmailCategory } from '../email/send';
import type { EmailTemplateDataMap, EmailTemplateId } from '../email/templates';

const VALID_EVENT_KEY_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

const VALID_TEMPLATES: ReadonlySet<string> = new Set<EmailTemplateId>([
  'welcome',
  'kyc_submitted',
  'kyc_approved',
  'kyc_needs_more_info',
  'kyc_rejected',
  'organizer_request_received',
  'organizer_approved',
  'organizer_rejected',
  'admin_kyc_submitted',
  'admin_organizer_request',
  'admin_contact_message',
  'contact_acknowledgement',
  'join_request_approved',
  'join_request_rejected',
  'installment_received',
  'payment_due_reminder',
  'payout_recorded',
]);

/**
 * Admin-only callable function to retry sending a previously failed email log entry.
 * Verifies authentication, verified email claim, and active admin role in Firestore.
 */
export const resendFailedEmail = onCall(
  {
    secrets: SMTP_SECRETS,
  },
  async (request) => {
    if (!request.auth || request.auth.token.email_verified !== true) {
      throw new HttpsError(
        'unauthenticated',
        'You must be signed in with a verified account to perform this action.'
      );
    }

    const db = getDb();
    const callerSnap = await db.collection('users').doc(request.auth.uid).get();
    if (!callerSnap.exists) {
      throw new HttpsError('permission-denied', 'Admin privileges are required.');
    }

    const callerData = callerSnap.data() ?? {};
    if (callerData.role !== 'admin' || callerData.disabled === true) {
      throw new HttpsError(
        'permission-denied',
        'Only active administrators can resend failed emails.'
      );
    }

    const rawEventKey = (request.data as { eventKey?: unknown } | null)?.eventKey;
    if (typeof rawEventKey !== 'string' || !VALID_EVENT_KEY_REGEX.test(rawEventKey)) {
      throw new HttpsError('invalid-argument', 'A valid email log ID (eventKey) is required.');
    }

    const logSnap = await db.collection('emailLogs').doc(rawEventKey).get();
    if (!logSnap.exists) {
      throw new HttpsError('not-found', 'The requested email log entry was not found.');
    }

    const logData = logSnap.data() ?? {};
    if (logData.status !== 'failed') {
      throw new HttpsError(
        'failed-precondition',
        'Only emails with status "failed" can be resent.'
      );
    }

    const templateId = logData.templateId;
    if (typeof templateId !== 'string' || !VALID_TEMPLATES.has(templateId)) {
      throw new HttpsError(
        'failed-precondition',
        'This email log entry does not have a supported template.'
      );
    }

    const to = typeof logData.to === 'string' ? logData.to.trim() : '';
    if (!to) {
      throw new HttpsError('failed-precondition', 'Recipient email address is missing.');
    }

    const payload =
      logData.payload && typeof logData.payload === 'object'
        ? (logData.payload as EmailTemplateDataMap[EmailTemplateId])
        : null;

    if (!payload) {
      throw new HttpsError(
        'failed-precondition',
        'Original email template data is unavailable for resending.'
      );
    }

    const category: EmailCategory =
      logData.category === 'optional' ? 'optional' : 'mandatory';

    const result = await sendEmail({
      eventKey: rawEventKey,
      to,
      subject: typeof logData.subject === 'string' ? logData.subject : undefined,
      templateId: templateId as EmailTemplateId,
      data: payload as never,
      userId: typeof logData.userId === 'string' ? logData.userId : null,
      category,
      forceResend: true,
    });

    if (result.status !== 'sent') {
      throw new HttpsError(
        'internal',
        result.error || result.reason || 'Failed to resend email.'
      );
    }

    return {
      ok: true,
      eventKey: rawEventKey,
      status: result.status,
    };
  }
);
