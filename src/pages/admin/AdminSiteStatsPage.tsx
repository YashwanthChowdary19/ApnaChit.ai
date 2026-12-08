import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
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
import { formatDateTime, useFormatSettings } from '../../lib/format';

export function AdminSiteStatsPage() {
  const { t } = useTranslation(['dashboard', 'home', 'common', 'errors']);
  useFormatSettings();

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
      setError(err instanceof Error ? err.message : t('errors:genericTitle'));
    } finally {
      setLoading(false);
    }
  }, [t]);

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
        title: t('dashboard:admin.stats.autoCompute'),
        description: t('dashboard:admin.stats.saveStats'),
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: t('errors:genericTitle'),
        description: err instanceof Error ? err.message : t('errors:genericTitle'),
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
        title: t('dashboard:admin.stats.saveStats'),
        description: t('dashboard:admin.stats.subtitle'),
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: t('dashboard:member.profile.updateFailed'),
        description: err instanceof Error ? err.message : t('errors:genericTitle'),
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
          title={t('errors:genericTitle')}
          message={error}
          onRetry={() => void loadStats()}
        />
      )}

      <Card padding="lg">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-950">
              {t('dashboard:admin.stats.heading')}
            </h2>
            <p className="mt-1 text-sm text-slate-600 leading-relaxed">
              {t('dashboard:admin.stats.subtitle')}
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            isLoading={isComputing}
            leftIcon={<Calculator className="h-4 w-4 text-brand-700" />}
            onClick={() => void handleAutoCompute()}
          >
            {t('dashboard:admin.stats.autoCompute')}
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
                label={t('home:stats.activeGroups')}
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
                label={t('home:stats.totalSaved')}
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
                label={t('home:stats.members')}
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
                label={t('home:stats.payoutsCompleted')}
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
                  ? t('dashboard:sheets.lastSynced', {
                      date: formatDateTime(updatedAt),
                    })
                  : t('common:notAvailable')}
              </p>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                isLoading={isSaving}
                leftIcon={<Save className="h-4 w-4" />}
              >
                {t('dashboard:admin.stats.saveStats')}
              </Button>
            </div>
          </form>
        )}
      </Card>
    </div>
  );
}
