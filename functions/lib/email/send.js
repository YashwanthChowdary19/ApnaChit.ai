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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendEmail = sendEmail;
const firestore_1 = require("firebase-admin/firestore");
const logger = __importStar(require("firebase-functions/logger"));
const nodemailer_1 = __importDefault(require("nodemailer"));
const config_1 = require("../config");
const db_1 = require("../db");
const format_1 = require("./format");
const templates_1 = require("./templates");
const MAX_ATTEMPTS = 3;
const BASE_BACKOFF_MS = 500;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
function createSmtpTransport() {
    const host = config_1.SMTP_HOST.value().trim();
    const portRaw = config_1.SMTP_PORT.value().trim();
    const user = config_1.SMTP_USER.value().trim();
    const pass = config_1.SMTP_PASS.value();
    if (!host || !user || !pass) {
        throw new Error('SMTP secrets are not fully configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS.');
    }
    const port = Number(portRaw) || 587;
    const secure = port === 465;
    return nodemailer_1.default.createTransport({
        host,
        port,
        secure,
        auth: {
            user,
            pass,
        },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
    });
}
/**
 * Checks whether a user is eligible to receive an email and reads their preferredLanguage:
 * - Never email users with disabled === true.
 * - Optional emails (receipts & reminders) also respect emailNotifications !== false.
 * - Reads users/{uid}.preferredLanguage (defaults to 'en').
 */
async function checkRecipientEligibility(userId, category) {
    if (!userId) {
        return { allowed: true, preferredLanguage: 'en' };
    }
    const db = (0, db_1.getDb)();
    const userSnap = await db.collection('users').doc(userId).get();
    if (!userSnap.exists) {
        return { allowed: true, preferredLanguage: 'en' };
    }
    const userData = userSnap.data() ?? {};
    const preferredLanguage = typeof userData.preferredLanguage === 'string' &&
        userData.preferredLanguage.trim().length > 0
        ? userData.preferredLanguage.trim().toLowerCase()
        : 'en';
    if (userData.disabled === true) {
        return {
            allowed: false,
            reason: 'User account is disabled',
            preferredLanguage,
        };
    }
    if (category === 'optional' && userData.emailNotifications === false) {
        return {
            allowed: false,
            reason: 'User opted out of optional email notifications',
            preferredLanguage,
        };
    }
    return { allowed: true, preferredLanguage };
}
/**
 * Reusable idempotent transactional email sender with 3 retry attempts,
 * exponential backoff, Firestore logging to emailLogs/{eventKey}, and non-blocking error handling.
 */
async function sendEmail(input) {
    const eventKey = (0, format_1.sanitizeEventKey)(input.eventKey);
    const to = (input.to ?? '').trim();
    const category = input.category ?? 'mandatory';
    if (!to || !EMAIL_REGEX.test(to)) {
        logger.warn('Skipping email: invalid recipient address', {
            eventKey,
            templateId: input.templateId,
        });
        return { eventKey, status: 'skipped', reason: 'Invalid recipient email address' };
    }
    try {
        // Respect disabled users, optional notification preferences, and preferredLanguage
        const eligibility = await checkRecipientEligibility(input.userId, category);
        if (!eligibility.allowed) {
            logger.info('Skipping email due to user preference or account status', {
                eventKey,
                templateId: input.templateId,
                userId: input.userId,
                reason: eligibility.reason,
            });
            return { eventKey, status: 'skipped', reason: eligibility.reason };
        }
        const preferredLanguage = input.preferredLanguage?.trim().toLowerCase() || eligibility.preferredLanguage;
        const { resolvedKey: resolvedTemplateKey, language: templateLanguage } = (0, templates_1.resolveEmailTemplateKey)(input.templateId, preferredLanguage);
        const rendered = (0, templates_1.renderEmailTemplate)(input.templateId, input.data, input.subject, preferredLanguage);
        const db = (0, db_1.getDb)();
        const logRef = db.collection('emailLogs').doc(eventKey);
        // Atomic idempotency check & reservation
        const reservation = await db.runTransaction(async (tx) => {
            const existingSnap = await tx.get(logRef);
            if (existingSnap.exists) {
                const existing = existingSnap.data() ?? {};
                if (existing.status === 'sent' && !input.forceResend) {
                    return { shouldSend: false, reason: 'Already sent' };
                }
                tx.update(logRef, {
                    to,
                    subject: rendered.subject,
                    templateId: input.templateId,
                    preferredLanguage,
                    resolvedTemplateKey,
                    templateLanguage,
                    userId: input.userId ?? null,
                    category,
                    payload: input.data,
                    status: 'pending',
                    error: '',
                    updatedAt: firestore_1.FieldValue.serverTimestamp(),
                });
                return { shouldSend: true };
            }
            tx.set(logRef, {
                to,
                subject: rendered.subject,
                templateId: input.templateId,
                preferredLanguage,
                resolvedTemplateKey,
                templateLanguage,
                userId: input.userId ?? null,
                category,
                payload: input.data,
                status: 'pending',
                error: '',
                attempts: 0,
                createdAt: firestore_1.FieldValue.serverTimestamp(),
                sentAt: null,
            });
            return { shouldSend: true };
        });
        if (!reservation.shouldSend) {
            logger.info('Skipping duplicate email event', {
                eventKey,
                templateId: input.templateId,
            });
            return { eventKey, status: 'skipped', reason: reservation.reason };
        }
        const from = config_1.EMAIL_FROM.value().trim() || 'ApnaChit <no-reply@yourdomain.com>';
        const replyTo = config_1.REPLY_TO.value().trim() || undefined;
        let lastError = 'Unknown email delivery error';
        let attempt = 0;
        for (attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
            try {
                const transporter = createSmtpTransport();
                await transporter.sendMail({
                    from,
                    replyTo,
                    to,
                    subject: rendered.subject,
                    html: rendered.html,
                    text: rendered.text,
                });
                await logRef.update({
                    status: 'sent',
                    error: '',
                    attempts: attempt,
                    sentAt: firestore_1.FieldValue.serverTimestamp(),
                });
                logger.info('Transactional email sent', {
                    eventKey,
                    templateId: input.templateId,
                    attempts: attempt,
                });
                return { eventKey, status: 'sent' };
            }
            catch (err) {
                lastError =
                    err instanceof Error
                        ? err.message.slice(0, 500)
                        : String(err).slice(0, 500);
                logger.warn(`Email delivery attempt ${attempt}/${MAX_ATTEMPTS} failed`, {
                    eventKey,
                    templateId: input.templateId,
                    error: lastError,
                });
                if (attempt < MAX_ATTEMPTS) {
                    const backoffMs = BASE_BACKOFF_MS * Math.pow(3, attempt - 1);
                    await sleep(backoffMs);
                }
            }
        }
        await logRef.update({
            status: 'failed',
            error: lastError,
            attempts: MAX_ATTEMPTS,
            sentAt: null,
        });
        logger.error('Transactional email failed after retries', {
            eventKey,
            templateId: input.templateId,
            error: lastError,
        });
        return { eventKey, status: 'failed', error: lastError };
    }
    catch (err) {
        const message = err instanceof Error ? err.message.slice(0, 500) : String(err).slice(0, 500);
        logger.error('Unexpected error in sendEmail (non-blocking)', {
            eventKey,
            templateId: input.templateId,
            error: message,
        });
        return { eventKey, status: 'failed', error: message };
    }
}
//# sourceMappingURL=send.js.map