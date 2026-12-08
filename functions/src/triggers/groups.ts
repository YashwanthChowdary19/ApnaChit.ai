import {
  onDocumentCreated,
  onDocumentUpdated,
} from 'firebase-functions/v2/firestore';
import { FIRESTORE_DATABASE_ID, SMTP_SECRETS } from '../config';
import { getDb } from '../db';
import { extractFirstName, formatIndianDate } from '../email/format';
import { sendEmail } from '../email/send';

async function fetchUserEmailAndName(
  uid: string
): Promise<{ email: string; displayName: string } | null> {
  if (!uid) return null;
  try {
    const snap = await getDb().collection('users').doc(uid).get();
    if (!snap.exists) return null;
    const data = snap.data() ?? {};
    const email = typeof data.email === 'string' ? data.email.trim() : '';
    const displayName =
      typeof data.displayName === 'string' ? data.displayName.trim() : '';
    if (!email) return null;
    return { email, displayName };
  } catch {
    return null;
  }
}

async function fetchGroupName(groupId: string): Promise<string> {
  try {
    const snap = await getDb().collection('groups').doc(groupId).get();
    if (snap.exists) {
      const name = snap.data()?.name;
      if (typeof name === 'string' && name.trim()) {
        return name.trim();
      }
    }
  } catch {
    // Fall back to generic label
  }
  return 'your chit group';
}

/**
 * Fires when a member's join request status transitions to "active" (approved) or "rejected".
 */
export const onGroupMemberUpdated = onDocumentUpdated(
  {
    document: 'groups/{groupId}/members/{userId}',
    database: FIRESTORE_DATABASE_ID,
    secrets: SMTP_SECRETS,
  },
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after) return;

    const prevStatus = typeof before.status === 'string' ? before.status : '';
    const nextStatus = typeof after.status === 'string' ? after.status : '';
    if (!nextStatus || prevStatus === nextStatus) return;

    const { groupId, userId } = event.params;
    const userInfo = await fetchUserEmailAndName(userId);
    if (!userInfo) return;

    const groupName = await fetchGroupName(groupId);
    const firstName = extractFirstName(
      userInfo.displayName || (typeof after.name === 'string' ? after.name : ''),
      userInfo.email
    );

    if (nextStatus === 'active' && prevStatus === 'pending') {
      await sendEmail({
        eventKey: `join_approved_${groupId}_${userId}`,
        to: userInfo.email,
        templateId: 'join_request_approved',
        userId,
        category: 'mandatory',
        data: {
          firstName,
          groupName,
          groupId,
        },
      });
      return;
    }

    if (nextStatus === 'rejected') {
      await sendEmail({
        eventKey: `join_rejected_${groupId}_${userId}`,
        to: userInfo.email,
        templateId: 'join_request_rejected',
        userId,
        category: 'mandatory',
        data: {
          firstName,
          groupName,
        },
      });
    }
  }
);

async function sendInstallmentReceipt(params: {
  groupId: string;
  installmentId: string;
  data: Record<string, unknown>;
}): Promise<void> {
  const { groupId, installmentId, data } = params;
  const userId = typeof data.userId === 'string' ? data.userId.trim() : '';
  if (!userId) return;

  const userInfo = await fetchUserEmailAndName(userId);
  if (!userInfo) return;

  const groupName = await fetchGroupName(groupId);
  const firstName = extractFirstName(userInfo.displayName, userInfo.email);
  const month = Number(data.month) || 1;
  const amountPaid = Number(data.amountPaid) || Number(data.amountDue) || 0;
  const paidDateFormatted = formatIndianDate(
    (data.paidAt as Date | string | number | null | undefined) ?? new Date()
  );
  const paymentMode =
    typeof data.paymentMode === 'string' && data.paymentMode.trim()
      ? data.paymentMode.trim()
      : 'Recorded by organizer';

  await sendEmail({
    eventKey: `installment_paid_${groupId}_${installmentId}`,
    to: userInfo.email,
    templateId: 'installment_received',
    userId,
    // Receipts respect users/{uid}.emailNotifications
    category: 'optional',
    data: {
      firstName,
      groupName,
      month,
      amountPaid,
      paidDateFormatted,
      paymentMode,
    },
  });
}

/**
 * Sends a payment receipt when a new installment is created already marked as "paid".
 */
export const onInstallmentCreated = onDocumentCreated(
  {
    document: 'groups/{groupId}/installments/{installmentId}',
    database: FIRESTORE_DATABASE_ID,
    secrets: SMTP_SECRETS,
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const data = snap.data() ?? {};
    if (data.status !== 'paid') return;

    await sendInstallmentReceipt({
      groupId: event.params.groupId,
      installmentId: event.params.installmentId,
      data,
    });
  }
);

/**
 * Sends a payment receipt when an installment transitions into status "paid".
 */
export const onInstallmentUpdated = onDocumentUpdated(
  {
    document: 'groups/{groupId}/installments/{installmentId}',
    database: FIRESTORE_DATABASE_ID,
    secrets: SMTP_SECRETS,
  },
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after) return;

    if (before.status === 'paid' || after.status !== 'paid') {
      return;
    }

    await sendInstallmentReceipt({
      groupId: event.params.groupId,
      installmentId: event.params.installmentId,
      data: after,
    });
  }
);

async function sendPayoutEmail(params: {
  groupId: string;
  payoutId: string;
  stage: 'created' | 'paid';
  data: Record<string, unknown>;
}): Promise<void> {
  const { groupId, payoutId, stage, data } = params;
  const userId = typeof data.userId === 'string' ? data.userId.trim() : '';
  if (!userId) return;

  const userInfo = await fetchUserEmailAndName(userId);
  if (!userInfo) return;

  const groupName = await fetchGroupName(groupId);
  const firstName = extractFirstName(userInfo.displayName, userInfo.email);
  const month = Number(data.month) || 1;
  const amount = Number(data.amount) || 0;
  const status = typeof data.status === 'string' ? data.status : 'recorded';
  const paidDateFormatted =
    data.paidAt !== null && data.paidAt !== undefined
      ? formatIndianDate(data.paidAt as Date | string | number)
      : undefined;

  await sendEmail({
    eventKey: `payout_${stage}_${groupId}_${payoutId}`,
    to: userInfo.email,
    templateId: 'payout_recorded',
    userId,
    category: 'mandatory',
    data: {
      firstName,
      groupName,
      month,
      amount,
      status,
      paidDateFormatted,
    },
  });
}

/**
 * Fires when a new payout record is created under groups/{groupId}/payouts/{payoutId}.
 */
export const onPayoutCreated = onDocumentCreated(
  {
    document: 'groups/{groupId}/payouts/{payoutId}',
    database: FIRESTORE_DATABASE_ID,
    secrets: SMTP_SECRETS,
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const data = snap.data() ?? {};
    const stage = data.status === 'paid' ? 'paid' : 'created';
    await sendPayoutEmail({
      groupId: event.params.groupId,
      payoutId: event.params.payoutId,
      stage,
      data,
    });
  }
);

/**
 * Fires when an existing payout transitions to status "paid".
 */
export const onPayoutUpdated = onDocumentUpdated(
  {
    document: 'groups/{groupId}/payouts/{payoutId}',
    database: FIRESTORE_DATABASE_ID,
    secrets: SMTP_SECRETS,
  },
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after) return;

    if (before.status === 'paid' || after.status !== 'paid') {
      return;
    }

    await sendPayoutEmail({
      groupId: event.params.groupId,
      payoutId: event.params.payoutId,
      stage: 'paid',
      data: after,
    });
  }
);
