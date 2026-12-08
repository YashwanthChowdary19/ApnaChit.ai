import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  Plus,
  RefreshCw,
  Unlink,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { updateOwnGoogleSheetLink } from '../lib/firebase';
import { formatDateTime } from '../lib/format';
import {
  createMemberProfilesSpreadsheet,
  extractSpreadsheetId,
  fetchSpreadsheetMetadata,
  GoogleSheetsApiError,
  upsertMemberProfilesToSheet,
  type SpreadsheetMetadata,
} from '../lib/googleSheets';
import type { UserProfile } from '../types/dashboard';
import { Button } from './Button';
import { ConfirmDialog } from './ConfirmDialog';
import { FormField, INPUT_CLASS, SELECT_CLASS } from './FormField';
import { GoogleSignInButton } from './GoogleSignInButton';
import { useToast } from './Toast';

export interface GoogleSheetsSyncPanelProps {
  mode: 'member' | 'admin';
  profiles: UserProfile[];
  /** Optional callback executed before writing to Sheets (e.g. to persist unsaved form changes to Firestore first). */
  onBeforeSync?: () => Promise<UserProfile[] | null>;
  /** Optional compact styling when rendered inside a modal. */
  embedded?: boolean;
}

type PendingSheetAction =
  | { type: 'create'; title: string }
  | { type: 'sync'; spreadsheet: SpreadsheetMetadata; tabTitle: string; count: number };

export function GoogleSheetsSyncPanel({
  mode,
  profiles,
  onBeforeSync,
  embedded = false,
}: GoogleSheetsSyncPanelProps) {
  const {
    user,
    userProfile,
    googleAccessToken,
    connectGoogleSheets,
    clearGoogleAccessToken,
  } = useAuth();
  const { showToast } = useToast();

  const [newSheetTitle, setNewSheetTitle] = useState(
    mode === 'admin' ? 'ApnaChit Members Directory' : 'ApnaChit Member Profile'
  );
  const [linkInput, setLinkInput] = useState('');
  const [spreadsheet, setSpreadsheet] = useState<SpreadsheetMetadata | null>(null);
  const [selectedTab, setSelectedTab] = useState('');
  const [isLoadingMeta, setIsLoadingMeta] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>(
    userProfile?.googleSheetLastSyncedAt || ''
  );
  const [pendingAction, setPendingAction] = useState<PendingSheetAction | null>(null);

  useEffect(() => {
    if (userProfile?.googleSheetLastSyncedAt) {
      setLastSyncedAt(userProfile.googleSheetLastSyncedAt);
    }
  }, [userProfile?.googleSheetLastSyncedAt]);

  const handleApiError = useCallback(
    (err: unknown, fallbackMessage: string) => {
      if (err instanceof GoogleSheetsApiError && err.isAuthError) {
        clearGoogleAccessToken();
        setSheetError(err.message);
        showToast({
          variant: 'error',
          title: 'Google Sheets permission required',
          description: err.message,
        });
        return;
      }
      const message = err instanceof Error ? err.message : fallbackMessage;
      setSheetError(message);
      showToast({
        variant: 'error',
        title: 'Google Sheets error',
        description: message,
      });
    },
    [clearGoogleAccessToken, showToast]
  );

  // Auto-load metadata for a previously connected Google Sheet when token is available
  useEffect(() => {
    const savedId = userProfile?.googleSheetId;
    if (!googleAccessToken || !savedId || spreadsheet?.spreadsheetId === savedId) {
      return;
    }

    let cancelled = false;
    setIsLoadingMeta(true);
    setSheetError(null);

    void fetchSpreadsheetMetadata(googleAccessToken, savedId)
      .then((meta) => {
        if (cancelled) return;
        setSpreadsheet(meta);
        const preferredTab = userProfile?.googleSheetTab;
        const matchingTab = meta.sheets.find((s) => s.title === preferredTab);
        setSelectedTab(matchingTab?.title || meta.sheets[0]?.title || '');
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof GoogleSheetsApiError && err.isAuthError) {
          clearGoogleAccessToken();
        }
        setSheetError(
          err instanceof Error
            ? err.message
            : 'Unable to load your saved Google Sheet metadata.'
        );
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingMeta(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    googleAccessToken,
    userProfile?.googleSheetId,
    userProfile?.googleSheetTab,
    spreadsheet?.spreadsheetId,
    clearGoogleAccessToken,
  ]);

  const handleConnect = async () => {
    setSheetError(null);
    const token = await connectGoogleSheets();
    if (token) {
      showToast({
        variant: 'success',
        title: 'Google Sheets connected',
        description: 'You can now create a spreadsheet or connect an existing one to sync member profiles.',
      });
    }
  };

  const handleLoadExistingSheet = async () => {
    if (!googleAccessToken) return;
    setSheetError(null);
    const parsedId = extractSpreadsheetId(linkInput);
    if (!parsedId) {
      setSheetError('Please paste a valid Google Sheets URL or Spreadsheet ID.');
      return;
    }

    setIsLoadingMeta(true);
    try {
      const meta = await fetchSpreadsheetMetadata(googleAccessToken, parsedId);
      if (meta.sheets.length === 0) {
        setSheetError('This spreadsheet has no accessible sheet tabs.');
        return;
      }
      const firstTab = meta.sheets[0].title;
      setSpreadsheet(meta);
      setSelectedTab(firstTab);
      setLinkInput('');

      if (user) {
        await updateOwnGoogleSheetLink(user.uid, {
          googleSheetId: meta.spreadsheetId,
          googleSheetUrl: meta.spreadsheetUrl,
          googleSheetTab: firstTab,
        });
      }

      showToast({
        variant: 'success',
        title: 'Spreadsheet linked',
        description: `Connected to "${meta.title}" (${meta.sheets.length} tab${meta.sheets.length === 1 ? '' : 's'} detected).`,
      });
    } catch (err) {
      handleApiError(err, 'Unable to load the specified spreadsheet.');
    } finally {
      setIsLoadingMeta(false);
    }
  };

  const handleSelectTab = async (nextTab: string) => {
    setSelectedTab(nextTab);
    if (user && spreadsheet) {
      try {
        await updateOwnGoogleSheetLink(user.uid, {
          googleSheetId: spreadsheet.spreadsheetId,
          googleSheetUrl: spreadsheet.spreadsheetUrl,
          googleSheetTab: nextTab,
        });
      } catch {
        // Non-blocking preference save
      }
    }
  };

  const handleDisconnectSheet = async () => {
    setSpreadsheet(null);
    setSelectedTab('');
    setSheetError(null);
    if (user) {
      try {
        await updateOwnGoogleSheetLink(user.uid, {
          googleSheetId: '',
          googleSheetUrl: '',
          googleSheetTab: '',
        });
      } catch {
        // Non-blocking
      }
    }
  };

  const handleConfirmAction = async () => {
    if (!pendingAction || !googleAccessToken) return;
    setIsExecuting(true);
    setSheetError(null);

    try {
      if (pendingAction.type === 'create') {
        const created = await createMemberProfilesSpreadsheet(
          googleAccessToken,
          pendingAction.title
        );
        const firstTab = created.sheets[0]?.title || 'Member Profiles';
        setSpreadsheet(created);
        setSelectedTab(firstTab);

        if (user) {
          await updateOwnGoogleSheetLink(user.uid, {
            googleSheetId: created.spreadsheetId,
            googleSheetUrl: created.spreadsheetUrl,
            googleSheetTab: firstTab,
          });
        }

        showToast({
          variant: 'success',
          title: 'Google Sheet created',
          description: `"${created.title}" is ready with column headers on tab "${firstTab}".`,
        });
        setPendingAction(null);
        return;
      }

      let profilesToSync = profiles;
      if (onBeforeSync) {
        const prepared = await onBeforeSync();
        if (!prepared) {
          setPendingAction(null);
          return;
        }
        profilesToSync = prepared;
      }

      if (profilesToSync.length === 0) {
        showToast({
          variant: 'error',
          title: 'Nothing to sync',
          description: 'No member profiles are available to write to Google Sheets.',
        });
        setPendingAction(null);
        return;
      }

      const result = await upsertMemberProfilesToSheet(googleAccessToken, {
        spreadsheetId: pendingAction.spreadsheet.spreadsheetId,
        sheetTitle: pendingAction.tabTitle,
        profiles: profilesToSync,
      });

      setLastSyncedAt(result.syncedAt);
      if (user) {
        await updateOwnGoogleSheetLink(user.uid, {
          googleSheetId: pendingAction.spreadsheet.spreadsheetId,
          googleSheetUrl: pendingAction.spreadsheet.spreadsheetUrl,
          googleSheetTab: pendingAction.tabTitle,
          googleSheetLastSyncedAt: result.syncedAt,
        });
      }

      const summaryParts: string[] = [];
      if (result.appendedCount > 0) {
        summaryParts.push(
          `${result.appendedCount} added`
        );
      }
      if (result.updatedCount > 0) {
        summaryParts.push(
          `${result.updatedCount} updated`
        );
      }

      showToast({
        variant: 'success',
        title: 'Synced to Google Sheets',
        description: `Saved to "${pendingAction.spreadsheet.title}" (${pendingAction.tabTitle}): ${summaryParts.join(', ') || 'up to date'}.`,
      });
      setPendingAction(null);
    } catch (err) {
      handleApiError(err, 'Unable to complete Google Sheets operation.');
      setPendingAction(null);
    } finally {
      setIsExecuting(false);
    }
  };

  return (
    <div className={embedded ? 'space-y-4' : 'space-y-5'}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200"
            aria-hidden="true"
          >
            <FileSpreadsheet className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-base font-semibold text-slate-950">
              {mode === 'admin'
                ? 'Sync member profiles to Google Sheets'
                : 'Google Sheets backup & sync'}
            </h2>
            <p className="mt-1 text-sm text-slate-600 leading-relaxed">
              {mode === 'admin'
                ? `Export and keep ${profiles.length} member profile record${profiles.length === 1 ? '' : 's'} synchronized with a Google Sheet. Existing rows matching Member ID are updated automatically.`
                : 'Keep a live copy of your member profile details in Google Sheets alongside your ApnaChit database record.'}
            </p>
          </div>
        </div>
      </div>

      {sheetError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {sheetError}
        </div>
      )}

      {!googleAccessToken ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium text-slate-900">
              Connect your Google account
            </p>
            <p className="text-xs text-slate-600 mt-0.5">
              Grant Google Sheets access to create a spreadsheet or sync profile details into an existing sheet.
            </p>
          </div>
          <GoogleSignInButton
            label="Connect Google Sheets"
            busyLabel="Connecting…"
            onAction={handleConnect}
          />
        </div>
      ) : (
        <div className="space-y-4">
          {spreadsheet ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-emerald-900">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                    <span className="text-sm font-semibold">{spreadsheet.title}</span>
                  </div>
                  <p className="text-xs text-emerald-800 font-mono break-all">
                    ID: {spreadsheet.spreadsheetId}
                  </p>
                  {lastSyncedAt && (
                    <p className="text-xs text-slate-600">
                      Last synced: {formatDateTime(lastSyncedAt)}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={spreadsheet.spreadsheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors"
                  >
                    <span>Open sheet</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleDisconnectSheet()}
                    leftIcon={<Unlink className="h-3.5 w-3.5" />}
                  >
                    Change sheet
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                <FormField
                  id={`sheets-tab-${mode}`}
                  label="Destination sheet tab"
                  hint="Loaded directly from your spreadsheet metadata"
                >
                  <select
                    id={`sheets-tab-${mode}`}
                    value={selectedTab}
                    onChange={(e) => void handleSelectTab(e.target.value)}
                    className={SELECT_CLASS}
                  >
                    {spreadsheet.sheets.map((tab) => (
                      <option key={tab.sheetId} value={tab.title}>
                        {tab.title}
                      </option>
                    ))}
                  </select>
                </FormField>

                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={!selectedTab || profiles.length === 0 || isExecuting}
                  isLoading={isExecuting}
                  leftIcon={<RefreshCw className="h-4 w-4" />}
                  onClick={() =>
                    setPendingAction({
                      type: 'sync',
                      spreadsheet,
                      tabTitle: selectedTab,
                      count: profiles.length,
                    })
                  }
                >
                  {mode === 'admin'
                    ? `Sync ${profiles.length} member${profiles.length === 1 ? '' : 's'} to Sheet`
                    : 'Sync profile to Sheet'}
                </Button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Option 1: Create a new Google Sheet
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Creates a formatted spreadsheet with headers ready for member profile details.
                  </p>
                </div>
                <FormField id={`new-sheet-title-${mode}`} label="Spreadsheet title">
                  <input
                    id={`new-sheet-title-${mode}`}
                    type="text"
                    maxLength={100}
                    value={newSheetTitle}
                    onChange={(e) => setNewSheetTitle(e.target.value)}
                    className={INPUT_CLASS}
                    placeholder="ApnaChit Member Profiles"
                  />
                </FormField>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  isLoading={isExecuting}
                  leftIcon={<Plus className="h-4 w-4" />}
                  onClick={() =>
                    setPendingAction({
                      type: 'create',
                      title: newSheetTitle.trim() || 'ApnaChit Member Profiles',
                    })
                  }
                >
                  Create Google Sheet
                </Button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Option 2: Link an existing Google Sheet
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Paste a spreadsheet URL or ID you have edit permission for.
                  </p>
                </div>
                <FormField id={`link-sheet-input-${mode}`} label="Spreadsheet URL or ID">
                  <input
                    id={`link-sheet-input-${mode}`}
                    type="text"
                    value={linkInput}
                    onChange={(e) => setLinkInput(e.target.value)}
                    className={INPUT_CLASS}
                    placeholder="https://docs.google.com/spreadsheets/d/…"
                  />
                </FormField>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  isLoading={isLoadingMeta}
                  disabled={!linkInput.trim()}
                  leftIcon={<Link2 className="h-4 w-4" />}
                  onClick={() => void handleLoadExistingSheet()}
                >
                  Load spreadsheet tabs
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(pendingAction)}
        onClose={() => setPendingAction(null)}
        onConfirm={() => void handleConfirmAction()}
        isLoading={isExecuting}
        title={
          pendingAction?.type === 'create'
            ? 'Create new Google Sheet?'
            : 'Write member profile data to Google Sheets?'
        }
        description={
          pendingAction?.type === 'create'
            ? `This will create a new Google Sheet titled "${pendingAction.title}" in your Google Drive with a "Member Profiles" tab and 18 profile column headers.`
            : pendingAction?.type === 'sync'
              ? mode === 'admin'
                ? `This will write ${pendingAction.count} member profile record${pendingAction.count === 1 ? '' : 's'} into "${pendingAction.spreadsheet.title}" (tab "${pendingAction.tabTitle}"). Rows matching an existing Member ID will be updated in place and new members will be appended.`
                : `This will save your latest profile details to ApnaChit and write your record (${profiles[0]?.displayName || userProfile?.displayName || 'Member'}) into "${pendingAction.spreadsheet.title}" (tab "${pendingAction.tabTitle}"). If your Member ID already exists in this tab, your row will be updated in place.`
              : ''
        }
        confirmLabel={
          pendingAction?.type === 'create' ? 'Create spreadsheet' : 'Confirm & sync'
        }
      />
    </div>
  );
}
