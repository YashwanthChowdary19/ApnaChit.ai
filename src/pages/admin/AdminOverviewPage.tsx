import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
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
import { formatDate } from '../../lib/format';
import type {
  ContactMessageRecord,
  Group,
  OrganizerRequest,
  UserProfile,
} from '../../types/dashboard';

export function AdminOverviewPage() {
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
      header: 'User',
      render: (u) => (
        <div>
          <p className="font-medium text-slate-950">{u.displayName}</p>
          <p className="text-xs text-slate-500">{u.email}</p>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (u) => <StatusBadge status={u.role} />,
    },
    {
      key: 'status',
      header: 'Status',
      render: (u) => (
        <StatusBadge status={u.disabled ? 'disabled' : 'active'} />
      ),
    },
    {
      key: 'createdAt',
      header: 'Signed up',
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
          title="Unable to load platform overview"
          message={error}
        />
      )}

      {/* 5 Platform-Wide KPI Cards */}
      <section aria-label="Platform-wide metrics">
        <div className="rounded-xl border border-slate-200 bg-white shadow-card overflow-hidden">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            <StatCard
              label="Total Users"
              value={loading ? null : users.length}
              isLoading={loading}
              helperText="Registered accounts"
            />
            <StatCard
              label="Organizers"
              value={loading ? null : organizersCount}
              isLoading={loading}
              helperText="Active foremen"
            />
            <StatCard
              label="Members"
              value={loading ? null : membersCount}
              isLoading={loading}
              helperText="Standard subscribers"
            />
            <StatCard
              label="Groups"
              value={loading ? null : groups.length}
              isLoading={loading}
              helperText="Across all organizers"
            />
            <StatCard
              label="Contact Messages"
              value={loading ? null : messages.length}
              isLoading={loading}
              helperText={
                loading ? undefined : `${unreadMessagesCount} new`
              }
            />
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Recent Signups */}
        <section aria-labelledby="recent-signups-heading" className="lg:col-span-8 space-y-3">
          <div className="flex items-center justify-between">
            <h2
              id="recent-signups-heading"
              className="font-display text-base font-semibold text-slate-950"
            >
              Recent signups
            </h2>
            <Link
              to="/admin/users"
              className="text-xs font-medium text-brand-700 hover:text-brand-800 inline-flex items-center gap-1"
            >
              <span>All users</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          <DataTable
            columns={recentColumns}
            data={users.slice(0, 8)}
            rowKey={(u) => u.uid}
            isLoading={loading}
            pageSize={8}
            emptyTitle="No user accounts yet"
            emptyDescription="Users who sign in with Google will appear here."
            caption="Recent user signups"
          />
        </section>

        {/* Action Queues */}
        <aside className="lg:col-span-4 space-y-5">
          <Card padding="md">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Briefcase className="h-4 w-4 text-brand-700" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-slate-950">
                  Organizer requests
                </h2>
              </div>
              <span className="font-mono tabular-nums text-xs font-semibold rounded-md bg-brand-50 text-brand-800 px-2 py-0.5">
                {loading ? '—' : pendingRequestsCount}
              </span>
            </div>
            <p className="mt-2 text-xs text-slate-600 leading-relaxed">
              {pendingRequestsCount > 0
                ? `${pendingRequestsCount} organizer application${pendingRequestsCount === 1 ? '' : 's'} waiting for review.`
                : 'All organizer requests have been reviewed.'}
            </p>
            <div className="mt-4">
              <Link
                to="/admin/requests"
                className={getButtonClassName({
                  variant: 'secondary',
                  size: 'sm',
                  fullWidth: true,
                })}
              >
                <span>Review applications</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </Card>

          <Card padding="md">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-accent-700" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-slate-950">
                  Contact inbox
                </h2>
              </div>
              <span className="font-mono tabular-nums text-xs font-semibold rounded-md bg-accent-50 text-accent-800 px-2 py-0.5">
                {loading ? '—' : unreadMessagesCount}
              </span>
            </div>
            <p className="mt-2 text-xs text-slate-600 leading-relaxed">
              {unreadMessagesCount > 0
                ? `${unreadMessagesCount} new enquiry message${unreadMessagesCount === 1 ? '' : 's'} awaiting response.`
                : 'No new contact enquiries right now.'}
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
                <span>Open contact inbox</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
