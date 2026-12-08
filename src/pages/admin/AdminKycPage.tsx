import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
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
import { formatDate } from '../../lib/format';
import {
  dataUrlToBlobUrl,
  KYC_DOCUMENT_LABELS,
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
        setDocsError(err instanceof Error ? err.message : 'Unable to load proof documents.');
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
  }, [selectedUid]);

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
        title: 'Details required',
        description: 'Select at least one document to re-upload or write a question for the applicant.',
      });
      return;
    }

    if (decision === 'rejected' && !adminMessage.trim()) {
      showToast({
        variant: 'error',
        title: 'Rejection reason required',
        description: 'Provide a brief reason so the applicant knows what to fix.',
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
            ? 'KYC approved'
            : decision === 'needs_more_info'
              ? 'More info requested'
              : 'KYC rejected',
        description:
          decision === 'approved'
            ? selectedSubmission.applyingAs === 'organizer'
              ? `${selectedSubmission.fullName}'s KYC is approved. You can now approve their Organizer Request.`
              : `${selectedSubmission.fullName}'s KYC is approved (role remains Member).`
            : `${selectedSubmission.fullName} will see your feedback on their KYC page.`,
      });

      setApproveConfirmOpen(false);
      setActionPanel('none');
      setRequestedDocs([]);
      setAdminMessage('');
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Review failed',
        description: err instanceof Error ? err.message : 'Unable to save KYC review decision.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const columns: DataTableColumn<KycSubmission>[] = [
    {
      key: 'applicant',
      header: 'Applicant',
      sortValue: (s) => s.fullName,
      render: (s) => (
        <div>
          <p className="font-medium text-slate-950">{s.fullName || '—'}</p>
          <p className="text-xs text-slate-500">{s.email}</p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">{s.phone || '—'}</p>
        </div>
      ),
    },
    {
      key: 'applyingAs',
      header: 'Applying as',
      sortValue: (s) => s.applyingAs,
      render: (s) => <StatusBadge status={s.applyingAs} />,
    },
    {
      key: 'status',
      header: 'KYC Status',
      sortValue: (s) => s.status,
      render: (s) => <StatusBadge status={s.status} />,
    },
    {
      key: 'updatedAt',
      header: 'Updated',
      sortValue: (s) => s.updatedAt,
      render: (s) => (
        <span className="font-mono tabular-nums text-xs text-slate-600">
          {formatDate(s.updatedAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Review',
      align: 'right',
      render: (s) => (
        <Button
          variant="secondary"
          size="sm"
          leftIcon={<Eye className="h-3.5 w-3.5" />}
          onClick={() => setSelectedUid(s.userId)}
        >
          Review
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
      {error && (
        <ErrorState compact title="Unable to load KYC submissions" message={error} />
      )}

      <DataTable
        columns={columns}
        data={filteredSubmissions}
        rowKey={(s) => s.userId}
        isLoading={loading}
        searchable
        searchPlaceholder="Search by name, email, phone, PAN, or firm…"
        getSearchText={(s) =>
          `${s.fullName} ${s.email} ${s.phone} ${s.panNumber} ${s.firmName} ${s.applyingAs} ${s.status}`
        }
        headerActions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <label htmlFor="kyc-role-filter" className="text-xs font-medium text-slate-600">
                Applying as:
              </label>
              <select
                id="kyc-role-filter"
                value={applyingAsFilter}
                onChange={(e) => setApplyingAsFilter(e.target.value as ApplyingAsFilter)}
                className={`${SELECT_CLASS} w-32 py-1.5 text-xs`}
              >
                <option value="all">All</option>
                <option value="member">Member</option>
                <option value="organizer">Organizer</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <label htmlFor="kyc-status-filter" className="text-xs font-medium text-slate-600">
                Status:
              </label>
              <select
                id="kyc-status-filter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                className={`${SELECT_CLASS} w-36 py-1.5 text-xs`}
              >
                <option value="all">All</option>
                <option value="pending">Pending</option>
                <option value="needs_more_info">More info needed</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>
          </div>
        }
        emptyTitle="No KYC submissions found"
        emptyDescription="When members or organizer applicants submit their KYC verification, their submissions will appear here."
        caption="KYC verification queue"
      />

      {/* Full KYC Review Modal */}
      <Modal
        isOpen={Boolean(selectedSubmission)}
        onClose={isSubmitting ? () => {} : closeModal}
        title={selectedSubmission ? `KYC Review — ${selectedSubmission.fullName}` : 'KYC Review'}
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
                  Submitted {formatDate(selectedSubmission.submittedAt)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRevealSensitive((prev) => !prev)}
                  className="text-xs font-medium text-brand-700 hover:text-brand-800 underline underline-offset-2 cursor-pointer"
                >
                  {revealSensitive ? 'Mask Aadhaar & Bank' : 'Reveal full Aadhaar & Bank'}
                </button>
                {selectedSubmission.applyingAs === 'organizer' && (
                  <Link
                    to="/admin/organizer-requests"
                    onClick={closeModal}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Organizer Requests →
                  </Link>
                )}
              </div>
            </div>

            {selectedSubmission.adminMessage && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
                <div>
                  <p className="font-semibold">Previous admin note</p>
                  <p className="mt-0.5">{selectedSubmission.adminMessage}</p>
                </div>
              </div>
            )}

            {/* Personal, Identity & Bank details */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Personal Details
                </h3>
                <dl className="space-y-1.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Full Name</dt>
                    <dd className="font-medium text-slate-900 text-right">{selectedSubmission.fullName}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Date of Birth</dt>
                    <dd className="font-mono tabular-nums text-slate-800">{selectedSubmission.dateOfBirth}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Phone</dt>
                    <dd className="font-mono tabular-nums text-slate-800">{selectedSubmission.phone}</dd>
                  </div>
                  <div className="pt-1 border-t border-slate-100">
                    <dt className="text-slate-500">Address</dt>
                    <dd className="mt-0.5 text-slate-800">
                      {selectedSubmission.address}, {selectedSubmission.city}, {selectedSubmission.state} — {selectedSubmission.pincode}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Identity & Bank Details
                </h3>
                <dl className="space-y-1.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Aadhaar</dt>
                    <dd className="font-mono tabular-nums font-medium text-slate-900">
                      {revealSensitive
                        ? selectedSubmission.aadhaarNumber
                        : maskAadhaar(selectedSubmission.aadhaarNumber)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">PAN</dt>
                    <dd className="font-mono tabular-nums font-medium text-slate-900">
                      {selectedSubmission.panNumber}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2 pt-1 border-t border-slate-100">
                    <dt className="text-slate-500">Account Holder</dt>
                    <dd className="text-slate-900 text-right">{selectedSubmission.bankAccountHolderName}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Bank</dt>
                    <dd className="text-slate-800 text-right">{selectedSubmission.bankName}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Account No.</dt>
                    <dd className="font-mono tabular-nums text-slate-900">
                      {revealSensitive
                        ? selectedSubmission.bankAccountNumber
                        : maskAccountNumber(selectedSubmission.bankAccountNumber)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">IFSC</dt>
                    <dd className="font-mono tabular-nums text-slate-900">{selectedSubmission.bankIfsc}</dd>
                  </div>
                </dl>
              </div>
            </div>

            {/* Role-specific details */}
            {selectedSubmission.applyingAs === 'organizer' ? (
              <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Organizer Credentials & References
                </h3>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <dt className="text-slate-500">Firm / Company Name</dt>
                    <dd className="font-medium text-slate-900">{selectedSubmission.firmName || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Registration Number</dt>
                    <dd className="font-mono tabular-nums text-slate-900">
                      {selectedSubmission.registrationNumber || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">GST Number</dt>
                    <dd className="font-mono tabular-nums text-slate-800">
                      {selectedSubmission.gstNumber || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Years of Experience</dt>
                    <dd className="font-mono tabular-nums text-slate-800">
                      {selectedSubmission.yearsOfExperience !== null
                        ? `${selectedSubmission.yearsOfExperience} years`
                        : '—'}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-slate-500">Office Address</dt>
                    <dd className="text-slate-800">{selectedSubmission.officeAddress || '—'}</dd>
                  </div>
                  {selectedSubmission.references.map((ref, idx) => (
                    <div key={idx} className="rounded-lg bg-slate-50 p-2.5 border border-slate-100">
                      <dt className="text-slate-500">Reference {idx + 1}</dt>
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
                  Member Financial Profile & Nominee
                </h3>
                <dl className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <div>
                    <dt className="text-slate-500">Occupation</dt>
                    <dd className="font-medium text-slate-900">{selectedSubmission.occupation || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Annual Income Range</dt>
                    <dd className="text-slate-900">{selectedSubmission.incomeRange || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Nominee</dt>
                    <dd className="text-slate-900">
                      {selectedSubmission.nomineeName || '—'} ({selectedSubmission.nomineeRelationship || '—'})
                    </dd>
                    <dd className="font-mono tabular-nums text-slate-600">
                      {selectedSubmission.nomineePhone || '—'}
                    </dd>
                  </div>
                </dl>
              </div>
            )}

            {/* Uploaded Documents Viewer */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Uploaded Proof Documents
              </h3>
              {docsLoading ? (
                <Skeleton variant="block" className="h-24 w-full" />
              ) : docsError ? (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                  {docsError}
                </div>
              ) : docs.length === 0 ? (
                <p className="text-xs text-slate-500">No proof files found for this submission.</p>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {docs.map((docItem) => {
                      const url = blobUrls[docItem.docKey];
                      const isPreviewed = previewDocKey === docItem.docKey;
                      return (
                        <div
                          key={docItem.docKey}
                          className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {docItem.mimeType.startsWith('image/') && url ? (
                              <img
                                src={url}
                                alt={KYC_DOCUMENT_LABELS[docItem.docKey]}
                                className="h-10 w-10 rounded-lg border border-slate-200 object-cover shrink-0"
                              />
                            ) : (
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                                <FileText className="h-4 w-4" aria-hidden="true" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 truncate">
                                {KYC_DOCUMENT_LABELS[docItem.docKey]}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {docItem.fileName} ({Math.round(docItem.sizeBytes / 1024)} KB)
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
                                  {isPreviewed ? 'Hide' : 'Preview'}
                                </button>
                                <a
                                  href={url}
                                  download={docItem.fileName}
                                  aria-label={`Download ${KYC_DOCUMENT_LABELS[docItem.docKey]}`}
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
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-semibold text-slate-800">
                          Preview: {KYC_DOCUMENT_LABELS[previewDocKey]}
                        </p>
                        <button
                          type="button"
                          onClick={() => setPreviewDocKey(null)}
                          className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          Close preview
                        </button>
                      </div>
                      {previewDocKey === 'selfiePhoto' ? (
                        <img
                          src={blobUrls[previewDocKey]}
                          alt="Applicant selfie"
                          className="max-h-72 rounded-lg border border-slate-200 mx-auto object-contain bg-white"
                        />
                      ) : (
                        <iframe
                          src={blobUrls[previewDocKey]}
                          title={KYC_DOCUMENT_LABELS[previewDocKey]}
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
                  Request more information / document re-uploads
                </h4>
                <p className="text-xs text-slate-600">
                  Select any documents the applicant must re-upload and/or write a specific question.
                </p>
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
                      <span>{KYC_DOCUMENT_LABELS[docKey]}</span>
                    </label>
                  ))}
                </div>
                <textarea
                  rows={3}
                  value={adminMessage}
                  onChange={(e) => setAdminMessage(e.target.value)}
                  placeholder="Write a clear question or explanation of what needs to be updated…"
                  className={TEXTAREA_CLASS}
                />
                <div className="flex items-center justify-end gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setActionPanel('none')}
                    disabled={isSubmitting}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    isLoading={isSubmitting}
                    onClick={() => void handleDecision('needs_more_info')}
                  >
                    Send request to applicant
                  </Button>
                </div>
              </div>
            )}

            {/* Expandable Reject panel */}
            {actionPanel === 'reject' && (
              <div className="rounded-xl border border-red-200 bg-red-50/60 p-4 space-y-3">
                <h4 className="text-sm font-semibold text-red-950">Reject KYC submission</h4>
                <textarea
                  rows={3}
                  value={adminMessage}
                  onChange={(e) => setAdminMessage(e.target.value)}
                  placeholder="Provide the reason for rejecting this KYC submission…"
                  className={TEXTAREA_CLASS}
                />
                <div className="flex items-center justify-end gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setActionPanel('none')}
                    disabled={isSubmitting}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    isLoading={isSubmitting}
                    onClick={() => void handleDecision('rejected')}
                    className="bg-red-700 border-red-700 hover:bg-red-800 hover:border-red-800"
                  >
                    Confirm reject KYC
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
                    Approve KYC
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
                  Request more info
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
                    Reject KYC
                  </Button>
                )}
              </div>

              <Button variant="ghost" size="sm" onClick={closeModal} disabled={isSubmitting}>
                Close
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
        title="Approve KYC verification?"
        description={
          selectedSubmission
            ? selectedSubmission.applyingAs === 'organizer'
              ? `Approve ${selectedSubmission.fullName}'s KYC? This sets kycStatus to "approved". You can then approve their organizer role request on Organizer Requests.`
              : `Approve ${selectedSubmission.fullName}'s KYC? Their kycStatus will become "approved" and their role will remain "member".`
            : ''
        }
        confirmLabel="Approve KYC"
      />
    </div>
  );
}
