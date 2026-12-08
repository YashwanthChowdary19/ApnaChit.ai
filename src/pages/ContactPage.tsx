import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  Linkedin,
  Mail,
  MapPin,
  Phone,
  Send,
  Share2,
} from 'lucide-react';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ErrorState } from '../components/ErrorState';
import { SectionHeading } from '../components/SectionHeading';
import { useToast } from '../components/Toast';
import { useAuth } from '../hooks/useAuth';
import {
  CONTACT_SUBJECTS,
  submitContactMessageToFirestore,
  type ContactSubject,
} from '../lib/firebase';
import { formatNumber, useFormatSettings } from '../lib/format';
import { siteConfig } from '../lib/siteConfig';

const MAX_NAME_LENGTH = 120;
const MAX_EMAIL_LENGTH = 254;
const MAX_MESSAGE_LENGTH = 2000;
const COOLDOWN_SECONDS = 30;
const COOLDOWN_STORAGE_KEY = 'apnachit_contact_cooldown_until';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface ContactFormValues {
  name: string;
  email: string;
  subject: ContactSubject;
  message: string;
}

interface ContactFormErrors {
  name?: string;
  email?: string;
  subject?: string;
  message?: string;
}

function getRemainingCooldownSeconds(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.sessionStorage.getItem(COOLDOWN_STORAGE_KEY);
    if (!raw) return 0;
    const untilMs = Number(raw);
    if (!Number.isFinite(untilMs)) return 0;
    const remaining = Math.ceil((untilMs - Date.now()) / 1000);
    return remaining > 0 ? remaining : 0;
  } catch {
    return 0;
  }
}

function setCooldownUntilNowPlus30s(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(
      COOLDOWN_STORAGE_KEY,
      String(Date.now() + COOLDOWN_SECONDS * 1000)
    );
  } catch {
    // Ignore storage errors
  }
}

function isSafeExternalUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Contact page (/contact) writing submissions to Firestore contactMessages,
 * keeping stored subject enum values in English while translating all display labels.
 */
export function ContactPage() {
  const { t } = useTranslation(['contact', 'common']);
  useFormatSettings();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [values, setValues] = useState<ContactFormValues>({
    name: '',
    email: '',
    subject: 'General enquiry',
    message: '',
  });
  const [hasEditedName, setHasEditedName] = useState(false);
  const [hasEditedEmail, setHasEditedEmail] = useState(false);

  // Hidden spam honeypot field
  const [honeypot, setHoneypot] = useState('');

  const [errors, setErrors] = useState<ContactFormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedSubject, setSubmittedSubject] = useState<ContactSubject | null>(null);
  const [submittedEmail, setSubmittedEmail] = useState<string>('');
  const [cooldownSeconds, setCooldownSeconds] = useState<number>(() =>
    getRemainingCooldownSeconds()
  );

  // Prefill name and email for signed-in users without overwriting manual input
  useEffect(() => {
    if (!user) return;
    setValues((prev) => ({
      ...prev,
      name: !hasEditedName && !prev.name && user.displayName ? user.displayName : prev.name,
      email: !hasEditedEmail && !prev.email && user.email ? user.email : prev.email,
    }));
  }, [user, hasEditedName, hasEditedEmail]);

  // Countdown timer for 30-second submission cooldown
  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      const remaining = getRemainingCooldownSeconds();
      setCooldownSeconds(remaining);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  const validateContactForm = (formValues: ContactFormValues): ContactFormErrors => {
    const nextErrors: ContactFormErrors = {};

    const trimmedName = formValues.name.trim();
    if (!trimmedName) {
      nextErrors.name = t('contact:validation.nameRequired');
    } else if (trimmedName.length > MAX_NAME_LENGTH) {
      nextErrors.name = t('contact:validation.nameMax', {
        max: formatNumber(MAX_NAME_LENGTH),
      });
    }

    const trimmedEmail = formValues.email.trim();
    if (!trimmedEmail) {
      nextErrors.email = t('contact:validation.emailRequired');
    } else if (trimmedEmail.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(trimmedEmail)) {
      nextErrors.email = t('contact:validation.emailInvalid');
    }

    if (!CONTACT_SUBJECTS.includes(formValues.subject)) {
      nextErrors.subject = t('contact:validation.subjectInvalid');
    }

    const trimmedMessage = formValues.message.trim();
    if (!trimmedMessage) {
      nextErrors.message = t('contact:validation.messageRequired');
    } else if (trimmedMessage.length > MAX_MESSAGE_LENGTH) {
      nextErrors.message = t('contact:validation.messageMax', {
        max: formatNumber(MAX_MESSAGE_LENGTH),
      });
    }

    return nextErrors;
  };

  const performSubmit = async () => {
    setSubmitError(null);

    if (honeypot.trim().length > 0) {
      setSubmittedSubject(values.subject);
      return;
    }

    const remaining = getRemainingCooldownSeconds();
    if (remaining > 0) {
      setCooldownSeconds(remaining);
      return;
    }

    const validationErrors = validateContactForm(values);
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) {
      return;
    }

    setIsSubmitting(true);
    try {
      const senderEmail = values.email.trim();
      await submitContactMessageToFirestore({
        name: values.name.trim(),
        email: senderEmail,
        subject: values.subject,
        message: values.message.trim(),
        userId: user?.uid ?? null,
      });

      setCooldownUntilNowPlus30s();
      setCooldownSeconds(COOLDOWN_SECONDS);
      setSubmittedSubject(values.subject);
      setSubmittedEmail(senderEmail);
      showToast({
        variant: 'success',
        title: t('contact:success.toastTitle'),
        description: t('contact:success.toastDescription', { email: senderEmail }),
      });
      setValues((prev) => ({
        ...prev,
        subject: 'General enquiry',
        message: '',
      }));
      setErrors({});
    } catch (error) {
      console.error('Contact form submission failed:', error);
      setSubmitError(t('contact:form.deliveryError'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void performSubmit();
  };

  const addressValue = siteConfig.address.trim();
  const phoneValue = siteConfig.phone.trim();
  const emailValue = siteConfig.email.trim();
  const hoursValue = siteConfig.workingHours.trim();

  const socialItems = [
    { label: 'Website', href: siteConfig.socialLinks.website.trim(), icon: Globe },
    { label: 'LinkedIn', href: siteConfig.socialLinks.linkedin.trim(), icon: Linkedin },
    { label: 'X', href: siteConfig.socialLinks.x.trim(), icon: Share2 },
    { label: 'Instagram', href: siteConfig.socialLinks.instagram.trim(), icon: ExternalLink },
  ].filter((item) => item.href.length > 0 && isSafeExternalUrl(item.href));

  const hasAnyDirectContactInfo = Boolean(
    addressValue || phoneValue || emailValue || hoursValue || socialItems.length > 0
  );

  const messageLength = values.message.length;

  return (
    <section
      aria-labelledby="contact-page-heading"
      className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-20"
    >
      <SectionHeading
        id="contact-page-heading"
        eyebrow={t('contact:eyebrow')}
        title={t('contact:title')}
        subtitle={t('contact:subtitle')}
      />

      <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        {/* Main Contact Form */}
        <div className="lg:col-span-8">
          <Card padding="lg">
            {submittedSubject ? (
              <div role="status" aria-live="polite" className="py-6 text-center">
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-accent-50 text-accent-700 border border-accent-100">
                  <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                </div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-slate-950">
                  {t('contact:success.heading')}
                </h2>
                <p className="mt-2.5 mx-auto max-w-md text-sm sm:text-base text-slate-600 leading-relaxed">
                  {t('contact:success.body', {
                    subject: t(`contact:subjects.${submittedSubject}`, {
                      defaultValue: submittedSubject,
                    }),
                  })}
                </p>
                {submittedEmail && (
                  <p className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-brand-100 bg-brand-50/70 px-3 py-1.5 text-xs font-medium text-brand-900">
                    <Mail className="h-3.5 w-3.5 shrink-0 text-brand-700" aria-hidden="true" />
                    <span>
                      {t('contact:success.confirmationSent', { email: submittedEmail })}
                    </span>
                  </p>
                )}

                <div className="mt-7 flex flex-col items-center gap-2.5">
                  <Button
                    variant="secondary"
                    size="md"
                    disabled={cooldownSeconds > 0}
                    onClick={() => setSubmittedSubject(null)}
                  >
                    {cooldownSeconds > 0
                      ? t('contact:success.sendAnotherCountdown', {
                          seconds: formatNumber(cooldownSeconds),
                        })
                      : t('contact:success.sendAnother')}
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="space-y-6">
                {/* Hidden honeypot field */}
                <div className="sr-only" aria-hidden="true">
                  <label htmlFor="contact-company-website">Website</label>
                  <input
                    id="contact-company-website"
                    name="companyWebsite"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={honeypot}
                    onChange={(event) => setHoneypot(event.target.value)}
                  />
                </div>

                {submitError && (
                  <ErrorState
                    compact
                    title={t('contact:form.submissionFailed')}
                    message={submitError}
                    onRetry={() => void performSubmit()}
                    retryLabel={t('common:actions.retry')}
                  />
                )}

                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  {/* Name */}
                  <div>
                    <label
                      htmlFor="contact-name"
                      className="block text-sm font-medium text-slate-900 mb-1.5"
                    >
                      {t('contact:form.nameLabel')}
                    </label>
                    <input
                      id="contact-name"
                      name="name"
                      type="text"
                      autoComplete="name"
                      required
                      maxLength={MAX_NAME_LENGTH}
                      value={values.name}
                      aria-invalid={Boolean(errors.name)}
                      aria-describedby={errors.name ? 'contact-name-error' : undefined}
                      onChange={(event) => {
                        setHasEditedName(true);
                        const nextName = event.target.value;
                        setValues((prev) => ({ ...prev, name: nextName }));
                        if (errors.name) {
                          setErrors((prev) => ({ ...prev, name: undefined }));
                        }
                      }}
                      placeholder={t('contact:form.namePlaceholder')}
                      className={[
                        'w-full min-h-11 rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400',
                        'transition-colors focus:outline-none focus:ring-2',
                        errors.name
                          ? 'border-red-400 focus:border-red-600 focus:ring-red-600/15'
                          : 'border-slate-300 focus:border-brand-700 focus:ring-brand-700/15',
                      ].join(' ')}
                    />
                    {errors.name && (
                      <p
                        id="contact-name-error"
                        role="alert"
                        className="mt-1.5 text-xs font-medium text-red-700"
                      >
                        {errors.name}
                      </p>
                    )}
                  </div>

                  {/* Email */}
                  <div>
                    <label
                      htmlFor="contact-email"
                      className="block text-sm font-medium text-slate-900 mb-1.5"
                    >
                      {t('contact:form.emailLabel')}
                    </label>
                    <input
                      id="contact-email"
                      name="email"
                      type="email"
                      dir="ltr"
                      autoComplete="email"
                      required
                      maxLength={MAX_EMAIL_LENGTH}
                      value={values.email}
                      aria-invalid={Boolean(errors.email)}
                      aria-describedby={errors.email ? 'contact-email-error' : undefined}
                      onChange={(event) => {
                        setHasEditedEmail(true);
                        const nextEmail = event.target.value;
                        setValues((prev) => ({ ...prev, email: nextEmail }));
                        if (errors.email) {
                          setErrors((prev) => ({ ...prev, email: undefined }));
                        }
                      }}
                      placeholder={t('contact:form.emailPlaceholder')}
                      className={[
                        'w-full min-h-11 rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400',
                        'transition-colors focus:outline-none focus:ring-2',
                        errors.email
                          ? 'border-red-400 focus:border-red-600 focus:ring-red-600/15'
                          : 'border-slate-300 focus:border-brand-700 focus:ring-brand-700/15',
                      ].join(' ')}
                    />
                    {errors.email && (
                      <p
                        id="contact-email-error"
                        role="alert"
                        className="mt-1.5 text-xs font-medium text-red-700"
                      >
                        {errors.email}
                      </p>
                    )}
                  </div>
                </div>

                {/* Subject */}
                <div>
                  <label
                    htmlFor="contact-subject"
                    className="block text-sm font-medium text-slate-900 mb-1.5"
                  >
                    {t('contact:form.subjectLabel')}
                  </label>
                  <select
                    id="contact-subject"
                    name="subject"
                    value={values.subject}
                    aria-invalid={Boolean(errors.subject)}
                    aria-describedby={errors.subject ? 'contact-subject-error' : undefined}
                    onChange={(event) => {
                      const nextSubject = event.target.value as ContactSubject;
                      setValues((prev) => ({ ...prev, subject: nextSubject }));
                      if (errors.subject) {
                        setErrors((prev) => ({ ...prev, subject: undefined }));
                      }
                    }}
                    className={[
                      'w-full min-h-11 rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-900',
                      'transition-colors focus:outline-none focus:ring-2',
                      errors.subject
                        ? 'border-red-400 focus:border-red-600 focus:ring-red-600/15'
                        : 'border-slate-300 focus:border-brand-700 focus:ring-brand-700/15',
                    ].join(' ')}
                  >
                    {CONTACT_SUBJECTS.map((subjectOption) => (
                      <option key={subjectOption} value={subjectOption}>
                        {t(`contact:subjects.${subjectOption}`, {
                          defaultValue: subjectOption,
                        })}
                      </option>
                    ))}
                  </select>
                  {errors.subject && (
                    <p
                      id="contact-subject-error"
                      role="alert"
                      className="mt-1.5 text-xs font-medium text-red-700"
                    >
                      {errors.subject}
                    </p>
                  )}
                </div>

                {/* Message with character counter */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label
                      htmlFor="contact-message"
                      className="block text-sm font-medium text-slate-900"
                    >
                      {t('contact:form.messageLabel')}
                    </label>
                    <span
                      id="contact-message-counter"
                      className={[
                        'font-mono tabular-nums text-xs',
                        messageLength > MAX_MESSAGE_LENGTH
                          ? 'text-red-700 font-semibold'
                          : 'text-slate-500',
                      ].join(' ')}
                    >
                      {formatNumber(messageLength)} / {formatNumber(MAX_MESSAGE_LENGTH)}
                    </span>
                  </div>
                  <textarea
                    id="contact-message"
                    name="message"
                    rows={6}
                    dir="auto"
                    required
                    maxLength={MAX_MESSAGE_LENGTH}
                    value={values.message}
                    aria-invalid={Boolean(errors.message)}
                    aria-describedby={
                      errors.message
                        ? 'contact-message-error contact-message-counter'
                        : 'contact-message-counter'
                    }
                    onChange={(event) => {
                      const nextMessage = event.target.value;
                      setValues((prev) => ({ ...prev, message: nextMessage }));
                      if (errors.message) {
                        setErrors((prev) => ({ ...prev, message: undefined }));
                      }
                    }}
                    placeholder={t('contact:form.messagePlaceholder')}
                    className={[
                      'w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 resize-y',
                      'transition-colors focus:outline-none focus:ring-2',
                      errors.message
                        ? 'border-red-400 focus:border-red-600 focus:ring-red-600/15'
                        : 'border-slate-300 focus:border-brand-700 focus:ring-brand-700/15',
                    ].join(' ')}
                  />
                  {errors.message && (
                    <p
                      id="contact-message-error"
                      role="alert"
                      className="mt-1.5 text-xs font-medium text-red-700"
                    >
                      {errors.message}
                    </p>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
                  <p className="text-xs text-slate-500">
                    {cooldownSeconds > 0
                      ? t('contact:form.cooldownNotice', {
                          seconds: formatNumber(cooldownSeconds),
                        })
                      : t('contact:form.privacyHint')}
                  </p>
                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    isLoading={isSubmitting}
                    disabled={cooldownSeconds > 0}
                    leftIcon={<Send className="h-4 w-4" />}
                  >
                    {cooldownSeconds > 0
                      ? t('contact:form.waitButton', {
                          seconds: formatNumber(cooldownSeconds),
                        })
                      : t('contact:form.sendButton')}
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </div>

        {/* Contact Details Side Panel */}
        <aside className="lg:col-span-4" aria-label={t('contact:infoPanel.ariaLabel')}>
          <Card padding="lg" className="bg-surface-subtle">
            <h2 className="font-display text-lg font-semibold text-slate-950">
              {t('contact:infoPanel.heading')}
            </h2>

            {hasAnyDirectContactInfo ? (
              <div className="mt-5 space-y-5">
                {addressValue && (
                  <div className="flex items-start gap-3">
                    <MapPin
                      className="h-4 w-4 text-brand-700 shrink-0 mt-1"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-xs font-semibold text-slate-500">
                        {t('contact:infoPanel.address')}
                      </p>
                      <p className="mt-0.5 text-sm text-slate-800 whitespace-pre-line leading-relaxed">
                        {addressValue}
                      </p>
                    </div>
                  </div>
                )}

                {phoneValue && (
                  <div className="flex items-start gap-3">
                    <Phone
                      className="h-4 w-4 text-brand-700 shrink-0 mt-1"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-xs font-semibold text-slate-500">
                        {t('contact:infoPanel.phone')}
                      </p>
                      <a
                        href={`tel:${phoneValue.replace(/[^\d+]/g, '')}`}
                        dir="ltr"
                        className="mt-0.5 inline-block font-mono tabular-nums text-sm text-brand-700 hover:text-brand-800 underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 rounded-xs"
                      >
                        {phoneValue}
                      </a>
                    </div>
                  </div>
                )}

                {emailValue && (
                  <div className="flex items-start gap-3">
                    <Mail
                      className="h-4 w-4 text-brand-700 shrink-0 mt-1"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-xs font-semibold text-slate-500">
                        {t('contact:infoPanel.email')}
                      </p>
                      <a
                        href={`mailto:${emailValue}`}
                        dir="ltr"
                        className="mt-0.5 inline-block text-sm text-brand-700 hover:text-brand-800 underline underline-offset-4 break-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 rounded-xs"
                      >
                        {emailValue}
                      </a>
                    </div>
                  </div>
                )}

                {hoursValue && (
                  <div className="flex items-start gap-3">
                    <Clock
                      className="h-4 w-4 text-brand-700 shrink-0 mt-1"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-xs font-semibold text-slate-500">
                        {t('contact:infoPanel.workingHours')}
                      </p>
                      <p className="mt-0.5 text-sm text-slate-800 leading-relaxed">
                        {hoursValue}
                      </p>
                    </div>
                  </div>
                )}

                {socialItems.length > 0 && (
                  <div className="border-t border-slate-200 pt-5">
                    <p className="text-xs font-semibold text-slate-500 mb-3">
                      {t('contact:infoPanel.connect')}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      {socialItems.map(({ label, href, icon: Icon }) => (
                        <a
                          key={label}
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={label}
                          className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:border-slate-300 hover:text-brand-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                        >
                          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{label}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                {t('contact:infoPanel.notPublished')}
              </p>
            )}
          </Card>
        </aside>
      </div>
    </section>
  );
}
