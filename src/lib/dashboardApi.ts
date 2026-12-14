import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import type { PlatformStats } from '../types/api';
import type {
  AdminChatSummary,
  Auction,
  ContactMessageRecord,
  ContactMessageStatus,
  EmailLogRecord,
  EmailLogStatus,
  Group,
  GroupStatus,
  Installment,
  InstallmentStatus,
  KycApplyingAs,
  KycDocumentKey,
  KycDocumentRecord,
  KycReference,
  KycStatus,
  KycSubmission,
  Membership,
  MembershipStatus,
  OrganizerRequest,
  OrganizerRequestStatus,
  Payout,
  PayoutStatus,
  Role,
  UserProfile,
} from '../types/dashboard';
import type { PreparedProofFile } from './kycValidation';
import {
  db,
  functions,
  handleFirestoreError,
  OperationType,
  sanitizeFirestoreId,
  toIsoString,
  truncateText,
} from './firebase';
import { formatDate } from './format';

// --- Converters ---

const VALID_KYC_DOC_KEYS: ReadonlySet<string> = new Set([
  'aadhaarPdf',
  'panPdf',
  'selfiePhoto',
  'addressProofPdf',
  'bankProofPdf',
  'registrationCertPdf',
]);

function parseKycStatus(value: unknown): KycStatus {
  if (
    value === 'pending' ||
    value === 'approved' ||
    value === 'rejected' ||
    value === 'needs_more_info'
  ) {
    return value;
  }
  return 'not_submitted';
}

function parseKycDocKeys(value: unknown): KycDocumentKey[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is KycDocumentKey => typeof item === 'string' && VALID_KYC_DOC_KEYS.has(item)
  );
}

function parseKycReferences(value: unknown): KycReference[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, 2)
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item) => ({
      name: typeof item.name === 'string' ? item.name : '',
      phone: typeof item.phone === 'string' ? item.phone : '',
      relationship: typeof item.relationship === 'string' ? item.relationship : '',
    }));
}

export function mapUserDoc(id: string, data: Record<string, unknown>): UserProfile {
  const role: Role =
    data.role === 'admin' || data.role === 'organizer' ? data.role : 'member';
  return {
    uid: typeof data.uid === 'string' ? data.uid : id,
    displayName: typeof data.displayName === 'string' ? data.displayName : 'ApnaChit Member',
    email: typeof data.email === 'string' ? data.email : '',
    photoURL: typeof data.photoURL === 'string' ? data.photoURL : '',
    phone: typeof data.phone === 'string' ? data.phone : '',
    dateOfBirth: typeof data.dateOfBirth === 'string' ? data.dateOfBirth : '',
    address: typeof data.address === 'string' ? data.address : '',
    city: typeof data.city === 'string' ? data.city : '',
    state: typeof data.state === 'string' ? data.state : '',
    pincode: typeof data.pincode === 'string' ? data.pincode : '',
    occupation: typeof data.occupation === 'string' ? data.occupation : '',
    nomineeName: typeof data.nomineeName === 'string' ? data.nomineeName : '',
    nomineeRelationship:
      typeof data.nomineeRelationship === 'string' ? data.nomineeRelationship : '',
    nomineePhone: typeof data.nomineePhone === 'string' ? data.nomineePhone : '',
    googleSheetId: typeof data.googleSheetId === 'string' ? data.googleSheetId : '',
    googleSheetUrl: typeof data.googleSheetUrl === 'string' ? data.googleSheetUrl : '',
    googleSheetTab: typeof data.googleSheetTab === 'string' ? data.googleSheetTab : '',
    googleSheetLastSyncedAt:
      typeof data.googleSheetLastSyncedAt === 'string' ? data.googleSheetLastSyncedAt : '',
    role,
    kycStatus: parseKycStatus(data.kycStatus),
    disabled: data.disabled === true,
    emailNotifications: data.emailNotifications !== false,
    preferredLanguage:
      typeof data.preferredLanguage === 'string' && data.preferredLanguage.trim()
        ? data.preferredLanguage.trim()
        : 'en',
    preferredTheme:
      typeof data.preferredTheme === 'string' && data.preferredTheme.trim()
        ? data.preferredTheme.trim()
        : undefined,
    useNativeNumerals: data.useNativeNumerals === true,
    createdAt: toIsoString(data.createdAt),
    lastLoginAt: toIsoString(data.lastLoginAt),
  };
}

function mapGroupDoc(id: string, data: Record<string, unknown>): Group {
  const status: GroupStatus =
    data.status === 'draft' ||
    data.status === 'open' ||
    data.status === 'running' ||
    data.status === 'completed' ||
    data.status === 'suspended'
      ? data.status
      : 'draft';

  return {
    id,
    organizerId: typeof data.organizerId === 'string' ? data.organizerId : '',
    organizerName: typeof data.organizerName === 'string' ? data.organizerName : 'Foreman',
    name: typeof data.name === 'string' ? data.name : 'Untitled Group',
    chitValue: Number(data.chitValue) || 0,
    totalMembers: Number(data.totalMembers) || 0,
    durationMonths: Number(data.durationMonths) || 0,
    monthlySubscription: Number(data.monthlySubscription) || 0,
    commissionPercent: Number(data.commissionPercent) || 0,
    startDate: typeof data.startDate === 'string' ? data.startDate : '',
    status,
    createdAt: toIsoString(data.createdAt),
    drawConfig:
      data.drawConfig && typeof data.drawConfig === 'object'
        ? (data.drawConfig as Group['drawConfig'])
        : null,
    firstDrawCompleted: data.firstDrawCompleted === true,
  };
}

function mapMembershipDoc(
  groupId: string,
  id: string,
  data: Record<string, unknown>
): Membership {
  const status: MembershipStatus =
    data.status === 'pending' ||
    data.status === 'active' ||
    data.status === 'rejected' ||
    data.status === 'removed'
      ? data.status
      : 'pending';

  return {
    id,
    groupId,
    userId: typeof data.userId === 'string' ? data.userId : id,
    name: typeof data.name === 'string' ? data.name : 'Member',
    status,
    joinedAt: toIsoString(data.joinedAt),
    prized: data.prized === true,
    prizedMonth: typeof data.prizedMonth === 'number' ? data.prizedMonth : null,
    seatNumber: typeof data.seatNumber === 'number' ? data.seatNumber : null,
  };
}

function mapInstallmentDoc(
  groupId: string,
  id: string,
  data: Record<string, unknown>
): Installment {
  const status: InstallmentStatus =
    data.status === 'paid' ||
    data.status === 'partial' ||
    data.status === 'overdue' ||
    data.status === 'pending'
      ? data.status
      : 'pending';

  return {
    id,
    groupId,
    userId: typeof data.userId === 'string' ? data.userId : '',
    month: Number(data.month) || 1,
    amountDue: Number(data.amountDue) || 0,
    amountPaid: Number(data.amountPaid) || 0,
    status,
    paymentMode: typeof data.paymentMode === 'string' ? data.paymentMode : '',
    note: typeof data.note === 'string' ? data.note : '',
    paidAt: data.paidAt ? toIsoString(data.paidAt) : null,
  };
}

function mapAuctionDoc(
  groupId: string,
  id: string,
  data: Record<string, unknown>
): Auction {
  return {
    id,
    groupId,
    month: Number(data.month) || Number(id) || 1,
    winnerId: typeof data.winnerId === 'string' ? data.winnerId : '',
    winnerName: typeof data.winnerName === 'string' ? data.winnerName : 'Member',
    bidAmount: Number(data.bidAmount) || 0,
    discount: Number(data.discount) || 0,
    dividendPerMember: Number(data.dividendPerMember) || 0,
    netPayout: Number(data.netPayout) || 0,
    date: typeof data.date === 'string' ? data.date : '',
  };
}

function mapPayoutDoc(
  groupId: string,
  id: string,
  data: Record<string, unknown>
): Payout {
  const status: PayoutStatus =
    data.status === 'paid' || data.status === 'processing' || data.status === 'pending'
      ? data.status
      : 'pending';

  return {
    id,
    groupId,
    userId: typeof data.userId === 'string' ? data.userId : '',
    month: Number(data.month) || 1,
    amount: Number(data.amount) || 0,
    status,
    paidAt: data.paidAt ? toIsoString(data.paidAt) : null,
  };
}

function mapOrganizerRequestDoc(
  id: string,
  data: Record<string, unknown>
): OrganizerRequest {
  const status: OrganizerRequestStatus =
    data.status === 'approved' || data.status === 'rejected' ? data.status : 'pending';
  return {
    id,
    userId: typeof data.userId === 'string' ? data.userId : id,
    name: typeof data.name === 'string' ? data.name : '',
    email: typeof data.email === 'string' ? data.email : '',
    phone: typeof data.phone === 'string' ? data.phone : '',
    businessName: typeof data.businessName === 'string' ? data.businessName : '',
    registrationNumber:
      typeof data.registrationNumber === 'string' ? data.registrationNumber : '',
    gstNumber: typeof data.gstNumber === 'string' ? data.gstNumber : '',
    officeAddress: typeof data.officeAddress === 'string' ? data.officeAddress : '',
    yearsOfExperience:
      typeof data.yearsOfExperience === 'number' && !Number.isNaN(data.yearsOfExperience)
        ? data.yearsOfExperience
        : null,
    references: parseKycReferences(data.references),
    status,
    createdAt: toIsoString(data.createdAt),
  };
}

function mapKycSubmissionDoc(
  id: string,
  data: Record<string, unknown>
): KycSubmission {
  const statusRaw = parseKycStatus(data.status);
  const status: Exclude<KycStatus, 'not_submitted'> =
    statusRaw === 'not_submitted' ? 'pending' : statusRaw;
  const applyingAs: KycApplyingAs =
    data.applyingAs === 'organizer' ? 'organizer' : 'member';

  return {
    userId: typeof data.userId === 'string' ? data.userId : id,
    email: typeof data.email === 'string' ? data.email : '',
    applyingAs,
    status,
    fullName: typeof data.fullName === 'string' ? data.fullName : '',
    dateOfBirth: typeof data.dateOfBirth === 'string' ? data.dateOfBirth : '',
    phone: typeof data.phone === 'string' ? data.phone : '',
    address: typeof data.address === 'string' ? data.address : '',
    city: typeof data.city === 'string' ? data.city : '',
    state: typeof data.state === 'string' ? data.state : '',
    pincode: typeof data.pincode === 'string' ? data.pincode : '',
    aadhaarNumber: typeof data.aadhaarNumber === 'string' ? data.aadhaarNumber : '',
    panNumber: typeof data.panNumber === 'string' ? data.panNumber : '',
    bankAccountHolderName:
      typeof data.bankAccountHolderName === 'string' ? data.bankAccountHolderName : '',
    bankName: typeof data.bankName === 'string' ? data.bankName : '',
    bankAccountNumber:
      typeof data.bankAccountNumber === 'string' ? data.bankAccountNumber : '',
    bankIfsc: typeof data.bankIfsc === 'string' ? data.bankIfsc : '',
    firmName: typeof data.firmName === 'string' ? data.firmName : '',
    registrationNumber:
      typeof data.registrationNumber === 'string' ? data.registrationNumber : '',
    gstNumber: typeof data.gstNumber === 'string' ? data.gstNumber : '',
    officeAddress: typeof data.officeAddress === 'string' ? data.officeAddress : '',
    yearsOfExperience:
      typeof data.yearsOfExperience === 'number' && !Number.isNaN(data.yearsOfExperience)
        ? data.yearsOfExperience
        : null,
    references: parseKycReferences(data.references),
    occupation: typeof data.occupation === 'string' ? data.occupation : '',
    incomeRange: typeof data.incomeRange === 'string' ? data.incomeRange : '',
    nomineeName: typeof data.nomineeName === 'string' ? data.nomineeName : '',
    nomineeRelationship:
      typeof data.nomineeRelationship === 'string' ? data.nomineeRelationship : '',
    nomineePhone: typeof data.nomineePhone === 'string' ? data.nomineePhone : '',
    uploadedDocuments: parseKycDocKeys(data.uploadedDocuments),
    requestedDocuments: parseKycDocKeys(data.requestedDocuments),
    adminMessage: typeof data.adminMessage === 'string' ? data.adminMessage : '',
    submittedAt: toIsoString(data.submittedAt),
    updatedAt: toIsoString(data.updatedAt),
    reviewedAt: data.reviewedAt ? toIsoString(data.reviewedAt) : null,
    reviewedBy: typeof data.reviewedBy === 'string' ? data.reviewedBy : null,
  };
}

function mapKycDocumentDoc(
  id: string,
  data: Record<string, unknown>
): KycDocumentRecord | null {
  const docKey = typeof data.docKey === 'string' ? data.docKey : id;
  if (!VALID_KYC_DOC_KEYS.has(docKey)) return null;
  const mimeType =
    data.mimeType === 'image/jpeg' || data.mimeType === 'image/png'
      ? data.mimeType
      : 'application/pdf';
  return {
    docKey: docKey as KycDocumentKey,
    fileName: typeof data.fileName === 'string' ? data.fileName : `${docKey}.pdf`,
    mimeType,
    sizeBytes: Number(data.sizeBytes) || 0,
    dataUrl: typeof data.dataUrl === 'string' ? data.dataUrl : '',
    uploadedAt: toIsoString(data.uploadedAt),
  };
}

function mapContactMessageDoc(
  id: string,
  data: Record<string, unknown>
): ContactMessageRecord {
  const status: ContactMessageStatus =
    data.status === 'in-progress' || data.status === 'resolved' ? data.status : 'new';
  return {
    id,
    name: typeof data.name === 'string' ? data.name : '',
    email: typeof data.email === 'string' ? data.email : '',
    subject: typeof data.subject === 'string' ? data.subject : 'General enquiry',
    message: typeof data.message === 'string' ? data.message : '',
    userId: typeof data.userId === 'string' ? data.userId : null,
    status,
    createdAt: toIsoString(data.createdAt),
  };
}

// --- Chit Fund Math Helpers ---

export function computeCurrentMonth(group: Group): number {
  if (!group.startDate) return 1;
  const start = new Date(`${group.startDate}T00:00:00`);
  if (Number.isNaN(start.getTime())) return 1;
  const now = new Date();
  const monthsDiff =
    (now.getFullYear() - start.getFullYear()) * 12 +
    (now.getMonth() - start.getMonth()) +
    1;
  return Math.max(1, Math.min(group.durationMonths || 1, monthsDiff));
}

export function computeNextDueDate(group: Group, monthNumber: number): string {
  if (!group.startDate) return '—';
  const start = new Date(`${group.startDate}T00:00:00`);
  if (Number.isNaN(start.getTime())) return group.startDate;
  const due = new Date(start.getFullYear(), start.getMonth() + (monthNumber - 1), start.getDate());
  return formatDate(due);
}

export interface AuctionCalculation {
  commissionAmount: number;
  distributablePool: number;
  dividendPerMember: number;
  netPayout: number;
}

/**
 * Standard Indian chit fund auction calculation:
 * - Foreman Commission = Chit Value × (Commission % / 100)
 * - Distributable Dividend Pool = max(0, Discount − Foreman Commission)
 * - Dividend per Member = Distributable Dividend Pool ÷ Total Members
 * - Winner Net Payout = Chit Value − Discount
 */
export function calculateAuctionNumbers(
  chitValue: number,
  totalMembers: number,
  commissionPercent: number,
  discount: number
): AuctionCalculation {
  const safeChit = Math.max(0, chitValue);
  const safeMembers = Math.max(1, totalMembers);
  const safeCommission = Math.max(0, (safeChit * Math.max(0, commissionPercent)) / 100);
  const safeDiscount = Math.max(0, Math.min(safeChit, discount));
  const distributablePool = Math.max(0, safeDiscount - safeCommission);
  const dividendPerMember = Math.round(distributablePool / safeMembers);
  const netPayout = Math.max(0, Math.round(safeChit - safeDiscount));

  return {
    commissionAmount: Math.round(safeCommission),
    distributablePool: Math.round(distributablePool),
    dividendPerMember,
    netPayout,
  };
}

// --- Homepage Stats Summary (stats/summary) ---

export async function fetchSiteStatsSummary(): Promise<PlatformStats | null> {
  const path = 'stats/summary';
  try {
    const snap = await getDoc(doc(db, 'stats', 'summary'));
    if (!snap.exists()) {
      return null;
    }
    const data = snap.data();
    return {
      activeGroups: typeof data.activeGroups === 'number' ? data.activeGroups : null,
      totalSaved: typeof data.totalSaved === 'number' ? data.totalSaved : null,
      members: typeof data.members === 'number' ? data.members : null,
      payoutsCompleted:
        typeof data.payoutsCompleted === 'number' ? data.payoutsCompleted : null,
      updatedAt: data.updatedAt ? toIsoString(data.updatedAt) : undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveSiteStatsSummary(stats: {
  activeGroups: number;
  totalSaved: number;
  members: number;
  payoutsCompleted: number;
}): Promise<void> {
  const path = 'stats/summary';
  try {
    await setDoc(doc(db, 'stats', 'summary'), {
      activeGroups: Math.max(0, Math.round(stats.activeGroups)),
      totalSaved: Math.max(0, Math.round(stats.totalSaved)),
      members: Math.max(0, Math.round(stats.members)),
      payoutsCompleted: Math.max(0, Math.round(stats.payoutsCompleted)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function autoComputeSiteStatsSummary(): Promise<{
  activeGroups: number;
  totalSaved: number;
  members: number;
  payoutsCompleted: number;
}> {
  try {
    const [groupsSnap, usersSnap] = await Promise.all([
      getDocs(query(collection(db, 'groups'), limit(200))),
      getDocs(query(collection(db, 'users'), limit(500))),
    ]);

    const groups = groupsSnap.docs.map((d) => mapGroupDoc(d.id, d.data()));
    const activeGroups = groups.filter(
      (g) => g.status === 'open' || g.status === 'running'
    ).length;

    let totalSaved = 0;
    let payoutsCompleted = 0;

    await Promise.all(
      groups.map(async (group) => {
        const [instSnap, paySnap] = await Promise.all([
          getDocs(query(collection(db, 'groups', group.id, 'installments'), limit(500))),
          getDocs(query(collection(db, 'groups', group.id, 'payouts'), limit(200))),
        ]);
        for (const instDoc of instSnap.docs) {
          const paid = Number(instDoc.data().amountPaid) || 0;
          totalSaved += paid;
        }
        for (const payDoc of paySnap.docs) {
          if (payDoc.data().status === 'paid') {
            payoutsCompleted += 1;
          }
        }
      })
    );

    const members = usersSnap.docs.filter((d) => d.data().disabled !== true).length;

    return {
      activeGroups,
      totalSaved: Math.round(totalSaved),
      members,
      payoutsCompleted,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'stats/summary');
  }
}

// --- Organizer Requests ---

export async function submitOrganizerRequest(input: {
  userId: string;
  name: string;
  email: string;
  phone: string;
  businessName: string;
  registrationNumber: string;
  gstNumber?: string;
  officeAddress?: string;
  yearsOfExperience?: number | null;
  references?: KycReference[];
}): Promise<void> {
  const safeUid = sanitizeFirestoreId(input.userId);
  const path = `organizerRequests/${safeUid}`;
  const cleanRefs = (input.references ?? []).slice(0, 2).map((ref) => ({
    name: truncateText(ref.name, 120),
    phone: truncateText(ref.phone, 30),
    relationship: truncateText(ref.relationship, 60),
  }));
  try {
    await setDoc(doc(db, 'organizerRequests', safeUid), {
      userId: safeUid,
      name: truncateText(input.name, 120),
      email: truncateText(input.email, 254),
      phone: truncateText(input.phone, 30),
      businessName: truncateText(input.businessName, 150),
      registrationNumber: truncateText(input.registrationNumber, 100),
      gstNumber: truncateText(input.gstNumber ?? '', 15).toUpperCase(),
      officeAddress: truncateText(input.officeAddress ?? '', 300),
      yearsOfExperience:
        typeof input.yearsOfExperience === 'number' && !Number.isNaN(input.yearsOfExperience)
          ? Math.max(0, Math.min(80, Math.round(input.yearsOfExperience)))
          : null,
      references: cleanRefs,
      status: 'pending',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Checks if the current user has a pending organizer request.
 * Returns null gracefully if none exists or if status is no longer pending.
 */
export async function fetchOwnPendingOrganizerRequest(
  uid: string
): Promise<OrganizerRequest | null> {
  const safeUid = sanitizeFirestoreId(uid);
  try {
    const snap = await getDoc(doc(db, 'organizerRequests', safeUid));
    if (!snap.exists()) return null;
    return mapOrganizerRequestDoc(snap.id, snap.data());
  } catch {
    // Expected if doc was already reviewed (rule allows user read only while status == "pending")
    return null;
  }
}

export function subscribeOrganizerRequests(
  onData: (requests: OrganizerRequest[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, 'organizerRequests'), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => mapOrganizerRequestDoc(d.id, d.data()))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'organizerRequests');
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function adminReviewOrganizerRequest(
  userId: string,
  decision: 'approved' | 'rejected'
): Promise<void> {
  const safeUid = sanitizeFirestoreId(userId);
  const path = `organizerRequests/${safeUid}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'organizerRequests', safeUid), {
      status: decision,
    });
    if (decision === 'approved') {
      batch.update(doc(db, 'users', safeUid), {
        role: 'organizer',
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Groups & Memberships ---

export function subscribePublicOpenAndRunningGroups(
  onData: (groups: Group[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'groups'),
    where('status', 'in', ['open', 'running']),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const groups = snapshot.docs
        .map((d) => mapGroupDoc(d.id, d.data()))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(groups);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'groups');
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeOrganizerGroups(
  organizerId: string,
  onData: (groups: Group[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'groups'),
    where('organizerId', '==', organizerId),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const groups = snapshot.docs
        .map((d) => mapGroupDoc(d.id, d.data()))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(groups);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'groups');
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeAllGroups(
  onData: (groups: Group[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, 'groups'), limit(200));
  return onSnapshot(
    q,
    (snapshot) => {
      const groups = snapshot.docs
        .map((d) => mapGroupDoc(d.id, d.data()))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(groups);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'groups');
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function fetchGroupById(groupId: string): Promise<Group | null> {
  const safeId = sanitizeFirestoreId(groupId);
  const path = `groups/${safeId}`;
  try {
    const snap = await getDoc(doc(db, 'groups', safeId));
    if (!snap.exists()) return null;
    return mapGroupDoc(snap.id, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export interface CreateGroupInput {
  organizerId: string;
  organizerName: string;
  name: string;
  chitValue: number;
  totalMembers: number;
  durationMonths: number;
  monthlySubscription: number;
  commissionPercent: number;
  startDate: string;
  status: Exclude<GroupStatus, 'suspended'>;
}

export async function createGroup(input: CreateGroupInput): Promise<string> {
  const groupId = sanitizeFirestoreId(
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `grp_${crypto.randomUUID()}`
      : `grp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  );
  const path = `groups/${groupId}`;
  try {
    await setDoc(doc(db, 'groups', groupId), {
      organizerId: sanitizeFirestoreId(input.organizerId),
      organizerName: truncateText(input.organizerName, 120) || 'Foreman',
      name: truncateText(input.name, 120),
      chitValue: Math.max(1, Math.round(input.chitValue)),
      totalMembers: Math.max(2, Math.round(input.totalMembers)),
      durationMonths: Math.max(1, Math.round(input.durationMonths)),
      monthlySubscription: Math.max(1, Math.round(input.monthlySubscription)),
      commissionPercent: Math.max(0, Math.min(100, Number(input.commissionPercent))),
      startDate: truncateText(input.startDate, 32),
      status: input.status,
      createdAt: serverTimestamp(),
    });
    return groupId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateGroup(
  groupId: string,
  updates: Partial<Omit<CreateGroupInput, 'organizerId' | 'status'>> & { status?: GroupStatus }
): Promise<void> {
  const safeId = sanitizeFirestoreId(groupId);
  const path = `groups/${safeId}`;
  const payload: Record<string, unknown> = {};
  if (updates.organizerName !== undefined) {
    payload.organizerName = truncateText(updates.organizerName, 120) || 'Foreman';
  }
  if (updates.name !== undefined) payload.name = truncateText(updates.name, 120);
  if (updates.chitValue !== undefined) payload.chitValue = Math.max(1, Math.round(updates.chitValue));
  if (updates.totalMembers !== undefined) {
    payload.totalMembers = Math.max(2, Math.round(updates.totalMembers));
  }
  if (updates.durationMonths !== undefined) {
    payload.durationMonths = Math.max(1, Math.round(updates.durationMonths));
  }
  if (updates.monthlySubscription !== undefined) {
    payload.monthlySubscription = Math.max(1, Math.round(updates.monthlySubscription));
  }
  if (updates.commissionPercent !== undefined) {
    payload.commissionPercent = Math.max(0, Math.min(100, Number(updates.commissionPercent)));
  }
  if (updates.startDate !== undefined) payload.startDate = truncateText(updates.startDate, 32);
  if (updates.status !== undefined) payload.status = updates.status;

  try {
    await updateDoc(doc(db, 'groups', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteGroup(groupId: string): Promise<void> {
  const safeId = sanitizeFirestoreId(groupId);
  const path = `groups/${safeId}`;
  try {
    await deleteDoc(doc(db, 'groups', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchMemberRecordForGroup(
  groupId: string,
  userId: string
): Promise<Membership | null> {
  const safeGroupId = sanitizeFirestoreId(groupId);
  const safeUserId = sanitizeFirestoreId(userId);
  const path = `groups/${safeGroupId}/members/${safeUserId}`;
  try {
    const snap = await getDoc(doc(db, 'groups', safeGroupId, 'members', safeUserId));
    if (!snap.exists()) return null;
    return mapMembershipDoc(safeGroupId, snap.id, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function requestToJoinGroup(
  groupId: string,
  userId: string,
  memberName: string
): Promise<void> {
  const safeGroupId = sanitizeFirestoreId(groupId);
  const safeUserId = sanitizeFirestoreId(userId);
  const path = `groups/${safeGroupId}/members/${safeUserId}`;
  try {
    await setDoc(doc(db, 'groups', safeGroupId, 'members', safeUserId), {
      userId: safeUserId,
      name: truncateText(memberName, 120) || 'Member',
      status: 'pending',
      joinedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeGroupMembers(
  groupId: string,
  onData: (members: Membership[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const safeGroupId = sanitizeFirestoreId(groupId);
  const path = `groups/${safeGroupId}/members`;
  const q = query(collection(db, 'groups', safeGroupId, 'members'), limit(500));
  return onSnapshot(
    q,
    (snapshot) => {
      const members = snapshot.docs
        .map((d) => mapMembershipDoc(safeGroupId, d.id, d.data()))
        .sort((a, b) => new Date(b.joinedAt).getTime() - new Date(a.joinedAt).getTime());
      onData(members);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function fetchGroupMembers(groupId: string): Promise<Membership[]> {
  const safeGroupId = sanitizeFirestoreId(groupId);
  const path = `groups/${safeGroupId}/members`;
  try {
    const snap = await getDocs(
      query(collection(db, 'groups', safeGroupId, 'members'), limit(500))
    );
    return snap.docs
      .map((d) => mapMembershipDoc(safeGroupId, d.id, d.data()))
      .sort((a, b) => new Date(b.joinedAt).getTime() - new Date(a.joinedAt).getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateMembershipStatus(
  groupId: string,
  userId: string,
  status: MembershipStatus
): Promise<void> {
  const safeGroupId = sanitizeFirestoreId(groupId);
  const safeUserId = sanitizeFirestoreId(userId);
  const path = `groups/${safeGroupId}/members/${safeUserId}`;
  try {
    await updateDoc(doc(db, 'groups', safeGroupId, 'members', safeUserId), {
      status,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeMembership(
  groupId: string,
  userId: string
): Promise<void> {
  const safeGroupId = sanitizeFirestoreId(groupId);
  const safeUserId = sanitizeFirestoreId(userId);
  const path = `groups/${safeGroupId}/members/${safeUserId}`;
  try {
    await deleteDoc(doc(db, 'groups', safeGroupId, 'members', safeUserId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Installments ---

export function subscribeGroupInstallments(
  groupId: string,
  onData: (installments: Installment[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const safeGroupId = sanitizeFirestoreId(groupId);
  const path = `groups/${safeGroupId}/installments`;
  const q = query(collection(db, 'groups', safeGroupId, 'installments'), limit(500));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => mapInstallmentDoc(safeGroupId, d.id, d.data()))
        .sort((a, b) => b.month - a.month);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function fetchGroupInstallments(
  groupId: string,
  onlyForUserId?: string
): Promise<Installment[]> {
  const safeGroupId = sanitizeFirestoreId(groupId);
  const path = `groups/${safeGroupId}/installments`;
  try {
    const q = onlyForUserId
      ? query(
          collection(db, 'groups', safeGroupId, 'installments'),
          where('userId', '==', onlyForUserId),
          limit(200)
        )
      : query(collection(db, 'groups', safeGroupId, 'installments'), limit(500));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapInstallmentDoc(safeGroupId, d.id, d.data()))
      .sort((a, b) => b.month - a.month);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function recordInstallment(
  groupId: string,
  input: {
    userId: string;
    month: number;
    amountDue: number;
    amountPaid: number;
    status: InstallmentStatus;
    paymentMode: string;
    note: string;
  }
): Promise<string> {
  const safeGroupId = sanitizeFirestoreId(groupId);
  const safeUserId = sanitizeFirestoreId(input.userId);
  const safeMonth = Math.max(1, Math.min(240, Math.round(input.month)));
  const docId = sanitizeFirestoreId(`m${safeMonth}_${safeUserId}`);
  const path = `groups/${safeGroupId}/installments/${docId}`;

  try {
    await setDoc(doc(db, 'groups', safeGroupId, 'installments', docId), {
      userId: safeUserId,
      month: safeMonth,
      amountDue: Math.max(0, Math.round(input.amountDue)),
      amountPaid: Math.max(0, Math.round(input.amountPaid)),
      status: input.status,
      paymentMode: truncateText(input.paymentMode, 60),
      note: truncateText(input.note, 500),
      paidAt:
        input.status === 'paid' || input.status === 'partial'
          ? Timestamp.now()
          : null,
    });
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Auctions ---

export function subscribeGroupAuctions(
  groupId: string,
  onData: (auctions: Auction[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const safeGroupId = sanitizeFirestoreId(groupId);
  const path = `groups/${safeGroupId}/auctions`;
  const q = query(collection(db, 'groups', safeGroupId, 'auctions'), limit(240));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => mapAuctionDoc(safeGroupId, d.id, d.data()))
        .sort((a, b) => b.month - a.month);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function fetchGroupAuctions(groupId: string): Promise<Auction[]> {
  const safeGroupId = sanitizeFirestoreId(groupId);
  const path = `groups/${safeGroupId}/auctions`;
  try {
    const snap = await getDocs(
      query(collection(db, 'groups', safeGroupId, 'auctions'), limit(240))
    );
    return snap.docs
      .map((d) => mapAuctionDoc(safeGroupId, d.id, d.data()))
      .sort((a, b) => b.month - a.month);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function recordAuction(
  groupId: string,
  input: {
    month: number;
    winnerId: string;
    winnerName: string;
    bidAmount: number;
    discount: number;
    dividendPerMember: number;
    netPayout: number;
    date: string;
  }
): Promise<string> {
  const safeGroupId = sanitizeFirestoreId(groupId);
  const safeMonth = Math.max(1, Math.min(240, Math.round(input.month)));
  const docId = sanitizeFirestoreId(String(safeMonth));
  const path = `groups/${safeGroupId}/auctions/${docId}`;

  try {
    await setDoc(doc(db, 'groups', safeGroupId, 'auctions', docId), {
      month: safeMonth,
      winnerId: sanitizeFirestoreId(input.winnerId),
      winnerName: truncateText(input.winnerName, 120) || 'Member',
      bidAmount: Math.max(0, Math.round(input.bidAmount)),
      discount: Math.max(0, Math.round(input.discount)),
      dividendPerMember: Math.max(0, Math.round(input.dividendPerMember)),
      netPayout: Math.max(0, Math.round(input.netPayout)),
      date: truncateText(input.date, 32),
    });
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Payouts ---

export function subscribeGroupPayouts(
  groupId: string,
  onData: (payouts: Payout[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const safeGroupId = sanitizeFirestoreId(groupId);
  const path = `groups/${safeGroupId}/payouts`;
  const q = query(collection(db, 'groups', safeGroupId, 'payouts'), limit(240));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => mapPayoutDoc(safeGroupId, d.id, d.data()))
        .sort((a, b) => b.month - a.month);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function fetchGroupPayouts(
  groupId: string,
  onlyForUserId?: string
): Promise<Payout[]> {
  const safeGroupId = sanitizeFirestoreId(groupId);
  const path = `groups/${safeGroupId}/payouts`;
  try {
    const q = onlyForUserId
      ? query(
          collection(db, 'groups', safeGroupId, 'payouts'),
          where('userId', '==', onlyForUserId),
          limit(200)
        )
      : query(collection(db, 'groups', safeGroupId, 'payouts'), limit(240));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapPayoutDoc(safeGroupId, d.id, d.data()))
      .sort((a, b) => b.month - a.month);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function recordPayout(
  groupId: string,
  input: {
    userId: string;
    month: number;
    amount: number;
    status: PayoutStatus;
    paidDate?: string;
  }
): Promise<string> {
  const safeGroupId = sanitizeFirestoreId(groupId);
  const safeUserId = sanitizeFirestoreId(input.userId);
  const safeMonth = Math.max(1, Math.min(240, Math.round(input.month)));
  const docId = sanitizeFirestoreId(`p${safeMonth}_${safeUserId}`);
  const path = `groups/${safeGroupId}/payouts/${docId}`;

  let paidAt: Timestamp | null = null;
  if (input.status === 'paid') {
    if (input.paidDate) {
      const parsed = new Date(`${input.paidDate}T00:00:00`);
      paidAt = Number.isNaN(parsed.getTime()) ? Timestamp.now() : Timestamp.fromDate(parsed);
    } else {
      paidAt = Timestamp.now();
    }
  }

  try {
    await setDoc(doc(db, 'groups', safeGroupId, 'payouts', docId), {
      userId: safeUserId,
      month: safeMonth,
      amount: Math.max(0, Math.round(input.amount)),
      status: input.status,
      paidAt,
    });
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Admin Collections ---

export function subscribeAllUsers(
  onData: (users: UserProfile[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, 'users'), limit(300));
  return onSnapshot(
    q,
    (snapshot) => {
      const users = snapshot.docs
        .map((d) => mapUserDoc(d.id, d.data()))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(users);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'users');
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function adminUpdateUser(
  uid: string,
  updates: { role?: Role; disabled?: boolean }
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const path = `users/${safeUid}`;
  const payload: Record<string, unknown> = {};
  if (updates.role !== undefined) payload.role = updates.role;
  if (updates.disabled !== undefined) payload.disabled = updates.disabled;
  if (Object.keys(payload).length === 0) return;

  try {
    await updateDoc(doc(db, 'users', safeUid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeContactMessages(
  onData: (messages: ContactMessageRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, 'contactMessages'), limit(200));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => mapContactMessageDoc(d.id, d.data()))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'contactMessages');
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function adminUpdateContactMessageStatus(
  messageId: string,
  status: ContactMessageStatus
): Promise<void> {
  const safeId = sanitizeFirestoreId(messageId);
  const path = `contactMessages/${safeId}`;
  try {
    await updateDoc(doc(db, 'contactMessages', safeId), { status });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchAdminChatsWithCounts(): Promise<AdminChatSummary[]> {
  const path = 'chats';
  try {
    const snap = await getDocs(query(collection(db, 'chats'), limit(100)));
    const summaries = await Promise.all(
      snap.docs.map(async (chatDoc) => {
        const data = chatDoc.data();
        let messageCount = 0;
        try {
          const countSnap = await getCountFromServer(
            collection(db, 'chats', chatDoc.id, 'messages')
          );
          messageCount = countSnap.data().count;
        } catch {
          messageCount = 0;
        }

        return {
          id: chatDoc.id,
          userId: typeof data.userId === 'string' ? data.userId : '',
          title: typeof data.title === 'string' ? data.title : 'Conversation',
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
          messageCount,
        };
      })
    );

    return summaries.sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// --- Mandatory KYC Submissions & Proof Documents ---

export async function fetchOwnKycSubmission(uid: string): Promise<KycSubmission | null> {
  const safeUid = sanitizeFirestoreId(uid);
  const path = `kycSubmissions/${safeUid}`;
  try {
    const snap = await getDoc(doc(db, 'kycSubmissions', safeUid));
    if (!snap.exists()) return null;
    return mapKycSubmissionDoc(snap.id, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeOwnKycSubmission(
  uid: string,
  onData: (submission: KycSubmission | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const safeUid = sanitizeFirestoreId(uid);
  const path = `kycSubmissions/${safeUid}`;
  return onSnapshot(
    doc(db, 'kycSubmissions', safeUid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
      } else {
        onData(mapKycSubmissionDoc(snap.id, snap.data()));
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function fetchKycDocuments(uid: string): Promise<KycDocumentRecord[]> {
  const safeUid = sanitizeFirestoreId(uid);
  const path = `kycSubmissions/${safeUid}/documents`;
  try {
    const snap = await getDocs(
      query(collection(db, 'kycSubmissions', safeUid, 'documents'), limit(10))
    );
    const records: KycDocumentRecord[] = [];
    for (const d of snap.docs) {
      const parsed = mapKycDocumentDoc(d.id, d.data());
      if (parsed) records.push(parsed);
    }
    return records;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function uploadKycDocument(
  uid: string,
  docKey: KycDocumentKey,
  file: PreparedProofFile
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const path = `kycSubmissions/${safeUid}/documents/${docKey}`;
  try {
    await setDoc(doc(db, 'kycSubmissions', safeUid, 'documents', docKey), {
      docKey,
      fileName: truncateText(file.fileName, 200) || `${docKey}.pdf`,
      mimeType: file.mimeType,
      sizeBytes: Math.round(file.sizeBytes),
      dataUrl: file.dataUrl,
      uploadedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface SubmitKycApplicationInput {
  userId: string;
  email: string;
  isResubmission: boolean;
  existingUploadedDocs: KycDocumentKey[];
  applyingAs: KycApplyingAs;
  // Step 1
  fullName: string;
  dateOfBirth: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  // Step 2
  aadhaarNumber: string;
  panNumber: string;
  // Step 3
  bankAccountHolderName: string;
  bankName: string;
  bankAccountNumber: string;
  bankIfsc: string;
  // Step 4 (Organizer only)
  firmName: string;
  registrationNumber: string;
  gstNumber: string;
  officeAddress: string;
  yearsOfExperience: number | null;
  references: KycReference[];
  // Step 5 (Member only)
  occupation: string;
  incomeRange: string;
  nomineeName: string;
  nomineeRelationship: string;
  nomineePhone: string;
  // Newly uploaded / replaced proof files
  files: Partial<Record<KycDocumentKey, PreparedProofFile>>;
}

/**
 * Uploads any new/replaced KYC proof documents to kycSubmissions/{uid}/documents/{docKey},
 * then atomically writes kycSubmissions/{uid}, updates users/{uid}.kycStatus = "pending",
 * and (when applyingAs === "organizer") creates/updates organizerRequests/{uid} in the same batch.
 */
export async function submitKycApplication(input: SubmitKycApplicationInput): Promise<void> {
  const safeUid = sanitizeFirestoreId(input.userId);
  const path = `kycSubmissions/${safeUid}`;

  const docEntries = Object.entries(input.files).filter(
    (entry): entry is [KycDocumentKey, PreparedProofFile] => Boolean(entry[1])
  );

  // Upload each proof file sequentially/concurrently to its dedicated isolated subcollection doc
  await Promise.all(
    docEntries.map(([docKey, file]) => uploadKycDocument(safeUid, docKey, file))
  );

  const mergedDocKeys = Array.from(
    new Set<KycDocumentKey>([
      ...input.existingUploadedDocs,
      ...docEntries.map(([key]) => key),
    ])
  );

  const cleanRefs =
    input.applyingAs === 'organizer'
      ? input.references.slice(0, 2).map((ref) => ({
          name: truncateText(ref.name, 120),
          phone: truncateText(ref.phone, 30),
          relationship: truncateText(ref.relationship, 60),
        }))
      : [];

  const cleanYears =
    input.applyingAs === 'organizer' &&
    typeof input.yearsOfExperience === 'number' &&
    !Number.isNaN(input.yearsOfExperience)
      ? Math.max(0, Math.min(80, Math.round(input.yearsOfExperience)))
      : null;

  const basePayload = {
    userId: safeUid,
    email: truncateText(input.email, 254),
    applyingAs: input.applyingAs,
    status: 'pending' as const,
    fullName: truncateText(input.fullName, 120),
    dateOfBirth: truncateText(input.dateOfBirth, 20),
    phone: truncateText(input.phone, 30),
    address: truncateText(input.address, 300),
    city: truncateText(input.city, 80),
    state: truncateText(input.state, 80),
    pincode: truncateText(input.pincode, 6),
    aadhaarNumber: input.aadhaarNumber.replace(/\D/g, '').slice(0, 12),
    panNumber: input.panNumber.trim().toUpperCase().slice(0, 10),
    bankAccountHolderName: truncateText(input.bankAccountHolderName, 120),
    bankName: truncateText(input.bankName, 120),
    bankAccountNumber: truncateText(input.bankAccountNumber, 30),
    bankIfsc: input.bankIfsc.trim().toUpperCase().slice(0, 11),
    firmName: input.applyingAs === 'organizer' ? truncateText(input.firmName, 150) : '',
    registrationNumber:
      input.applyingAs === 'organizer' ? truncateText(input.registrationNumber, 100) : '',
    gstNumber:
      input.applyingAs === 'organizer'
        ? truncateText(input.gstNumber, 15).toUpperCase()
        : '',
    officeAddress:
      input.applyingAs === 'organizer' ? truncateText(input.officeAddress, 300) : '',
    yearsOfExperience: cleanYears,
    references: cleanRefs,
    occupation: input.applyingAs === 'member' ? truncateText(input.occupation, 120) : '',
    incomeRange: input.applyingAs === 'member' ? truncateText(input.incomeRange, 60) : '',
    nomineeName: input.applyingAs === 'member' ? truncateText(input.nomineeName, 120) : '',
    nomineeRelationship:
      input.applyingAs === 'member' ? truncateText(input.nomineeRelationship, 60) : '',
    nomineePhone: input.applyingAs === 'member' ? truncateText(input.nomineePhone, 30) : '',
    uploadedDocuments: mergedDocKeys,
    requestedDocuments: [] as KycDocumentKey[],
    adminMessage: '',
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    const kycRef = doc(db, 'kycSubmissions', safeUid);

    if (input.isResubmission) {
      // Preserve submittedAt, reviewedAt, reviewedBy per Firestore rules
      batch.update(kycRef, basePayload);
    } else {
      batch.set(kycRef, {
        ...basePayload,
        submittedAt: serverTimestamp(),
        reviewedAt: null,
        reviewedBy: null,
      });
    }

    batch.update(doc(db, 'users', safeUid), {
      kycStatus: 'pending',
    });

    if (input.applyingAs === 'organizer') {
      batch.set(doc(db, 'organizerRequests', safeUid), {
        userId: safeUid,
        name: truncateText(input.fullName, 120),
        email: truncateText(input.email, 254),
        phone: truncateText(input.phone, 30),
        businessName: truncateText(input.firmName, 150),
        registrationNumber: truncateText(input.registrationNumber, 100),
        gstNumber: truncateText(input.gstNumber, 15).toUpperCase(),
        officeAddress: truncateText(input.officeAddress, 300),
        yearsOfExperience: cleanYears,
        references: cleanRefs,
        status: 'pending',
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface UpgradeApprovedMemberToOrganizerInput {
  userId: string;
  name: string;
  email: string;
  phone: string;
  existingUploadedDocs: KycDocumentKey[];
  firmName: string;
  registrationNumber: string;
  gstNumber: string;
  officeAddress: string;
  yearsOfExperience: number;
  references: KycReference[];
  registrationCertFile?: PreparedProofFile;
}

/**
 * Used on /become-organizer by a member whose KYC is already approved.
 * Uploads the Chit Fund registration certificate PDF, attaches Step 4 organizer details
 * to kycSubmissions/{uid} (keeping KYC status approved), and submits organizerRequests/{uid}.
 */
export async function submitOrganizerUpgradeFromApprovedMember(
  input: UpgradeApprovedMemberToOrganizerInput
): Promise<void> {
  const safeUid = sanitizeFirestoreId(input.userId);
  const path = `organizerRequests/${safeUid}`;

  if (input.registrationCertFile) {
    await uploadKycDocument(safeUid, 'registrationCertPdf', input.registrationCertFile);
  }

  const mergedDocKeys = Array.from(
    new Set<KycDocumentKey>([
      ...input.existingUploadedDocs,
      ...(input.registrationCertFile ? (['registrationCertPdf'] as KycDocumentKey[]) : []),
    ])
  );

  const cleanRefs = input.references.slice(0, 2).map((ref) => ({
    name: truncateText(ref.name, 120),
    phone: truncateText(ref.phone, 30),
    relationship: truncateText(ref.relationship, 60),
  }));

  const cleanYears = Math.max(0, Math.min(80, Math.round(input.yearsOfExperience)));

  try {
    const batch = writeBatch(db);

    batch.update(doc(db, 'kycSubmissions', safeUid), {
      applyingAs: 'organizer',
      firmName: truncateText(input.firmName, 150),
      registrationNumber: truncateText(input.registrationNumber, 100),
      gstNumber: truncateText(input.gstNumber, 15).toUpperCase(),
      officeAddress: truncateText(input.officeAddress, 300),
      yearsOfExperience: cleanYears,
      references: cleanRefs,
      uploadedDocuments: mergedDocKeys,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'organizerRequests', safeUid), {
      userId: safeUid,
      name: truncateText(input.name, 120),
      email: truncateText(input.email, 254),
      phone: truncateText(input.phone, 30),
      businessName: truncateText(input.firmName, 150),
      registrationNumber: truncateText(input.registrationNumber, 100),
      gstNumber: truncateText(input.gstNumber, 15).toUpperCase(),
      officeAddress: truncateText(input.officeAddress, 300),
      yearsOfExperience: cleanYears,
      references: cleanRefs,
      status: 'pending',
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeAllKycSubmissions(
  onData: (submissions: KycSubmission[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, 'kycSubmissions'), limit(200));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => mapKycSubmissionDoc(d.id, d.data()))
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'kycSubmissions');
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

/**
 * Admin review decision for a user's KYC submission.
 * Updates kycSubmissions/{userId} and users/{userId}.kycStatus atomically.
 * Approving KYC does NOT change users/{userId}.role — organizer role promotion
 * happens exclusively via adminReviewOrganizerRequest after KYC is approved.
 */
export async function adminReviewKycSubmission(input: {
  userId: string;
  adminUid: string;
  decision: 'approved' | 'rejected' | 'needs_more_info';
  requestedDocuments?: KycDocumentKey[];
  adminMessage?: string;
}): Promise<void> {
  const safeUid = sanitizeFirestoreId(input.userId);
  const safeAdminUid = sanitizeFirestoreId(input.adminUid);
  const path = `kycSubmissions/${safeUid}`;

  const requestedDocuments =
    input.decision === 'needs_more_info'
      ? Array.from(new Set(input.requestedDocuments ?? []))
      : [];
  const adminMessage = truncateText(input.adminMessage ?? '', 1000);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'kycSubmissions', safeUid), {
      status: input.decision,
      requestedDocuments,
      adminMessage,
      updatedAt: serverTimestamp(),
      reviewedAt: serverTimestamp(),
      reviewedBy: safeAdminUid,
    });

    batch.update(doc(db, 'users', safeUid), {
      kycStatus: input.decision,
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Transactional Email Logs (Admin Read-Only + Resend Callable) ---

function mapEmailLogDoc(id: string, data: Record<string, unknown>): EmailLogRecord {
  const status: EmailLogStatus =
    data.status === 'sent' || data.status === 'failed' ? data.status : 'pending';
  return {
    id,
    to: typeof data.to === 'string' ? data.to : '',
    subject: typeof data.subject === 'string' ? data.subject : '',
    templateId: typeof data.templateId === 'string' ? data.templateId : '',
    userId: typeof data.userId === 'string' ? data.userId : null,
    status,
    error: typeof data.error === 'string' ? data.error : '',
    attempts: typeof data.attempts === 'number' ? data.attempts : 0,
    createdAt: toIsoString(data.createdAt),
    sentAt: data.sentAt ? toIsoString(data.sentAt) : null,
  };
}

export function subscribeEmailLogs(
  onData: (logs: EmailLogRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, 'emailLogs'), limit(200));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => mapEmailLogDoc(d.id, d.data()))
        .sort(
          (a, b) =>
            new Date(b.sentAt || b.createdAt).getTime() -
            new Date(a.sentAt || a.createdAt).getTime()
        );
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'emailLogs');
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

/**
 * Calls the admin-only 2nd gen callable Cloud Function to resend a failed email log entry.
 */
export async function adminResendFailedEmail(eventKey: string): Promise<void> {
  const safeKey = sanitizeFirestoreId(eventKey);
  const resendCallable = httpsCallable<{ eventKey: string }, { ok: boolean }>(
    functions,
    'resendFailedEmail'
  );
  await resendCallable({ eventKey: safeKey });
}


