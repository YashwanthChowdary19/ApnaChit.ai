import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, query, Timestamp, where } from 'firebase/firestore';
import {
  DEFAULT_KB_SETTINGS,
  type KbMetaState,
  type KbQueryLog,
  type KbSettings,
  type KnowledgeDocument,
  type RagAnswerType,
} from '../types/rag';
import { db } from '../lib/firebase';
import { normalizeKbSettings } from '../lib/kbCache';
import { normalizeKnowledgeDocument } from '../lib/knowledgeBaseApi';

function toIso(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'string' && value.trim()) return value;
  return new Date().toISOString();
}

export interface UseKnowledgeBaseResult {
  documents: KnowledgeDocument[];
  meta: KbMetaState;
  settings: KbSettings;
  gapLogs: KbQueryLog[];
  isLoadingDocs: boolean;
  isLoadingMeta: boolean;
  isLoadingGaps: boolean;
  error: string | null;
}

/**
 * Admin-only real-time subscription to knowledgeDocuments, kbMeta/state, kbSettings/config,
 * and knowledge gap query logs (answerType === "no_kb_match").
 */
export function useKnowledgeBase(): UseKnowledgeBaseResult {
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [meta, setMeta] = useState<KbMetaState>({
    version: 0,
    totalDocs: 0,
    totalChunks: 0,
    updatedAt: null,
  });
  const [settings, setSettings] = useState<KbSettings>({ ...DEFAULT_KB_SETTINGS });
  const [gapLogs, setGapLogs] = useState<KbQueryLog[]>([]);
  const [isLoadingDocs, setIsLoadingDocs] = useState(true);
  const [isLoadingMeta, setIsLoadingMeta] = useState(true);
  const [isLoadingGaps, setIsLoadingGaps] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsubDocs = onSnapshot(
      collection(db, 'knowledgeDocuments'),
      (snap) => {
        const list = snap.docs
          .map((d) => normalizeKnowledgeDocument(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
        setDocuments(list);
        setIsLoadingDocs(false);
      },
      (err) => {
        console.error('[ApnaChit KB] Failed to subscribe to knowledgeDocuments:', err);
        setError(err.message);
        setIsLoadingDocs(false);
      }
    );

    const unsubMeta = onSnapshot(
      doc(db, 'kbMeta', 'state'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setMeta({
            version: typeof data.version === 'number' ? data.version : 0,
            totalDocs: typeof data.totalDocs === 'number' ? data.totalDocs : 0,
            totalChunks: typeof data.totalChunks === 'number' ? data.totalChunks : 0,
            updatedAt: data.updatedAt ? toIso(data.updatedAt) : null,
          });
        } else {
          setMeta({ version: 0, totalDocs: 0, totalChunks: 0, updatedAt: null });
        }
        setIsLoadingMeta(false);
      },
      (err) => {
        console.error('[ApnaChit KB] Failed to subscribe to kbMeta/state:', err);
        setIsLoadingMeta(false);
      }
    );

    const unsubSettings = onSnapshot(
      doc(db, 'kbSettings', 'config'),
      (snap) => {
        if (snap.exists()) {
          setSettings(normalizeKbSettings(snap.data() as Record<string, unknown>));
        } else {
          setSettings({ ...DEFAULT_KB_SETTINGS });
        }
      },
      (err) => {
        console.error('[ApnaChit KB] Failed to subscribe to kbSettings/config:', err);
      }
    );

    const gapsQuery = query(
      collection(db, 'kbQueryLogs'),
      where('answerType', '==', 'no_kb_match')
    );
    const unsubGaps = onSnapshot(
      gapsQuery,
      (snap) => {
        const list: KbQueryLog[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              question: typeof data.question === 'string' ? data.question : '',
              answerType: (typeof data.answerType === 'string'
                ? data.answerType
                : 'no_kb_match') as RagAnswerType,
              topScore: typeof data.topScore === 'number' ? data.topScore : null,
              userId: typeof data.userId === 'string' ? data.userId : null,
              resolved: Boolean(data.resolved),
              createdAt: toIso(data.createdAt),
            };
          })
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setGapLogs(list);
        setIsLoadingGaps(false);
      },
      (err) => {
        console.error('[ApnaChit KB] Failed to subscribe to kbQueryLogs:', err);
        setIsLoadingGaps(false);
      }
    );

    return () => {
      unsubDocs();
      unsubMeta();
      unsubSettings();
      unsubGaps();
    };
  }, []);

  return {
    documents,
    meta,
    settings,
    gapLogs,
    isLoadingDocs,
    isLoadingMeta,
    isLoadingGaps,
    error,
  };
}
