import type { SVGProps } from 'react';

export interface BrandMarkProps extends SVGProps<SVGSVGElement> {
  /** Pixel width and height of the emblem. Defaults to 28. */
  size?: number;
}

/**
 * Geometric ApnaChit emblem representing a rotating savings circle with a central ledger point.
 */
export function BrandMark({ size = 28, className = '', ...props }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <rect width="32" height="32" rx="8" fill="#0B3B8C" />
      <path
        d="M16 7C20.9706 7 25 11.0294 25 16C25 19.3547 23.1642 22.2804 20.4441 23.8295"
        stroke="#FFFFFF"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M16 25C11.0294 25 7 20.9706 7 16C7 12.6453 8.83584 9.71962 11.5559 8.17047"
        stroke="#34D399"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="16" cy="16" r="3" fill="#FFFFFF" />
    </svg>
  );
}
