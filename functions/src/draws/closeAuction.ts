import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getDb } from '../db';
import { resolveAuctionBids, type AuctionBidCandidate } from './chitMath';
import { formatIstDateTime, notifyGroupMembers } from './notifications';
import { runLotteryForDraw } from './runLottery';
import { appendDrawLog, readDrawSecretSeed } from './secrets';
import { settleDraw } from './settle';

export interface CloseAuctionInput {
  groupId: string;
  month: number;
  actorId: string;
  actorRole: 'system' | 'organizer' | 'admin';
}

export interface CloseAuctionOutcome {
  closed: boolean;
  status: string;
  winnerId?: string | null;
  error?: string;
}

/**
 * Closes an open/sealed auction once closesAt has passed (or on authorized runDrawNow).
 * Handles single winner, earliest_bid tie-break, lottery tie-break, and noBidFallback rules.
 */
export async function closeAuctionForDraw(
  input: CloseAuctionInput
): Promise<CloseAuctionOutcome> {
  const db = getDb();
  const groupRef = db.collection('groups').doc(input.groupId);
  const drawRef = groupRef.collection('draws').doc(String(input.month));

  // Step 1: Atomically lock status from 'bidding_open' -> 'closed' so no late bids can land
  const lockOutcome = await db.runTransaction(async (tx) => {
    const [groupSnap, drawSnap] = await Promise.all([tx.get(groupRef), tx.get(drawRef)]);
    if (!groupSnap.exists || !drawSnap.exists) {
      return { ok: false as const, status: 'missing', error: 'Group or draw not found.' };
    }
    const drawData = drawSnap.data() ?? {};
    const currentStatus = String(drawData.status ?? '');
    if (currentStatus === 'settled' || currentStatus === 'drawn') {
      return {
        ok: false as const,
        status: currentStatus,
        alreadyDone: true,
        winnerId: typeof drawData.winnerId === 'string' ? drawData.winnerId : null,
      };
    }
    if (currentStatus !== 'bidding_open' && currentStatus !== 'closed') {
      return {
        ok: false as const,
        status: currentStatus,
        error: `Auction cannot close from status "${currentStatus}".`,
      };
    }

    if (currentStatus === 'bidding_open') {
      tx.update(drawRef, {
        status: 'closed',
        stuckFlagged: false,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    return {
      ok: true as const,
      groupData: groupSnap.data() ?? {},
      drawData,
    };
  });

  if (!lockOutcome.ok) {
    if ('alreadyDone' in lockOutcome && lockOutcome.alreadyDone) {
      return {
        closed: true,
        status: lockOutcome.status,
        winnerId: lockOutcome.winnerId,
      };
    }
    return {
      closed: false,
      status: lockOutcome.status,
      error: lockOutcome.error,
    };
  }

  const groupData = lockOutcome.groupData;
  const groupName = String(groupData.name ?? 'Chit Group');
  const drawConfig = groupData.drawConfig ?? {};
  const tieBreak: 'earliest_bid' | 'lottery' =
    drawConfig.auction?.tieBreak === 'lottery' ? 'lottery' : 'earliest_bid';
  const noBidFallback: 'lottery' | 'reschedule_24h' | 'foreman_decides' =
    drawConfig.noBidFallback === 'reschedule_24h' ||
    drawConfig.noBidFallback === 'foreman_decides'
      ? drawConfig.noBidFallback
      : 'lottery';
  const autoConfirm = drawConfig.autoConfirm !== false;

  // Step 2: Load all valid (non-withdrawn) bids
  const bidsSnap = await drawRef.collection('bids').get();
  const candidates: AuctionBidCandidate[] = [];
  bidsSnap.docs.forEach((bDoc) => {
    const d = bDoc.data();
    if (d.status === 'withdrawn') return;
    const discountRupees = Number(d.discountRupees);
    if (!Number.isSafeInteger(discountRupees) || discountRupees < 0) return;
    const placedAt = d.placedAt as Timestamp | undefined;
    candidates.push({
      memberId: typeof d.memberId === 'string' ? d.memberId : bDoc.id,
      discountRupees,
      placedAtMs: placedAt && typeof placedAt.toMillis === 'function' ? placedAt.toMillis() : 0,
    });
  });

  const resolution = resolveAuctionBids(candidates, tieBreak);

  // Case A: No bids placed
  if (resolution.outcome === 'no_bids') {
    if (noBidFallback === 'lottery') {
      await appendDrawLog({
        groupId: input.groupId,
        groupName,
        month: input.month,
        event: 'auction_closed',
        actorId: input.actorId,
        actorRole: input.actorRole,
        details: 'Auction closed with 0 bids. Applying noBidFallback = lottery (discount Rs. 0).',
      });
      const lotteryRes = await runLotteryForDraw({
        groupId: input.groupId,
        month: input.month,
        actorId: input.actorId,
        actorRole: input.actorRole,
        methodOverride: 'no_bid_lottery',
        winningDiscountOverride: 0,
      });
      return {
        closed: lotteryRes.drawn,
        status: autoConfirm ? 'settled' : 'drawn',
        winnerId: lotteryRes.winnerId ?? null,
        error: lotteryRes.error,
      };
    }

    if (noBidFallback === 'reschedule_24h') {
      const nextScheduledMs = Date.now() + 24 * 60 * 60 * 1000;
      const attendanceMinutes = Number(drawConfig.attendanceWindowMinutes ?? 15);
      const durationMinutes = Number(drawConfig.auction?.durationMinutes ?? 30);
      const nextScheduled = Timestamp.fromMillis(nextScheduledMs);
      const nextAttendance = Timestamp.fromMillis(nextScheduledMs - attendanceMinutes * 60_000);
      const nextCloses = Timestamp.fromMillis(nextScheduledMs + durationMinutes * 60_000);

      await drawRef.update({
        status: 'scheduled',
        scheduledAt: nextScheduled,
        attendanceOpensAt: nextAttendance,
        opensAt: nextScheduled,
        closesAt: nextCloses,
        extendedCount: 0,
        stuckFlagged: false,
        updatedAt: FieldValue.serverTimestamp(),
      });

      await appendDrawLog({
        groupId: input.groupId,
        groupName,
        month: input.month,
        event: 'postponed_no_bids',
        actorId: input.actorId,
        actorRole: input.actorRole,
        details: 'Auction closed with 0 bids. Automatically rescheduled by +24 hours.',
      });

      await notifyGroupMembers({
        groupId: input.groupId,
        eventPrefix: `draw_postponed_nobids_${input.groupId}_${input.month}_${Math.floor(nextScheduledMs / 60_000)}`,
        templateId: 'draw_postponed',
        category: 'mandatory',
        buildData: (recipient) => ({
          firstName: recipient.displayName,
          groupName,
          groupId: input.groupId,
          month: input.month,
          reason: 'No bids were submitted during the auction window. Automatically rescheduled by 24 hours.',
          rescheduledTimeIst: formatIstDateTime(new Date(nextScheduledMs)),
        }),
      });

      return { closed: true, status: 'scheduled', winnerId: null };
    }

    // foreman_decides
    await drawRef.update({
      status: 'postponed_no_bids',
      stuckFlagged: false,
      updatedAt: FieldValue.serverTimestamp(),
    });
    await appendDrawLog({
      groupId: input.groupId,
      groupName,
      month: input.month,
      event: 'postponed_no_bids',
      actorId: input.actorId,
      actorRole: input.actorRole,
      details: 'Auction closed with 0 bids. Awaiting organizer decision (noBidFallback = foreman_decides).',
    });
    await notifyGroupMembers({
      groupId: input.groupId,
      eventPrefix: `draw_postponed_foreman_${input.groupId}_${input.month}`,
      templateId: 'draw_postponed',
      category: 'mandatory',
      buildData: (recipient) => ({
        firstName: recipient.displayName,
        groupName,
        groupId: input.groupId,
        month: input.month,
        reason: 'No bids were placed during the auction window. The organizer will decide the next step.',
      }),
    });
    return { closed: true, status: 'postponed_no_bids', winnerId: null };
  }

  // Case B: Top bid tie resolved by verifiable lottery
  if (resolution.outcome === 'tie_lottery_needed') {
    await appendDrawLog({
      groupId: input.groupId,
      groupName,
      month: input.month,
      event: 'auction_closed',
      actorId: input.actorId,
      actorRole: input.actorRole,
      details: `Auction closed with ${resolution.tiedMemberIds.length}-way tie at Rs. ${resolution.winningDiscount}. Running verifiable tie-break lottery.`,
    });
    const tieRes = await runLotteryForDraw({
      groupId: input.groupId,
      month: input.month,
      actorId: input.actorId,
      actorRole: input.actorRole,
      candidateIdsOverride: resolution.tiedMemberIds,
      methodOverride: 'tie_lottery',
      winningDiscountOverride: resolution.winningDiscount,
    });
    if (tieRes.winnerId) {
      await drawRef.collection('bids').doc(tieRes.winnerId).set({ status: 'won' }, { merge: true });
    }
    return {
      closed: tieRes.drawn,
      status: autoConfirm ? 'settled' : 'drawn',
      winnerId: tieRes.winnerId ?? null,
      error: tieRes.error,
    };
  }

  // Case C: Clear auction winner (or earliest_bid tie-break winner)
  const winnerId = resolution.winnerId!;
  const memberSnap = await groupRef.collection('members').doc(winnerId).get();
  const winnerName =
    typeof memberSnap.data()?.name === 'string' && memberSnap.data()?.name
      ? String(memberSnap.data()?.name)
      : 'Member';
  const { seedHex, commitHash } = await readDrawSecretSeed(input.groupId, input.month);

  const batch = db.batch();
  batch.update(drawRef, {
    status: 'drawn',
    commitHash,
    revealedSeed: seedHex,
    winnerId,
    winnerName,
    winningDiscount: resolution.winningDiscount,
    methodUsed: 'auction',
    awaitingOrganizerConfirmation: !autoConfirm,
    stuckFlagged: false,
    updatedAt: FieldValue.serverTimestamp(),
  });
  batch.set(drawRef.collection('bids').doc(winnerId), { status: 'won' }, { merge: true });
  await batch.commit();

  await appendDrawLog({
    groupId: input.groupId,
    groupName,
    month: input.month,
    event: 'auction_closed',
    actorId: input.actorId,
    actorRole: input.actorRole,
    details: `Auction closed with ${candidates.length} valid bid(s). Winner: ${winnerName} (${winnerId}) with winning discount Rs. ${resolution.winningDiscount}.`,
  });

  if (autoConfirm) {
    await settleDraw({
      groupId: input.groupId,
      month: input.month,
      actorId: input.actorId,
      actorRole: input.actorRole,
    });
  }

  return {
    closed: true,
    status: autoConfirm ? 'settled' : 'drawn',
    winnerId,
  };
}
