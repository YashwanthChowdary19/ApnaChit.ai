import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../hooks/useAuth';
import { submitOrganizerRequest } from '../lib/dashboardApi';
import { Button } from './Button';
import { FormField, INPUT_CLASS } from './FormField';
import { Modal } from './Modal';
import { useToast } from './Toast';

export interface BecomeOrganizerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmitted?: () => void;
}

/**
 * Allows a signed-in member to apply for Organizer / Foreman privileges.
 * Creates organizerRequests/{uid} with status "pending" for admin approval.
 */
export function BecomeOrganizerModal({
  isOpen,
  onClose,
  onSubmitted,
}: BecomeOrganizerModalProps) {
  const { user, userProfile } = useAuth();
  const { showToast } = useToast();

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setName(userProfile?.displayName || user?.displayName || '');
      setPhone(userProfile?.phone || '');
      setBusinessName('');
      setRegistrationNumber('');
      setError(null);
    }
  }, [isOpen, userProfile, user]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) return;

    const trimmedName = name.trim();
    const trimmedPhone = phone.trim();
    const trimmedBusiness = businessName.trim();
    const trimmedReg = registrationNumber.trim();

    if (!trimmedName || !trimmedPhone || !trimmedBusiness) {
      setError('Please complete your name, phone number, and business or group name.');
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      await submitOrganizerRequest({
        userId: user.uid,
        name: trimmedName,
        email: userProfile?.email || user.email || '',
        phone: trimmedPhone,
        businessName: trimmedBusiness,
        registrationNumber: trimmedReg,
      });
      const targetEmail = userProfile?.email || user.email || '';
      showToast({
        variant: 'success',
        title: 'Organizer request submitted',
        description: targetEmail
          ? `A confirmation email has been sent to ${targetEmail}.`
          : 'An administrator will review your details and update your role once approved.',
      });
      onSubmitted?.();
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not submit your organizer request. Please try again.';
      setError(msg);
      showToast({
        variant: 'error',
        title: 'Request failed',
        description: 'Unable to submit organizer request. You may already have a pending application.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSubmitting ? () => {} : onClose}
      title="Apply to become an Organizer"
      description="Organizers (Foremen) can create chit groups, approve join requests, record collections, run auctions, and disburse payouts."
      size="md"
    >
      <form id="become-organizer-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-danger-border bg-danger-soft px-4 py-3 text-sm text-danger-text"
          >
            {error}
          </div>
        )}

        <FormField id="org-req-name" label="Full name" required>
          <input
            id="org-req-name"
            type="text"
            required
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={INPUT_CLASS}
            placeholder="Your full legal name"
          />
        </FormField>

        <FormField id="org-req-email" label="Account email" hint="Linked to your verified Google sign-in.">
          <input
            id="org-req-email"
            type="email"
            disabled
            value={userProfile?.email || user?.email || ''}
            className={INPUT_CLASS}
          />
        </FormField>

        <FormField id="org-req-phone" label="Phone number" required>
          <input
            id="org-req-phone"
            type="tel"
            required
            maxLength={30}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className={INPUT_CLASS}
            placeholder="+91 98765 43210"
          />
        </FormField>

        <FormField id="org-req-business" label="Business or Chit Fund name" required>
          <input
            id="org-req-business"
            type="text"
            required
            maxLength={150}
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            className={INPUT_CLASS}
            placeholder="Registered chit firm or community group name"
          />
        </FormField>

        <FormField
          id="org-req-reg"
          label="Chit Fund registration number"
          hint="Optional if you are registering a community group; required for registered chit companies under the Chit Funds Act, 1982."
        >
          <input
            id="org-req-reg"
            type="text"
            maxLength={100}
            value={registrationNumber}
            onChange={(e) => setRegistrationNumber(e.target.value)}
            className={INPUT_CLASS}
            placeholder="State Registrar registration number (if applicable)"
          />
        </FormField>

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-border">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="sm" isLoading={isSubmitting}>
            Submit application
          </Button>
        </div>
      </form>
    </Modal>
  );
}
