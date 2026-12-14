import { Link, Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  Briefcase,
  Compass,
  CreditCard,
  Gavel,
  LayoutDashboard,
  Mail,
  MessageSquareText,
  ShieldCheck,
  UserCircle,
  Users,
  Wallet,
} from 'lucide-react';
import { getButtonClassName } from '../../components/Button';
import {
  DashboardLayout,
  type BreadcrumbItem,
  type DashboardNavItem,
} from '../../components/DashboardLayout';
import { useAuth } from '../../hooks/useAuth';

function getMemberRouteMeta(
  pathname: string,
  t: TFunction<['dashboard', 'common']>
): {
  title: string;
  breadcrumbs: BreadcrumbItem[];
} {
  const memberLabel = t('common:status.member');
  if (pathname === '/member' || pathname === '/member/') {
    return {
      title: t('dashboard:nav.overview'),
      breadcrumbs: [{ label: memberLabel }, { label: t('dashboard:nav.overview') }],
    };
  }
  if (pathname.startsWith('/member/groups/')) {
    return {
      title: t('dashboard:nav.groupDetails'),
      breadcrumbs: [
        { label: memberLabel, to: '/member' },
        { label: t('dashboard:nav.myGroups'), to: '/member/groups' },
        { label: t('dashboard:nav.details') },
      ],
    };
  }
  if (pathname.startsWith('/member/groups')) {
    return {
      title: t('dashboard:nav.myGroups'),
      breadcrumbs: [
        { label: memberLabel, to: '/member' },
        { label: t('dashboard:nav.myGroups') },
      ],
    };
  }
  if (pathname.startsWith('/member/browse')) {
    return {
      title: t('dashboard:nav.browseGroups'),
      breadcrumbs: [
        { label: memberLabel, to: '/member' },
        { label: t('dashboard:nav.browseGroups') },
      ],
    };
  }
  if (pathname.startsWith('/member/draws')) {
    return {
      title: t('dashboard:nav.draws'),
      breadcrumbs: [
        { label: memberLabel, to: '/member' },
        { label: t('dashboard:nav.draws') },
      ],
    };
  }
  if (pathname.startsWith('/member/payments')) {
    return {
      title: t('dashboard:nav.payments'),
      breadcrumbs: [
        { label: memberLabel, to: '/member' },
        { label: t('dashboard:nav.payments') },
      ],
    };
  }
  if (pathname.startsWith('/member/payouts')) {
    return {
      title: t('dashboard:nav.payouts'),
      breadcrumbs: [
        { label: memberLabel, to: '/member' },
        { label: t('dashboard:nav.payouts') },
      ],
    };
  }
  if (pathname.startsWith('/member/gmail')) {
    return {
      title: t('dashboard:nav.gmail'),
      breadcrumbs: [
        { label: memberLabel, to: '/member' },
        { label: t('dashboard:nav.gmail') },
      ],
    };
  }
  if (pathname.startsWith('/member/profile')) {
    return {
      title: t('dashboard:nav.profile'),
      breadcrumbs: [
        { label: memberLabel, to: '/member' },
        { label: t('dashboard:nav.profile') },
      ],
    };
  }
  return {
    title: t('dashboard:workspaces.memberDashboard'),
    breadcrumbs: [{ label: memberLabel, to: '/member' }],
  };
}

export function MemberLayout() {
  const { t } = useTranslation(['dashboard', 'common']);
  const { role } = useAuth();
  const location = useLocation();

  const meta = getMemberRouteMeta(location.pathname, t);

  const navItems: DashboardNavItem[] = [
    {
      to: '/member',
      label: t('dashboard:nav.overview'),
      icon: <LayoutDashboard className="h-4 w-4" />,
      end: true,
    },
    {
      to: '/member/groups',
      label: t('dashboard:nav.myGroups'),
      icon: <Users className="h-4 w-4" />,
    },
    {
      to: '/member/browse',
      label: t('dashboard:nav.browseGroups'),
      icon: <Compass className="h-4 w-4" />,
    },
    {
      to: '/member/draws',
      label: t('dashboard:nav.draws'),
      icon: <Gavel className="h-4 w-4" />,
    },
    {
      to: '/member/payments',
      label: t('dashboard:nav.payments'),
      icon: <CreditCard className="h-4 w-4" />,
    },
    {
      to: '/member/payouts',
      label: t('dashboard:nav.payouts'),
      icon: <Wallet className="h-4 w-4" />,
    },
    {
      to: '/kyc',
      label: t('dashboard:nav.kycVerification'),
      icon: <ShieldCheck className="h-4 w-4" />,
    },
    {
      to: '/member/gmail',
      label: t('dashboard:nav.gmail'),
      icon: <Mail className="h-4 w-4" />,
    },
    {
      to: '/member/profile',
      label: t('dashboard:nav.profile'),
      icon: <UserCircle className="h-4 w-4" />,
    },
    {
      to: '/assistant',
      label: t('common:nav.chitFundAssistant'),
      icon: <MessageSquareText className="h-4 w-4" />,
    },
  ];

  return (
    <DashboardLayout
      workspaceLabel={t('dashboard:workspaces.memberPortal')}
      pageTitle={meta.title}
      breadcrumbs={meta.breadcrumbs}
      navItems={navItems}
      sidebarFooter={
        role === 'member' ? (
          <Link
            to="/become-organizer"
            className={getButtonClassName({
              variant: 'secondary',
              size: 'sm',
              fullWidth: true,
            })}
          >
            <Briefcase className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>{t('dashboard:nav.becomeOrganizer')}</span>
          </Link>
        ) : undefined
      }
    >
      <Outlet />
    </DashboardLayout>
  );
}
