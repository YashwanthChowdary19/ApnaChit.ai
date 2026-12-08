import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  computeCurrentMonth,
  computeNextDueDate,
  fetchGroupInstallments,
  fetchGroupPayouts,
  fetchMemberRecordForGroup,
  fetchOwnPendingOrganizerRequest,
  subscribePublicOpenAndRunningGroups,
} from '../lib/dashboardApi';
import type {
  Group,
  Installment,
  Membership,
  OrganizerRequest,
  Payout,
} from '../types/dashboard';
import { useAuth } from './useAuth';

export interface MemberGroupEntry {
  group: Group;
  membership: Membership;
  currentMonth: number;
}

export interface MemberInstallmentRow extends Installment {
  groupName: string;
}

export interface MemberPayoutRow extends Payout {
  groupName: string;
}

export interface UpcomingDueItem {
  groupId: string;
  groupName: string;
  month: number;
  amount: number;
  dueDate: string;
  status: 'pending' | 'partial' | 'overdue';
}

export function useMemberDashboardData() {
  const { user, role } = useAuth();
  const [publicGroups, setPublicGroups] = useState<Group[]>([]);
  const [groupsLoaded, setGroupsLoaded] = useState(false);
  const [memberships, setMemberships] = useState<Record<string, Membership>>({});
  const [installments, setInstallments] = useState<MemberInstallmentRow[]>([]);
  const [payouts, setPayouts] = useState<MemberPayoutRow[]>([]);
  const [pendingOrganizerRequest, setPendingOrganizerRequest] =
    useState<OrganizerRequest | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const refresh = useCallback(() => {
    setReloadToken((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!user) return;
    setError(null);
    const unsubscribe = subscribePublicOpenAndRunningGroups(
      (groups) => {
        setPublicGroups(groups);
        setGroupsLoaded(true);
      },
      (err) => {
        setError(err.message);
        setGroupsLoaded(true);
      }
    );
    return unsubscribe;
  }, [user, reloadToken]);

  useEffect(() => {
    if (!user || !groupsLoaded) return;
    let cancelled = false;

    const loadMemberDetails = async () => {
      setDetailsLoading(true);
      setError(null);
      try {
        const [reqRecord, membershipPairs] = await Promise.all([
          role === 'member'
            ? fetchOwnPendingOrganizerRequest(user.uid)
            : Promise.resolve(null),
          Promise.all(
            publicGroups.map(async (group) => {
              const rec = await fetchMemberRecordForGroup(group.id, user.uid);
              return [group.id, rec] as const;
            })
          ),
        ]);

        if (cancelled) return;

        const nextMemberships: Record<string, Membership> = {};
        const joinedGroups: Group[] = [];
        for (const [groupId, rec] of membershipPairs) {
          if (rec) {
            nextMemberships[groupId] = rec;
            if (rec.status === 'active' || rec.status === 'pending') {
              const grp = publicGroups.find((g) => g.id === groupId);
              if (grp) joinedGroups.push(grp);
            }
          }
        }

        const [installmentLists, payoutLists] = await Promise.all([
          Promise.all(
            joinedGroups.map(async (grp) => {
              const items = await fetchGroupInstallments(grp.id, user.uid);
              return items.map((item) => ({ ...item, groupName: grp.name }));
            })
          ),
          Promise.all(
            joinedGroups.map(async (grp) => {
              const items = await fetchGroupPayouts(grp.id, user.uid);
              return items.map((item) => ({ ...item, groupName: grp.name }));
            })
          ),
        ]);

        if (cancelled) return;

        setPendingOrganizerRequest(reqRecord);
        setMemberships(nextMemberships);
        setInstallments(
          installmentLists
            .flat()
            .sort((a, b) => b.month - a.month || a.groupName.localeCompare(b.groupName))
        );
        setPayouts(
          payoutLists
            .flat()
            .sort((a, b) => b.month - a.month || a.groupName.localeCompare(b.groupName))
        );
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load your chit fund records.'
          );
        }
      } finally {
        if (!cancelled) {
          setDetailsLoading(false);
        }
      }
    };

    void loadMemberDetails();
    return () => {
      cancelled = true;
    };
  }, [user, role, publicGroups, groupsLoaded, reloadToken]);

  const myGroups = useMemo<MemberGroupEntry[]>(() => {
    return publicGroups
      .filter((group) => {
        const m = memberships[group.id];
        return m && (m.status === 'active' || m.status === 'pending');
      })
      .map((group) => ({
        group,
        membership: memberships[group.id],
        currentMonth: computeCurrentMonth(group),
      }));
  }, [publicGroups, memberships]);

  const activeGroups = useMemo(
    () => myGroups.filter((entry) => entry.membership.status === 'active'),
    [myGroups]
  );

  const openGroups = useMemo(
    () => publicGroups.filter((group) => group.status === 'open'),
    [publicGroups]
  );

  const totalContributed = useMemo(
    () => installments.reduce((sum, item) => sum + (item.amountPaid || 0), 0),
    [installments]
  );

  const totalPayoutsReceived = useMemo(
    () =>
      payouts
        .filter((p) => p.status === 'paid')
        .reduce((sum, p) => sum + (p.amount || 0), 0),
    [payouts]
  );

  const upcomingDues = useMemo<UpcomingDueItem[]>(() => {
    const dues: UpcomingDueItem[] = [];

    for (const entry of activeGroups) {
      const { group, currentMonth } = entry;
      const existing = installments.find(
        (inst) => inst.groupId === group.id && inst.month === currentMonth
      );

      if (existing) {
        if (existing.status !== 'paid') {
          dues.push({
            groupId: group.id,
            groupName: group.name,
            month: currentMonth,
            amount: Math.max(0, existing.amountDue - existing.amountPaid),
            dueDate: computeNextDueDate(group, currentMonth),
            status: existing.status,
          });
        }
      } else if (group.status === 'running' || group.status === 'open') {
        dues.push({
          groupId: group.id,
          groupName: group.name,
          month: currentMonth,
          amount: group.monthlySubscription,
          dueDate: computeNextDueDate(group, currentMonth),
          status: 'pending',
        });
      }
    }

    return dues;
  }, [activeGroups, installments]);

  const loading = !groupsLoaded || detailsLoading;

  return {
    loading,
    error,
    refresh,
    publicGroups,
    openGroups,
    myGroups,
    activeGroups,
    memberships,
    installments,
    payouts,
    upcomingDues,
    totalContributed,
    totalPayoutsReceived,
    pendingOrganizerRequest,
  };
}
