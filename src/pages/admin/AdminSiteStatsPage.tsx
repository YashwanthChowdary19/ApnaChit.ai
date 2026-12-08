import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Calculator, Save } from 'lucide-react';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { ErrorState } from '../../components/ErrorState';
import { FormField, INPUT_CLASS } from '../../components/FormField';
import { Skeleton } from '../../components/Skeleton';
import { useToast } from '../../components/Toast';
import {
  autoComputeSiteStatsSummary,
  fetchSiteStatsSummary,
  saveSiteStatsSummary,
} from '../../lib/dashboardApi';
import { formatDateTime } from '../../lib/format';

export function AdminSiteStatsPage() {
  const { showToast } = useToast();
  const [activeGroups, setActiveGroups] = useState('');
  const [totalSaved, setTotalSaved] = useState('');
  const [members, setMembers] = useState('');
  const [payoutsCompleted, setPayoutsCompleted] = useState('');
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isComputing, setIsComputing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const loadStats = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchSiteStatsSummary();
      if (data) {
        setActiveGroups(data.activeGroups !== null ? String(data.activeGroups) : '');
        setTotalSaved(data.totalSaved !== null ? String(data.totalSaved) : '');
        setMembers(data.members !== null ? String(data.members) : '');
        setPayoutsCompleted(
          data.payoutsCompleted !== null ? String(data.payoutsCompleted) : ''
        );
        setUpdatedAt(data.updatedAt ?? null);
      } else {
        setActiveGroups('');
        setTotalSaved('');
        setMembers('');
        setPayoutsCompleted('');
        setUpdatedAt(null);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load stats/summary.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const handleAutoCompute = async () => {
    setIsComputing(true);
    setError(null);
    try {
      const computed = await autoComputeSiteStatsSummary();
      setActiveGroups(String(computed.activeGroups));
      setTotalSaved(String(computed.totalSaved));
      setMembers(String(computed.members));
      setPayoutsCompleted(String(computed.payoutsCompleted));
      showToast({
        variant: 'info',
        title: 'Computed from Firestore',
        description:
          'Review the live figures below and click "Save site stats" to publish them to the homepage.',
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Auto-compute failed',
        description:
          err instanceof Error ? err.message : 'Unable to aggregate Firestore records.',
      });
    } finally {
      setIsComputing(false);
    }
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    const payload = {
      activeGroups: Math.max(0, Number(activeGroups) || 0),
      totalSaved: Math.max(0, Number(totalSaved) || 0),
      members: Math.max(0, Number(members) || 0),
      payoutsCompleted: Math.max(0, Number(payoutsCompleted) || 0),
    };

    setIsSaving(true);
    try {
      await saveSiteStatsSummary(payload);
      setUpdatedAt(new Date().toISOString());
      showToast({
        variant: 'success',
        title: 'Homepage stats published',
        description: 'The public Homepage stats strip now displays these live figures.',
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Save failed',
        description:
          err instanceof Error ? err.message : 'Unable to save stats/summary.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-5">
      {error && (
        <ErrorState
          compact
          title="Unable to load site stats"
          message={error}
          onRetry={() => void loadStats()}
        />
      )}

      <Card padding="lg">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-950">
              Homepage statistics (stats/summary)
            </h2>
            <p className="mt-1 text-sm text-slate-600 leading-relaxed">
              Publish verified platform figures to the public Homepage stats strip.
              Until saved, the Homepage displays “—” rather than placeholder numbers.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            isLoading={isComputing}
            leftIcon={<Calculator className="h-4 w-4 text-brand-700" />}
            onClick={() => void handleAutoCompute()}
          >
            Auto-compute from data
          </Button>
        </div>

        {loading ? (
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Skeleton variant="block" className="h-16" />
            <Skeleton variant="block" className="h-16" />
            <Skeleton variant="block" className="h-16" />
            <Skeleton variant="block" className="h-16" />
          </div>
        ) : (
          <form onSubmit={(e) => void handleSave(e)} className="mt-5 space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                id="stat-active-groups"
                label="Active Groups"
                hint="Count of open and running chit groups"
                required
              >
                <input
                  id="stat-active-groups"
                  type="number"
                  min={0}
                  step={1}
                  required
                  value={activeGroups}
                  onChange={(e) => setActiveGroups(e.target.value)}
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                  placeholder="0"
                />
              </FormField>

              <FormField
                id="stat-total-saved"
                label="Total Saved (₹)"
                hint="Cumulative rupees recorded in installments"
                required
              >
                <input
                  id="stat-total-saved"
                  type="number"
                  min={0}
                  step={1}
                  required
                  value={totalSaved}
                  onChange={(e) => setTotalSaved(e.target.value)}
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                  placeholder="0"
                />
              </FormField>

              <FormField
                id="stat-members"
                label="Members"
                hint="Active registered platform accounts"
                required
              >
                <input
                  id="stat-members"
                  type="number"
                  min={0}
                  step={1}
                  required
                  value={members}
                  onChange={(e) => setMembers(e.target.value)}
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                  placeholder="0"
                />
              </FormField>

              <FormField
                id="stat-payouts"
                label="Payouts Completed"
                hint="Count of paid prize disbursements"
                required
              >
                <input
                  id="stat-payouts"
                  type="number"
                  min={0}
                  step={1}
                  required
                  value={payoutsCompleted}
                  onChange={(e) => setPayoutsCompleted(e.target.value)}
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                  placeholder="0"
                />
              </FormField>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                {updatedAt
                  ? `Last published: ${formatDateTime(updatedAt)}`
                  : 'Not published yet'}
              </p>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                isLoading={isSaving}
                leftIcon={<Save className="h-4 w-4" />}
              >
                Save site stats
              </Button>
            </div>
          </form>
        )}
      </Card>
    </div>
  );
}
