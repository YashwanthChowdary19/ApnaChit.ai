import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';
import { Button } from './Button';
import { Modal } from './Modal';

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  isLoading?: boolean;
}

/**
 * Confirmation dialog built on Modal for destructive or role-changing actions.
 */
export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  cancelLabel,
  destructive = false,
  isLoading = false,
}: ConfirmDialogProps) {
  const { t } = useTranslation('common');

  return (
    <Modal
      isOpen={isOpen}
      onClose={isLoading ? () => {} : onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button
            variant="secondary"
            size="sm"
            onClick={onClose}
            disabled={isLoading}
          >
            {cancelLabel ?? t('actions.cancel')}
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={onConfirm}
            isLoading={isLoading}
            className={
              destructive
                ? '!bg-danger !text-primary-contrast !border-danger hover:opacity-90 focus-visible:ring-danger'
                : ''
            }
          >
            {confirmLabel ?? t('actions.confirm')}
          </Button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        {destructive && (
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-danger-soft text-danger-text border border-danger-border"
            aria-hidden="true"
          >
            <AlertTriangle className="h-4 w-4" />
          </div>
        )}
        <p className="text-sm text-text-muted leading-relaxed">{description}</p>
      </div>
    </Modal>
  );
}
