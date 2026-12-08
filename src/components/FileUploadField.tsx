import { useId, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import { prepareKycProofFile, type PreparedProofFile } from '../lib/kycValidation';

export interface FileUploadFieldProps {
  label: string;
  hint: string;
  kind: 'pdf' | 'image';
  required?: boolean;
  /** Newly selected / prepared file in current session */
  value: PreparedProofFile | null;
  /** Whether a previous submission already stored this document in Firestore */
  alreadyUploaded?: boolean;
  /** Whether admin explicitly asked for this document to be re-uploaded */
  reuploadRequested?: boolean;
  error?: string;
  onChange: (file: PreparedProofFile | null) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${Math.round(bytes / 1024)} KB`;
}

export function FileUploadField({
  label,
  hint,
  kind,
  required = true,
  value,
  alreadyUploaded = false,
  reuploadRequested = false,
  error,
  onChange,
}: FileUploadFieldProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [processing, setProcessing] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const accept = kind === 'pdf' ? 'application/pdf,.pdf' : 'image/jpeg,image/png,.jpg,.jpeg,.png';
  const combinedError = localError || error;

  const handleFileChange = async (fileList: FileList | null) => {
    const file = fileList?.[0];
    if (!file) return;
    setLocalError(null);
    setProcessing(true);
    try {
      const prepared = await prepareKycProofFile(file, kind);
      onChange(prepared);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to process selected file.');
      onChange(null);
    } finally {
      setProcessing(false);
      if (inputRef.current) {
        inputRef.current.value = '';
      }
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={inputId} className="block text-sm font-medium text-text">
          {label}
          {required && <span className="ms-0.5 text-danger-text" aria-hidden="true">*</span>}
        </label>
        {reuploadRequested && (
          <span className="inline-flex items-center gap-1 rounded-md border border-warning-border bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning-text">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Re-upload requested</span>
          </span>
        )}
      </div>

      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={accept}
        onChange={(e) => void handleFileChange(e.target.files)}
        className="sr-only"
      />

      {value ? (
        <div
          className={[
            'flex items-center justify-between gap-3 rounded-xl border p-3.5',
            combinedError
              ? 'border-danger-border bg-danger-soft'
              : 'border-success-border bg-success-soft',
          ].join(' ')}
        >
          <div className="flex items-center gap-3 min-w-0">
            {kind === 'image' ? (
              <img
                src={value.dataUrl}
                alt="Uploaded photo preview"
                className="h-12 w-12 rounded-lg border border-border object-cover shrink-0"
              />
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface text-success-text border border-success-border">
                <FileText className="h-5 w-5" aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm font-medium text-text truncate">{value.fileName}</p>
              <p className="text-xs text-text-muted font-mono tabular-nums">
                {formatBytes(value.sizeBytes)} · Ready to submit
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-text hover:bg-surface-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Replace</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setLocalError(null);
                onChange(null);
              }}
              aria-label={`Remove ${label}`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface hover:text-text cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : alreadyUploaded && !reuploadRequested ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-muted p-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="h-5 w-5 text-success-text shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-text">Previously uploaded on file</p>
              <p className="text-xs text-text-muted">Upload a new file only if you need to replace it.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-text hover:bg-surface-muted shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Replace file</span>
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={processing}
          className={[
            'flex w-full items-center justify-between gap-3 rounded-xl border border-dashed px-4 py-3.5 text-start transition-colors cursor-pointer',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring',
            reuploadRequested
              ? 'border-warning-border bg-warning-soft hover:opacity-95'
              : combinedError
                ? 'border-danger-border bg-danger-soft hover:opacity-95'
                : 'border-border-strong bg-surface hover:border-primary hover:bg-primary-soft',
          ].join(' ')}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-text-muted">
              {kind === 'image' ? (
                <ImageIcon className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Upload className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-text">
                {processing
                  ? 'Validating file…'
                  : kind === 'pdf'
                    ? 'Choose PDF document'
                    : 'Choose JPG or PNG photo'}
              </p>
              <p className="text-xs text-text-muted">{hint}</p>
            </div>
          </div>
          <span className="shrink-0 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-text">
            Browse
          </span>
        </button>
      )}

      {combinedError ? (
        <p role="alert" className="text-xs text-danger-text">
          {combinedError}
        </p>
      ) : (
        !value && !alreadyUploaded && <p className="sr-only">{hint}</p>
      )}
    </div>
  );
}
