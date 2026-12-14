import crypto from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getDb } from '../db';
import {
  buildDrawResultHashPayload,
  buildLotteryHmacMessage,
  selectUnbiasedIndexAsync,
} from './chitMath';

export interface DrawSecretRecord {
  groupId: string;
  month: number;
  seedHex: string;
  commitHash: string;
  createdAt: FirebaseFirestore.FieldValue | FirebaseFirestore.Timestamp;
}

export function secretDocId(groupId: string, month: number): string {
  return `${groupId}_${month}`;
}

/**
 * Generates a fresh 32-byte CSPRNG seed, stores it strictly in server-only drawSecrets/{groupId}_{month},
 * and returns the public SHA-256 commitHash. Idempotent if a seed already exists for this draw.
 */
export async function ensureDrawCommitSecret(
  groupId: string,
  month: number
): Promise<{ commitHash: string }> {
  const db = getDb();
  const ref = db.collection('drawSecrets').doc(secretDocId(groupId, month));

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists) {
      const existing = snap.data() as { commitHash?: string };
      if (existing.commitHash) {
        return { commitHash: existing.commitHash };
      }
    }
    const seedBytes = crypto.randomBytes(32);
    const seedHex = seedBytes.toString('hex');
    const commitHash = crypto.createHash('sha256').update(seedBytes).digest('hex');

    tx.set(ref, {
      groupId,
      month,
      seedHex,
      commitHash,
      createdAt: FieldValue.serverTimestamp(),
    });

    return { commitHash };
  });
}

/**
 * Reads the server-only secret seed for a draw. Never expose before the draw is closed/selected.
 */
export async function readDrawSecretSeed(
  groupId: string,
  month: number
): Promise<{ seedHex: string; commitHash: string }> {
  const db = getDb();
  const snap = await db.collection('drawSecrets').doc(secretDocId(groupId, month)).get();
  if (!snap.exists) {
    throw new Error(`Missing server draw secret for ${groupId} month ${month}.`);
  }
  const data = snap.data() as { seedHex?: string; commitHash?: string };
  if (!data.seedHex || !data.commitHash) {
    throw new Error(`Corrupted server draw secret for ${groupId} month ${month}.`);
  }
  return { seedHex: data.seedHex, commitHash: data.commitHash };
}

/**
 * Unbiased verifiable lottery selection using HMAC-SHA256(seed, "${groupId}:${month}:${candidateCount}")
 * with rejection sampling over uint32 space. Never uses Math.random() or biased modulo.
 */
export async function selectVerifiableWinner(params: {
  groupId: string;
  month: number;
  candidateIds: string[];
  seedHex: string;
}): Promise<{ winnerId: string; winnerIndex: number; sortedCandidates: string[] }> {
  const sortedCandidates = [...params.candidateIds].sort((a, b) => a.localeCompare(b));
  if (sortedCandidates.length === 0) {
    throw new Error('Cannot select a winner from an empty candidate list.');
  }

  const seedBytes = Buffer.from(params.seedHex, 'hex');
  const selection = await selectUnbiasedIndexAsync(sortedCandidates.length, (counter) => {
    const message = buildLotteryHmacMessage(
      params.groupId,
      params.month,
      sortedCandidates.length,
      counter
    );
    return crypto.createHmac('sha256', seedBytes).update(message).digest();
  });

  return {
    winnerId: sortedCandidates[selection.index],
    winnerIndex: selection.index,
    sortedCandidates,
  };
}

/**
 * Computes canonical SHA-256 resultHash for the final settled draw record.
 */
export function computeDrawResultHash(params: {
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
  const payload = buildDrawResultHashPayload(params);
  return crypto.createHash('sha256').update(payload, 'utf8').digest('hex');
}

/**
 * Appends an immutable audit entry into groups/{groupId}/drawLogs.
 */
export async function appendDrawLog(params: {
  groupId: string;
  groupName?: string;
  month: number;
  event: string;
  actorId: string;
  actorRole: 'system' | 'organizer' | 'admin' | 'member';
  details: string;
}): Promise<void> {
  const db = getDb();
  await db
    .collection('groups')
    .doc(params.groupId)
    .collection('drawLogs')
    .add({
      groupId: params.groupId,
      groupName: params.groupName ?? '',
      month: params.month,
      event: params.event,
      actorId: params.actorId,
      actorRole: params.actorRole,
      details: params.details.slice(0, 600),
      createdAt: FieldValue.serverTimestamp(),
    });
}
