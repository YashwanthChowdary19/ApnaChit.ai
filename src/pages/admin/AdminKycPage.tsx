import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  Check,
  Download,
  Eye,
  FileText,
  HelpCircle,
  X,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { SELECT_CLASS, TEXTAREA_CLASS } from '../../components/FormField';
import { Modal } from '../../components/Modal';
import { Skeleton } from '../../components/Skeleton';
import { StatusBadge } from '../../components/StatusBadge';
import { useToast } from '../../components/Toast';
import { useAuth } from '../../hooks/useAuth';
import {
  adminReviewKycSubmission,
  fetchKycDocuments,
  subscribeAllKycSubmissions,
} from '../../lib/dashboardApi';
import { formatDate, formatNumber, useFormatSettings } from '../../lib/format';
import {
  dataUrlToBlobUrl,
  maskAadhaar,
  maskAccountNumber,
} from '../../lib/kycValidation';
import type {
  KycApplyingAs,
  KycDocumentKey,
  KycDocumentRecord,
  KycSubmission,
} from '../../types/dashboard';

type StatusFilter = 'all' | 'pending' | 'needs_more_info' | 'approved' | 'rejected';
type ApplyingAsFilter = 'all' | KycApplyingAs;
type ReviewActionPanel = 'none' | 'more_info' | 'reject';

const BASE_DOCS: KycDocumentKey[] = [
  'aadhaarPdf',
  'panPdf',
  'selfiePhoto',
  'addressProofPdf',
  'bankProofPdf',
];

export function AdminKycPage() {
  const { t } = useTranslation(['dashboard', 'kyc', 'common', 'errors']);
  useFormatSettings();

  const { user } = useAuth();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [submissions, setSubmissions] = useState<KycSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [applyingAsFilter, setApplyingAsFilter] = useState<ApplyingAsFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  // Review modal state
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [docs, setDocs] = useState<KycDocumentRecord[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docsError, setDocsError] = useState<string | null>(null);
  const [blobUrls, setBlobUrls] = useState<Record<string, string>>({});
  const [previewDocKey, setPreviewDocKey] = useState<KycDocumentKey | null>(null);
  const [revealSensitive, setRevealSensitive] = useState(false);

  // Admin decision state
  const [actionPanel, setActionPanel] = useState<ReviewActionPanel>('none');
  const [requestedDocs, setRequestedDocs] = useState<KycDocumentKey[]>([]);
  const [adminMessage, setAdminMessage] = useState('');
  const [approveConfirmOpen, setApproveConfirmOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const getDocLabel = (key: KycDocumentKey) => t(`kyc:docs.${key}`);

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeAllKycSubmissions(
      (list) => {
        setSubmissions(list);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );
    return unsub;
  }, []);

  // Open modal automatically when navigated via /admin/kyc?uid=...
  const uidParam = searchParams.get('uid');
  useEffect(() => {
    if (uidParam && submissions.some((s) => s.userId === uidParam)) {
      setSelectedUid(uidParam);
    }
  }, [uidParam, submissions]);

  const selectedSubmission = useMemo(
    () => submissions.find((s) => s.userId === selectedUid) ?? null,
    [submissions, selectedUid]
  );

  // Fetch isolated proof documents whenever selectedUid changes, and safely manage Blob URLs
  useEffect(() => {
    if (!selectedUid) {
      setDocs([]);
      setDocsError(null);
      setPreviewDocKey(null);
      setActionPanel('none');
      setRequestedDocs([]);
      setAdminMessage('');
      setRevealSensitive(false);
      return;
    }

    let cancelled = false;
    const createdUrls: string[] = [];
    setDocsLoading(true);
    setDocsError(null);
    setPreviewDocKey(null);
    setActionPanel('none');
    setRequestedDocs([]);
    setAdminMessage('');
    setRevealSensitive(false);

    fetchKycDocuments(selectedUid)
      .then((records) => {
        if (cancelled) return;
        setDocs(records);
        const map: Record<string, string> = {};
        for (const rec of records) {
          const url = dataUrlToBlobUrl(rec.dataUrl);
          if (url) {
            map[rec.docKey] = url;
            createdUrls.push(url);
          }
        }
        setBlobUrls(map);
      })
      .catch((err) => {
        if (cancelled) return;
        setDocsError(err instanceof Error ? err.message : t('errors:genericTitle'));
      })
      .finally(() => {
        if (!cancelled) setDocsLoading(false);
      });

    return () => {
      cancelled = true;
      for (const url of createdUrls) {
        URL.revokeObjectURL(url);
      }
      setBlobUrls({});
    };
  }, [selectedUid, t]);

  const closeModal = () => {
    setSelectedUid(null);
    if (searchParams.has('uid')) {
      const next = new URLSearchParams(searchParams);
      next.delete('uid');
      setSearchParams(next, { replace: true });
    }
  };

  const filteredSubmissions = useMemo(() => {
    return submissions.filter((s) => {
      if (applyingAsFilter !== 'all' && s.applyingAs !== applyingAsFilter) return false;
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      return true;
    });
  }, [submissions, applyingAsFilter, statusFilter]);

  const toggleRequestedDoc = (docKey: KycDocumentKey) => {
    setRequestedDocs((prev) =>
      prev.includes(docKey) ? prev.filter((k) => k !== docKey) : [...prev, docKey]
    );
  };

  const handleDecision = async (decision: 'approved' | 'rejected' | 'needs_more_info') => {
    if (!selectedSubmission || !user?.uid) return;

    if (decision === 'needs_more_info' && requestedDocs.length === 0 && !adminMessage.trim()) {
      showToast({
        variant: 'error',
        title: t('kyc:statusCards.requestedDocs'),
        description: t('kyc:statusCards.adminNotes'),
      });
      return;
    }

    if (decision === 'rejected' && !adminMessage.trim()) {
      showToast({
        variant: 'error',
        title: t('kyc:statusCards.adminNotes'),
        description: t('kyc:banner.rejectedDesc'),
      });
      return;
    }

    setIsSubmitting(true);
    try {
      await adminReviewKycSubmission({
        userId: selectedSubmission.userId,
        adminUid: user.uid,
        decision,
        requestedDocuments: decision === 'needs_more_info' ? requestedDocs : [],
        adminMessage: decision === 'approved' ? '' : adminMessage.trim(),
      });

      showToast({
        variant: 'success',
        title:
          decision === 'approved'
            ? t('kyc:statusCards.approvedTitle')
            : decision === 'needs_more_info'
              ? t('common:status.needsMoreInfo')
              : t('common:status.rejected'),
        description: selectedSubmission.fullName,
      });

      setApproveConfirmOpen(false);
      setActionPanel('none');
      setRequestedDocs([]);
      setAdminMessage('');
    } catch (err) {
      showToast({
        variant: 'error',
        title: t('dashboard:member.profile.updateFailed'),
        description: err instanceof Error ? err.message : t('errors:genericTitle'),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const columns: DataTableColumn<KycSubmission>[] = [
    {
      key: 'applicant',
      header: t('kyc:fields.fullName'),
      sortValue: (s) => s.fullName,
      render: (s) => (
        <div>
          <p className="font-medium text-slate-950">{s.fullName || t('common:notAvailable')}</p>
          <p className="text-xs text-slate-500">{s.email}</p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {s.phone || t('common:notAvailable')}
          </p>
        </div>
      ),
    },
    {
      key: 'applyingAs',
      header: t('kyc:fields.applyingAs'),
      sortValue: (s) => s.applyingAs,
      render: (s) => <StatusBadge status={s.applyingAs} />,
    },
    {
      key: 'status',
      header: t('dashboard:organizer.groups.status'),
      sortValue: (s) => s.status,
      render: (s) => <StatusBadge status={s.status} />,
    },
    {
      key: 'updatedAt',
      header: t('dashboard:organizer.groups.startDate'),
      sortValue: (s) => s.updatedAt,
      render: (s) => (
        <span className="font-mono tabular-nums text-xs text-slate-600">
          {formatDate(s.updatedAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (s) => (
        <Button
          variant="secondary"
          size="sm"
          leftIcon={<Eye className="h-3.5 w-3.5" />}
          onClick={() => setSelectedUid(s.userId)}
        >
          {t('common:actions.view')}
        </Button>
      ),
    },
  ];

  const relevantDocKeys: KycDocumentKey[] =
    selectedSubmission?.applyingAs === 'organizer'
      ? [...BASE_DOCS, 'registrationCertPdf']
      : BASE_DOCS;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-lg font-semibold text-slate-950">
          {t('dashboard:admin.kyc.heading')}
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          {t('dashboard:admin.kyc.subtitle')}
        </p>
      </div>

      {error && (
        <ErrorState compact title={t('errors:genericTitle')} message={error} />
      )}

      <DataTable
        columns={columns}
        data={filteredSubmissions}
        rowKey={(s) => s.userId}
        isLoading={loading}
        searchable
        searchPlaceholder={t('common:table.searchPlaceholder')}
        getSearchText={(s) =>
          `${s.fullName} ${s.email} ${s.phone} ${s.panNumber} ${s.firmName} ${s.applyingAs} ${s.status}`
        }
        headerActions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <label htmlFor="kyc-role-filter" className="text-xs font-medium text-slate-600">
                {t('kyc:fields.applyingAs')}:
              </label>
              <select
                id="kyc-role-filter"
                value={applyingAsFilter}
                onChange={(e) => setApplyingAsFilter(e.target.value as ApplyingAsFilter)}
                className={`${SELECT_CLASS} min-w-[7.5rem] w-auto py-1.5 text-xs`}
              >
                <option value="all">{t('common:actions.all')}</option>
                <option value="member">{t('common:status.member')}</option>
                <option value="organizer">{t('common:status.organizer')}</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <label htmlFor="kyc-status-filter" className="text-xs font-medium text-slate-600">
                {t('dashboard:organizer.groups.status')}:
              </label>
              <select
                id="kyc-status-filter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                className={`${SELECT_CLASS} min-w-[8.5rem] w-auto py-1.5 text-xs`}
              >
                <option value="all">{t('common:actions.all')}</option>
                <option value="pending">{t('common:status.pending')}</option>
                <option value="needs_more_info">{t('common:status.needsMoreInfo')}</option>
                <option value="approved">{t('common:status.approved')}</option>
                <option value="rejected">{t('common:status.rejected')}</option>
              </select>
            </div>
          </div>
        }
        emptyTitle={t('common:table.noRecords')}
        emptyDescription={t('dashboard:admin.kyc.subtitle')}
        caption={t('dashboard:admin.kyc.heading')}
      />

      {/* Full KYC Review Modal */}
      <Modal
        isOpen={Boolean(selectedSubmission)}
        onClose={isSubmitting ? () => {} : closeModal}
        title={
          selectedSubmission
            ? `${t('kyc:title')} — ${selectedSubmission.fullName}`
            : t('kyc:title')
        }
        description={selectedSubmission?.email}
        size="xl"
      >
        {selectedSubmission && (
          <div className="space-y-6">
            {/* Header badges & quick link */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={selectedSubmission.applyingAs} />
                <StatusBadge status={selectedSubmission.status} />
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  {t('kyc:statusCards.submittedOn', {
                    date: formatDate(selectedSubmission.submittedAt),
                  })}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRevealSensitive((prev) => !prev)}
                  className="text-xs font-medium text-brand-700 hover:text-brand-800 underline underline-offset-2 cursor-pointer"
                >
                  {revealSensitive ? t('common:actions.close') : t('common:actions.view')}
                </button>
                {selectedSubmission.applyingAs === 'organizer' && (
                  <Link
                    to="/admin/organizer-requests"
                    onClick={closeModal}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {t('dashboard:nav.organizerRequests')}
                  </Link>
                )}
              </div>
            </div>

            {selectedSubmission.adminMessage && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
                <div>
                  <p className="font-semibold">{t('kyc:statusCards.adminNotes')}</p>
                  <p className="mt-0.5" dir="auto">
                    {selectedSubmission.adminMessage}
                  </p>
                </div>
              </div>
            )}

            {/* Personal, Identity & Bank details */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {t('kyc:steps.personal')}
                </h3>
                <dl className="space-y-1.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">{t('kyc:fields.fullName')}</dt>
                    <dd className="font-medium text-slate-900 text-end">
                      {selectedSubmission.fullName}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">{t('kyc:fields.dateOfBirth')}</dt>
                    <dd className="font-mono tabular-nums text-slate-800">
                      {selectedSubmission.dateOfBirth}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">{t('kyc:fields.phone')}</dt>
                    <dd className="font-mono tabular-nums text-slate-800">
                      {selectedSubmission.phone}
                    </dd>
                  </div>
                  <div className="pt-1 border-t border-slate-100">
                    <dt className="text-slate-500">{t('kyc:fields.address')}</dt>
                    <dd className="mt-0.5 text-slate-800">
                      {selectedSubmission.address}, {selectedSubmission.city},{' '}
                      {selectedSubmission.state} — {selectedSubmission.pincode}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {t('kyc:steps.identity')} · {t('kyc:steps.bank')}
                </h3>
                <dl className="space-y-1.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">{t('kyc:fields.aadhaarNumber')}</dt>
                    <dd className="font-mono tabular-nums font-medium text-slate-900">
                      {revealSensitive
                        ? selectedSubmission.aadhaarNumber
                        : maskAadhaar(selectedSubmission.aadhaarNumber)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">{t('kyc:fields.panNumber')}</dt>
                    <dd className="font-mono tabular-nums font-medium text-slate-900">
                      {selectedSubmission.panNumber}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2 pt-1 border-t border-slate-100">
                    <dt className="text-slate-500">{t('kyc:fields.bankHolderName')}</dt>
                    <dd className="text-slate-900 text-end">
                      {selectedSubmission.bankAccountHolderName}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">{t('kyc:fields.bankName')}</dt>
                    <dd className="text-slate-800 text-end">
                      {selectedSubmission.bankName}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">{t('kyc:fields.bankAccountNumber')}</dt>
                    <dd className="font-mono tabular-nums text-slate-900">
                      {revealSensitive
                        ? selectedSubmission.bankAccountNumber
                        : maskAccountNumber(selectedSubmission.bankAccountNumber)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">{t('kyc:fields.bankIfsc')}</dt>
                    <dd className="font-mono tabular-nums text-slate-900">
                      {selectedSubmission.bankIfsc}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>

            {/* Role-specific details */}
            {selectedSubmission.applyingAs === 'organizer' ? (
              <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {t('kyc:steps.roleDetails')}
                </h3>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <dt className="text-slate-500">{t('kyc:fields.firmName')}</dt>
                    <dd className="font-medium text-slate-900">
                      {selectedSubmission.firmName || t('common:notAvailable')}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">{t('kyc:fields.registrationNumber')}</dt>
                    <dd className="font-mono tabular-nums text-slate-900">
                      {selectedSubmission.registrationNumber || t('common:notAvailable')}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">{t('kyc:fields.gstNumber')}</dt>
                    <dd className="font-mono tabular-nums text-slate-800">
                      {selectedSubmission.gstNumber || t('common:notAvailable')}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">{t('kyc:fields.yearsOfExperience')}</dt>
                    <dd className="font-mono tabular-nums text-slate-800">
                      {selectedSubmission.yearsOfExperience !== null
                        ? formatNumber(selectedSubmission.yearsOfExperience)
                        : t('common:notAvailable')}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-slate-500">{t('kyc:fields.officeAddress')}</dt>
                    <dd className="text-slate-800">
                      {selectedSubmission.officeAddress || t('common:notAvailable')}
                    </dd>
                  </div>
                  {selectedSubmission.references.map((ref, idx) => (
                    <div key={idx} className="rounded-lg bg-slate-50 p-2.5 border border-slate-100">
                      <dt className="text-slate-500">
                        {t('kyc:fields.references')} #{formatNumber(idx + 1)}
                      </dt>
                      <dd className="mt-0.5 text-slate-900 font-medium">{ref.name}</dd>
                      <dd className="text-slate-600">
                        {ref.relationship} · <span className="font-mono tabular-nums">{ref.phone}</span>
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {t('kyc:steps.roleDetails')}
                </h3>
                <dl className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <div>
                    <dt className="text-slate-500">{t('kyc:fields.occupation')}</dt>
                    <dd className="font-medium text-slate-900">
                      {selectedSubmission.occupation || t('common:notAvailable')}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">{t('kyc:fields.incomeRange')}</dt>
                    <dd className="text-slate-900">
                      {selectedSubmission.incomeRange || t('common:notAvailable')}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">{t('kyc:fields.nomineeName')}</dt>
                    <dd className="text-slate-900">
                      {selectedSubmission.nomineeName || t('common:notAvailable')} (
                      {selectedSubmission.nomineeRelationship || t('common:notAvailable')})
                    </dd>
                    <dd className="font-mono tabular-nums text-slate-600">
                      {selectedSubmission.nomineePhone || t('common:notAvailable')}
                    </dd>
                  </div>
                </dl>
              </div>
            )}

            {/* Uploaded Documents Viewer */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {t('kyc:steps.documents')}
              </h3>
              {docsLoading ? (
                <Skeleton variant="block" className="h-24 w-full" />
              ) : docsError ? (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                  {docsError}
                </div>
              ) : docs.length === 0 ? (
                <p className="text-xs text-slate-500">{t('common:table.noRecords')}</p>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {docs.map((docItem) => {
                      const url = blobUrls[docItem.docKey];
                      const isPreviewed = previewDocKey === docItem.docKey;
                      const label = getDocLabel(docItem.docKey);
                      return (
                        <div
                          key={docItem.docKey}
                          className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {docItem.mimeType.startsWith('image/') && url ? (
                              <img
                                src={url}
                                alt={label}
                                className="h-10 w-10 rounded-lg border border-slate-200 object-cover shrink-0"
                              />
                            ) : (
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                                <FileText className="h-4 w-4" aria-hidden="true" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 truncate" title={label}>
                                {label}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate" title={docItem.fileName}>
                                {docItem.fileName} ({formatNumber(Math.round(docItem.sizeBytes / 1024))} KB)
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {url && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewDocKey(isPreviewed ? null : docItem.docKey)
                                  }
                                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                                >
                                  {isPreviewed ? t('common:actions.close') : t('common:actions.view')}
                                </button>
                                <a
                                  href={url}
                                  download={docItem.fileName}
                                  aria-label={`${t('common:actions.download')} ${label}`}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                >
                                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                                </a>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {previewDocKey && blobUrls[previewDocKey] && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-800">
                          {getDocLabel(previewDocKey)}
                        </p>
                        <button
                          type="button"
                          onClick={() => setPreviewDocKey(null)}
                          className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          {t('common:actions.close')}
                        </button>
                      </div>
                      {previewDocKey === 'selfiePhoto' ? (
                        <img
                          src={blobUrls[previewDocKey]}
                          alt={getDocLabel(previewDocKey)}
                          className="max-h-72 rounded-lg border border-slate-200 mx-auto object-contain bg-white"
                        />
                      ) : (
                        <iframe
                          src={blobUrls[previewDocKey]}
                          title={getDocLabel(previewDocKey)}
                          className="h-80 w-full rounded-lg border border-slate-200 bg-white"
                        />
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Expandable Request More Info panel */}
            {actionPanel === 'more_info' && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-3">
                <h4 className="text-sm font-semibold text-slate-950">
                  {t('kyc:statusCards.requestedDocs')}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {relevantDocKeys.map((docKey) => (
                    <label
                      key={docKey}
                      className="flex items-center gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs text-slate-800 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={requestedDocs.includes(docKey)}
                        onChange={() => toggleRequestedDoc(docKey)}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-brand-700"
                      />
                      <span>{getDocLabel(docKey)}</span>
                    </label>
                  ))}
                </div>
                <textarea
                  rows={3}
                  dir="auto"
                  value={adminMessage}
                  onChange={(e) => setAdminMessage(e.target.value)}
                  placeholder={t('kyc:statusCards.adminNotes')}
                  className={TEXTAREA_CLASS}
                />
                <div className="flex items-center justify-end gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setActionPanel('none')}
                    disabled={isSubmitting}
                  >
                    {t('common:actions.cancel')}
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    isLoading={isSubmitting}
                    onClick={() => void handleDecision('needs_more_info')}
                  >
                    {t('common:actions.submit')}
                  </Button>
                </div>
              </div>
            )}

            {/* Expandable Reject panel */}
            {actionPanel === 'reject' && (
              <div className="rounded-xl border border-red-200 bg-red-50/60 p-4 space-y-3">
                <h4 className="text-sm font-semibold text-red-950">
                  {t('common:actions.reject')}
                </h4>
                <textarea
                  rows={3}
                  dir="auto"
                  value={adminMessage}
                  onChange={(e) => setAdminMessage(e.target.value)}
                  placeholder={t('kyc:statusCards.adminNotes')}
                  className={TEXTAREA_CLASS}
                />
                <div className="flex items-center justify-end gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setActionPanel('none')}
                    disabled={isSubmitting}
                  >
                    {t('common:actions.cancel')}
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    isLoading={isSubmitting}
                    onClick={() => void handleDecision('rejected')}
                    className="bg-red-700 border-red-700 hover:bg-red-800 hover:border-red-800"
                  >
                    {t('common:actions.reject')}
                  </Button>
                </div>
              </div>
            )}

            {/* Action buttons footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4">
              <div className="flex flex-wrap items-center gap-2">
                {selectedSubmission.status !== 'approved' && (
                  <Button
                    variant="primary"
                    size="sm"
                    leftIcon={<Check className="h-4 w-4" />}
                    onClick={() => setApproveConfirmOpen(true)}
                    disabled={isSubmitting}
                  >
                    {t('common:actions.approve')}
                  </Button>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<HelpCircle className="h-4 w-4 text-amber-700" />}
                  onClick={() =>
                    setActionPanel((prev) => (prev === 'more_info' ? 'none' : 'more_info'))
                  }
                  disabled={isSubmitting}
                >
                  {t('common:status.needsMoreInfo')}
                </Button>
                {selectedSubmission.status !== 'rejected' && (
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<X className="h-4 w-4 text-red-600" />}
                    onClick={() =>
                      setActionPanel((prev) => (prev === 'reject' ? 'none' : 'reject'))
                    }
                    disabled={isSubmitting}
                  >
                    {t('common:actions.reject')}
                  </Button>
                )}
              </div>

              <Button variant="ghost" size="sm" onClick={closeModal} disabled={isSubmitting}>
                {t('common:actions.close')}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={approveConfirmOpen}
        onClose={() => setApproveConfirmOpen(false)}
        onConfirm={() => void handleDecision('approved')}
        isLoading={isSubmitting}
        title={t('kyc:statusCards.approvedTitle')}
        description={selectedSubmission ? selectedSubmission.fullName : ''}
        confirmLabel={t('common:actions.approve')}
      />
    </div>
  );
}
