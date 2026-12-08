import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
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
import { formatDateTime, useFormatSettings } from '../../lib/format';
import type {
  ContactMessageRecord,
  ContactMessageStatus,
} from '../../types/dashboard';

export function AdminContactMessagesPage() {
  const { t } = useTranslation(['dashboard', 'contact', 'common', 'errors']);
  useFormatSettings();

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

  const statusLabelKey = (status: ContactMessageStatus) =>
    status === 'in-progress' ? 'common:status.inProgress' : `common:status.${status}`;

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
        title: t('common:actions.update'),
        description: t(statusLabelKey(nextStatus)),
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: t('dashboard:member.profile.updateFailed'),
        description: err instanceof Error ? err.message : t('errors:genericTitle'),
      });
    } finally {
      setUpdatingId(null);
    }
  };

  const columns: DataTableColumn<ContactMessageRecord>[] = [
    {
      key: 'sender',
      header: t('contact:form.nameLabel'),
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
      header: t('contact:form.subjectLabel'),
      sortValue: (m) => m.subject,
      render: (m) => (
        <div className="max-w-sm">
          <p className="font-medium text-slate-900">
            {t(`contact:subjects.${m.subject}`, { defaultValue: m.subject })}
          </p>
          <p className="text-xs text-slate-500 truncate mt-0.5" dir="auto">
            {m.message}
          </p>
        </div>
      ),
    },
    {
      key: 'createdAt',
      header: t('dashboard:organizer.groups.startDate'),
      sortValue: (m) => m.createdAt,
      render: (m) => (
        <span className="font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
          {formatDateTime(m.createdAt)}
        </span>
      ),
    },
    {
      key: 'status',
      header: t('dashboard:organizer.groups.status'),
      sortValue: (m) => m.status,
      render: (m) => (
        <select
          aria-label={`${t('dashboard:organizer.groups.status')}: ${m.name}`}
          disabled={updatingId === m.id}
          value={m.status}
          onChange={(e) =>
            void handleStatusChange(m, e.target.value as ContactMessageStatus)
          }
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
        >
          <option value="new">{t('common:status.new')}</option>
          <option value="in-progress">{t('common:status.inProgress')}</option>
          <option value="resolved">{t('common:status.resolved')}</option>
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
          {t('common:actions.view')}
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-lg font-semibold text-slate-950">
          {t('dashboard:admin.contact.heading')}
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          {t('dashboard:admin.contact.subtitle')}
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
        data={filteredMessages}
        rowKey={(m) => m.id}
        isLoading={loading}
        searchable
        searchPlaceholder={t('common:table.searchPlaceholder')}
        getSearchText={(m) => `${m.name} ${m.email} ${m.subject} ${m.message}`}
        headerActions={
          <div className="flex items-center gap-2">
            <label htmlFor="contact-status-filter" className="text-xs font-medium text-slate-600">
              {t('dashboard:organizer.groups.status')}:
            </label>
            <select
              id="contact-status-filter"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | ContactMessageStatus)
              }
              className={`${SELECT_CLASS} min-w-[8.5rem] w-auto py-1.5 text-xs`}
            >
              <option value="all">{t('common:actions.all')}</option>
              <option value="new">{t('common:status.new')}</option>
              <option value="in-progress">{t('common:status.inProgress')}</option>
              <option value="resolved">{t('common:status.resolved')}</option>
            </select>
          </div>
        }
        emptyTitle={t('common:table.noRecords')}
        emptyDescription={t('dashboard:admin.contact.subtitle')}
        caption={t('dashboard:admin.contact.heading')}
      />

      <Modal
        isOpen={Boolean(selectedMessage)}
        onClose={() => setSelectedMessage(null)}
        title={
          selectedMessage
            ? t(`contact:subjects.${selectedMessage.subject}`, {
                defaultValue: selectedMessage.subject,
              })
            : t('dashboard:nav.contactMessages')
        }
        description={
          selectedMessage
            ? `${selectedMessage.name} (${selectedMessage.email}) · ${formatDateTime(selectedMessage.createdAt)}`
            : undefined
        }
        size="lg"
        footer={
          selectedMessage && (
            <div className="flex w-full flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <StatusBadge status={selectedMessage.status} />
                <select
                  aria-label={t('dashboard:organizer.groups.status')}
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
                  <option value="new">{t('common:status.new')}</option>
                  <option value="in-progress">{t('common:status.inProgress')}</option>
                  <option value="resolved">{t('common:status.resolved')}</option>
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-2">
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
                  {t('dashboard:gmail.composeButton')}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setSelectedMessage(null)}
                >
                  {t('common:actions.close')}
                </Button>
              </div>
            </div>
          )
        }
      >
        {selectedMessage && (
          <div
            dir="auto"
            className="rounded-xl border border-slate-200 bg-surface-subtle p-4 text-sm text-slate-800 whitespace-pre-wrap leading-relaxed"
          >
            {selectedMessage.message}
          </div>
        )}
      </Modal>
    </div>
  );
}
