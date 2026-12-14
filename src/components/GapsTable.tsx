import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, PlusCircle } from 'lucide-react';
import { formatDate, formatNumber } from '../lib/format';
import { resolveKbQueryGaps, type AdminActor } from '../lib/knowledgeBaseApi';
import type { KbQueryLog } from '../types/rag';
import { Button } from './Button';
import { DataTable, type DataTableColumn } from './DataTable';
import { StatusBadge } from './StatusBadge';
import { useToast } from './Toast';

interface GroupedGapRow {
  key: string;
  question: string;
  count: number;
  bestScore: number | null;
  lastAskedAt: string;
  resolved: boolean;
  logIds: string[];
}

export interface GapsTableProps {
  logs: KbQueryLog[];
  isLoading: boolean;
  actor: AdminActor;
  onAddAnswer: (question: string) => void;
}

/**
 * Displays knowledge gap queries (answerType === "no_kb_match") grouped by normalized question,
 * allowing admins to mark gaps resolved or jump straight to the FAQ builder with the question prefilled.
 */
export function GapsTable({ logs, isLoading, actor, onAddAnswer }: GapsTableProps) {
  const { t } = useTranslation(['dashboard', 'common']);
  const { showToast } = useToast();
  const [showResolved, setShowResolved] = useState(false);
  const [resolvingKey, setResolvingKey] = useState<string | null>(null);

  const groupedRows = useMemo<GroupedGapRow[]>(() => {
    const map = new Map<string, GroupedGapRow>();

    for (const log of logs) {
      const normalized = log.question.trim().toLowerCase().replace(/\s+/g, ' ');
      if (!normalized) continue;

      const existing = map.get(normalized);
      if (!existing) {
        map.set(normalized, {
          key: normalized,
          question: log.question.trim(),
          count: 1,
          bestScore: log.topScore,
          lastAskedAt: log.createdAt,
          resolved: log.resolved,
          logIds: [log.id],
        });
      } else {
        existing.count += 1;
        existing.logIds.push(log.id);
        if (!log.resolved) {
          existing.resolved = false;
        }
        if (
          typeof log.topScore === 'number' &&
          (existing.bestScore === null || log.topScore > existing.bestScore)
        ) {
          existing.bestScore = log.topScore;
        }
        if (new Date(log.createdAt).getTime() > new Date(existing.lastAskedAt).getTime()) {
          existing.lastAskedAt = log.createdAt;
        }
      }
    }

    return Array.from(map.values())
      .filter((row) => (showResolved ? true : !row.resolved))
      .sort((a, b) => b.count - a.count || new Date(b.lastAskedAt).getTime() - new Date(a.lastAskedAt).getTime());
  }, [logs, showResolved]);

  const handleResolve = async (row: GroupedGapRow) => {
    setResolvingKey(row.key);
    try {
      await resolveKbQueryGaps({
        logIds: row.logIds,
        questionLabel: row.question,
        actor,
      });
      showToast({
        variant: 'success',
        title: t('dashboard:admin.knowledgeBase.gaps.resolvedToast'),
      });
    } catch (err: unknown) {
      showToast({
        variant: 'error',
        title: t('dashboard:admin.knowledgeBase.gaps.resolveFailed'),
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setResolvingKey(null);
    }
  };

  const columns: DataTableColumn<GroupedGapRow>[] = [
    {
      key: 'question',
      header: t('dashboard:admin.knowledgeBase.gaps.columns.question'),
      sortValue: (row) => row.question,
      render: (row) => (
        <div className="max-w-md">
          <p className="text-sm font-medium text-text break-words">{row.question}</p>
        </div>
      ),
    },
    {
      key: 'count',
      header: t('dashboard:admin.knowledgeBase.gaps.columns.count'),
      align: 'right',
      sortValue: (row) => row.count,
      render: (row) => (
        <span className="font-mono tabular-nums font-semibold text-text">
          {formatNumber(row.count)}
        </span>
      ),
    },
    {
      key: 'score',
      header: t('dashboard:admin.knowledgeBase.gaps.columns.bestScore'),
      align: 'right',
      sortValue: (row) => row.bestScore ?? -1,
      render: (row) => (
        <span className="font-mono tabular-nums text-xs text-text-muted">
          {row.bestScore !== null ? row.bestScore.toFixed(3) : t('common:notAvailable')}
        </span>
      ),
    },
    {
      key: 'lastAskedAt',
      header: t('dashboard:admin.knowledgeBase.gaps.columns.lastAsked'),
      sortValue: (row) => new Date(row.lastAskedAt).getTime(),
      render: (row) => (
        <span className="text-xs text-text-muted whitespace-nowrap">
          {formatDate(row.lastAskedAt)}
        </span>
      ),
    },
    {
      key: 'status',
      header: t('dashboard:admin.knowledgeBase.gaps.columns.status'),
      render: (row) => (
        <StatusBadge status={row.resolved ? 'resolved' : 'open'} />
      ),
    },
    {
      key: 'actions',
      header: t('dashboard:admin.knowledgeBase.gaps.columns.actions'),
      align: 'right',
      render: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<PlusCircle className="h-3.5 w-3.5" />}
            onClick={() => onAddAnswer(row.question)}
          >
            {t('dashboard:admin.knowledgeBase.gaps.addAnswer')}
          </Button>
          {!row.resolved && (
            <Button
              variant="ghost"
              size="sm"
              isLoading={resolvingKey === row.key}
              leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
              onClick={() => void handleResolve(row)}
            >
              {t('dashboard:admin.knowledgeBase.gaps.markResolved')}
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <DataTable
      columns={columns}
      data={groupedRows}
      rowKey={(row) => row.key}
      isLoading={isLoading}
      searchable
      searchPlaceholder={t('dashboard:admin.knowledgeBase.gaps.searchPlaceholder')}
      getSearchText={(row) => row.question}
      emptyTitle={t('dashboard:admin.knowledgeBase.gaps.emptyTitle')}
      emptyDescription={t('dashboard:admin.knowledgeBase.gaps.emptyDesc')}
      headerActions={
        <label className="inline-flex items-center gap-2 text-xs font-medium text-text-muted cursor-pointer select-none">
          <input
            type="checkbox"
            checked={showResolved}
            onChange={(e) => setShowResolved(e.target.checked)}
            className="h-4 w-4 rounded border-border-strong accent-primary"
          />
          <span>{t('dashboard:admin.knowledgeBase.gaps.showResolved')}</span>
        </label>
      }
    />
  );
}
