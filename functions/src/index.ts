import { setGlobalOptions } from 'firebase-functions/v2';

// Global defaults for 2nd gen Cloud Functions
setGlobalOptions({
  region: 'us-central1',
  maxInstances: 10,
});

// Account triggers
export { onUserCreated } from './triggers/account';

// KYC triggers (members & organizers + admin alerts)
export { onKycCreated, onKycUpdated } from './triggers/kyc';

// Organizer request triggers (applicant + admin alerts)
export {
  onOrganizerRequestCreated,
  onOrganizerRequestUpdated,
} from './triggers/organizer';

// Contact form triggers (acknowledgement + admin alerts)
export { onContactMessageCreated } from './triggers/contact';

// Chit group triggers (join approvals/rejections, installment receipts, payouts)
export {
  onGroupMemberUpdated,
  onInstallmentCreated,
  onInstallmentUpdated,
  onPayoutCreated,
  onPayoutUpdated,
} from './triggers/groups';

// Admin-only callable functions
export { resendFailedEmail } from './triggers/callable';

// Scheduled daily jobs
export { sendPaymentDueReminders } from './scheduled/reminders';

// Automated Auction & Lottery (Draw) system — 2nd gen Cloud Functions
export { placeBid, withdrawBid } from './draws/placeBid';
export {
  confirmAttendance,
  confirmDrawSettlement,
  extendDraw,
  getServerTime,
  joinWitnessList,
  postponeDraw,
  processScheduledDraws,
  runDrawNow,
  scheduleDraw,
  voidDraw,
} from './draws/scheduler';
