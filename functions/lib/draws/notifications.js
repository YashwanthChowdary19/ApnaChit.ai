"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.formatIstDateTime = formatIstDateTime;
exports.loadGroupMemberRecipients = loadGroupMemberRecipients;
exports.notifyGroupMembers = notifyGroupMembers;
exports.notifyOutbidMember = notifyOutbidMember;
exports.notifyAdminsOfDrawIssue = notifyAdminsOfDrawIssue;
const firestore_1 = require("firebase-admin/firestore");
const logger = __importStar(require("firebase-functions/logger"));
const config_1 = require("../config");
const db_1 = require("../db");
const send_1 = require("../email/send");
function formatIstDateTime(date) {
    return new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        dateStyle: 'medium',
        timeStyle: 'short',
    }).format(date);
}
/**
 * Loads active group member emails & names without touching any KYC, Aadhaar, PAN, or bank collections.
 */
async function loadGroupMemberRecipients(groupId) {
    const db = (0, db_1.getDb)();
    const membersSnap = await db
        .collection('groups')
        .doc(groupId)
        .collection('members')
        .where('status', '==', 'active')
        .get();
    const recipients = [];
    for (const docSnap of membersSnap.docs) {
        const memberData = docSnap.data();
        const uid = typeof memberData.userId === 'string' ? memberData.userId : docSnap.id;
        const userSnap = await db.collection('users').doc(uid).get();
        if (!userSnap.exists)
            continue;
        const u = userSnap.data() ?? {};
        const email = typeof u.email === 'string' ? u.email.trim() : '';
        if (!email || u.disabled === true)
            continue;
        recipients.push({
            userId: uid,
            email,
            displayName: typeof u.displayName === 'string' && u.displayName.trim()
                ? u.displayName.trim()
                : typeof memberData.name === 'string'
                    ? memberData.name
                    : 'Member',
            preferredLanguage: typeof u.preferredLanguage === 'string' && u.preferredLanguage.trim()
                ? u.preferredLanguage.trim()
                : 'en',
        });
    }
    return recipients;
}
/**
 * Broadcasts a draw notification to all active group members using the existing idempotent sendEmail service.
 */
async function notifyGroupMembers(params) {
    try {
        const recipients = await loadGroupMemberRecipients(params.groupId);
        await Promise.all(recipients.map((recipient) => (0, send_1.sendEmail)({
            eventKey: `${params.eventPrefix}_${recipient.userId}`,
            to: recipient.email,
            templateId: params.templateId,
            data: params.buildData(recipient),
            userId: recipient.userId,
            preferredLanguage: recipient.preferredLanguage,
            category: params.category,
        })));
    }
    catch (err) {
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
async function notifyOutbidMember(params) {
    try {
        const db = (0, db_1.getDb)();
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
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            });
            return true;
        });
        if (!shouldNotify)
            return;
        const userSnap = await db.collection('users').doc(params.outbidUserId).get();
        if (!userSnap.exists)
            return;
        const u = userSnap.data() ?? {};
        const email = typeof u.email === 'string' ? u.email.trim() : '';
        if (!email || u.disabled === true)
            return;
        const bucket = Math.floor(Date.now() / 60_000);
        await (0, send_1.sendEmail)({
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
    }
    catch (err) {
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
async function notifyAdminsOfDrawIssue(params) {
    try {
        const adminEmails = (0, config_1.getAdminEmails)();
        await Promise.all(adminEmails.map((email, idx) => (0, send_1.sendEmail)({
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
        })));
    }
    catch (err) {
        logger.warn('Failed to send admin draw alert', {
            groupId: params.groupId,
            alertType: params.alertType,
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
//# sourceMappingURL=notifications.js.map