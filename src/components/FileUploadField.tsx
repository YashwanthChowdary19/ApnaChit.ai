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
        <label htmlFor={inputId} className="block text-sm font-medium text-slate-800">
          {label}
          {required && <span className="ml-0.5 text-red-600" aria-hidden="true">*</span>}
        </label>
        {reuploadRequested && (
          <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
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
            'flex items-center justify-between gap-3 rounded-xl border bg-white p-3.5',
            combinedError ? 'border-red-300' : 'border-accent-200 bg-accent-50/30',
          ].join(' ')}
        >
          <div className="flex items-center gap-3 min-w-0">
            {kind === 'image' ? (
              <img
                src={value.dataUrl}
                alt="Uploaded photo preview"
                className="h-12 w-12 rounded-lg border border-slate-200 object-cover shrink-0"
              />
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent-50 text-accent-700 border border-accent-200">
                <FileText className="h-5 w-5" aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900 truncate">{value.fileName}</p>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                {formatBytes(value.sizeBytes)} · Ready to submit
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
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
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : alreadyUploaded && !reuploadRequested ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="h-5 w-5 text-accent-600 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-800">Previously uploaded on file</p>
              <p className="text-xs text-slate-500">Upload a new file only if you need to replace it.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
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
            'flex w-full items-center justify-between gap-3 rounded-xl border border-dashed px-4 py-3.5 text-left transition-colors cursor-pointer',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700',
            reuploadRequested
              ? 'border-amber-400 bg-amber-50/40 hover:bg-amber-50'
              : combinedError
                ? 'border-red-300 bg-red-50/30 hover:bg-red-50/60'
                : 'border-slate-300 bg-white hover:border-brand-400 hover:bg-brand-50/30',
          ].join(' ')}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
              {kind === 'image' ? (
                <ImageIcon className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Upload className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900">
                {processing
                  ? 'Validating file…'
                  : kind === 'pdf'
                    ? 'Choose PDF document'
                    : 'Choose JPG or PNG photo'}
              </p>
              <p className="text-xs text-slate-500">{hint}</p>
            </div>
          </div>
          <span className="shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700">
            Browse
          </span>
        </button>
      )}

      {combinedError ? (
        <p role="alert" className="text-xs text-red-700">
          {combinedError}
        </p>
      ) : (
        !value && !alreadyUploaded && <p className="sr-only">{hint}</p>
      )}
    </div>
  );
}
