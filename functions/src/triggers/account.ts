import * as logger from 'firebase-functions/logger';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  FIRESTORE_DATABASE_ID,
  SMTP_SECRETS,
} from '../config';
import { extractFirstName } from '../email/format';
import { sendEmail } from '../email/send';

/**
 * Sends the welcome email when a new user profile is created in users/{uid}.
 * Skips the bootstrap admin and any user created with role === "admin" or disabled === true.
 */
export const onUserCreated = onDocumentCreated(
  {
    document: 'users/{uid}',
    database: FIRESTORE_DATABASE_ID,
    secrets: SMTP_SECRETS,
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const uid = event.params.uid;
    const data = snap.data() ?? {};

    const email = typeof data.email === 'string' ? data.email.trim() : '';
    const role = typeof data.role === 'string' ? data.role : 'member';
    const disabled = data.disabled === true;
    const bootstrapAdminEmail = BOOTSTRAP_ADMIN_EMAIL.value().trim().toLowerCase();

    if (!email || disabled || role === 'admin') {
      logger.info('Skipping welcome email for admin, disabled, or email-less user', {
        uid,
        role,
        disabled,
      });
      return;
    }

    if (bootstrapAdminEmail && email.toLowerCase() === bootstrapAdminEmail) {
      logger.info('Skipping welcome email for bootstrap admin account', { uid });
      return;
    }

    const firstName = extractFirstName(
      typeof data.displayName === 'string' ? data.displayName : null,
      email
    );

    await sendEmail({
      eventKey: `welcome_${uid}`,
      to: email,
      templateId: 'welcome',
      userId: uid,
      category: 'mandatory',
      data: {
        firstName,
      },
    });
  }
);
