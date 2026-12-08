import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, Mail } from 'lucide-react';
import { Button } from '../../components/Button';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { SELECT_CLASS } from '../../components/FormField';
import { Modal } from '../../components/Modal';
import { StatusBadge } from '../../components/StatusBadge';
import { useToast } from '../../components/Toast';
import {
  adminUpdateContactMessageStatus,
  subscribeContactMessages,
} from '../../lib/dashboardApi';
import { formatDateTime } from '../../lib/format';
import type {
  ContactMessageRecord,
  ContactMessageStatus,
} from '../../types/dashboard';

export function AdminContactMessagesPage() {
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [messages, setMessages] = useState<ContactMessageRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | ContactMessageStatus>('all');
  const [selectedMessage, setSelectedMessage] =
    useState<ContactMessageRecord | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    const unsubscribe = subscribeContactMessages(
      (list) => {
        setMessages(list);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );
    return unsubscribe;
  }, []);

  const filteredMessages = useMemo(() => {
    if (statusFilter === 'all') return messages;
    return messages.filter((m) => m.status === statusFilter);
  }, [messages, statusFilter]);

  const handleStatusChange = async (
    record: ContactMessageRecord,
    nextStatus: ContactMessageStatus
  ) => {
    if (record.status === nextStatus) return;
    setUpdatingId(record.id);
    try {
      await adminUpdateContactMessageStatus(record.id, nextStatus);
      if (selectedMessage?.id === record.id) {
        setSelectedMessage({ ...record, status: nextStatus });
      }
      showToast({
        variant: 'success',
        title: 'Status updated',
        description: `Message marked as ${nextStatus}.`,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Update failed',
        description:
          err instanceof Error ? err.message : 'Unable to update message status.',
      });
    } finally {
      setUpdatingId(null);
    }
  };

  const columns: DataTableColumn<ContactMessageRecord>[] = [
    {
      key: 'sender',
      header: 'Sender',
      sortValue: (m) => m.name,
      render: (m) => (
        <div>
          <p className="font-medium text-slate-950">{m.name}</p>
          <p className="text-xs text-slate-500">{m.email}</p>
        </div>
      ),
    },
    {
      key: 'subject',
      header: 'Subject & Excerpt',
      sortValue: (m) => m.subject,
      render: (m) => (
        <div className="max-w-sm">
          <p className="font-medium text-slate-900">{m.subject}</p>
          <p className="text-xs text-slate-500 truncate mt-0.5">{m.message}</p>
        </div>
      ),
    },
    {
      key: 'createdAt',
      header: 'Received',
      sortValue: (m) => m.createdAt,
      render: (m) => (
        <span className="font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
          {formatDateTime(m.createdAt)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (m) => m.status,
      render: (m) => (
        <select
          aria-label={`Status for message from ${m.name}`}
          disabled={updatingId === m.id}
          value={m.status}
          onChange={(e) =>
            void handleStatusChange(m, e.target.value as ContactMessageStatus)
          }
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
        >
          <option value="new">New</option>
          <option value="in-progress">In progress</option>
          <option value="resolved">Resolved</option>
        </select>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (m) => (
        <Button
          variant="ghost"
          size="sm"
          leftIcon={<Eye className="h-3.5 w-3.5" />}
          onClick={() => setSelectedMessage(m)}
        >
          View
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      {error && (
        <ErrorState
          compact
          title="Unable to load contact messages"
          message={error}
        />
      )}

      <DataTable
        columns={columns}
        data={filteredMessages}
        rowKey={(m) => m.id}
        isLoading={loading}
        searchable
        searchPlaceholder="Search by sender, subject, or message…"
        getSearchText={(m) => `${m.name} ${m.email} ${m.subject} ${m.message}`}
        headerActions={
          <div className="flex items-center gap-2">
            <label htmlFor="contact-status-filter" className="text-xs font-medium text-slate-600">
              Status:
            </label>
            <select
              id="contact-status-filter"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | ContactMessageStatus)
              }
              className={`${SELECT_CLASS} w-36 py-1.5 text-xs`}
            >
              <option value="all">All</option>
              <option value="new">New</option>
              <option value="in-progress">In progress</option>
              <option value="resolved">Resolved</option>
            </select>
          </div>
        }
        emptyTitle="No contact messages"
        emptyDescription="Enquiries submitted through the public Contact page will appear here."
        caption="Contact enquiries"
      />

      <Modal
        isOpen={Boolean(selectedMessage)}
        onClose={() => setSelectedMessage(null)}
        title={selectedMessage?.subject ?? 'Contact message'}
        description={
          selectedMessage
            ? `From ${selectedMessage.name} (${selectedMessage.email}) · ${formatDateTime(selectedMessage.createdAt)}`
            : undefined
        }
        size="lg"
        footer={
          selectedMessage && (
            <div className="flex w-full flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <StatusBadge status={selectedMessage.status} />
                <select
                  aria-label="Update message status"
                  disabled={updatingId === selectedMessage.id}
                  value={selectedMessage.status}
                  onChange={(e) =>
                    void handleStatusChange(
                      selectedMessage,
                      e.target.value as ContactMessageStatus
                    )
                  }
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
                >
                  <option value="new">New</option>
                  <option value="in-progress">In progress</option>
                  <option value="resolved">Resolved</option>
                </select>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Mail className="h-3.5 w-3.5" />}
                  onClick={() => {
                    const msg = selectedMessage;
                    setSelectedMessage(null);
                    navigate('/admin/gmail', {
                      state: {
                        compose: {
                          to: msg.email,
                          subject: `Re: ${msg.subject}`,
                          body: `Hi ${msg.name},\n\nThank you for contacting ApnaChit regarding "${msg.subject}".\n\n`,
                        },
                      },
                    });
                  }}
                >
                  Reply via Gmail
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setSelectedMessage(null)}
                >
                  Close
                </Button>
              </div>
            </div>
          )
        }
      >
        {selectedMessage && (
          <div className="rounded-xl border border-slate-200 bg-surface-subtle p-4 text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
            {selectedMessage.message}
          </div>
        )}
      </Modal>
    </div>
  );
}
