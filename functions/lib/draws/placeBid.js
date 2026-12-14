"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.withdrawBid = exports.placeBid = void 0;
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const db_1 = require("../db");
const chitMath_1 = require("./chitMath");
const notifications_1 = require("./notifications");
const secrets_1 = require("./secrets");
const BID_RATE_LIMIT_MS = 2_000;
const WITHDRAW_CUTOFF_MS = 5 * 60_000;
const MAX_ANTI_SNIPE_EXTENSIONS = 5;
function parseGroupAndMonth(data) {
    const payload = (data ?? {});
    const groupId = typeof payload.groupId === 'string' ? payload.groupId.trim() : '';
    const month = Number(payload.month);
    if (!groupId || !Number.isSafeInteger(month) || month < 1 || month > 120) {
        throw new https_1.HttpsError('invalid-argument', 'Valid groupId and integer month are required.');
    }
    return { groupId, month };
}
/**
 * Server-authoritative callable to place or raise an auction bid.
 * Enforces eligibility snapshot, server deadline, integer rupee step/min/max bounds,
 * 2-second rate limit, anti-sniping extensions (max 5), and anonymised leaderboard updates.
 */
exports.placeBid = (0, https_1.onCall)(async (request) => {
    if (!request.auth?.uid) {
        throw new https_1.HttpsError('unauthenticated', 'You must be signed in to place a bid.');
    }
    const uid = request.auth.uid;
    const payload = (request.data ?? {});
    const { groupId, month } = parseGroupAndMonth(payload);
    const discountRupees = Number(payload.discountRupees);
    if (!Number.isSafeInteger(discountRupees) || discountRupees < 0) {
        throw new https_1.HttpsError('invalid-argument', 'Bid discount must be a whole integer rupee amount.');
    }
    const db = (0, db_1.getDb)();
    const groupRef = db.collection('groups').doc(groupId);
    const drawRef = groupRef.collection('draws').doc(String(month));
    const bidRef = drawRef.collection('bids').doc(uid);
    const leaderboardRef = drawRef.collection('leaderboard').doc('public');
    const rateLimitRef = db.collection('drawRateLimits').doc(`bid_${uid}`);
    const txResult = await db.runTransaction(async (tx) => {
        const [groupSnap, drawSnap, existingBidSnap, leaderboardSnap, rateSnap, memberSnap] = await Promise.all([
            tx.get(groupRef),
            tx.get(drawRef),
            tx.get(bidRef),
            tx.get(leaderboardRef),
            tx.get(rateLimitRef),
            tx.get(groupRef.collection('members').doc(uid)),
        ]);
        if (!groupSnap.exists || !drawSnap.exists) {
            throw new https_1.HttpsError('not-found', 'Chit group or draw was not found.');
        }
        const nowMs = Date.now();
        if (rateSnap.exists) {
            const lastBidMs = Number(rateSnap.data()?.lastBidAtMs ?? 0);
            if (nowMs - lastBidMs < BID_RATE_LIMIT_MS) {
                throw new https_1.HttpsError('resource-exhausted', 'Please wait at least 2 seconds between bids.');
            }
        }
        const groupData = groupSnap.data() ?? {};
        const drawData = drawSnap.data() ?? {};
        if (drawData.status !== 'bidding_open') {
            throw new https_1.HttpsError('failed-precondition', 'Bidding is not currently open for this draw.');
        }
        const closesAt = drawData.closesAt;
        const closesAtMs = closesAt && typeof closesAt.toMillis === 'function' ? closesAt.toMillis() : 0;
        if (nowMs >= closesAtMs) {
            throw new https_1.HttpsError('failed-precondition', 'The auction bidding window has already closed.');
        }
        const eligibleMemberIds = Array.isArray(drawData.eligibleMemberIds)
            ? drawData.eligibleMemberIds
            : [];
        if (!eligibleMemberIds.includes(uid)) {
            throw new https_1.HttpsError('permission-denied', 'You are not on the eligible non-prized subscriber list for this cycle.');
        }
        const drawConfig = groupData.drawConfig ?? {};
        const auctionCfg = drawConfig.auction ?? {};
        const auctionType = drawData.auctionType === 'sealed' || auctionCfg.type === 'sealed' ? 'sealed' : 'open';
        const subscription = Math.round(Number(groupData.monthlySubscription ?? 0));
        const totalMembers = Math.max(1, Math.round(Number(groupData.totalMembers ?? 1)));
        const grossChitAmount = subscription * totalMembers;
        const startingDiscountRupees = Math.max(0, Math.round(Number(auctionCfg.startingDiscountRupees ?? 0)));
        const minBidStepRupees = Math.max(1, Math.round(Number(auctionCfg.minBidStepRupees ?? 500)));
        const maxDiscountPercent = Math.min(100, Math.max(1, Number(auctionCfg.maxDiscountPercent ?? 40)));
        const antiSnipeMinutes = Math.max(0, Number(auctionCfg.antiSnipeExtensionMinutes ?? 3));
        const leaderboardData = leaderboardSnap.exists ? leaderboardSnap.data() ?? {} : {};
        const currentHighestDiscount = typeof leaderboardData.highestDiscountRupees === 'number'
            ? leaderboardData.highestDiscountRupees
            : null;
        const previousLeaderUid = typeof drawData.highestBidderUid === 'string' ? drawData.highestBidderUid : null;
        const validation = (0, chitMath_1.validateBidAmount)({
            discountRupees,
            grossChitAmount,
            startingDiscountRupees,
            minBidStepRupees,
            maxDiscountPercent,
            currentHighestDiscount,
            auctionType,
        });
        if (!validation.valid) {
            throw new https_1.HttpsError('invalid-argument', `Bid rejected (${validation.reasonCode}). Allowed range: Rs. ${validation.minRequiredRupees} to Rs. ${validation.maxAllowedRupees}.`);
        }
        const seatMap = (drawData.seatMap ?? {});
        const seatNumber = typeof seatMap[uid] === 'number'
            ? seatMap[uid]
            : eligibleMemberIds.indexOf(uid) + 1;
        const memberLabel = (0, chitMath_1.formatAnonymousMemberLabel)(seatNumber);
        const memberName = typeof memberSnap.data()?.name === 'string' ? String(memberSnap.data()?.name) : memberLabel;
        const isUpdate = existingBidSnap.exists && existingBidSnap.data()?.status !== 'withdrawn';
        const previousBidCount = Number(drawData.bidCount ?? 0);
        const newBidCount = isUpdate ? previousBidCount : previousBidCount + 1;
        // Anti-sniping check (only when remaining time <= antiSnipeMinutes and extendedCount < 5)
        let extendedCount = Number(drawData.extendedCount ?? 0);
        let newClosesAt = closesAt ?? firestore_1.Timestamp.fromMillis(closesAtMs);
        let wasExtended = false;
        if (antiSnipeMinutes > 0 &&
            extendedCount < MAX_ANTI_SNIPE_EXTENSIONS &&
            closesAtMs - nowMs <= antiSnipeMinutes * 60_000) {
            extendedCount += 1;
            newClosesAt = firestore_1.Timestamp.fromMillis(closesAtMs + antiSnipeMinutes * 60_000);
            wasExtended = true;
        }
        // Write user bid doc
        tx.set(bidRef, {
            memberId: uid,
            memberLabel,
            memberName,
            discountRupees,
            placedAt: firestore_1.Timestamp.fromMillis(nowMs),
            status: 'active',
        });
        // Append immutable bidHistory record
        const historyRef = drawRef.collection('bidHistory').doc();
        tx.set(historyRef, {
            memberId: uid,
            memberLabel,
            discountRupees,
            action: isUpdate ? 'updated' : 'placed',
            createdAt: firestore_1.Timestamp.fromMillis(nowMs),
        });
        // Update rate limit record
        tx.set(rateLimitRef, {
            lastBidAtMs: nowMs,
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        });
        // Mark previous open-auction leader as outbid if surpassed by someone else
        let outbidUserId = null;
        if (auctionType === 'open' &&
            previousLeaderUid &&
            previousLeaderUid !== uid &&
            (currentHighestDiscount === null || discountRupees > currentHighestDiscount)) {
            outbidUserId = previousLeaderUid;
            tx.set(drawRef.collection('bids').doc(previousLeaderUid), { status: 'outbid' }, { merge: true });
        }
        // Update public anonymised leaderboard (sealed auctions only reveal bidder count, never amounts!)
        const prevRecent = Array.isArray(leaderboardData.recentBids)
            ? leaderboardData.recentBids
            : [];
        if (auctionType === 'open') {
            const nextRecent = [
                {
                    memberLabel,
                    discountRupees,
                    placedAt: new Date(nowMs).toISOString(),
                },
                ...prevRecent,
            ].slice(0, 25);
            tx.set(leaderboardRef, {
                highestDiscountRupees: discountRupees,
                highestBidderLabel: memberLabel,
                bidderCount: newBidCount,
                bidCount: Number(leaderboardData.bidCount ?? 0) + 1,
                auctionType: 'open',
                recentBids: nextRecent,
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            });
        }
        else {
            tx.set(leaderboardRef, {
                highestDiscountRupees: null,
                highestBidderLabel: null,
                bidderCount: newBidCount,
                bidCount: Number(leaderboardData.bidCount ?? 0) + 1,
                auctionType: 'sealed',
                recentBids: [],
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            });
        }
        // Update draw doc metadata (closesAt / extendedCount / highestBidderUid for open mode)
        const drawUpdates = {
            bidCount: newBidCount,
            closesAt: newClosesAt,
            extendedCount,
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        };
        if (auctionType === 'open') {
            drawUpdates.highestBidderUid = uid;
        }
        tx.update(drawRef, drawUpdates);
        return {
            groupName: String(groupData.name ?? 'Chit Group'),
            memberLabel,
            auctionType,
            wasExtended,
            extendedCount,
            closesAtIso: newClosesAt.toDate().toISOString(),
            outbidUserId,
        };
    });
    await (0, secrets_1.appendDrawLog)({
        groupId,
        groupName: txResult.groupName,
        month,
        event: 'bid_placed',
        actorId: uid,
        actorRole: 'member',
        details: txResult.auctionType === 'sealed'
            ? `${txResult.memberLabel} submitted a sealed bid.`
            : `${txResult.memberLabel} placed a discount bid of Rs. ${discountRupees}.`,
    });
    if (txResult.wasExtended) {
        await (0, secrets_1.appendDrawLog)({
            groupId,
            groupName: txResult.groupName,
            month,
            event: 'anti_snipe_extended',
            actorId: 'system',
            actorRole: 'system',
            details: `Anti-snipe extension #${txResult.extendedCount}/5 applied. New close time: ${txResult.closesAtIso}.`,
        });
    }
    if (txResult.outbidUserId) {
        await (0, notifications_1.notifyOutbidMember)({
            groupId,
            groupName: txResult.groupName,
            month,
            outbidUserId: txResult.outbidUserId,
            newHighestDiscount: discountRupees,
        });
    }
    return {
        ok: true,
        discountRupees,
        memberLabel: txResult.memberLabel,
        extended: txResult.wasExtended,
        closesAt: txResult.closesAtIso,
    };
});
/**
 * Allows a bidder to withdraw their bid ONLY if > 5 minutes remain before closesAt.
 * Logged in both bidHistory and drawLogs.
 */
exports.withdrawBid = (0, https_1.onCall)(async (request) => {
    if (!request.auth?.uid) {
        throw new https_1.HttpsError('unauthenticated', 'You must be signed in to withdraw a bid.');
    }
    const uid = request.auth.uid;
    const { groupId, month } = parseGroupAndMonth(request.data);
    const db = (0, db_1.getDb)();
    const groupRef = db.collection('groups').doc(groupId);
    const drawRef = groupRef.collection('draws').doc(String(month));
    const bidRef = drawRef.collection('bids').doc(uid);
    const leaderboardRef = drawRef.collection('leaderboard').doc('public');
    const groupSnap = await groupRef.get();
    const drawSnap = await drawRef.get();
    if (!groupSnap.exists || !drawSnap.exists) {
        throw new https_1.HttpsError('not-found', 'Chit group or draw was not found.');
    }
    const drawData = drawSnap.data() ?? {};
    if (drawData.status !== 'bidding_open') {
        throw new https_1.HttpsError('failed-precondition', 'Bids can only be withdrawn while bidding is open.');
    }
    const closesAt = drawData.closesAt;
    const closesAtMs = closesAt && typeof closesAt.toMillis === 'function' ? closesAt.toMillis() : 0;
    const nowMs = Date.now();
    if (closesAtMs - nowMs <= WITHDRAW_CUTOFF_MS) {
        throw new https_1.HttpsError('failed-precondition', 'Bids cannot be withdrawn within the final 5 minutes before closing.');
    }
    const bidSnap = await bidRef.get();
    if (!bidSnap.exists || bidSnap.data()?.status === 'withdrawn') {
        throw new https_1.HttpsError('not-found', 'No active bid found to withdraw.');
    }
    const memberLabel = String(bidSnap.data()?.memberLabel ?? 'Member');
    const prevAmount = Number(bidSnap.data()?.discountRupees ?? 0);
    await bidRef.update({
        status: 'withdrawn',
        withdrawnAt: firestore_1.Timestamp.fromMillis(nowMs),
    });
    await drawRef.collection('bidHistory').add({
        memberId: uid,
        memberLabel,
        discountRupees: prevAmount,
        action: 'withdrawn',
        createdAt: firestore_1.Timestamp.fromMillis(nowMs),
    });
    // Recompute active bids & leaderboard
    const allBidsSnap = await drawRef.collection('bids').get();
    const activeBids = allBidsSnap.docs
        .map((d) => ({ ...d.data(), id: d.id }))
        .filter((b) => b.status !== 'withdrawn');
    const auctionType = drawData.auctionType === 'sealed' ? 'sealed' : 'open';
    if (auctionType === 'open') {
        activeBids.sort((a, b) => Number(b.discountRupees ?? 0) - Number(a.discountRupees ?? 0));
        const top = activeBids[0];
        if (top) {
            await drawRef.collection('bids').doc(String(top.memberId ?? top.id)).set({ status: 'active' }, { merge: true });
        }
        await leaderboardRef.set({
            highestDiscountRupees: top ? Number(top.discountRupees) : null,
            highestBidderLabel: top ? String(top.memberLabel ?? 'Member') : null,
            bidderCount: activeBids.length,
            auctionType: 'open',
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        }, { merge: true });
        await drawRef.update({
            bidCount: activeBids.length,
            highestBidderUid: top ? String(top.memberId ?? top.id) : null,
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        });
    }
    else {
        await leaderboardRef.set({
            highestDiscountRupees: null,
            highestBidderLabel: null,
            bidderCount: activeBids.length,
            auctionType: 'sealed',
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        }, { merge: true });
        await drawRef.update({
            bidCount: activeBids.length,
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        });
    }
    await (0, secrets_1.appendDrawLog)({
        groupId,
        groupName: String(groupSnap.data()?.name ?? 'Chit Group'),
        month,
        event: 'bid_withdrawn',
        actorId: uid,
        actorRole: 'member',
        details: `${memberLabel} withdrew their bid more than 5 minutes before closing.`,
    });
    return { ok: true };
});
//# sourceMappingURL=placeBid.js.map