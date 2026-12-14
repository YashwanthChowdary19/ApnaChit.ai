import { FieldValue } from 'firebase-admin/firestore';
import { getDb } from '../db';
import { appendDrawLog, readDrawSecretSeed, selectVerifiableWinner } from './secrets';
import { settleDraw } from './settle';

export interface RunLotteryInput {
  groupId: string;
  month: number;
  actorId: string;
  actorRole: 'system' | 'organizer' | 'admin';
  /** Optional subset of member IDs (e.g. tied bidders in an auction tie-break). */
  candidateIdsOverride?: string[];
  methodOverride?: 'lottery' | 'tie_lottery' | 'no_bid_lottery' | 'last_member' | 'fixed_order';
  winningDiscountOverride?: number;
}

export interface RunLotteryOutcome {
  drawn: boolean;
  winnerId?: string;
  winnerName?: string;
  methodUsed?: string;
  error?: string;
}

/**
 * Executes a verifiable server-side lottery draw using the pre-committed CSPRNG seed
 * stored in drawSecrets/{groupId}_{month}. Handles the single remaining non-prized
 * last_member edge case automatically (discount = 0).
 */
export async function runLotteryForDraw(input: RunLotteryInput): Promise<RunLotteryOutcome> {
  const db = getDb();
  const groupRef = db.collection('groups').doc(input.groupId);
  const drawRef = groupRef.collection('draws').doc(String(input.month));

  const [groupSnap, drawSnap] = await Promise.all([groupRef.get(), drawRef.get()]);
  if (!groupSnap.exists || !drawSnap.exists) {
    return { drawn: false, error: 'Group or draw not found.' };
  }

  const groupData = groupSnap.data() ?? {};
  const drawData = drawSnap.data() ?? {};
  const groupName = String(groupData.name ?? 'Chit Group');
  const autoConfirm = groupData.drawConfig?.autoConfirm !== false;

  if (drawData.status === 'settled' || drawData.status === 'drawn') {
    return {
      drawn: true,
      winnerId: String(drawData.winnerId ?? ''),
      winnerName: String(drawData.winnerName ?? ''),
      methodUsed: String(drawData.methodUsed ?? 'lottery'),
    };
  }

  const baseEligible = Array.isArray(drawData.eligibleMemberIds)
    ? (drawData.eligibleMemberIds as string[])
    : [];
  const candidates =
    input.candidateIdsOverride && input.candidateIdsOverride.length > 0
      ? [...input.candidateIdsOverride].sort((a, b) => a.localeCompare(b))
      : [...baseEligible].sort((a, b) => a.localeCompare(b));

  if (candidates.length === 0) {
    return { drawn: false, error: 'No eligible non-prized members available for this draw.' };
  }

  const { seedHex, commitHash } = await readDrawSecretSeed(input.groupId, input.month);

  let winnerId = candidates[0];
  let methodUsed = input.methodOverride ?? 'lottery';
  let winningDiscount = input.winningDiscountOverride ?? 0;

  if (candidates.length === 1 && !input.methodOverride) {
    // Last remaining non-prized subscriber wins automatically with 0 discount
    winnerId = candidates[0];
    methodUsed = 'last_member';
    winningDiscount = 0;
  } else if (methodUsed === 'fixed_order') {
    const fixedOrder = Array.isArray(groupData.drawConfig?.fixedOrderMemberIds)
      ? (groupData.drawConfig.fixedOrderMemberIds as string[])
      : [];
    const scheduledPick = fixedOrder[input.month - 1];
    winnerId =
      scheduledPick && candidates.includes(scheduledPick) ? scheduledPick : candidates[0];
    winningDiscount = input.winningDiscountOverride ?? 0;
  } else {
    const selection = await selectVerifiableWinner({
      groupId: input.groupId,
      month: input.month,
      candidateIds: candidates,
      seedHex,
    });
    winnerId = selection.winnerId;
  }

  const memberSnap = await groupRef.collection('members').doc(winnerId).get();
  const winnerName =
    typeof memberSnap.data()?.name === 'string' && memberSnap.data()?.name
      ? String(memberSnap.data()?.name)
      : 'Member';

  // Atomic state transition to 'drawn' (idempotent guard against parallel runs)
  const transitioned = await db.runTransaction(async (tx) => {
    const freshSnap = await tx.get(drawRef);
    const freshStatus = String(freshSnap.data()?.status ?? '');
    if (freshStatus === 'drawn' || freshStatus === 'settled' || freshStatus === 'voided') {
      return false;
    }

    tx.update(drawRef, {
      status: 'drawn',
      commitHash,
      revealedSeed: seedHex,
      winnerId,
      winnerName,
      winningDiscount,
      methodUsed,
      awaitingOrganizerConfirmation: !autoConfirm,
      stuckFlagged: false,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return true;
  });

  if (!transitioned) {
    return { drawn: true, winnerId, winnerName, methodUsed };
  }

  await appendDrawLog({
    groupId: input.groupId,
    groupName,
    month: input.month,
    event: 'lottery_drawn',
    actorId: input.actorId,
    actorRole: input.actorRole,
    details: `Winner selected via ${methodUsed}: ${winnerName} (${winnerId}) from ${candidates.length} eligible candidate(s). Commit hash verified and seed revealed.`,
  });

  if (autoConfirm) {
    await settleDraw({
      groupId: input.groupId,
      month: input.month,
      actorId: input.actorId,
      actorRole: input.actorRole,
    });
  }

  return { drawn: true, winnerId, winnerName, methodUsed };
}
