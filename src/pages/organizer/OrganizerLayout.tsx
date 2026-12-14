import { Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  Calendar,
  Gavel,
  IndianRupee,
  LayoutDashboard,
  Mail,
  MessageSquareText,
  ShieldCheck,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import {
  DashboardLayout,
  type BreadcrumbItem,
  type DashboardNavItem,
} from '../../components/DashboardLayout';

function getOrganizerRouteMeta(
  pathname: string,
  t: TFunction<['dashboard', 'common']>
): {
  title: string;
  breadcrumbs: BreadcrumbItem[];
} {
  const orgLabel = t('common:status.organizer');
  if (pathname === '/organizer' || pathname === '/organizer/') {
    return {
      title: t('dashboard:nav.overview'),
      breadcrumbs: [{ label: orgLabel }, { label: t('dashboard:nav.overview') }],
    };
  }
  if (pathname.startsWith('/organizer/groups/')) {
    return {
      title: t('dashboard:nav.manageGroup'),
      breadcrumbs: [
        { label: orgLabel, to: '/organizer' },
        { label: t('dashboard:nav.myGroups'), to: '/organizer/groups' },
        { label: t('dashboard:nav.details') },
      ],
    };
  }
  if (pathname.startsWith('/organizer/groups')) {
    return {
      title: t('dashboard:nav.myGroups'),
      breadcrumbs: [{ label: orgLabel, to: '/organizer' }, { label: t('dashboard:nav.myGroups') }],
    };
  }
  if (pathname.startsWith('/organizer/requests')) {
    return {
      title: t('dashboard:nav.joinRequests'),
      breadcrumbs: [
        { label: orgLabel, to: '/organizer' },
        { label: t('dashboard:nav.joinRequests') },
      ],
    };
  }
  if (pathname.startsWith('/organizer/collections')) {
    return {
      title: t('dashboard:nav.collections'),
      breadcrumbs: [
        { label: orgLabel, to: '/organizer' },
        { label: t('dashboard:nav.collections') },
      ],
    };
  }
  if (pathname.startsWith('/organizer/draws')) {
    return {
      title: t('dashboard:nav.draws'),
      breadcrumbs: [{ label: orgLabel, to: '/organizer' }, { label: t('dashboard:nav.draws') }],
    };
  }
  if (pathname.startsWith('/organizer/auctions')) {
    return {
      title: t('dashboard:nav.auctions'),
      breadcrumbs: [{ label: orgLabel, to: '/organizer' }, { label: t('dashboard:nav.auctions') }],
    };
  }
  if (pathname.startsWith('/organizer/payouts')) {
    return {
      title: t('dashboard:nav.payouts'),
      breadcrumbs: [{ label: orgLabel, to: '/organizer' }, { label: t('dashboard:nav.payouts') }],
    };
  }
  if (pathname.startsWith('/organizer/gmail')) {
    return {
      title: t('dashboard:nav.gmail'),
      breadcrumbs: [{ label: orgLabel, to: '/organizer' }, { label: t('dashboard:nav.gmail') }],
    };
  }
  return {
    title: t('dashboard:workspaces.organizerDashboard'),
    breadcrumbs: [{ label: orgLabel, to: '/organizer' }],
  };
}

export function OrganizerLayout() {
  const { t } = useTranslation(['dashboard', 'common']);
  const location = useLocation();
  const meta = getOrganizerRouteMeta(location.pathname, t);

  const navItems: DashboardNavItem[] = [
    {
      to: '/organizer',
      label: t('dashboard:nav.overview'),
      icon: <LayoutDashboard className="h-4 w-4" />,
      end: true,
    },
    {
      to: '/organizer/groups',
      label: t('dashboard:nav.myGroups'),
      icon: <Users className="h-4 w-4" />,
    },
    {
      to: '/organizer/requests',
      label: t('dashboard:nav.joinRequests'),
      icon: <UserPlus className="h-4 w-4" />,
    },
    {
      to: '/organizer/collections',
      label: t('dashboard:nav.collections'),
      icon: <IndianRupee className="h-4 w-4" />,
    },
    {
      to: '/organizer/draws',
      label: t('dashboard:nav.draws'),
      icon: <Calendar className="h-4 w-4" />,
    },
    {
      to: '/organizer/auctions',
      label: t('dashboard:nav.auctions'),
      icon: <Gavel className="h-4 w-4" />,
    },
    {
      to: '/organizer/payouts',
      label: t('dashboard:nav.payouts'),
      icon: <Wallet className="h-4 w-4" />,
    },
    {
      to: '/organizer/gmail',
      label: t('dashboard:nav.gmail'),
      icon: <Mail className="h-4 w-4" />,
    },
    {
      to: '/kyc',
      label: t('dashboard:nav.kycVerification'),
      icon: <ShieldCheck className="h-4 w-4" />,
    },
    {
      to: '/assistant',
      label: t('common:nav.chitFundAssistant'),
      icon: <MessageSquareText className="h-4 w-4" />,
    },
  ];

  return (
    <DashboardLayout
      workspaceLabel={t('dashboard:workspaces.organizerWorkspace')}
      pageTitle={meta.title}
      breadcrumbs={meta.breadcrumbs}
      navItems={navItems}
    >
      <Outlet />
    </DashboardLayout>
  );
}
