import { useEffect, useState } from 'react';
import { CheckCircle2, Copy, ShieldCheck, XCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { verifyDrawCommitReveal } from '../../lib/draws';
import type { Draw, DrawVerificationResult } from '../../types/draws';
import { Button } from '../Button';
import { Modal } from '../Modal';

export interface VerifyDrawDialogProps {
  isOpen: boolean;
  onClose: () => void;
  draw: Draw | null;
}

/**
 * Browser-side cryptographic fairness verifier using Web Crypto API.
 * Independently checks SHA-256(revealedSeed) == commitHash, HMAC-SHA256 lottery winner,
 * and SHA-256 canonical resultHash.
 */
export function VerifyDrawDialog({ isOpen, onClose, draw }: VerifyDrawDialogProps) {
  const { t } = useTranslation('dashboard');
  const [result, setResult] = useState<DrawVerificationResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !draw) {
      setResult(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void verifyDrawCommitReveal(draw)
      .then((res) => {
        if (!cancelled) setResult(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, draw]);

  const handleCopy = (key: string, value: string) => {
    if (!value) return;
    void navigator.clipboard?.writeText(value).then(() => {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    });
  };

  if (!draw) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t('draws.verify.title', { month: draw.month })}
      size="lg"
      footer={
        <Button variant="secondary" size="sm" onClick={onClose}>
          {t('draws.actions.close')}
        </Button>
      }
    >
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-text-muted">
          {t('draws.verify.intro')}
        </p>

        {loading ? (
          <div className="rounded-xl border border-border bg-surface-muted p-4 text-sm text-text-muted">
            {t('draws.verify.checking')}
          </div>
        ) : result ? (
          <>
            {/* Overall verdict */}
            <div
              className={`flex items-start gap-3 rounded-xl border p-4 ${
                result.verified
                  ? 'border-success-border bg-success-soft text-success-text'
                  : 'border-danger-border bg-danger-soft text-danger-text'
              }`}
            >
              {result.verified ? (
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              ) : (
                <XCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              )}
              <div className="space-y-1">
                <p className="text-sm font-semibold">
                  {result.verified ? t('draws.verify.passed') : t('draws.verify.failed')}
                </p>
                <p className="text-xs leading-relaxed opacity-90">{result.explanation}</p>
              </div>
            </div>

            {/* Individual checks */}
            <div className="grid gap-2.5 sm:grid-cols-3">
              {[
                {
                  key: 'commit',
                  label: t('draws.verify.commitCheck'),
                  ok: result.commitMatches,
                },
                {
                  key: 'winner',
                  label: t('draws.verify.winnerCheck'),
                  ok: result.winnerMatches,
                },
                {
                  key: 'result',
                  label: t('draws.verify.resultHashCheck'),
                  ok: result.resultHashMatches,
                },
              ].map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between rounded-lg border border-border bg-surface-muted px-3 py-2 text-xs"
                >
                  <span className="font-medium text-text">{item.label}</span>
                  {item.ok ? (
                    <CheckCircle2 className="h-4 w-4 text-success-text" aria-hidden="true" />
                  ) : (
                    <XCircle className="h-4 w-4 text-danger-text" aria-hidden="true" />
                  )}
                </div>
              ))}
            </div>

            {/* Cryptographic proof values */}
            <div className="space-y-2.5 rounded-xl border border-border bg-surface-muted p-3.5 text-xs">
              {[
                { key: 'commit', label: t('draws.verify.commitHashLabel'), value: draw.commitHash },
                {
                  key: 'seed',
                  label: t('draws.verify.revealedSeedLabel'),
                  value: draw.revealedSeed || '—',
                },
                {
                  key: 'result',
                  label: t('draws.verify.resultHashLabel'),
                  value: draw.resultHash || '—',
                },
              ].map((row) => (
                <div key={row.key} className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-text-muted">{row.label}</span>
                    {row.value && row.value !== '—' && (
                      <button
                        type="button"
                        onClick={() => handleCopy(row.key, row.value)}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-primary-text hover:bg-primary-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        <span>
                          {copiedKey === row.key
                            ? t('draws.verify.copied')
                            : t('draws.verify.copy')}
                        </span>
                      </button>
                    )}
                  </div>
                  <code className="block break-all rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-[11px] text-text">
                    {row.value}
                  </code>
                </div>
              ))}
            </div>
          </>
        ) : null}
      </div>
    </Modal>
  );
}
