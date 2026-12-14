import {
  collection,
  collectionGroup,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import {
  MAX_COMMISSION_PERCENT,
  buildDrawResultHashPayload,
  buildLotteryHmacMessage,
  selectUnbiasedIndexAsync,
} from '../../shared/chitMath';
import type { Group } from '../types/dashboard';
import type {
  AuctionType,
  Draw,
  DrawAttendance,
  DrawBid,
  DrawConfig,
  DrawLog,
  DrawMethodUsed,
  DrawMinutesRecord,
  DrawMode,
  DrawStatus,
  DrawVerificationResult,
  PublicLeaderboard,
} from '../types/draws';
import { db, functions, toIsoString } from './firebase';

// --- Default Config Helper ---

export function createDefaultDrawConfig(group?: Group | null): DrawConfig {
  const safeCommission = Math.min(
    MAX_COMMISSION_PERCENT,
    Math.max(0, Number(group?.commissionPercent ?? 5))
  );
  return {
    mode: 'auction',
    schedule: {
      ruleType: 'day_of_month',
      dayOfMonth: 5,
      nthWeek: 1,
      weekday: 6,
      timeIst: '18:00',
      frequency: 'monthly',
    },
    auction: {
      type: 'open',
      durationMinutes: 30,
      minBidStepRupees: 500,
      maxDiscountPercent: 40,
      startingDiscountRupees: 0,
      antiSnipeExtensionMinutes: 3,
      tieBreak: 'earliest_bid',
    },
    lottery: {
      eligibleRule: 'non_prized_and_upto_date',
    },
    noBidFallback: 'lottery',
    quorumWitnesses: 2,
    commissionPercent: safeCommission,
    attendanceWindowMinutes: 15,
    quorumGraceMinutes: 15,
    autoConfirm: true,
    lockedAfterFirstDraw: true,
  };
}

// --- Converters ---

function parseDrawStatus(val: unknown): DrawStatus {
  const valid: DrawStatus[] = [
    'scheduled',
    'attendance_open',
    'bidding_open',
    'closed',
    'drawn',
    'settled',
    'postponed_no_quorum',
    'postponed_no_bids',
    'voided',
  ];
  return typeof val === 'string' && valid.includes(val as DrawStatus)
    ? (val as DrawStatus)
    : 'scheduled';
}

function parseDrawMode(val: unknown): DrawMode {
  return val === 'lottery' || val === 'fixed_order' ? val : 'auction';
}

function parseAuctionType(val: unknown): AuctionType {
  return val === 'sealed' ? 'sealed' : 'open';
}

function parseMethodUsed(val: unknown): DrawMethodUsed | null {
  const valid: DrawMethodUsed[] = [
    'auction',
    'lottery',
    'tie_lottery',
    'no_bid_lottery',
    'last_member',
    'fixed_order',
    'manual_organizer',
  ];
  return typeof val === 'string' && valid.includes(val as DrawMethodUsed)
    ? (val as DrawMethodUsed)
    : null;
}

export function mapDrawDoc(
  groupId: string,
  id: string,
  data: Record<string, unknown>
): Draw {
  return {
    id,
    groupId: typeof data.groupId === 'string' && data.groupId ? data.groupId : groupId,
    groupName: typeof data.groupName === 'string' ? data.groupName : undefined,
    month: Number(data.month ?? id) || 1,
    mode: parseDrawMode(data.mode),
    auctionType: parseAuctionType(data.auctionType),
    status: parseDrawStatus(data.status),
    scheduledAt: toIsoString(data.scheduledAt),
    attendanceOpensAt: toIsoString(data.attendanceOpensAt),
    opensAt: toIsoString(data.opensAt),
    closesAt: toIsoString(data.closesAt),
    extendedCount: Number(data.extendedCount ?? 0) || 0,
    quorumRequired: Number(data.quorumRequired ?? 2) || 2,
    quorumMet: data.quorumMet === true,
    witnessIds: Array.isArray(data.witnessIds)
      ? data.witnessIds.filter((v): v is string => typeof v === 'string')
      : [],
    eligibleMemberIds: Array.isArray(data.eligibleMemberIds)
      ? data.eligibleMemberIds.filter((v): v is string => typeof v === 'string')
      : [],
    seatMap:
      data.seatMap && typeof data.seatMap === 'object'
        ? (data.seatMap as Record<string, number>)
        : {},
    commitHash: typeof data.commitHash === 'string' ? data.commitHash : '',
    revealedSeed: typeof data.revealedSeed === 'string' ? data.revealedSeed : null,
    resultHash: typeof data.resultHash === 'string' ? data.resultHash : null,
    winnerId: typeof data.winnerId === 'string' ? data.winnerId : null,
    winnerName: typeof data.winnerName === 'string' ? data.winnerName : null,
    winningDiscount: typeof data.winningDiscount === 'number' ? data.winningDiscount : null,
    grossChitAmount: typeof data.grossChitAmount === 'number' ? data.grossChitAmount : null,
    netChitAmount: typeof data.netChitAmount === 'number' ? data.netChitAmount : null,
    foremanCommission: typeof data.foremanCommission === 'number' ? data.foremanCommission : null,
    distributableDiscount:
      typeof data.distributableDiscount === 'number' ? data.distributableDiscount : null,
    shareOfDiscountPerMember:
      typeof data.shareOfDiscountPerMember === 'number' ? data.shareOfDiscountPerMember : null,
    remainderRupees: typeof data.remainderRupees === 'number' ? data.remainderRupees : null,
    netPaymentPerMember:
      typeof data.netPaymentPerMember === 'number' ? data.netPaymentPerMember : null,
    hasCommissionShortfall: data.hasCommissionShortfall === true,
    commissionShortfallRupees: Number(data.commissionShortfallRupees ?? 0) || 0,
    methodUsed: parseMethodUsed(data.methodUsed),
    settledAt: data.settledAt ? toIsoString(data.settledAt) : null,
    minutesPdfUrl: typeof data.minutesPdfUrl === 'string' ? data.minutesPdfUrl : null,
    minutesStoredInFirestore: data.minutesStoredInFirestore === true,
    voidReason: typeof data.voidReason === 'string' ? data.voidReason : null,
    voidedBy: typeof data.voidedBy === 'string' ? data.voidedBy : null,
    voidedAt: data.voidedAt ? toIsoString(data.voidedAt) : null,
    stuckFlagged: data.stuckFlagged === true,
    settlementError: typeof data.settlementError === 'string' ? data.settlementError : null,
    awaitingOrganizerConfirmation: data.awaitingOrganizerConfirmation === true,
    bidCount: Number(data.bidCount ?? 0) || 0,
    manualFallback: data.manualFallback === true,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

// --- Automation Deployment Probe & Server Time Sync ---

export interface AutomationStatus {
  deployed: boolean;
  serverOffsetMs: number;
  checkedAt: number;
}

let cachedAutomationStatus: AutomationStatus | null = null;

export async function probeDrawAutomation(forceRefresh = false): Promise<AutomationStatus> {
  const now = Date.now();
  if (!forceRefresh && cachedAutomationStatus && now - cachedAutomationStatus.checkedAt < 60_000) {
    return cachedAutomationStatus;
  }

  try {
    const fn = httpsCallable<Record<string, never>, { serverTimeMs: number; automationDeployed?: boolean }>(
      functions,
      'getServerTime'
    );
    const res = await Promise.race([
      fn({}),
      new Promise<never>((_, reject) =>
        window.setTimeout(() => reject(new Error('timeout')), 5000)
      ),
    ]);
    const serverTimeMs = Number(res.data?.serverTimeMs);
    if (Number.isFinite(serverTimeMs) && serverTimeMs > 0) {
      cachedAutomationStatus = {
        deployed: true,
        serverOffsetMs: serverTimeMs - Date.now(),
        checkedAt: Date.now(),
      };
      return cachedAutomationStatus;
    }
  } catch {
    // Cloud Functions are not deployed or unreachable -> fall back cleanly to manual organizer flow
  }

  cachedAutomationStatus = {
    deployed: false,
    serverOffsetMs: 0,
    checkedAt: Date.now(),
  };
  return cachedAutomationStatus;
}

// --- Group Draw Settings Persistence ---

export async function saveGroupDrawConfig(groupId: string, config: DrawConfig): Promise<void> {
  if (
    !Number.isFinite(config.commissionPercent) ||
    config.commissionPercent < 0 ||
    config.commissionPercent > MAX_COMMISSION_PERCENT
  ) {
    throw new Error(`Foreman commission must be between 0% and ${MAX_COMMISSION_PERCENT}%.`);
  }

  const sanitized: DrawConfig = {
    mode: config.mode,
    schedule: {
      ruleType: config.schedule.ruleType,
      dayOfMonth: Math.min(28, Math.max(1, Math.round(config.schedule.dayOfMonth || 5))),
      nthWeek: Math.min(4, Math.max(1, Math.round(config.schedule.nthWeek || 1))),
      weekday: Math.min(6, Math.max(0, Math.round(config.schedule.weekday ?? 6))),
      timeIst: config.schedule.timeIst || '18:00',
      frequency: 'monthly',
    },
    auction: {
      type: config.auction.type === 'sealed' ? 'sealed' : 'open',
      durationMinutes: Math.min(1440, Math.max(5, Math.round(config.auction.durationMinutes || 30))),
      minBidStepRupees: Math.max(1, Math.round(config.auction.minBidStepRupees || 500)),
      maxDiscountPercent: Math.min(100, Math.max(1, Number(config.auction.maxDiscountPercent || 40))),
      startingDiscountRupees: Math.max(0, Math.round(config.auction.startingDiscountRupees || 0)),
      antiSnipeExtensionMinutes: Math.min(
        30,
        Math.max(0, Math.round(config.auction.antiSnipeExtensionMinutes ?? 3))
      ),
      tieBreak: config.auction.tieBreak === 'lottery' ? 'lottery' : 'earliest_bid',
    },
    lottery: {
      eligibleRule:
        config.lottery.eligibleRule === 'non_prized_all'
          ? 'non_prized_all'
          : 'non_prized_and_upto_date',
    },
    noBidFallback: config.noBidFallback,
    quorumWitnesses: Math.min(20, Math.max(1, Math.round(config.quorumWitnesses || 2))),
    commissionPercent: Number(config.commissionPercent),
    attendanceWindowMinutes: Math.min(
      180,
      Math.max(1, Math.round(config.attendanceWindowMinutes || 15))
    ),
    quorumGraceMinutes: Math.min(120, Math.max(1, Math.round(config.quorumGraceMinutes || 15))),
    autoConfirm: config.autoConfirm !== false,
    lockedAfterFirstDraw: config.lockedAfterFirstDraw !== false,
  };

  if (config.fixedOrderMemberIds && config.fixedOrderMemberIds.length > 0) {
    sanitized.fixedOrderMemberIds = config.fixedOrderMemberIds;
  }

  await updateDoc(doc(db, 'groups', groupId), {
    drawConfig: sanitized,
    commissionPercent: sanitized.commissionPercent,
  });
}

// --- Real-Time Listeners ---

export function subscribeGroupDraws(
  groupId: string,
  onData: (draws: Draw[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const ref = collection(db, 'groups', groupId, 'draws');
  return onSnapshot(
    ref,
    (snap) => {
      const rows = snap.docs
        .map((d) => mapDrawDoc(groupId, d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.month - a.month);
      onData(rows);
    },
    (err) => onError?.(err)
  );
}

export function subscribeDrawLeaderboard(
  groupId: string,
  month: number,
  onData: (leaderboard: PublicLeaderboard | null) => void
): Unsubscribe {
  const ref = doc(db, 'groups', groupId, 'draws', String(month), 'leaderboard', 'public');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data() as Record<string, unknown>;
      onData({
        highestDiscountRupees:
          typeof d.highestDiscountRupees === 'number' ? d.highestDiscountRupees : null,
        highestBidderLabel: typeof d.highestBidderLabel === 'string' ? d.highestBidderLabel : null,
        bidderCount: Number(d.bidderCount ?? 0) || 0,
        bidCount: Number(d.bidCount ?? 0) || 0,
        auctionType: d.auctionType === 'sealed' ? 'sealed' : 'open',
        recentBids: Array.isArray(d.recentBids)
          ? (d.recentBids as PublicLeaderboard['recentBids'])
          : [],
        updatedAt: toIsoString(d.updatedAt),
      });
    },
    () => onData(null)
  );
}

export function subscribeMyBid(
  groupId: string,
  month: number,
  uid: string,
  onData: (bid: DrawBid | null) => void
): Unsubscribe {
  const ref = doc(db, 'groups', groupId, 'draws', String(month), 'bids', uid);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data() as Record<string, unknown>;
      onData({
        id: snap.id,
        memberId: typeof d.memberId === 'string' ? d.memberId : snap.id,
        memberLabel: typeof d.memberLabel === 'string' ? d.memberLabel : 'Member',
        memberName: typeof d.memberName === 'string' ? d.memberName : undefined,
        discountRupees: Number(d.discountRupees ?? 0) || 0,
        placedAt: toIsoString(d.placedAt),
        status:
          d.status === 'outbid' || d.status === 'won' || d.status === 'withdrawn'
            ? d.status
            : 'active',
      });
    },
    () => onData(null)
  );
}

export function subscribeClosedDrawBids(
  groupId: string,
  month: number,
  onData: (bids: DrawBid[]) => void
): Unsubscribe {
  const ref = collection(db, 'groups', groupId, 'draws', String(month), 'bids');
  return onSnapshot(
    ref,
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            memberId: typeof data.memberId === 'string' ? data.memberId : d.id,
            memberLabel: typeof data.memberLabel === 'string' ? data.memberLabel : 'Member',
            memberName: typeof data.memberName === 'string' ? data.memberName : undefined,
            discountRupees: Number(data.discountRupees ?? 0) || 0,
            placedAt: toIsoString(data.placedAt),
            status:
              data.status === 'outbid' || data.status === 'won' || data.status === 'withdrawn'
                ? data.status
                : 'active',
          } satisfies DrawBid;
        })
        .sort((a, b) => b.discountRupees - a.discountRupees);
      onData(list);
    },
    () => onData([])
  );
}

export function subscribeDrawAttendance(
  groupId: string,
  month: number,
  onData: (records: DrawAttendance[]) => void
): Unsubscribe {
  const ref = collection(db, 'groups', groupId, 'draws', String(month), 'attendance');
  return onSnapshot(
    ref,
    (snap) => {
      const list = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          memberId: typeof data.memberId === 'string' ? data.memberId : d.id,
          memberName: typeof data.memberName === 'string' ? data.memberName : 'Member',
          isWitness: data.isWitness === true,
          confirmedAt: toIsoString(data.confirmedAt),
        } satisfies DrawAttendance;
      });
      onData(list);
    },
    () => onData([])
  );
}

export function subscribeDrawMinutes(
  groupId: string,
  month: number,
  onData: (minutes: DrawMinutesRecord | null) => void
): Unsubscribe {
  const ref = doc(db, 'groups', groupId, 'draws', String(month), 'minutes', 'record');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(snap.data() as DrawMinutesRecord);
    },
    () => onData(null)
  );
}

export function subscribeGroupDrawLogs(
  groupId: string,
  onData: (logs: DrawLog[]) => void
): Unsubscribe {
  const ref = query(collection(db, 'groups', groupId, 'drawLogs'), limit(100));
  return onSnapshot(
    ref,
    (snap) => {
      const rows = snap.docs
        .map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            groupId: typeof data.groupId === 'string' ? data.groupId : groupId,
            groupName: typeof data.groupName === 'string' ? data.groupName : undefined,
            month: Number(data.month ?? 0) || 0,
            event: (typeof data.event === 'string' ? data.event : 'scheduled') as DrawLog['event'],
            actorId: typeof data.actorId === 'string' ? data.actorId : 'system',
            actorRole:
              data.actorRole === 'organizer' ||
              data.actorRole === 'admin' ||
              data.actorRole === 'member'
                ? data.actorRole
                : 'system',
            details: typeof data.details === 'string' ? data.details : '',
            createdAt: toIsoString(data.createdAt),
          } satisfies DrawLog;
        })
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(rows);
    },
    () => onData([])
  );
}

export function subscribeAdminAllDraws(
  onData: (draws: Draw[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collectionGroup(db, 'draws'), limit(250));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data() as Record<string, unknown>;
          const parentGroupId = d.ref.parent.parent?.id ?? String(data.groupId ?? '');
          return mapDrawDoc(parentGroupId, d.id, data);
        })
        .sort((a, b) => (b.scheduledAt || '').localeCompare(a.scheduledAt || ''));
      onData(list);
    },
    (err) => onError?.(err)
  );
}

export function subscribeAdminAllDrawLogs(
  onData: (logs: DrawLog[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collectionGroup(db, 'drawLogs'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data() as Record<string, unknown>;
          const parentGroupId = d.ref.parent.parent?.id ?? String(data.groupId ?? '');
          return {
            id: d.id,
            groupId: typeof data.groupId === 'string' ? data.groupId : parentGroupId,
            groupName: typeof data.groupName === 'string' ? data.groupName : undefined,
            month: Number(data.month ?? 0) || 0,
            event: (typeof data.event === 'string' ? data.event : 'scheduled') as DrawLog['event'],
            actorId: typeof data.actorId === 'string' ? data.actorId : 'system',
            actorRole:
              data.actorRole === 'organizer' ||
              data.actorRole === 'admin' ||
              data.actorRole === 'member'
                ? data.actorRole
                : 'system',
            details: typeof data.details === 'string' ? data.details : '',
            createdAt: toIsoString(data.createdAt),
          } satisfies DrawLog;
        })
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(list);
    },
    (err) => onError?.(err)
  );
}

// --- Cloud Function Callables ---

export async function callScheduleDraw(params: {
  groupId: string;
  month: number;
  scheduledAt: string;
  mode?: DrawMode;
  auctionType?: AuctionType;
}): Promise<{ ok: boolean; commitHash: string; eligibleCount: number }> {
  const fn = httpsCallable<
    typeof params,
    { ok: boolean; commitHash: string; eligibleCount: number }
  >(functions, 'scheduleDraw');
  const res = await fn(params);
  return res.data;
}

export async function callPlaceBid(params: {
  groupId: string;
  month: number;
  discountRupees: number;
}): Promise<{
  ok: boolean;
  discountRupees: number;
  memberLabel: string;
  extended: boolean;
  closesAt: string;
}> {
  const fn = httpsCallable<
    typeof params,
    {
      ok: boolean;
      discountRupees: number;
      memberLabel: string;
      extended: boolean;
      closesAt: string;
    }
  >(functions, 'placeBid');
  const res = await fn(params);
  return res.data;
}

export async function callWithdrawBid(params: {
  groupId: string;
  month: number;
}): Promise<{ ok: boolean }> {
  const fn = httpsCallable<typeof params, { ok: boolean }>(functions, 'withdrawBid');
  const res = await fn(params);
  return res.data;
}

export async function callJoinWitnessList(params: {
  groupId: string;
  month: number;
}): Promise<{ quorumMet: boolean; witnessCount: number }> {
  const fn = httpsCallable<typeof params, { quorumMet: boolean; witnessCount: number }>(
    functions,
    'joinWitnessList'
  );
  const res = await fn(params);
  return res.data;
}

export async function callConfirmAttendance(params: {
  groupId: string;
  month: number;
  asWitness?: boolean;
}): Promise<{ quorumMet: boolean; witnessCount: number }> {
  const fn = httpsCallable<typeof params, { quorumMet: boolean; witnessCount: number }>(
    functions,
    'confirmAttendance'
  );
  const res = await fn(params);
  return res.data;
}

export async function confirmAttendanceDirectFallback(params: {
  groupId: string;
  month: number;
  memberId: string;
  memberName: string;
  isWitness: boolean;
}): Promise<void> {
  const ref = doc(
    db,
    'groups',
    params.groupId,
    'draws',
    String(params.month),
    'attendance',
    params.memberId
  );
  await setDoc(ref, {
    memberId: params.memberId,
    memberName: params.memberName,
    isWitness: params.isWitness,
    confirmedAt: serverTimestamp(),
  });
}

export async function callRunDrawNow(params: {
  groupId: string;
  month: number;
  manualMode?: boolean;
}): Promise<{ ok: boolean }> {
  const fn = httpsCallable<typeof params, { ok: boolean }>(functions, 'runDrawNow');
  const res = await fn(params);
  return res.data;
}

export async function callExtendDraw(params: {
  groupId: string;
  month: number;
  minutes: number;
}): Promise<{ ok: boolean; closesAt: string }> {
  const fn = httpsCallable<typeof params, { ok: boolean; closesAt: string }>(
    functions,
    'extendDraw'
  );
  const res = await fn(params);
  return res.data;
}

export async function callPostponeDraw(params: {
  groupId: string;
  month: number;
  reason: string;
  newScheduledAt?: string;
}): Promise<{ ok: boolean }> {
  const fn = httpsCallable<typeof params, { ok: boolean }>(functions, 'postponeDraw');
  const res = await fn(params);
  return res.data;
}

export async function callConfirmDrawSettlement(params: {
  groupId: string;
  month: number;
}): Promise<{ ok: boolean }> {
  const fn = httpsCallable<typeof params, { ok: boolean }>(functions, 'confirmDrawSettlement');
  const res = await fn(params);
  return res.data;
}

export async function callVoidDraw(params: {
  groupId: string;
  month: number;
  reason: string;
}): Promise<{ ok: boolean }> {
  const fn = httpsCallable<typeof params, { ok: boolean }>(functions, 'voidDraw');
  const res = await fn(params);
  return res.data;
}

// --- Client-Side Cryptographic Commit-Reveal Verification (Web Crypto API) ---

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().toLowerCase();
  if (clean.length % 2 !== 0 || !/^[0-9a-f]+$/.test(clean)) {
    return new Uint8Array(0);
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function sha256Hex(data: Uint8Array): Promise<string> {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const hashBuffer = await crypto.subtle.digest('SHA-256', copy.buffer);
  return bytesToHex(new Uint8Array(hashBuffer));
}

/**
 * Independently recomputes the SHA-256 commitHash, unbiased HMAC-SHA256 lottery winner
 * (when a lottery method was used), and canonical SHA-256 resultHash directly in the user's browser.
 */
export async function verifyDrawCommitReveal(draw: Draw): Promise<DrawVerificationResult> {
  if (!draw.commitHash || !draw.revealedSeed) {
    return {
      verified: false,
      commitMatches: false,
      winnerMatches: false,
      resultHashMatches: false,
      computedCommitHash: '',
      computedResultHash: '',
      computedWinnerIndex: null,
      computedWinnerId: null,
      explanation: 'Seed has not been revealed yet. Verification is available once the draw is complete.',
    };
  }

  const seedBytes = hexToBytes(draw.revealedSeed);
  const computedCommitHash = seedBytes.length > 0 ? await sha256Hex(seedBytes) : '';
  const commitMatches =
    computedCommitHash.length > 0 &&
    computedCommitHash.toLowerCase() === draw.commitHash.toLowerCase();

  let computedWinnerIndex: number | null = null;
  let computedWinnerId: string | null = draw.winnerId;
  let winnerMatches = true;

  const isLotteryMethod =
    draw.methodUsed === 'lottery' || draw.methodUsed === 'no_bid_lottery';

  if (isLotteryMethod && draw.eligibleMemberIds.length > 0 && seedBytes.length > 0) {
    const sortedCandidates = [...draw.eligibleMemberIds].sort((a, b) => a.localeCompare(b));
    const seedCopy = new Uint8Array(seedBytes.byteLength);
    seedCopy.set(seedBytes);
    const hmacKey = await crypto.subtle.importKey(
      'raw',
      seedCopy.buffer,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const encoder = new TextEncoder();
    const selection = await selectUnbiasedIndexAsync(sortedCandidates.length, async (counter) => {
      const msg = buildLotteryHmacMessage(draw.groupId, draw.month, sortedCandidates.length, counter);
      const msgBytes = encoder.encode(msg);
      const sig = await crypto.subtle.sign('HMAC', hmacKey, msgBytes);
      return new Uint8Array(sig);
    });
    computedWinnerIndex = selection.index;
    computedWinnerId = sortedCandidates[selection.index];
    winnerMatches = computedWinnerId === draw.winnerId;
  }

  let computedResultHash = '';
  let resultHashMatches = true;
  if (draw.resultHash && draw.winnerId && draw.methodUsed) {
    const payload = buildDrawResultHashPayload({
      groupId: draw.groupId,
      month: draw.month,
      methodUsed: draw.methodUsed,
      winnerId: draw.winnerId,
      winningDiscount: draw.winningDiscount ?? 0,
      netChitAmount: draw.netChitAmount ?? 0,
      shareOfDiscountPerMember: draw.shareOfDiscountPerMember ?? 0,
      commission: draw.foremanCommission ?? 0,
      commitHash: draw.commitHash,
      revealedSeed: draw.revealedSeed,
      eligibleMemberIds: draw.eligibleMemberIds,
    });
    computedResultHash = await sha256Hex(new TextEncoder().encode(payload));
    resultHashMatches = computedResultHash.toLowerCase() === draw.resultHash.toLowerCase();
  }

  const verified = commitMatches && winnerMatches && resultHashMatches;
  const explanation = verified
    ? isLotteryMethod
      ? 'SHA-256(revealed seed) matches the pre-published commit hash, the unbiased HMAC-SHA256 lottery index matches the recorded winner, and the final result hash is intact.'
      : 'SHA-256(revealed seed) matches the pre-published commit hash and the canonical settlement result hash is intact.'
    : 'One or more cryptographic checks did not match the stored draw record. Contact an administrator to review the draw audit log.';

  return {
    verified,
    commitMatches,
    winnerMatches,
    resultHashMatches,
    computedCommitHash,
    computedResultHash,
    computedWinnerIndex,
    computedWinnerId,
    explanation,
  };
}
