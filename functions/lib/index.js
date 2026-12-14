"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.voidDraw = exports.scheduleDraw = exports.runDrawNow = exports.processScheduledDraws = exports.postponeDraw = exports.joinWitnessList = exports.getServerTime = exports.extendDraw = exports.confirmDrawSettlement = exports.confirmAttendance = exports.withdrawBid = exports.placeBid = exports.sendPaymentDueReminders = exports.resendFailedEmail = exports.onPayoutUpdated = exports.onPayoutCreated = exports.onInstallmentUpdated = exports.onInstallmentCreated = exports.onGroupMemberUpdated = exports.onContactMessageCreated = exports.onOrganizerRequestUpdated = exports.onOrganizerRequestCreated = exports.onKycUpdated = exports.onKycCreated = exports.onUserCreated = void 0;
const v2_1 = require("firebase-functions/v2");
// Global defaults for 2nd gen Cloud Functions
(0, v2_1.setGlobalOptions)({
    region: 'us-central1',
    maxInstances: 10,
});
// Account triggers
var account_1 = require("./triggers/account");
Object.defineProperty(exports, "onUserCreated", { enumerable: true, get: function () { return account_1.onUserCreated; } });
// KYC triggers (members & organizers + admin alerts)
var kyc_1 = require("./triggers/kyc");
Object.defineProperty(exports, "onKycCreated", { enumerable: true, get: function () { return kyc_1.onKycCreated; } });
Object.defineProperty(exports, "onKycUpdated", { enumerable: true, get: function () { return kyc_1.onKycUpdated; } });
// Organizer request triggers (applicant + admin alerts)
var organizer_1 = require("./triggers/organizer");
Object.defineProperty(exports, "onOrganizerRequestCreated", { enumerable: true, get: function () { return organizer_1.onOrganizerRequestCreated; } });
Object.defineProperty(exports, "onOrganizerRequestUpdated", { enumerable: true, get: function () { return organizer_1.onOrganizerRequestUpdated; } });
// Contact form triggers (acknowledgement + admin alerts)
var contact_1 = require("./triggers/contact");
Object.defineProperty(exports, "onContactMessageCreated", { enumerable: true, get: function () { return contact_1.onContactMessageCreated; } });
// Chit group triggers (join approvals/rejections, installment receipts, payouts)
var groups_1 = require("./triggers/groups");
Object.defineProperty(exports, "onGroupMemberUpdated", { enumerable: true, get: function () { return groups_1.onGroupMemberUpdated; } });
Object.defineProperty(exports, "onInstallmentCreated", { enumerable: true, get: function () { return groups_1.onInstallmentCreated; } });
Object.defineProperty(exports, "onInstallmentUpdated", { enumerable: true, get: function () { return groups_1.onInstallmentUpdated; } });
Object.defineProperty(exports, "onPayoutCreated", { enumerable: true, get: function () { return groups_1.onPayoutCreated; } });
Object.defineProperty(exports, "onPayoutUpdated", { enumerable: true, get: function () { return groups_1.onPayoutUpdated; } });
// Admin-only callable functions
var callable_1 = require("./triggers/callable");
Object.defineProperty(exports, "resendFailedEmail", { enumerable: true, get: function () { return callable_1.resendFailedEmail; } });
// Scheduled daily jobs
var reminders_1 = require("./scheduled/reminders");
Object.defineProperty(exports, "sendPaymentDueReminders", { enumerable: true, get: function () { return reminders_1.sendPaymentDueReminders; } });
// Automated Auction & Lottery (Draw) system — 2nd gen Cloud Functions
var placeBid_1 = require("./draws/placeBid");
Object.defineProperty(exports, "placeBid", { enumerable: true, get: function () { return placeBid_1.placeBid; } });
Object.defineProperty(exports, "withdrawBid", { enumerable: true, get: function () { return placeBid_1.withdrawBid; } });
var scheduler_1 = require("./draws/scheduler");
Object.defineProperty(exports, "confirmAttendance", { enumerable: true, get: function () { return scheduler_1.confirmAttendance; } });
Object.defineProperty(exports, "confirmDrawSettlement", { enumerable: true, get: function () { return scheduler_1.confirmDrawSettlement; } });
Object.defineProperty(exports, "extendDraw", { enumerable: true, get: function () { return scheduler_1.extendDraw; } });
Object.defineProperty(exports, "getServerTime", { enumerable: true, get: function () { return scheduler_1.getServerTime; } });
Object.defineProperty(exports, "joinWitnessList", { enumerable: true, get: function () { return scheduler_1.joinWitnessList; } });
Object.defineProperty(exports, "postponeDraw", { enumerable: true, get: function () { return scheduler_1.postponeDraw; } });
Object.defineProperty(exports, "processScheduledDraws", { enumerable: true, get: function () { return scheduler_1.processScheduledDraws; } });
Object.defineProperty(exports, "runDrawNow", { enumerable: true, get: function () { return scheduler_1.runDrawNow; } });
Object.defineProperty(exports, "scheduleDraw", { enumerable: true, get: function () { return scheduler_1.scheduleDraw; } });
Object.defineProperty(exports, "voidDraw", { enumerable: true, get: function () { return scheduler_1.voidDraw; } });
//# sourceMappingURL=index.js.map