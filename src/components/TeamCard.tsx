import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { useStorageImage } from '../hooks/useStorageImage';
import { isValidOptionalHttpsUrl } from '../lib/siteContent';
import { Card } from './Card';

export interface TeamCardProps {
  name: string;
  role: string;
  bio: string;
  photoPath: string;
  linkedinUrl: string;
  linkedinLabel: string;
  photoAltText: string;
}

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

/**
 * Team member profile card with resolved Firebase Storage photo or accessible initials avatar,
 * role, bio, and optional LinkedIn external link.
 */
export function TeamCard({
  name,
  role,
  bio,
  photoPath,
  linkedinUrl,
  linkedinLabel,
  photoAltText,
}: TeamCardProps) {
  const { url: photoUrl } = useStorageImage(photoPath);
  const [imgFailed, setImgFailed] = useState(false);

  const showPhoto = Boolean(photoUrl) && !imgFailed;
  const safeLinkedIn =
    linkedinUrl.trim().length > 0 && isValidOptionalHttpsUrl(linkedinUrl)
      ? linkedinUrl.trim()
      : '';

  return (
    <Card padding="lg" interactive className="h-full flex flex-col">
      <div className="flex items-center gap-4">
        {showPhoto && photoUrl ? (
          <img
            src={photoUrl}
            alt={photoAltText}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-16 w-16 shrink-0 rounded-full object-cover border border-border bg-surface-muted"
          />
        ) : (
          <div
            aria-hidden="true"
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border border-primary-soft-border bg-primary-soft font-display text-lg font-bold tracking-tight text-primary"
          >
            {getInitials(name)}
          </div>
        )}

        <div className="min-w-0 flex-1 text-start">
          <h3
            dir="auto"
            className="font-display text-lg font-semibold tracking-tight text-text truncate"
          >
            {name}
          </h3>
          {role && (
            <p dir="auto" className="mt-0.5 text-sm font-medium text-primary">
              {role}
            </p>
          )}
        </div>
      </div>

      {bio && (
        <p
          dir="auto"
          className="mt-4 flex-1 text-sm sm:text-[15px] text-text-muted leading-relaxed text-start"
        >
          {bio}
        </p>
      )}

      {safeLinkedIn && (
        <div className="mt-5 pt-4 border-t border-border">
          <a
            href={safeLinkedIn}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:text-primary-hover underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring rounded-sm"
          >
            <span>{linkedinLabel}</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0 rtl:scale-x-[-1]" aria-hidden="true" />
          </a>
        </div>
      )}
    </Card>
  );
}
