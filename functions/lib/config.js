"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FIRESTORE_DATABASE_ID = exports.BOOTSTRAP_ADMIN_EMAIL = exports.APP_URL = exports.ADMIN_NOTIFY_EMAIL = exports.SUPPORT_EMAIL = exports.REPLY_TO = exports.EMAIL_FROM = exports.SMTP_SECRETS = exports.SMTP_PASS = exports.SMTP_USER = exports.SMTP_PORT = exports.SMTP_HOST = void 0;
exports.getAppBaseUrl = getAppBaseUrl;
exports.getSupportEmail = getSupportEmail;
exports.getAdminEmails = getAdminEmails;
const params_1 = require("firebase-functions/params");
// SMTP credentials stored strictly in Google Cloud Secret Manager (never hardcoded).
exports.SMTP_HOST = (0, params_1.defineSecret)('SMTP_HOST');
exports.SMTP_PORT = (0, params_1.defineSecret)('SMTP_PORT');
exports.SMTP_USER = (0, params_1.defineSecret)('SMTP_USER');
exports.SMTP_PASS = (0, params_1.defineSecret)('SMTP_PASS');
exports.SMTP_SECRETS = [exports.SMTP_HOST, exports.SMTP_PORT, exports.SMTP_USER, exports.SMTP_PASS];
// Non-secret runtime configuration parameters (set via functions/.env or deploy prompts).
exports.EMAIL_FROM = (0, params_1.defineString)('EMAIL_FROM', {
    default: 'ApnaChit <no-reply@yourdomain.com>',
    description: 'Default From header for transactional emails.',
});
exports.REPLY_TO = (0, params_1.defineString)('REPLY_TO', {
    default: 'support@yourdomain.com',
    description: 'Reply-To header for transactional emails.',
});
exports.SUPPORT_EMAIL = (0, params_1.defineString)('SUPPORT_EMAIL', {
    default: 'support@yourdomain.com',
    description: 'Support email shown in the email footer.',
});
exports.ADMIN_NOTIFY_EMAIL = (0, params_1.defineString)('ADMIN_NOTIFY_EMAIL', {
    default: 'kothapalliyashwanth2005@gmail.com',
    description: 'Admin inbox for new KYC, organizer application, and contact alerts.',
});
exports.APP_URL = (0, params_1.defineString)('APP_URL', {
    default: 'https://ais-pre-oywocncbqhzskxiotws4nd-624547596206.asia-northeast1.run.app',
    description: 'Base URL of the ApnaChit web application used for CTA links.',
});
exports.BOOTSTRAP_ADMIN_EMAIL = (0, params_1.defineString)('BOOTSTRAP_ADMIN_EMAIL', {
    default: '',
    description: 'Optional email of the bootstrap admin account to exclude from welcome emails.',
});
/**
 * Named Firestore database ID provisioned for ApnaChit (matches firebase-applet-config.json).
 * Must be a module-level string so 2nd gen Firestore triggers bind to the correct database.
 */
exports.FIRESTORE_DATABASE_ID = process.env.FIRESTORE_DATABASE_ID?.trim() ||
    'ai-studio-apnachit-658ff1ea-4340-4b00-9eee-b59ccb09b685';
function getAppBaseUrl() {
    const raw = exports.APP_URL.value().trim().replace(/\/+$/, '');
    try {
        const parsed = new URL(raw);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
            return raw;
        }
    }
    catch {
        // Fall through to safe fallback
    }
    return 'https://ais-pre-oywocncbqhzskxiotws4nd-624547596206.asia-northeast1.run.app';
}
function getSupportEmail() {
    const val = exports.SUPPORT_EMAIL.value().trim();
    if (val)
        return val;
    const reply = exports.REPLY_TO.value().trim();
    if (reply)
        return reply;
    return 'support@yourdomain.com';
}
function getAdminEmails() {
    const candidates = [
        exports.ADMIN_NOTIFY_EMAIL.value().trim(),
        exports.BOOTSTRAP_ADMIN_EMAIL.value().trim(),
        'kothapalliyashwanth2005@gmail.com',
        'yashkothapalli19@gmail.com',
    ].filter((email) => email.length >= 3 && email.includes('@'));
    return Array.from(new Set(candidates.map((e) => e.toLowerCase())));
}
//# sourceMappingURL=config.js.map