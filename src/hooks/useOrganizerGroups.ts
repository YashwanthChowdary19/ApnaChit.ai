import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  computeCurrentMonth,
  fetchGroupAuctions,
  fetchGroupInstallments,
  fetchGroupMembers,
  subscribeOrganizerGroups,
} from '../lib/dashboardApi';
import type { Auction, Group, Installment, Membership } from '../types/dashboard';
import { useAuth } from './useAuth';

export function useOrganizerGroups() {
  const { user } = useAuth();
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const refresh = useCallback(() => {
    setReloadToken((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    setError(null);
    const unsubscribe = subscribeOrganizerGroups(
      user.uid,
      (nextGroups) => {
        setGroups(nextGroups);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );
    return unsubscribe;
  }, [user, reloadToken]);

  return { groups, loading, error, refresh };
}

export interface PendingJoinRequestRow {
  group: Group;
  membership: Membership;
}

export function useOrganizerPortfolioSummary() {
  const { groups, loading: groupsLoading, error: groupsError, refresh: refreshGroups } =
    useOrganizerGroups();
  const [membersByGroup, setMembersByGroup] = useState<Record<string, Membership[]>>({});
  const [installmentsByGroup, setInstallmentsByGroup] = useState<
    Record<string, Installment[]>
  >({});
  const [auctionsByGroup, setAuctionsByGroup] = useState<Record<string, Auction[]>>({});
  const [detailsLoading, setDetailsLoading] = useState(true);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const refresh = useCallback(() => {
    refreshGroups();
    setReloadToken((n) => n + 1);
  }, [refreshGroups]);

  useEffect(() => {
    if (groupsLoading) return;
    let cancelled = false;

    const loadDetails = async () => {
      setDetailsLoading(true);
      setDetailsError(null);
      try {
        const entries = await Promise.all(
          groups.map(async (group) => {
            const [members, installments, auctions] = await Promise.all([
              fetchGroupMembers(group.id),
              fetchGroupInstallments(group.id),
              fetchGroupAuctions(group.id),
            ]);
            return { groupId: group.id, members, installments, auctions };
          })
        );

        if (cancelled) return;

        const nextMembers: Record<string, Membership[]> = {};
        const nextInst: Record<string, Installment[]> = {};
        const nextAuctions: Record<string, Auction[]> = {};
        for (const entry of entries) {
          nextMembers[entry.groupId] = entry.members;
          nextInst[entry.groupId] = entry.installments;
          nextAuctions[entry.groupId] = entry.auctions;
        }
        setMembersByGroup(nextMembers);
        setInstallmentsByGroup(nextInst);
        setAuctionsByGroup(nextAuctions);
      } catch (err) {
        if (!cancelled) {
          setDetailsError(
            err instanceof Error
              ? err.message
              : 'Unable to load organizer metrics.'
          );
        }
      } finally {
        if (!cancelled) {
          setDetailsLoading(false);
        }
      }
    };

    void loadDetails();
    return () => {
      cancelled = true;
    };
  }, [groups, groupsLoading, reloadToken]);

  const metrics = useMemo(() => {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonthIdx = now.getMonth();

    let totalMembers = 0;
    let collectionsThisMonth = 0;
    let pendingDues = 0;
    let upcomingAuctions = 0;
    const pendingRequests: PendingJoinRequestRow[] = [];

    for (const group of groups) {
      const members = membersByGroup[group.id] ?? [];
      const activeMembers = members.filter((m) => m.status === 'active');
      totalMembers += activeMembers.length;

      for (const m of members) {
        if (m.status === 'pending') {
          pendingRequests.push({ group, membership: m });
        }
      }

      const insts = installmentsByGroup[group.id] ?? [];
      const currentCycle = computeCurrentMonth(group);

      for (const inst of insts) {
        if (inst.paidAt && inst.amountPaid > 0) {
          const paidDate = new Date(inst.paidAt);
          if (
            !Number.isNaN(paidDate.getTime()) &&
            paidDate.getFullYear() === currentYear &&
            paidDate.getMonth() === currentMonthIdx
          ) {
            collectionsThisMonth += inst.amountPaid;
          }
        }
        if (inst.status !== 'paid') {
          pendingDues += Math.max(0, inst.amountDue - inst.amountPaid);
        }
      }

      if (group.status === 'running' || group.status === 'open') {
        const auctions = auctionsByGroup[group.id] ?? [];
        const hasCurrentAuction = auctions.some((a) => a.month === currentCycle);
        if (!hasCurrentAuction) {
          upcomingAuctions += 1;
        }
      }
    }

    pendingRequests.sort(
      (a, b) =>
        new Date(b.membership.joinedAt).getTime() -
        new Date(a.membership.joinedAt).getTime()
    );

    return {
      totalGroups: groups.length,
      totalMembers,
      collectionsThisMonth,
      pendingDues,
      upcomingAuctions,
      pendingRequests,
    };
  }, [groups, membersByGroup, installmentsByGroup, auctionsByGroup]);

  return {
    groups,
    membersByGroup,
    installmentsByGroup,
    auctionsByGroup,
    metrics,
    loading: groupsLoading || detailsLoading,
    error: groupsError || detailsError,
    refresh,
  };
}
