/**
 * Role-based dashboard and mandatory KYC domain types for ApnaChit.
 */

import type { DrawConfig } from './draws';

export type Role = 'admin' | 'organizer' | 'member';

export type KycStatus =
  | 'not_submitted'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'needs_more_info';

export type KycApplyingAs = 'member' | 'organizer';

export type KycDocumentKey =
  | 'aadhaarPdf'
  | 'panPdf'
  | 'selfiePhoto'
  | 'addressProofPdf'
  | 'bankProofPdf'
  | 'registrationCertPdf';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  phone: string;
  dateOfBirth: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  occupation: string;
  nomineeName: string;
  nomineeRelationship: string;
  nomineePhone: string;
  googleSheetId: string;
  googleSheetUrl: string;
  googleSheetTab: string;
  googleSheetLastSyncedAt: string;
  role: Role;
  kycStatus: KycStatus;
  disabled: boolean;
  emailNotifications: boolean;
  preferredLanguage: string;
  preferredTheme?: string;
  useNativeNumerals: boolean;
  createdAt: string;
  lastLoginAt: string;
}

export interface KycReference {
  name: string;
  phone: string;
  relationship: string;
}

export interface KycDocumentMeta {
  fileName: string;
  mimeType: 'application/pdf' | 'image/jpeg' | 'image/png';
  sizeBytes: number;
  uploadedAt: string;
}

export interface KycDocumentRecord extends KycDocumentMeta {
  docKey: KycDocumentKey;
  dataUrl: string;
}

export interface KycSubmission {
  userId: string;
  email: string;
  applyingAs: KycApplyingAs;
  status: Exclude<KycStatus, 'not_submitted'>;
  // Step 1: Personal details
  fullName: string;
  dateOfBirth: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  // Step 2: Identity proofs
  aadhaarNumber: string;
  panNumber: string;
  // Step 3: Bank details
  bankAccountHolderName: string;
  bankName: string;
  bankAccountNumber: string;
  bankIfsc: string;
  // Step 4: Organizer-only fields (populated when applyingAs == 'organizer' or upgraded via /become-organizer)
  firmName: string;
  registrationNumber: string;
  gstNumber: string;
  officeAddress: string;
  yearsOfExperience: number | null;
  references: KycReference[];
  // Step 5: Member-only fields (populated when applyingAs == 'member')
  occupation: string;
  incomeRange: string;
  nomineeName: string;
  nomineeRelationship: string;
  nomineePhone: string;
  // Uploaded document keys present in kycSubmissions/{uid}/documents/{docKey}
  uploadedDocuments: KycDocumentKey[];
  // Admin review metadata
  requestedDocuments: KycDocumentKey[];
  adminMessage: string;
  submittedAt: string;
  updatedAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
}

export type GroupStatus = 'draft' | 'open' | 'running' | 'completed' | 'suspended';

export interface Group {
  id: string;
  organizerId: string;
  organizerName: string;
  name: string;
  chitValue: number;
  totalMembers: number;
  durationMonths: number;
  monthlySubscription: number;
  commissionPercent: number;
  startDate: string;
  status: GroupStatus;
  createdAt: string;
  drawConfig?: DrawConfig | null;
  firstDrawCompleted?: boolean;
}

export type MembershipStatus = 'pending' | 'active' | 'rejected' | 'removed';

export interface Membership {
  id: string;
  groupId: string;
  userId: string;
  name: string;
  status: MembershipStatus;
  joinedAt: string;
  prized?: boolean;
  prizedMonth?: number | null;
  seatNumber?: number | null;
}

export type InstallmentStatus = 'pending' | 'paid' | 'partial' | 'overdue';

export interface Installment {
  id: string;
  groupId: string;
  userId: string;
  month: number;
  amountDue: number;
  amountPaid: number;
  status: InstallmentStatus;
  paymentMode: string;
  note: string;
  paidAt: string | null;
}

export interface Auction {
  id: string;
  groupId: string;
  month: number;
  winnerId: string;
  winnerName: string;
  bidAmount: number;
  discount: number;
  dividendPerMember: number;
  netPayout: number;
  date: string;
}

export type PayoutStatus = 'pending' | 'processing' | 'paid';

export interface Payout {
  id: string;
  groupId: string;
  userId: string;
  month: number;
  amount: number;
  status: PayoutStatus;
  paidAt: string | null;
}

export type OrganizerRequestStatus = 'pending' | 'approved' | 'rejected';

export interface OrganizerRequest {
  id: string;
  userId: string;
  name: string;
  email: string;
  phone: string;
  businessName: string;
  registrationNumber: string;
  gstNumber: string;
  officeAddress: string;
  yearsOfExperience: number | null;
  references: KycReference[];
  status: OrganizerRequestStatus;
  createdAt: string;
}

export type ContactMessageStatus = 'new' | 'in-progress' | 'resolved';

export interface ContactMessageRecord {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  userId: string | null;
  status: ContactMessageStatus;
  createdAt: string;
}

export interface AdminChatSummary {
  id: string;
  userId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
}

export type EmailLogStatus = 'pending' | 'sent' | 'failed';

export interface EmailLogRecord {
  id: string;
  to: string;
  subject: string;
  templateId: string;
  userId: string | null;
  status: EmailLogStatus;
  error: string;
  attempts: number;
  createdAt: string;
  sentAt: string | null;
}
