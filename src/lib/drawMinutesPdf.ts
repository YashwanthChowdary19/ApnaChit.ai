import type { Draw, DrawMinutesRecord } from '../types/draws';
import type { Group } from '../types/dashboard';

function escapePdfText(input: string): string {
  return input
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function buildPdfBlob(lines: string[]): Blob {
  const contentLines: string[] = ['BT', '/F1 11 Tf', '50 760 Td', '16 TL'];
  lines.forEach((line, idx) => {
    const safe = escapePdfText(line);
    if (idx === 0) {
      contentLines.push(`/F1 15 Tf (${safe}) Tj /F1 11 Tf`);
    } else {
      contentLines.push(`T* (${safe}) Tj`);
    }
  });
  contentLines.push('ET');
  const stream = contentLines.join('\n');

  const encoder = new TextEncoder();
  const byteLen = (s: string) => encoder.encode(s).length;

  const objects: string[] = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj',
    `4 0 obj << /Length ${byteLen(stream)} >> stream\n${stream}\nendstream endobj`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(byteLen(pdf));
    pdf += `${obj}\n`;
  }
  const xrefPos = byteLen(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

  return new Blob([encoder.encode(pdf)], { type: 'application/pdf' });
}

/**
 * Downloads a clean, verifiable PDF of the official draw minutes directly in the browser.
 * Works both when Cloud Storage is enabled and when minutes are stored in Firestore.
 */
export function downloadDrawMinutesPdf(params: {
  draw: Draw;
  group?: Group | null;
  minutes?: DrawMinutesRecord | null;
}): void {
  const { draw, group, minutes } = params;
  const groupName = minutes?.groupName || draw.groupName || group?.name || 'Chit Group';
  const organizerName = minutes?.organizerName || group?.organizerName || 'Foreman';
  const conductedAt = minutes?.conductedAt || draw.settledAt || draw.updatedAt || '';
  const fmt = (n: number | null | undefined) =>
    typeof n === 'number' && Number.isFinite(n) ? `Rs. ${n.toLocaleString('en-IN')}` : '--';

  const lines = [
    `ApnaChit - Official Draw Minutes (Month ${draw.month})`,
    `Chit Group: ${groupName} (ID: ${draw.groupId})`,
    `Organizer / Foreman: ${organizerName}`,
    `Conducted At: ${conductedAt ? new Date(conductedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST' : '--'}`,
    `Draw Mode: ${draw.mode} | Method Used: ${draw.methodUsed || '--'}`,
    `Eligible Subscribers: ${minutes?.eligibleCount ?? draw.eligibleMemberIds.length}`,
    `Witnesses Present (${minutes?.witnessNames.length ?? draw.witnessIds.length}): ${
      minutes?.witnessNames.length ? minutes.witnessNames.join(', ') : draw.witnessIds.join(', ') || 'Recorded'
    }`,
    '----------------------------------------------------------------------',
    `Prized Subscriber: ${minutes?.winnerName || draw.winnerName || '--'}`,
    `Gross Chit Amount: ${fmt(minutes?.grossChitAmount ?? draw.grossChitAmount)}`,
    `Winning Discount: ${fmt(minutes?.winningDiscount ?? draw.winningDiscount)}`,
    `Foreman Commission: ${fmt(minutes?.foremanCommission ?? draw.foremanCommission)}`,
    `Distributable Discount: ${fmt(minutes?.distributableDiscount ?? draw.distributableDiscount)}`,
    `Share of Discount per Member: ${fmt(minutes?.shareOfDiscountPerMember ?? draw.shareOfDiscountPerMember)}`,
    `Ledger Remainder: ${fmt(minutes?.remainderRupees ?? draw.remainderRupees)}`,
    `Net Installment Payable per Member: ${fmt(minutes?.netPaymentPerMember ?? draw.netPaymentPerMember)}`,
    `Net Chit Amount (Disbursable Payout): ${fmt(minutes?.netChitAmount ?? draw.netChitAmount)}`,
    '----------------------------------------------------------------------',
    `Commit Hash (SHA-256): ${draw.commitHash || '--'}`,
    `Revealed Seed: ${draw.revealedSeed || '--'}`,
    `Result Hash (SHA-256): ${draw.resultHash || '--'}`,
    '----------------------------------------------------------------------',
    'Statutory Compliance Note (Chit Funds Act, 1982 - Section 17):',
    'The foreman must file signed copies of draw minutes with the Registrar',
    'of Chits within 21 days from the date of the draw.',
  ];

  const blob = buildPdfBlob(lines);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `ApnaChit_${groupName.replace(/[^a-zA-Z0-9]+/g, '_')}_Month_${draw.month}_Minutes.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}
