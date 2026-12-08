import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Eye, RotateCw } from 'lucide-react';
import { Button } from '../../components/Button';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { SELECT_CLASS } from '../../components/FormField';
import { Modal } from '../../components/Modal';
import { StatusBadge } from '../../components/StatusBadge';
import { useToast } from '../../components/Toast';
import { adminResendFailedEmail, subscribeEmailLogs } from '../../lib/dashboardApi';
import { formatDateTime } from '../../lib/format';
import type { EmailLogRecord, EmailLogStatus } from '../../types/dashboard';

const TEMPLATE_LABELS: Record<string, string> = {
  welcome: 'Welcome email',
  kyc_submitted: 'KYC submitted',
  kyc_approved: 'KYC approved',
  kyc_needs_more_info: 'KYC needs more info',
  kyc_rejected: 'KYC rejected',
  organizer_request_received: 'Organizer request received',
  organizer_approved: 'Organizer approved',
  organizer_rejected: 'Organizer rejected',
  admin_kyc_submitted: 'Admin alert: New KYC',
  admin_organizer_request: 'Admin alert: Organizer request',
  admin_contact_message: 'Admin alert: Contact message',
  contact_acknowledgement: 'Contact acknowledgement',
  join_request_approved: 'Group join approved',
  join_request_rejected: 'Group join rejected',
  installment_received: 'Installment receipt',
  payment_due_reminder: 'Payment due reminder',
  payout_recorded: 'Payout recorded',
};

function formatTemplateLabel(templateId: string): string {
  return TEMPLATE_LABELS[templateId] || templateId || '—';
}

export function AdminEmailsPage() {
  const { showToast } = useToast();
  const [logs, setLogs] = useState<EmailLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | EmailLogStatus>('all');
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [selectedLog, setSelectedLog] = useState<EmailLogRecord | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    const unsubscribe = subscribeEmailLogs(
      (items) => {
        setLogs(items);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );
    return unsubscribe;
  }, []);

  const filteredLogs = useMemo(() => {
    if (statusFilter === 'all') return logs;
    return logs.filter((entry) => entry.status === statusFilter);
  }, [logs, statusFilter]);

  const handleResend = async (log: EmailLogRecord) => {
    if (resendingId) return;
    setResendingId(log.id);
    try {
      await adminResendFailedEmail(log.id);
      showToast({
        variant: 'success',
        title: 'Email resent',
        description: `Successfully resent "${formatTemplateLabel(log.templateId)}" to ${log.to}.`,
      });
      if (selectedLog?.id === log.id) {
        setSelectedLog(null);
      }
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Resend failed',
        description:
          err instanceof Error
            ? err.message
            : 'Unable to resend this email. Verify Cloud Functions and SMTP secrets are deployed.',
      });
    } finally {
      setResendingId(null);
    }
  };

  const columns: DataTableColumn<EmailLogRecord>[] = [
    {
      key: 'to',
      header: 'Recipient',
      sortValue: (row) => row.to,
      render: (row) => (
        <div className="min-w-0">
          <p className="font-medium text-slate-950 truncate">{row.to || '—'}</p>
          {row.userId && (
            <p className="text-xs text-slate-500 font-mono truncate">UID: {row.userId}</p>
          )}
        </div>
      ),
    },
    {
      key: 'template',
      header: 'Template',
      sortValue: (row) => row.templateId,
      render: (row) => (
        <div className="max-w-xs">
          <p className="font-medium text-slate-900">{formatTemplateLabel(row.templateId)}</p>
          {row.subject && (
            <p className="text-xs text-slate-500 truncate mt-0.5">{row.subject}</p>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (row) => row.status,
      render: (row) => (
        <div className="space-y-1">
          <StatusBadge status={row.status} />
          {row.status === 'failed' && row.error && (
            <p className="max-w-[200px] truncate text-[11px] text-red-700" title={row.error}>
              {row.error}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'date',
      header: 'Date',
      sortValue: (row) => row.sentAt || row.createdAt,
      render: (row) => (
        <span className="font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
          {formatDateTime(row.sentAt || row.createdAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="inline-flex items-center gap-2">
          {row.status === 'failed' && (
            <Button
              variant="secondary"
              size="sm"
              isLoading={resendingId === row.id}
              disabled={Boolean(resendingId)}
              leftIcon={<RotateCw className="h-3.5 w-3.5" />}
              onClick={() => void handleResend(row)}
            >
              Resend
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            aria-label={`View email log details for ${row.to}`}
            leftIcon={<Eye className="h-3.5 w-3.5" />}
            onClick={() => setSelectedLog(row)}
          >
            Details
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      {error && (
        <ErrorState compact title="Unable to load email logs" message={error} />
      )}

      <DataTable
        columns={columns}
        data={filteredLogs}
        rowKey={(row) => row.id}
        isLoading={loading}
        searchable
        searchPlaceholder="Search by recipient, template, subject, or error…"
        getSearchText={(row) =>
          `${row.to} ${row.templateId} ${formatTemplateLabel(row.templateId)} ${row.subject} ${row.error} ${row.id}`
        }
        headerActions={
          <div className="flex items-center gap-2">
            <label htmlFor="email-log-status-filter" className="text-xs font-medium text-slate-600">
              Status:
            </label>
            <select
              id="email-log-status-filter"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | EmailLogStatus)
              }
              className={`${SELECT_CLASS} w-36 py-1.5 text-xs`}
            >
              <option value="all">All</option>
              <option value="sent">Sent</option>
              <option value="failed">Failed</option>
              <option value="pending">Pending</option>
            </select>
          </div>
        }
        emptyTitle="No transactional emails logged yet"
        emptyDescription="Email delivery records written by Firebase Cloud Functions will appear here automatically."
        caption="Transactional email delivery log"
      />

      <Modal
        isOpen={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={selectedLog ? formatTemplateLabel(selectedLog.templateId) : 'Email details'}
        description={selectedLog ? `Event key: ${selectedLog.id}` : undefined}
        size="md"
        footer={
          selectedLog && (
            <div className="flex w-full items-center justify-between gap-3">
              <StatusBadge status={selectedLog.status} />
              <div className="flex items-center gap-2">
                {selectedLog.status === 'failed' && (
                  <Button
                    variant="primary"
                    size="sm"
                    isLoading={resendingId === selectedLog.id}
                    disabled={Boolean(resendingId)}
                    leftIcon={<RotateCw className="h-3.5 w-3.5" />}
                    onClick={() => void handleResend(selectedLog)}
                  >
                    Resend email
                  </Button>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setSelectedLog(null)}
                >
                  Close
                </Button>
              </div>
            </div>
          )
        }
      >
        {selectedLog && (
          <div className="space-y-4 text-sm">
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-surface-subtle p-4">
              <div>
                <dt className="text-xs font-medium text-slate-500">Recipient</dt>
                <dd className="mt-0.5 font-medium text-slate-900 break-all">
                  {selectedLog.to || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Template ID</dt>
                <dd className="mt-0.5 font-mono text-xs text-slate-800">
                  {selectedLog.templateId || '—'}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs font-medium text-slate-500">Subject</dt>
                <dd className="mt-0.5 text-slate-900">{selectedLog.subject || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Created</dt>
                <dd className="mt-0.5 font-mono tabular-nums text-xs text-slate-700">
                  {formatDateTime(selectedLog.createdAt)}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Sent at</dt>
                <dd className="mt-0.5 font-mono tabular-nums text-xs text-slate-700">
                  {selectedLog.sentAt ? formatDateTime(selectedLog.sentAt) : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Delivery attempts</dt>
                <dd className="mt-0.5 font-mono tabular-nums text-xs text-slate-700">
                  {selectedLog.attempts}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Target user UID</dt>
                <dd className="mt-0.5 font-mono text-xs text-slate-700 break-all">
                  {selectedLog.userId || '—'}
                </dd>
              </div>
            </dl>

            {selectedLog.error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-900"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-red-700 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-red-950">Delivery error</p>
                  <p className="mt-1 font-mono break-words whitespace-pre-wrap">
                    {selectedLog.error}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
