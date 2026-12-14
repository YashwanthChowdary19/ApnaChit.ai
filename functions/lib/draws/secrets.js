"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.secretDocId = secretDocId;
exports.ensureDrawCommitSecret = ensureDrawCommitSecret;
exports.readDrawSecretSeed = readDrawSecretSeed;
exports.selectVerifiableWinner = selectVerifiableWinner;
exports.computeDrawResultHash = computeDrawResultHash;
exports.appendDrawLog = appendDrawLog;
const node_crypto_1 = __importDefault(require("node:crypto"));
const firestore_1 = require("firebase-admin/firestore");
const db_1 = require("../db");
const chitMath_1 = require("./chitMath");
function secretDocId(groupId, month) {
    return `${groupId}_${month}`;
}
/**
 * Generates a fresh 32-byte CSPRNG seed, stores it strictly in server-only drawSecrets/{groupId}_{month},
 * and returns the public SHA-256 commitHash. Idempotent if a seed already exists for this draw.
 */
async function ensureDrawCommitSecret(groupId, month) {
    const db = (0, db_1.getDb)();
    const ref = db.collection('drawSecrets').doc(secretDocId(groupId, month));
    return db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (snap.exists) {
            const existing = snap.data();
            if (existing.commitHash) {
                return { commitHash: existing.commitHash };
            }
        }
        const seedBytes = node_crypto_1.default.randomBytes(32);
        const seedHex = seedBytes.toString('hex');
        const commitHash = node_crypto_1.default.createHash('sha256').update(seedBytes).digest('hex');
        tx.set(ref, {
            groupId,
            month,
            seedHex,
            commitHash,
            createdAt: firestore_1.FieldValue.serverTimestamp(),
        });
        return { commitHash };
    });
}
/**
 * Reads the server-only secret seed for a draw. Never expose before the draw is closed/selected.
 */
async function readDrawSecretSeed(groupId, month) {
    const db = (0, db_1.getDb)();
    const snap = await db.collection('drawSecrets').doc(secretDocId(groupId, month)).get();
    if (!snap.exists) {
        throw new Error(`Missing server draw secret for ${groupId} month ${month}.`);
    }
    const data = snap.data();
    if (!data.seedHex || !data.commitHash) {
        throw new Error(`Corrupted server draw secret for ${groupId} month ${month}.`);
    }
    return { seedHex: data.seedHex, commitHash: data.commitHash };
}
/**
 * Unbiased verifiable lottery selection using HMAC-SHA256(seed, "${groupId}:${month}:${candidateCount}")
 * with rejection sampling over uint32 space. Never uses Math.random() or biased modulo.
 */
async function selectVerifiableWinner(params) {
    const sortedCandidates = [...params.candidateIds].sort((a, b) => a.localeCompare(b));
    if (sortedCandidates.length === 0) {
        throw new Error('Cannot select a winner from an empty candidate list.');
    }
    const seedBytes = Buffer.from(params.seedHex, 'hex');
    const selection = await (0, chitMath_1.selectUnbiasedIndexAsync)(sortedCandidates.length, (counter) => {
        const message = (0, chitMath_1.buildLotteryHmacMessage)(params.groupId, params.month, sortedCandidates.length, counter);
        return node_crypto_1.default.createHmac('sha256', seedBytes).update(message).digest();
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
function computeDrawResultHash(params) {
    const payload = (0, chitMath_1.buildDrawResultHashPayload)(params);
    return node_crypto_1.default.createHash('sha256').update(payload, 'utf8').digest('hex');
}
/**
 * Appends an immutable audit entry into groups/{groupId}/drawLogs.
 */
async function appendDrawLog(params) {
    const db = (0, db_1.getDb)();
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
        createdAt: firestore_1.FieldValue.serverTimestamp(),
    });
}
//# sourceMappingURL=secrets.js.map