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
exports.settleDraw = settleDraw;
const app_1 = require("firebase-admin/app");
const firestore_1 = require("firebase-admin/firestore");
const storage_1 = require("firebase-admin/storage");
const logger = __importStar(require("firebase-functions/logger"));
const db_1 = require("../db");
const chitMath_1 = require("./chitMath");
const notifications_1 = require("./notifications");
const secrets_1 = require("./secrets");
/**
 * Generates a lightweight, standards-compliant PDF buffer for Draw Minutes
 * so zero external PDF runtime dependencies are needed in Cloud Functions.
 */
function buildMinutesPdfBuffer(lines) {
    const escapePdfText = (input) => input
        .replace(/[^\x20-\x7E]/g, ' ')
        .replace(/\\/g, '\\\\')
        .replace(/\(/g, '\\(')
        .replace(/\)/g, '\\)');
    const contentLines = ['BT', '/F1 11 Tf', '50 760 Td', '16 TL'];
    lines.forEach((line, idx) => {
        const safe = escapePdfText(line);
        if (idx === 0) {
            contentLines.push(`/F1 15 Tf (${safe}) Tj /F1 11 Tf`);
        }
        else {
            contentLines.push(`T* (${safe}) Tj`);
        }
    });
    contentLines.push('ET');
    const stream = contentLines.join('\n');
    const objects = [
        '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
        '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
        '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj',
        `4 0 obj << /Length ${Buffer.byteLength(stream, 'utf8')} >> stream\n${stream}\nendstream endobj`,
        '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
    ];
    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    for (const obj of objects) {
        offsets.push(Buffer.byteLength(pdf, 'utf8'));
        pdf += `${obj}\n`;
    }
    const xrefPos = Buffer.byteLength(pdf, 'utf8');
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objects.length; i += 1) {
        pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
    return Buffer.from(pdf, 'utf8');
}
/**
 * Atomically settles a drawn cycle:
 * 1. Computes pure integer-rupee settlement & enforces the balance invariant check.
 * 2. Aborts & alerts admins if balance check fails.
 * 3. Updates draw doc, syncs legacy auctions/{month}, marks winner prized, creates payout & installments.
 * 4. Generates Minutes record (Storage PDF with Firestore fallback) and queues member notifications.
 */
async function settleDraw(input) {
    const db = (0, db_1.getDb)();
    const groupRef = db.collection('groups').doc(input.groupId);
    const drawRef = groupRef.collection('draws').doc(String(input.month));
    const [groupSnap, drawSnap, membersSnap, attendanceSnap] = await Promise.all([
        groupRef.get(),
        drawRef.get(),
        groupRef.collection('members').where('status', '==', 'active').get(),
        drawRef.collection('attendance').get(),
    ]);
    if (!groupSnap.exists || !drawSnap.exists) {
        return { settled: false, error: 'Group or draw record not found.' };
    }
    const groupData = groupSnap.data() ?? {};
    const drawData = drawSnap.data() ?? {};
    const groupName = String(groupData.name ?? 'Chit Group');
    const organizerName = String(groupData.organizerName ?? 'Foreman');
    if (drawData.status === 'settled') {
        return { settled: true, alreadySettled: true };
    }
    if (drawData.status !== 'drawn' && drawData.status !== 'closed') {
        return { settled: false, error: `Draw in status "${String(drawData.status)}" cannot be settled.` };
    }
    const winnerId = typeof drawData.winnerId === 'string' ? drawData.winnerId : '';
    const winnerName = typeof drawData.winnerName === 'string' ? drawData.winnerName : 'Member';
    const winningDiscount = Number(drawData.winningDiscount ?? 0);
    const methodUsed = String(drawData.methodUsed ?? 'auction');
    const commitHash = String(drawData.commitHash ?? '');
    const revealedSeed = String(drawData.revealedSeed ?? '');
    const eligibleMemberIds = Array.isArray(drawData.eligibleMemberIds)
        ? drawData.eligibleMemberIds
        : [];
    if (!winnerId) {
        return { settled: false, error: 'Draw has no assigned winner to settle.' };
    }
    const subscription = Math.round(Number(groupData.monthlySubscription ?? 0));
    const numberOfTickets = Math.max(1, Math.round(Number(groupData.totalMembers ?? membersSnap.size)));
    const drawConfigCommission = groupData.drawConfig && typeof groupData.drawConfig.commissionPercent === 'number'
        ? groupData.drawConfig.commissionPercent
        : Number(groupData.commissionPercent ?? 5);
    const commissionPercent = Math.min(7, Math.max(0, drawConfigCommission));
    let settlement;
    try {
        settlement = (0, chitMath_1.calculateChitSettlement)({
            subscription,
            numberOfTickets,
            winningDiscount,
            commissionPercent,
        });
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        await drawRef.update({
            settlementError: msg,
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        });
        await (0, secrets_1.appendDrawLog)({
            groupId: input.groupId,
            groupName,
            month: input.month,
            event: 'settlement_balance_failed',
            actorId: input.actorId,
            actorRole: input.actorRole,
            details: msg,
        });
        await (0, notifications_1.notifyAdminsOfDrawIssue)({
            groupId: input.groupId,
            groupName,
            month: input.month,
            alertType: 'balance_check_failed',
            details: msg,
        });
        return { settled: false, error: msg };
    }
    if (!settlement.balanceCheckPassed) {
        const msg = `Balance invariant failed: tickets(${settlement.numberOfTickets}) * netPayment(${settlement.netPaymentPerMember}) != netChitAmount(${settlement.netChitAmount}) + commission(${settlement.commission}) + remainder(${settlement.remainderRupees})`;
        await drawRef.update({
            settlementError: msg,
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        });
        await (0, secrets_1.appendDrawLog)({
            groupId: input.groupId,
            groupName,
            month: input.month,
            event: 'settlement_balance_failed',
            actorId: input.actorId,
            actorRole: input.actorRole,
            details: msg,
        });
        await (0, notifications_1.notifyAdminsOfDrawIssue)({
            groupId: input.groupId,
            groupName,
            month: input.month,
            alertType: 'balance_check_failed',
            details: msg,
        });
        return { settled: false, error: msg };
    }
    const resultHash = (0, secrets_1.computeDrawResultHash)({
        groupId: input.groupId,
        month: input.month,
        methodUsed,
        winnerId,
        winningDiscount: settlement.winningDiscount,
        netChitAmount: settlement.netChitAmount,
        shareOfDiscountPerMember: settlement.shareOfDiscountPerMember,
        commission: settlement.commission,
        commitHash,
        revealedSeed,
        eligibleMemberIds,
    });
    // Collect witnesses & attendees for statutory minutes
    const witnessNames = [];
    const attendeeNames = [];
    attendanceSnap.docs.forEach((docSnap) => {
        const d = docSnap.data();
        const nm = typeof d.memberName === 'string' && d.memberName ? d.memberName : docSnap.id;
        attendeeNames.push(nm);
        if (d.isWitness === true) {
            witnessNames.push(nm);
        }
    });
    const conductedAtIso = new Date().toISOString();
    const minutesRecord = {
        groupId: input.groupId,
        groupName,
        organizerName,
        month: input.month,
        conductedAt: conductedAtIso,
        mode: String(drawData.mode ?? 'auction'),
        methodUsed,
        eligibleCount: eligibleMemberIds.length,
        witnessNames,
        attendeeNames,
        winnerName,
        winnerId,
        grossChitAmount: settlement.grossChitAmount,
        winningDiscount: settlement.winningDiscount,
        foremanCommission: settlement.commission,
        distributableDiscount: settlement.distributableDiscount,
        shareOfDiscountPerMember: settlement.shareOfDiscountPerMember,
        remainderRupees: settlement.remainderRupees,
        netPaymentPerMember: settlement.netPaymentPerMember,
        netChitAmount: settlement.netChitAmount,
        commitHash,
        revealedSeed,
        resultHash,
        registrarFilingNote: 'Under Section 17 of the Chit Funds Act, 1982, the foreman must file certified copies of draw minutes with the Registrar of Chits within 21 days.',
        generatedAt: conductedAtIso,
    };
    // Attempt PDF upload to Cloud Storage; gracefully fall back to Firestore-only minutes if Storage isn't enabled
    let minutesPdfUrl = null;
    try {
        const pdfBuffer = buildMinutesPdfBuffer([
            `ApnaChit — Official Draw Minutes (Month ${input.month})`,
            `Group: ${groupName} (${input.groupId})`,
            `Organizer / Foreman: ${organizerName}`,
            `Conducted At (IST): ${(0, notifications_1.formatIstDateTime)(new Date(conductedAtIso))}`,
            `Method: ${methodUsed} | Eligible Subscribers: ${eligibleMemberIds.length}`,
            `Witnesses (${witnessNames.length}): ${witnessNames.join(', ') || 'Recorded in ledger'}`,
            '------------------------------------------------------------',
            `Prized Subscriber: ${winnerName} (${winnerId})`,
            `Gross Chit Amount: Rs. ${settlement.grossChitAmount.toLocaleString('en-IN')}`,
            `Winning Discount: Rs. ${settlement.winningDiscount.toLocaleString('en-IN')}`,
            `Foreman Commission (${settlement.commissionPercent}%): Rs. ${settlement.commission.toLocaleString('en-IN')}`,
            `Share of Discount / Member: Rs. ${settlement.shareOfDiscountPerMember.toLocaleString('en-IN')}`,
            `Ledger Remainder: Rs. ${settlement.remainderRupees}`,
            `Net Installment Payable / Member: Rs. ${settlement.netPaymentPerMember.toLocaleString('en-IN')}`,
            `Net Chit Amount (Payout): Rs. ${settlement.netChitAmount.toLocaleString('en-IN')}`,
            '------------------------------------------------------------',
            `Commit Hash (SHA-256): ${commitHash}`,
            `Revealed Seed: ${revealedSeed}`,
            `Result Hash (SHA-256): ${resultHash}`,
            'Note: File signed minutes with the Registrar of Chits within 21 days (Chit Funds Act, 1982).',
        ]);
        const app = (0, app_1.getApps)().length > 0 ? (0, app_1.getApp)() : (0, app_1.initializeApp)();
        const bucket = (0, storage_1.getStorage)(app).bucket();
        const storagePath = `draws/${input.groupId}/${input.month}/minutes.pdf`;
        await bucket.file(storagePath).save(pdfBuffer, {
            contentType: 'application/pdf',
            resumable: false,
        });
        minutesPdfUrl = storagePath;
    }
    catch (err) {
        logger.info('Minutes PDF Storage upload unavailable; falling back to Firestore minutes record', {
            groupId: input.groupId,
            month: input.month,
            error: err instanceof Error ? err.message : String(err),
        });
        minutesPdfUrl = null;
    }
    // Atomic Firestore transaction for settlement ledger consistency
    const txResult = await db.runTransaction(async (tx) => {
        const freshDraw = await tx.get(drawRef);
        if (!freshDraw.exists) {
            return { settled: false, alreadySettled: false };
        }
        const freshData = freshDraw.data() ?? {};
        if (freshData.status === 'settled') {
            return { settled: true, alreadySettled: true };
        }
        if (freshData.status !== 'drawn' && freshData.status !== 'closed') {
            return { settled: false, alreadySettled: false };
        }
        const winnerMemberRef = groupRef.collection('members').doc(winnerId);
        const winnerMemberSnap = await tx.get(winnerMemberRef);
        // Pre-read existing installments for active members so we never overwrite paid installments
        const installmentRefs = membersSnap.docs.map((mDoc) => {
            const uid = typeof mDoc.data().userId === 'string' ? mDoc.data().userId : mDoc.id;
            return {
                uid,
                ref: groupRef.collection('installments').doc(`m${input.month}_${uid}`),
            };
        });
        const installmentSnaps = await Promise.all(installmentRefs.map((entry) => tx.get(entry.ref)));
        const nowTs = firestore_1.Timestamp.now();
        const todayDateStr = new Date().toISOString().slice(0, 10);
        // 1. Mark draw settled
        tx.update(drawRef, {
            status: 'settled',
            grossChitAmount: settlement.grossChitAmount,
            winningDiscount: settlement.winningDiscount,
            netChitAmount: settlement.netChitAmount,
            foremanCommission: settlement.commission,
            distributableDiscount: settlement.distributableDiscount,
            shareOfDiscountPerMember: settlement.shareOfDiscountPerMember,
            remainderRupees: settlement.remainderRupees,
            netPaymentPerMember: settlement.netPaymentPerMember,
            hasCommissionShortfall: settlement.hasCommissionShortfall,
            commissionShortfallRupees: settlement.commissionShortfallRupees,
            resultHash,
            settledAt: nowTs,
            minutesPdfUrl,
            minutesStoredInFirestore: true,
            awaitingOrganizerConfirmation: false,
            settlementError: null,
            stuckFlagged: false,
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        });
        // 2. Store structured minutes document inside Firestore (guaranteed fallback & instant viewer)
        tx.set(drawRef.collection('minutes').doc('record'), {
            ...minutesRecord,
            minutesPdfUrl,
            createdAt: firestore_1.FieldValue.serverTimestamp(),
        });
        // 3. Sync legacy groups/{groupId}/auctions/{month} so existing tabs & charts stay accurate
        tx.set(groupRef.collection('auctions').doc(String(input.month)), {
            groupId: input.groupId,
            month: input.month,
            winnerId,
            winnerName,
            bidAmount: settlement.winningDiscount,
            discount: settlement.winningDiscount,
            dividendPerMember: settlement.shareOfDiscountPerMember,
            netPayout: settlement.netChitAmount,
            date: todayDateStr,
        });
        // 4. Mark winner as prized in group membership
        if (winnerMemberSnap.exists) {
            tx.update(winnerMemberRef, {
                prized: true,
                prizedMonth: input.month,
            });
        }
        // 5. Lock group drawConfig after first settled draw
        tx.update(groupRef, {
            firstDrawCompleted: true,
        });
        // 6. Create pending payout for the prized subscriber
        const payoutRef = groupRef.collection('payouts').doc(`draw_m${input.month}_${winnerId}`);
        tx.set(payoutRef, {
            groupId: input.groupId,
            userId: winnerId,
            month: input.month,
            amount: settlement.netChitAmount,
            status: 'pending',
            paidAt: null,
        });
        // 7. Create/update each active member's installment for this cycle
        installmentRefs.forEach((entry, idx) => {
            const existingSnap = installmentSnaps[idx];
            if (existingSnap.exists) {
                const existingData = existingSnap.data() ?? {};
                if (existingData.status !== 'paid') {
                    tx.update(entry.ref, {
                        amountDue: settlement.netPaymentPerMember,
                        note: `Settled via Month ${input.month} draw (share of discount Rs. ${settlement.shareOfDiscountPerMember})`,
                    });
                }
            }
            else {
                tx.set(entry.ref, {
                    groupId: input.groupId,
                    userId: entry.uid,
                    month: input.month,
                    amountDue: settlement.netPaymentPerMember,
                    amountPaid: 0,
                    status: 'pending',
                    paymentMode: '',
                    note: `Settled via Month ${input.month} draw (share of discount Rs. ${settlement.shareOfDiscountPerMember})`,
                    paidAt: null,
                });
            }
        });
        return { settled: true, alreadySettled: false };
    });
    if (!txResult.settled) {
        return { settled: false, error: 'Draw state changed concurrently before settlement completed.' };
    }
    if (txResult.alreadySettled) {
        return { settled: true, alreadySettled: true };
    }
    await (0, secrets_1.appendDrawLog)({
        groupId: input.groupId,
        groupName,
        month: input.month,
        event: 'settled',
        actorId: input.actorId,
        actorRole: input.actorRole,
        details: `Settled Month ${input.month}. Winner: ${winnerName}. Net chit amount: Rs. ${settlement.netChitAmount}, Share of discount: Rs. ${settlement.shareOfDiscountPerMember}, Net payment: Rs. ${settlement.netPaymentPerMember}, Remainder: Rs. ${settlement.remainderRupees}.`,
    });
    // Notify all active group members
    await (0, notifications_1.notifyGroupMembers)({
        groupId: input.groupId,
        eventPrefix: `draw_result_${input.groupId}_${input.month}`,
        templateId: 'draw_result',
        category: 'mandatory',
        buildData: (recipient) => ({
            firstName: recipient.displayName,
            groupName,
            groupId: input.groupId,
            month: input.month,
            winnerName,
            winningDiscount: settlement.winningDiscount,
            netChitAmount: settlement.netChitAmount,
            shareOfDiscountPerMember: settlement.shareOfDiscountPerMember,
            netPaymentPerMember: settlement.netPaymentPerMember,
            commitHashShort: commitHash ? `${commitHash.slice(0, 12)}...` : '—',
        }),
    });
    return { settled: true };
}
//# sourceMappingURL=settle.js.map