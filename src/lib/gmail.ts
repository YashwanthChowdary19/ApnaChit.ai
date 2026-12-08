/**
 * Client-side Gmail REST API v1 wrapper.
 * Uses the in-memory Google OAuth access token via Authorization: Bearer headers.
 */

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

export class GmailAuthError extends Error {
  readonly status: number;

  constructor(message: string, status = 401) {
    super(message);
    this.name = 'GmailAuthError';
    this.status = status;
  }
}

export class GmailApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'GmailApiError';
    this.status = status;
  }
}

export interface GmailProfile {
  emailAddress: string;
  messagesTotal: number;
  threadsTotal: number;
  historyId: string;
}

export interface GmailLabel {
  id: string;
  name: string;
  type?: string;
  messagesTotal?: number;
  messagesUnread?: number;
}

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  labelIds: string[];
  snippet: string;
  internalDate: string;
  from: string;
  to: string;
  cc: string;
  subject: string;
  dateHeader: string;
  messageIdHeader: string;
  isUnread: boolean;
}

export interface GmailMessageDetail extends GmailMessageSummary {
  bodyText: string;
  attachmentNames: string[];
}

export interface ListGmailMessagesResult {
  messages: GmailMessageSummary[];
  nextPageToken: string | null;
  resultSizeEstimate: number;
}

export interface ComposeGmailInput {
  to: string;
  cc?: string;
  subject: string;
  body: string;
  threadId?: string;
  inReplyTo?: string;
}

interface RawGmailHeader {
  name?: string;
  value?: string;
}

interface RawGmailPart {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: RawGmailHeader[];
  body?: {
    size?: number;
    data?: string;
    attachmentId?: string;
  };
  parts?: RawGmailPart[];
}

interface RawGmailMessage {
  id?: string;
  threadId?: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: RawGmailPart;
}

function getHeaderValue(headers: RawGmailHeader[] | undefined, name: string): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  const match = headers.find((h) => h.name?.toLowerCase() === target);
  return match?.value?.trim() ?? '';
}

function decodeBase64UrlToUtf8(input: string): string {
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const padLength = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + '='.repeat(padLength);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

function encodeUtf8ToBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Strips CR/LF characters from RFC 2822 headers to prevent MIME header injection.
 */
function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

/**
 * Encodes non-ASCII header values using RFC 2047 UTF-8 Base64 words so Indian currency symbols
 * like ₹ and Unicode names render reliably across email clients.
 */
function encodeMimeHeaderValue(value: string): string {
  const clean = sanitizeHeaderValue(value);
  if (!clean) return '';
  const isAsciiOnly = /^[\x20-\x7E]*$/.test(clean);
  if (isAsciiOnly) return clean;
  const bytes = new TextEncoder().encode(clean);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

/**
 * Converts HTML email content into clean plain text without ever injecting raw HTML into the DOM.
 */
function htmlToSafePlainText(html: string): string {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    doc.querySelectorAll('script, style, noscript, iframe, object').forEach((node) => {
      node.remove();
    });
    doc.querySelectorAll('br').forEach((br) => {
      br.replaceWith('\n');
    });
    doc.querySelectorAll('p, div, li, tr, h1, h2, h3, h4, h5, h6').forEach((el) => {
      el.append('\n');
    });
    const rawText = doc.body?.textContent ?? '';
    return rawText
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  } catch {
    return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }
}

function decodeHtmlEntities(text: string): string {
  if (!text) return '';
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(text, 'text/html');
    return doc.documentElement.textContent ?? text;
  } catch {
    return text;
  }
}

function extractBodyAndAttachments(payload: RawGmailPart | undefined): {
  bodyText: string;
  attachmentNames: string[];
} {
  const plainParts: string[] = [];
  const htmlParts: string[] = [];
  const attachmentNames: string[] = [];

  const walk = (part: RawGmailPart | undefined) => {
    if (!part) return;
    if (part.filename && part.filename.trim()) {
      attachmentNames.push(part.filename.trim());
    }

    const mimeType = (part.mimeType ?? '').toLowerCase();
    if (part.body?.data) {
      if (mimeType === 'text/plain') {
        const decoded = decodeBase64UrlToUtf8(part.body.data).trim();
        if (decoded) plainParts.push(decoded);
      } else if (mimeType === 'text/html') {
        const decoded = decodeBase64UrlToUtf8(part.body.data).trim();
        if (decoded) htmlParts.push(decoded);
      }
    }

    if (Array.isArray(part.parts)) {
      for (const child of part.parts) {
        walk(child);
      }
    }
  };

  walk(payload);

  if (plainParts.length > 0) {
    return {
      bodyText: plainParts.join('\n\n').trim(),
      attachmentNames,
    };
  }

  if (htmlParts.length > 0) {
    return {
      bodyText: htmlToSafePlainText(htmlParts.join('\n\n')),
      attachmentNames,
    };
  }

  return { bodyText: '', attachmentNames };
}

function mapSummary(raw: RawGmailMessage): GmailMessageSummary {
  const headers = raw.payload?.headers;
  const labelIds = Array.isArray(raw.labelIds) ? raw.labelIds : [];
  const internalMs = Number(raw.internalDate);
  const internalDate =
    Number.isFinite(internalMs) && internalMs > 0
      ? new Date(internalMs).toISOString()
      : new Date().toISOString();

  return {
    id: raw.id ?? '',
    threadId: raw.threadId ?? '',
    labelIds,
    snippet: decodeHtmlEntities(raw.snippet ?? ''),
    internalDate,
    from: getHeaderValue(headers, 'From') || '(Unknown sender)',
    to: getHeaderValue(headers, 'To'),
    cc: getHeaderValue(headers, 'Cc'),
    subject: getHeaderValue(headers, 'Subject') || '(No subject)',
    dateHeader: getHeaderValue(headers, 'Date'),
    messageIdHeader: getHeaderValue(headers, 'Message-ID'),
    isUnread: labelIds.includes('UNREAD'),
  };
}

async function gmailFetch<T>(
  accessToken: string,
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const response = await fetch(`${GMAIL_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers ?? {}),
    },
  });

  if (response.ok) {
    if (response.status === 204) {
      return undefined as T;
    }
    return (await response.json()) as T;
  }

  let apiMessage = `Gmail request failed (${response.status})`;
  let apiReason = '';
  try {
    const errJson = (await response.json()) as {
      error?: {
        message?: string;
        errors?: Array<{ reason?: string; message?: string }>;
      };
    };
    if (errJson.error?.message) {
      apiMessage = errJson.error.message;
    }
    apiReason = errJson.error?.errors?.[0]?.reason ?? '';
  } catch {
    // Fallback to generic HTTP message
  }

  if (
    response.status === 401 ||
    (response.status === 403 &&
      (apiReason === 'insufficientPermissions' ||
        apiReason === 'authError' ||
        apiMessage.toLowerCase().includes('insufficient') ||
        apiMessage.toLowerCase().includes('invalid credentials')))
  ) {
    throw new GmailAuthError(
      'Your Gmail session expired or needs permissions. Please reconnect your Google account.',
      response.status
    );
  }

  throw new GmailApiError(apiMessage, response.status);
}

function buildRawMimeMessage(input: ComposeGmailInput): string {
  const to = sanitizeHeaderValue(input.to);
  const cc = input.cc ? sanitizeHeaderValue(input.cc) : '';
  const subject = encodeMimeHeaderValue(input.subject);
  const inReplyTo = input.inReplyTo ? sanitizeHeaderValue(input.inReplyTo) : '';

  if (!to) {
    throw new Error('Recipient email address is required.');
  }

  const lines: string[] = [
    `To: ${to}`,
    ...(cc ? [`Cc: ${cc}`] : []),
    `Subject: ${subject}`,
    ...(inReplyTo ? [`In-Reply-To: ${inReplyTo}`, `References: ${inReplyTo}`] : []),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    input.body.replace(/\r?\n/g, '\r\n'),
  ];

  return encodeUtf8ToBase64Url(lines.join('\r\n'));
}

export async function fetchGmailProfile(accessToken: string): Promise<GmailProfile> {
  return gmailFetch<GmailProfile>(accessToken, '/profile');
}

export async function fetchGmailLabels(accessToken: string): Promise<GmailLabel[]> {
  const data = await gmailFetch<{ labels?: GmailLabel[] }>(accessToken, '/labels');
  return Array.isArray(data.labels) ? data.labels : [];
}

export async function listGmailMessages(
  accessToken: string,
  options: {
    labelId?: string;
    query?: string;
    maxResults?: number;
    pageToken?: string;
  } = {}
): Promise<ListGmailMessagesResult> {
  const params = new URLSearchParams();
  params.set('maxResults', String(options.maxResults ?? 15));
  if (options.labelId && options.labelId !== 'ALL') {
    params.set('labelIds', options.labelId);
  }
  if (options.query && options.query.trim()) {
    params.set('q', options.query.trim());
  }
  if (options.pageToken) {
    params.set('pageToken', options.pageToken);
  }

  const listData = await gmailFetch<{
    messages?: Array<{ id: string; threadId: string }>;
    nextPageToken?: string;
    resultSizeEstimate?: number;
  }>(accessToken, `/messages?${params.toString()}`);

  const refs = Array.isArray(listData.messages) ? listData.messages : [];
  if (refs.length === 0) {
    return {
      messages: [],
      nextPageToken: null,
      resultSizeEstimate: listData.resultSizeEstimate ?? 0,
    };
  }

  const metadataParams =
    'format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Subject&metadataHeaders=Date&metadataHeaders=Message-ID';

  // Fetch metadata in small parallel batches to stay responsive and polite to API quotas
  const hydrated: GmailMessageSummary[] = [];
  const batchSize = 8;
  for (let i = 0; i < refs.length; i += batchSize) {
    const chunk = refs.slice(i, i + batchSize);
    const results = await Promise.all(
      chunk.map((ref) =>
        gmailFetch<RawGmailMessage>(
          accessToken,
          `/messages/${encodeURIComponent(ref.id)}?${metadataParams}`
        )
      )
    );
    for (const raw of results) {
      hydrated.push(mapSummary(raw));
    }
  }

  return {
    messages: hydrated,
    nextPageToken: listData.nextPageToken ?? null,
    resultSizeEstimate: listData.resultSizeEstimate ?? hydrated.length,
  };
}

export async function fetchGmailMessageDetail(
  accessToken: string,
  messageId: string
): Promise<GmailMessageDetail> {
  const raw = await gmailFetch<RawGmailMessage>(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}?format=full`
  );
  const summary = mapSummary(raw);
  const { bodyText, attachmentNames } = extractBodyAndAttachments(raw.payload);

  return {
    ...summary,
    bodyText: bodyText || summary.snippet || '(This email has no text body.)',
    attachmentNames,
  };
}

export async function sendGmailMessage(
  accessToken: string,
  input: ComposeGmailInput
): Promise<{ id: string; threadId: string }> {
  const raw = buildRawMimeMessage(input);
  const payload: { raw: string; threadId?: string } = { raw };
  if (input.threadId) {
    payload.threadId = input.threadId;
  }
  return gmailFetch<{ id: string; threadId: string }>(accessToken, '/messages/send', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function createGmailDraft(
  accessToken: string,
  input: ComposeGmailInput
): Promise<{ id: string }> {
  const raw = buildRawMimeMessage(input);
  const message: { raw: string; threadId?: string } = { raw };
  if (input.threadId) {
    message.threadId = input.threadId;
  }
  return gmailFetch<{ id: string }>(accessToken, '/drafts', {
    method: 'POST',
    body: JSON.stringify({ message }),
  });
}

export async function trashGmailMessage(
  accessToken: string,
  messageId: string
): Promise<void> {
  await gmailFetch(accessToken, `/messages/${encodeURIComponent(messageId)}/trash`, {
    method: 'POST',
  });
}

export async function modifyGmailMessageLabels(
  accessToken: string,
  messageId: string,
  changes: { addLabelIds?: string[]; removeLabelIds?: string[] }
): Promise<void> {
  await gmailFetch(accessToken, `/messages/${encodeURIComponent(messageId)}/modify`, {
    method: 'POST',
    body: JSON.stringify(changes),
  });
}

/**
 * Extracts a clean email address from a header like "Ramesh Kumar <ramesh@example.com>".
 */
export function extractEmailAddress(headerValue: string): string {
  const angleMatch = headerValue.match(/<([^>]+)>/);
  if (angleMatch?.[1]) {
    return angleMatch[1].trim();
  }
  return headerValue.trim();
}

/**
 * Extracts a display name from a From header like '"Ramesh Kumar" <ramesh@example.com>'.
 */
export function formatSenderName(headerValue: string): string {
  const trimmed = headerValue.trim();
  const angleIndex = trimmed.indexOf('<');
  if (angleIndex > 0) {
    const name = trimmed.slice(0, angleIndex).trim().replace(/^["']|["']$/g, '');
    if (name) return name;
  }
  return trimmed.replace(/[<>]/g, '') || '(Unknown sender)';
}
