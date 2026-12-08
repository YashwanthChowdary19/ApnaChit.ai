import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  Image as ImageIcon,
  Info,
  Loader2,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { Button, getButtonClassName } from '../../components/Button';
import { Card } from '../../components/Card';
import { ErrorState } from '../../components/ErrorState';
import {
  FormField,
  INPUT_CLASS,
  SELECT_CLASS,
  TEXTAREA_CLASS,
} from '../../components/FormField';
import { Skeleton } from '../../components/Skeleton';
import { useToast } from '../../components/Toast';
import { VALUE_ICON_MAP } from '../../components/ValueCard';
import { useStorageImage } from '../../hooks/useStorageImage';
import { formatDateTime, useFormatSettings } from '../../lib/format';
import {
  saveAboutContent,
  subscribeAboutContent,
  uploadSiteContentImage,
  validateAboutContentInput,
} from '../../lib/siteContent';
import {
  ABOUT_CONTENT_LIMITS,
  EMPTY_SITE_ABOUT_CONTENT,
  VALUE_ICON_KEYS,
  type SiteAboutContentInput,
  type SiteContentImageFolder,
  type ValueIconKey,
} from '../../types/siteContent';

function moveItem<T>(list: T[], fromIndex: number, direction: -1 | 1): T[] {
  const toIndex = fromIndex + direction;
  if (toIndex < 0 || toIndex >= list.length) return list;
  const copy = [...list];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy;
}

interface AssetImageUploaderProps {
  folder: SiteContentImageFolder;
  value: string;
  label: string;
  altText: string;
  onChange: (nextPath: string) => void;
}

function AssetImageUploader({
  folder,
  value,
  label,
  altText,
  onChange,
}: AssetImageUploaderProps) {
  const { t } = useTranslation(['dashboard', 'common']);
  const { showToast } = useToast();
  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { url: previewUrl, isLoading: previewLoading } = useStorageImage(value);
  const [isUploading, setIsUploading] = useState(false);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setIsUploading(true);
    try {
      const uploaded = await uploadSiteContentImage(folder, file);
      onChange(uploaded.path);
      showToast({
        variant: 'success',
        title: t('dashboard:admin.aboutContent.uploadSuccessTitle'),
      });
    } catch (error) {
      showToast({
        variant: 'error',
        title: t('dashboard:admin.aboutContent.uploadErrorTitle'),
        description:
          error instanceof Error ? error.message : 'Unable to upload image.',
      });
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div>
      <span className="block text-sm font-medium text-text mb-1.5">
        {label}
      </span>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-muted overflow-hidden">
          {previewLoading ? (
            <Loader2 className="h-4 w-4 animate-spin text-text-muted" aria-hidden="true" />
          ) : previewUrl ? (
            <img
              src={previewUrl}
              alt={altText}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          ) : (
            <ImageIcon className="h-5 w-5 text-text-muted" aria-hidden="true" />
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              id={inputId}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              disabled={isUploading}
              className="sr-only"
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              isLoading={isUploading}
              leftIcon={<Upload className="h-3.5 w-3.5" />}
              onClick={() => fileInputRef.current?.click()}
            >
              {isUploading
                ? t('dashboard:admin.aboutContent.actions.uploading')
                : value
                  ? t('dashboard:admin.aboutContent.actions.replaceImage')
                  : t('dashboard:admin.aboutContent.actions.uploadImage')}
            </Button>

            {value && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isUploading}
                onClick={() => onChange('')}
                className="text-danger-text hover:bg-danger-soft hover:text-danger-text"
              >
                {t('dashboard:admin.aboutContent.actions.removeImage')}
              </Button>
            )}
          </div>
          <p className="text-xs text-text-muted">
            {t('dashboard:admin.aboutContent.imageHint')}
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Admin About Content Editor (/admin/about-content).
 * Manages siteContent/about in Firestore and image uploads to Firebase Storage at siteContent/{type}/{file}.
 */
export function AdminAboutContentPage() {
  const { t } = useTranslation(['dashboard', 'common']);
  useFormatSettings();
  const { showToast } = useToast();

  const [form, setForm] = useState<SiteAboutContentInput>({
    story: '',
    mission: '',
    vision: '',
    values: [],
    team: [],
    trust: {
      registrationNumber: '',
      registeredAddress: '',
      certifications: [],
      partners: [],
    },
    faqs: [],
  });
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const hasHydratedRef = useRef(false);

  useEffect(() => {
    const unsubscribe = subscribeAboutContent(
      (docData) => {
        setUpdatedAt(docData.updatedAt);
        setLoadError(null);
        if (!hasHydratedRef.current) {
          hasHydratedRef.current = true;
          setForm({
            story: docData.story,
            mission: docData.mission,
            vision: docData.vision,
            values: docData.values,
            team: docData.team,
            trust: {
              registrationNumber: docData.trust.registrationNumber,
              registeredAddress: docData.trust.registeredAddress,
              certifications: docData.trust.certifications,
              partners: docData.trust.partners,
            },
            faqs: docData.faqs,
          });
        }
        setIsLoading(false);
      },
      (error) => {
        setLoadError(error.message);
        setIsLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const errors = validateAboutContentInput(form);
    if (errors.length > 0) {
      setValidationErrors(errors.map((e) => e.message));
      showToast({
        variant: 'error',
        title: t('dashboard:admin.aboutContent.validationErrorTitle'),
        description: errors[0].message,
      });
      return;
    }

    setValidationErrors([]);
    setIsSaving(true);
    try {
      await saveAboutContent(form);
      showToast({
        variant: 'success',
        title: t('dashboard:admin.aboutContent.savedToastTitle'),
        description: t('dashboard:admin.aboutContent.savedToastDesc'),
      });
    } catch (error) {
      showToast({
        variant: 'error',
        title: t('dashboard:admin.aboutContent.saveErrorTitle'),
        description:
          error instanceof Error ? error.message : 'Unable to save About content.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton variant="block" className="h-44" />
        <Skeleton variant="block" className="h-44" />
      </div>
    );
  }

  if (loadError) {
    return (
      <ErrorState
        title={t('dashboard:admin.aboutContent.heading')}
        message={loadError}
        onRetry={() => {
          hasHydratedRef.current = false;
          setLoadError(null);
          setIsLoading(true);
          setForm({
            story: EMPTY_SITE_ABOUT_CONTENT.story,
            mission: EMPTY_SITE_ABOUT_CONTENT.mission,
            vision: EMPTY_SITE_ABOUT_CONTENT.vision,
            values: [],
            team: [],
            trust: {
              registrationNumber: '',
              registeredAddress: '',
              certifications: [],
              partners: [],
            },
            faqs: [],
          });
        }}
      />
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6 pb-10">
      {/* Header & Top Action Bar */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="text-start">
          <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-text">
            {t('dashboard:admin.aboutContent.heading')}
          </h2>
          <p className="mt-1 text-sm text-text-muted max-w-2xl">
            {t('dashboard:admin.aboutContent.subtitle')}
          </p>
          <p className="mt-1.5 text-xs text-text-muted">
            {updatedAt
              ? t('dashboard:admin.aboutContent.lastUpdated', {
                  date: formatDateTime(updatedAt),
                })
              : t('dashboard:admin.aboutContent.notPublishedYet')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            to="/about"
            className={getButtonClassName({ variant: 'secondary', size: 'sm' })}
          >
            <span>{t('dashboard:admin.aboutContent.viewPublicPage')}</span>
            <ExternalLink className="h-3.5 w-3.5 rtl:scale-x-[-1]" aria-hidden="true" />
          </Link>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            isLoading={isSaving}
            leftIcon={<Save className="h-4 w-4" />}
          >
            {isSaving
              ? t('dashboard:admin.aboutContent.savingButton')
              : t('dashboard:admin.aboutContent.saveButton')}
          </Button>
        </div>
      </div>

      {/* Explicit Non-Auto-Translation Notice */}
      <div
        role="note"
        className="flex items-start gap-3 rounded-xl border border-primary-soft-border bg-primary-soft px-4 py-3 text-sm text-primary text-start"
      >
        <Info className="h-4 w-4 mt-0.5 shrink-0 text-primary" aria-hidden="true" />
        <p>{t('dashboard:admin.aboutContent.translationNotice')}</p>
      </div>

      {validationErrors.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-danger-border bg-danger-soft p-4 text-sm text-danger-text text-start"
        >
          <p className="font-semibold">
            {t('dashboard:admin.aboutContent.validationErrorTitle')}
          </p>
          <ul className="mt-1.5 list-disc ps-5 space-y-1 text-xs text-danger-text">
            {validationErrors.map((err, idx) => (
              <li key={idx}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {/* 1. Our Story */}
      <Card padding="lg" className="space-y-4">
        <h3 className="font-display text-lg font-semibold text-text text-start">
          {t('dashboard:admin.aboutContent.sections.story')}
        </h3>
        <FormField
          id="about-story"
          label={t('dashboard:admin.aboutContent.fields.story')}
          hint={t('dashboard:admin.aboutContent.fields.storyHint', {
            max: ABOUT_CONTENT_LIMITS.storyMax,
          })}
        >
          <textarea
            id="about-story"
            rows={5}
            maxLength={ABOUT_CONTENT_LIMITS.storyMax}
            value={form.story}
            onChange={(e) => setForm((prev) => ({ ...prev, story: e.target.value }))}
            className={TEXTAREA_CLASS}
          />
          <div className="mt-1 text-end text-xs text-text-muted font-mono tabular-nums">
            {form.story.length} / {ABOUT_CONTENT_LIMITS.storyMax}
          </div>
        </FormField>
      </Card>

      {/* 2. Mission & Vision */}
      <Card padding="lg" className="space-y-5">
        <h3 className="font-display text-lg font-semibold text-text text-start">
          {t('dashboard:admin.aboutContent.sections.missionVision')}
        </h3>
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <FormField
            id="about-mission"
            label={t('dashboard:admin.aboutContent.fields.mission')}
            hint={t('dashboard:admin.aboutContent.fields.missionHint')}
          >
            <textarea
              id="about-mission"
              rows={3}
              maxLength={ABOUT_CONTENT_LIMITS.missionMax}
              value={form.mission}
              onChange={(e) => setForm((prev) => ({ ...prev, mission: e.target.value }))}
              className={TEXTAREA_CLASS}
            />
          </FormField>

          <FormField
            id="about-vision"
            label={t('dashboard:admin.aboutContent.fields.vision')}
            hint={t('dashboard:admin.aboutContent.fields.visionHint')}
          >
            <textarea
              id="about-vision"
              rows={3}
              maxLength={ABOUT_CONTENT_LIMITS.visionMax}
              value={form.vision}
              onChange={(e) => setForm((prev) => ({ ...prev, vision: e.target.value }))}
              className={TEXTAREA_CLASS}
            />
          </FormField>
        </div>
      </Card>

      {/* 3. Our Values */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-lg font-semibold text-text">
            {t('dashboard:admin.aboutContent.sections.values')}
          </h3>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            leftIcon={<Plus className="h-4 w-4" />}
            disabled={form.values.length >= ABOUT_CONTENT_LIMITS.maxValues}
            onClick={() =>
              setForm((prev) => ({
                ...prev,
                values: [
                  ...prev.values,
                  { icon: 'shield', title: '', description: '' },
                ],
              }))
            }
          >
            {t('dashboard:admin.aboutContent.actions.addValue')}
          </Button>
        </div>

        {form.values.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border bg-surface-muted p-4 text-sm text-text-muted text-start">
            {t('dashboard:admin.aboutContent.emptyList.values')}
          </p>
        ) : (
          <div className="space-y-4">
            {form.values.map((item, idx) => {
              const PreviewIcon = VALUE_ICON_MAP[item.icon];
              return (
                <div
                  key={`value-${idx}`}
                  className="rounded-xl border border-border bg-surface-muted p-4 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-text-muted">
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary-soft text-primary border border-primary-soft-border">
                        <PreviewIcon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span>#{idx + 1}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        aria-label={t('dashboard:admin.aboutContent.actions.moveUp')}
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            values: moveItem(prev.values, idx, -1),
                          }))
                        }
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-text-muted hover:bg-surface-muted disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === form.values.length - 1}
                        aria-label={t('dashboard:admin.aboutContent.actions.moveDown')}
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            values: moveItem(prev.values, idx, 1),
                          }))
                        }
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-text-muted hover:bg-surface-muted disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={t('common:actions.remove')}
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            values: prev.values.filter((_, i) => i !== idx),
                          }))
                        }
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-danger-border bg-surface text-danger-text hover:bg-danger-soft cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <FormField
                      id={`value-icon-${idx}`}
                      label={t('dashboard:admin.aboutContent.fields.icon')}
                    >
                      <select
                        id={`value-icon-${idx}`}
                        value={item.icon}
                        onChange={(e) => {
                          const nextIcon = e.target.value as ValueIconKey;
                          setForm((prev) => ({
                            ...prev,
                            values: prev.values.map((v, i) =>
                              i === idx ? { ...v, icon: nextIcon } : v
                            ),
                          }));
                        }}
                        className={SELECT_CLASS}
                      >
                        {VALUE_ICON_KEYS.map((iconKey) => (
                          <option key={iconKey} value={iconKey}>
                            {iconKey}
                          </option>
                        ))}
                      </select>
                    </FormField>

                    <FormField
                      id={`value-title-${idx}`}
                      label={t('dashboard:admin.aboutContent.fields.title')}
                      required
                      className="sm:col-span-2"
                    >
                      <input
                        id={`value-title-${idx}`}
                        type="text"
                        maxLength={ABOUT_CONTENT_LIMITS.shortTextMax}
                        value={item.title}
                        onChange={(e) => {
                          const title = e.target.value;
                          setForm((prev) => ({
                            ...prev,
                            values: prev.values.map((v, i) =>
                              i === idx ? { ...v, title } : v
                            ),
                          }));
                        }}
                        className={INPUT_CLASS}
                      />
                    </FormField>
                  </div>

                  <FormField
                    id={`value-desc-${idx}`}
                    label={t('dashboard:admin.aboutContent.fields.description')}
                  >
                    <textarea
                      id={`value-desc-${idx}`}
                      rows={2}
                      maxLength={ABOUT_CONTENT_LIMITS.valueDescMax}
                      value={item.description}
                      onChange={(e) => {
                        const description = e.target.value;
                        setForm((prev) => ({
                          ...prev,
                          values: prev.values.map((v, i) =>
                            i === idx ? { ...v, description } : v
                          ),
                        }));
                      }}
                      className={TEXTAREA_CLASS}
                    />
                  </FormField>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* 4. Trust & Compliance (Registration, Address, Certifications, Partners) */}
      <Card padding="lg" className="space-y-6">
        <h3 className="font-display text-lg font-semibold text-text text-start">
          {t('dashboard:admin.aboutContent.sections.trust')}
        </h3>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <FormField
            id="trust-reg-number"
            label={t('dashboard:admin.aboutContent.fields.registrationNumber')}
          >
            <input
              id="trust-reg-number"
              type="text"
              maxLength={ABOUT_CONTENT_LIMITS.shortTextMax}
              value={form.trust.registrationNumber}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  trust: { ...prev.trust, registrationNumber: e.target.value },
                }))
              }
              className={INPUT_CLASS}
            />
          </FormField>

          <FormField
            id="trust-reg-address"
            label={t('dashboard:admin.aboutContent.fields.registeredAddress')}
          >
            <textarea
              id="trust-reg-address"
              rows={2}
              maxLength={ABOUT_CONTENT_LIMITS.addressMax}
              value={form.trust.registeredAddress}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  trust: { ...prev.trust, registeredAddress: e.target.value },
                }))
              }
              className={TEXTAREA_CLASS}
            />
          </FormField>
        </div>

        {/* Certifications */}
        <div className="pt-4 border-t border-border space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h4 className="font-display text-base font-semibold text-text">
              {t('dashboard:admin.aboutContent.sections.certifications')}
            </h4>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<Plus className="h-4 w-4" />}
              disabled={
                form.trust.certifications.length >= ABOUT_CONTENT_LIMITS.maxCertifications
              }
              onClick={() =>
                setForm((prev) => ({
                  ...prev,
                  trust: {
                    ...prev.trust,
                    certifications: [
                      ...prev.trust.certifications,
                      { name: '', issuer: '', imagePath: '' },
                    ],
                  },
                }))
              }
            >
              {t('dashboard:admin.aboutContent.actions.addCertification')}
            </Button>
          </div>

          {form.trust.certifications.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border bg-surface-muted p-4 text-sm text-text-muted text-start">
              {t('dashboard:admin.aboutContent.emptyList.certifications')}
            </p>
          ) : (
            <div className="space-y-4">
              {form.trust.certifications.map((cert, idx) => (
                <div
                  key={`cert-${idx}`}
                  className="rounded-xl border border-border bg-surface-muted p-4 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-text-muted">#{idx + 1}</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        aria-label={t('dashboard:admin.aboutContent.actions.moveUp')}
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            trust: {
                              ...prev.trust,
                              certifications: moveItem(prev.trust.certifications, idx, -1),
                            },
                          }))
                        }
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-text-muted hover:bg-surface-muted disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === form.trust.certifications.length - 1}
                        aria-label={t('dashboard:admin.aboutContent.actions.moveDown')}
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            trust: {
                              ...prev.trust,
                              certifications: moveItem(prev.trust.certifications, idx, 1),
                            },
                          }))
                        }
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-text-muted hover:bg-surface-muted disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={t('common:actions.remove')}
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            trust: {
                              ...prev.trust,
                              certifications: prev.trust.certifications.filter(
                                (_, i) => i !== idx
                              ),
                            },
                          }))
                        }
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-danger-border bg-surface text-danger-text hover:bg-danger-soft cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <FormField
                      id={`cert-name-${idx}`}
                      label={t('dashboard:admin.aboutContent.fields.certName')}
                      required
                    >
                      <input
                        id={`cert-name-${idx}`}
                        type="text"
                        maxLength={ABOUT_CONTENT_LIMITS.shortTextMax}
                        value={cert.name}
                        onChange={(e) => {
                          const name = e.target.value;
                          setForm((prev) => ({
                            ...prev,
                            trust: {
                              ...prev.trust,
                              certifications: prev.trust.certifications.map((c, i) =>
                                i === idx ? { ...c, name } : c
                              ),
                            },
                          }));
                        }}
                        className={INPUT_CLASS}
                      />
                    </FormField>

                    <FormField
                      id={`cert-issuer-${idx}`}
                      label={t('dashboard:admin.aboutContent.fields.certIssuer')}
                    >
                      <input
                        id={`cert-issuer-${idx}`}
                        type="text"
                        maxLength={ABOUT_CONTENT_LIMITS.shortTextMax}
                        value={cert.issuer}
                        onChange={(e) => {
                          const issuer = e.target.value;
                          setForm((prev) => ({
                            ...prev,
                            trust: {
                              ...prev.trust,
                              certifications: prev.trust.certifications.map((c, i) =>
                                i === idx ? { ...c, issuer } : c
                              ),
                            },
                          }));
                        }}
                        className={INPUT_CLASS}
                      />
                    </FormField>
                  </div>

                  <AssetImageUploader
                    folder="certifications"
                    value={cert.imagePath}
                    label={t('dashboard:admin.aboutContent.fields.certImage')}
                    altText={cert.name || 'Certification badge'}
                    onChange={(imagePath) =>
                      setForm((prev) => ({
                        ...prev,
                        trust: {
                          ...prev.trust,
                          certifications: prev.trust.certifications.map((c, i) =>
                            i === idx ? { ...c, imagePath } : c
                          ),
                        },
                      }))
                    }
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Partners */}
        <div className="pt-4 border-t border-border space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h4 className="font-display text-base font-semibold text-text">
              {t('dashboard:admin.aboutContent.sections.partners')}
            </h4>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<Plus className="h-4 w-4" />}
              disabled={form.trust.partners.length >= ABOUT_CONTENT_LIMITS.maxPartners}
              onClick={() =>
                setForm((prev) => ({
                  ...prev,
                  trust: {
                    ...prev.trust,
                    partners: [
                      ...prev.trust.partners,
                      { name: '', logoPath: '', url: '' },
                    ],
                  },
                }))
              }
            >
              {t('dashboard:admin.aboutContent.actions.addPartner')}
            </Button>
          </div>

          {form.trust.partners.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border bg-surface-muted p-4 text-sm text-text-muted text-start">
              {t('dashboard:admin.aboutContent.emptyList.partners')}
            </p>
          ) : (
            <div className="space-y-4">
              {form.trust.partners.map((partner, idx) => (
                <div
                  key={`partner-${idx}`}
                  className="rounded-xl border border-border bg-surface-muted p-4 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-text-muted">#{idx + 1}</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        aria-label={t('dashboard:admin.aboutContent.actions.moveUp')}
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            trust: {
                              ...prev.trust,
                              partners: moveItem(prev.trust.partners, idx, -1),
                            },
                          }))
                        }
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-text-muted hover:bg-surface-muted disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === form.trust.partners.length - 1}
                        aria-label={t('dashboard:admin.aboutContent.actions.moveDown')}
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            trust: {
                              ...prev.trust,
                              partners: moveItem(prev.trust.partners, idx, 1),
                            },
                          }))
                        }
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-text-muted hover:bg-surface-muted disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={t('common:actions.remove')}
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            trust: {
                              ...prev.trust,
                              partners: prev.trust.partners.filter((_, i) => i !== idx),
                            },
                          }))
                        }
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-danger-border bg-surface text-danger-text hover:bg-danger-soft cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <FormField
                      id={`partner-name-${idx}`}
                      label={t('dashboard:admin.aboutContent.fields.partnerName')}
                      required
                    >
                      <input
                        id={`partner-name-${idx}`}
                        type="text"
                        maxLength={ABOUT_CONTENT_LIMITS.shortTextMax}
                        value={partner.name}
                        onChange={(e) => {
                          const name = e.target.value;
                          setForm((prev) => ({
                            ...prev,
                            trust: {
                              ...prev.trust,
                              partners: prev.trust.partners.map((p, i) =>
                                i === idx ? { ...p, name } : p
                              ),
                            },
                          }));
                        }}
                        className={INPUT_CLASS}
                      />
                    </FormField>

                    <FormField
                      id={`partner-url-${idx}`}
                      label={t('dashboard:admin.aboutContent.fields.partnerUrl')}
                    >
                      <input
                        id={`partner-url-${idx}`}
                        type="url"
                        placeholder="https://example.com"
                        maxLength={ABOUT_CONTENT_LIMITS.urlMax}
                        value={partner.url}
                        onChange={(e) => {
                          const url = e.target.value;
                          setForm((prev) => ({
                            ...prev,
                            trust: {
                              ...prev.trust,
                              partners: prev.trust.partners.map((p, i) =>
                                i === idx ? { ...p, url } : p
                              ),
                            },
                          }));
                        }}
                        className={INPUT_CLASS}
                      />
                    </FormField>
                  </div>

                  <AssetImageUploader
                    folder="partners"
                    value={partner.logoPath}
                    label={t('dashboard:admin.aboutContent.fields.partnerLogo')}
                    altText={partner.name || 'Partner logo'}
                    onChange={(logoPath) =>
                      setForm((prev) => ({
                        ...prev,
                        trust: {
                          ...prev.trust,
                          partners: prev.trust.partners.map((p, i) =>
                            i === idx ? { ...p, logoPath } : p
                          ),
                        },
                      }))
                    }
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>

      {/* 5. Meet the Team */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-lg font-semibold text-text">
            {t('dashboard:admin.aboutContent.sections.team')}
          </h3>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            leftIcon={<Plus className="h-4 w-4" />}
            disabled={form.team.length >= ABOUT_CONTENT_LIMITS.maxTeam}
            onClick={() =>
              setForm((prev) => ({
                ...prev,
                team: [
                  ...prev.team,
                  { name: '', role: '', bio: '', photoPath: '', linkedinUrl: '' },
                ],
              }))
            }
          >
            {t('dashboard:admin.aboutContent.actions.addTeamMember')}
          </Button>
        </div>

        {form.team.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border bg-surface-muted p-4 text-sm text-text-muted text-start">
            {t('dashboard:admin.aboutContent.emptyList.team')}
          </p>
        ) : (
          <div className="space-y-4">
            {form.team.map((member, idx) => (
              <div
                key={`team-${idx}`}
                className="rounded-xl border border-border bg-surface-muted p-4 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-text-muted">#{idx + 1}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      aria-label={t('dashboard:admin.aboutContent.actions.moveUp')}
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          team: moveItem(prev.team, idx, -1),
                        }))
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-text-muted hover:bg-surface-muted disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === form.team.length - 1}
                      aria-label={t('dashboard:admin.aboutContent.actions.moveDown')}
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          team: moveItem(prev.team, idx, 1),
                        }))
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-text-muted hover:bg-surface-muted disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={t('common:actions.remove')}
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          team: prev.team.filter((_, i) => i !== idx),
                        }))
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-danger-border bg-surface text-danger-text hover:bg-danger-soft cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField
                    id={`team-name-${idx}`}
                    label={t('dashboard:admin.aboutContent.fields.memberName')}
                    required
                  >
                    <input
                      id={`team-name-${idx}`}
                      type="text"
                      maxLength={ABOUT_CONTENT_LIMITS.shortTextMax}
                      value={member.name}
                      onChange={(e) => {
                        const name = e.target.value;
                        setForm((prev) => ({
                          ...prev,
                          team: prev.team.map((m, i) => (i === idx ? { ...m, name } : m)),
                        }));
                      }}
                      className={INPUT_CLASS}
                    />
                  </FormField>

                  <FormField
                    id={`team-role-${idx}`}
                    label={t('dashboard:admin.aboutContent.fields.memberRole')}
                  >
                    <input
                      id={`team-role-${idx}`}
                      type="text"
                      maxLength={ABOUT_CONTENT_LIMITS.shortTextMax}
                      value={member.role}
                      onChange={(e) => {
                        const role = e.target.value;
                        setForm((prev) => ({
                          ...prev,
                          team: prev.team.map((m, i) => (i === idx ? { ...m, role } : m)),
                        }));
                      }}
                      className={INPUT_CLASS}
                    />
                  </FormField>
                </div>

                <FormField
                  id={`team-bio-${idx}`}
                  label={t('dashboard:admin.aboutContent.fields.memberBio')}
                >
                  <textarea
                    id={`team-bio-${idx}`}
                    rows={2}
                    maxLength={ABOUT_CONTENT_LIMITS.bioMax}
                    value={member.bio}
                    onChange={(e) => {
                      const bio = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        team: prev.team.map((m, i) => (i === idx ? { ...m, bio } : m)),
                      }));
                    }}
                    className={TEXTAREA_CLASS}
                  />
                </FormField>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 items-start">
                  <AssetImageUploader
                    folder="team"
                    value={member.photoPath}
                    label={t('dashboard:admin.aboutContent.fields.memberPhoto')}
                    altText={member.name || 'Team member photo'}
                    onChange={(photoPath) =>
                      setForm((prev) => ({
                        ...prev,
                        team: prev.team.map((m, i) =>
                          i === idx ? { ...m, photoPath } : m
                        ),
                      }))
                    }
                  />

                  <FormField
                    id={`team-linkedin-${idx}`}
                    label={t('dashboard:admin.aboutContent.fields.memberLinkedin')}
                  >
                    <input
                      id={`team-linkedin-${idx}`}
                      type="url"
                      placeholder="https://www.linkedin.com/in/..."
                      maxLength={ABOUT_CONTENT_LIMITS.urlMax}
                      value={member.linkedinUrl}
                      onChange={(e) => {
                        const linkedinUrl = e.target.value;
                        setForm((prev) => ({
                          ...prev,
                          team: prev.team.map((m, i) =>
                            i === idx ? { ...m, linkedinUrl } : m
                          ),
                        }));
                      }}
                      className={INPUT_CLASS}
                    />
                  </FormField>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* 6. FAQs */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-lg font-semibold text-text">
            {t('dashboard:admin.aboutContent.sections.faqs')}
          </h3>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            leftIcon={<Plus className="h-4 w-4" />}
            disabled={form.faqs.length >= ABOUT_CONTENT_LIMITS.maxFaqs}
            onClick={() =>
              setForm((prev) => ({
                ...prev,
                faqs: [...prev.faqs, { question: '', answer: '' }],
              }))
            }
          >
            {t('dashboard:admin.aboutContent.actions.addFaq')}
          </Button>
        </div>

        {form.faqs.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border bg-surface-muted p-4 text-sm text-text-muted text-start">
            {t('dashboard:admin.aboutContent.emptyList.faqs')}
          </p>
        ) : (
          <div className="space-y-4">
            {form.faqs.map((faq, idx) => (
              <div
                key={`faq-${idx}`}
                className="rounded-xl border border-border bg-surface-muted p-4 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-text-muted">#{idx + 1}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      aria-label={t('dashboard:admin.aboutContent.actions.moveUp')}
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          faqs: moveItem(prev.faqs, idx, -1),
                        }))
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-text-muted hover:bg-surface-muted disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === form.faqs.length - 1}
                      aria-label={t('dashboard:admin.aboutContent.actions.moveDown')}
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          faqs: moveItem(prev.faqs, idx, 1),
                        }))
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-text-muted hover:bg-surface-muted disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={t('common:actions.remove')}
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          faqs: prev.faqs.filter((_, i) => i !== idx),
                        }))
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-danger-border bg-surface text-danger-text hover:bg-danger-soft cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <FormField
                  id={`faq-q-${idx}`}
                  label={t('dashboard:admin.aboutContent.fields.faqQuestion')}
                  required
                >
                  <input
                    id={`faq-q-${idx}`}
                    type="text"
                    maxLength={ABOUT_CONTENT_LIMITS.faqQuestionMax}
                    value={faq.question}
                    onChange={(e) => {
                      const question = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        faqs: prev.faqs.map((f, i) =>
                          i === idx ? { ...f, question } : f
                        ),
                      }));
                    }}
                    className={INPUT_CLASS}
                  />
                </FormField>

                <FormField
                  id={`faq-a-${idx}`}
                  label={t('dashboard:admin.aboutContent.fields.faqAnswer')}
                  required
                >
                  <textarea
                    id={`faq-a-${idx}`}
                    rows={3}
                    maxLength={ABOUT_CONTENT_LIMITS.faqAnswerMax}
                    value={faq.answer}
                    onChange={(e) => {
                      const answer = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        faqs: prev.faqs.map((f, i) =>
                          i === idx ? { ...f, answer } : f
                        ),
                      }));
                    }}
                    className={TEXTAREA_CLASS}
                  />
                </FormField>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Bottom Save Action */}
      <div className="flex justify-end">
        <Button
          type="submit"
          variant="primary"
          size="md"
          isLoading={isSaving}
          leftIcon={<Save className="h-4 w-4" />}
        >
          {isSaving
            ? t('dashboard:admin.aboutContent.savingButton')
            : t('dashboard:admin.aboutContent.saveButton')}
        </Button>
      </div>
    </form>
  );
}
