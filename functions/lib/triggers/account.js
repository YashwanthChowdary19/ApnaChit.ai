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
exports.onUserCreated = void 0;
const logger = __importStar(require("firebase-functions/logger"));
const firestore_1 = require("firebase-functions/v2/firestore");
const config_1 = require("../config");
const format_1 = require("../email/format");
const send_1 = require("../email/send");
/**
 * Sends the welcome email when a new user profile is created in users/{uid}.
 * Skips the bootstrap admin and any user created with role === "admin" or disabled === true.
 */
exports.onUserCreated = (0, firestore_1.onDocumentCreated)({
    document: 'users/{uid}',
    database: config_1.FIRESTORE_DATABASE_ID,
    secrets: config_1.SMTP_SECRETS,
}, async (event) => {
    const snap = event.data;
    if (!snap)
        return;
    const uid = event.params.uid;
    const data = snap.data() ?? {};
    const email = typeof data.email === 'string' ? data.email.trim() : '';
    const role = typeof data.role === 'string' ? data.role : 'member';
    const disabled = data.disabled === true;
    const bootstrapAdminEmail = config_1.BOOTSTRAP_ADMIN_EMAIL.value().trim().toLowerCase();
    if (!email || disabled || role === 'admin') {
        logger.info('Skipping welcome email for admin, disabled, or email-less user', {
            uid,
            role,
            disabled,
        });
        return;
    }
    if (bootstrapAdminEmail && email.toLowerCase() === bootstrapAdminEmail) {
        logger.info('Skipping welcome email for bootstrap admin account', { uid });
        return;
    }
    const firstName = (0, format_1.extractFirstName)(typeof data.displayName === 'string' ? data.displayName : null, email);
    await (0, send_1.sendEmail)({
        eventKey: `welcome_${uid}`,
        to: email,
        templateId: 'welcome',
        userId: uid,
        category: 'mandatory',
        data: {
            firstName,
        },
    });
});
//# sourceMappingURL=account.js.map