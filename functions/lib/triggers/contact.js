"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.onContactMessageCreated = void 0;
const firestore_1 = require("firebase-functions/v2/firestore");
const config_1 = require("../config");
const format_1 = require("../email/format");
const send_1 = require("../email/send");
/**
 * Fires when a contact enquiry is created at contactMessages/{messageId}.
 * Sends an acknowledgement email to the sender and an alert to ADMIN_NOTIFY_EMAIL.
 */
exports.onContactMessageCreated = (0, firestore_1.onDocumentCreated)({
    document: 'contactMessages/{messageId}',
    database: config_1.FIRESTORE_DATABASE_ID,
    secrets: config_1.SMTP_SECRETS,
}, async (event) => {
    const snap = event.data;
    if (!snap)
        return;
    const messageId = event.params.messageId;
    const data = snap.data() ?? {};
    const name = typeof data.name === 'string' ? data.name.trim() : 'Visitor';
    const email = typeof data.email === 'string' ? data.email.trim() : '';
    const subject = typeof data.subject === 'string' && data.subject.trim()
        ? data.subject.trim()
        : 'General enquiry';
    const message = typeof data.message === 'string' ? data.message.trim() : '';
    const userId = typeof data.userId === 'string' ? data.userId : null;
    const firstName = (0, format_1.extractFirstName)(name, email);
    if (email) {
        await (0, send_1.sendEmail)({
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
    const adminEmail = config_1.ADMIN_NOTIFY_EMAIL.value().trim();
    if (adminEmail) {
        await (0, send_1.sendEmail)({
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
});
//# sourceMappingURL=contact.js.map