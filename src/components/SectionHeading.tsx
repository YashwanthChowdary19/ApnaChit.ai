export interface SectionHeadingProps {
  /** Optional concise lead-in label rendered as unboxed text. */
  eyebrow?: string;
  /** Section title. */
  title: string;
  /** Optional supporting sentence. */
  subtitle?: string;
  /** Alignment preset. */
  align?: 'left' | 'center';
  /** Optional heading ID for aria-labelledby landmarks. */
  id?: string;
  className?: string;
}

/**
 * Consistent editorial section heading with balanced headline wrapping.
 */
export function SectionHeading({
  eyebrow,
  title,
  subtitle,
  align = 'left',
  id,
  className = '',
}: SectionHeadingProps) {
  const isCentered = align === 'center';

  return (
    <div
      className={[
        isCentered ? 'mx-auto text-center max-w-2xl' : 'max-w-2xl',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {eyebrow && (
        <p className="text-sm font-semibold text-primary mb-2.5 tracking-tight">
          {eyebrow}
        </p>
      )}
      <h2
        id={id}
        className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-text leading-tight"
      >
        {title}
      </h2>
      {subtitle && (
        <p className="mt-3 text-base text-text-muted leading-relaxed">
          {subtitle}
        </p>
      )}
    </div>
  );
}
