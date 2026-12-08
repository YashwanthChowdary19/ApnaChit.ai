/**
 * Indian KYC field validators (Aadhaar Verhoeff checksum, PAN, IFSC, GST, Pincode)
 * and proof file validators / client-side image compression.
 */

import type { KycDocumentKey } from '../types/dashboard';

export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const AADHAAR_REGEX = /^[0-9]{12}$/;
export const PINCODE_REGEX = /^[1-9][0-9]{5}$/;
export const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const GST_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const MAX_KYC_FILE_BYTES = 650 * 1024; // 650 KB raw (~870 KB base64, safely under 1 MiB Firestore doc cap)

export const KYC_DOCUMENT_LABELS: Record<KycDocumentKey, string> = {
  aadhaarPdf: 'Aadhaar Card (PDF)',
  panPdf: 'PAN Card (PDF)',
  selfiePhoto: 'Selfie / Passport Photo (JPG/PNG)',
  addressProofPdf: 'Address Proof (PDF)',
  bankProofPdf: 'Cancelled Cheque / Passbook (PDF)',
  registrationCertPdf: 'Chit Fund Registration Certificate (PDF)',
};

export const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
] as const;

export const INCOME_RANGES = [
  'Below ₹2,50,000',
  '₹2,50,000 – ₹5,00,000',
  '₹5,00,000 – ₹10,00,000',
  '₹10,00,000 – ₹25,00,000',
  'Above ₹25,00,000',
] as const;

// Verhoeff multiplication, permutation, and inverse tables for Aadhaar checksum
const VERHOEFF_D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];

const VERHOEFF_P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

/**
 * Validates a 12-digit Indian Aadhaar number using the official Verhoeff checksum algorithm.
 * Also rejects Aadhaar numbers starting with 0 or 1 per UIDAI specification.
 */
export function validateAadhaarNumber(raw: string): { valid: boolean; cleaned: string; error?: string } {
  const cleaned = raw.replace(/\s+/g, '');
  if (!AADHAAR_REGEX.test(cleaned)) {
    return { valid: false, cleaned, error: 'Aadhaar number must be exactly 12 digits.' };
  }
  if (cleaned[0] === '0' || cleaned[0] === '1') {
    return { valid: false, cleaned, error: 'Aadhaar numbers cannot start with 0 or 1.' };
  }

  let checksum = 0;
  const reversed = cleaned.split('').reverse();
  for (let i = 0; i < reversed.length; i += 1) {
    const digit = Number(reversed[i]);
    checksum = VERHOEFF_D[checksum][VERHOEFF_P[i % 8][digit]];
  }

  if (checksum !== 0) {
    return {
      valid: false,
      cleaned,
      error: 'Invalid Aadhaar number (Verhoeff checksum failed). Please double-check all 12 digits.',
    };
  }

  return { valid: true, cleaned };
}

export function validatePanNumber(raw: string): { valid: boolean; cleaned: string; error?: string } {
  const cleaned = raw.trim().toUpperCase();
  if (!PAN_REGEX.test(cleaned)) {
    return {
      valid: false,
      cleaned,
      error: 'PAN must match the 10-character format (e.g., ABCDE1234F).',
    };
  }
  return { valid: true, cleaned };
}

export function validateIfscCode(raw: string): { valid: boolean; cleaned: string; error?: string } {
  const cleaned = raw.trim().toUpperCase();
  if (!IFSC_REGEX.test(cleaned)) {
    return {
      valid: false,
      cleaned,
      error: 'IFSC must be 11 characters (4 letters, 0, then 6 alphanumeric characters).',
    };
  }
  return { valid: true, cleaned };
}

export function validateGstNumber(raw: string): { valid: boolean; cleaned: string; error?: string } {
  const cleaned = raw.trim().toUpperCase();
  if (!cleaned) {
    return { valid: true, cleaned: '' };
  }
  if (!GST_REGEX.test(cleaned)) {
    return {
      valid: false,
      cleaned,
      error: 'GSTIN must be a valid 15-character Indian GST number.',
    };
  }
  return { valid: true, cleaned };
}

export function validatePincode(raw: string): { valid: boolean; cleaned: string; error?: string } {
  const cleaned = raw.trim();
  if (!PINCODE_REGEX.test(cleaned)) {
    return {
      valid: false,
      cleaned,
      error: 'Enter a valid 6-digit Indian pincode.',
    };
  }
  return { valid: true, cleaned };
}

export function maskAadhaar(aadhaar: string): string {
  const digits = aadhaar.replace(/\D/g, '');
  if (digits.length !== 12) return '—';
  return `XXXX XXXX ${digits.slice(8)}`;
}

export function maskAccountNumber(accountNumber: string): string {
  const trimmed = accountNumber.trim();
  if (!trimmed) return '—';
  if (trimmed.length <= 4) return trimmed;
  return `${'•'.repeat(Math.max(4, trimmed.length - 4))}${trimmed.slice(-4)}`;
}

export interface PreparedProofFile {
  fileName: string;
  mimeType: 'application/pdf' | 'image/jpeg' | 'image/png';
  sizeBytes: number;
  dataUrl: string;
}

function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

async function compressImageIfNeeded(file: File): Promise<PreparedProofFile> {
  const targetMime: 'image/jpeg' | 'image/png' =
    file.type === 'image/png' ? 'image/png' : 'image/jpeg';

  if (file.size <= MAX_KYC_FILE_BYTES) {
    const dataUrl = await readFileAsDataUrl(file);
    return {
      fileName: file.name,
      mimeType: targetMime,
      sizeBytes: file.size,
      dataUrl,
    };
  }

  const originalDataUrl = await readFileAsDataUrl(file);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Selected image could not be decoded.'));
    image.src = originalDataUrl;
  });

  const maxDim = 960;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image processing is unavailable in this browser.');
  }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const compressedUrl = canvas.toDataURL('image/jpeg', 0.8);
  const approxBytes = Math.round(((compressedUrl.length - compressedUrl.indexOf(',') - 1) * 3) / 4);
  if (approxBytes > MAX_KYC_FILE_BYTES) {
    throw new Error('Image is still too large after compression. Please choose a photo under 650 KB.');
  }

  return {
    fileName: file.name.replace(/\.png$/i, '.jpg'),
    mimeType: 'image/jpeg',
    sizeBytes: approxBytes,
    dataUrl: compressedUrl,
  };
}

/**
 * Validates file type (including PDF magic bytes) and size, returning a safe PreparedProofFile.
 */
export async function prepareKycProofFile(
  file: File,
  expectedKind: 'pdf' | 'image'
): Promise<PreparedProofFile> {
  if (expectedKind === 'pdf') {
    const isPdfMime = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdfMime) {
      throw new Error('Please upload a valid PDF document (.pdf).');
    }
    if (file.size === 0) {
      throw new Error('The selected PDF file is empty.');
    }
    if (file.size > MAX_KYC_FILE_BYTES) {
      throw new Error('PDF file must be 650 KB or smaller. Please compress the PDF and try again.');
    }

    const headerBytes = new Uint8Array(await file.slice(0, 5).arrayBuffer());
    const headerStr = String.fromCharCode(...headerBytes);
    if (!headerStr.startsWith('%PDF-')) {
      throw new Error('The uploaded file does not appear to be a genuine PDF document.');
    }

    const dataUrl = await readFileAsDataUrl(file);
    return {
      fileName: file.name,
      mimeType: 'application/pdf',
      sizeBytes: file.size,
      dataUrl,
    };
  }

  if (file.type !== 'image/jpeg' && file.type !== 'image/png') {
    throw new Error('Please upload a JPG or PNG image.');
  }
  if (file.size === 0) {
    throw new Error('The selected image file is empty.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Image must be smaller than 5 MB.');
  }

  return compressImageIfNeeded(file);
}

/**
 * Safely converts a validated KYC data URL to a temporary Blob URL for preview/download.
 */
export function isSafeKycDataUrl(dataUrl: string): boolean {
  return (
    dataUrl.startsWith('data:application/pdf;base64,') ||
    dataUrl.startsWith('data:image/jpeg;base64,') ||
    dataUrl.startsWith('data:image/png;base64,')
  );
}

export function dataUrlToBlobUrl(dataUrl: string): string | null {
  if (!isSafeKycDataUrl(dataUrl)) return null;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const mimeMatch = dataUrl.slice(0, commaIdx).match(/^data:([^;]+);base64$/);
  if (!mimeMatch) return null;

  const binary = atob(dataUrl.slice(commaIdx + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeMatch[1] });
  return URL.createObjectURL(blob);
}
