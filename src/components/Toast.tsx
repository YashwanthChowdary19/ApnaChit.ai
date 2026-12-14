import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastVariant = 'success' | 'error' | 'info' | 'warning';

export interface ToastInput {
  title: string;
  description?: string;
  details?: string;
  variant?: ToastVariant;
  durationMs?: number;
}

interface ToastItem extends Required<Pick<ToastInput, 'title' | 'variant'>> {
  id: string;
  description?: string;
  details?: string;
  durationMs: number;
}

interface ToastContextValue {
  showToast: (toast: ToastInput) => void;
  dismissToast: (id: string) => void;
}

interface ParsedToastDescription {
  message?: string;
  details?: string;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const VARIANT_CONFIG: Record<
  ToastVariant,
  { icon: typeof CheckCircle2; container: string; iconColor: string }
> = {
  success: {
    icon: CheckCircle2,
    container: 'border-success-border bg-surface-raised text-text',
    iconColor: 'text-success-text',
  },
  error: {
    icon: AlertCircle,
    container: 'border-danger-border bg-surface-raised text-text',
    iconColor: 'text-danger-text',
  },
  info: {
    icon: Info,
    container: 'border-info-border bg-surface-raised text-text',
    iconColor: 'text-info-text',
  },
  warning: {
    icon: AlertTriangle,
    container: 'border-warning-border bg-surface-raised text-text',
    iconColor: 'text-warning-text',
  },
};

function toReadableErrorMessage(
  rawErrorText: string,
  operationType?: string,
  path?: string | null
): string {
  const normalized = rawErrorText.toLowerCase();

  if (
    normalized.includes('missing or insufficient permissions') ||
    normalized.includes('permission-denied') ||
    normalized.includes('permission_denied')
  ) {
    if (path) {
      return `Permission denied while trying to ${operationType || 'access'} ${path}.`;
    }
    return 'You do not have permission to perform this action.';
  }
  if (
    normalized.includes('unauthenticated') ||
    normalized.includes('auth/') ||
    normalized.includes('requires recent login')
  ) {
    return 'Your session has expired or you are not signed in. Please sign in again.';
  }
  if (
    normalized.includes('unavailable') ||
    normalized.includes('client is offline') ||
    normalized.includes('network')
  ) {
    return 'Unable to reach the server right now. Check your connection and try again.';
  }
  if (
    normalized.includes('not-found') ||
    normalized.includes('no document to update')
  ) {
    return 'The requested record could not be found.';
  }
  if (normalized.includes('already-exists')) {
    return 'This record already exists.';
  }
  if (normalized.includes('failed-precondition')) {
    return 'This action cannot be completed right now due to a missing prerequisite.';
  }
  if (
    normalized.includes('resource-exhausted') ||
    normalized.includes('quota')
  ) {
    return 'Too many requests. Please wait a moment and try again.';
  }
  if (
    normalized.includes('deadline-exceeded') ||
    normalized.includes('timed out')
  ) {
    return 'The request timed out. Please try again.';
  }

  const cleaned = rawErrorText
    .replace(/^FirebaseError:\s*/i, '')
    .replace(/\s*\([a-z0-9/_-]+\)\.?$/i, '')
    .trim();

  if (cleaned && cleaned.length <= 180 && !cleaned.startsWith('{')) {
    return cleaned;
  }

  return 'Something went wrong while completing your request.';
}

function parseToastDescription(
  description: string | undefined,
  variant: ToastVariant
): ParsedToastDescription {
  if (!description) {
    return {};
  }

  const trimmed = description.trim();
  if (!trimmed) {
    return {};
  }

  // Detect JSON error payloads (e.g. FirestoreErrorInfo from handleFirestoreError)
  const jsonStart = trimmed.indexOf('{');
  const jsonEnd = trimmed.lastIndexOf('}');
  if (jsonStart !== -1 && jsonEnd > jsonStart) {
    const candidate = trimmed.slice(jsonStart, jsonEnd + 1);
    try {
      const parsed = JSON.parse(candidate) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const rawError =
          typeof parsed.error === 'string'
            ? parsed.error
            : typeof parsed.message === 'string'
              ? parsed.message
              : typeof parsed.error === 'object' &&
                  parsed.error !== null &&
                  typeof (parsed.error as { message?: unknown }).message === 'string'
                ? (parsed.error as { message: string }).message
                : '';
        const operationType =
          typeof parsed.operationType === 'string'
            ? parsed.operationType
            : undefined;
        const path = typeof parsed.path === 'string' ? parsed.path : null;

        return {
          message: toReadableErrorMessage(
            rawError || trimmed,
            operationType,
            path
          ),
          details: JSON.stringify(parsed, null, 2),
        };
      }
    } catch {
      // Not valid JSON; continue to plain-text handling
    }
  }

  if (
    variant === 'error' &&
    (/FirebaseError:/i.test(trimmed) ||
      /Missing or insufficient permissions/i.test(trimmed) ||
      /\([a-z-]+\/[a-z-]+\)/i.test(trimmed))
  ) {
    return {
      message: toReadableErrorMessage(trimmed),
      details: trimmed,
    };
  }

  return { message: description };
}

function ToastCard({
  toast,
  onDismiss,
}: {
  toast: ToastItem;
  onDismiss: (id: string) => void;
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const config = VARIANT_CONFIG[toast.variant];
  const Icon = config.icon;
  const parsed = useMemo(
    () => parseToastDescription(toast.description, toast.variant),
    [toast.description, toast.variant]
  );
  const resolvedDetails = toast.details ?? parsed.details;

  useEffect(() => {
    if (toast.durationMs <= 0 || detailsOpen) {
      return;
    }
    const effectiveDuration = resolvedDetails
      ? Math.max(toast.durationMs, 8000)
      : toast.durationMs;
    const timer = window.setTimeout(() => {
      onDismiss(toast.id);
    }, effectiveDuration);
    return () => window.clearTimeout(timer);
  }, [toast.id, toast.durationMs, resolvedDetails, detailsOpen, onDismiss]);

  return (
    <div
      role={toast.variant === 'error' ? 'alert' : 'status'}
      className={[
        'pointer-events-auto flex items-start gap-3 rounded-2xl border p-4 shadow-card-hover transition-all duration-150',
        config.container,
      ].join(' ')}
    >
      <Icon
        className={`mt-0.5 h-4 w-4 shrink-0 ${config.iconColor}`}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-text">{toast.title}</p>
        {parsed.message && (
          <p className="mt-0.5 text-xs text-text-muted leading-relaxed">
            {parsed.message}
          </p>
        )}
        {resolvedDetails && (
          <details
            className="mt-1.5"
            onToggle={(event) => {
              setDetailsOpen(event.currentTarget.open);
            }}
          >
            <summary className="cursor-pointer select-none text-[11px] font-medium text-text-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring rounded">
              Details
            </summary>
            <pre className="mt-1.5 max-h-36 overflow-auto rounded-lg border border-border bg-surface-muted p-2 text-[10px] leading-relaxed text-text whitespace-pre-wrap break-all font-mono">
              {resolvedDetails}
            </pre>
          </details>
        )}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="Dismiss notification"
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring cursor-pointer"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    ({ title, description, details, variant = 'info', durationMs = 4500 }: ToastInput) => {
      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      setToasts((prev) => [
        ...prev.slice(-3),
        { id, title, description, details, variant, durationMs },
      ]);
    },
    []
  );

  const value = useMemo(
    () => ({ showToast, dismissToast }),
    [showToast, dismissToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed end-4 bottom-20 z-50 flex w-full max-w-sm flex-col gap-2.5 sm:end-6 md:bottom-6"
      >
        {toasts.map((toast) => (
          <ToastCard key={toast.id} toast={toast} onDismiss={dismissToast} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider.');
  }
  return ctx;
}
