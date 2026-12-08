"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.KYC_DOCUMENT_LABELS = void 0;
exports.escapeHtml = escapeHtml;
exports.escapeHtmlMultiline = escapeHtmlMultiline;
exports.safeHref = safeHref;
exports.formatINR = formatINR;
exports.formatIndianDate = formatIndianDate;
exports.extractFirstName = extractFirstName;
exports.maskLast4 = maskLast4;
exports.formatKycDocumentNames = formatKycDocumentNames;
exports.timestampToKey = timestampToKey;
exports.sanitizeEventKey = sanitizeEventKey;
const firestore_1 = require("firebase-admin/firestore");
const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 0,
});
const INDIAN_DATE_FORMATTER = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
});
exports.KYC_DOCUMENT_LABELS = {
    aadhaarPdf: 'Aadhaar Card (PDF)',
    panPdf: 'PAN Card (PDF)',
    selfiePhoto: 'Selfie / Passport Photo',
    addressProofPdf: 'Address Proof (PDF)',
    bankProofPdf: 'Bank Proof (Cancelled Cheque / Passbook PDF)',
    registrationCertPdf: 'Chit Fund Registration Certificate (PDF)',
};
/**
 * Escapes HTML special characters for every user-supplied value interpolated into email markup.
 */
function escapeHtml(value) {
    const str = value === null || value === undefined ? '' : String(value);
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}
/**
 * Converts newlines to <br /> after HTML-escaping user text.
 */
function escapeHtmlMultiline(value) {
    return escapeHtml(value).replace(/\r?\n/g, '<br />');
}
/**
 * Validates that a link URL uses http(s) before placing it in an email href attribute.
 */
function safeHref(url) {
    try {
        const parsed = new URL(url);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
            return parsed.toString();
        }
    }
    catch {
        // Reject malformed or dangerous schemes (javascript:, data:, etc.)
    }
    return '#';
}
/**
 * Formats numbers using Indian numbering with the Rupee symbol, e.g. ₹5,00,000.
 */
function formatINR(amount) {
    const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
    return `₹${INR_FORMATTER.format(safe)}`;
}
/**
 * Formats a Date, ISO string, YYYY-MM-DD string, or Firestore Timestamp into Indian date format (e.g. 7 Dec 2026).
 */
function formatIndianDate(value) {
    if (value === null || value === undefined)
        return '—';
    let date;
    if (value instanceof firestore_1.Timestamp) {
        date = value.toDate();
    }
    else if (value instanceof Date) {
        date = value;
    }
    else if (typeof value === 'number') {
        date = new Date(value);
    }
    else if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed)
            return '—';
        const normalized = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
            ? `${trimmed}T00:00:00+05:30`
            : trimmed;
        date = new Date(normalized);
    }
    else {
        return '—';
    }
    if (Number.isNaN(date.getTime())) {
        return typeof value === 'string' ? value : '—';
    }
    return INDIAN_DATE_FORMATTER.format(date);
}
/**
 * Extracts a polite first name from a full display name or email address.
 */
function extractFirstName(fullName, fallbackEmail) {
    const cleaned = (fullName ?? '').trim().replace(/\s+/g, ' ');
    if (cleaned.length > 0) {
        return cleaned.split(' ')[0].slice(0, 50);
    }
    const emailPrefix = (fallbackEmail ?? '').split('@')[0]?.trim();
    if (emailPrefix) {
        const firstPart = emailPrefix.split(/[._-]/)[0] || emailPrefix;
        return firstPart.charAt(0).toUpperCase() + firstPart.slice(1, 50);
    }
    return 'there';
}
/**
 * Returns only the masked last 4 digits of an identifier (never exposes full Aadhaar/PAN/account numbers).
 */
function maskLast4(raw) {
    const cleaned = (raw ?? '').replace(/\s+/g, '');
    if (cleaned.length < 4)
        return '••••';
    return `•••• ${cleaned.slice(-4)}`;
}
/**
 * Maps internal KYC document keys to human-readable document names (no URLs or file payloads).
 */
function formatKycDocumentNames(keys) {
    if (!Array.isArray(keys))
        return [];
    return keys
        .filter((k) => typeof k === 'string' && k.trim().length > 0)
        .map((k) => exports.KYC_DOCUMENT_LABELS[k] ?? k);
}
/**
 * Converts a Firestore Timestamp or Date-like value to a stable millisecond key for idempotency.
 */
function timestampToKey(value) {
    if (value instanceof firestore_1.Timestamp) {
        return String(value.toMillis());
    }
    if (value && typeof value.toMillis === 'function') {
        return String(value.toMillis());
    }
    if (typeof value === 'string' && value.trim()) {
        const ms = Date.parse(value);
        if (!Number.isNaN(ms))
            return String(ms);
    }
    return String(Date.now());
}
/**
 * Sanitizes a raw string into a valid Firestore document ID (1-128 chars, [a-zA-Z0-9_-]).
 */
function sanitizeEventKey(raw) {
    const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
    return cleaned.length > 0 ? cleaned : `evt_${Date.now()}`;
}
//# sourceMappingURL=format.js.map