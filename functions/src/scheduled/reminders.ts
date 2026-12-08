import { Timestamp } from 'firebase-admin/firestore';
import * as logger from 'firebase-functions/logger';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { SMTP_SECRETS } from '../config';
import { getDb } from '../db';
import { extractFirstName, formatIndianDate } from '../email/format';
import { sendEmail } from '../email/send';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Returns the midnight-IST day index for a Date so day differences are timezone-accurate in Asia/Kolkata.
 */
function toIstDayNumber(date: Date): number {
  return Math.floor((date.getTime() + IST_OFFSET_MS) / MS_PER_DAY);
}

/**
 * Resolves the due date for an installment:
 * 1) Uses an explicit dueDate field (Timestamp or YYYY-MM-DD/ISO string) if present.
 * 2) Otherwise calculates startDate + (month - 1) calendar months.
 */
function resolveDueDate(
  installmentData: Record<string, unknown>,
  groupStartDate: string
): Date | null {
  const rawDue = installmentData.dueDate;
  if (rawDue instanceof Timestamp) {
    return rawDue.toDate();
  }
  if (typeof rawDue === 'string' && rawDue.trim()) {
    const normalized = /^\d{4}-\d{2}-\d{2}$/.test(rawDue.trim())
      ? `${rawDue.trim()}T00:00:00+05:30`
      : rawDue.trim();
    const parsed = new Date(normalized);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }

  const trimmedStart = groupStartDate.trim();
  if (!trimmedStart) return null;

  const startNormalized = /^\d{4}-\d{2}-\d{2}$/.test(trimmedStart)
    ? `${trimmedStart}T00:00:00+05:30`
    : trimmedStart;
  const startDate = new Date(startNormalized);
  if (Number.isNaN(startDate.getTime())) return null;

  const monthNum = Math.max(1, Number(installmentData.month) || 1);
  const due = new Date(startDate.getTime());
  due.setUTCMonth(due.getUTCMonth() + (monthNum - 1));
  return due;
}

/**
 * Runs daily at 9:00 AM Asia/Kolkata.
 * Emails members with unpaid installments due in <= 3 days ("due_soon") or past due ("overdue").
 * Idempotency via emailLogs/reminder_{groupId}_{installmentId}_{stage} guarantees each stage fires only once.
 */
export const sendPaymentDueReminders = onSchedule(
  {
    schedule: '0 9 * * *',
    timeZone: 'Asia/Kolkata',
    secrets: SMTP_SECRETS,
  },
  async () => {
    const db = getDb();
    const todayIstDay = toIstDayNumber(new Date());

    const groupsSnap = await db
      .collection('groups')
      .where('status', 'in', ['open', 'running'])
      .get();

    if (groupsSnap.empty) {
      logger.info('Payment due reminder check: no open or running groups found.');
      return;
    }

    // Cache user records per run to minimize Firestore reads
    const userCache = new Map<
      string,
      { email: string; displayName: string; disabled: boolean; emailNotifications: boolean } | null
    >();

    async function getUserInfo(userId: string) {
      if (userCache.has(userId)) {
        return userCache.get(userId) ?? null;
      }
      const snap = await db.collection('users').doc(userId).get();
      if (!snap.exists) {
        userCache.set(userId, null);
        return null;
      }
      const d = snap.data() ?? {};
      const info = {
        email: typeof d.email === 'string' ? d.email.trim() : '',
        displayName: typeof d.displayName === 'string' ? d.displayName.trim() : '',
        disabled: d.disabled === true,
        emailNotifications: d.emailNotifications !== false,
      };
      userCache.set(userId, info);
      return info;
    }

    let sentCount = 0;

    for (const groupDoc of groupsSnap.docs) {
      const groupData = groupDoc.data() ?? {};
      const groupId = groupDoc.id;
      const groupName =
        typeof groupData.name === 'string' && groupData.name.trim()
          ? groupData.name.trim()
          : 'Chit Group';
      const groupStartDate =
        typeof groupData.startDate === 'string' ? groupData.startDate : '';

      const installmentsSnap = await groupDoc.ref
        .collection('installments')
        .where('status', 'in', ['pending', 'partial', 'overdue'])
        .get();

      for (const instDoc of installmentsSnap.docs) {
        const instData = instDoc.data() ?? {};
        const userId = typeof instData.userId === 'string' ? instData.userId.trim() : '';
        if (!userId) continue;

        const dueDate = resolveDueDate(instData, groupStartDate);
        if (!dueDate && instData.status !== 'overdue') continue;

        const daysUntilDue = dueDate
          ? toIstDayNumber(dueDate) - todayIstDay
          : -1;

        let stage: 'due_soon' | 'overdue' | null = null;
        if (instData.status === 'overdue' || daysUntilDue < 0) {
          stage = 'overdue';
        } else if (daysUntilDue >= 0 && daysUntilDue <= 3) {
          stage = 'due_soon';
        }

        if (!stage) continue;

        const userInfo = await getUserInfo(userId);
        if (!userInfo || !userInfo.email || userInfo.disabled || !userInfo.emailNotifications) {
          continue;
        }

        const amountDue = Number(instData.amountDue) || 0;
        const amountPaid = Number(instData.amountPaid) || 0;
        const remainingDue = Math.max(0, amountDue - amountPaid) || amountDue;
        const month = Number(instData.month) || 1;
        const dueDateFormatted = dueDate ? formatIndianDate(dueDate) : 'Past due';

        const result = await sendEmail({
          eventKey: `reminder_${groupId}_${instDoc.id}_${stage}`,
          to: userInfo.email,
          templateId: 'payment_due_reminder',
          userId,
          // Payment reminders respect users/{uid}.emailNotifications
          category: 'optional',
          data: {
            firstName: extractFirstName(userInfo.displayName, userInfo.email),
            groupName,
            month,
            amountDue: remainingDue,
            dueDateFormatted,
            stage,
          },
        });

        if (result.status === 'sent') {
          sentCount += 1;
        }
      }
    }

    logger.info('Payment due reminder job completed', {
      groupsChecked: groupsSnap.size,
      remindersSent: sentCount,
    });
  }
);
