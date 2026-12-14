"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.voidDraw = exports.confirmDrawSettlement = exports.postponeDraw = exports.extendDraw = exports.runDrawNow = exports.confirmAttendance = exports.joinWitnessList = exports.scheduleDraw = exports.getServerTime = exports.processScheduledDraws = void 0;
const firestore_1 = require("firebase-admin/firestore");
const logger = __importStar(require("firebase-functions/logger"));
const https_1 = require("firebase-functions/v2/https");
const scheduler_1 = require("firebase-functions/v2/scheduler");
const config_1 = require("../config");
const db_1 = require("../db");
const closeAuction_1 = require("./closeAuction");
const notifications_1 = require("./notifications");
const runLottery_1 = require("./runLottery");
const secrets_1 = require("./secrets");
const settle_1 = require("./settle");
const LOCK_TTL_MS = 55_000;
const STUCK_THRESHOLD_MS = 15 * 60_000;
const CLOSING_SOON_WINDOW_MS = 10 * 60_000;
async function getCallerRole(uid, email) {
    const db = (0, db_1.getDb)();
    const userSnap = await db.collection('users').doc(uid).get();
    const data = userSnap.data() ?? {};
    const adminEmails = (0, config_1.getAdminEmails)().map((e) => e.toLowerCase());
    const isBootstrapAdmin = Boolean(email && adminEmails.includes(email.toLowerCase()));
    const role = data.role === 'admin' || isBootstrapAdmin
        ? 'admin'
        : data.role === 'organizer'
            ? 'organizer'
            : 'member';
    return {
        isAdmin: role === 'admin',
        role,
        displayName: typeof data.displayName === 'string' && data.displayName ? data.displayName : 'User',
    };
}
async function assertOrganizerOrAdmin(uid, email, groupId) {
    const db = (0, db_1.getDb)();
    const [caller, groupSnap] = await Promise.all([
        getCallerRole(uid, email),
        db.collection('groups').doc(groupId).get(),
    ]);
    if (!groupSnap.exists) {
        throw new https_1.HttpsError('not-found', 'Chit group not found.');
    }
    const groupData = groupSnap.data() ?? {};
    if (caller.isAdmin) {
        return { actorRole: 'admin', groupData };
    }
    if (groupData.organizerId === uid) {
        return { actorRole: 'organizer', groupData };
    }
    throw new https_1.HttpsError('permission-denied', 'Only the group organizer or an administrator can perform this action.');
}
/**
 * Acquires a short-lived Firestore transaction lock in drawLocks/{groupId}_{month}
 * so parallel scheduler ticks or retries can never draw twice.
 */
async function withDrawLock(groupId, month, fn) {
    const db = (0, db_1.getDb)();
    const lockRef = db.collection('drawLocks').doc(`${groupId}_${month}`);
    const nowMs = Date.now();
    const acquired = await db.runTransaction(async (tx) => {
        const snap = await tx.get(lockRef);
        if (snap.exists) {
            const expiresAtMs = Number(snap.data()?.expiresAtMs ?? 0);
            if (expiresAtMs > nowMs) {
                return false;
            }
        }
        tx.set(lockRef, {
            groupId,
            month,
            lockedAtMs: nowMs,
            expiresAtMs: nowMs + LOCK_TTL_MS,
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        });
        return true;
    });
    if (!acquired) {
        return null;
    }
    try {
        return await fn();
    }
    finally {
        await lockRef.delete().catch(() => undefined);
    }
}
/**
 * Snapshots eligible non-prized members (and optionally enforces up-to-date installments)
 * plus assigns deterministic seat numbers for anonymised open-auction labels.
 */
async function buildEligibleSnapshot(groupId, month, eligibleRule) {
    const db = (0, db_1.getDb)();
    const groupRef = db.collection('groups').doc(groupId);
    const [membersSnap, auctionsSnap, installmentsSnap] = await Promise.all([
        groupRef.collection('members').where('status', '==', 'active').get(),
        groupRef.collection('auctions').get(),
        groupRef.collection('installments').get(),
    ]);
    const prizedSet = new Set();
    auctionsSnap.docs.forEach((docSnap) => {
        const d = docSnap.data();
        if (Number(d.month) < month && typeof d.winnerId === 'string' && d.winnerId) {
            prizedSet.add(d.winnerId);
        }
    });
    const overdueMembers = new Set();
    if (eligibleRule === 'non_prized_and_upto_date') {
        installmentsSnap.docs.forEach((docSnap) => {
            const d = docSnap.data();
            const instMonth = Number(d.month ?? 0);
            const uid = typeof d.userId === 'string' ? d.userId : '';
            if (uid && instMonth > 0 && instMonth < month && d.status === 'overdue') {
                overdueMembers.add(uid);
            }
        });
    }
    const activeMembers = membersSnap.docs
        .map((mDoc) => {
        const d = mDoc.data();
        return {
            uid: typeof d.userId === 'string' ? d.userId : mDoc.id,
            prized: d.prized === true,
            seatNumber: typeof d.seatNumber === 'number' ? d.seatNumber : null,
        };
    })
        .sort((a, b) => a.uid.localeCompare(b.uid));
    const seatMap = {};
    const eligibleMemberIds = [];
    activeMembers.forEach((member, idx) => {
        seatMap[member.uid] = member.seatNumber ?? idx + 1;
        const alreadyPrized = member.prized || prizedSet.has(member.uid);
        const isOverdue = overdueMembers.has(member.uid);
        if (!alreadyPrized && !isOverdue) {
            eligibleMemberIds.push(member.uid);
        }
    });
    return { eligibleMemberIds, seatMap };
}
async function advanceDrawStateMachine(groupId, month) {
    const db = (0, db_1.getDb)();
    const groupRef = db.collection('groups').doc(groupId);
    const drawRef = groupRef.collection('draws').doc(String(month));
    const [groupSnap, drawSnap] = await Promise.all([groupRef.get(), drawRef.get()]);
    if (!groupSnap.exists || !drawSnap.exists)
        return;
    const groupData = groupSnap.data() ?? {};
    const drawData = drawSnap.data() ?? {};
    const groupName = String(groupData.name ?? 'Chit Group');
    const drawConfig = groupData.drawConfig ?? {};
    const status = String(drawData.status ?? '');
    const nowMs = Date.now();
    const toMs = (ts) => ts && typeof ts.toMillis === 'function' ? ts.toMillis() : 0;
    const attendanceOpensAtMs = toMs(drawData.attendanceOpensAt);
    const scheduledAtMs = toMs(drawData.scheduledAt);
    const closesAtMs = toMs(drawData.closesAt);
    const quorumRequired = Math.max(1, Number(drawData.quorumRequired ?? drawConfig.quorumWitnesses ?? 2));
    const quorumGraceMinutes = Math.max(1, Number(drawConfig.quorumGraceMinutes ?? 15));
    // State 1: scheduled -> attendance_open
    if (status === 'scheduled' && attendanceOpensAtMs > 0 && nowMs >= attendanceOpensAtMs) {
        const eligibleRule = drawConfig.lottery?.eligibleRule === 'non_prized_all'
            ? 'non_prized_all'
            : 'non_prized_and_upto_date';
        const [{ commitHash }, snapshot] = await Promise.all([
            (0, secrets_1.ensureDrawCommitSecret)(groupId, month),
            buildEligibleSnapshot(groupId, month, eligibleRule),
        ]);
        await drawRef.update({
            status: 'attendance_open',
            commitHash,
            eligibleMemberIds: snapshot.eligibleMemberIds,
            seatMap: snapshot.seatMap,
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        });
        await (0, secrets_1.appendDrawLog)({
            groupId,
            groupName,
            month,
            event: 'attendance_opened',
            actorId: 'system',
            actorRole: 'system',
            details: `Attendance window opened. ${snapshot.eligibleMemberIds.length} eligible member(s) snapshotted. Commit hash published: ${commitHash.slice(0, 16)}...`,
        });
        await (0, notifications_1.notifyGroupMembers)({
            groupId,
            eventPrefix: `attendance_open_${groupId}_${month}`,
            templateId: 'attendance_open',
            category: 'mandatory',
            buildData: (recipient) => ({
                firstName: recipient.displayName,
                groupName,
                groupId,
                month,
                quorumRequired,
            }),
        });
        return;
    }
    // State 2: attendance_open -> bidding_open / run lottery / postponed_no_quorum
    if (status === 'attendance_open' && scheduledAtMs > 0 && nowMs >= scheduledAtMs) {
        const witnessIds = Array.isArray(drawData.witnessIds) ? drawData.witnessIds : [];
        const quorumMet = witnessIds.length >= quorumRequired;
        if (!quorumMet) {
            const graceEndMs = scheduledAtMs + quorumGraceMinutes * 60_000;
            if (nowMs >= graceEndMs) {
                await drawRef.update({
                    status: 'postponed_no_quorum',
                    quorumMet: false,
                    updatedAt: firestore_1.FieldValue.serverTimestamp(),
                });
                await (0, secrets_1.appendDrawLog)({
                    groupId,
                    groupName,
                    month,
                    event: 'postponed_no_quorum',
                    actorId: 'system',
                    actorRole: 'system',
                    details: `Postponed after ${quorumGraceMinutes}m grace period: ${witnessIds.length}/${quorumRequired} witnesses present.`,
                });
                await (0, notifications_1.notifyGroupMembers)({
                    groupId,
                    eventPrefix: `draw_postponed_quorum_${groupId}_${month}`,
                    templateId: 'draw_postponed',
                    category: 'mandatory',
                    buildData: (recipient) => ({
                        firstName: recipient.displayName,
                        groupName,
                        groupId,
                        month,
                        reason: `Required witness quorum (${quorumRequired}) was not met (${witnessIds.length} present).`,
                    }),
                });
            }
            else {
                await (0, notifications_1.notifyGroupMembers)({
                    groupId,
                    eventPrefix: `quorum_missing_${groupId}_${month}`,
                    templateId: 'quorum_missing',
                    category: 'mandatory',
                    buildData: (recipient) => ({
                        firstName: recipient.displayName,
                        groupName,
                        groupId,
                        month,
                        presentCount: witnessIds.length,
                        quorumRequired,
                    }),
                });
            }
            return;
        }
        const eligibleMemberIds = Array.isArray(drawData.eligibleMemberIds)
            ? drawData.eligibleMemberIds
            : [];
        // Single remaining non-prized subscriber wins automatically (discount 0)
        if (eligibleMemberIds.length === 1) {
            await (0, runLottery_1.runLotteryForDraw)({
                groupId,
                month,
                actorId: 'system',
                actorRole: 'system',
                methodOverride: 'last_member',
                winningDiscountOverride: 0,
            });
            return;
        }
        const mode = String(drawData.mode ?? drawConfig.mode ?? 'auction');
        if (mode === 'lottery' || mode === 'fixed_order') {
            await (0, runLottery_1.runLotteryForDraw)({
                groupId,
                month,
                actorId: 'system',
                actorRole: 'system',
                methodOverride: mode === 'fixed_order' ? 'fixed_order' : 'lottery',
                winningDiscountOverride: 0,
            });
            return;
        }
        // Open auction bidding
        const durationMinutes = Math.max(5, Number(drawConfig.auction?.durationMinutes ?? 30));
        const auctionType = drawData.auctionType === 'sealed' || drawConfig.auction?.type === 'sealed'
            ? 'sealed'
            : 'open';
        const effectiveClosesAt = closesAtMs > nowMs
            ? firestore_1.Timestamp.fromMillis(closesAtMs)
            : firestore_1.Timestamp.fromMillis(nowMs + durationMinutes * 60_000);
        const batch = db.batch();
        batch.update(drawRef, {
            status: 'bidding_open',
            quorumMet: true,
            opensAt: firestore_1.Timestamp.fromMillis(nowMs),
            closesAt: effectiveClosesAt,
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        });
        batch.set(drawRef.collection('leaderboard').doc('public'), {
            highestDiscountRupees: null,
            highestBidderLabel: null,
            bidderCount: 0,
            bidCount: 0,
            auctionType,
            recentBids: [],
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        });
        await batch.commit();
        await (0, secrets_1.appendDrawLog)({
            groupId,
            groupName,
            month,
            event: 'bidding_opened',
            actorId: 'system',
            actorRole: 'system',
            details: `${auctionType} auction opened with ${witnessIds.length} witnesses. Closes at ${effectiveClosesAt.toDate().toISOString()}.`,
        });
        await (0, notifications_1.notifyGroupMembers)({
            groupId,
            eventPrefix: `bidding_open_${groupId}_${month}`,
            templateId: 'bidding_open',
            category: 'mandatory',
            buildData: (recipient) => ({
                firstName: recipient.displayName,
                groupName,
                groupId,
                month,
                auctionType,
                closesAtIst: (0, notifications_1.formatIstDateTime)(effectiveClosesAt.toDate()),
            }),
        });
        return;
    }
    // State 3: bidding_open -> 10m closing reminder, close at closesAt, or flag stuck > 15m
    if (status === 'bidding_open' && closesAtMs > 0) {
        const remainingMs = closesAtMs - nowMs;
        if (remainingMs > 0 && remainingMs <= CLOSING_SOON_WINDOW_MS) {
            await (0, notifications_1.notifyGroupMembers)({
                groupId,
                eventPrefix: `bidding_closing_soon_${groupId}_${month}`,
                templateId: 'bidding_closing_soon',
                category: 'optional',
                buildData: (recipient) => ({
                    firstName: recipient.displayName,
                    groupName,
                    groupId,
                    month,
                    closesAtIst: (0, notifications_1.formatIstDateTime)(new Date(closesAtMs)),
                }),
            });
            return;
        }
        if (nowMs >= closesAtMs) {
            const outcome = await (0, closeAuction_1.closeAuctionForDraw)({
                groupId,
                month,
                actorId: 'system',
                actorRole: 'system',
            });
            if (!outcome.closed && nowMs - closesAtMs >= STUCK_THRESHOLD_MS && drawData.stuckFlagged !== true) {
                await drawRef.update({
                    stuckFlagged: true,
                    updatedAt: firestore_1.FieldValue.serverTimestamp(),
                });
                await (0, secrets_1.appendDrawLog)({
                    groupId,
                    groupName,
                    month,
                    event: 'stuck_flagged',
                    actorId: 'system',
                    actorRole: 'system',
                    details: `Draw remained open >15 minutes past closesAt: ${outcome.error ?? 'Unknown error'}.`,
                });
                await (0, notifications_1.notifyAdminsOfDrawIssue)({
                    groupId,
                    groupName,
                    month,
                    alertType: 'stuck_draw',
                    details: outcome.error ?? 'Draw failed to close automatically after closesAt.',
                });
            }
        }
    }
}
/**
 * Every-minute scheduled runner (Asia/Kolkata) driving all active chit draws idempotently.
 */
exports.processScheduledDraws = (0, scheduler_1.onSchedule)({
    schedule: 'every 1 minutes',
    timeZone: 'Asia/Kolkata',
    timeoutSeconds: 120,
    memory: '256MiB',
}, async () => {
    const db = (0, db_1.getDb)();
    const activeStatuses = ['scheduled', 'attendance_open', 'bidding_open'];
    const snap = await db
        .collectionGroup('draws')
        .where('status', 'in', activeStatuses)
        .limit(100)
        .get();
    for (const docSnap of snap.docs) {
        const data = docSnap.data();
        const groupId = typeof data.groupId === 'string' ? data.groupId : '';
        const month = Number(data.month ?? docSnap.id);
        if (!groupId || !Number.isSafeInteger(month))
            continue;
        try {
            await withDrawLock(groupId, month, () => advanceDrawStateMachine(groupId, month));
        }
        catch (err) {
            logger.error('Error processing scheduled draw tick', {
                groupId,
                month,
                error: err instanceof Error ? err.message : String(err),
            });
        }
    }
});
/**
 * Lightweight server clock endpoint used by the UI countdown & automation-deployed detection.
 */
exports.getServerTime = (0, https_1.onCall)(async () => {
    const now = new Date();
    return {
        serverTimeMs: now.getTime(),
        serverTimeIso: now.toISOString(),
        automationDeployed: true,
    };
});
/**
 * Organizer or admin schedules (or reschedules) a monthly draw.
 */
exports.scheduleDraw = (0, https_1.onCall)(async (request) => {
    if (!request.auth?.uid) {
        throw new https_1.HttpsError('unauthenticated', 'Sign in required.');
    }
    const payload = (request.data ?? {});
    const groupId = typeof payload.groupId === 'string' ? payload.groupId.trim() : '';
    const month = Number(payload.month);
    const scheduledAtIso = typeof payload.scheduledAt === 'string' ? payload.scheduledAt : '';
    if (!groupId || !Number.isSafeInteger(month) || month < 1 || month > 120) {
        throw new https_1.HttpsError('invalid-argument', 'Valid groupId and cycle month are required.');
    }
    const scheduledDate = new Date(scheduledAtIso);
    if (Number.isNaN(scheduledDate.getTime())) {
        throw new https_1.HttpsError('invalid-argument', 'A valid scheduledAt ISO timestamp is required.');
    }
    const { actorRole, groupData } = await assertOrganizerOrAdmin(request.auth.uid, request.auth.token.email, groupId);
    const db = (0, db_1.getDb)();
    const groupName = String(groupData.name ?? 'Chit Group');
    const drawConfig = (groupData.drawConfig ?? {});
    const auctionCfg = (drawConfig.auction ?? {});
    const lotteryCfg = (drawConfig.lottery ?? {});
    const mode = payload.mode === 'lottery' || payload.mode === 'fixed_order' || payload.mode === 'auction'
        ? payload.mode
        : drawConfig.mode === 'lottery' || drawConfig.mode === 'fixed_order'
            ? drawConfig.mode
            : 'auction';
    const auctionType = payload.auctionType === 'sealed' || auctionCfg.type === 'sealed' ? 'sealed' : 'open';
    const attendanceWindowMinutes = Math.max(1, Number(drawConfig.attendanceWindowMinutes ?? 15));
    const durationMinutes = Math.max(5, Number(auctionCfg.durationMinutes ?? 30));
    const quorumRequired = Math.max(1, Number(drawConfig.quorumWitnesses ?? 2));
    const eligibleRule = lotteryCfg.eligibleRule === 'non_prized_all'
        ? 'non_prized_all'
        : 'non_prized_and_upto_date';
    const drawRef = db.collection('groups').doc(groupId).collection('draws').doc(String(month));
    const existingSnap = await drawRef.get();
    if (existingSnap.exists) {
        const st = String(existingSnap.data()?.status ?? '');
        if (st === 'settled' || st === 'drawn') {
            throw new https_1.HttpsError('failed-precondition', `Month ${month} draw is already ${st} and cannot be overwritten.`);
        }
    }
    const [{ commitHash }, snapshot] = await Promise.all([
        (0, secrets_1.ensureDrawCommitSecret)(groupId, month),
        buildEligibleSnapshot(groupId, month, eligibleRule),
    ]);
    const scheduledMs = scheduledDate.getTime();
    const attendanceOpensAt = firestore_1.Timestamp.fromMillis(scheduledMs - attendanceWindowMinutes * 60_000);
    const scheduledTs = firestore_1.Timestamp.fromMillis(scheduledMs);
    const closesTs = firestore_1.Timestamp.fromMillis(scheduledMs + durationMinutes * 60_000);
    await drawRef.set({
        groupId,
        groupName,
        month,
        mode,
        auctionType,
        status: 'scheduled',
        scheduledAt: scheduledTs,
        attendanceOpensAt,
        opensAt: scheduledTs,
        closesAt: closesTs,
        extendedCount: 0,
        quorumRequired,
        quorumMet: false,
        witnessIds: [],
        eligibleMemberIds: snapshot.eligibleMemberIds,
        seatMap: snapshot.seatMap,
        commitHash,
        revealedSeed: null,
        resultHash: null,
        winnerId: null,
        winnerName: null,
        winningDiscount: null,
        grossChitAmount: null,
        netChitAmount: null,
        foremanCommission: null,
        distributableDiscount: null,
        shareOfDiscountPerMember: null,
        remainderRupees: null,
        netPaymentPerMember: null,
        hasCommissionShortfall: false,
        commissionShortfallRupees: 0,
        methodUsed: null,
        settledAt: null,
        minutesPdfUrl: null,
        minutesStoredInFirestore: false,
        voidReason: null,
        voidedBy: null,
        voidedAt: null,
        stuckFlagged: false,
        settlementError: null,
        awaitingOrganizerConfirmation: false,
        bidCount: 0,
        manualFallback: false,
        createdAt: firestore_1.FieldValue.serverTimestamp(),
        updatedAt: firestore_1.FieldValue.serverTimestamp(),
    });
    await (0, secrets_1.appendDrawLog)({
        groupId,
        groupName,
        month,
        event: 'scheduled',
        actorId: request.auth.uid,
        actorRole,
        details: `Scheduled Month ${month} (${mode}) for ${(0, notifications_1.formatIstDateTime)(scheduledDate)} IST. Commit hash: ${commitHash.slice(0, 16)}...`,
    });
    await (0, notifications_1.notifyGroupMembers)({
        groupId,
        eventPrefix: `draw_scheduled_${groupId}_${month}_${Math.floor(scheduledMs / 60_000)}`,
        templateId: 'draw_scheduled',
        category: 'mandatory',
        buildData: (recipient) => ({
            firstName: recipient.displayName,
            groupName,
            groupId,
            month,
            mode,
            scheduledTimeIst: (0, notifications_1.formatIstDateTime)(scheduledDate),
        }),
    });
    return { ok: true, commitHash, eligibleCount: snapshot.eligibleMemberIds.length };
});
async function recordAttendanceAndWitness(params) {
    const db = (0, db_1.getDb)();
    const groupRef = db.collection('groups').doc(params.groupId);
    const drawRef = groupRef.collection('draws').doc(String(params.month));
    const memberRef = groupRef.collection('members').doc(params.uid);
    const attendanceRef = drawRef.collection('attendance').doc(params.uid);
    const result = await db.runTransaction(async (tx) => {
        const [groupSnap, drawSnap, memberSnap] = await Promise.all([
            tx.get(groupRef),
            tx.get(drawRef),
            tx.get(memberRef),
        ]);
        if (!groupSnap.exists || !drawSnap.exists) {
            throw new https_1.HttpsError('not-found', 'Group or draw not found.');
        }
        const groupData = groupSnap.data() ?? {};
        const isOrganizer = groupData.organizerId === params.uid;
        const isActiveMember = memberSnap.exists && memberSnap.data()?.status === 'active';
        if (!isActiveMember && !isOrganizer) {
            throw new https_1.HttpsError('permission-denied', 'Only active group members can confirm attendance.');
        }
        const drawData = drawSnap.data() ?? {};
        const allowedStatuses = ['scheduled', 'attendance_open', 'bidding_open'];
        if (!allowedStatuses.includes(String(drawData.status ?? ''))) {
            throw new https_1.HttpsError('failed-precondition', 'Attendance window is not open for this draw.');
        }
        const memberName = typeof memberSnap.data()?.name === 'string' && memberSnap.data()?.name
            ? String(memberSnap.data()?.name)
            : String(groupData.organizerName ?? 'Member');
        const witnessSet = new Set(Array.isArray(drawData.witnessIds) ? drawData.witnessIds : []);
        if (params.asWitness) {
            witnessSet.add(params.uid);
        }
        const witnessIds = Array.from(witnessSet);
        const quorumRequired = Math.max(1, Number(drawData.quorumRequired ?? 2));
        const quorumMet = witnessIds.length >= quorumRequired;
        tx.set(attendanceRef, {
            memberId: params.uid,
            memberName,
            isWitness: params.asWitness,
            confirmedAt: firestore_1.FieldValue.serverTimestamp(),
        });
        tx.update(drawRef, {
            witnessIds,
            quorumMet,
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        });
        return {
            groupName: String(groupData.name ?? 'Chit Group'),
            memberName,
            quorumMet,
            witnessCount: witnessIds.length,
        };
    });
    await (0, secrets_1.appendDrawLog)({
        groupId: params.groupId,
        groupName: result.groupName,
        month: params.month,
        event: params.asWitness ? 'witness_joined' : 'attendance_confirmed',
        actorId: params.uid,
        actorRole: 'member',
        details: `${result.memberName} confirmed ${params.asWitness ? 'witness ' : ''}attendance (${result.witnessCount} witness(es)).`,
    });
    return { quorumMet: result.quorumMet, witnessCount: result.witnessCount };
}
exports.joinWitnessList = (0, https_1.onCall)(async (request) => {
    if (!request.auth?.uid) {
        throw new https_1.HttpsError('unauthenticated', 'Sign in required.');
    }
    const payload = (request.data ?? {});
    const groupId = typeof payload.groupId === 'string' ? payload.groupId.trim() : '';
    const month = Number(payload.month);
    if (!groupId || !Number.isSafeInteger(month)) {
        throw new https_1.HttpsError('invalid-argument', 'Valid groupId and month are required.');
    }
    return recordAttendanceAndWitness({
        uid: request.auth.uid,
        groupId,
        month,
        asWitness: true,
    });
});
exports.confirmAttendance = (0, https_1.onCall)(async (request) => {
    if (!request.auth?.uid) {
        throw new https_1.HttpsError('unauthenticated', 'Sign in required.');
    }
    const payload = (request.data ?? {});
    const groupId = typeof payload.groupId === 'string' ? payload.groupId.trim() : '';
    const month = Number(payload.month);
    const asWitness = payload.asWitness !== false;
    if (!groupId || !Number.isSafeInteger(month)) {
        throw new https_1.HttpsError('invalid-argument', 'Valid groupId and month are required.');
    }
    return recordAttendanceAndWitness({
        uid: request.auth.uid,
        groupId,
        month,
        asWitness,
    });
});
/**
 * Organizer or admin runs a due draw manually (only after scheduledAt or in manual mode).
 */
exports.runDrawNow = (0, https_1.onCall)(async (request) => {
    if (!request.auth?.uid) {
        throw new https_1.HttpsError('unauthenticated', 'Sign in required.');
    }
    const payload = (request.data ?? {});
    const groupId = typeof payload.groupId === 'string' ? payload.groupId.trim() : '';
    const month = Number(payload.month);
    const manualOverride = payload.manualMode === true;
    if (!groupId || !Number.isSafeInteger(month)) {
        throw new https_1.HttpsError('invalid-argument', 'Valid groupId and month are required.');
    }
    const { actorRole } = await assertOrganizerOrAdmin(request.auth.uid, request.auth.token.email, groupId);
    const db = (0, db_1.getDb)();
    const drawRef = db.collection('groups').doc(groupId).collection('draws').doc(String(month));
    const drawSnap = await drawRef.get();
    if (!drawSnap.exists) {
        throw new https_1.HttpsError('not-found', 'Scheduled draw not found.');
    }
    const drawData = drawSnap.data() ?? {};
    const status = String(drawData.status ?? '');
    const scheduledTs = drawData.scheduledAt;
    const scheduledMs = scheduledTs && typeof scheduledTs.toMillis === 'function' ? scheduledTs.toMillis() : 0;
    if (!manualOverride && scheduledMs > Date.now() && actorRole !== 'admin') {
        throw new https_1.HttpsError('failed-precondition', 'Draw cannot be run before its scheduled time unless in manual mode.');
    }
    const outcome = await withDrawLock(groupId, month, async () => {
        if (status === 'bidding_open' || status === 'closed') {
            return (0, closeAuction_1.closeAuctionForDraw)({
                groupId,
                month,
                actorId: request.auth.uid,
                actorRole,
            });
        }
        if (status === 'postponed_no_bids') {
            return (0, runLottery_1.runLotteryForDraw)({
                groupId,
                month,
                actorId: request.auth.uid,
                actorRole,
                methodOverride: 'no_bid_lottery',
                winningDiscountOverride: 0,
            });
        }
        if (status === 'scheduled' || status === 'attendance_open') {
            await (0, secrets_1.ensureDrawCommitSecret)(groupId, month);
            const mode = String(drawData.mode ?? 'auction');
            if (mode === 'auction') {
                await advanceDrawStateMachine(groupId, month);
                return { ok: true, status: 'advanced' };
            }
            return (0, runLottery_1.runLotteryForDraw)({
                groupId,
                month,
                actorId: request.auth.uid,
                actorRole,
                methodOverride: mode === 'fixed_order' ? 'fixed_order' : 'lottery',
                winningDiscountOverride: 0,
            });
        }
        if (status === 'drawn') {
            return (0, settle_1.settleDraw)({
                groupId,
                month,
                actorId: request.auth.uid,
                actorRole,
            });
        }
        throw new https_1.HttpsError('failed-precondition', `Draw is already in status "${status}".`);
    });
    return { ok: true, outcome };
});
/**
 * Organizer or admin extends an active auction's closing time.
 */
exports.extendDraw = (0, https_1.onCall)(async (request) => {
    if (!request.auth?.uid) {
        throw new https_1.HttpsError('unauthenticated', 'Sign in required.');
    }
    const payload = (request.data ?? {});
    const groupId = typeof payload.groupId === 'string' ? payload.groupId.trim() : '';
    const month = Number(payload.month);
    const addMinutes = Math.min(120, Math.max(1, Math.round(Number(payload.minutes ?? 10))));
    if (!groupId || !Number.isSafeInteger(month)) {
        throw new https_1.HttpsError('invalid-argument', 'Valid groupId and month are required.');
    }
    const { actorRole, groupData } = await assertOrganizerOrAdmin(request.auth.uid, request.auth.token.email, groupId);
    const db = (0, db_1.getDb)();
    const drawRef = db.collection('groups').doc(groupId).collection('draws').doc(String(month));
    const snap = await drawRef.get();
    if (!snap.exists || snap.data()?.status !== 'bidding_open') {
        throw new https_1.HttpsError('failed-precondition', 'Only an open auction can be extended.');
    }
    const currentClose = snap.data()?.closesAt;
    const baseMs = Math.max(Date.now(), currentClose && typeof currentClose.toMillis === 'function' ? currentClose.toMillis() : Date.now());
    const nextClose = firestore_1.Timestamp.fromMillis(baseMs + addMinutes * 60_000);
    await drawRef.update({
        closesAt: nextClose,
        extendedCount: firestore_1.FieldValue.increment(1),
        updatedAt: firestore_1.FieldValue.serverTimestamp(),
    });
    await (0, secrets_1.appendDrawLog)({
        groupId,
        groupName: String(groupData.name ?? 'Chit Group'),
        month,
        event: 'extended_manual',
        actorId: request.auth.uid,
        actorRole,
        details: `Extended auction closing time by ${addMinutes} minute(s) to ${(0, notifications_1.formatIstDateTime)(nextClose.toDate())} IST.`,
    });
    return { ok: true, closesAt: nextClose.toDate().toISOString() };
});
/**
 * Organizer or admin postpones a draw and optionally sets a new scheduled time.
 */
exports.postponeDraw = (0, https_1.onCall)(async (request) => {
    if (!request.auth?.uid) {
        throw new https_1.HttpsError('unauthenticated', 'Sign in required.');
    }
    const payload = (request.data ?? {});
    const groupId = typeof payload.groupId === 'string' ? payload.groupId.trim() : '';
    const month = Number(payload.month);
    const reason = typeof payload.reason === 'string' ? payload.reason.trim() : '';
    const newScheduledAtIso = typeof payload.newScheduledAt === 'string' ? payload.newScheduledAt.trim() : '';
    if (!groupId || !Number.isSafeInteger(month) || reason.length < 3) {
        throw new https_1.HttpsError('invalid-argument', 'Valid groupId, month, and reason are required.');
    }
    const { actorRole, groupData } = await assertOrganizerOrAdmin(request.auth.uid, request.auth.token.email, groupId);
    const db = (0, db_1.getDb)();
    const drawRef = db.collection('groups').doc(groupId).collection('draws').doc(String(month));
    const snap = await drawRef.get();
    if (!snap.exists) {
        throw new https_1.HttpsError('not-found', 'Draw not found.');
    }
    const st = String(snap.data()?.status ?? '');
    if (st === 'settled' || st === 'voided') {
        throw new https_1.HttpsError('failed-precondition', `Cannot postpone a ${st} draw.`);
    }
    const groupName = String(groupData.name ?? 'Chit Group');
    const drawConfig = (groupData.drawConfig ?? {});
    const attendanceMin = Number(drawConfig.attendanceWindowMinutes ?? 15);
    const durationMin = Number((drawConfig.auction ?? {}).durationMinutes ?? 30);
    let rescheduledTimeIst;
    if (newScheduledAtIso) {
        const dt = new Date(newScheduledAtIso);
        if (Number.isNaN(dt.getTime())) {
            throw new https_1.HttpsError('invalid-argument', 'Invalid newScheduledAt timestamp.');
        }
        const ms = dt.getTime();
        rescheduledTimeIst = (0, notifications_1.formatIstDateTime)(dt);
        await drawRef.update({
            status: 'scheduled',
            scheduledAt: firestore_1.Timestamp.fromMillis(ms),
            attendanceOpensAt: firestore_1.Timestamp.fromMillis(ms - attendanceMin * 60_000),
            opensAt: firestore_1.Timestamp.fromMillis(ms),
            closesAt: firestore_1.Timestamp.fromMillis(ms + durationMin * 60_000),
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        });
    }
    else {
        await drawRef.update({
            status: 'postponed_no_quorum',
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        });
    }
    await (0, secrets_1.appendDrawLog)({
        groupId,
        groupName,
        month,
        event: 'postponed_manual',
        actorId: request.auth.uid,
        actorRole,
        details: `Draw postponed: ${reason}${rescheduledTimeIst ? ` (rescheduled to ${rescheduledTimeIst} IST)` : ''}.`,
    });
    await (0, notifications_1.notifyGroupMembers)({
        groupId,
        eventPrefix: `draw_postponed_manual_${groupId}_${month}_${Date.now()}`,
        templateId: 'draw_postponed',
        category: 'mandatory',
        buildData: (recipient) => ({
            firstName: recipient.displayName,
            groupName,
            groupId,
            month,
            reason,
            rescheduledTimeIst,
        }),
    });
    return { ok: true };
});
/**
 * Organizer or admin confirms settlement for a 'drawn' cycle when autoConfirm is false.
 */
exports.confirmDrawSettlement = (0, https_1.onCall)(async (request) => {
    if (!request.auth?.uid) {
        throw new https_1.HttpsError('unauthenticated', 'Sign in required.');
    }
    const payload = (request.data ?? {});
    const groupId = typeof payload.groupId === 'string' ? payload.groupId.trim() : '';
    const month = Number(payload.month);
    if (!groupId || !Number.isSafeInteger(month)) {
        throw new https_1.HttpsError('invalid-argument', 'Valid groupId and month are required.');
    }
    const { actorRole } = await assertOrganizerOrAdmin(request.auth.uid, request.auth.token.email, groupId);
    const outcome = await withDrawLock(groupId, month, () => (0, settle_1.settleDraw)({
        groupId,
        month,
        actorId: request.auth.uid,
        actorRole,
    }));
    if (!outcome || !outcome.settled) {
        throw new https_1.HttpsError('failed-precondition', outcome?.error ?? 'Could not confirm settlement right now.');
    }
    return { ok: true };
});
/**
 * Admin-only callable to void a draw with a mandatory reason.
 * Reverts winner prized status if not yet paid, logs audit entry, and notifies members.
 */
exports.voidDraw = (0, https_1.onCall)(async (request) => {
    if (!request.auth?.uid) {
        throw new https_1.HttpsError('unauthenticated', 'Sign in required.');
    }
    const caller = await getCallerRole(request.auth.uid, request.auth.token.email);
    if (!caller.isAdmin) {
        throw new https_1.HttpsError('permission-denied', 'Only an administrator can void a draw.');
    }
    const payload = (request.data ?? {});
    const groupId = typeof payload.groupId === 'string' ? payload.groupId.trim() : '';
    const month = Number(payload.month);
    const reason = typeof payload.reason === 'string' ? payload.reason.trim() : '';
    if (!groupId || !Number.isSafeInteger(month) || reason.length < 5) {
        throw new https_1.HttpsError('invalid-argument', 'Valid groupId, month, and a void reason (at least 5 characters) are required.');
    }
    const db = (0, db_1.getDb)();
    const groupRef = db.collection('groups').doc(groupId);
    const drawRef = groupRef.collection('draws').doc(String(month));
    const [groupSnap, drawSnap] = await Promise.all([groupRef.get(), drawRef.get()]);
    if (!groupSnap.exists || !drawSnap.exists) {
        throw new https_1.HttpsError('not-found', 'Group or draw not found.');
    }
    const groupName = String(groupSnap.data()?.name ?? 'Chit Group');
    const drawData = drawSnap.data() ?? {};
    const winnerId = typeof drawData.winnerId === 'string' ? drawData.winnerId : null;
    const batch = db.batch();
    batch.update(drawRef, {
        status: 'voided',
        voidReason: reason,
        voidedBy: request.auth.uid,
        voidedAt: firestore_1.Timestamp.now(),
        stuckFlagged: false,
        awaitingOrganizerConfirmation: false,
        updatedAt: firestore_1.FieldValue.serverTimestamp(),
    });
    if (winnerId) {
        const memberRef = groupRef.collection('members').doc(winnerId);
        const memberSnap = await memberRef.get();
        if (memberSnap.exists && Number(memberSnap.data()?.prizedMonth) === month) {
            batch.update(memberRef, {
                prized: false,
                prizedMonth: null,
            });
        }
    }
    await batch.commit();
    await (0, secrets_1.appendDrawLog)({
        groupId,
        groupName,
        month,
        event: 'voided',
        actorId: request.auth.uid,
        actorRole: 'admin',
        details: `Draw voided by admin. Reason: ${reason}`,
    });
    await (0, notifications_1.notifyGroupMembers)({
        groupId,
        eventPrefix: `draw_voided_${groupId}_${month}`,
        templateId: 'draw_voided',
        category: 'mandatory',
        buildData: (recipient) => ({
            firstName: recipient.displayName,
            groupName,
            groupId,
            month,
            reason,
        }),
    });
    return { ok: true };
});
//# sourceMappingURL=scheduler.js.map