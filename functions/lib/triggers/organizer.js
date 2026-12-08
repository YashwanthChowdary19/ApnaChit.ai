"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.onOrganizerRequestUpdated = exports.onOrganizerRequestCreated = void 0;
const firestore_1 = require("firebase-functions/v2/firestore");
const config_1 = require("../config");
const format_1 = require("../email/format");
const send_1 = require("../email/send");
async function sendOrganizerReceivedNotifications(uid, data) {
    const email = typeof data.email === 'string' ? data.email.trim() : '';
    const name = typeof data.name === 'string' ? data.name.trim() : '';
    const businessName = typeof data.businessName === 'string' ? data.businessName.trim() : '';
    const registrationNumber = typeof data.registrationNumber === 'string'
        ? data.registrationNumber.trim()
        : '';
    const firstName = (0, format_1.extractFirstName)(name, email);
    const versionKey = (0, format_1.timestampToKey)(data.createdAt);
    if (email) {
        await (0, send_1.sendEmail)({
            eventKey: `organizer_received_${uid}_${versionKey}`,
            to: email,
            templateId: 'organizer_request_received',
            userId: uid,
            category: 'mandatory',
            data: {
                firstName,
                businessName,
                registrationNumber,
            },
        });
    }
    const adminEmail = config_1.ADMIN_NOTIFY_EMAIL.value().trim();
    if (adminEmail) {
        await (0, send_1.sendEmail)({
            eventKey: `admin_organizer_request_${uid}_${versionKey}`,
            to: adminEmail,
            templateId: 'admin_organizer_request',
            userId: null,
            category: 'mandatory',
            data: {
                applicantName: name || firstName,
                applicantEmail: email,
                businessName,
                registrationNumber,
            },
        });
    }
}
/**
 * Fires when a member submits a new organizer application at organizerRequests/{uid}.
 */
exports.onOrganizerRequestCreated = (0, firestore_1.onDocumentCreated)({
    document: 'organizerRequests/{uid}',
    database: config_1.FIRESTORE_DATABASE_ID,
    secrets: config_1.SMTP_SECRETS,
}, async (event) => {
    const snap = event.data;
    if (!snap)
        return;
    const uid = event.params.uid;
    const data = snap.data() ?? {};
    await sendOrganizerReceivedNotifications(uid, data);
});
/**
 * Fires on organizerRequests/{uid} status transitions:
 * - -> pending (resubmission after prior rejection)
 * - -> approved
 * - -> rejected
 */
exports.onOrganizerRequestUpdated = (0, firestore_1.onDocumentUpdated)({
    document: 'organizerRequests/{uid}',
    database: config_1.FIRESTORE_DATABASE_ID,
    secrets: config_1.SMTP_SECRETS,
}, async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after)
        return;
    const prevStatus = typeof before.status === 'string' ? before.status : '';
    const nextStatus = typeof after.status === 'string' ? after.status : '';
    if (!nextStatus || prevStatus === nextStatus) {
        return;
    }
    const uid = event.params.uid;
    if (nextStatus === 'pending') {
        await sendOrganizerReceivedNotifications(uid, after);
        return;
    }
    const email = typeof after.email === 'string' ? after.email.trim() : '';
    if (!email)
        return;
    const name = typeof after.name === 'string' ? after.name.trim() : '';
    const businessName = typeof after.businessName === 'string' ? after.businessName.trim() : '';
    const firstName = (0, format_1.extractFirstName)(name, email);
    const createdKey = (0, format_1.timestampToKey)(after.createdAt);
    if (nextStatus === 'approved') {
        await (0, send_1.sendEmail)({
            eventKey: `organizer_approved_${uid}_${createdKey}`,
            to: email,
            templateId: 'organizer_approved',
            userId: uid,
            category: 'mandatory',
            data: {
                firstName,
                businessName,
            },
        });
        return;
    }
    if (nextStatus === 'rejected') {
        const reason = typeof after.adminNote === 'string' && after.adminNote.trim()
            ? after.adminNote.trim()
            : typeof after.reason === 'string'
                ? after.reason.trim()
                : '';
        await (0, send_1.sendEmail)({
            eventKey: `organizer_rejected_${uid}_${createdKey}`,
            to: email,
            templateId: 'organizer_rejected',
            userId: uid,
            category: 'mandatory',
            data: {
                firstName,
                businessName,
                reason,
            },
        });
    }
});
//# sourceMappingURL=organizer.js.map