import { getAppBaseUrl, getSupportEmail } from '../config';
import {
  escapeHtml,
  escapeHtmlMultiline,
  extractFirstName,
  formatINR,
  safeHref,
} from './format';

export type EmailTemplateId =
  | 'welcome'
  | 'kyc_submitted'
  | 'kyc_approved'
  | 'kyc_needs_more_info'
  | 'kyc_rejected'
  | 'organizer_request_received'
  | 'organizer_approved'
  | 'organizer_rejected'
  | 'admin_kyc_submitted'
  | 'admin_organizer_request'
  | 'admin_contact_message'
  | 'contact_acknowledgement'
  | 'join_request_approved'
  | 'join_request_rejected'
  | 'installment_received'
  | 'payment_due_reminder'
  | 'payout_recorded'
  | 'draw_scheduled'
  | 'attendance_open'
  | 'bidding_open'
  | 'outbid'
  | 'bidding_closing_soon'
  | 'draw_result'
  | 'quorum_missing'
  | 'draw_postponed'
  | 'draw_voided'
  | 'admin_draw_alert';

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export interface EmailTemplateDataMap {
  welcome: {
    firstName: string;
  };
  kyc_submitted: {
    firstName: string;
    applyingAs: 'member' | 'organizer';
    maskedAadhaarLast4: string;
    documentNames: string[];
  };
  kyc_approved: {
    firstName: string;
    applyingAs: 'member' | 'organizer';
    isOrganizerRole: boolean;
  };
  kyc_needs_more_info: {
    firstName: string;
    requestedDocumentNames: string[];
    adminNote: string;
  };
  kyc_rejected: {
    firstName: string;
    adminNote: string;
  };
  organizer_request_received: {
    firstName: string;
    businessName: string;
    registrationNumber?: string;
  };
  organizer_approved: {
    firstName: string;
    businessName: string;
  };
  organizer_rejected: {
    firstName: string;
    businessName: string;
    reason?: string;
  };
  admin_kyc_submitted: {
    applicantName: string;
    applicantEmail: string;
    applyingAs: 'member' | 'organizer';
    isResubmission?: boolean;
  };
  admin_organizer_request: {
    applicantName: string;
    applicantEmail: string;
    businessName: string;
    registrationNumber?: string;
  };
  admin_contact_message: {
    senderName: string;
    senderEmail: string;
    subject: string;
    message: string;
  };
  contact_acknowledgement: {
    firstName: string;
    subject: string;
    message: string;
  };
  join_request_approved: {
    firstName: string;
    groupName: string;
    groupId: string;
  };
  join_request_rejected: {
    firstName: string;
    groupName: string;
  };
  installment_received: {
    firstName: string;
    groupName: string;
    month: number;
    amountPaid: number;
    paidDateFormatted: string;
    paymentMode: string;
  };
  payment_due_reminder: {
    firstName: string;
    groupName: string;
    month: number;
    amountDue: number;
    dueDateFormatted: string;
    stage: 'due_soon' | 'overdue';
  };
  payout_recorded: {
    firstName: string;
    groupName: string;
    month: number;
    amount: number;
    status: string;
    paidDateFormatted?: string;
  };
  draw_scheduled: {
    firstName: string;
    groupName: string;
    groupId: string;
    month: number;
    mode: string;
    scheduledTimeIst: string;
  };
  attendance_open: {
    firstName: string;
    groupName: string;
    groupId: string;
    month: number;
    quorumRequired: number;
  };
  bidding_open: {
    firstName: string;
    groupName: string;
    groupId: string;
    month: number;
    auctionType: 'open' | 'sealed';
    closesAtIst: string;
  };
  outbid: {
    firstName: string;
    groupName: string;
    groupId: string;
    month: number;
    newHighestDiscount: number;
  };
  bidding_closing_soon: {
    firstName: string;
    groupName: string;
    groupId: string;
    month: number;
    closesAtIst: string;
  };
  draw_result: {
    firstName: string;
    groupName: string;
    groupId: string;
    month: number;
    winnerName: string;
    winningDiscount: number;
    netChitAmount: number;
    shareOfDiscountPerMember: number;
    netPaymentPerMember: number;
    commitHashShort: string;
  };
  quorum_missing: {
    firstName: string;
    groupName: string;
    groupId: string;
    month: number;
    presentCount: number;
    quorumRequired: number;
  };
  draw_postponed: {
    firstName: string;
    groupName: string;
    groupId: string;
    month: number;
    reason: string;
    rescheduledTimeIst?: string;
  };
  draw_voided: {
    firstName: string;
    groupName: string;
    groupId: string;
    month: number;
    reason: string;
  };
  admin_draw_alert: {
    groupName: string;
    groupId: string;
    month: number;
    alertType: 'balance_check_failed' | 'stuck_draw';
    details: string;
  };
}

interface LayoutOptions {
  preheader: string;
  heading: string;
  bodyHtml: string;
  bodyText: string;
  cta?: {
    label: string;
    url: string;
  };
  footerNote?: string;
}

/**
 * Shared responsive table-based HTML email layout with inline CSS for broad email-client support.
 * Palette matches ApnaChit: deep navy #0B3B8C header, white card body, emerald #059669 CTA.
 */
function renderSharedLayout(options: LayoutOptions): { html: string; text: string } {
  const supportEmail = getSupportEmail();
  const safeSupportEmail = escapeHtml(supportEmail);
  const safePreheader = escapeHtml(options.preheader);
  const safeHeading = escapeHtml(options.heading);

  const ctaHtml = options.cta
    ? `
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 8px 0;">
        <tr>
          <td align="center" bgcolor="#059669" style="border-radius:8px;background-color:#059669;">
            <a href="${escapeHtml(safeHref(options.cta.url))}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">
              ${escapeHtml(options.cta.label)}
            </a>
          </td>
        </tr>
      </table>`
    : '';

  const extraFooterHtml = options.footerNote
    ? `<p style="margin:8px 0 0 0;font-size:12px;line-height:18px;color:#64748b;">${escapeHtml(options.footerNote)}</p>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <title>${safeHeading}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${safePreheader}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f1f5f9;width:100%;">
    <tr>
      <td align="center" style="padding:28px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
          <!-- Header -->
          <tr>
            <td style="background-color:#0B3B8C;padding:24px 32px;text-align:left;">
              <span style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:22px;font-weight:700;letter-spacing:-0.02em;color:#ffffff;display:inline-block;">ApnaChit</span>
              <div style="font-size:12px;color:#cbd5e1;margin-top:4px;">Transparent Chit Fund Management</div>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding:32px;background-color:#ffffff;">
              <h1 style="margin:0 0 18px 0;font-size:20px;line-height:28px;font-weight:700;color:#0f172a;">${safeHeading}</h1>
              ${options.bodyHtml}
              ${ctaHtml}
              <p style="margin:24px 0 0 0;font-size:15px;line-height:24px;color:#334155;">
                Warm regards,<br />
                <strong style="color:#0f172a;">The ApnaChit Team</strong>
              </p>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:20px 32px;text-align:left;">
              <p style="margin:0;font-size:12px;line-height:18px;color:#64748b;">
                You are receiving this email because you have an account on ApnaChit. Need help? Reply to this email or contact <a href="mailto:${safeSupportEmail}" style="color:#0B3B8C;text-decoration:underline;">${safeSupportEmail}</a>.
              </p>
              ${extraFooterHtml}
              <p style="margin:8px 0 0 0;font-size:12px;line-height:18px;color:#94a3b8;">
                This is an automated message from ApnaChit.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const ctaText = options.cta ? `\n${options.cta.label}: ${safeHref(options.cta.url)}\n` : '';
  const extraFooterText = options.footerNote ? `\n${options.footerNote}` : '';
  const text = [
    'ApnaChit',
    '========',
    '',
    options.heading,
    '',
    options.bodyText.trim(),
    ctaText,
    'Warm regards,',
    'The ApnaChit Team',
    '',
    '---',
    `You are receiving this email because you have an account on ApnaChit. Need help? Reply to this email or contact ${supportEmail}.${extraFooterText}`,
    'This is an automated message from ApnaChit.',
  ]
    .filter((line) => line !== undefined)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');

  return { html, text };
}

function renderSummaryRowsHtml(rows: Array<{ label: string; value: string }>): string {
  const trHtml = rows
    .map(
      (row) => `
      <tr>
        <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:13px;font-weight:600;color:#475569;width:40%;vertical-align:top;">${escapeHtml(row.label)}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:14px;color:#0f172a;vertical-align:top;">${escapeHtml(row.value)}</td>
      </tr>`
    )
    .join('');

  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;border-collapse:separate;">
      ${trHtml}
    </table>`;
}

function renderListHtml(items: string[]): string {
  if (items.length === 0) return '';
  const liHtml = items
    .map(
      (item) =>
        `<li style="margin:0 0 6px 0;font-size:15px;line-height:22px;color:#334155;">${escapeHtml(item)}</li>`
    )
    .join('');
  return `<ul style="margin:12px 0 18px 0;padding-left:20px;">${liHtml}</ul>`;
}

function p(content: string): string {
  return `<p style="margin:0 0 14px 0;font-size:15px;line-height:24px;color:#334155;">${content}</p>`;
}

export type LocalizedEmailRenderer<T extends EmailTemplateId = EmailTemplateId> = (
  data: EmailTemplateDataMap[T],
  overrideSubject?: string
) => RenderedEmail;

/**
 * Registry for localized email templates keyed by `${templateId}_${lang}` (e.g. `welcome_hi`, `kyc_approved_te`).
 * Populated as localized email templates are authored; when a key is not registered, rendering automatically
 * falls back to the English template below.
 */
export const LOCALIZED_EMAIL_TEMPLATES: Partial<
  Record<string, LocalizedEmailRenderer>
> = {};

/**
 * Normalizes a preferred language code and resolves the effective template key:
 * checks `${templateId}_${lang}` in LOCALIZED_EMAIL_TEMPLATES first, then falls back to `${templateId}` (English).
 */
export function resolveEmailTemplateKey(
  templateId: EmailTemplateId,
  preferredLanguage?: string | null
): { resolvedKey: string; language: string } {
  const normalized =
    typeof preferredLanguage === 'string'
      ? preferredLanguage.trim().toLowerCase().split(/[-_]/)[0]
      : '';

  if (normalized && normalized !== 'en') {
    const localizedKey = `${templateId}_${normalized}`;
    if (typeof LOCALIZED_EMAIL_TEMPLATES[localizedKey] === 'function') {
      return { resolvedKey: localizedKey, language: normalized };
    }
  }

  return { resolvedKey: templateId, language: 'en' };
}

/**
 * Renders subject, responsive inline-CSS HTML, and plain text for any supported ApnaChit email template.
 * Checks for a localized `${templateId}_${lang}` renderer first and falls back to English when unavailable.
 */
export function renderEmailTemplate<T extends EmailTemplateId>(
  templateId: T,
  rawData: EmailTemplateDataMap[T],
  overrideSubject?: string,
  preferredLanguage?: string | null
): RenderedEmail {
  const { resolvedKey } = resolveEmailTemplateKey(templateId, preferredLanguage);
  const localizedRenderer = LOCALIZED_EMAIL_TEMPLATES[resolvedKey] as
    | LocalizedEmailRenderer<T>
    | undefined;
  if (localizedRenderer) {
    return localizedRenderer(rawData, overrideSubject);
  }

  const appUrl = getAppBaseUrl();

  switch (templateId) {
    case 'welcome': {
      const data = rawData as EmailTemplateDataMap['welcome'];
      const name = extractFirstName(data.firstName);
      const subject = overrideSubject || `Welcome to ApnaChit, ${name}!`;
      const steps = [
        'Complete your quick identity and bank verification (KYC) so you can participate in chit groups.',
        'Explore open chit groups and review transparent terms before requesting to join.',
        'Try the ApnaChit Assistant anytime to calculate dividends, auction bids, or understand chit fund rules.',
      ];
      const { html, text } = renderSharedLayout({
        preheader: `Welcome to ApnaChit, ${name}. Here is how to get started.`,
        heading: `Welcome to ApnaChit, ${name}!`,
        bodyHtml:
          p(`Hi ${escapeHtml(name)},`) +
          p(
            'Thank you for joining ApnaChit. We are glad to have you with us as you manage and learn about rotating savings groups with clear records.'
          ) +
          p('Here is what you can do next:') +
          renderListHtml(steps),
        bodyText:
          `Hi ${name},\n\n` +
          'Thank you for joining ApnaChit. We are glad to have you with us as you manage and learn about rotating savings groups with clear records.\n\n' +
          'Here is what you can do next:\n' +
          steps.map((s) => `- ${s}`).join('\n'),
        cta: {
          label: 'Complete your verification',
          url: `${appUrl}/kyc`,
        },
      });
      return { subject, html, text };
    }

    case 'kyc_submitted': {
      const data = rawData as EmailTemplateDataMap['kyc_submitted'];
      const name = extractFirstName(data.firstName);
      const subject = overrideSubject || "We've received your verification documents";
      const roleLabel = data.applyingAs === 'organizer' ? 'Organizer (Foreman)' : 'Member';
      const rows = [
        { label: 'Application type', value: roleLabel },
        { label: 'Aadhaar ending in', value: data.maskedAadhaarLast4 || '••••' },
        {
          label: 'Documents received',
          value:
            data.documentNames.length > 0
              ? data.documentNames.join(', ')
              : 'Submitted verification proofs',
        },
      ];
      const nextSteps = [
        'Our verification team will review your submitted documents shortly — reviews usually take a short time.',
        'We will email you as soon as your verification is approved or if we need a clearer copy of any document.',
        data.applyingAs === 'organizer'
          ? 'Once your KYC is approved, an administrator will also finalize your organizer application.'
          : 'Once approved, you will immediately be able to join open chit groups and track installments.',
      ];
      const { html, text } = renderSharedLayout({
        preheader: 'Your verification documents have been received for review.',
        heading: "We've received your verification documents",
        bodyHtml:
          p(`Hi ${escapeHtml(name)},`) +
          p(
            'Thank you for submitting your KYC details on ApnaChit. We have safely received your application and our team will review it shortly.'
          ) +
          renderSummaryRowsHtml(rows) +
          p('What happens next:') +
          renderListHtml(nextSteps),
        bodyText:
          `Hi ${name},\n\n` +
          'Thank you for submitting your KYC details on ApnaChit. We have safely received your application and our team will review it shortly.\n\n' +
          rows.map((r) => `${r.label}: ${r.value}`).join('\n') +
          '\n\nWhat happens next:\n' +
          nextSteps.map((s) => `- ${s}`).join('\n'),
        cta: {
          label: 'View verification status',
          url: `${appUrl}/kyc`,
        },
      });
      return { subject, html, text };
    }

    case 'kyc_approved': {
      const data = rawData as EmailTemplateDataMap['kyc_approved'];
      const name = extractFirstName(data.firstName);
      const subject = overrideSubject || 'Your ApnaChit verification is complete';
      const isOrganizer = data.applyingAs === 'organizer' || data.isOrganizerRole;
      const cta = isOrganizer
        ? { label: 'Go to your dashboard', url: `${appUrl}/organizer` }
        : { label: 'Browse groups', url: `${appUrl}/member/browse` };
      const message = isOrganizer
        ? 'Congratulations! Your identity and bank verification on ApnaChit has been approved. Your account is now verified for chit fund participation and organizer onboarding.'
        : 'Congratulations! Your identity and bank verification on ApnaChit has been approved. You can now request to join open chit groups, make installment payments, and receive payouts.';
      const { html, text } = renderSharedLayout({
        preheader: 'Your ApnaChit KYC verification has been approved.',
        heading: 'Your ApnaChit verification is complete',
        bodyHtml: p(`Hi ${escapeHtml(name)},`) + p(message),
        bodyText: `Hi ${name},\n\n${message}`,
        cta,
      });
      return { subject, html, text };
    }

    case 'kyc_needs_more_info': {
      const data = rawData as EmailTemplateDataMap['kyc_needs_more_info'];
      const name = extractFirstName(data.firstName);
      const subject = overrideSubject || 'A little more information is needed';
      const noteHtml = data.adminNote.trim()
        ? `<div style="margin:16px 0;padding:14px 16px;background-color:#fffbeb;border:1px solid #fde68a;border-radius:8px;font-size:14px;line-height:22px;color:#78350f;"><strong style="display:block;margin-bottom:4px;color:#92400e;">Reviewer note</strong>${escapeHtmlMultiline(data.adminNote.trim())}</div>`
        : '';
      const requestedHtml =
        data.requestedDocumentNames.length > 0
          ? p('Please review and update the following item(s):') +
            renderListHtml(data.requestedDocumentNames)
          : '';
      const { html, text } = renderSharedLayout({
        preheader: 'We need a quick update to finish reviewing your verification.',
        heading: 'A little more information is needed',
        bodyHtml:
          p(`Hi ${escapeHtml(name)},`) +
          p(
            'Thank you for taking the time to submit your verification documents. Before we can complete your review, we just need a little more information from you.'
          ) +
          requestedHtml +
          noteHtml +
          p(
            'You can update only the requested details or upload clearer copies directly from your verification page.'
          ),
        bodyText:
          `Hi ${name},\n\n` +
          'Thank you for taking the time to submit your verification documents. Before we can complete your review, we just need a little more information from you.\n' +
          (data.requestedDocumentNames.length > 0
            ? `\nRequested items:\n${data.requestedDocumentNames.map((d) => `- ${d}`).join('\n')}\n`
            : '') +
          (data.adminNote.trim() ? `\nReviewer note:\n${data.adminNote.trim()}\n` : '') +
          '\nYou can update only the requested details or upload clearer copies directly from your verification page.',
        cta: {
          label: 'Update my documents',
          url: `${appUrl}/kyc`,
        },
      });
      return { subject, html, text };
    }

    case 'kyc_rejected': {
      const data = rawData as EmailTemplateDataMap['kyc_rejected'];
      const name = extractFirstName(data.firstName);
      const subject = overrideSubject || 'An update on your verification';
      const reason =
        data.adminNote.trim() ||
        'Some submitted details or documents did not match our verification requirements.';
      const { html, text } = renderSharedLayout({
        preheader: 'An update on your ApnaChit verification submission.',
        heading: 'An update on your verification',
        bodyHtml:
          p(`Hi ${escapeHtml(name)},`) +
          p(
            'Thank you for submitting your verification details to ApnaChit. Unfortunately, we were unable to approve your verification at this time.'
          ) +
          `<div style="margin:16px 0;padding:14px 16px;background-color:#fef2f2;border:1px solid #fecaca;border-radius:8px;font-size:14px;line-height:22px;color:#7f1d1d;"><strong style="display:block;margin-bottom:4px;color:#991b1b;">Reason</strong>${escapeHtmlMultiline(reason)}</div>` +
          p(
            'You are welcome to correct the details or upload updated documents and resubmit your verification whenever you are ready.'
          ),
        bodyText:
          `Hi ${name},\n\n` +
          'Thank you for submitting your verification details to ApnaChit. Unfortunately, we were unable to approve your verification at this time.\n\n' +
          `Reason: ${reason}\n\n` +
          'You are welcome to correct the details or upload updated documents and resubmit your verification whenever you are ready.',
        cta: {
          label: 'Resubmit',
          url: `${appUrl}/kyc`,
        },
      });
      return { subject, html, text };
    }

    case 'organizer_request_received': {
      const data = rawData as EmailTemplateDataMap['organizer_request_received'];
      const name = extractFirstName(data.firstName);
      const subject = overrideSubject || "We've received your organizer application";
      const rows = [
        { label: 'Firm / Business name', value: data.businessName || '—' },
        ...(data.registrationNumber
          ? [{ label: 'Registration number', value: data.registrationNumber }]
          : []),
      ];
      const { html, text } = renderSharedLayout({
        preheader: 'We have received your ApnaChit organizer application.',
        heading: "We've received your organizer application",
        bodyHtml:
          p(`Hi ${escapeHtml(name)},`) +
          p(
            'Thank you for applying to become an organizer (foreman) on ApnaChit. We have received your application and an administrator will review it once your KYC verification is confirmed.'
          ) +
          renderSummaryRowsHtml(rows) +
          p('We will notify you by email as soon as a decision is made.'),
        bodyText:
          `Hi ${name},\n\n` +
          'Thank you for applying to become an organizer (foreman) on ApnaChit. We have received your application and an administrator will review it once your KYC verification is confirmed.\n\n' +
          rows.map((r) => `${r.label}: ${r.value}`).join('\n') +
          '\n\nWe will notify you by email as soon as a decision is made.',
        cta: {
          label: 'Check application status',
          url: `${appUrl}/become-organizer`,
        },
      });
      return { subject, html, text };
    }

    case 'organizer_approved': {
      const data = rawData as EmailTemplateDataMap['organizer_approved'];
      const name = extractFirstName(data.firstName);
      const subject = overrideSubject || 'Welcome aboard as an ApnaChit organizer';
      const { html, text } = renderSharedLayout({
        preheader: 'Your organizer application on ApnaChit has been approved.',
        heading: 'Welcome aboard as an ApnaChit organizer',
        bodyHtml:
          p(`Hi ${escapeHtml(name)},`) +
          p(
            `Great news — your organizer application${
              data.businessName ? ` for <strong>${escapeHtml(data.businessName)}</strong>` : ''
            } has been approved! Your account now has Organizer access.`
          ) +
          p(
            'You can now create chit groups, review member join requests, track monthly installments, record auctions, and manage payouts transparently.'
          ),
        bodyText:
          `Hi ${name},\n\n` +
          `Great news — your organizer application${
            data.businessName ? ` for ${data.businessName}` : ''
          } has been approved! Your account now has Organizer access.\n\n` +
          'You can now create chit groups, review member join requests, track monthly installments, record auctions, and manage payouts transparently.',
        cta: {
          label: 'Create your first group',
          url: `${appUrl}/organizer/groups`,
        },
      });
      return { subject, html, text };
    }

    case 'organizer_rejected': {
      const data = rawData as EmailTemplateDataMap['organizer_rejected'];
      const name = extractFirstName(data.firstName);
      const subject = overrideSubject || 'An update on your organizer application';
      const reasonText =
        data.reason?.trim() ||
        'Your registration details or supporting credentials did not meet our organizer onboarding requirements at this time.';
      const { html, text } = renderSharedLayout({
        preheader: 'An update regarding your organizer application on ApnaChit.',
        heading: 'An update on your organizer application',
        bodyHtml:
          p(`Hi ${escapeHtml(name)},`) +
          p(
            `Thank you for your interest in organizing chit groups on ApnaChit${
              data.businessName ? ` with ${escapeHtml(data.businessName)}` : ''
            }. After reviewing your application, we are unable to approve organizer access at this stage.`
          ) +
          `<div style="margin:16px 0;padding:14px 16px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:14px;line-height:22px;color:#334155;"><strong style="display:block;margin-bottom:4px;color:#0f172a;">Notes &amp; next steps</strong>${escapeHtmlMultiline(reasonText)}</div>` +
          p(
            'Your member account remains active, and you can update your registration details and reapply whenever you are ready. Reply to this email if you have any questions.'
          ),
        bodyText:
          `Hi ${name},\n\n` +
          `Thank you for your interest in organizing chit groups on ApnaChit${
            data.businessName ? ` with ${data.businessName}` : ''
          }. After reviewing your application, we are unable to approve organizer access at this stage.\n\n` +
          `Notes & next steps: ${reasonText}\n\n` +
          'Your member account remains active, and you can update your registration details and reapply whenever you are ready. Reply to this email if you have any questions.',
        cta: {
          label: 'Review organizer requirements',
          url: `${appUrl}/become-organizer`,
        },
      });
      return { subject, html, text };
    }

    case 'admin_kyc_submitted': {
      const data = rawData as EmailTemplateDataMap['admin_kyc_submitted'];
      const roleLabel = data.applyingAs === 'organizer' ? 'Organizer' : 'Member';
      const actionLabel = data.isResubmission ? 'resubmitted' : 'submitted';
      const subject =
        overrideSubject || `New KYC submission: ${data.applicantName || 'Applicant'}`;
      const rows = [
        { label: 'Applicant', value: data.applicantName || '—' },
        { label: 'Email', value: data.applicantEmail || '—' },
        { label: 'Applying as', value: roleLabel },
        { label: 'Submission', value: data.isResubmission ? 'Resubmission' : 'New submission' },
      ];
      const { html, text } = renderSharedLayout({
        preheader: `${data.applicantName} ${actionLabel} KYC documents as ${roleLabel}.`,
        heading: 'New KYC submission for review',
        bodyHtml:
          p('Hello Admin,') +
          p(
            `A user has ${actionLabel} KYC verification documents on ApnaChit and is waiting for your review.`
          ) +
          renderSummaryRowsHtml(rows),
        bodyText:
          'Hello Admin,\n\n' +
          `A user has ${actionLabel} KYC verification documents on ApnaChit and is waiting for your review.\n\n` +
          rows.map((r) => `${r.label}: ${r.value}`).join('\n'),
        cta: {
          label: 'Review KYC queue',
          url: `${appUrl}/admin/kyc`,
        },
      });
      return { subject, html, text };
    }

    case 'admin_organizer_request': {
      const data = rawData as EmailTemplateDataMap['admin_organizer_request'];
      const subject =
        overrideSubject ||
        `New organizer request: ${data.businessName || data.applicantName || 'Applicant'}`;
      const rows = [
        { label: 'Applicant name', value: data.applicantName || '—' },
        { label: 'Email', value: data.applicantEmail || '—' },
        { label: 'Business / Firm name', value: data.businessName || '—' },
        ...(data.registrationNumber
          ? [{ label: 'Registration number', value: data.registrationNumber }]
          : []),
      ];
      const { html, text } = renderSharedLayout({
        preheader: `${data.applicantName} requested organizer access for ${data.businessName}.`,
        heading: 'New organizer application received',
        bodyHtml:
          p('Hello Admin,') +
          p('A new organizer application has been submitted on ApnaChit and is ready for review.') +
          renderSummaryRowsHtml(rows),
        bodyText:
          'Hello Admin,\n\n' +
          'A new organizer application has been submitted on ApnaChit and is ready for review.\n\n' +
          rows.map((r) => `${r.label}: ${r.value}`).join('\n'),
        cta: {
          label: 'Review organizer requests',
          url: `${appUrl}/admin/organizer-requests`,
        },
      });
      return { subject, html, text };
    }

    case 'admin_contact_message': {
      const data = rawData as EmailTemplateDataMap['admin_contact_message'];
      const subject = overrideSubject || `New contact message: ${data.subject || 'Enquiry'}`;
      const rows = [
        { label: 'From', value: `${data.senderName} (${data.senderEmail})` },
        { label: 'Subject', value: data.subject || 'General enquiry' },
      ];
      const { html, text } = renderSharedLayout({
        preheader: `New message from ${data.senderName}: ${data.subject}`,
        heading: 'New contact message received',
        bodyHtml:
          p('Hello Admin,') +
          p('A visitor submitted a new message through the ApnaChit Contact page.') +
          renderSummaryRowsHtml(rows) +
          `<div style="margin:16px 0;padding:14px 16px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:14px;line-height:22px;color:#0f172a;">${escapeHtmlMultiline(data.message)}</div>`,
        bodyText:
          'Hello Admin,\n\n' +
          'A visitor submitted a new message through the ApnaChit Contact page.\n\n' +
          rows.map((r) => `${r.label}: ${r.value}`).join('\n') +
          `\n\nMessage:\n${data.message}`,
        cta: {
          label: 'Open Admin Console',
          url: `${appUrl}/admin`,
        },
      });
      return { subject, html, text };
    }

    case 'contact_acknowledgement': {
      const data = rawData as EmailTemplateDataMap['contact_acknowledgement'];
      const name = extractFirstName(data.firstName);
      const subject =
        overrideSubject || `We've received your message — ${data.subject || 'ApnaChit'}`;
      const rows = [{ label: 'Subject', value: data.subject || 'General enquiry' }];
      const { html, text } = renderSharedLayout({
        preheader: "Thanks for reaching out. We'll reply within 1 to 2 working days.",
        heading: 'Thanks for reaching out',
        bodyHtml:
          p(`Hi ${escapeHtml(name)},`) +
          p("Thanks for reaching out. We'll reply within 1 to 2 working days.") +
          p('Here is a copy of the message you sent us:') +
          renderSummaryRowsHtml(rows) +
          `<div style="margin:12px 0 18px 0;padding:14px 16px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:14px;line-height:22px;color:#334155;">${escapeHtmlMultiline(data.message)}</div>`,
        bodyText:
          `Hi ${name},\n\n` +
          "Thanks for reaching out. We'll reply within 1 to 2 working days.\n\n" +
          `Subject: ${data.subject || 'General enquiry'}\n\n` +
          `Your message:\n${data.message}`,
      });
      return { subject, html, text };
    }

    case 'join_request_approved': {
      const data = rawData as EmailTemplateDataMap['join_request_approved'];
      const name = extractFirstName(data.firstName);
      const subject = overrideSubject || `You've been approved to join ${data.groupName}`;
      const { html, text } = renderSharedLayout({
        preheader: `Your request to join ${data.groupName} has been approved.`,
        heading: `Welcome to ${data.groupName}`,
        bodyHtml:
          p(`Hi ${escapeHtml(name)},`) +
          p(
            `Your request to join <strong>${escapeHtml(data.groupName)}</strong> has been approved by the organizer.`
          ) +
          p(
            'You can now view your group schedule, upcoming monthly installments, auction updates, and payout details from your dashboard.'
          ),
        bodyText:
          `Hi ${name},\n\n` +
          `Your request to join ${data.groupName} has been approved by the organizer.\n\n` +
          'You can now view your group schedule, upcoming monthly installments, auction updates, and payout details from your dashboard.',
        cta: {
          label: 'View group details',
          url: `${appUrl}/member/groups/${encodeURIComponent(data.groupId)}`,
        },
      });
      return { subject, html, text };
    }

    case 'join_request_rejected': {
      const data = rawData as EmailTemplateDataMap['join_request_rejected'];
      const name = extractFirstName(data.firstName);
      const subject = overrideSubject || `Update on your request to join ${data.groupName}`;
      const { html, text } = renderSharedLayout({
        preheader: `An update on your join request for ${data.groupName}.`,
        heading: 'Update on your group join request',
        bodyHtml:
          p(`Hi ${escapeHtml(name)},`) +
          p(
            `Thank you for your interest in <strong>${escapeHtml(data.groupName)}</strong>. The organizer was unable to approve your join request at this time (for example, the group may have reached capacity).`
          ) +
          p(
            'You can browse other open chit groups on ApnaChit to find one that fits your savings goals.'
          ),
        bodyText:
          `Hi ${name},\n\n` +
          `Thank you for your interest in ${data.groupName}. The organizer was unable to approve your join request at this time (for example, the group may have reached capacity).\n\n` +
          'You can browse other open chit groups on ApnaChit to find one that fits your savings goals.',
        cta: {
          label: 'Browse open groups',
          url: `${appUrl}/member/browse`,
        },
      });
      return { subject, html, text };
    }

    case 'installment_received': {
      const data = rawData as EmailTemplateDataMap['installment_received'];
      const name = extractFirstName(data.firstName);
      const formattedAmount = formatINR(data.amountPaid);
      const subject =
        overrideSubject || `Payment receipt: ${data.groupName} (Month ${data.month})`;
      const rows = [
        { label: 'Chit group', value: data.groupName },
        { label: 'Installment month', value: `Month ${data.month}` },
        { label: 'Amount received', value: formattedAmount },
        { label: 'Payment date', value: data.paidDateFormatted },
        { label: 'Payment mode', value: data.paymentMode || 'Recorded by organizer' },
      ];
      const { html, text } = renderSharedLayout({
        preheader: `Receipt for ${formattedAmount} towards ${data.groupName}, Month ${data.month}.`,
        heading: 'Installment payment receipt',
        bodyHtml:
          p(`Hi ${escapeHtml(name)},`) +
          p(
            `Thank you for your payment. Your installment for <strong>${escapeHtml(data.groupName)}</strong> has been recorded as paid.`
          ) +
          renderSummaryRowsHtml(rows),
        bodyText:
          `Hi ${name},\n\n` +
          `Thank you for your payment. Your installment for ${data.groupName} has been recorded as paid.\n\n` +
          rows.map((r) => `${r.label}: ${r.value}`).join('\n'),
        cta: {
          label: 'View payment history',
          url: `${appUrl}/member/payments`,
        },
        footerNote:
          'You can manage optional receipt and reminder emails anytime in your Member Profile settings.',
      });
      return { subject, html, text };
    }

    case 'payment_due_reminder': {
      const data = rawData as EmailTemplateDataMap['payment_due_reminder'];
      const name = extractFirstName(data.firstName);
      const formattedAmount = formatINR(data.amountDue);
      const isOverdue = data.stage === 'overdue';
      const subject =
        overrideSubject ||
        (isOverdue
          ? `Overdue installment reminder: ${data.groupName} (Month ${data.month})`
          : `Upcoming installment reminder: ${data.groupName} (Month ${data.month})`);
      const rows = [
        { label: 'Chit group', value: data.groupName },
        { label: 'Installment month', value: `Month ${data.month}` },
        { label: 'Amount due', value: formattedAmount },
        { label: 'Due date', value: data.dueDateFormatted },
      ];
      const intro = isOverdue
        ? `This is a friendly reminder that your installment for <strong>${escapeHtml(data.groupName)}</strong> is past its due date. Please coordinate with your organizer to settle it at your earliest convenience.`
        : `This is a friendly reminder that your upcoming installment for <strong>${escapeHtml(data.groupName)}</strong> is due soon.`;
      const introText = isOverdue
        ? `This is a friendly reminder that your installment for ${data.groupName} is past its due date. Please coordinate with your organizer to settle it at your earliest convenience.`
        : `This is a friendly reminder that your upcoming installment for ${data.groupName} is due soon.`;
      const { html, text } = renderSharedLayout({
        preheader: `${formattedAmount} for ${data.groupName} (Month ${data.month}) — due ${data.dueDateFormatted}.`,
        heading: isOverdue ? 'Installment payment overdue' : 'Upcoming installment reminder',
        bodyHtml: p(`Hi ${escapeHtml(name)},`) + p(intro) + renderSummaryRowsHtml(rows),
        bodyText:
          `Hi ${name},\n\n` +
          `${introText}\n\n` +
          rows.map((r) => `${r.label}: ${r.value}`).join('\n'),
        cta: {
          label: 'View my payments',
          url: `${appUrl}/member/payments`,
        },
        footerNote:
          'You can manage optional receipt and reminder emails anytime in your Member Profile settings.',
      });
      return { subject, html, text };
    }

    case 'payout_recorded': {
      const data = rawData as EmailTemplateDataMap['payout_recorded'];
      const name = extractFirstName(data.firstName);
      const formattedAmount = formatINR(data.amount);
      const subject =
        overrideSubject || `Congratulations on your payout from ${data.groupName}`;
      const rows = [
        { label: 'Chit group', value: data.groupName },
        { label: 'Cycle month', value: `Month ${data.month}` },
        { label: 'Payout amount', value: formattedAmount },
        {
          label: 'Status',
          value: data.status === 'paid' ? 'Paid' : 'Recorded',
        },
        ...(data.paidDateFormatted
          ? [{ label: 'Date', value: data.paidDateFormatted }]
          : []),
      ];
      const statusCopy =
        data.status === 'paid'
          ? `Congratulations! Your chit payout of <strong>${escapeHtml(formattedAmount)}</strong> from <strong>${escapeHtml(data.groupName)}</strong> has been marked as paid.`
          : `Congratulations! Your chit payout of <strong>${escapeHtml(formattedAmount)}</strong> from <strong>${escapeHtml(data.groupName)}</strong> has been recorded by the organizer.`;
      const statusCopyText =
        data.status === 'paid'
          ? `Congratulations! Your chit payout of ${formattedAmount} from ${data.groupName} has been marked as paid.`
          : `Congratulations! Your chit payout of ${formattedAmount} from ${data.groupName} has been recorded by the organizer.`;
      const { html, text } = renderSharedLayout({
        preheader: `Congratulations! Payout of ${formattedAmount} recorded for ${data.groupName}.`,
        heading: 'Congratulations on your chit payout',
        bodyHtml: p(`Hi ${escapeHtml(name)},`) + p(statusCopy) + renderSummaryRowsHtml(rows),
        bodyText:
          `Hi ${name},\n\n` +
          `${statusCopyText}\n\n` +
          rows.map((r) => `${r.label}: ${r.value}`).join('\n'),
        cta: {
          label: 'View my payouts',
          url: `${appUrl}/member/payouts`,
        },
      });
      return { subject, html, text };
    }

    case 'draw_scheduled': {
      const data = rawData as EmailTemplateDataMap['draw_scheduled'];
      const name = extractFirstName(data.firstName);
      const subject =
        overrideSubject || `Draw scheduled: ${data.groupName} (Month ${data.month})`;
      const rows = [
        { label: 'Chit group', value: data.groupName },
        { label: 'Cycle month', value: `Month ${data.month}` },
        { label: 'Draw mode', value: data.mode },
        { label: 'Scheduled time (IST)', value: data.scheduledTimeIst },
      ];
      const { html, text } = renderSharedLayout({
        preheader: `Month ${data.month} draw for ${data.groupName} is scheduled for ${data.scheduledTimeIst}.`,
        heading: `Month ${data.month} draw scheduled`,
        bodyHtml:
          p(`Hi ${escapeHtml(name)},`) +
          p(
            `The Month ${data.month} draw for <strong>${escapeHtml(data.groupName)}</strong> has been scheduled. Please confirm your attendance once the witness check-in window opens.`
          ) +
          renderSummaryRowsHtml(rows),
        bodyText:
          `Hi ${name},\n\n` +
          `The Month ${data.month} draw for ${data.groupName} has been scheduled.\n\n` +
          rows.map((r) => `${r.label}: ${r.value}`).join('\n'),
        cta: {
          label: 'Open draw room',
          url: `${appUrl}/member/groups/${encodeURIComponent(data.groupId)}`,
        },
      });
      return { subject, html, text };
    }

    case 'attendance_open': {
      const data = rawData as EmailTemplateDataMap['attendance_open'];
      const name = extractFirstName(data.firstName);
      const subject =
        overrideSubject || `Attendance & witness check-in open: ${data.groupName} (Month ${data.month})`;
      const { html, text } = renderSharedLayout({
        preheader: `Check in now as a witness for ${data.groupName} Month ${data.month} draw.`,
        heading: 'Witness check-in is now open',
        bodyHtml:
          p(`Hi ${escapeHtml(name)},`) +
          p(
            `Attendance check-in is open for the Month ${data.month} draw of <strong>${escapeHtml(data.groupName)}</strong>. At least ${data.quorumRequired} witnesses are required to proceed.`
          ),
        bodyText:
          `Hi ${name},\n\n` +
          `Attendance check-in is open for the Month ${data.month} draw of ${data.groupName}. At least ${data.quorumRequired} witnesses are required to proceed.`,
        cta: {
          label: 'Confirm attendance',
          url: `${appUrl}/member/groups/${encodeURIComponent(data.groupId)}`,
        },
      });
      return { subject, html, text };
    }

    case 'bidding_open': {
      const data = rawData as EmailTemplateDataMap['bidding_open'];
      const name = extractFirstName(data.firstName);
      const subject =
        overrideSubject || `Auction bidding is open: ${data.groupName} (Month ${data.month})`;
      const rows = [
        { label: 'Chit group', value: data.groupName },
        { label: 'Cycle month', value: `Month ${data.month}` },
        { label: 'Auction format', value: data.auctionType === 'sealed' ? 'Sealed bid' : 'Open auction' },
        { label: 'Closes at (IST)', value: data.closesAtIst },
      ];
      const { html, text } = renderSharedLayout({
        preheader: `Bidding is live for ${data.groupName} Month ${data.month}.`,
        heading: 'Auction bidding is now open',
        bodyHtml:
          p(`Hi ${escapeHtml(name)},`) +
          p(
            `Bidding is now open for the Month ${data.month} auction of <strong>${escapeHtml(data.groupName)}</strong>.`
          ) +
          renderSummaryRowsHtml(rows),
        bodyText:
          `Hi ${name},\n\n` +
          `Bidding is now open for the Month ${data.month} auction of ${data.groupName}.\n\n` +
          rows.map((r) => `${r.label}: ${r.value}`).join('\n'),
        cta: {
          label: 'Enter auction room',
          url: `${appUrl}/member/groups/${encodeURIComponent(data.groupId)}`,
        },
      });
      return { subject, html, text };
    }

    case 'outbid': {
      const data = rawData as EmailTemplateDataMap['outbid'];
      const name = extractFirstName(data.firstName);
      const formattedHighest = formatINR(data.newHighestDiscount);
      const subject =
        overrideSubject || `You have been outbid: ${data.groupName} (Month ${data.month})`;
      const { html, text } = renderSharedLayout({
        preheader: `A higher discount bid of ${formattedHighest} was placed in ${data.groupName}.`,
        heading: 'You have been outbid',
        bodyHtml:
          p(`Hi ${escapeHtml(name)},`) +
          p(
            `Another eligible member has placed a higher discount bid of <strong>${escapeHtml(formattedHighest)}</strong> in the Month ${data.month} auction of <strong>${escapeHtml(data.groupName)}</strong>.`
          ) +
          p('Return to the auction room before bidding closes if you wish to place a higher bid.'),
        bodyText:
          `Hi ${name},\n\n` +
          `Another eligible member has placed a higher discount bid of ${formattedHighest} in the Month ${data.month} auction of ${data.groupName}.`,
        cta: {
          label: 'Return to auction room',
          url: `${appUrl}/member/groups/${encodeURIComponent(data.groupId)}`,
        },
        footerNote:
          'You can manage optional draw alerts anytime in your Member Profile settings.',
      });
      return { subject, html, text };
    }

    case 'bidding_closing_soon': {
      const data = rawData as EmailTemplateDataMap['bidding_closing_soon'];
      const name = extractFirstName(data.firstName);
      const subject =
        overrideSubject || `10 minutes left to bid: ${data.groupName} (Month ${data.month})`;
      const { html, text } = renderSharedLayout({
        preheader: `Bidding closes at ${data.closesAtIst} for ${data.groupName} Month ${data.month}.`,
        heading: 'Bidding closes in 10 minutes',
        bodyHtml:
          p(`Hi ${escapeHtml(name)},`) +
          p(
            `The Month ${data.month} auction for <strong>${escapeHtml(data.groupName)}</strong> closes at <strong>${escapeHtml(data.closesAtIst)}</strong>.`
          ),
        bodyText:
          `Hi ${name},\n\n` +
          `The Month ${data.month} auction for ${data.groupName} closes at ${data.closesAtIst}.`,
        cta: {
          label: 'View auction room',
          url: `${appUrl}/member/groups/${encodeURIComponent(data.groupId)}`,
        },
      });
      return { subject, html, text };
    }

    case 'draw_result': {
      const data = rawData as EmailTemplateDataMap['draw_result'];
      const name = extractFirstName(data.firstName);
      const subject =
        overrideSubject || `Draw result: ${data.groupName} (Month ${data.month})`;
      const rows = [
        { label: 'Chit group', value: data.groupName },
        { label: 'Cycle month', value: `Month ${data.month}` },
        { label: 'Prized subscriber', value: data.winnerName },
        { label: 'Winning discount', value: formatINR(data.winningDiscount) },
        { label: 'Net chit amount', value: formatINR(data.netChitAmount) },
        { label: 'Share of discount per member', value: formatINR(data.shareOfDiscountPerMember) },
        { label: 'Net installment payable', value: formatINR(data.netPaymentPerMember) },
        { label: 'Commit hash', value: data.commitHashShort },
      ];
      const { html, text } = renderSharedLayout({
        preheader: `Month ${data.month} draw settled for ${data.groupName}. Net payment: ${formatINR(data.netPaymentPerMember)}.`,
        heading: `Month ${data.month} draw result`,
        bodyHtml:
          p(`Hi ${escapeHtml(name)},`) +
          p(
            `The Month ${data.month} draw for <strong>${escapeHtml(data.groupName)}</strong> has been settled. You can verify the draw fairness hash and download the minutes from your group page.`
          ) +
          renderSummaryRowsHtml(rows),
        bodyText:
          `Hi ${name},\n\n` +
          `The Month ${data.month} draw for ${data.groupName} has been settled.\n\n` +
          rows.map((r) => `${r.label}: ${r.value}`).join('\n'),
        cta: {
          label: 'View & verify draw result',
          url: `${appUrl}/member/groups/${encodeURIComponent(data.groupId)}`,
        },
      });
      return { subject, html, text };
    }

    case 'quorum_missing': {
      const data = rawData as EmailTemplateDataMap['quorum_missing'];
      const name = extractFirstName(data.firstName);
      const subject =
        overrideSubject || `Quorum needed for draw: ${data.groupName} (Month ${data.month})`;
      const { html, text } = renderSharedLayout({
        preheader: `${data.presentCount}/${data.quorumRequired} witnesses present for ${data.groupName} Month ${data.month}.`,
        heading: 'Witness quorum not yet reached',
        bodyHtml:
          p(`Hi ${escapeHtml(name)},`) +
          p(
            `The Month ${data.month} draw for <strong>${escapeHtml(data.groupName)}</strong> currently has ${data.presentCount} of ${data.quorumRequired} required witnesses checked in. Please confirm attendance so the draw can proceed.`
          ),
        bodyText:
          `Hi ${name},\n\n` +
          `The Month ${data.month} draw for ${data.groupName} currently has ${data.presentCount} of ${data.quorumRequired} required witnesses checked in.`,
        cta: {
          label: 'Confirm witness attendance',
          url: `${appUrl}/member/groups/${encodeURIComponent(data.groupId)}`,
        },
      });
      return { subject, html, text };
    }

    case 'draw_postponed': {
      const data = rawData as EmailTemplateDataMap['draw_postponed'];
      const name = extractFirstName(data.firstName);
      const subject =
        overrideSubject || `Draw postponed: ${data.groupName} (Month ${data.month})`;
      const rows = [
        { label: 'Chit group', value: data.groupName },
        { label: 'Cycle month', value: `Month ${data.month}` },
        { label: 'Reason', value: data.reason },
        ...(data.rescheduledTimeIst
          ? [{ label: 'New scheduled time (IST)', value: data.rescheduledTimeIst }]
          : []),
      ];
      const { html, text } = renderSharedLayout({
        preheader: `Month ${data.month} draw for ${data.groupName} has been postponed.`,
        heading: `Month ${data.month} draw postponed`,
        bodyHtml:
          p(`Hi ${escapeHtml(name)},`) +
          p(
            `The Month ${data.month} draw for <strong>${escapeHtml(data.groupName)}</strong> has been postponed.`
          ) +
          renderSummaryRowsHtml(rows),
        bodyText:
          `Hi ${name},\n\n` +
          `The Month ${data.month} draw for ${data.groupName} has been postponed.\n\n` +
          rows.map((r) => `${r.label}: ${r.value}`).join('\n'),
        cta: {
          label: 'View group schedule',
          url: `${appUrl}/member/groups/${encodeURIComponent(data.groupId)}`,
        },
      });
      return { subject, html, text };
    }

    case 'draw_voided': {
      const data = rawData as EmailTemplateDataMap['draw_voided'];
      const name = extractFirstName(data.firstName);
      const subject =
        overrideSubject || `Draw voided by admin: ${data.groupName} (Month ${data.month})`;
      const { html, text } = renderSharedLayout({
        preheader: `The Month ${data.month} draw for ${data.groupName} was voided.`,
        heading: `Month ${data.month} draw voided`,
        bodyHtml:
          p(`Hi ${escapeHtml(name)},`) +
          p(
            `An ApnaChit administrator has voided the Month ${data.month} draw for <strong>${escapeHtml(data.groupName)}</strong>.`
          ) +
          `<div style="margin:16px 0;padding:14px 16px;background-color:#fef2f2;border:1px solid #fecaca;border-radius:8px;font-size:14px;line-height:22px;color:#7f1d1d;"><strong style="display:block;margin-bottom:4px;color:#991b1b;">Reason</strong>${escapeHtmlMultiline(data.reason)}</div>` +
          p('Your organizer will schedule a fresh draw shortly.'),
        bodyText:
          `Hi ${name},\n\n` +
          `An ApnaChit administrator has voided the Month ${data.month} draw for ${data.groupName}.\n\n` +
          `Reason: ${data.reason}`,
        cta: {
          label: 'View group draws',
          url: `${appUrl}/member/groups/${encodeURIComponent(data.groupId)}`,
        },
      });
      return { subject, html, text };
    }

    case 'admin_draw_alert': {
      const data = rawData as EmailTemplateDataMap['admin_draw_alert'];
      const subject =
        overrideSubject ||
        `[Admin Alert] Draw issue in ${data.groupName} (Month ${data.month})`;
      const rows = [
        { label: 'Chit group', value: `${data.groupName} (${data.groupId})` },
        { label: 'Cycle month', value: `Month ${data.month}` },
        {
          label: 'Alert type',
          value:
            data.alertType === 'balance_check_failed'
              ? 'Settlement balance invariant failed'
              : 'Draw stuck open > 15 minutes past close',
        },
      ];
      const { html, text } = renderSharedLayout({
        preheader: `Admin attention required for ${data.groupName} Month ${data.month} draw.`,
        heading: 'Admin draw alert',
        bodyHtml:
          p('Hello Admin,') +
          p('An automated draw check requires your immediate attention:') +
          renderSummaryRowsHtml(rows) +
          `<div style="margin:16px 0;padding:14px 16px;background-color:#fffbeb;border:1px solid #fde68a;border-radius:8px;font-size:14px;line-height:22px;color:#78350f;">${escapeHtmlMultiline(data.details)}</div>`,
        bodyText:
          'Hello Admin,\n\n' +
          'An automated draw check requires your immediate attention:\n\n' +
          rows.map((r) => `${r.label}: ${r.value}`).join('\n') +
          `\n\nDetails:\n${data.details}`,
        cta: {
          label: 'Open Admin Draws Monitor',
          url: `${appUrl}/admin/draws`,
        },
      });
      return { subject, html, text };
    }
  }
}
