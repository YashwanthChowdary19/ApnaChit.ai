/**
 * Domain types for the ApnaChit automated Auction & Lottery (Draw) system.
 */

export type DrawMode = 'auction' | 'lottery' | 'fixed_order';

export type AuctionType = 'open' | 'sealed';

export type TieBreakRule = 'earliest_bid' | 'lottery';

export type NoBidFallback = 'lottery' | 'reschedule_24h' | 'foreman_decides';

export type LotteryEligibleRule = 'non_prized_and_upto_date' | 'non_prized_all';

export type ScheduleRuleType = 'day_of_month' | 'nth_weekday';

export interface DrawScheduleConfig {
  ruleType: ScheduleRuleType;
  /** 1..28 when ruleType === 'day_of_month'. */
  dayOfMonth: number;
  /** 1..4 (1st..4th) when ruleType === 'nth_weekday'. */
  nthWeek?: number;
  /** 0 (Sun) .. 6 (Sat) when ruleType === 'nth_weekday'. */
  weekday?: number;
  /** 24-hour IST time string "HH:mm", e.g. "18:00". */
  timeIst: string;
  frequency: 'monthly';
}

export interface AuctionSettings {
  type: AuctionType;
  /** Duration of the bidding window in minutes (5..1440). */
  durationMinutes: number;
  /** Minimum integer rupee increment between bids. */
  minBidStepRupees: number;
  /** Maximum allowed discount as % of gross chit amount (e.g. 40%). */
  maxDiscountPercent: number;
  /** Opening discount floor in integer rupees. */
  startingDiscountRupees: number;
  /** Minutes extended if a bid arrives within the final N minutes (default 3, max 5 extensions). */
  antiSnipeExtensionMinutes: number;
  tieBreak: TieBreakRule;
}

export interface LotterySettings {
  eligibleRule: LotteryEligibleRule;
}

export interface DrawConfig {
  mode: DrawMode;
  schedule: DrawScheduleConfig;
  auction: AuctionSettings;
  lottery: LotterySettings;
  noBidFallback: NoBidFallback;
  /** Minimum witnesses required (default 2, statutory Chit Funds Act requirement). */
  quorumWitnesses: number;
  /** Foreman commission percentage (capped strictly <= 7%). */
  commissionPercent: number;
  /** Minutes before scheduledAt to open attendance & witness check-in (default 15). */
  attendanceWindowMinutes: number;
  /** Grace minutes after scheduledAt to wait for quorum before postponing (default 15). */
  quorumGraceMinutes: number;
  /** If true, settlement executes immediately upon draw completion; else awaits organizer confirmation. */
  autoConfirm: boolean;
  /** Fixed order user IDs when mode === 'fixed_order'. */
  fixedOrderMemberIds?: string[];
  /** Lock settings automatically once the first draw starts unless edited by an admin. */
  lockedAfterFirstDraw?: boolean;
}

export type DrawStatus =
  | 'scheduled'
  | 'attendance_open'
  | 'bidding_open'
  | 'closed'
  | 'drawn'
  | 'settled'
  | 'postponed_no_quorum'
  | 'postponed_no_bids'
  | 'voided';

export type DrawMethodUsed =
  | 'auction'
  | 'lottery'
  | 'tie_lottery'
  | 'no_bid_lottery'
  | 'last_member'
  | 'fixed_order'
  | 'manual_organizer';

export interface Draw {
  id: string;
  groupId: string;
  groupName?: string;
  month: number;
  mode: DrawMode;
  auctionType: AuctionType;
  status: DrawStatus;
  scheduledAt: string;
  attendanceOpensAt: string;
  opensAt: string;
  closesAt: string;
  extendedCount: number;
  quorumRequired: number;
  quorumMet: boolean;
  witnessIds: string[];
  eligibleMemberIds: string[];
  /** Snapshot of member seat numbers (uid -> seatNumber) for anonymised display. */
  seatMap: Record<string, number>;
  /** SHA-256 hex digest of the server-only 32-byte seed, published before draw/close. */
  commitHash: string;
  /** Hex-encoded 32-byte seed revealed only after winner selection. */
  revealedSeed: string | null;
  /** Canonical SHA-256 digest of the final draw result. */
  resultHash: string | null;
  winnerId: string | null;
  winnerName: string | null;
  winningDiscount: number | null;
  grossChitAmount: number | null;
  netChitAmount: number | null;
  foremanCommission: number | null;
  distributableDiscount: number | null;
  shareOfDiscountPerMember: number | null;
  remainderRupees: number | null;
  netPaymentPerMember: number | null;
  hasCommissionShortfall: boolean;
  commissionShortfallRupees: number;
  methodUsed: DrawMethodUsed | null;
  settledAt: string | null;
  minutesPdfUrl: string | null;
  minutesStoredInFirestore: boolean;
  voidReason: string | null;
  voidedBy: string | null;
  voidedAt: string | null;
  /** True when the draw has stayed open >15 min past closesAt and requires admin review. */
  stuckFlagged: boolean;
  /** True when settlement balance check failed and requires admin intervention. */
  settlementError: string | null;
  /** True when organizer must manually click Confirm to settle (autoConfirm === false). */
  awaitingOrganizerConfirmation: boolean;
  /** Total valid bids count (safe to display in both open and sealed auctions). */
  bidCount: number;
  /** True if run via manual organizer fallback (when Cloud Functions automation is not deployed). */
  manualFallback: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DrawBid {
  id: string;
  memberId: string;
  memberLabel: string;
  memberName?: string;
  discountRupees: number;
  placedAt: string;
  status: 'active' | 'outbid' | 'won' | 'withdrawn';
}

export interface DrawBidHistoryEntry {
  id: string;
  memberId?: string;
  memberLabel: string;
  discountRupees: number;
  action: 'placed' | 'updated' | 'withdrawn';
  createdAt: string;
}

export interface PublicLeaderboard {
  highestDiscountRupees: number | null;
  highestBidderLabel: string | null;
  bidderCount: number;
  bidCount: number;
  auctionType: AuctionType;
  recentBids: Array<{
    memberLabel: string;
    discountRupees: number;
    placedAt: string;
  }>;
  updatedAt: string;
}

export interface DrawAttendance {
  id: string;
  memberId: string;
  memberName: string;
  isWitness: boolean;
  confirmedAt: string;
}

export interface DrawLog {
  id: string;
  groupId: string;
  groupName?: string;
  month: number;
  event:
    | 'scheduled'
    | 'attendance_opened'
    | 'witness_joined'
    | 'attendance_confirmed'
    | 'bidding_opened'
    | 'bid_placed'
    | 'bid_withdrawn'
    | 'anti_snipe_extended'
    | 'closing_soon_reminder'
    | 'auction_closed'
    | 'lottery_drawn'
    | 'settled'
    | 'settlement_balance_failed'
    | 'postponed_no_quorum'
    | 'postponed_no_bids'
    | 'postponed_manual'
    | 'extended_manual'
    | 'stuck_flagged'
    | 'voided'
    | 'manual_fallback_settled';
  actorId: string;
  actorRole: 'system' | 'organizer' | 'admin' | 'member';
  details: string;
  createdAt: string;
}

export interface DrawMinutesRecord {
  groupId: string;
  groupName: string;
  organizerName: string;
  month: number;
  conductedAt: string;
  mode: DrawMode;
  methodUsed: DrawMethodUsed;
  eligibleCount: number;
  witnessNames: string[];
  attendeeNames: string[];
  winnerName: string;
  winnerId: string;
  grossChitAmount: number;
  winningDiscount: number;
  foremanCommission: number;
  distributableDiscount: number;
  shareOfDiscountPerMember: number;
  remainderRupees: number;
  netPaymentPerMember: number;
  netChitAmount: number;
  commitHash: string;
  revealedSeed: string;
  resultHash: string;
  registrarFilingNote: string;
  generatedAt: string;
}

export interface DrawVerificationResult {
  verified: boolean;
  commitMatches: boolean;
  winnerMatches: boolean;
  resultHashMatches: boolean;
  computedCommitHash: string;
  computedResultHash: string;
  computedWinnerIndex: number | null;
  computedWinnerId: string | null;
  explanation: string;
}
