import { useState } from 'react';
import { Award, Building2, ExternalLink } from 'lucide-react';
import { useStorageImage } from '../hooks/useStorageImage';
import { isValidOptionalHttpsUrl } from '../lib/siteContent';
import { Card } from './Card';

export interface TrustBadgeProps {
  variant: 'certification' | 'partner';
  title: string;
  subtitle?: string;
  imagePath?: string;
  url?: string;
  imageAlt: string;
  visitLabel?: string;
}

/**
 * Reusable trust credential card for certifications and verified partner logos.
 */
export function TrustBadge({
  variant,
  title,
  subtitle,
  imagePath,
  url,
  imageAlt,
  visitLabel,
}: TrustBadgeProps) {
  const { url: resolvedImageUrl } = useStorageImage(imagePath);
  const [imgFailed, setImgFailed] = useState(false);

  const showImage = Boolean(resolvedImageUrl) && !imgFailed;
  const safeUrl =
    url && url.trim().length > 0 && isValidOptionalHttpsUrl(url) ? url.trim() : '';

  const FallbackIcon = variant === 'certification' ? Award : Building2;

  const content = (
    <div className="flex items-center gap-4">
      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-muted overflow-hidden p-1.5">
        {showImage && resolvedImageUrl ? (
          <img
            src={resolvedImageUrl}
            alt={imageAlt}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-contain"
          />
        ) : (
          <FallbackIcon className="h-6 w-6 text-primary" aria-hidden="true" />
        )}
      </div>

      <div className="min-w-0 flex-1 text-start">
        <h4
          dir="auto"
          className="font-display text-base font-semibold tracking-tight text-text leading-snug"
        >
          {title}
        </h4>
        {subtitle && (
          <p dir="auto" className="mt-0.5 text-sm text-text-muted leading-snug">
            {subtitle}
          </p>
        )}
        {safeUrl && visitLabel && (
          <span className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-primary">
            <span>{visitLabel}</span>
            <ExternalLink className="h-3 w-3 shrink-0 rtl:scale-x-[-1]" aria-hidden="true" />
          </span>
        )}
      </div>
    </div>
  );

  if (safeUrl) {
    return (
      <a
        href={safeUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="block h-full rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <Card padding="md" interactive className="h-full">
          {content}
        </Card>
      </a>
    );
  }

  return (
    <Card padding="md" className="h-full">
      {content}
    </Card>
  );
}
