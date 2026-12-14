import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  MAX_COMMISSION_PERCENT,
  buildDrawResultHashPayload,
  buildLotteryHmacMessage,
  calculateChitSettlement,
  formatAnonymousMemberLabel,
  getMaxDiscountRupees,
  resolveAuctionBids,
  selectUnbiasedIndexAsync,
  validateBidAmount,
} from './chitMath';

test('standard ₹5,00,000 chit (20 members, ₹1,00,000 discount, 5% commission)', () => {
  const result = calculateChitSettlement({
    subscription: 25000,
    numberOfTickets: 20,
    winningDiscount: 100000,
    commissionPercent: 5,
  });

  assert.equal(result.grossChitAmount, 500000);
  assert.equal(result.netChitAmount, 400000);
  assert.equal(result.commission, 25000);
  assert.equal(result.distributableDiscount, 75000);
  assert.equal(result.shareOfDiscountPerMember, 3750);
  assert.equal(result.remainderRupees, 0);
  assert.equal(result.netPaymentPerMember, 21250);
  assert.equal(result.totalCollected, 425000);
  assert.equal(result.hasCommissionShortfall, false);
  assert.equal(result.commissionShortfallRupees, 0);
  assert.equal(result.balanceCheckPassed, true);
  // Explicit invariant verification
  assert.equal(
    result.numberOfTickets * result.netPaymentPerMember,
    result.netChitAmount + result.commission + result.remainderRupees
  );
});

test('handles indivisible discount with integer remainder in ledger', () => {
  const result = calculateChitSettlement({
    subscription: 10000,
    numberOfTickets: 15,
    winningDiscount: 35000,
    commissionPercent: 5,
  });

  // gross = 150,000; commission = 7,500; distributable = 27,500
  // share = floor(27,500 / 15) = 1,833; remainder = 27,500 - 27,495 = 5
  assert.equal(result.grossChitAmount, 150000);
  assert.equal(result.commission, 7500);
  assert.equal(result.distributableDiscount, 27500);
  assert.equal(result.shareOfDiscountPerMember, 1833);
  assert.equal(result.remainderRupees, 5);
  assert.equal(result.netPaymentPerMember, 8167);
  assert.equal(result.balanceCheckPassed, true);
  assert.equal(
    result.numberOfTickets * result.netPaymentPerMember,
    result.netChitAmount + result.commission + result.remainderRupees
  );
});

test('zero-discount lottery / last-member case flags commission shortfall cleanly', () => {
  const result = calculateChitSettlement({
    subscription: 25000,
    numberOfTickets: 20,
    winningDiscount: 0,
    commissionPercent: 5,
  });

  assert.equal(result.grossChitAmount, 500000);
  assert.equal(result.netChitAmount, 500000);
  assert.equal(result.commission, 25000);
  assert.equal(result.distributableDiscount, -25000);
  assert.equal(result.shareOfDiscountPerMember, 0);
  assert.equal(result.remainderRupees, 0);
  assert.equal(result.netPaymentPerMember, 25000);
  assert.equal(result.hasCommissionShortfall, true);
  assert.equal(result.commissionShortfallRupees, 25000);
  assert.equal(result.balanceCheckPassed, true);
});

test('rejects commission percentage above statutory 7% cap', () => {
  assert.equal(MAX_COMMISSION_PERCENT, 7);
  assert.throws(
    () =>
      calculateChitSettlement({
        subscription: 10000,
        numberOfTickets: 10,
        winningDiscount: 15000,
        commissionPercent: 7.5,
      }),
    /Commission percentage must be between/
  );
});

test('validates bid bounds, steps, and max discount percent', () => {
  const maxDiscount = getMaxDiscountRupees(500000, 40);
  assert.equal(maxDiscount, 200000);

  // Valid opening bid
  const opening = validateBidAmount({
    discountRupees: 25000,
    grossChitAmount: 500000,
    startingDiscountRupees: 25000,
    minBidStepRupees: 1000,
    maxDiscountPercent: 40,
    currentHighestDiscount: null,
    auctionType: 'open',
  });
  assert.equal(opening.valid, true);

  // Bid below next step in open auction
  const tooLow = validateBidAmount({
    discountRupees: 25500,
    grossChitAmount: 500000,
    startingDiscountRupees: 25000,
    minBidStepRupees: 1000,
    maxDiscountPercent: 40,
    currentHighestDiscount: 25000,
    auctionType: 'open',
  });
  assert.equal(tooLow.valid, false);
  assert.equal(tooLow.reasonCode, 'below_next_step');

  // Bid exceeding max discount percent
  const tooHigh = validateBidAmount({
    discountRupees: 205000,
    grossChitAmount: 500000,
    startingDiscountRupees: 25000,
    minBidStepRupees: 1000,
    maxDiscountPercent: 40,
    currentHighestDiscount: 190000,
    auctionType: 'open',
  });
  assert.equal(tooHigh.valid, false);
  assert.equal(tooHigh.reasonCode, 'above_max');
});

test('auction resolution handles tie-break (earliest_bid & lottery) and no-bid cases', () => {
  // No bids
  const noBids = resolveAuctionBids([], 'earliest_bid');
  assert.equal(noBids.outcome, 'no_bids');
  assert.equal(noBids.winnerId, null);

  // Tie resolved by earliest_bid
  const earliest = resolveAuctionBids(
    [
      { memberId: 'm_b', discountRupees: 50000, placedAtMs: 1700000002000 },
      { memberId: 'm_a', discountRupees: 50000, placedAtMs: 1700000001000 },
      { memberId: 'm_c', discountRupees: 40000, placedAtMs: 1700000000500 },
    ],
    'earliest_bid'
  );
  assert.equal(earliest.outcome, 'winner');
  assert.equal(earliest.winnerId, 'm_a');
  assert.equal(earliest.winningDiscount, 50000);

  // Tie requiring lottery
  const lotteryTie = resolveAuctionBids(
    [
      { memberId: 'm_b', discountRupees: 50000, placedAtMs: 1700000002000 },
      { memberId: 'm_a', discountRupees: 50000, placedAtMs: 1700000001000 },
    ],
    'lottery'
  );
  assert.equal(lotteryTie.outcome, 'tie_lottery_needed');
  assert.deepEqual(lotteryTie.tiedMemberIds, ['m_a', 'm_b']);
});

test('commit-reveal unbiased HMAC lottery selection is deterministic and handles single last member', async () => {
  // Last member auto-win (1 candidate -> index 0)
  const lastMember = await selectUnbiasedIndexAsync(1, () => new Uint8Array(32));
  assert.equal(lastMember.index, 0);

  // Deterministic HMAC-SHA256 verification across multiple candidates
  const seedHex = crypto.randomBytes(32).toString('hex');
  const seedBytes = Buffer.from(seedHex, 'hex');
  const commitHash = crypto.createHash('sha256').update(seedBytes).digest('hex');
  const candidates = ['u_01', 'u_02', 'u_03', 'u_04', 'u_05'];

  const runSelection = () =>
    selectUnbiasedIndexAsync(candidates.length, (counter) => {
      const msg = buildLotteryHmacMessage('grp_test', 3, candidates.length, counter);
      return crypto.createHmac('sha256', seedBytes).update(msg).digest();
    });

  const first = await runSelection();
  const second = await runSelection();
  assert.equal(first.index, second.index);
  assert.ok(first.index >= 0 && first.index < candidates.length);

  // Verify result hash payload stability
  const payload = buildDrawResultHashPayload({
    groupId: 'grp_test',
    month: 3,
    methodUsed: 'lottery',
    winnerId: candidates[first.index],
    winningDiscount: 0,
    netChitAmount: 500000,
    shareOfDiscountPerMember: 0,
    commission: 25000,
    commitHash,
    revealedSeed: seedHex,
    eligibleMemberIds: [...candidates].reverse(),
  });
  const payloadSorted = buildDrawResultHashPayload({
    groupId: 'grp_test',
    month: 3,
    methodUsed: 'lottery',
    winnerId: candidates[first.index],
    winningDiscount: 0,
    netChitAmount: 500000,
    shareOfDiscountPerMember: 0,
    commission: 25000,
    commitHash,
    revealedSeed: seedHex,
    eligibleMemberIds: candidates,
  });
  assert.equal(payload, payloadSorted);
  assert.equal(formatAnonymousMemberLabel(7), 'Member 07');
});
