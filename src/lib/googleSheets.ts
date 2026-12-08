import type { UserProfile } from '../types/dashboard';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export const MEMBER_PROFILE_SHEET_HEADERS = [
  'Member ID',
  'Full Name',
  'Email',
  'Phone',
  'Date of Birth',
  'Occupation',
  'Address',
  'City',
  'State',
  'PIN Code',
  'Nominee Name',
  'Nominee Relationship',
  'Nominee Phone',
  'Role',
  'KYC Status',
  'Account Status',
  'Joined At',
  'Last Synced At',
] as const;

export interface SheetTabInfo {
  sheetId: number;
  title: string;
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  sheets: SheetTabInfo[];
}

export interface UpsertMemberProfilesResult {
  updatedCount: number;
  appendedCount: number;
  syncedAt: string;
}

export class GoogleSheetsApiError extends Error {
  status: number;
  isAuthError: boolean;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'GoogleSheetsApiError';
    this.status = status;
    this.isAuthError = status === 401 || status === 403;
  }
}

/**
 * Extracts a Google Spreadsheet ID from either a raw ID or a full Google Sheets URL.
 */
export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }

  if (/^[a-zA-Z0-9_-]{15,128}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

function quoteSheetName(sheetTitle: string): string {
  return `'${sheetTitle.replace(/'/g, "''")}'`;
}

async function sheetsFetch<T>(
  accessToken: string,
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const response = await fetch(`${SHEETS_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });

  if (!response.ok) {
    let message = `Google Sheets request failed (${response.status}).`;
    try {
      const payload = (await response.json()) as {
        error?: { message?: string; status?: string };
      };
      if (payload.error?.message) {
        message = payload.error.message;
      }
    } catch {
      // Fall back to default status message
    }
    if (response.status === 401) {
      message =
        'Your Google Sheets session expired. Please reconnect Google Sheets and try again.';
    } else if (response.status === 403) {
      message =
        'Google Sheets permission is missing or you do not have edit access to this spreadsheet. Please reconnect Google Sheets and grant spreadsheet access.';
    } else if (response.status === 404) {
      message =
        'Spreadsheet not found. Please check the Spreadsheet ID or URL and verify you have access.';
    }
    throw new GoogleSheetsApiError(message, response.status);
  }

  return (await response.json()) as T;
}

interface RawSpreadsheetResponse {
  spreadsheetId: string;
  spreadsheetUrl?: string;
  properties?: { title?: string };
  sheets?: Array<{
    properties?: {
      sheetId?: number;
      title?: string;
    };
  }>;
}

function parseMetadata(raw: RawSpreadsheetResponse): SpreadsheetMetadata {
  const spreadsheetId = raw.spreadsheetId;
  const spreadsheetUrl =
    raw.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
  const title = raw.properties?.title || 'ApnaChit Member Profiles';
  const sheets: SheetTabInfo[] = (raw.sheets || [])
    .map((sheet) => ({
      sheetId: typeof sheet.properties?.sheetId === 'number' ? sheet.properties.sheetId : 0,
      title: sheet.properties?.title || '',
    }))
    .filter((sheet) => sheet.title.length > 0);

  return {
    spreadsheetId,
    spreadsheetUrl,
    title,
    sheets,
  };
}

/**
 * Fetches spreadsheet metadata including the real tab names (never assumes "Sheet1").
 */
export async function fetchSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMetadata> {
  const raw = await sheetsFetch<RawSpreadsheetResponse>(
    accessToken,
    `/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title)`
  );
  return parseMetadata(raw);
}

/**
 * Creates a brand-new Google Spreadsheet with a "Member Profiles" tab and header row.
 */
export async function createMemberProfilesSpreadsheet(
  accessToken: string,
  title = 'ApnaChit Member Profiles'
): Promise<SpreadsheetMetadata> {
  const safeTitle = title.trim() || 'ApnaChit Member Profiles';
  const raw = await sheetsFetch<RawSpreadsheetResponse>(accessToken, '', {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        title: safeTitle,
      },
      sheets: [
        {
          properties: {
            title: 'Member Profiles',
            gridProperties: {
              frozenRowCount: 1,
            },
          },
        },
      ],
    }),
  });

  const metadata = parseMetadata(raw);
  const firstSheet = metadata.sheets[0];
  if (firstSheet) {
    const headerRange = `${quoteSheetName(firstSheet.title)}!A1:R1`;
    await sheetsFetch(
      accessToken,
      `/${encodeURIComponent(metadata.spreadsheetId)}/values/${encodeURIComponent(headerRange)}?valueInputOption=USER_ENTERED`,
      {
        method: 'PUT',
        body: JSON.stringify({
          range: headerRange,
          majorDimension: 'ROWS',
          values: [[...MEMBER_PROFILE_SHEET_HEADERS]],
        }),
      }
    );

    // Best-effort bold header styling
    try {
      await sheetsFetch(
        accessToken,
        `/${encodeURIComponent(metadata.spreadsheetId)}:batchUpdate`,
        {
          method: 'POST',
          body: JSON.stringify({
            requests: [
              {
                repeatCell: {
                  range: {
                    sheetId: firstSheet.sheetId,
                    startRowIndex: 0,
                    endRowIndex: 1,
                    startColumnIndex: 0,
                    endColumnIndex: MEMBER_PROFILE_SHEET_HEADERS.length,
                  },
                  cell: {
                    userEnteredFormat: {
                      backgroundColor: { red: 0.043, green: 0.231, blue: 0.549 },
                      textFormat: {
                        bold: true,
                        foregroundColor: { red: 1, green: 1, blue: 1 },
                      },
                    },
                  },
                  fields: 'userEnteredFormat(backgroundColor,textFormat)',
                },
              },
            ],
          }),
        }
      );
    } catch {
      // Styling is optional; keep created spreadsheet usable
    }
  }

  return metadata;
}

function buildProfileRow(profile: UserProfile, syncedAtIso: string): string[] {
  return [
    profile.uid,
    profile.displayName || '',
    profile.email || '',
    profile.phone || '',
    profile.dateOfBirth || '',
    profile.occupation || '',
    profile.address || '',
    profile.city || '',
    profile.state || '',
    profile.pincode || '',
    profile.nomineeName || '',
    profile.nomineeRelationship || '',
    profile.nomineePhone || '',
    profile.role,
    profile.kycStatus,
    profile.disabled ? 'Disabled' : 'Active',
    profile.createdAt || '',
    syncedAtIso,
  ];
}

/**
 * Upserts one or more member profiles into the specified spreadsheet tab.
 * Matches existing rows by Member ID (Column A) so repeated syncs update in place
 * without creating duplicate rows.
 */
export async function upsertMemberProfilesToSheet(
  accessToken: string,
  params: {
    spreadsheetId: string;
    sheetTitle: string;
    profiles: UserProfile[];
  }
): Promise<UpsertMemberProfilesResult> {
  const { spreadsheetId, sheetTitle, profiles } = params;
  const syncedAt = new Date().toISOString();
  if (profiles.length === 0) {
    return { updatedCount: 0, appendedCount: 0, syncedAt };
  }

  const quotedTab = quoteSheetName(sheetTitle);
  const readRange = `${quotedTab}!A1:R`;

  const existingRes = await sheetsFetch<{ values?: string[][] }>(
    accessToken,
    `/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(readRange)}`
  );

  const existingRows = existingRes.values || [];
  const hasHeader =
    existingRows.length > 0 &&
    (existingRows[0]?.[0] || '').trim().toLowerCase() === 'member id';

  if (existingRows.length === 0) {
    const headerRange = `${quotedTab}!A1:R1`;
    await sheetsFetch(
      accessToken,
      `/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(headerRange)}?valueInputOption=USER_ENTERED`,
      {
        method: 'PUT',
        body: JSON.stringify({
          range: headerRange,
          majorDimension: 'ROWS',
          values: [[...MEMBER_PROFILE_SHEET_HEADERS]],
        }),
      }
    );
  } else if (!hasHeader) {
    // Existing non-empty sheet without our header in row 1: prepend headers only if row 1 is blank
    const row1Blank = existingRows[0].every((cell) => !cell || cell.trim() === '');
    if (row1Blank) {
      const headerRange = `${quotedTab}!A1:R1`;
      await sheetsFetch(
        accessToken,
        `/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(headerRange)}?valueInputOption=USER_ENTERED`,
        {
          method: 'PUT',
          body: JSON.stringify({
            range: headerRange,
            majorDimension: 'ROWS',
            values: [[...MEMBER_PROFILE_SHEET_HEADERS]],
          }),
        }
      );
    }
  }

  const existingRowByUid = new Map<string, number>();
  for (let i = 1; i < existingRows.length; i += 1) {
    const uidCell = (existingRows[i]?.[0] || '').trim();
    if (uidCell && !existingRowByUid.has(uidCell)) {
      existingRowByUid.set(uidCell, i + 1); // 1-based sheet row number
    }
  }

  const updateData: Array<{ range: string; values: string[][] }> = [];
  const rowsToAppend: string[][] = [];

  for (const profile of profiles) {
    const rowValues = buildProfileRow(profile, syncedAt);
    const existingRowNumber = existingRowByUid.get(profile.uid);
    if (existingRowNumber) {
      updateData.push({
        range: `${quotedTab}!A${existingRowNumber}:R${existingRowNumber}`,
        values: [rowValues],
      });
    } else {
      rowsToAppend.push(rowValues);
    }
  }

  if (updateData.length > 0) {
    await sheetsFetch(
      accessToken,
      `/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: updateData,
        }),
      }
    );
  }

  if (rowsToAppend.length > 0) {
    const appendRange = `${quotedTab}!A:R`;
    await sheetsFetch(
      accessToken,
      `/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(appendRange)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      {
        method: 'POST',
        body: JSON.stringify({
          majorDimension: 'ROWS',
          values: rowsToAppend,
        }),
      }
    );
  }

  return {
    updatedCount: updateData.length,
    appendedCount: rowsToAppend.length,
    syncedAt,
  };
}
