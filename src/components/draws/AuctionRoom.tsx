import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Gavel, Lock, ShieldCheck, TrendingUp, Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  calculateChitSettlement,
  getMaxDiscountRupees,
  validateBidAmount,
} from '../../../shared/chitMath';
import { callPlaceBid, callWithdrawBid } from '../../lib/draws';
import { formatCurrency, formatDateTime, useFormatSettings } from '../../lib/format';
import type { Group } from '../../types/dashboard';
import type { Draw, DrawBid, DrawConfig, PublicLeaderboard } from '../../types/draws';
import { Button } from '../Button';
import { DrawCountdown } from './DrawCountdown';

export interface AuctionRoomProps {
  group: Group;
  draw: Draw;
  drawConfig: DrawConfig;
  leaderboard: PublicLeaderboard | null;
  myBid: DrawBid | null;
  currentUserId: string;
  serverOffsetMs: number;
  automationDeployed: boolean;
}

/**
 * Live interactive Open & Sealed Auction Room.
 * - Open mode displays anonymised leader ("Member 07"), highest discount, and recent bid feed.
 * - Sealed mode displays bidder count only, never others' amounts.
 * - Uses ARIA aria-live="polite" announcements for outbid, extensions, and confirmations.
 */
export function AuctionRoom({
  group,
  draw,
  drawConfig,
  leaderboard,
  myBid,
  currentUserId,
  serverOffsetMs,
  automationDeployed,
}: AuctionRoomProps) {
  useFormatSettings();
  const { t } = useTranslation('dashboard');

  const grossChitAmount = Math.round(group.monthlySubscription * group.totalMembers);
  const auctionType = draw.auctionType === 'sealed' ? 'sealed' : 'open';
  const step = Math.max(1, drawConfig.auction.minBidStepRupees);
  const startingDiscount = Math.max(0, drawConfig.auction.startingDiscountRupees);
  const maxDiscount = getMaxDiscountRupees(grossChitAmount, drawConfig.auction.maxDiscountPercent);

  const highestDiscount =
    auctionType === 'open' ? (leaderboard?.highestDiscountRupees ?? null) : null;
  const minRequired =
    auctionType === 'open' && highestDiscount !== null ? highestDiscount + step : startingDiscount;

  const isEligible = draw.eligibleMemberIds.includes(currentUserId);
  const isBiddingOpen = draw.status === 'bidding_open';

  const [bidInput, setBidInput] = useState<string>(String(minRequired));
  const [submitting, setSubmitting] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>('');
  const prevBidStatusRef = useRef<string | null>(null);
  const prevExtendedCountRef = useRef<number>(draw.extendedCount);

  // Sync suggested input when open highest bid advances above current typed amount
  useEffect(() => {
    const parsed = Number(bidInput);
    if (!Number.isFinite(parsed) || parsed < minRequired) {
      setBidInput(String(Math.min(minRequired, maxDiscount)));
    }
  }, [minRequired, maxDiscount]); // eslint-disable-line react-hooks/exhaustive-deps

  // Announce outbid or anti-snipe extensions politely for screen readers
  useEffect(() => {
    if (myBid?.status === 'outbid' && prevBidStatusRef.current !== 'outbid') {
      setLiveAnnouncement(
        t('draws.auction.outbidAnnouncement', {
          amount: highestDiscount !== null ? formatCurrency(highestDiscount) : '—',
        })
      );
    }
    prevBidStatusRef.current = myBid?.status ?? null;
  }, [myBid?.status, highestDiscount, t]);

  useEffect(() => {
    if (draw.extendedCount > prevExtendedCountRef.current) {
      setLiveAnnouncement(
        t('draws.auction.extendedAnnouncement', {
          count: draw.extendedCount,
        })
      );
    }
    prevExtendedCountRef.current = draw.extendedCount;
  }, [draw.extendedCount, t]);

  const parsedBid = Math.round(Number(bidInput));
  const validation = useMemo(
    () =>
      validateBidAmount({
        discountRupees: Number.isFinite(parsedBid) ? parsedBid : -1,
        grossChitAmount,
        startingDiscountRupees: startingDiscount,
        minBidStepRupees: step,
        maxDiscountPercent: drawConfig.auction.maxDiscountPercent,
        currentHighestDiscount: highestDiscount,
        auctionType,
      }),
    [
      parsedBid,
      grossChitAmount,
      startingDiscount,
      step,
      drawConfig.auction.maxDiscountPercent,
      highestDiscount,
      auctionType,
    ]
  );

  const previewSettlement = useMemo(() => {
    if (!Number.isSafeInteger(parsedBid) || parsedBid < 0 || parsedBid > grossChitAmount) {
      return null;
    }
    try {
      return calculateChitSettlement({
        subscription: Math.round(group.monthlySubscription),
        numberOfTickets: Math.max(1, group.totalMembers),
        winningDiscount: parsedBid,
        commissionPercent: Math.min(7, drawConfig.commissionPercent),
      });
    } catch {
      return null;
    }
  }, [parsedBid, grossChitAmount, group.monthlySubscription, group.totalMembers, drawConfig.commissionPercent]);

  // Withdraw allowed only when > 5 minutes remain before closesAt
  const closesAtMs = draw.closesAt ? new Date(draw.closesAt).getTime() : 0;
  const remainingMs = closesAtMs - (Date.now() + serverOffsetMs);
  const canWithdraw =
    isBiddingOpen &&
    Boolean(myBid && myBid.status !== 'withdrawn') &&
    remainingMs > 5 * 60_000 &&
    automationDeployed;

  const handleQuickBump = (multiplier: number) => {
    const base =
      auctionType === 'open' && highestDiscount !== null
        ? highestDiscount
        : Math.max(startingDiscount, Number.isFinite(parsedBid) ? parsedBid : startingDiscount);
    const next = Math.min(maxDiscount, base + step * multiplier);
    setBidInput(String(next));
    setErrorMsg(null);
  };

  const handlePlaceBid = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!validation.valid) {
      setErrorMsg(
        t('draws.auction.invalidBidRange', {
          min: formatCurrency(validation.minRequiredRupees),
          max: formatCurrency(validation.maxAllowedRupees),
        })
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await callPlaceBid({
        groupId: group.id,
        month: draw.month,
        discountRupees: parsedBid,
      });
      setLiveAnnouncement(
        t('draws.auction.bidPlacedAnnouncement', {
          amount: formatCurrency(res.discountRupees),
        })
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('draws.auction.bidFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async () => {
    setErrorMsg(null);
    setWithdrawing(true);
    try {
      await callWithdrawBid({ groupId: group.id, month: draw.month });
      setLiveAnnouncement(t('draws.auction.bidWithdrawnAnnouncement'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('draws.auction.withdrawFailed'));
    } finally {
      setWithdrawing(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-sm">
      {/* Screen-reader polite live region */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-soft text-primary-text">
            {auctionType === 'sealed' ? (
              <Lock className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Gavel className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <div>
            <h3 className="text-base font-bold text-text">
              {auctionType === 'sealed'
                ? t('draws.auction.sealedTitle', { month: draw.month })
                : t('draws.auction.openTitle', { month: draw.month })}
            </h3>
            <p className="text-xs text-text-muted">
              {auctionType === 'sealed'
                ? t('draws.auction.sealedSubtitle')
                : t('draws.auction.openSubtitle')}
            </p>
          </div>
        </div>

        <DrawCountdown
          targetIso={draw.closesAt}
          serverOffsetMs={serverOffsetMs}
          label={t('draws.countdown.biddingClosesIn')}
        />
      </div>

      {/* Anti-snipe badge if extended */}
      {draw.extendedCount > 0 && (
        <div className="flex items-center gap-2 rounded-xl border border-warning-border bg-warning-soft px-3 py-2 text-xs font-medium text-warning-text">
          <TrendingUp className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {t('draws.auction.antiSnipeNotice', {
              count: draw.extendedCount,
              max: 5,
            })}
          </span>
        </div>
      )}

      {/* Live summary strip */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-surface-muted p-3.5">
          <div className="text-xs font-medium text-text-muted">
            {auctionType === 'sealed'
              ? t('draws.auction.sealedBidCount')
              : t('draws.auction.highestDiscount')}
          </div>
          <div className="mt-1 text-lg font-bold tabular-nums text-text">
            {auctionType === 'sealed'
              ? String(leaderboard?.bidderCount ?? draw.bidCount)
              : highestDiscount !== null
                ? formatCurrency(highestDiscount)
                : '—'}
          </div>
          {auctionType === 'open' && leaderboard?.highestBidderLabel && (
            <div className="mt-0.5 text-xs text-text-muted">
              {t('draws.auction.leadingBidder', { label: leaderboard.highestBidderLabel })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-border bg-surface-muted p-3.5">
          <div className="text-xs font-medium text-text-muted">
            {t('draws.auction.grossChitAmount')}
          </div>
          <div className="mt-1 text-lg font-bold tabular-nums text-text">
            {formatCurrency(grossChitAmount)}
          </div>
          <div className="mt-0.5 text-xs text-text-muted">
            {t('draws.auction.maxDiscountCap', {
              percent: drawConfig.auction.maxDiscountPercent,
              amount: formatCurrency(maxDiscount),
            })}
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface-muted p-3.5">
          <div className="text-xs font-medium text-text-muted">
            {t('draws.auction.myCurrentBid')}
          </div>
          <div className="mt-1 text-lg font-bold tabular-nums text-text">
            {myBid && myBid.status !== 'withdrawn'
              ? formatCurrency(myBid.discountRupees)
              : '—'}
          </div>
          {myBid && (
            <div
              className={`mt-0.5 text-xs font-semibold ${
                myBid.status === 'outbid'
                  ? 'text-danger-text'
                  : myBid.status === 'withdrawn'
                    ? 'text-text-muted'
                    : 'text-success-text'
              }`}
            >
              {t(`draws.auction.bidStatus.${myBid.status}`)}
            </div>
          )}
        </div>
      </div>

      {/* Bidding form */}
      {!automationDeployed ? (
        <div className="rounded-xl border border-warning-border bg-warning-soft p-3.5 text-xs text-warning-text">
          {t('draws.automationNotDeployedBanner')}
        </div>
      ) : !isEligible ? (
        <div className="rounded-xl border border-border bg-surface-muted p-3.5 text-xs text-text-muted">
          {t('draws.auction.notEligibleNotice')}
        </div>
      ) : isBiddingOpen ? (
        <form onSubmit={handlePlaceBid} className="space-y-3 rounded-xl border border-border bg-surface-muted p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="draw-bid-input" className="text-xs font-semibold text-text">
              {t('draws.auction.enterDiscountLabel')}
            </label>
            <span className="text-xs text-text-muted">
              {t('draws.auction.stepHint', {
                step: formatCurrency(step),
                min: formatCurrency(minRequired),
              })}
            </span>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="draw-bid-input"
              type="number"
              inputMode="numeric"
              min={minRequired}
              max={maxDiscount}
              step={step}
              value={bidInput}
              onChange={(e) => {
                setBidInput(e.target.value);
                setErrorMsg(null);
              }}
              className="w-full flex-1 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm font-semibold tabular-nums text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
            <Button
              type="submit"
              variant="primary"
              isLoading={submitting}
              disabled={!validation.valid || submitting}
            >
              {myBid && myBid.status !== 'withdrawn'
                ? t('draws.auction.raiseBidButton')
                : t('draws.auction.placeBidButton')}
            </Button>
          </div>

          {/* Quick step increment buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {[1, 2, 5].map((mult) => (
              <button
                key={mult}
                type="button"
                onClick={() => handleQuickBump(mult)}
                className="rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-semibold text-text transition hover:border-primary hover:bg-primary-soft hover:text-primary-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                +{formatCurrency(step * mult)}
              </button>
            ))}

            {canWithdraw && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleWithdraw}
                isLoading={withdrawing}
                className="ms-auto"
              >
                <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('draws.auction.withdrawButton')}</span>
              </Button>
            )}
          </div>

          {/* Real-time payout & share preview */}
          {previewSettlement && (
            <div className="grid gap-2 border-t border-border pt-3 text-xs sm:grid-cols-3">
              <div>
                <span className="text-text-muted">{t('draws.terms.netChitAmount')}: </span>
                <strong className="tabular-nums text-text">
                  {formatCurrency(previewSettlement.netChitAmount)}
                </strong>
              </div>
              <div>
                <span className="text-text-muted">{t('draws.terms.shareOfDiscount')}: </span>
                <strong className="tabular-nums text-success-text">
                  {formatCurrency(previewSettlement.shareOfDiscountPerMember)}
                </strong>
              </div>
              <div>
                <span className="text-text-muted">{t('draws.terms.netInstallment')}: </span>
                <strong className="tabular-nums text-text">
                  {formatCurrency(previewSettlement.netPaymentPerMember)}
                </strong>
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger-text"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}
        </form>
      ) : null}

      {/* Open auction anonymised recent bid history */}
      {auctionType === 'open' && leaderboard && leaderboard.recentBids.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
              {t('draws.auction.recentBidsTitle')}
            </h4>
            <span className="inline-flex items-center gap-1 text-[11px] text-text-muted">
              <ShieldCheck className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
              {t('draws.auction.anonymisedNote')}
            </span>
          </div>
          <div className="max-h-48 divide-y divide-border overflow-y-auto rounded-xl border border-border bg-surface-muted">
            {leaderboard.recentBids.map((entry, idx) => (
              <div
                key={`${entry.memberLabel}-${entry.placedAt}-${idx}`}
                className="flex items-center justify-between px-3.5 py-2 text-xs"
              >
                <span className="font-semibold text-text">{entry.memberLabel}</span>
                <div className="flex items-center gap-3">
                  <span className="font-mono font-bold tabular-nums text-primary-text">
                    {formatCurrency(entry.discountRupees)}
                  </span>
                  <span className="text-[11px] text-text-muted">
                    {formatDateTime(entry.placedAt)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
