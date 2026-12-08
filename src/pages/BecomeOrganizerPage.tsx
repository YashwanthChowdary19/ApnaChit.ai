import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Mail,
  ShieldAlert,
} from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { FileUploadField } from '../components/FileUploadField';
import { FormField, INPUT_CLASS } from '../components/FormField';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { Skeleton } from '../components/Skeleton';
import { StatusBadge } from '../components/StatusBadge';
import { useToast } from '../components/Toast';
import { useAuth } from '../hooks/useAuth';
import {
  fetchOwnKycSubmission,
  fetchOwnPendingOrganizerRequest,
  submitOrganizerUpgradeFromApprovedMember,
} from '../lib/dashboardApi';
import { getDashboardPathForRole } from '../lib/firebase';
import { validateGstNumber, type PreparedProofFile } from '../lib/kycValidation';
import type { KycReference, KycSubmission, OrganizerRequest } from '../types/dashboard';

const EMPTY_REFERENCES: KycReference[] = [
  { name: '', phone: '', relationship: '' },
  { name: '', phone: '', relationship: '' },
];

function inputClasses(hasError: boolean): string {
  return hasError
    ? `${INPUT_CLASS} border-danger focus:border-danger focus:ring-danger/20`
    : INPUT_CLASS;
}

/**
 * Organizer application page (/become-organizer).
 * Members must first have KYC approved before completing Step 4 organizer details
 * and submitting an organizer role request.
 */
export function BecomeOrganizerPage() {
  const { t } = useTranslation(['kyc', 'common']);
  const { user, userProfile, role, kycStatus } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [kycSub, setKycSub] = useState<KycSubmission | null>(null);
  const [existingRequest, setExistingRequest] = useState<OrganizerRequest | null>(null);

  // Step 4 Organizer fields
  const [firmName, setFirmName] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [officeAddress, setOfficeAddress] = useState('');
  const [yearsOfExperience, setYearsOfExperience] = useState('');
  const [references, setReferences] = useState<KycReference[]>(EMPTY_REFERENCES);
  const [registrationCertFile, setRegistrationCertFile] = useState<PreparedProofFile | null>(null);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!user?.uid) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    Promise.all([
      fetchOwnKycSubmission(user.uid).catch(() => null),
      fetchOwnPendingOrganizerRequest(user.uid).catch(() => null),
    ])
      .then(([sub, req]) => {
        if (cancelled) return;
        setKycSub(sub);
        setExistingRequest(req);
        if (sub) {
          setFirmName(sub.firmName || req?.businessName || '');
          setRegistrationNumber(sub.registrationNumber || req?.registrationNumber || '');
          setGstNumber(sub.gstNumber || req?.gstNumber || '');
          setOfficeAddress(sub.officeAddress || req?.officeAddress || '');
          setYearsOfExperience(
            sub.yearsOfExperience !== null
              ? String(sub.yearsOfExperience)
              : req?.yearsOfExperience !== null && req?.yearsOfExperience !== undefined
                ? String(req.yearsOfExperience)
                : ''
          );
          if (sub.references.length >= 2) {
            setReferences(sub.references.slice(0, 2));
          } else if (req && req.references.length >= 2) {
            setReferences(req.references.slice(0, 2));
          }
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user?.uid]);

  const updateReference = (idx: number, field: keyof KycReference, value: string) => {
    setReferences((prev) =>
      prev.map((ref, i) => (i === idx ? { ...ref, [field]: value } : ref))
    );
  };

  const hasCertUploaded =
    Boolean(registrationCertFile) ||
    Boolean(kycSub?.uploadedDocuments.includes('registrationCertPdf'));

  const validate = (): Record<string, string> => {
    const next: Record<string, string> = {};
    if (firmName.trim().length < 2) next.firmName = 'Enter your registered firm or company name.';
    if (registrationNumber.trim().length < 2) {
      next.registrationNumber = 'Enter your Chit Fund registration number.';
    }
    if (!hasCertUploaded) {
      next.registrationCertPdf = 'Upload your Chit Fund registration certificate PDF.';
    }
    const gstCheck = validateGstNumber(gstNumber);
    if (!gstCheck.valid) next.gstNumber = gstCheck.error ?? 'Invalid GST number.';
    if (officeAddress.trim().length < 5) next.officeAddress = 'Enter your registered office address.';
    const yrs = Number(yearsOfExperience);
    if (yearsOfExperience.trim() === '' || Number.isNaN(yrs) || yrs < 0 || yrs > 80) {
      next.yearsOfExperience = 'Enter valid years of experience (0–80).';
    }
    references.forEach((ref, idx) => {
      if (ref.name.trim().length < 2) next[`ref_${idx}_name`] = `Enter Reference ${idx + 1} name.`;
      if (ref.phone.trim().replace(/\D/g, '').length < 10) {
        next[`ref_${idx}_phone`] = `Enter Reference ${idx + 1} valid phone number.`;
      }
      if (ref.relationship.trim().length < 2) {
        next[`ref_${idx}_relationship`] = `Enter Reference ${idx + 1} relationship.`;
      }
    });
    return next;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user?.uid || !user.email || kycStatus !== 'approved') return;

    const validationErrors = validate();
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) {
      showToast({
        variant: 'error',
        title: 'Incomplete application',
        description: 'Please complete all required organizer details before submitting.',
      });
      return;
    }

    setSubmitting(true);
    try {
      await submitOrganizerUpgradeFromApprovedMember({
        userId: user.uid,
        name: kycSub?.fullName || userProfile?.displayName || user.displayName || 'Applicant',
        email: user.email,
        phone: kycSub?.phone || userProfile?.phone || '',
        existingUploadedDocs: kycSub?.uploadedDocuments ?? [],
        firmName,
        registrationNumber,
        gstNumber,
        officeAddress,
        yearsOfExperience: Number(yearsOfExperience),
        references,
        registrationCertFile: registrationCertFile ?? undefined,
      });

      const refreshedReq = await fetchOwnPendingOrganizerRequest(user.uid);
      setExistingRequest(refreshedReq);
      setRegistrationCertFile(null);
      showToast({
        variant: 'success',
        title: t('kyc:becomeOrganizer.submittedToastTitle'),
        description: t('kyc:becomeOrganizer.submittedToastDesc'),
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Submission failed',
        description:
          err instanceof Error ? err.message : 'Failed to submit organizer request.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const dashboardHome = getDashboardPathForRole(role);

  return (
    <div className="min-h-screen bg-surface-subtle text-text">
      <header className="sticky top-0 z-20 border-b border-border bg-surface backdrop-blur-sm">
        <div className="mx-auto flex min-h-16 max-w-4xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          >
            <BrandMark size={26} />
            <span className="font-display text-base font-bold tracking-tight text-text">
              {t('common:brandName')}
            </span>
          </Link>

          <div className="flex items-center gap-2">
            <LanguageSwitcher variant="compact" />
            <Link
              to={dashboardHome}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-2 text-sm font-medium text-text hover:bg-surface-muted hover:text-text transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
              <span>{t('common:nav.dashboard')}</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-text">
              {t('kyc:becomeOrganizer.title')}
            </h1>
            <p className="mt-1 text-sm text-text-muted max-w-2xl">
              {t('kyc:becomeOrganizer.subtitle')}
            </p>
          </div>
          {role !== 'admin' && <StatusBadge status={kycStatus} />}
        </div>

        {loading ? (
          <div className="rounded-xl border border-border bg-surface p-6">
            <Skeleton variant="block" className="h-44 w-full" />
          </div>
        ) : role === 'organizer' || role === 'admin' ? (
          <section className="rounded-xl border border-border bg-surface p-6 sm:p-8 shadow-sm">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success-text">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-text">
                  You already have organizer access
                </h2>
                <p className="mt-1 text-sm text-text-muted">
                  Your account role is already set to <strong className="font-semibold">{role}</strong>.
                </p>
                <Link
                  to="/organizer"
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-contrast hover:bg-primary-hover transition-colors"
                >
                  <span>Open Organizer Dashboard</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </section>
        ) : kycStatus !== 'approved' ? (
          /* Mandatory prerequisite blocker: KYC MUST be approved first */
          <section className="rounded-xl border border-warning-border bg-warning-soft p-6 sm:p-8 space-y-4">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-warning-soft text-warning-text">
                <ShieldAlert className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-text">
                  Approved KYC is required before submitting an organizer request
                </h2>
                <p className="mt-1 text-sm text-text leading-relaxed">
                  {kycStatus === 'not_submitted'
                    ? 'You have not submitted KYC yet. You can complete KYC and submit your organizer details together in one combined submission on the KYC page by choosing "I want to be an Organizer".'
                    : kycStatus === 'pending'
                      ? 'Your KYC verification is currently under review. Once an administrator approves your KYC, return here to complete the organizer registration step.'
                      : 'Your KYC requires updates before you can apply as an organizer. Please complete verification on the KYC page first.'}
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <Link
                    to="/kyc"
                    state={{
                      defaultApplyingAs: 'organizer',
                      redirectMessage:
                        'Complete KYC verification first (or choose "I want to be an Organizer" for a combined submission).',
                    }}
                    className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-contrast hover:bg-primary-hover transition-colors"
                  >
                    <span>
                      {kycStatus === 'not_submitted'
                        ? 'Apply via Combined KYC + Organizer Flow'
                        : 'Go to KYC Verification'}
                    </span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>
          </section>
        ) : existingRequest?.status === 'pending' ? (
          <section className="rounded-xl border border-border bg-surface p-6 sm:p-8 shadow-sm space-y-4">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-warning-soft text-warning-text">
                <Clock className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-lg font-bold text-text">
                    Organizer application under review
                  </h2>
                  <StatusBadge status="pending" />
                </div>
                <p className="mt-1 text-sm text-text-muted">
                  Your KYC is approved and your organizer request for{' '}
                  <strong className="font-semibold text-text">
                    {existingRequest.businessName}
                  </strong>{' '}
                  (Reg. <span className="font-mono">{existingRequest.registrationNumber}</span>) is pending admin approval.
                </p>
                {(existingRequest.email || user?.email) && (
                  <p className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-primary-soft-border bg-primary-soft px-3 py-1.5 text-xs font-medium text-primary">
                    <Mail className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                    <span>
                      A confirmation email has been sent to {existingRequest.email || user?.email}.
                    </span>
                  </p>
                )}
              </div>
            </div>
          </section>
        ) : (
          /* Approved member -> Step 4 Organizer Details form */
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="rounded-xl border border-border bg-surface p-6 sm:p-8 shadow-sm space-y-6"
          >
            <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-text">
                  Step 4 — Organizer Registration & References
                </h2>
                <p className="mt-0.5 text-sm text-text-muted">
                  Your member KYC is approved. Complete the organizer registration details below to request foreman privileges.
                </p>
              </div>
              <StatusBadge status="approved" label="KYC Approved" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField label="Firm / Company name" id="org-firm" required error={errors.firmName}>
                <input
                  id="org-firm"
                  type="text"
                  value={firmName}
                  onChange={(e) => setFirmName(e.target.value)}
                  className={inputClasses(Boolean(errors.firmName))}
                />
              </FormField>

              <FormField
                label="Chit Fund registration number"
                id="org-reg"
                required
                error={errors.registrationNumber}
              >
                <input
                  id="org-reg"
                  type="text"
                  value={registrationNumber}
                  onChange={(e) => setRegistrationNumber(e.target.value)}
                  className={`${inputClasses(Boolean(errors.registrationNumber))} font-mono tabular-nums`}
                />
              </FormField>

              <FormField
                label="GST number (optional)"
                id="org-gst"
                hint="15-character GSTIN if applicable"
                error={errors.gstNumber}
              >
                <input
                  id="org-gst"
                  type="text"
                  maxLength={15}
                  value={gstNumber}
                  onChange={(e) =>
                    setGstNumber(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15))
                  }
                  className={`${inputClasses(Boolean(errors.gstNumber))} font-mono tabular-nums uppercase`}
                />
              </FormField>

              <FormField
                label="Years of experience"
                id="org-exp"
                required
                error={errors.yearsOfExperience}
              >
                <input
                  id="org-exp"
                  type="number"
                  min={0}
                  max={80}
                  value={yearsOfExperience}
                  onChange={(e) => setYearsOfExperience(e.target.value)}
                  className={`${inputClasses(Boolean(errors.yearsOfExperience))} font-mono tabular-nums`}
                />
              </FormField>
            </div>

            <FormField
              label="Registered office address"
              id="org-office"
              required
              error={errors.officeAddress}
            >
              <textarea
                id="org-office"
                rows={2}
                value={officeAddress}
                onChange={(e) => setOfficeAddress(e.target.value)}
                className={inputClasses(Boolean(errors.officeAddress))}
              />
            </FormField>

            <FileUploadField
              label="Chit Fund Registration Certificate PDF"
              hint="Registrar of Chits certificate (PDF format, max 650 KB)"
              kind="pdf"
              value={registrationCertFile}
              alreadyUploaded={Boolean(kycSub?.uploadedDocuments.includes('registrationCertPdf'))}
              error={errors.registrationCertPdf}
              onChange={(f) => {
                setRegistrationCertFile(f);
                setErrors((prev) => {
                  const next = { ...prev };
                  delete next.registrationCertPdf;
                  return next;
                });
              }}
            />

            <div className="space-y-4 border-t border-border pt-5">
              <div>
                <h3 className="text-sm font-semibold text-text">Two Professional References</h3>
                <p className="text-xs text-text-muted">
                  Provide two verifiable contacts familiar with your chit fund operations.
                </p>
              </div>

              {references.map((ref, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-border bg-surface-muted p-4 space-y-3"
                >
                  <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                    Reference {idx + 1}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <FormField
                      label="Full name"
                      id={`org-ref-${idx}-name`}
                      required
                      error={errors[`ref_${idx}_name`]}
                    >
                      <input
                        id={`org-ref-${idx}-name`}
                        type="text"
                        value={ref.name}
                        onChange={(e) => updateReference(idx, 'name', e.target.value)}
                        className={inputClasses(Boolean(errors[`ref_${idx}_name`]))}
                      />
                    </FormField>

                    <FormField
                      label="Phone number"
                      id={`org-ref-${idx}-phone`}
                      required
                      error={errors[`ref_${idx}_phone`]}
                    >
                      <input
                        id={`org-ref-${idx}-phone`}
                        type="tel"
                        value={ref.phone}
                        onChange={(e) => updateReference(idx, 'phone', e.target.value)}
                        className={inputClasses(Boolean(errors[`ref_${idx}_phone`]))}
                      />
                    </FormField>

                    <FormField
                      label="Relationship / Role"
                      id={`org-ref-${idx}-rel`}
                      required
                      error={errors[`ref_${idx}_relationship`]}
                    >
                      <input
                        id={`org-ref-${idx}-rel`}
                        type="text"
                        value={ref.relationship}
                        onChange={(e) => updateReference(idx, 'relationship', e.target.value)}
                        className={inputClasses(Boolean(errors[`ref_${idx}_relationship`]))}
                      />
                    </FormField>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-5">
              <Link
                to={dashboardHome}
                className="inline-flex min-h-10 items-center rounded-xl border border-border bg-surface px-4 py-2 text-sm font-medium text-text hover:bg-surface-muted"
              >
                {t('common:actions.cancel')}
              </Link>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-primary px-5 py-2 text-sm font-medium text-primary-contrast hover:bg-primary-hover active:scale-[0.99] transition-all disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2"
              >
                <Building2 className="h-4 w-4" aria-hidden="true" />
                <span>{submitting ? t('common:actions.saving') : t('kyc:becomeOrganizer.submitBtn')}</span>
              </button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
