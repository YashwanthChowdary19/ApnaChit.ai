import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Bell, Briefcase, Clock, Languages, Save } from 'lucide-react';
import { AppearanceSettingsSection } from '../../components/AppearanceSettingsSection';
import { Button, getButtonClassName } from '../../components/Button';
import { Card } from '../../components/Card';
import { FormField, INPUT_CLASS } from '../../components/FormField';
import { GoogleSheetsSyncPanel } from '../../components/GoogleSheetsSyncPanel';
import { StatusBadge } from '../../components/StatusBadge';
import { useToast } from '../../components/Toast';
import { useAuth } from '../../hooks/useAuth';
import { fetchOwnPendingOrganizerRequest } from '../../lib/dashboardApi';
import {
  updateOwnEmailNotifications,
  updateOwnNativeNumerals,
  updateOwnUserProfile,
} from '../../lib/firebase';
import {
  formatCurrency,
  formatDate,
  setUseNativeNumerals,
  useFormatSettings,
} from '../../lib/format';
import type { OrganizerRequest, UserProfile } from '../../types/dashboard';

export function MemberProfilePage() {
  const { t } = useTranslation(['dashboard', 'common']);
  const { useNativeNumerals } = useFormatSettings();
  const { user, userProfile, role } = useAuth();
  const { showToast } = useToast();

  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [occupation, setOccupation] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pincode, setPincode] = useState('');
  const [nomineeName, setNomineeName] = useState('');
  const [nomineeRelationship, setNomineeRelationship] = useState('');
  const [nomineePhone, setNomineePhone] = useState('');
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isUpdatingEmailPref, setIsUpdatingEmailPref] = useState(false);
  const [isUpdatingNumeralsPref, setIsUpdatingNumeralsPref] = useState(false);
  const [pendingRequest, setPendingRequest] = useState<OrganizerRequest | null>(null);

  useEffect(() => {
    setDisplayName(userProfile?.displayName || user?.displayName || '');
    setPhone(userProfile?.phone || '');
    setDateOfBirth(userProfile?.dateOfBirth || '');
    setOccupation(userProfile?.occupation || '');
    setAddress(userProfile?.address || '');
    setCity(userProfile?.city || '');
    setStateName(userProfile?.state || '');
    setPincode(userProfile?.pincode || '');
    setNomineeName(userProfile?.nomineeName || '');
    setNomineeRelationship(userProfile?.nomineeRelationship || '');
    setNomineePhone(userProfile?.nomineePhone || '');
    setEmailNotifications(userProfile?.emailNotifications !== false);
  }, [userProfile, user]);

  useEffect(() => {
    if (!user || role !== 'member') {
      setPendingRequest(null);
      return;
    }
    void fetchOwnPendingOrganizerRequest(user.uid).then(setPendingRequest);
  }, [user, role]);

  const buildCurrentProfileSnapshot = useCallback((): UserProfile | null => {
    if (!user) return null;
    return {
      uid: user.uid,
      displayName:
        displayName.trim() ||
        userProfile?.displayName ||
        user.displayName ||
        t('common:memberFallback'),
      email: userProfile?.email || user.email || '',
      photoURL: userProfile?.photoURL || user.photoURL || '',
      phone: phone.trim(),
      dateOfBirth: dateOfBirth.trim(),
      address: address.trim(),
      city: city.trim(),
      state: stateName.trim(),
      pincode: pincode.trim(),
      occupation: occupation.trim(),
      nomineeName: nomineeName.trim(),
      nomineeRelationship: nomineeRelationship.trim(),
      nomineePhone: nomineePhone.trim(),
      googleSheetId: userProfile?.googleSheetId || '',
      googleSheetUrl: userProfile?.googleSheetUrl || '',
      googleSheetTab: userProfile?.googleSheetTab || '',
      googleSheetLastSyncedAt: userProfile?.googleSheetLastSyncedAt || '',
      preferredLanguage: userProfile?.preferredLanguage || 'en',
      preferredTheme: userProfile?.preferredTheme,
      useNativeNumerals,
      role: userProfile?.role ?? role,
      kycStatus: userProfile?.kycStatus ?? 'not_submitted',
      disabled: userProfile?.disabled === true,
      emailNotifications,
      createdAt: userProfile?.createdAt || new Date().toISOString(),
      lastLoginAt: userProfile?.lastLoginAt || new Date().toISOString(),
    };
  }, [
    user,
    userProfile,
    role,
    displayName,
    phone,
    dateOfBirth,
    occupation,
    address,
    city,
    stateName,
    pincode,
    nomineeName,
    nomineeRelationship,
    nomineePhone,
    emailNotifications,
    useNativeNumerals,
    t,
  ]);

  const persistProfileToDatabase = useCallback(async (): Promise<UserProfile | null> => {
    if (!user) return null;
    const trimmedName = displayName.trim();
    if (!trimmedName) {
      showToast({
        variant: 'error',
        title: t('dashboard:member.profile.nameRequiredTitle'),
        description: t('dashboard:member.profile.nameRequiredDesc'),
      });
      return null;
    }

    const trimmedPin = pincode.trim();
    if (trimmedPin && !/^[1-9][0-9]{5}$/.test(trimmedPin)) {
      showToast({
        variant: 'error',
        title: t('dashboard:member.profile.invalidPinTitle'),
        description: t('dashboard:member.profile.invalidPinDesc'),
      });
      return null;
    }

    await updateOwnUserProfile(user.uid, {
      displayName: trimmedName,
      phone: phone.trim(),
      dateOfBirth: dateOfBirth.trim(),
      occupation: occupation.trim(),
      address: address.trim(),
      city: city.trim(),
      state: stateName.trim(),
      pincode: trimmedPin,
      nomineeName: nomineeName.trim(),
      nomineeRelationship: nomineeRelationship.trim(),
      nomineePhone: nomineePhone.trim(),
    });

    return buildCurrentProfileSnapshot();
  }, [
    user,
    displayName,
    phone,
    dateOfBirth,
    occupation,
    address,
    city,
    stateName,
    pincode,
    nomineeName,
    nomineeRelationship,
    nomineePhone,
    showToast,
    buildCurrentProfileSnapshot,
    t,
  ]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setIsSaving(true);
    try {
      const saved = await persistProfileToDatabase();
      if (saved) {
        showToast({
          variant: 'success',
          title: t('dashboard:member.profile.savedTitle'),
          description: t('dashboard:member.profile.savedDesc'),
        });
      }
    } catch (err) {
      showToast({
        variant: 'error',
        title: t('dashboard:member.profile.updateFailed'),
        description:
          err instanceof Error ? err.message : t('dashboard:member.profile.updateFailed'),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleBeforeSheetSync = useCallback(async (): Promise<UserProfile[] | null> => {
    const saved = await persistProfileToDatabase();
    return saved ? [saved] : null;
  }, [persistProfileToDatabase]);

  const currentProfileList = useMemo(() => {
    const snapshot = buildCurrentProfileSnapshot();
    return snapshot ? [snapshot] : [];
  }, [buildCurrentProfileSnapshot]);

  const handleToggleNativeNumerals = async () => {
    if (isUpdatingNumeralsPref) return;
    const nextValue = !useNativeNumerals;
    setUseNativeNumerals(nextValue);

    if (!user) {
      showToast({
        variant: 'success',
        title: nextValue
          ? t('dashboard:member.profile.nativeNumeralsEnabled')
          : t('dashboard:member.profile.nativeNumeralsDisabled'),
      });
      return;
    }

    setIsUpdatingNumeralsPref(true);
    try {
      await updateOwnNativeNumerals(user.uid, nextValue);
      showToast({
        variant: 'success',
        title: nextValue
          ? t('dashboard:member.profile.nativeNumeralsEnabled')
          : t('dashboard:member.profile.nativeNumeralsDisabled'),
      });
    } catch (err) {
      setUseNativeNumerals(!nextValue);
      showToast({
        variant: 'error',
        title: t('dashboard:member.profile.prefUpdateFailed'),
        description:
          err instanceof Error ? err.message : t('dashboard:member.profile.prefUpdateFailed'),
      });
    } finally {
      setIsUpdatingNumeralsPref(false);
    }
  };

  const handleToggleEmailNotifications = async () => {
    if (!user || isUpdatingEmailPref) return;
    const nextValue = !emailNotifications;
    setEmailNotifications(nextValue);
    setIsUpdatingEmailPref(true);
    try {
      await updateOwnEmailNotifications(user.uid, nextValue);
      showToast({
        variant: 'success',
        title: nextValue
          ? t('dashboard:member.profile.emailNotifEnabledTitle')
          : t('dashboard:member.profile.emailNotifPausedTitle'),
        description: nextValue
          ? t('dashboard:member.profile.emailNotifEnabledDesc')
          : t('dashboard:member.profile.emailNotifPausedDesc'),
      });
    } catch (err) {
      setEmailNotifications(!nextValue);
      showToast({
        variant: 'error',
        title: t('dashboard:member.profile.prefUpdateFailed'),
        description:
          err instanceof Error
            ? err.message
            : t('dashboard:member.profile.prefUpdateFailed'),
      });
    } finally {
      setIsUpdatingEmailPref(false);
    }
  };

  const roleLabel =
    role === 'admin'
      ? t('common:status.admin')
      : role === 'organizer'
        ? t('common:status.organizer')
        : t('common:status.member');

  return (
    <div className="max-w-3xl space-y-6">
      {/* Appearance & Theme Settings */}
      <AppearanceSettingsSection />

      <Card padding="lg">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-text">
              {t('dashboard:member.profile.heading')}
            </h2>
            <p className="mt-0.5 text-sm text-text-muted">
              {t('dashboard:member.profile.subtitle')}
            </p>
          </div>
          <StatusBadge status={role} />
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-6">
          <div className="space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
              {t('dashboard:member.profile.personalSection')}
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                id="profile-name"
                label={t('dashboard:member.profile.fullNameLabel')}
                required
              >
                <input
                  id="profile-name"
                  type="text"
                  required
                  maxLength={120}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className={INPUT_CLASS}
                  placeholder={t('dashboard:member.profile.fullNamePlaceholder')}
                />
              </FormField>

              <FormField
                id="profile-phone"
                label={t('dashboard:member.profile.phoneLabel')}
                hint={t('dashboard:member.profile.phoneHint')}
              >
                <input
                  id="profile-phone"
                  type="tel"
                  maxLength={30}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className={INPUT_CLASS}
                  placeholder="+91 98765 43210"
                />
              </FormField>

              <FormField id="profile-dob" label={t('dashboard:member.profile.dobLabel')}>
                <input
                  id="profile-dob"
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className={INPUT_CLASS}
                />
              </FormField>

              <FormField
                id="profile-occupation"
                label={t('dashboard:member.profile.occupationLabel')}
              >
                <input
                  id="profile-occupation"
                  type="text"
                  maxLength={120}
                  value={occupation}
                  onChange={(e) => setOccupation(e.target.value)}
                  className={INPUT_CLASS}
                  placeholder={t('dashboard:member.profile.occupationPlaceholder')}
                />
              </FormField>

              <FormField
                id="profile-email"
                label={t('dashboard:member.profile.emailLabel')}
                hint={t('dashboard:member.profile.emailHint')}
              >
                <input
                  id="profile-email"
                  type="email"
                  disabled
                  value={userProfile?.email || user?.email || '—'}
                  className={INPUT_CLASS}
                />
              </FormField>

              <FormField
                id="profile-role"
                label={t('dashboard:member.profile.roleLabel')}
                hint={t('dashboard:member.profile.roleHint')}
              >
                <input
                  id="profile-role"
                  type="text"
                  disabled
                  value={roleLabel}
                  className={INPUT_CLASS}
                />
              </FormField>
            </div>
          </div>

          <div className="space-y-4 border-t border-border pt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
              {t('dashboard:member.profile.addressSection')}
            </h3>
            <FormField id="profile-address" label={t('dashboard:member.profile.streetLabel')}>
              <input
                id="profile-address"
                type="text"
                maxLength={300}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className={INPUT_CLASS}
                placeholder={t('dashboard:member.profile.streetPlaceholder')}
              />
            </FormField>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <FormField id="profile-city" label={t('dashboard:member.profile.cityLabel')}>
                <input
                  id="profile-city"
                  type="text"
                  maxLength={80}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className={INPUT_CLASS}
                  placeholder="Hyderabad"
                />
              </FormField>

              <FormField id="profile-state" label={t('dashboard:member.profile.stateLabel')}>
                <input
                  id="profile-state"
                  type="text"
                  maxLength={80}
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  className={INPUT_CLASS}
                  placeholder="Telangana"
                />
              </FormField>

              <FormField id="profile-pincode" label={t('dashboard:member.profile.pincodeLabel')}>
                <input
                  id="profile-pincode"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className={INPUT_CLASS}
                  placeholder="500081"
                />
              </FormField>
            </div>
          </div>

          <div className="space-y-4 border-t border-border pt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
              {t('dashboard:member.profile.nomineeSection')}
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <FormField
                id="profile-nominee-name"
                label={t('dashboard:member.profile.nomineeNameLabel')}
              >
                <input
                  id="profile-nominee-name"
                  type="text"
                  maxLength={120}
                  value={nomineeName}
                  onChange={(e) => setNomineeName(e.target.value)}
                  className={INPUT_CLASS}
                  placeholder={t('dashboard:member.profile.nomineeNamePlaceholder')}
                />
              </FormField>

              <FormField
                id="profile-nominee-rel"
                label={t('dashboard:member.profile.nomineeRelLabel')}
              >
                <input
                  id="profile-nominee-rel"
                  type="text"
                  maxLength={60}
                  value={nomineeRelationship}
                  onChange={(e) => setNomineeRelationship(e.target.value)}
                  className={INPUT_CLASS}
                  placeholder={t('dashboard:member.profile.nomineeRelPlaceholder')}
                />
              </FormField>

              <FormField
                id="profile-nominee-phone"
                label={t('dashboard:member.profile.nomineePhoneLabel')}
              >
                <input
                  id="profile-nominee-phone"
                  type="tel"
                  maxLength={30}
                  value={nomineePhone}
                  onChange={(e) => setNomineePhone(e.target.value)}
                  className={INPUT_CLASS}
                  placeholder="+91 98765 00000"
                />
              </FormField>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-border">
            <span className="text-xs text-text-muted font-mono tabular-nums">
              {t('dashboard:member.profile.memberSince', {
                date: formatDate(userProfile?.createdAt),
              })}
            </span>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={isSaving}
              leftIcon={<Save className="h-4 w-4" />}
            >
              {t('dashboard:member.profile.saveToDatabase')}
            </Button>
          </div>
        </form>
      </Card>

      {/* Language & Numeral Display Preferences */}
      <Card padding="lg">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary border border-primary-soft-border"
              aria-hidden="true"
            >
              <Languages className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-text">
                {t('dashboard:member.profile.displayPrefsHeading')}
              </h2>
              <p
                id="native-numerals-label"
                className="mt-1 text-sm font-medium text-text"
              >
                {t('dashboard:member.profile.nativeNumeralsLabel')}
              </p>
              <p className="mt-0.5 text-sm text-text-muted leading-relaxed">
                {t('dashboard:member.profile.nativeNumeralsDesc', {
                  sample: formatCurrency(500000),
                })}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={useNativeNumerals}
            aria-labelledby="native-numerals-label"
            disabled={isUpdatingNumeralsPref}
            onClick={() => void handleToggleNativeNumerals()}
            className={[
              'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 border-transparent transition-colors cursor-pointer',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface',
              'disabled:opacity-60 disabled:cursor-not-allowed',
              useNativeNumerals ? 'bg-primary' : 'bg-border-strong',
            ].join(' ')}
          >
            <span className="sr-only">{t('dashboard:member.profile.nativeNumeralsLabel')}</span>
            <span
              aria-hidden="true"
              className={[
                'pointer-events-none inline-block h-5 w-5 transform rounded-full bg-surface shadow-sm ring-0 transition-transform',
                useNativeNumerals
                  ? 'translate-x-5 rtl:-translate-x-5'
                  : 'translate-x-0.5 rtl:-translate-x-0.5',
              ].join(' ')}
            />
          </button>
        </div>
      </Card>

      <Card padding="lg">
        <GoogleSheetsSyncPanel
          mode="member"
          profiles={currentProfileList}
          onBeforeSync={handleBeforeSheetSync}
        />
      </Card>

      <Card padding="lg">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary border border-primary-soft-border"
              aria-hidden="true"
            >
              <Bell className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="email-notifications-heading"
                className="font-display text-base font-semibold text-text"
              >
                {t('dashboard:member.profile.emailNotifHeading')}
              </h2>
              <p className="mt-1 text-sm text-text-muted leading-relaxed">
                {t('dashboard:member.profile.emailNotifDesc', {
                  email: userProfile?.email || user?.email || '—',
                })}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={emailNotifications}
            aria-labelledby="email-notifications-heading"
            disabled={isUpdatingEmailPref}
            onClick={() => void handleToggleEmailNotifications()}
            className={[
              'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 border-transparent transition-colors cursor-pointer',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface',
              'disabled:opacity-60 disabled:cursor-not-allowed',
              emailNotifications ? 'bg-primary' : 'bg-border-strong',
            ].join(' ')}
          >
            <span className="sr-only">{t('dashboard:member.profile.emailNotifToggleSr')}</span>
            <span
              aria-hidden="true"
              className={[
                'pointer-events-none inline-block h-5 w-5 transform rounded-full bg-surface shadow-sm ring-0 transition-transform',
                emailNotifications
                  ? 'translate-x-5 rtl:-translate-x-5'
                  : 'translate-x-0.5 rtl:-translate-x-0.5',
              ].join(' ')}
            />
          </button>
        </div>
      </Card>

      {role === 'member' && (
        <Card padding="lg">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary border border-primary-soft-border"
                aria-hidden="true"
              >
                <Briefcase className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-text">
                  {t('dashboard:member.profile.becomeOrganizerHeading')}
                </h2>
                <p className="mt-1 text-sm text-text-muted leading-relaxed">
                  {t('dashboard:member.profile.becomeOrganizerDesc')}
                </p>
              </div>
            </div>
          </div>

          {pendingRequest?.status === 'pending' ? (
            <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-warning-border bg-warning-soft px-4 py-3 text-sm text-warning-text">
              <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-medium">{t('dashboard:member.profile.pendingReviewTitle')}</p>
                <p className="text-xs opacity-90 mt-0.5">
                  {t('dashboard:member.profile.pendingReviewDesc', {
                    businessName: pendingRequest.businessName,
                    date: formatDate(pendingRequest.createdAt),
                  })}
                </p>
              </div>
            </div>
          ) : (
            <div className="mt-4">
              <Link
                to="/become-organizer"
                className={getButtonClassName({ variant: 'secondary', size: 'sm' })}
              >
                <Briefcase className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>{t('dashboard:member.profile.applyOrganizerCta')}</span>
              </Link>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
