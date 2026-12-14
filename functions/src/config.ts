import { defineSecret, defineString } from 'firebase-functions/params';

// SMTP credentials stored strictly in Google Cloud Secret Manager (never hardcoded).
export const SMTP_HOST = defineSecret('SMTP_HOST');
export const SMTP_PORT = defineSecret('SMTP_PORT');
export const SMTP_USER = defineSecret('SMTP_USER');
export const SMTP_PASS = defineSecret('SMTP_PASS');

export const SMTP_SECRETS = [SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS];

// Non-secret runtime configuration parameters (set via functions/.env or deploy prompts).
export const EMAIL_FROM = defineString('EMAIL_FROM', {
  default: 'ApnaChit <no-reply@yourdomain.com>',
  description: 'Default From header for transactional emails.',
});

export const REPLY_TO = defineString('REPLY_TO', {
  default: 'support@yourdomain.com',
  description: 'Reply-To header for transactional emails.',
});

export const SUPPORT_EMAIL = defineString('SUPPORT_EMAIL', {
  default: 'support@yourdomain.com',
  description: 'Support email shown in the email footer.',
});

export const ADMIN_NOTIFY_EMAIL = defineString('ADMIN_NOTIFY_EMAIL', {
  default: 'kothapalliyashwanth2005@gmail.com',
  description: 'Admin inbox for new KYC, organizer application, and contact alerts.',
});

export const APP_URL = defineString('APP_URL', {
  default: 'https://ais-pre-oywocncbqhzskxiotws4nd-624547596206.asia-northeast1.run.app',
  description: 'Base URL of the ApnaChit web application used for CTA links.',
});

export const BOOTSTRAP_ADMIN_EMAIL = defineString('BOOTSTRAP_ADMIN_EMAIL', {
  default: '',
  description: 'Optional email of the bootstrap admin account to exclude from welcome emails.',
});

/**
 * Named Firestore database ID provisioned for ApnaChit (matches firebase-applet-config.json).
 * Must be a module-level string so 2nd gen Firestore triggers bind to the correct database.
 */
export const FIRESTORE_DATABASE_ID =
  process.env.FIRESTORE_DATABASE_ID?.trim() ||
  'ai-studio-apnachit-658ff1ea-4340-4b00-9eee-b59ccb09b685';

export function getAppBaseUrl(): string {
  const raw = APP_URL.value().trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return raw;
    }
  } catch {
    // Fall through to safe fallback
  }
  return 'https://ais-pre-oywocncbqhzskxiotws4nd-624547596206.asia-northeast1.run.app';
}

export function getSupportEmail(): string {
  const val = SUPPORT_EMAIL.value().trim();
  if (val) return val;
  const reply = REPLY_TO.value().trim();
  if (reply) return reply;
  return 'support@yourdomain.com';
}

export function getAdminEmails(): string[] {
  const candidates = [
    ADMIN_NOTIFY_EMAIL.value().trim(),
    BOOTSTRAP_ADMIN_EMAIL.value().trim(),
    'kothapalliyashwanth2005@gmail.com',
    'yashkothapalli19@gmail.com',
  ].filter((email) => email.length >= 3 && email.includes('@'));
  return Array.from(new Set(candidates.map((e) => e.toLowerCase())));
}
