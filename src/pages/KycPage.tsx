import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  FileCheck2,
  Info,
  Mail,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { FileUploadField } from '../components/FileUploadField';
import { FormField, INPUT_CLASS } from '../components/FormField';
import { Skeleton } from '../components/Skeleton';
import { StatusBadge } from '../components/StatusBadge';
import { useToast } from '../components/Toast';
import { useAuth } from '../hooks/useAuth';
import {
  submitKycApplication,
  subscribeOwnKycSubmission,
} from '../lib/dashboardApi';
import { getDashboardPathForRole } from '../lib/firebase';
import {
  INCOME_RANGES,
  INDIAN_STATES,
  KYC_DOCUMENT_LABELS,
  maskAadhaar,
  maskAccountNumber,
  validateAadhaarNumber,
  validateGstNumber,
  validateIfscCode,
  validatePanNumber,
  validatePincode,
  type PreparedProofFile,
} from '../lib/kycValidation';
import type {
  KycApplyingAs,
  KycDocumentKey,
  KycReference,
  KycSubmission,
} from '../types/dashboard';

interface KycLocationState {
  redirectMessage?: string;
  from?: string;
  defaultApplyingAs?: KycApplyingAs;
}

type StepNumber = 1 | 2 | 3 | 4 | 5 | 6;

const EMPTY_REFERENCES: KycReference[] = [
  { name: '', phone: '', relationship: '' },
  { name: '', phone: '', relationship: '' },
];

function inputClasses(hasError: boolean): string {
  return hasError
    ? `${INPUT_CLASS} border-red-400 focus:border-red-600 focus:ring-red-600/20`
    : INPUT_CLASS;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(d);
}

export function KycPage() {
  const { user, userProfile, role, kycStatus } = useAuth();
  const { showToast } = useToast();
  const location = useLocation();
  const state = (location.state as KycLocationState | null) ?? null;

  const [submission, setSubmission] = useState<KycSubmission | null>(null);
  const [loadingSub, setLoadingSub] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  // Role selector at top
  const [applyingAs, setApplyingAs] = useState<KycApplyingAs>(
    state?.defaultApplyingAs === 'organizer' || role === 'organizer' ? 'organizer' : 'member'
  );
  const [currentStep, setCurrentStep] = useState<StepNumber>(1);
  const [editingResubmit, setEditingResubmit] = useState(false);

  // Step 1: Personal details
  const [fullName, setFullName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pincode, setPincode] = useState('');

  // Step 2: Identity proofs
  const [aadhaarNumber, setAadhaarNumber] = useState('');
  const [panNumber, setPanNumber] = useState('');

  // Step 3: Bank details
  const [bankAccountHolderName, setBankAccountHolderName] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankIfsc, setBankIfsc] = useState('');

  // Step 4: Organizer-only
  const [firmName, setFirmName] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [officeAddress, setOfficeAddress] = useState('');
  const [yearsOfExperience, setYearsOfExperience] = useState('');
  const [references, setReferences] = useState<KycReference[]>(EMPTY_REFERENCES);

  // Step 5: Member-only
  const [occupation, setOccupation] = useState('');
  const [incomeRange, setIncomeRange] = useState('');
  const [nomineeName, setNomineeName] = useState('');
  const [nomineeRelationship, setNomineeRelationship] = useState('');
  const [nomineePhone, setNomineePhone] = useState('');

  // Uploaded files for current session
  const [files, setFiles] = useState<Partial<Record<KycDocumentKey, PreparedProofFile | null>>>({});

  // Step 6: Declaration + submit state
  const [confirmedAccurate, setConfirmedAccurate] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmationEmailSentTo, setConfirmationEmailSentTo] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.uid || role === 'admin') {
      setLoadingSub(false);
      return;
    }

    setLoadingSub(true);
    setLoadError(null);
    const unsub = subscribeOwnKycSubmission(
      user.uid,
      (sub) => {
        setSubmission(sub);
        setLoadingSub(false);
      },
      (err) => {
        setLoadError(err.message || 'Could not load your KYC status.');
        setLoadingSub(false);
      }
    );
    return unsub;
  }, [user?.uid, role]);

  // Pre-fill form once from existing submission or user profile
  useEffect(() => {
    if (loadingSub || hydrated) return;
    if (submission) {
      setApplyingAs(submission.applyingAs);
      setFullName(submission.fullName);
      setDateOfBirth(submission.dateOfBirth);
      setPhone(submission.phone);
      setAddress(submission.address);
      setCity(submission.city);
      setStateName(submission.state);
      setPincode(submission.pincode);
      setAadhaarNumber(submission.aadhaarNumber);
      setPanNumber(submission.panNumber);
      setBankAccountHolderName(submission.bankAccountHolderName);
      setBankName(submission.bankName);
      setBankAccountNumber(submission.bankAccountNumber);
      setBankIfsc(submission.bankIfsc);
      setFirmName(submission.firmName);
      setRegistrationNumber(submission.registrationNumber);
      setGstNumber(submission.gstNumber);
      setOfficeAddress(submission.officeAddress);
      setYearsOfExperience(
        submission.yearsOfExperience !== null ? String(submission.yearsOfExperience) : ''
      );
      setReferences(
        submission.references.length >= 2
          ? submission.references.slice(0, 2)
          : [
              submission.references[0] ?? { name: '', phone: '', relationship: '' },
              submission.references[1] ?? { name: '', phone: '', relationship: '' },
            ]
      );
      setOccupation(submission.occupation);
      setIncomeRange(submission.incomeRange);
      setNomineeName(submission.nomineeName);
      setNomineeRelationship(submission.nomineeRelationship);
      setNomineePhone(submission.nomineePhone);
      if (submission.status === 'needs_more_info' || submission.status === 'rejected') {
        setEditingResubmit(true);
      }
    } else if (userProfile) {
      setFullName(userProfile.displayName || '');
      setPhone(userProfile.phone || '');
      setBankAccountHolderName(userProfile.displayName || '');
    }
    setHydrated(true);
  }, [loadingSub, hydrated, submission, userProfile]);

  // Visible step list depends on applyingAs:
  // Steps 1, 2, 3, and 6 are common; Step 4 is Organizer-only; Step 5 is Member-only.
  const activeSteps = useMemo<Array<{ step: StepNumber; title: string }>>(() => {
    if (applyingAs === 'organizer') {
      return [
        { step: 1, title: 'Personal Details' },
        { step: 2, title: 'Identity Proofs' },
        { step: 3, title: 'Address & Bank' },
        { step: 4, title: 'Organizer Details' },
        { step: 6, title: 'Review & Submit' },
      ];
    }
    return [
      { step: 1, title: 'Personal Details' },
      { step: 2, title: 'Identity Proofs' },
      { step: 3, title: 'Address & Bank' },
      { step: 5, title: 'Member Details' },
      { step: 6, title: 'Review & Submit' },
    ];
  }, [applyingAs]);

  // Ensure currentStep stays valid if user switches applyingAs between Member and Organizer
  useEffect(() => {
    if (applyingAs === 'organizer' && currentStep === 5) {
      setCurrentStep(4);
    } else if (applyingAs === 'member' && currentStep === 4) {
      setCurrentStep(5);
    }
  }, [applyingAs, currentStep]);

  const requestedDocsSet = useMemo(
    () => new Set<KycDocumentKey>(submission?.requestedDocuments ?? []),
    [submission?.requestedDocuments]
  );

  const existingUploadedSet = useMemo(
    () => new Set<KycDocumentKey>(submission?.uploadedDocuments ?? []),
    [submission?.uploadedDocuments]
  );

  const hasDocSatisfied = (key: KycDocumentKey): boolean => {
    if (files[key]) return true;
    if (requestedDocsSet.has(key)) return false; // Must re-upload if admin requested it
    return existingUploadedSet.has(key);
  };

  const setFileFor = (key: KycDocumentKey, file: PreparedProofFile | null) => {
    setFiles((prev) => ({ ...prev, [key]: file }));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const updateReference = (idx: number, field: keyof KycReference, value: string) => {
    setReferences((prev) =>
      prev.map((ref, i) => (i === idx ? { ...ref, [field]: value } : ref))
    );
  };

  const validateStep = (step: StepNumber): Record<string, string> => {
    const nextErrors: Record<string, string> = {};

    if (step === 1) {
      if (fullName.trim().length < 2) nextErrors.fullName = 'Enter your full legal name.';
      if (!dateOfBirth) {
        nextErrors.dateOfBirth = 'Select your date of birth.';
      } else {
        const dob = new Date(`${dateOfBirth}T00:00:00`);
        const today = new Date();
        const age = today.getFullYear() - dob.getFullYear();
        if (Number.isNaN(dob.getTime()) || age < 18 || age > 110) {
          nextErrors.dateOfBirth = 'Applicant must be at least 18 years old.';
        }
      }
      if (phone.trim().replace(/\D/g, '').length < 10) {
        nextErrors.phone = 'Enter a valid 10-digit Indian mobile number.';
      }
      if (address.trim().length < 5) nextErrors.address = 'Enter your complete residential address.';
      if (city.trim().length < 2) nextErrors.city = 'Enter your city.';
      if (!stateName.trim()) nextErrors.stateName = 'Select your state or union territory.';
      const pinCheck = validatePincode(pincode);
      if (!pinCheck.valid) nextErrors.pincode = pinCheck.error ?? 'Invalid pincode.';
    }

    if (step === 2) {
      const aadhaarCheck = validateAadhaarNumber(aadhaarNumber);
      if (!aadhaarCheck.valid) nextErrors.aadhaarNumber = aadhaarCheck.error ?? 'Invalid Aadhaar.';
      if (!hasDocSatisfied('aadhaarPdf')) {
        nextErrors.aadhaarPdf = requestedDocsSet.has('aadhaarPdf')
          ? 'Please re-upload your Aadhaar PDF as requested.'
          : 'Upload your Aadhaar Card PDF.';
      }
      const panCheck = validatePanNumber(panNumber);
      if (!panCheck.valid) nextErrors.panNumber = panCheck.error ?? 'Invalid PAN.';
      if (!hasDocSatisfied('panPdf')) {
        nextErrors.panPdf = requestedDocsSet.has('panPdf')
          ? 'Please re-upload your PAN Card PDF as requested.'
          : 'Upload your PAN Card PDF.';
      }
      if (!hasDocSatisfied('selfiePhoto')) {
        nextErrors.selfiePhoto = requestedDocsSet.has('selfiePhoto')
          ? 'Please re-upload your selfie / passport photo as requested.'
          : 'Upload a clear selfie or passport-size photo (JPG/PNG).';
      }
    }

    if (step === 3) {
      if (!hasDocSatisfied('addressProofPdf')) {
        nextErrors.addressProofPdf = requestedDocsSet.has('addressProofPdf')
          ? 'Please re-upload your address proof PDF as requested.'
          : 'Upload your address proof PDF.';
      }
      if (bankAccountHolderName.trim().length < 2) {
        nextErrors.bankAccountHolderName = 'Enter the bank account holder name.';
      }
      if (bankName.trim().length < 2) nextErrors.bankName = 'Enter your bank name.';
      if (bankAccountNumber.trim().length < 6) {
        nextErrors.bankAccountNumber = 'Enter a valid bank account number (at least 6 characters).';
      }
      const ifscCheck = validateIfscCode(bankIfsc);
      if (!ifscCheck.valid) nextErrors.bankIfsc = ifscCheck.error ?? 'Invalid IFSC code.';
      if (!hasDocSatisfied('bankProofPdf')) {
        nextErrors.bankProofPdf = requestedDocsSet.has('bankProofPdf')
          ? 'Please re-upload your cancelled cheque / passbook PDF as requested.'
          : 'Upload a cancelled cheque or bank passbook PDF.';
      }
    }

    if (step === 4 && applyingAs === 'organizer') {
      if (firmName.trim().length < 2) nextErrors.firmName = 'Enter your registered firm or company name.';
      if (registrationNumber.trim().length < 2) {
        nextErrors.registrationNumber = 'Enter your Chit Fund registration number.';
      }
      if (!hasDocSatisfied('registrationCertPdf')) {
        nextErrors.registrationCertPdf = requestedDocsSet.has('registrationCertPdf')
          ? 'Please re-upload your registration certificate PDF as requested.'
          : 'Upload your Chit Fund registration certificate PDF.';
      }
      const gstCheck = validateGstNumber(gstNumber);
      if (!gstCheck.valid) nextErrors.gstNumber = gstCheck.error ?? 'Invalid GST number.';
      if (officeAddress.trim().length < 5) nextErrors.officeAddress = 'Enter your office address.';
      const yrs = Number(yearsOfExperience);
      if (yearsOfExperience.trim() === '' || Number.isNaN(yrs) || yrs < 0 || yrs > 80) {
        nextErrors.yearsOfExperience = 'Enter valid years of experience (0–80).';
      }
      references.forEach((ref, idx) => {
        if (ref.name.trim().length < 2) {
          nextErrors[`ref_${idx}_name`] = `Enter Reference ${idx + 1} full name.`;
        }
        if (ref.phone.trim().replace(/\D/g, '').length < 10) {
          nextErrors[`ref_${idx}_phone`] = `Enter Reference ${idx + 1} valid phone number.`;
        }
        if (ref.relationship.trim().length < 2) {
          nextErrors[`ref_${idx}_relationship`] = `Enter Reference ${idx + 1} relationship / role.`;
        }
      });
    }

    if (step === 5 && applyingAs === 'member') {
      if (occupation.trim().length < 2) nextErrors.occupation = 'Enter your occupation.';
      if (!incomeRange) nextErrors.incomeRange = 'Select your annual income range.';
      if (nomineeName.trim().length < 2) nextErrors.nomineeName = 'Enter your nominee name.';
      if (nomineeRelationship.trim().length < 2) {
        nextErrors.nomineeRelationship = 'Enter your relationship with the nominee.';
      }
      if (nomineePhone.trim().replace(/\D/g, '').length < 10) {
        nextErrors.nomineePhone = 'Enter a valid 10-digit nominee phone number.';
      }
    }

    if (step === 6) {
      if (!confirmedAccurate) {
        nextErrors.confirmedAccurate =
          'Confirm that all details and uploaded proofs are genuine and accurate.';
      }
    }

    return nextErrors;
  };

  const currentStepIndex = activeSteps.findIndex((s) => s.step === currentStep);

  const handleNext = () => {
    const stepErrors = validateStep(currentStep);
    setErrors(stepErrors);
    if (Object.keys(stepErrors).length > 0) {
      showToast({
        variant: 'error',
        title: 'Incomplete step',
        description: 'Please fix the highlighted fields before continuing.',
      });
      return;
    }
    const nextStep = activeSteps[currentStepIndex + 1];
    if (nextStep) {
      setCurrentStep(nextStep.step);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleBack = () => {
    setErrors({});
    const prevStep = activeSteps[currentStepIndex - 1];
    if (prevStep) {
      setCurrentStep(prevStep.step);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSubmit = async () => {
    // Re-validate all active steps before submitting
    const allErrors: Record<string, string> = {};
    for (const s of activeSteps) {
      Object.assign(allErrors, validateStep(s.step));
    }
    setErrors(allErrors);
    if (Object.keys(allErrors).length > 0) {
      showToast({
        variant: 'error',
        title: 'Incomplete verification',
        description: 'Please complete all required fields and proofs before submitting.',
      });
      return;
    }
    if (!user?.uid || !user.email) return;

    setSubmitting(true);
    setSubmitError(null);
    try {
      const cleanFiles: Partial<Record<KycDocumentKey, PreparedProofFile>> = {};
      for (const [key, val] of Object.entries(files)) {
        if (val) {
          cleanFiles[key as KycDocumentKey] = val;
        }
      }

      await submitKycApplication({
        userId: user.uid,
        email: user.email,
        isResubmission: Boolean(submission),
        existingUploadedDocs: submission?.uploadedDocuments ?? [],
        applyingAs,
        fullName,
        dateOfBirth,
        phone,
        address,
        city,
        state: stateName,
        pincode,
        aadhaarNumber: aadhaarNumber.replace(/\D/g, ''),
        panNumber: panNumber.trim().toUpperCase(),
        bankAccountHolderName,
        bankName,
        bankAccountNumber,
        bankIfsc: bankIfsc.trim().toUpperCase(),
        firmName,
        registrationNumber,
        gstNumber,
        officeAddress,
        yearsOfExperience: applyingAs === 'organizer' ? Number(yearsOfExperience) : null,
        references: applyingAs === 'organizer' ? references : [],
        occupation,
        incomeRange,
        nomineeName,
        nomineeRelationship,
        nomineePhone,
        files: cleanFiles,
      });

      setFiles({});
      setEditingResubmit(false);
      setConfirmationEmailSentTo(user.email);
      showToast({
        variant: 'success',
        title:
          applyingAs === 'organizer'
            ? 'KYC & Organizer application submitted'
            : 'KYC verification submitted',
        description: `A confirmation email has been sent to ${user.email}.`,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not submit KYC verification. Please try again.';
      setSubmitError(msg);
      showToast({
        variant: 'error',
        title: 'Submission failed',
        description: 'Could not submit KYC verification. Please review and try again.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const dashboardHome = getDashboardPathForRole(role);

  const showStatusCardOnly =
    !editingResubmit &&
    submission &&
    (submission.status === 'pending' || submission.status === 'approved');

  return (
    <div className="min-h-screen bg-surface-subtle text-slate-900">
      {/* Compact top navigation bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
          >
            <BrandMark size={26} />
            <span className="font-display text-base font-bold tracking-tight text-slate-950">
              ApnaChit
            </span>
          </Link>

          <Link
            to={dashboardHome}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-950 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to dashboard</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950">
              KYC Verification
            </h1>
            <p className="mt-1 text-sm text-slate-600 max-w-2xl">
              Mandatory identity, address, and bank verification required for both members and chit fund organizers on ApnaChit.
            </p>
          </div>
          {role !== 'admin' && <StatusBadge status={kycStatus} />}
        </div>

        {/* Redirect explanation banner from useKycGuard / KycGate */}
        {state?.redirectMessage && role !== 'admin' && kycStatus !== 'approved' && (
          <div
            role="status"
            className="flex items-start gap-3 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3.5 text-sm text-brand-900"
          >
            <Info className="h-5 w-5 text-brand-700 shrink-0 mt-0.5" aria-hidden="true" />
            <p>{state.redirectMessage}</p>
          </div>
        )}

        {/* Admin exempt notice */}
        {role === 'admin' ? (
          <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                <ShieldCheck className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-slate-950">
                  Admin accounts are exempt from KYC
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  As a platform administrator, you do not need to submit KYC documents. You can review member and organizer submissions in the Admin Console.
                </p>
                <Link
                  to="/admin/kyc"
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800 transition-colors"
                >
                  <span>Go to Admin KYC Queue</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </section>
        ) : loadingSub ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <Skeleton variant="block" className="h-12 w-full" />
            <Skeleton variant="block" className="h-48 w-full" />
          </div>
        ) : loadError ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
            {loadError}
          </div>
        ) : showStatusCardOnly ? (
          /* Submitted (pending) or Approved summary view */
          <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div
                  className={[
                    'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl',
                    submission.status === 'approved'
                      ? 'bg-accent-50 text-accent-700'
                      : 'bg-amber-50 text-amber-700',
                  ].join(' ')}
                >
                  {submission.status === 'approved' ? (
                    <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                  ) : (
                    <Clock className="h-6 w-6" aria-hidden="true" />
                  )}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-lg font-bold text-slate-950">
                      {submission.status === 'approved'
                        ? 'Your KYC is verified and approved'
                        : 'Your KYC verification is under review'}
                    </h2>
                    <StatusBadge status={submission.status} />
                  </div>
                  <p className="mt-1 text-sm text-slate-600">
                    {submission.status === 'approved'
                      ? 'You can join chit groups, track installments, and participate in payouts.'
                      : submission.applyingAs === 'organizer'
                        ? 'Our compliance team is reviewing your KYC documents and organizer application. Your organizer request can be approved once KYC is verified.'
                        : 'Our compliance team is reviewing your documents. Restricted actions will unlock automatically upon approval.'}
                  </p>
                  {submission.status === 'pending' && (confirmationEmailSentTo || submission.email || user?.email) && (
                    <p className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-brand-100 bg-brand-50/70 px-3 py-1.5 text-xs font-medium text-brand-900">
                      <Mail className="h-3.5 w-3.5 shrink-0 text-brand-700" aria-hidden="true" />
                      <span>
                        A confirmation email has been sent to{' '}
                        {confirmationEmailSentTo || submission.email || user?.email}.
                      </span>
                    </p>
                  )}
                </div>
              </div>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 border-t border-slate-100 pt-5 text-sm">
              <div>
                <dt className="text-xs font-medium text-slate-500">Applying as</dt>
                <dd className="mt-1">
                  <StatusBadge status={submission.applyingAs} />
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Full Name</dt>
                <dd className="mt-1 font-medium text-slate-900">{submission.fullName || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Aadhaar / PAN</dt>
                <dd className="mt-1 font-mono tabular-nums text-slate-800">
                  {maskAadhaar(submission.aadhaarNumber)} · {submission.panNumber || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Bank Account</dt>
                <dd className="mt-1 font-mono tabular-nums text-slate-800">
                  {submission.bankName || '—'} ({maskAccountNumber(submission.bankAccountNumber)})
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Submitted</dt>
                <dd className="mt-1 font-mono tabular-nums text-slate-700">
                  {formatDateTime(submission.submittedAt)}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Last Updated</dt>
                <dd className="mt-1 font-mono tabular-nums text-slate-700">
                  {formatDateTime(submission.updatedAt)}
                </dd>
              </div>
            </dl>

            <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-5">
              <Link
                to={dashboardHome}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800 transition-colors"
              >
                <span>Return to dashboard</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>

              {submission.status === 'approved' && role === 'member' && (
                <Link
                  to="/become-organizer"
                  className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors"
                >
                  <Building2 className="h-4 w-4 text-brand-700" aria-hidden="true" />
                  <span>Apply to become an organizer</span>
                </Link>
              )}
            </div>
          </section>
        ) : (
          /* Multi-Step KYC Wizard */
          <div className="space-y-6">
            {/* Admin feedback alert when needs_more_info or rejected */}
            {submission &&
              (submission.status === 'needs_more_info' || submission.status === 'rejected') && (
                <section
                  role="alert"
                  className={[
                    'rounded-xl border p-5 space-y-2',
                    submission.status === 'rejected'
                      ? 'border-red-200 bg-red-50/80 text-red-950'
                      : 'border-amber-200 bg-amber-50/80 text-amber-950',
                  ].join(' ')}
                >
                  <div className="flex items-center gap-2 font-semibold text-sm">
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {submission.status === 'rejected'
                        ? 'Your previous KYC submission was rejected'
                        : 'Admin requested additional information / document re-uploads'}
                    </span>
                  </div>
                  {submission.adminMessage && (
                    <p className="text-sm leading-relaxed">{submission.adminMessage}</p>
                  )}
                  {submission.requestedDocuments.length > 0 && (
                    <div className="pt-1">
                      <p className="text-xs font-semibold uppercase tracking-wide opacity-80">
                        Documents to re-upload:
                      </p>
                      <ul className="mt-1 list-disc pl-5 text-sm space-y-0.5">
                        {submission.requestedDocuments.map((docKey) => (
                          <li key={docKey}>{KYC_DOCUMENT_LABELS[docKey]}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </section>
              )}

            {/* Role selector at top */}
            <section
              aria-label="Choose verification role"
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Select your role
              </p>
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setApplyingAs('member')}
                  aria-pressed={applyingAs === 'member'}
                  className={[
                    'flex items-start gap-3.5 rounded-xl border p-4 text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700',
                    applyingAs === 'member'
                      ? 'border-brand-700 bg-brand-50/60 ring-1 ring-brand-700'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50',
                  ].join(' ')}
                >
                  <div
                    className={[
                      'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                      applyingAs === 'member'
                        ? 'bg-brand-700 text-white'
                        : 'bg-slate-100 text-slate-600',
                    ].join(' ')}
                  >
                    <Users className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="font-display text-sm font-bold text-slate-950">I am a Member</p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Complete personal, identity, bank, and nominee details to join chit groups.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setApplyingAs('organizer')}
                  aria-pressed={applyingAs === 'organizer'}
                  className={[
                    'flex items-start gap-3.5 rounded-xl border p-4 text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700',
                    applyingAs === 'organizer'
                      ? 'border-brand-700 bg-brand-50/60 ring-1 ring-brand-700'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50',
                  ].join(' ')}
                >
                  <div
                    className={[
                      'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                      applyingAs === 'organizer'
                        ? 'bg-brand-700 text-white'
                        : 'bg-slate-100 text-slate-600',
                    ].join(' ')}
                  >
                    <UserCheck className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="font-display text-sm font-bold text-slate-950">
                      I want to be an Organizer
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      One combined KYC & organizer submission including Chit Fund registration and references.
                    </p>
                  </div>
                </button>
              </div>
            </section>

            {/* Step progress indicator */}
            <nav aria-label="KYC verification steps" className="rounded-xl border border-slate-200 bg-white p-4">
              <ol className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {activeSteps.map((item, idx) => {
                  const isCurrent = item.step === currentStep;
                  const isCompleted = idx < currentStepIndex;
                  return (
                    <li key={item.step}>
                      <button
                        type="button"
                        onClick={() => {
                          if (idx <= currentStepIndex) {
                            setErrors({});
                            setCurrentStep(item.step);
                          }
                        }}
                        disabled={idx > currentStepIndex}
                        className={[
                          'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors',
                          isCurrent
                            ? 'bg-brand-50 text-brand-900 font-semibold border border-brand-200'
                            : isCompleted
                              ? 'text-slate-700 hover:bg-slate-50 cursor-pointer'
                              : 'text-slate-400 cursor-not-allowed',
                        ].join(' ')}
                      >
                        <span
                          className={[
                            'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-mono tabular-nums font-semibold',
                            isCurrent
                              ? 'bg-brand-700 text-white'
                              : isCompleted
                                ? 'bg-accent-600 text-white'
                                : 'bg-slate-200 text-slate-600',
                          ].join(' ')}
                        >
                          {item.step}
                        </span>
                        <span className="truncate">{item.title}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </nav>

            {/* Step content card */}
            <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-6">
              {/* STEP 1: Personal Details */}
              {currentStep === 1 && (
                <div className="space-y-5">
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-950">
                      Step 1 — Personal Details
                    </h2>
                    <p className="mt-0.5 text-sm text-slate-600">
                      Enter details exactly as printed on your Aadhaar and PAN cards.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField label="Full legal name" id="kyc-fullname" required error={errors.fullName}>
                      <input
                        id="kyc-fullname"
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="As printed on PAN / Aadhaar"
                        className={inputClasses(Boolean(errors.fullName))}
                      />
                    </FormField>

                    <FormField label="Date of birth" id="kyc-dob" required error={errors.dateOfBirth}>
                      <input
                        id="kyc-dob"
                        type="date"
                        value={dateOfBirth}
                        onChange={(e) => setDateOfBirth(e.target.value)}
                        className={inputClasses(Boolean(errors.dateOfBirth))}
                      />
                    </FormField>

                    <FormField label="Mobile number" id="kyc-phone" required error={errors.phone}>
                      <input
                        id="kyc-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 98765 43210"
                        className={inputClasses(Boolean(errors.phone))}
                      />
                    </FormField>

                    <FormField label="Email address" id="kyc-email" hint="Linked to your Google sign-in">
                      <input
                        id="kyc-email"
                        type="email"
                        value={user?.email ?? ''}
                        disabled
                        className={inputClasses(false)}
                      />
                    </FormField>
                  </div>

                  <FormField label="Residential address" id="kyc-address" required error={errors.address}>
                    <textarea
                      id="kyc-address"
                      rows={2}
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="House / Flat no., Street, Locality"
                      className={inputClasses(Boolean(errors.address))}
                    />
                  </FormField>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <FormField label="City" id="kyc-city" required error={errors.city}>
                      <input
                        id="kyc-city"
                        type="text"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className={inputClasses(Boolean(errors.city))}
                      />
                    </FormField>

                    <FormField label="State / UT" id="kyc-state" required error={errors.stateName}>
                      <select
                        id="kyc-state"
                        value={stateName}
                        onChange={(e) => setStateName(e.target.value)}
                        className={inputClasses(Boolean(errors.stateName))}
                      >
                        <option value="">Select state</option>
                        {INDIAN_STATES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </FormField>

                    <FormField label="Pincode" id="kyc-pincode" required error={errors.pincode}>
                      <input
                        id="kyc-pincode"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={pincode}
                        onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="6 digits"
                        className={`${inputClasses(Boolean(errors.pincode))} font-mono tabular-nums`}
                      />
                    </FormField>
                  </div>
                </div>
              )}

              {/* STEP 2: Identity Proofs */}
              {currentStep === 2 && (
                <div className="space-y-5">
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-950">
                      Step 2 — Identity Proofs
                    </h2>
                    <p className="mt-0.5 text-sm text-slate-600">
                      Provide verified Aadhaar (12 digits with Verhoeff checksum), PAN, and a clear recent photograph.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField
                      label="Aadhaar number (12 digits)"
                      id="kyc-aadhaar"
                      required
                      hint="Validated using official Verhoeff checksum"
                      error={errors.aadhaarNumber}
                    >
                      <input
                        id="kyc-aadhaar"
                        type="text"
                        inputMode="numeric"
                        maxLength={14}
                        value={aadhaarNumber}
                        onChange={(e) => setAadhaarNumber(e.target.value.replace(/[^\d\s]/g, '').slice(0, 14))}
                        placeholder="XXXX XXXX XXXX"
                        className={`${inputClasses(Boolean(errors.aadhaarNumber))} font-mono tabular-nums`}
                      />
                    </FormField>

                    <FormField
                      label="PAN number"
                      id="kyc-pan"
                      required
                      hint="Format: ABCDE1234F"
                      error={errors.panNumber}
                    >
                      <input
                        id="kyc-pan"
                        type="text"
                        maxLength={10}
                        value={panNumber}
                        onChange={(e) => setPanNumber(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10))}
                        placeholder="ABCDE1234F"
                        className={`${inputClasses(Boolean(errors.panNumber))} font-mono tabular-nums uppercase`}
                      />
                    </FormField>
                  </div>

                  <div className="space-y-4 pt-1">
                    <FileUploadField
                      label="Aadhaar Card PDF"
                      hint="PDF format only, maximum 650 KB"
                      kind="pdf"
                      value={files.aadhaarPdf ?? null}
                      alreadyUploaded={existingUploadedSet.has('aadhaarPdf')}
                      reuploadRequested={requestedDocsSet.has('aadhaarPdf')}
                      error={errors.aadhaarPdf}
                      onChange={(f) => setFileFor('aadhaarPdf', f)}
                    />

                    <FileUploadField
                      label="PAN Card PDF"
                      hint="PDF format only, maximum 650 KB"
                      kind="pdf"
                      value={files.panPdf ?? null}
                      alreadyUploaded={existingUploadedSet.has('panPdf')}
                      reuploadRequested={requestedDocsSet.has('panPdf')}
                      error={errors.panPdf}
                      onChange={(f) => setFileFor('panPdf', f)}
                    />

                    <FileUploadField
                      label="Selfie or Passport Photo"
                      hint="JPG or PNG image (large photos are automatically optimized)"
                      kind="image"
                      value={files.selfiePhoto ?? null}
                      alreadyUploaded={existingUploadedSet.has('selfiePhoto')}
                      reuploadRequested={requestedDocsSet.has('selfiePhoto')}
                      error={errors.selfiePhoto}
                      onChange={(f) => setFileFor('selfiePhoto', f)}
                    />
                  </div>
                </div>
              )}

              {/* STEP 3: Address Proof & Bank Details */}
              {currentStep === 3 && (
                <div className="space-y-5">
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-950">
                      Step 3 — Address Proof & Bank Details
                    </h2>
                    <p className="mt-0.5 text-sm text-slate-600">
                      Bank account details are verified for installment collections and prize payout settlements.
                    </p>
                  </div>

                  <FileUploadField
                    label="Address Proof PDF"
                    hint="Utility bill, passport, voter ID, or bank statement (PDF, max 650 KB)"
                    kind="pdf"
                    value={files.addressProofPdf ?? null}
                    alreadyUploaded={existingUploadedSet.has('addressProofPdf')}
                    reuploadRequested={requestedDocsSet.has('addressProofPdf')}
                    error={errors.addressProofPdf}
                    onChange={(f) => setFileFor('addressProofPdf', f)}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                    <FormField
                      label="Account holder name"
                      id="kyc-bank-holder"
                      required
                      error={errors.bankAccountHolderName}
                    >
                      <input
                        id="kyc-bank-holder"
                        type="text"
                        value={bankAccountHolderName}
                        onChange={(e) => setBankAccountHolderName(e.target.value)}
                        className={inputClasses(Boolean(errors.bankAccountHolderName))}
                      />
                    </FormField>

                    <FormField label="Bank name" id="kyc-bank-name" required error={errors.bankName}>
                      <input
                        id="kyc-bank-name"
                        type="text"
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        placeholder="e.g., State Bank of India"
                        className={inputClasses(Boolean(errors.bankName))}
                      />
                    </FormField>

                    <FormField
                      label="Account number"
                      id="kyc-bank-acc"
                      required
                      error={errors.bankAccountNumber}
                    >
                      <input
                        id="kyc-bank-acc"
                        type="text"
                        inputMode="numeric"
                        value={bankAccountNumber}
                        onChange={(e) =>
                          setBankAccountNumber(e.target.value.replace(/[^0-9A-Za-z]/g, '').slice(0, 30))
                        }
                        className={`${inputClasses(Boolean(errors.bankAccountNumber))} font-mono tabular-nums`}
                      />
                    </FormField>

                    <FormField
                      label="IFSC code"
                      id="kyc-bank-ifsc"
                      required
                      hint="11 characters (e.g., SBIN0001234)"
                      error={errors.bankIfsc}
                    >
                      <input
                        id="kyc-bank-ifsc"
                        type="text"
                        maxLength={11}
                        value={bankIfsc}
                        onChange={(e) =>
                          setBankIfsc(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11))
                        }
                        placeholder="SBIN0001234"
                        className={`${inputClasses(Boolean(errors.bankIfsc))} font-mono tabular-nums uppercase`}
                      />
                    </FormField>
                  </div>

                  <FileUploadField
                    label="Cancelled Cheque or Passbook Front Page PDF"
                    hint="PDF format only, maximum 650 KB"
                    kind="pdf"
                    value={files.bankProofPdf ?? null}
                    alreadyUploaded={existingUploadedSet.has('bankProofPdf')}
                    reuploadRequested={requestedDocsSet.has('bankProofPdf')}
                    error={errors.bankProofPdf}
                    onChange={(f) => setFileFor('bankProofPdf', f)}
                  />
                </div>
              )}

              {/* STEP 4: Organizer-Only Proofs */}
              {currentStep === 4 && applyingAs === 'organizer' && (
                <div className="space-y-5">
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-950">
                      Step 4 — Organizer Registration & References
                    </h2>
                    <p className="mt-0.5 text-sm text-slate-600">
                      Required for chit fund foremen under the Chit Funds Act, 1982. This also submits your organizer role request in one combined application.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField label="Firm / Company name" id="kyc-firm" required error={errors.firmName}>
                      <input
                        id="kyc-firm"
                        type="text"
                        value={firmName}
                        onChange={(e) => setFirmName(e.target.value)}
                        className={inputClasses(Boolean(errors.firmName))}
                      />
                    </FormField>

                    <FormField
                      label="Chit Fund registration number"
                      id="kyc-regno"
                      required
                      error={errors.registrationNumber}
                    >
                      <input
                        id="kyc-regno"
                        type="text"
                        value={registrationNumber}
                        onChange={(e) => setRegistrationNumber(e.target.value)}
                        className={`${inputClasses(Boolean(errors.registrationNumber))} font-mono tabular-nums`}
                      />
                    </FormField>

                    <FormField
                      label="GST number (optional)"
                      id="kyc-gst"
                      hint="15-character GSTIN if registered"
                      error={errors.gstNumber}
                    >
                      <input
                        id="kyc-gst"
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
                      id="kyc-exp"
                      required
                      error={errors.yearsOfExperience}
                    >
                      <input
                        id="kyc-exp"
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
                    id="kyc-office"
                    required
                    error={errors.officeAddress}
                  >
                    <textarea
                      id="kyc-office"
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
                    value={files.registrationCertPdf ?? null}
                    alreadyUploaded={existingUploadedSet.has('registrationCertPdf')}
                    reuploadRequested={requestedDocsSet.has('registrationCertPdf')}
                    error={errors.registrationCertPdf}
                    onChange={(f) => setFileFor('registrationCertPdf', f)}
                  />

                  <div className="space-y-4 border-t border-slate-100 pt-5">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">Two Professional References</h3>
                      <p className="text-xs text-slate-500">
                        Provide two verifiable contacts familiar with your chit fund operations.
                      </p>
                    </div>

                    {references.map((ref, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3"
                      >
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Reference {idx + 1}
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <FormField
                            label="Full name"
                            id={`kyc-ref-${idx}-name`}
                            required
                            error={errors[`ref_${idx}_name`]}
                          >
                            <input
                              id={`kyc-ref-${idx}-name`}
                              type="text"
                              value={ref.name}
                              onChange={(e) => updateReference(idx, 'name', e.target.value)}
                              className={inputClasses(Boolean(errors[`ref_${idx}_name`]))}
                            />
                          </FormField>

                          <FormField
                            label="Phone number"
                            id={`kyc-ref-${idx}-phone`}
                            required
                            error={errors[`ref_${idx}_phone`]}
                          >
                            <input
                              id={`kyc-ref-${idx}-phone`}
                              type="tel"
                              value={ref.phone}
                              onChange={(e) => updateReference(idx, 'phone', e.target.value)}
                              className={inputClasses(Boolean(errors[`ref_${idx}_phone`]))}
                            />
                          </FormField>

                          <FormField
                            label="Relationship / Role"
                            id={`kyc-ref-${idx}-rel`}
                            required
                            error={errors[`ref_${idx}_relationship`]}
                          >
                            <input
                              id={`kyc-ref-${idx}-rel`}
                              type="text"
                              value={ref.relationship}
                              onChange={(e) => updateReference(idx, 'relationship', e.target.value)}
                              placeholder="e.g., Chartered Accountant"
                              className={inputClasses(Boolean(errors[`ref_${idx}_relationship`]))}
                            />
                          </FormField>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* STEP 5: Member-Only Proofs */}
              {currentStep === 5 && applyingAs === 'member' && (
                <div className="space-y-5">
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-950">
                      Step 5 — Member Financial Profile & Nominee
                    </h2>
                    <p className="mt-0.5 text-sm text-slate-600">
                      Provide your occupation, income bracket, and a designated nominee for your chit subscriptions.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField label="Occupation" id="kyc-occupation" required error={errors.occupation}>
                      <input
                        id="kyc-occupation"
                        type="text"
                        value={occupation}
                        onChange={(e) => setOccupation(e.target.value)}
                        placeholder="e.g., Salaried, Self-employed, Business owner"
                        className={inputClasses(Boolean(errors.occupation))}
                      />
                    </FormField>

                    <FormField
                      label="Annual income range"
                      id="kyc-income"
                      required
                      error={errors.incomeRange}
                    >
                      <select
                        id="kyc-income"
                        value={incomeRange}
                        onChange={(e) => setIncomeRange(e.target.value)}
                        className={inputClasses(Boolean(errors.incomeRange))}
                      >
                        <option value="">Select income range</option>
                        {INCOME_RANGES.map((range) => (
                          <option key={range} value={range}>
                            {range}
                          </option>
                        ))}
                      </select>
                    </FormField>
                  </div>

                  <div className="border-t border-slate-100 pt-5 space-y-4">
                    <h3 className="text-sm font-semibold text-slate-900">Nominee Details</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <FormField
                        label="Nominee full name"
                        id="kyc-nominee-name"
                        required
                        error={errors.nomineeName}
                      >
                        <input
                          id="kyc-nominee-name"
                          type="text"
                          value={nomineeName}
                          onChange={(e) => setNomineeName(e.target.value)}
                          className={inputClasses(Boolean(errors.nomineeName))}
                        />
                      </FormField>

                      <FormField
                        label="Relationship"
                        id="kyc-nominee-rel"
                        required
                        error={errors.nomineeRelationship}
                      >
                        <input
                          id="kyc-nominee-rel"
                          type="text"
                          value={nomineeRelationship}
                          onChange={(e) => setNomineeRelationship(e.target.value)}
                          placeholder="e.g., Spouse, Parent, Sibling"
                          className={inputClasses(Boolean(errors.nomineeRelationship))}
                        />
                      </FormField>

                      <FormField
                        label="Nominee phone"
                        id="kyc-nominee-phone"
                        required
                        error={errors.nomineePhone}
                      >
                        <input
                          id="kyc-nominee-phone"
                          type="tel"
                          value={nomineePhone}
                          onChange={(e) => setNomineePhone(e.target.value)}
                          className={inputClasses(Boolean(errors.nomineePhone))}
                        />
                      </FormField>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 6: Review & Submit */}
              {currentStep === 6 && (
                <div className="space-y-5">
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-950">
                      Step 6 — Review & Submit
                    </h2>
                    <p className="mt-0.5 text-sm text-slate-600">
                      Verify all entered details and uploaded documents before submitting for compliance review.
                    </p>
                  </div>

                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/40">
                    <div className="p-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Role & Personal Details
                        </h3>
                        <StatusBadge status={applyingAs} />
                      </div>
                      <dl className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                        <div>
                          <dt className="text-xs text-slate-500">Full Name</dt>
                          <dd className="font-medium text-slate-900">{fullName}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500">Date of Birth</dt>
                          <dd className="font-mono tabular-nums text-slate-800">{dateOfBirth}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500">Phone</dt>
                          <dd className="font-mono tabular-nums text-slate-800">{phone}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500">Address</dt>
                          <dd className="text-slate-800">
                            {address}, {city}, {stateName} — {pincode}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="p-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Identity & Bank Details
                      </h3>
                      <dl className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                        <div>
                          <dt className="text-xs text-slate-500">Aadhaar Number</dt>
                          <dd className="font-mono tabular-nums text-slate-900">
                            {maskAadhaar(aadhaarNumber)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500">PAN Number</dt>
                          <dd className="font-mono tabular-nums text-slate-900">{panNumber}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500">Bank Account</dt>
                          <dd className="text-slate-900">
                            {bankAccountHolderName} · {bankName}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500">Account / IFSC</dt>
                          <dd className="font-mono tabular-nums text-slate-800">
                            {maskAccountNumber(bankAccountNumber)} · {bankIfsc}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    {applyingAs === 'organizer' ? (
                      <div className="p-4">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Organizer Details (Combined Submission)
                        </h3>
                        <dl className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                          <div>
                            <dt className="text-xs text-slate-500">Firm Name</dt>
                            <dd className="font-medium text-slate-900">{firmName}</dd>
                          </div>
                          <div>
                            <dt className="text-xs text-slate-500">Registration Number</dt>
                            <dd className="font-mono tabular-nums text-slate-900">
                              {registrationNumber}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-xs text-slate-500">GST Number</dt>
                            <dd className="font-mono tabular-nums text-slate-800">
                              {gstNumber || '—'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-xs text-slate-500">Experience</dt>
                            <dd className="font-mono tabular-nums text-slate-800">
                              {yearsOfExperience} years
                            </dd>
                          </div>
                          <div className="sm:col-span-2">
                            <dt className="text-xs text-slate-500">Office Address</dt>
                            <dd className="text-slate-800">{officeAddress}</dd>
                          </div>
                          {references.map((ref, idx) => (
                            <div key={idx}>
                              <dt className="text-xs text-slate-500">Reference {idx + 1}</dt>
                              <dd className="text-slate-800">
                                {ref.name} ({ref.relationship}) · {ref.phone}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    ) : (
                      <div className="p-4">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Member & Nominee Details
                        </h3>
                        <dl className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                          <div>
                            <dt className="text-xs text-slate-500">Occupation</dt>
                            <dd className="text-slate-900">{occupation}</dd>
                          </div>
                          <div>
                            <dt className="text-xs text-slate-500">Annual Income Range</dt>
                            <dd className="text-slate-900">{incomeRange}</dd>
                          </div>
                          <div className="sm:col-span-2">
                            <dt className="text-xs text-slate-500">Nominee</dt>
                            <dd className="text-slate-900">
                              {nomineeName} ({nomineeRelationship}) · {nomineePhone}
                            </dd>
                          </div>
                        </dl>
                      </div>
                    )}

                    <div className="p-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Attached Proof Documents
                      </h3>
                      <ul className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700">
                        {(
                          [
                            'aadhaarPdf',
                            'panPdf',
                            'selfiePhoto',
                            'addressProofPdf',
                            'bankProofPdf',
                            ...(applyingAs === 'organizer'
                              ? (['registrationCertPdf'] as KycDocumentKey[])
                              : []),
                          ] as KycDocumentKey[]
                        ).map((key) => {
                          const newFile = files[key];
                          const onFile = existingUploadedSet.has(key);
                          return (
                            <li
                              key={key}
                              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2"
                            >
                              <FileCheck2
                                className="h-4 w-4 text-accent-600 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate font-medium">
                                {KYC_DOCUMENT_LABELS[key]}
                              </span>
                              <span className="ml-auto text-slate-400 shrink-0">
                                {newFile ? 'New' : onFile ? 'On file' : 'Missing'}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </div>

                  {applyingAs === 'organizer' && (
                    <div className="rounded-xl border border-brand-200 bg-brand-50/70 p-4 text-xs text-brand-900">
                      Submitting this form creates your KYC record and your Organizer Request together. An administrator will verify your KYC first and then approve your Organizer role.
                    </div>
                  )}

                  <label className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={confirmedAccurate}
                      onChange={(e) => {
                        setConfirmedAccurate(e.target.checked);
                        setErrors((prev) => {
                          const next = { ...prev };
                          delete next.confirmedAccurate;
                          return next;
                        });
                      }}
                      className="mt-1 h-4 w-4 rounded border-slate-300 text-brand-700 focus:ring-brand-700"
                    />
                    <span>
                      I declare that all personal, identity, bank, and registration details submitted above are true and belong to me.
                    </span>
                  </label>
                  {errors.confirmedAccurate && (
                    <p role="alert" className="text-xs text-red-700">
                      {errors.confirmedAccurate}
                    </p>
                  )}

                  {submitError && (
                    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
                      {submitError}
                    </div>
                  )}
                </div>
              )}

              {/* Footer navigation controls */}
              <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-5">
                <button
                  type="button"
                  onClick={handleBack}
                  disabled={currentStepIndex === 0 || submitting}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Previous</span>
                </button>

                {currentStep !== 6 ? (
                  <button
                    type="button"
                    onClick={handleNext}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-brand-700 px-5 py-2 text-sm font-medium text-white hover:bg-brand-800 active:scale-[0.99] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
                  >
                    <span>Continue</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSubmit()}
                    disabled={submitting}
                    className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-brand-700 px-5 py-2 text-sm font-medium text-white hover:bg-brand-800 active:scale-[0.99] transition-all disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
                  >
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {submitting
                        ? 'Submitting verification…'
                        : applyingAs === 'organizer'
                          ? 'Submit KYC & Organizer Application'
                          : 'Submit KYC Verification'}
                    </span>
                  </button>
                )}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
