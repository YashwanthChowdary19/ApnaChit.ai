import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Briefcase, Mail } from 'lucide-react';
import { getButtonClassName } from '../../components/Button';
import { Card } from '../../components/Card';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { StatCard } from '../../components/StatCard';
import { StatusBadge } from '../../components/StatusBadge';
import {
  subscribeAllGroups,
  subscribeAllUsers,
  subscribeContactMessages,
  subscribeOrganizerRequests,
} from '../../lib/dashboardApi';
import { formatDate, formatNumber, useFormatSettings } from '../../lib/format';
import type {
  ContactMessageRecord,
  Group,
  OrganizerRequest,
  UserProfile,
} from '../../types/dashboard';

export function AdminOverviewPage() {
  const { t } = useTranslation(['dashboard', 'common', 'errors']);
  useFormatSettings();

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [messages, setMessages] = useState<ContactMessageRecord[]>([]);
  const [requests, setRequests] = useState<OrganizerRequest[]>([]);
  const [loadedFlags, setLoadedFlags] = useState({
    users: false,
    groups: false,
    messages: false,
    requests: false,
  });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsubUsers = subscribeAllUsers(
      (data) => {
        setUsers(data);
        setLoadedFlags((prev) => ({ ...prev, users: true }));
      },
      (err) => {
        setError(err.message);
        setLoadedFlags((prev) => ({ ...prev, users: true }));
      }
    );
    const unsubGroups = subscribeAllGroups(
      (data) => {
        setGroups(data);
        setLoadedFlags((prev) => ({ ...prev, groups: true }));
      },
      (err) => {
        setError(err.message);
        setLoadedFlags((prev) => ({ ...prev, groups: true }));
      }
    );
    const unsubMessages = subscribeContactMessages(
      (data) => {
        setMessages(data);
        setLoadedFlags((prev) => ({ ...prev, messages: true }));
      },
      (err) => {
        setError(err.message);
        setLoadedFlags((prev) => ({ ...prev, messages: true }));
      }
    );
    const unsubRequests = subscribeOrganizerRequests(
      (data) => {
        setRequests(data);
        setLoadedFlags((prev) => ({ ...prev, requests: true }));
      },
      (err) => {
        setError(err.message);
        setLoadedFlags((prev) => ({ ...prev, requests: true }));
      }
    );

    return () => {
      unsubUsers();
      unsubGroups();
      unsubMessages();
      unsubRequests();
    };
  }, []);

  const loading =
    !loadedFlags.users ||
    !loadedFlags.groups ||
    !loadedFlags.messages ||
    !loadedFlags.requests;

  const organizersCount = useMemo(
    () => users.filter((u) => u.role === 'organizer').length,
    [users]
  );
  const membersCount = useMemo(
    () => users.filter((u) => u.role === 'member').length,
    [users]
  );
  const pendingRequestsCount = useMemo(
    () => requests.filter((r) => r.status === 'pending').length,
    [requests]
  );
  const unreadMessagesCount = useMemo(
    () => messages.filter((m) => m.status === 'new').length,
    [messages]
  );

  const recentColumns: DataTableColumn<UserProfile>[] = [
    {
      key: 'name',
      header: t('dashboard:nav.users'),
      render: (u) => (
        <div>
          <p className="font-medium text-slate-950">{u.displayName}</p>
          <p className="text-xs text-slate-500">{u.email}</p>
        </div>
      ),
    },
    {
      key: 'role',
      header: t('dashboard:member.profile.roleLabel'),
      render: (u) => <StatusBadge status={u.role} />,
    },
    {
      key: 'status',
      header: t('dashboard:organizer.groups.status'),
      render: (u) => (
        <StatusBadge status={u.disabled ? 'disabled' : 'active'} />
      ),
    },
    {
      key: 'createdAt',
      header: t('dashboard:organizer.groups.startDate'),
      align: 'right',
      render: (u) => (
        <span className="font-mono tabular-nums text-slate-600">
          {formatDate(u.createdAt)}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {error && (
        <ErrorState
          compact
          title={t('errors:genericTitle')}
          message={error}
        />
      )}

      {/* 5 Platform-Wide KPI Cards */}
      <section aria-label={t('dashboard:nav.platformOverview')}>
        <div className="rounded-xl border border-slate-200 bg-white shadow-card overflow-hidden">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x rtl:sm:divide-x-reverse divide-slate-200">
            <StatCard
              label={t('dashboard:admin.overview.totalUsers')}
              value={loading ? null : users.length}
              isLoading={loading}
              helperText={t('dashboard:nav.users')}
            />
            <StatCard
              label={t('common:status.organizer')}
              value={loading ? null : organizersCount}
              isLoading={loading}
              helperText={t('common:foremanFallback')}
            />
            <StatCard
              label={t('common:status.member')}
              value={loading ? null : membersCount}
              isLoading={loading}
              helperText={t('dashboard:organizer.overview.activeMembers')}
            />
            <StatCard
              label={t('dashboard:admin.overview.totalGroups')}
              value={loading ? null : groups.length}
              isLoading={loading}
              helperText={t('dashboard:nav.allGroups')}
            />
            <StatCard
              label={t('dashboard:admin.overview.contactEnquiries')}
              value={loading ? null : messages.length}
              isLoading={loading}
              helperText={
                loading
                  ? undefined
                  : `${formatNumber(unreadMessagesCount)} ${t('common:status.new')}`
              }
            />
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Recent Signups */}
        <section aria-labelledby="recent-signups-heading" className="lg:col-span-8 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="recent-signups-heading"
              className="font-display text-base font-semibold text-slate-950"
            >
              {t('dashboard:admin.users.heading')}
            </h2>
            <Link
              to="/admin/users"
              className="text-xs font-medium text-brand-700 hover:text-brand-800 inline-flex items-center gap-1"
            >
              <span>{t('dashboard:nav.users')}</span>
              <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
            </Link>
          </div>
          <DataTable
            columns={recentColumns}
            data={users.slice(0, 8)}
            rowKey={(u) => u.uid}
            isLoading={loading}
            pageSize={8}
            emptyTitle={t('common:table.noRecords')}
            emptyDescription={t('dashboard:admin.users.subtitle')}
            caption={t('dashboard:admin.users.heading')}
          />
        </section>

        {/* Action Queues */}
        <aside className="lg:col-span-4 space-y-5">
          <Card padding="md">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Briefcase className="h-4 w-4 text-brand-700 shrink-0" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-slate-950">
                  {t('dashboard:admin.overview.pendingOrganizers')}
                </h2>
              </div>
              <span className="font-mono tabular-nums text-xs font-semibold rounded-md bg-brand-50 text-brand-800 px-2 py-0.5">
                {loading ? t('common:notAvailable') : formatNumber(pendingRequestsCount)}
              </span>
            </div>
            <p className="mt-2 text-xs text-slate-600 leading-relaxed">
              {t('dashboard:admin.organizerRequests.subtitle')}
            </p>
            <div className="mt-4">
              <Link
                to="/admin/organizer-requests"
                className={getButtonClassName({
                  variant: 'secondary',
                  size: 'sm',
                  fullWidth: true,
                })}
              >
                <span>{t('dashboard:nav.organizerRequests')}</span>
                <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
              </Link>
            </div>
          </Card>

          <Card padding="md">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-accent-700 shrink-0" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-slate-950">
                  {t('dashboard:admin.contact.heading')}
                </h2>
              </div>
              <span className="font-mono tabular-nums text-xs font-semibold rounded-md bg-accent-50 text-accent-800 px-2 py-0.5">
                {loading ? t('common:notAvailable') : formatNumber(unreadMessagesCount)}
              </span>
            </div>
            <p className="mt-2 text-xs text-slate-600 leading-relaxed">
              {t('dashboard:admin.contact.subtitle')}
            </p>
            <div className="mt-4">
              <Link
                to="/admin/contact"
                className={getButtonClassName({
                  variant: 'secondary',
                  size: 'sm',
                  fullWidth: true,
                })}
              >
                <span>{t('dashboard:nav.contactMessages')}</span>
                <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
              </Link>
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
