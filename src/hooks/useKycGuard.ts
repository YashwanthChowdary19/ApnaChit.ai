import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useToast } from '../components/Toast';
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
  const action = actionDescription ? `to ${actionDescription}` : 'to continue';
  switch (kycStatus) {
    case 'pending':
      return `Your KYC verification is under review. You must wait for approval ${action}.`;
    case 'needs_more_info':
      return `Additional KYC information was requested. Please update and resubmit your KYC ${action}.`;
    case 'rejected':
      return `Your KYC verification was not approved. Please review the feedback and resubmit ${action}.`;
    default:
      return `KYC verification is required ${action}. Complete verification to unlock this action.`;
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
        title: 'KYC verification required',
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
