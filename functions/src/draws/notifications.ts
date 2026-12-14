import { FieldValue } from 'firebase-admin/firestore';
import * as logger from 'firebase-functions/logger';
import { getAdminEmails } from '../config';
import { getDb } from '../db';
import { sendEmail, type EmailCategory } from '../email/send';
import type { EmailTemplateDataMap, EmailTemplateId } from '../email/templates';

export interface GroupRecipient {
  userId: string;
  email: string;
  displayName: string;
  preferredLanguage: string;
}

export function formatIstDateTime(date: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

/**
 * Loads active group member emails & names without touching any KYC, Aadhaar, PAN, or bank collections.
 */
export async function loadGroupMemberRecipients(groupId: string): Promise<GroupRecipient[]> {
  const db = getDb();
  const membersSnap = await db
    .collection('groups')
    .doc(groupId)
    .collection('members')
    .where('status', '==', 'active')
    .get();

  const recipients: GroupRecipient[] = [];
  for (const docSnap of membersSnap.docs) {
    const memberData = docSnap.data();
    const uid = typeof memberData.userId === 'string' ? memberData.userId : docSnap.id;
    const userSnap = await db.collection('users').doc(uid).get();
    if (!userSnap.exists) continue;
    const u = userSnap.data() ?? {};
    const email = typeof u.email === 'string' ? u.email.trim() : '';
    if (!email || u.disabled === true) continue;
    recipients.push({
      userId: uid,
      email,
      displayName:
        typeof u.displayName === 'string' && u.displayName.trim()
          ? u.displayName.trim()
          : typeof memberData.name === 'string'
            ? memberData.name
            : 'Member',
      preferredLanguage:
        typeof u.preferredLanguage === 'string' && u.preferredLanguage.trim()
          ? u.preferredLanguage.trim()
          : 'en',
    });
  }
  return recipients;
}

/**
 * Broadcasts a draw notification to all active group members using the existing idempotent sendEmail service.
 */
export async function notifyGroupMembers<T extends EmailTemplateId>(params: {
  groupId: string;
  eventPrefix: string;
  templateId: T;
  category: EmailCategory;
  buildData: (recipient: GroupRecipient) => EmailTemplateDataMap[T];
}): Promise<void> {
  try {
    const recipients = await loadGroupMemberRecipients(params.groupId);
    await Promise.all(
      recipients.map((recipient) =>
        sendEmail({
          eventKey: `${params.eventPrefix}_${recipient.userId}`,
          to: recipient.email,
          templateId: params.templateId,
          data: params.buildData(recipient),
          userId: recipient.userId,
          preferredLanguage: recipient.preferredLanguage,
          category: params.category,
        })
      )
    );
  } catch (err) {
    logger.warn('Failed broadcasting draw notification (non-blocking)', {
      groupId: params.groupId,
      templateId: params.templateId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Rate-limited outbid notification (at most 1 email per user per 60 seconds per draw).
 */
export async function notifyOutbidMember(params: {
  groupId: string;
  groupName: string;
  month: number;
  outbidUserId: string;
  newHighestDiscount: number;
}): Promise<void> {
  try {
    const db = getDb();
    const rateRef = db
      .collection('drawRateLimits')
      .doc(`outbid_${params.groupId}_${params.month}_${params.outbidUserId}`);

    const shouldNotify = await db.runTransaction(async (tx) => {
      const snap = await tx.get(rateRef);
      const nowMs = Date.now();
      if (snap.exists) {
        const lastMs = Number(snap.data()?.lastNotifiedAtMs ?? 0);
        if (nowMs - lastMs < 60_000) {
          return false;
        }
      }
      tx.set(rateRef, {
        lastNotifiedAtMs: nowMs,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return true;
    });

    if (!shouldNotify) return;

    const userSnap = await db.collection('users').doc(params.outbidUserId).get();
    if (!userSnap.exists) return;
    const u = userSnap.data() ?? {};
    const email = typeof u.email === 'string' ? u.email.trim() : '';
    if (!email || u.disabled === true) return;

    const bucket = Math.floor(Date.now() / 60_000);
    await sendEmail({
      eventKey: `outbid_${params.groupId}_${params.month}_${params.outbidUserId}_${bucket}`,
      to: email,
      templateId: 'outbid',
      data: {
        firstName: typeof u.displayName === 'string' ? u.displayName : 'Member',
        groupName: params.groupName,
        groupId: params.groupId,
        month: params.month,
        newHighestDiscount: params.newHighestDiscount,
      },
      userId: params.outbidUserId,
      preferredLanguage: typeof u.preferredLanguage === 'string' ? u.preferredLanguage : 'en',
      category: 'optional',
    });
  } catch (err) {
    logger.warn('Outbid notification error (non-blocking)', {
      groupId: params.groupId,
      outbidUserId: params.outbidUserId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Alerts platform administrators when a settlement balance check fails or a draw is stuck open > 15m.
 */
export async function notifyAdminsOfDrawIssue(params: {
  groupId: string;
  groupName: string;
  month: number;
  alertType: 'balance_check_failed' | 'stuck_draw';
  details: string;
}): Promise<void> {
  try {
    const adminEmails = getAdminEmails();
    await Promise.all(
      adminEmails.map((email, idx) =>
        sendEmail({
          eventKey: `admin_draw_alert_${params.alertType}_${params.groupId}_${params.month}_${idx}`,
          to: email,
          templateId: 'admin_draw_alert',
          data: {
            groupId: params.groupId,
            groupName: params.groupName,
            month: params.month,
            alertType: params.alertType,
            details: params.details,
          },
          userId: null,
          category: 'mandatory',
        })
      )
    );
  } catch (err) {
    logger.warn('Failed to send admin draw alert', {
      groupId: params.groupId,
      alertType: params.alertType,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
