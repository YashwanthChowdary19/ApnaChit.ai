import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Check, ExternalLink, X } from 'lucide-react';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { SELECT_CLASS } from '../../components/FormField';
import { StatusBadge } from '../../components/StatusBadge';
import { useToast } from '../../components/Toast';
import {
  adminReviewOrganizerRequest,
  subscribeAllUsers,
  subscribeOrganizerRequests,
} from '../../lib/dashboardApi';
import { formatDate, formatNumber, useFormatSettings } from '../../lib/format';
import type {
  KycStatus,
  OrganizerRequest,
  OrganizerRequestStatus,
  UserProfile,
} from '../../types/dashboard';

export function AdminOrganizerRequestsPage() {
  const { t } = useTranslation(['dashboard', 'kyc', 'common', 'errors']);
  useFormatSettings();

  const { showToast } = useToast();
  const [requests, setRequests] = useState<OrganizerRequest[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | OrganizerRequestStatus>('pending');
  const [pendingDecision, setPendingDecision] = useState<{
    request: OrganizerRequest;
    decision: 'approved' | 'rejected';
  } | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  useEffect(() => {
    setLoading(true);
    let reqReady = false;
    let usersReady = false;
    const checkDone = () => {
      if (reqReady && usersReady) setLoading(false);
    };

    const unsubReqs = subscribeOrganizerRequests(
      (list) => {
        setRequests(list);
        reqReady = true;
        checkDone();
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );

    const unsubUsers = subscribeAllUsers(
      (list) => {
        setUsers(list);
        usersReady = true;
        checkDone();
      },
      () => {
        usersReady = true;
        checkDone();
      }
    );

    return () => {
      unsubReqs();
      unsubUsers();
    };
  }, []);

  const kycStatusByUid = useMemo(() => {
    const map = new Map<string, KycStatus>();
    for (const u of users) {
      map.set(u.uid, u.kycStatus);
    }
    return map;
  }, [users]);

  const filteredRequests = useMemo(() => {
    if (statusFilter === 'all') return requests;
    return requests.filter((r) => r.status === statusFilter);
  }, [requests, statusFilter]);

  const handleConfirm = async () => {
    if (!pendingDecision) return;
    setIsUpdating(true);
    try {
      await adminReviewOrganizerRequest(
        pendingDecision.request.userId,
        pendingDecision.decision
      );
      showToast({
        variant: 'success',
        title:
          pendingDecision.decision === 'approved'
            ? t('common:status.approved')
            : t('common:status.rejected'),
        description: pendingDecision.request.name,
      });
      setPendingDecision(null);
    } catch (err) {
      showToast({
        variant: 'error',
        title: t('dashboard:member.profile.updateFailed'),
        description: err instanceof Error ? err.message : t('errors:genericTitle'),
      });
    } finally {
      setIsUpdating(false);
    }
  };

  const columns: DataTableColumn<OrganizerRequest>[] = [
    {
      key: 'applicant',
      header: t('kyc:fields.fullName'),
      sortValue: (r) => r.name,
      render: (r) => (
        <div>
          <p className="font-medium text-slate-950">{r.name}</p>
          <p className="text-xs text-slate-500">{r.email}</p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">{r.phone}</p>
        </div>
      ),
    },
    {
      key: 'business',
      header: t('kyc:fields.firmName'),
      sortValue: (r) => r.businessName,
      render: (r) => (
        <div>
          <p className="font-medium text-slate-900">{r.businessName}</p>
          <p className="text-xs text-slate-500 font-mono">
            {r.registrationNumber || t('common:notAvailable')}
          </p>
          {r.yearsOfExperience !== null && (
            <p className="text-xs text-slate-500">
              {t('kyc:fields.yearsOfExperience')}: {formatNumber(r.yearsOfExperience)}
              {r.gstNumber ? ` · ${r.gstNumber}` : ''}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'kyc',
      header: t('dashboard:nav.kycVerification'),
      sortValue: (r) => kycStatusByUid.get(r.userId) ?? 'not_submitted',
      render: (r) => {
        const kycStatus = kycStatusByUid.get(r.userId) ?? 'not_submitted';
        return (
          <div className="space-y-1">
            <StatusBadge status={kycStatus} />
            <div>
              <Link
                to={`/admin/kyc?uid=${encodeURIComponent(r.userId)}`}
                className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:text-brand-800 hover:underline underline-offset-2"
              >
                <span>{t('kyc:banner.viewKycStatus')}</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>
          </div>
        );
      },
    },
    {
      key: 'createdAt',
      header: t('dashboard:organizer.groups.startDate'),
      sortValue: (r) => r.createdAt,
      render: (r) => (
        <span className="font-mono tabular-nums text-xs text-slate-600">
          {formatDate(r.createdAt)}
        </span>
      ),
    },
    {
      key: 'status',
      header: t('dashboard:organizer.groups.status'),
      sortValue: (r) => r.status,
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (r) => {
        if (r.status !== 'pending') {
          return <StatusBadge status={r.status} />;
        }
        const applicantKycStatus = kycStatusByUid.get(r.userId) ?? 'not_submitted';
        const kycApproved = applicantKycStatus === 'approved';
        const disabledTooltip = t('kyc:gate.heading');

        return (
          <div className="flex flex-col items-end gap-1">
            <div className="inline-flex flex-wrap items-center justify-end gap-2">
              <span
                title={kycApproved ? undefined : disabledTooltip}
                className="inline-block"
              >
                <Button
                  variant="primary"
                  size="sm"
                  disabled={!kycApproved}
                  aria-label={`${t('common:actions.approve')} ${r.name}`}
                  leftIcon={<Check className="h-3.5 w-3.5" />}
                  onClick={() =>
                    setPendingDecision({ request: r, decision: 'approved' })
                  }
                >
                  {t('common:actions.approve')}
                </Button>
              </span>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<X className="h-3.5 w-3.5 text-red-600" />}
                onClick={() =>
                  setPendingDecision({ request: r, decision: 'rejected' })
                }
              >
                {t('common:actions.reject')}
              </Button>
            </div>
            {!kycApproved && (
              <span className="text-[11px] text-amber-800">
                {t('kyc:gate.heading')}
              </span>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-lg font-semibold text-slate-950">
          {t('dashboard:admin.organizerRequests.heading')}
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          {t('dashboard:admin.organizerRequests.subtitle')}
        </p>
      </div>

      {error && (
        <ErrorState
          compact
          title={t('errors:genericTitle')}
          message={error}
        />
      )}

      <DataTable
        columns={columns}
        data={filteredRequests}
        rowKey={(r) => r.id}
        isLoading={loading}
        searchable
        searchPlaceholder={t('common:table.searchPlaceholder')}
        getSearchText={(r) =>
          `${r.name} ${r.email} ${r.phone} ${r.businessName} ${r.registrationNumber}`
        }
        headerActions={
          <div className="flex items-center gap-2">
            <label htmlFor="org-req-filter" className="text-xs font-medium text-slate-600">
              {t('dashboard:organizer.groups.status')}:
            </label>
            <select
              id="org-req-filter"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | OrganizerRequestStatus)
              }
              className={`${SELECT_CLASS} min-w-[8.5rem] w-auto py-1.5 text-xs`}
            >
              <option value="all">{t('common:actions.all')}</option>
              <option value="pending">{t('common:status.pending')}</option>
              <option value="approved">{t('common:status.approved')}</option>
              <option value="rejected">{t('common:status.rejected')}</option>
            </select>
          </div>
        }
        emptyTitle={t('common:table.noRecords')}
        emptyDescription={t('dashboard:admin.organizerRequests.subtitle')}
        caption={t('dashboard:admin.organizerRequests.heading')}
      />

      <ConfirmDialog
        isOpen={Boolean(pendingDecision)}
        onClose={() => setPendingDecision(null)}
        onConfirm={() => void handleConfirm()}
        isLoading={isUpdating}
        destructive={pendingDecision?.decision === 'rejected'}
        title={
          pendingDecision?.decision === 'approved'
            ? t('common:actions.approve')
            : t('common:actions.reject')
        }
        description={
          pendingDecision
            ? `${pendingDecision.request.name} (${pendingDecision.request.businessName})`
            : ''
        }
        confirmLabel={
          pendingDecision?.decision === 'approved'
            ? t('common:actions.approve')
            : t('common:actions.reject')
        }
      />
    </div>
  );
}
