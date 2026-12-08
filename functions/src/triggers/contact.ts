import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import {
  ADMIN_NOTIFY_EMAIL,
  FIRESTORE_DATABASE_ID,
  SMTP_SECRETS,
} from '../config';
import { extractFirstName } from '../email/format';
import { sendEmail } from '../email/send';

/**
 * Fires when a contact enquiry is created at contactMessages/{messageId}.
 * Sends an acknowledgement email to the sender and an alert to ADMIN_NOTIFY_EMAIL.
 */
export const onContactMessageCreated = onDocumentCreated(
  {
    document: 'contactMessages/{messageId}',
    database: FIRESTORE_DATABASE_ID,
    secrets: SMTP_SECRETS,
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const messageId = event.params.messageId;
    const data = snap.data() ?? {};

    const name = typeof data.name === 'string' ? data.name.trim() : 'Visitor';
    const email = typeof data.email === 'string' ? data.email.trim() : '';
    const subject =
      typeof data.subject === 'string' && data.subject.trim()
        ? data.subject.trim()
        : 'General enquiry';
    const message = typeof data.message === 'string' ? data.message.trim() : '';
    const userId = typeof data.userId === 'string' ? data.userId : null;
    const firstName = extractFirstName(name, email);

    if (email) {
      await sendEmail({
        eventKey: `contact_ack_${messageId}`,
        to: email,
        templateId: 'contact_acknowledgement',
        userId,
        category: 'mandatory',
        data: {
          firstName,
          subject,
          message,
        },
      });
    }

    const adminEmail = ADMIN_NOTIFY_EMAIL.value().trim();
    if (adminEmail) {
      await sendEmail({
        eventKey: `admin_contact_${messageId}`,
        to: adminEmail,
        templateId: 'admin_contact_message',
        userId: null,
        category: 'mandatory',
        data: {
          senderName: name,
          senderEmail: email,
          subject,
          message,
        },
      });
    }
  }
);
