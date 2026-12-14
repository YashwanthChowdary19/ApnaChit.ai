import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { CheckCircle2, Play, Sparkles, XCircle } from 'lucide-react';
import { formatNumber } from '../lib/format';
import { loadKbIndex } from '../lib/kbCache';
import { getLanguageConfig } from '../lib/languages';
import { retrieveFromIndex, streamGroundedAnswer, understandQuery } from '../lib/rag';
import type { KbSettings, RagIntent, RetrievedChunk } from '../types/rag';
import { Button } from './Button';
import { Card } from './Card';
import { ErrorState } from './ErrorState';

export interface RetrievalPlaygroundProps {
  settings: KbSettings;
}

interface TestRunState {
  intent: RagIntent;
  standaloneQuestion: string;
  topCandidates: RetrievedChunk[];
  matches: RetrievedChunk[];
  topScore: number | null;
  answerPreview: string;
  previewType: 'answered' | 'off_topic' | 'no_kb_match' | 'greeting';
}

/**
 * Admin Retrieval Playground tab: lets admins test any question against the live KB index,
 * inspect detected intent, standalone rewritten query, chunk similarity scores vs minScore,
 * and preview the grounded assistant reply.
 */
export function RetrievalPlayground({ settings }: RetrievalPlaygroundProps) {
  const { t, i18n } = useTranslation(['dashboard', 'assistant', 'common']);
  const [question, setQuestion] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TestRunState | null>(null);

  const handleTest = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || isRunning) return;

    setIsRunning(true);
    setError(null);
    setResult(null);

    try {
      const index = await loadKbIndex({ forceRefresh: true });
      const understood = await understandQuery({
        question: trimmed,
        history: [],
      });

      if (understood.intent === 'off_topic') {
        setResult({
          intent: 'off_topic',
          standaloneQuestion: understood.standaloneQuestion,
          topCandidates: [],
          matches: [],
          topScore: null,
          answerPreview: t('assistant:offTopic'),
          previewType: 'off_topic',
        });
        return;
      }

      if (understood.intent === 'greeting') {
        setResult({
          intent: 'greeting',
          standaloneQuestion: understood.standaloneQuestion,
          topCandidates: [],
          matches: [],
          topScore: null,
          answerPreview: t('assistant:greetingReply'),
          previewType: 'greeting',
        });
        return;
      }

      const retrieval = await retrieveFromIndex({
        standaloneQuestion: understood.standaloneQuestion,
        chunks: index.chunks,
        settings,
      });

      if (retrieval.matches.length === 0) {
        setResult({
          intent: 'chit_fund',
          standaloneQuestion: understood.standaloneQuestion,
          topCandidates: retrieval.topCandidates,
          matches: [],
          topScore: retrieval.topScore,
          answerPreview: t('assistant:noKbMatch'),
          previewType: 'no_kb_match',
        });
        return;
      }

      const initialResult: TestRunState = {
        intent: 'chit_fund',
        standaloneQuestion: understood.standaloneQuestion,
        topCandidates: retrieval.topCandidates,
        matches: retrieval.matches,
        topScore: retrieval.topScore,
        answerPreview: '',
        previewType: 'answered',
      };
      setResult(initialResult);

      const languageName = getLanguageConfig(i18n.language).englishName;
      const streamed = await streamGroundedAnswer({
        history: [{ role: 'user', content: trimmed }],
        originalQuestion: trimmed,
        matches: retrieval.matches,
        languageName,
        onChunk: (accumulated) => {
          setResult((prev) => (prev ? { ...prev, answerPreview: accumulated } : prev));
        },
      });

      setResult((prev) => (prev ? { ...prev, answerPreview: streamed.text } : prev));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Test retrieval failed.');
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="space-y-5">
      <Card padding="md">
        <form onSubmit={(e) => void handleTest(e)} className="space-y-3">
          <label
            htmlFor="kb-test-question"
            className="block text-sm font-medium text-text"
          >
            {t('dashboard:admin.knowledgeBase.playground.inputLabel')}
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              id="kb-test-question"
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={t('dashboard:admin.knowledgeBase.playground.inputPlaceholder')}
              className="flex-1 rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-text placeholder:text-text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
            />
            <Button
              type="submit"
              variant="primary"
              isLoading={isRunning}
              disabled={!question.trim()}
              leftIcon={<Play className="h-4 w-4" />}
            >
              {t('dashboard:admin.knowledgeBase.playground.runButton')}
            </Button>
          </div>
          <p className="text-xs text-text-muted font-mono tabular-nums">
            {t('dashboard:admin.knowledgeBase.playground.activeThresholds', {
              topK: formatNumber(settings.topK),
              minScore: settings.minScore.toFixed(2),
              maxPerDoc: formatNumber(settings.maxChunksPerDoc),
            })}
          </p>
        </form>
      </Card>

      {error && (
        <ErrorState
          title={t('dashboard:admin.knowledgeBase.playground.errorTitle')}
          message={error}
        />
      )}

      {result && (
        <div className="space-y-4">
          {/* Intent & rewritten query summary */}
          <Card padding="md">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <p className="text-xs font-medium text-text-muted">
                  {t('dashboard:admin.knowledgeBase.playground.detectedIntent')}
                </p>
                <p className="mt-1 inline-flex items-center rounded-lg border border-primary-soft-border bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary font-mono">
                  {result.intent}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-text-muted">
                  {t('dashboard:admin.knowledgeBase.playground.rewrittenQuery')}
                </p>
                <p className="mt-1 text-sm text-text">{result.standaloneQuestion}</p>
              </div>
            </div>
          </Card>

          {/* Answer preview */}
          <Card padding="md">
            <div className="flex items-center gap-2 mb-3">
              <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
              <h3 className="font-display text-sm font-semibold text-text">
                {t('dashboard:admin.knowledgeBase.playground.answerPreview')}
              </h3>
            </div>
            <div className="rounded-xl border border-border bg-surface-subtle p-4 text-sm text-text leading-relaxed">
              {result.answerPreview ? (
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {result.answerPreview}
                </ReactMarkdown>
              ) : (
                <span className="text-text-muted">
                  {t('dashboard:admin.knowledgeBase.playground.generatingPreview')}
                </span>
              )}
            </div>
          </Card>

          {/* Retrieved candidate chunks */}
          {result.intent === 'chit_fund' && (
            <Card padding="md" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-semibold text-text">
                  {t('dashboard:admin.knowledgeBase.playground.retrievedChunksHeading', {
                    passed: formatNumber(result.matches.length),
                    total: formatNumber(result.topCandidates.length),
                  })}
                </h3>
              </div>

              {result.topCandidates.length === 0 ? (
                <p className="text-sm text-text-muted py-4 text-center">
                  {t('dashboard:admin.knowledgeBase.playground.noChunksInKb')}
                </p>
              ) : (
                <div className="space-y-3">
                  {result.topCandidates.map((item, idx) => (
                    <div
                      key={`${item.chunk.id}-${idx}`}
                      className="rounded-xl border border-border bg-surface-subtle p-3.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-xs font-semibold text-primary">
                            #{idx + 1}
                          </span>
                          <span className="text-sm font-semibold text-text truncate">
                            {item.chunk.docTitle}
                          </span>
                          <span className="rounded-md border border-border bg-surface px-1.5 py-0.5 text-[11px] text-text-muted">
                            {t(`dashboard:admin.knowledgeBase.categories.${item.chunk.category}`)}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono tabular-nums text-xs font-semibold text-text">
                            {item.score.toFixed(3)}
                          </span>
                          {item.passedThreshold ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-success-border bg-success-soft px-2 py-0.5 text-xs font-medium text-success-text">
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              {t('dashboard:admin.knowledgeBase.playground.passBadge')}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-md border border-danger-border bg-danger-soft px-2 py-0.5 text-xs font-medium text-danger-text">
                              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              {t('dashboard:admin.knowledgeBase.playground.failBadge')}
                            </span>
                          )}
                        </div>
                      </div>

                      <p className="text-xs text-text-muted leading-relaxed whitespace-pre-wrap line-clamp-5">
                        {item.chunk.text}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
