import {
  onDocumentCreated,
  onDocumentUpdated,
} from 'firebase-functions/v2/firestore';
import {
  ADMIN_NOTIFY_EMAIL,
  FIRESTORE_DATABASE_ID,
  SMTP_SECRETS,
} from '../config';
import { getDb } from '../db';
import {
  extractFirstName,
  formatKycDocumentNames,
  maskLast4,
  timestampToKey,
} from '../email/format';
import { sendEmail } from '../email/send';

async function resolveApplicantContact(
  uid: string,
  kycData: Record<string, unknown>
): Promise<{ email: string; fullName: string; role: string }> {
  let email = typeof kycData.email === 'string' ? kycData.email.trim() : '';
  let fullName = typeof kycData.fullName === 'string' ? kycData.fullName.trim() : '';
  let role = 'member';

  try {
    const userSnap = await getDb().collection('users').doc(uid).get();
    if (userSnap.exists) {
      const userData = userSnap.data() ?? {};
      if (!email && typeof userData.email === 'string') {
        email = userData.email.trim();
      }
      if (!fullName && typeof userData.displayName === 'string') {
        fullName = userData.displayName.trim();
      }
      if (typeof userData.role === 'string') {
        role = userData.role;
      }
    }
  } catch {
    // Best-effort lookup; proceed with kycData fields
  }

  return { email, fullName, role };
}

async function sendKycSubmittedNotifications(params: {
  uid: string;
  kycData: Record<string, unknown>;
  isResubmission: boolean;
}): Promise<void> {
  const { uid, kycData, isResubmission } = params;
  const { email, fullName } = await resolveApplicantContact(uid, kycData);
  const applyingAs: 'member' | 'organizer' =
    kycData.applyingAs === 'organizer' ? 'organizer' : 'member';
  const versionKey = timestampToKey(kycData.updatedAt ?? kycData.submittedAt);

  // Only masked last 4 digits and human-readable document names (never full Aadhaar/PAN/doc links)
  const maskedAadhaarLast4 = maskLast4(
    typeof kycData.aadhaarNumber === 'string' ? kycData.aadhaarNumber : null
  );
  const documentNames = formatKycDocumentNames(kycData.uploadedDocuments);
  const firstName = extractFirstName(fullName, email);

  if (email) {
    await sendEmail({
      eventKey: `kyc_submitted_${uid}_${versionKey}`,
      to: email,
      templateId: 'kyc_submitted',
      userId: uid,
      category: 'mandatory',
      data: {
        firstName,
        applyingAs,
        maskedAadhaarLast4,
        documentNames,
      },
    });
  }

  const adminEmail = ADMIN_NOTIFY_EMAIL.value().trim();
  if (adminEmail) {
    await sendEmail({
      eventKey: `admin_kyc_submitted_${uid}_${versionKey}`,
      to: adminEmail,
      templateId: 'admin_kyc_submitted',
      userId: null,
      category: 'mandatory',
      data: {
        applicantName: fullName || firstName,
        applicantEmail: email,
        applyingAs,
        isResubmission,
      },
    });
  }
}

/**
 * Fires when a user submits their initial KYC application in kycSubmissions/{uid}.
 */
export const onKycCreated = onDocumentCreated(
  {
    document: 'kycSubmissions/{uid}',
    database: FIRESTORE_DATABASE_ID,
    secrets: SMTP_SECRETS,
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const uid = event.params.uid;
    const data = snap.data() ?? {};
    if (data.status !== 'pending') return;

    await sendKycSubmittedNotifications({
      uid,
      kycData: data,
      isResubmission: false,
    });
  }
);

/**
 * Fires on kycSubmissions/{uid} status transitions:
 * - -> pending (resubmission)
 * - -> approved
 * - -> needs_more_info
 * - -> rejected
 */
export const onKycUpdated = onDocumentUpdated(
  {
    document: 'kycSubmissions/{uid}',
    database: FIRESTORE_DATABASE_ID,
    secrets: SMTP_SECRETS,
  },
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after) return;

    const prevStatus = typeof before.status === 'string' ? before.status : '';
    const nextStatus = typeof after.status === 'string' ? after.status : '';

    // Only fire on a real status transition
    if (!nextStatus || prevStatus === nextStatus) {
      return;
    }

    const uid = event.params.uid;

    if (nextStatus === 'pending') {
      await sendKycSubmittedNotifications({
        uid,
        kycData: after,
        isResubmission: true,
      });
      return;
    }

    const { email, fullName, role } = await resolveApplicantContact(uid, after);
    if (!email) return;

    const firstName = extractFirstName(fullName, email);
    const reviewedKey = timestampToKey(after.reviewedAt ?? after.updatedAt);
    const applyingAs: 'member' | 'organizer' =
      after.applyingAs === 'organizer' ? 'organizer' : 'member';
    const adminNote =
      typeof after.adminMessage === 'string' && after.adminMessage.trim()
        ? after.adminMessage.trim()
        : typeof after.adminNote === 'string'
          ? after.adminNote.trim()
          : '';

    if (nextStatus === 'approved') {
      await sendEmail({
        eventKey: `kyc_approved_${uid}_${reviewedKey}`,
        to: email,
        templateId: 'kyc_approved',
        userId: uid,
        category: 'mandatory',
        data: {
          firstName,
          applyingAs,
          isOrganizerRole: role === 'organizer',
        },
      });
      return;
    }

    if (nextStatus === 'needs_more_info') {
      const requestedDocumentNames = formatKycDocumentNames(after.requestedDocuments);
      await sendEmail({
        eventKey: `kyc_needs_more_info_${uid}_${reviewedKey}`,
        to: email,
        templateId: 'kyc_needs_more_info',
        userId: uid,
        category: 'mandatory',
        data: {
          firstName,
          requestedDocumentNames,
          adminNote,
        },
      });
      return;
    }

    if (nextStatus === 'rejected') {
      await sendEmail({
        eventKey: `kyc_rejected_${uid}_${reviewedKey}`,
        to: email,
        templateId: 'kyc_rejected',
        userId: uid,
        category: 'mandatory',
        data: {
          firstName,
          adminNote,
        },
      });
    }
  }
);
