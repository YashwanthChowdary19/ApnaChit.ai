import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useToast } from '../components/Toast';
import i18n from '../lib/i18n';
import type { KycStatus } from '../types/dashboard';
import { useAuth } from './useAuth';

export interface KycGuardResult {
  isApproved: boolean;
  isAdmin: boolean;
  kycStatus: KycStatus;
  loading: boolean;
  /**
   * Checks if the current user can perform a KYC-gated action.
   * If not approved (and not admin), shows a clear notification and redirects to /kyc.
   */
  requireKyc: (actionDescription?: string) => boolean;
}

export function getKycGateMessage(kycStatus: KycStatus, actionDescription?: string): string {
  const action = actionDescription || i18n.t('common:actions.continue').toLowerCase();
  switch (kycStatus) {
    case 'pending':
      return i18n.t('kyc:gate.pendingMsg', { action });
    case 'needs_more_info':
      return i18n.t('kyc:gate.needsMoreInfoMsg', { action });
    case 'rejected':
      return i18n.t('kyc:gate.rejectedMsg', { action });
    default:
      return i18n.t('kyc:gate.defaultMsg', { action });
  }
}

export function useKycGuard(): KycGuardResult {
  const { role, kycStatus, isKycApproved, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useToast();

  const isAdmin = role === 'admin';

  const requireKyc = useCallback(
    (actionDescription?: string): boolean => {
      if (isKycApproved) {
        return true;
      }

      const redirectMessage = getKycGateMessage(kycStatus, actionDescription);
      showToast({
        variant: 'info',
        title: i18n.t('kyc:gate.heading'),
        description: redirectMessage,
      });
      navigate('/kyc', {
        state: {
          redirectMessage,
          from: location.pathname,
        },
      });
      return false;
    },
    [isKycApproved, kycStatus, location.pathname, navigate, showToast]
  );

  return {
    isApproved: isKycApproved,
    isAdmin,
    kycStatus,
    loading,
    requireKyc,
  };
}
