"use strict";
/**
 * Server-side mirror of /shared/chitMath.ts for Firebase Cloud Functions (rootDir: "src").
 * Keep strictly identical to /shared/chitMath.ts.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_COMMISSION_PERCENT = void 0;
exports.assertSafeIntegerRupees = assertSafeIntegerRupees;
exports.validateCommissionPercent = validateCommissionPercent;
exports.getMaxDiscountRupees = getMaxDiscountRupees;
exports.calculateChitSettlement = calculateChitSettlement;
exports.validateBidAmount = validateBidAmount;
exports.resolveAuctionBids = resolveAuctionBids;
exports.buildLotteryHmacMessage = buildLotteryHmacMessage;
exports.selectUnbiasedIndexAsync = selectUnbiasedIndexAsync;
exports.buildDrawResultHashPayload = buildDrawResultHashPayload;
exports.formatAnonymousMemberLabel = formatAnonymousMemberLabel;
exports.MAX_COMMISSION_PERCENT = 7;
function assertSafeIntegerRupees(value, label) {
    if (!Number.isSafeInteger(value) || value < 0) {
        throw new Error(`${label} must be a non-negative integer in rupees.`);
    }
}
function validateCommissionPercent(commissionPercent) {
    if (typeof commissionPercent !== 'number' ||
        !Number.isFinite(commissionPercent) ||
        commissionPercent < 0 ||
        commissionPercent > exports.MAX_COMMISSION_PERCENT) {
        throw new Error(`Commission percentage must be between 0% and ${exports.MAX_COMMISSION_PERCENT}% under the Chit Funds Act.`);
    }
}
function getMaxDiscountRupees(grossChitAmount, maxDiscountPercent) {
    assertSafeIntegerRupees(grossChitAmount, 'grossChitAmount');
    if (typeof maxDiscountPercent !== 'number' ||
        !Number.isFinite(maxDiscountPercent) ||
        maxDiscountPercent < 0 ||
        maxDiscountPercent > 100) {
        throw new Error('maxDiscountPercent must be between 0 and 100.');
    }
    return Math.floor((maxDiscountPercent / 100) * grossChitAmount);
}
function calculateChitSettlement(input) {
    const { subscription, numberOfTickets, winningDiscount, commissionPercent, shortfallPolicy = 'foreman_waives_shortfall', } = input;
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
function validateBidAmount(input) {
    const { discountRupees, grossChitAmount, startingDiscountRupees, minBidStepRupees, maxDiscountPercent, currentHighestDiscount, auctionType, } = input;
    const safeStep = Math.max(1, Math.floor(minBidStepRupees));
    const safeStart = Math.max(0, Math.floor(startingDiscountRupees));
    const maxAllowedRupees = getMaxDiscountRupees(grossChitAmount, maxDiscountPercent);
    const minRequiredRupees = auctionType === 'open' && currentHighestDiscount !== null
        ? currentHighestDiscount + safeStep
        : safeStart;
    if (!Number.isSafeInteger(discountRupees) || discountRupees < 0) {
        return { valid: false, reasonCode: 'not_integer', minRequiredRupees, maxAllowedRupees };
    }
    if (discountRupees > maxAllowedRupees) {
        return { valid: false, reasonCode: 'above_max', minRequiredRupees, maxAllowedRupees };
    }
    if (discountRupees < safeStart) {
        return { valid: false, reasonCode: 'below_starting', minRequiredRupees, maxAllowedRupees };
    }
    if (auctionType === 'open' && currentHighestDiscount !== null && discountRupees < minRequiredRupees) {
        return { valid: false, reasonCode: 'below_next_step', minRequiredRupees, maxAllowedRupees };
    }
    if (safeStep > 1 && (discountRupees - safeStart) % safeStep !== 0 && discountRupees !== maxAllowedRupees) {
        return {
            valid: false,
            reasonCode: 'invalid_step_increment',
            minRequiredRupees,
            maxAllowedRupees,
        };
    }
    return { valid: true, minRequiredRupees, maxAllowedRupees };
}
function resolveAuctionBids(bids, tieBreak) {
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
            if (a.placedAtMs !== b.placedAtMs)
                return a.placedAtMs - b.placedAtMs;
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
function buildLotteryHmacMessage(groupId, month, candidateCount, counter = 0) {
    return counter === 0
        ? `${groupId}:${month}:${candidateCount}`
        : `${groupId}:${month}:${candidateCount}:${counter}`;
}
async function selectUnbiasedIndexAsync(candidateCount, getHmacDigest) {
    if (!Number.isSafeInteger(candidateCount) || candidateCount <= 0) {
        throw new Error('candidateCount must be a positive integer.');
    }
    if (candidateCount === 1) {
        return { index: 0, sampleUint32: 0, counterUsed: 0 };
    }
    const UINT32_SPACE = 0x100000000;
    const limit = Math.floor(UINT32_SPACE / candidateCount) * candidateCount;
    for (let counter = 0; counter < 64; counter += 1) {
        const bytes = await getHmacDigest(counter);
        if (bytes.length < 4) {
            throw new Error('HMAC digest must be at least 4 bytes.');
        }
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const wordCount = Math.floor(bytes.byteLength / 4);
        for (let w = 0; w < wordCount; w += 1) {
            const sample = view.getUint32(w * 4, false);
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
function buildDrawResultHashPayload(params) {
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
function formatAnonymousMemberLabel(seatNumber) {
    const normalized = Math.max(1, Math.floor(seatNumber));
    return `Member ${String(normalized).padStart(2, '0')}`;
}
//# sourceMappingURL=chitMath.js.map