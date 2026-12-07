/**
 * Formatting helpers with Indian number grouping (en-IN) and accessible timestamps.
 */

const indianNumberFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0,
});

export function formatIndianNumber(value: number): string {
  return indianNumberFormatter.format(Math.round(value));
}

export function formatIndianCurrency(value: number): string {
  return `₹${formatIndianNumber(value)}`;
}

export function formatChatTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  return new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatSessionDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
  }).format(date);
}
