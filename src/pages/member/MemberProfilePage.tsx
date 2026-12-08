import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Briefcase, Clock, Save } from 'lucide-react';
import { Button, getButtonClassName } from '../../components/Button';
import { Card } from '../../components/Card';
import { FormField, INPUT_CLASS } from '../../components/FormField';
import { StatusBadge } from '../../components/StatusBadge';
import { useToast } from '../../components/Toast';
import { useAuth } from '../../hooks/useAuth';
import { fetchOwnPendingOrganizerRequest } from '../../lib/dashboardApi';
import { updateOwnEmailNotifications, updateOwnUserProfile } from '../../lib/firebase';
import { formatDate } from '../../lib/format';
import type { OrganizerRequest } from '../../types/dashboard';

export function MemberProfilePage() {
  const { user, userProfile, role } = useAuth();
  const { showToast } = useToast();

  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isUpdatingEmailPref, setIsUpdatingEmailPref] = useState(false);
  const [pendingRequest, setPendingRequest] = useState<OrganizerRequest | null>(null);

  useEffect(() => {
    setDisplayName(userProfile?.displayName || user?.displayName || '');
    setPhone(userProfile?.phone || '');
    setEmailNotifications(userProfile?.emailNotifications !== false);
  }, [userProfile, user]);

  useEffect(() => {
    if (!user || role !== 'member') {
      setPendingRequest(null);
      return;
    }
    void fetchOwnPendingOrganizerRequest(user.uid).then(setPendingRequest);
  }, [user, role]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) return;
    const trimmedName = displayName.trim();
    if (!trimmedName) {
      showToast({
        variant: 'error',
        title: 'Display name required',
        description: 'Please enter your name before saving.',
      });
      return;
    }

    setIsSaving(true);
    try {
      await updateOwnUserProfile(user.uid, {
        displayName: trimmedName,
        phone: phone.trim(),
      });
      showToast({
        variant: 'success',
        title: 'Profile updated',
        description: 'Your contact details have been saved.',
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Update failed',
        description:
          err instanceof Error ? err.message : 'Unable to save profile changes.',
      });
    } finally {
      setIsSaving(false);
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
          ? 'Email notifications enabled'
          : 'Optional email notifications paused',
        description: nextValue
          ? 'You will receive installment payment receipts and due date reminders by email.'
          : 'Payment receipts and reminders are paused. Essential account and KYC emails will still be sent.',
      });
    } catch (err) {
      setEmailNotifications(!nextValue);
      showToast({
        variant: 'error',
        title: 'Preference update failed',
        description:
          err instanceof Error
            ? err.message
            : 'Unable to update email notification preference.',
      });
    } finally {
      setIsUpdatingEmailPref(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <Card padding="lg">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-950">
              Account profile
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">
              Update your name and phone number. Your email and role are managed securely by ApnaChit.
            </p>
          </div>
          <StatusBadge status={role} />
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          <FormField id="profile-name" label="Full name" required>
            <input
              id="profile-name"
              type="text"
              required
              maxLength={120}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className={INPUT_CLASS}
              placeholder="Your name"
            />
          </FormField>

          <FormField id="profile-phone" label="Phone number" hint="Used by group foremen for installment reminders.">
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

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField id="profile-email" label="Email address" hint="Read-only Google account email">
              <input
                id="profile-email"
                type="email"
                disabled
                value={userProfile?.email || user?.email || '—'}
                className={INPUT_CLASS}
              />
            </FormField>

            <FormField id="profile-role" label="Account role" hint="Roles can only be updated by an administrator">
              <input
                id="profile-role"
                type="text"
                disabled
                value={role.charAt(0).toUpperCase() + role.slice(1)}
                className={INPUT_CLASS}
              />
            </FormField>
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-slate-200">
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              Member since {formatDate(userProfile?.createdAt)}
            </span>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={isSaving}
              leftIcon={<Save className="h-4 w-4" />}
            >
              Save changes
            </Button>
          </div>
        </form>
      </Card>

      <Card padding="lg">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 border border-brand-100"
              aria-hidden="true"
            >
              <Bell className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="email-notifications-heading"
                className="font-display text-base font-semibold text-slate-950"
              >
                Email notifications
              </h2>
              <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                Receive installment payment receipts and upcoming or overdue due-date reminders at{' '}
                <span className="font-medium text-slate-800">
                  {userProfile?.email || user?.email || 'your account email'}
                </span>
                . Essential account, KYC verification, and security emails are always sent.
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
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2',
              'disabled:opacity-60 disabled:cursor-not-allowed',
              emailNotifications ? 'bg-accent-600' : 'bg-slate-300',
            ].join(' ')}
          >
            <span className="sr-only">Toggle email notifications</span>
            <span
              aria-hidden="true"
              className={[
                'pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition-transform',
                emailNotifications ? 'translate-x-5' : 'translate-x-0.5',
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
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 border border-brand-100"
                aria-hidden="true"
              >
                <Briefcase className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-slate-950">
                  Become an organizer
                </h2>
                <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                  Request Organizer (Foreman) access to create chit groups, approve subscribers,
                  track collections, record monthly auctions, and export ledgers.
                </p>
              </div>
            </div>
          </div>

          {pendingRequest?.status === 'pending' ? (
            <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <Clock className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <div>
                <p className="font-medium">Application pending review</p>
                <p className="text-xs text-amber-800 mt-0.5">
                  Submitted for {pendingRequest.businessName} on{' '}
                  {formatDate(pendingRequest.createdAt)}.
                </p>
              </div>
            </div>
          ) : (
            <div className="mt-4">
              <Link
                to="/become-organizer"
                className={getButtonClassName({ variant: 'secondary', size: 'sm' })}
              >
                <Briefcase className="h-4 w-4 text-brand-700" aria-hidden="true" />
                <span>Apply to become an organizer</span>
              </Link>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
