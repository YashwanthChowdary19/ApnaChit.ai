"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendPaymentDueReminders = exports.resendFailedEmail = exports.onPayoutUpdated = exports.onPayoutCreated = exports.onInstallmentUpdated = exports.onInstallmentCreated = exports.onGroupMemberUpdated = exports.onContactMessageCreated = exports.onOrganizerRequestUpdated = exports.onOrganizerRequestCreated = exports.onKycUpdated = exports.onKycCreated = exports.onUserCreated = void 0;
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
//# sourceMappingURL=index.js.map