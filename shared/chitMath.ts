/**
 * Shared integer-rupee chit fund draw & settlement math for ApnaChit.
 * Used identically by Cloud Functions (/functions) and the web client (/src).
 *
 * Terminology follows the Chit Funds (Amendment) Act, 2019:
 * - Gross chit amount (sum of all tickets for a cycle)
 * - Share of discount (formerly "dividend")
 * - Net chit amount (formerly "prize amount")
 */

export const MAX_COMMISSION_PERCENT = 7;

export type ShortfallPolicy = 'foreman_waives_shortfall' | 'carry_forward_to_foreman';

export interface ChitSettlementInput {
  /** Monthly subscription per ticket in integer rupees. */
  subscription: number;
  /** Total number of tickets (members) in the chit group. */
  numberOfTickets: number;
  /** Winning discount (foregone amount) in integer rupees (>= 0). */
  winningDiscount: number;
  /** Foreman commission percentage (0 to 7, capped per Chit Funds Act). */
  commissionPercent: number;
  /** How to treat cases where winningDiscount < foreman commission (e.g. zero-discount lottery). */
  shortfallPolicy?: ShortfallPolicy;
}

export interface ChitSettlementResult {
  subscription: number;
  numberOfTickets: number;
  grossChitAmount: number;
  winningDiscount: number;
  commissionPercent: number;
  /** Statutory foreman commission computed on gross chit amount. */
  commission: number;
  /** Effective commission deducted from the winning discount in this cycle. */
  effectiveCommissionFromDiscount: number;
  /** Raw winningDiscount - commission (may be negative if discount < commission). */
  distributableDiscount: number;
  /** Equal integer-rupee share of discount credited to every ticket. */
  shareOfDiscountPerMember: number;
  /** Integer rupees left over from floor division (recorded in ledger). */
  remainderRupees: number;
  /** Net installment payable per ticket for the cycle. */
  netPaymentPerMember: number;
  /** Net chit amount disbursed to the prized subscriber (grossChitAmount - winningDiscount). */
  netChitAmount: number;
  /** Total collected across all tickets (numberOfTickets * netPaymentPerMember). */
  totalCollected: number;
  /** True if winningDiscount < commission (organizer warning required). */
  hasCommissionShortfall: boolean;
  /** Shortfall in rupees when winningDiscount < commission, else 0. */
  commissionShortfallRupees: number;
  shortfallPolicy: ShortfallPolicy;
  /**
   * Accounting balance invariant check:
   * - When distributableDiscount >= 0:
   *     numberOfTickets * netPaymentPerMember === netChitAmount + commission + remainderRupees
   * - When distributableDiscount < 0:
   *     numberOfTickets * netPaymentPerMember + commissionShortfallRupees === netChitAmount + commission + remainderRupees
   *     (equivalently numberOfTickets * netPaymentPerMember === netChitAmount + winningDiscount)
   */
  balanceCheckPassed: boolean;
}

export function assertSafeIntegerRupees(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${label} must be a non-negative integer in rupees.`);
  }
}

export function validateCommissionPercent(commissionPercent: number): void {
  if (
    typeof commissionPercent !== 'number' ||
    !Number.isFinite(commissionPercent) ||
    commissionPercent < 0 ||
    commissionPercent > MAX_COMMISSION_PERCENT
  ) {
    throw new Error(
      `Commission percentage must be between 0% and ${MAX_COMMISSION_PERCENT}% under the Chit Funds Act.`
    );
  }
}

export function getMaxDiscountRupees(grossChitAmount: number, maxDiscountPercent: number): number {
  assertSafeIntegerRupees(grossChitAmount, 'grossChitAmount');
  if (
    typeof maxDiscountPercent !== 'number' ||
    !Number.isFinite(maxDiscountPercent) ||
    maxDiscountPercent < 0 ||
    maxDiscountPercent > 100
  ) {
    throw new Error('maxDiscountPercent must be between 0 and 100.');
  }
  return Math.floor((maxDiscountPercent / 100) * grossChitAmount);
}

/**
 * Pure integer-rupee chit settlement calculator with strict balance invariant verification.
 */
export function calculateChitSettlement(input: ChitSettlementInput): ChitSettlementResult {
  const {
    subscription,
    numberOfTickets,
    winningDiscount,
    commissionPercent,
    shortfallPolicy = 'foreman_waives_shortfall',
  } = input;

  assertSafeIntegerRupees(subscription, 'subscription');
  if (!Number.isSafeInteger(numberOfTickets) || numberOfTickets <= 0) {
    throw new Error('numberOfTickets must be a positive integer.');
  }
  assertSafeIntegerRupees(winningDiscount, 'winningDiscount');
  validateCommissionPercent(commissionPercent);

  const grossChitAmount = subscription * numberOfTickets;
  if (winningDiscount > grossChitAmount) {
    throw new Error('winningDiscount cannot exceed grossChitAmount.');
  }

  const netChitAmount = grossChitAmount - winningDiscount;
  const commission = Math.round((commissionPercent / 100) * grossChitAmount);
  const distributableDiscount = winningDiscount - commission;

  const hasCommissionShortfall = distributableDiscount < 0;
  const commissionShortfallRupees = hasCommissionShortfall ? Math.abs(distributableDiscount) : 0;
  const effectiveCommissionFromDiscount = hasCommissionShortfall ? winningDiscount : commission;

  const positiveDistributable = Math.max(0, distributableDiscount);
  const shareOfDiscountPerMember = Math.floor(positiveDistributable / numberOfTickets);
  const remainderRupees = positiveDistributable - shareOfDiscountPerMember * numberOfTickets;
  const netPaymentPerMember = subscription - shareOfDiscountPerMember;
  const totalCollected = numberOfTickets * netPaymentPerMember;

  // Strict accounting identity:
  // If distributableDiscount >= 0: tickets * netPayment === netChitAmount + commission + remainder
  // If distributableDiscount < 0:  tickets * netPayment + shortfall === netChitAmount + commission + remainder
  const balanceCheckPassed = hasCommissionShortfall
    ? totalCollected + commissionShortfallRupees === netChitAmount + commission + remainderRupees &&
      totalCollected === netChitAmount + effectiveCommissionFromDiscount
    : totalCollected === netChitAmount + commission + remainderRupees;

  return {
    subscription,
    numberOfTickets,
    grossChitAmount,
    winningDiscount,
    commissionPercent,
    commission,
    effectiveCommissionFromDiscount,
    distributableDiscount,
    shareOfDiscountPerMember,
    remainderRupees,
    netPaymentPerMember,
    netChitAmount,
    totalCollected,
    hasCommissionShortfall,
    commissionShortfallRupees,
    shortfallPolicy,
    balanceCheckPassed,
  };
}

export interface BidValidationInput {
  discountRupees: number;
  grossChitAmount: number;
  startingDiscountRupees: number;
  minBidStepRupees: number;
  maxDiscountPercent: number;
  /** For open auctions, the current highest valid discount (null if no bids yet). */
  currentHighestDiscount: number | null;
  auctionType: 'open' | 'sealed';
}

export interface BidValidationResult {
  valid: boolean;
  reasonCode?:
    | 'not_integer'
    | 'below_starting'
    | 'above_max'
    | 'below_next_step'
    | 'invalid_step_increment';
  minRequiredRupees: number;
  maxAllowedRupees: number;
}

export function validateBidAmount(input: BidValidationInput): BidValidationResult {
  const {
    discountRupees,
    grossChitAmount,
    startingDiscountRupees,
    minBidStepRupees,
    maxDiscountPercent,
    currentHighestDiscount,
    auctionType,
  } = input;

  const safeStep = Math.max(1, Math.floor(minBidStepRupees));
  const safeStart = Math.max(0, Math.floor(startingDiscountRupees));
  const maxAllowedRupees = getMaxDiscountRupees(grossChitAmount, maxDiscountPercent);

  const minRequiredRupees =
    auctionType === 'open' && currentHighestDiscount !== null
      ? currentHighestDiscount + safeStep
      : safeStart;

  if (!Number.isSafeInteger(discountRupees) || discountRupees < 0) {
    return {
      valid: false,
      reasonCode: 'not_integer',
      minRequiredRupees,
      maxAllowedRupees,
    };
  }

  if (discountRupees > maxAllowedRupees) {
    return {
      valid: false,
      reasonCode: 'above_max',
      minRequiredRupees,
      maxAllowedRupees,
    };
  }

  if (discountRupees < safeStart) {
    return {
      valid: false,
      reasonCode: 'below_starting',
      minRequiredRupees,
      maxAllowedRupees,
    };
  }

  if (auctionType === 'open' && currentHighestDiscount !== null && discountRupees < minRequiredRupees) {
    return {
      valid: false,
      reasonCode: 'below_next_step',
      minRequiredRupees,
      maxAllowedRupees,
    };
  }

  if (safeStep > 1 && (discountRupees - safeStart) % safeStep !== 0 && discountRupees !== maxAllowedRupees) {
    return {
      valid: false,
      reasonCode: 'invalid_step_increment',
      minRequiredRupees,
      maxAllowedRupees,
    };
  }

  return {
    valid: true,
    minRequiredRupees,
    maxAllowedRupees,
  };
}

export interface AuctionBidCandidate {
  memberId: string;
  discountRupees: number;
  /** Epoch milliseconds from server timestamp (used for earliest_bid tie-break). */
  placedAtMs: number;
}

export interface AuctionResolutionResult {
  outcome: 'winner' | 'tie_lottery_needed' | 'no_bids';
  winnerId: string | null;
  winningDiscount: number;
  tiedMemberIds: string[];
  methodUsed: 'auction' | 'tie_lottery' | 'none';
}

/**
 * Resolves valid bids in an auction.
 * If multiple members share the top discount:
 * - 'earliest_bid': lowest server placedAtMs wins (lexical memberId only as deterministic fallback if identical ms).
 * - 'lottery': returns tiedMemberIds sorted lexicographically so the server CSPRNG/HMAC lottery picks the winner.
 */
export function resolveAuctionBids(
  bids: AuctionBidCandidate[],
  tieBreak: 'earliest_bid' | 'lottery'
): AuctionResolutionResult {
  if (bids.length === 0) {
    return {
      outcome: 'no_bids',
      winnerId: null,
      winningDiscount: 0,
      tiedMemberIds: [],
      methodUsed: 'none',
    };
  }

  let maxDiscount = -1;
  for (const bid of bids) {
    if (bid.discountRupees > maxDiscount) {
      maxDiscount = bid.discountRupees;
    }
  }

  const topBids = bids.filter((b) => b.discountRupees === maxDiscount);
  if (topBids.length === 1) {
    return {
      outcome: 'winner',
      winnerId: topBids[0].memberId,
      winningDiscount: maxDiscount,
      tiedMemberIds: [topBids[0].memberId],
      methodUsed: 'auction',
    };
  }

  if (tieBreak === 'earliest_bid') {
    const sorted = [...topBids].sort((a, b) => {
      if (a.placedAtMs !== b.placedAtMs) return a.placedAtMs - b.placedAtMs;
      return a.memberId.localeCompare(b.memberId);
    });
    return {
      outcome: 'winner',
      winnerId: sorted[0].memberId,
      winningDiscount: maxDiscount,
      tiedMemberIds: sorted.map((b) => b.memberId),
      methodUsed: 'auction',
    };
  }

  const tiedMemberIds = topBids.map((b) => b.memberId).sort((a, b) => a.localeCompare(b));
  return {
    outcome: 'tie_lottery_needed',
    winnerId: null,
    winningDiscount: maxDiscount,
    tiedMemberIds,
    methodUsed: 'tie_lottery',
  };
}

/**
 * Builds the canonical HMAC message used for verifiable lottery selection.
 * Both server (Node crypto) and client (Web Crypto) use this exact message format.
 */
export function buildLotteryHmacMessage(
  groupId: string,
  month: number,
  candidateCount: number,
  counter = 0
): string {
  return counter === 0
    ? `${groupId}:${month}:${candidateCount}`
    : `${groupId}:${month}:${candidateCount}:${counter}`;
}

/**
 * Unbiased rejection-sampling index selection over a stream of 32-byte HMAC-SHA256 digests.
 * Eliminates modulo bias across the uint32 range [0, 2^32 - 1].
 *
 * Accepts an async or sync digest provider so both Node crypto and browser Web Crypto
 * execute the exact same algorithm.
 */
export async function selectUnbiasedIndexAsync(
  candidateCount: number,
  getHmacDigest: (counter: number) => Promise<Uint8Array> | Uint8Array
): Promise<{ index: number; sampleUint32: number; counterUsed: number }> {
  if (!Number.isSafeInteger(candidateCount) || candidateCount <= 0) {
    throw new Error('candidateCount must be a positive integer.');
  }
  if (candidateCount === 1) {
    return { index: 0, sampleUint32: 0, counterUsed: 0 };
  }

  const UINT32_SPACE = 0x100000000; // 2^32
  const limit = Math.floor(UINT32_SPACE / candidateCount) * candidateCount;

  for (let counter = 0; counter < 64; counter += 1) {
    const bytes = await getHmacDigest(counter);
    if (bytes.length < 4) {
      throw new Error('HMAC digest must be at least 4 bytes.');
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const wordCount = Math.floor(bytes.byteLength / 4);
    for (let w = 0; w < wordCount; w += 1) {
      const sample = view.getUint32(w * 4, false); // big-endian
      if (sample < limit) {
        return {
          index: sample % candidateCount,
          sampleUint32: sample,
          counterUsed: counter,
        };
      }
    }
  }

  throw new Error('Rejection sampling exhausted maximum attempts.');
}

/**
 * Canonical payload string for Draw.resultHash (SHA-256 hex digest).
 */
export function buildDrawResultHashPayload(params: {
  groupId: string;
  month: number;
  methodUsed: string;
  winnerId: string;
  winningDiscount: number;
  netChitAmount: number;
  shareOfDiscountPerMember: number;
  commission: number;
  commitHash: string;
  revealedSeed: string;
  eligibleMemberIds: string[];
}): string {
  const sortedEligible = [...params.eligibleMemberIds].sort((a, b) => a.localeCompare(b));
  return JSON.stringify({
    v: 1,
    groupId: params.groupId,
    month: params.month,
    methodUsed: params.methodUsed,
    winnerId: params.winnerId,
    winningDiscount: params.winningDiscount,
    netChitAmount: params.netChitAmount,
    shareOfDiscountPerMember: params.shareOfDiscountPerMember,
    commission: params.commission,
    commitHash: params.commitHash,
    revealedSeed: params.revealedSeed,
    eligibleMemberIds: sortedEligible,
  });
}

/**
 * Formats an anonymised bidder label ("Member 07") from a 1-based seat number.
 */
export function formatAnonymousMemberLabel(seatNumber: number): string {
  const normalized = Math.max(1, Math.floor(seatNumber));
  return `Member ${String(normalized).padStart(2, '0')}`;
}
