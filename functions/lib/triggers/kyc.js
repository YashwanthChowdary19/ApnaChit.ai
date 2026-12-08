"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.onKycUpdated = exports.onKycCreated = void 0;
const firestore_1 = require("firebase-functions/v2/firestore");
const config_1 = require("../config");
const db_1 = require("../db");
const format_1 = require("../email/format");
const send_1 = require("../email/send");
async function resolveApplicantContact(uid, kycData) {
    let email = typeof kycData.email === 'string' ? kycData.email.trim() : '';
    let fullName = typeof kycData.fullName === 'string' ? kycData.fullName.trim() : '';
    let role = 'member';
    try {
        const userSnap = await (0, db_1.getDb)().collection('users').doc(uid).get();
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
    }
    catch {
        // Best-effort lookup; proceed with kycData fields
    }
    return { email, fullName, role };
}
async function sendKycSubmittedNotifications(params) {
    const { uid, kycData, isResubmission } = params;
    const { email, fullName } = await resolveApplicantContact(uid, kycData);
    const applyingAs = kycData.applyingAs === 'organizer' ? 'organizer' : 'member';
    const versionKey = (0, format_1.timestampToKey)(kycData.updatedAt ?? kycData.submittedAt);
    // Only masked last 4 digits and human-readable document names (never full Aadhaar/PAN/doc links)
    const maskedAadhaarLast4 = (0, format_1.maskLast4)(typeof kycData.aadhaarNumber === 'string' ? kycData.aadhaarNumber : null);
    const documentNames = (0, format_1.formatKycDocumentNames)(kycData.uploadedDocuments);
    const firstName = (0, format_1.extractFirstName)(fullName, email);
    if (email) {
        await (0, send_1.sendEmail)({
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
    const adminEmail = config_1.ADMIN_NOTIFY_EMAIL.value().trim();
    if (adminEmail) {
        await (0, send_1.sendEmail)({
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
exports.onKycCreated = (0, firestore_1.onDocumentCreated)({
    document: 'kycSubmissions/{uid}',
    database: config_1.FIRESTORE_DATABASE_ID,
    secrets: config_1.SMTP_SECRETS,
}, async (event) => {
    const snap = event.data;
    if (!snap)
        return;
    const uid = event.params.uid;
    const data = snap.data() ?? {};
    if (data.status !== 'pending')
        return;
    await sendKycSubmittedNotifications({
        uid,
        kycData: data,
        isResubmission: false,
    });
});
/**
 * Fires on kycSubmissions/{uid} status transitions:
 * - -> pending (resubmission)
 * - -> approved
 * - -> needs_more_info
 * - -> rejected
 */
exports.onKycUpdated = (0, firestore_1.onDocumentUpdated)({
    document: 'kycSubmissions/{uid}',
    database: config_1.FIRESTORE_DATABASE_ID,
    secrets: config_1.SMTP_SECRETS,
}, async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after)
        return;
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
    if (!email)
        return;
    const firstName = (0, format_1.extractFirstName)(fullName, email);
    const reviewedKey = (0, format_1.timestampToKey)(after.reviewedAt ?? after.updatedAt);
    const applyingAs = after.applyingAs === 'organizer' ? 'organizer' : 'member';
    const adminNote = typeof after.adminMessage === 'string' && after.adminMessage.trim()
        ? after.adminMessage.trim()
        : typeof after.adminNote === 'string'
            ? after.adminNote.trim()
            : '';
    if (nextStatus === 'approved') {
        await (0, send_1.sendEmail)({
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
        const requestedDocumentNames = (0, format_1.formatKycDocumentNames)(after.requestedDocuments);
        await (0, send_1.sendEmail)({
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
        await (0, send_1.sendEmail)({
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
});
//# sourceMappingURL=kyc.js.map