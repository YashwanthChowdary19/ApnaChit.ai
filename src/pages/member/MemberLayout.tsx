import { Link, Outlet, useLocation } from 'react-router-dom';
import {
  Briefcase,
  Compass,
  CreditCard,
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

function getMemberRouteMeta(pathname: string): {
  title: string;
  breadcrumbs: BreadcrumbItem[];
} {
  if (pathname === '/member' || pathname === '/member/') {
    return {
      title: 'Overview',
      breadcrumbs: [{ label: 'Member' }, { label: 'Overview' }],
    };
  }
  if (pathname.startsWith('/member/groups/')) {
    return {
      title: 'Group Details',
      breadcrumbs: [
        { label: 'Member', to: '/member' },
        { label: 'My Groups', to: '/member/groups' },
        { label: 'Details' },
      ],
    };
  }
  if (pathname.startsWith('/member/groups')) {
    return {
      title: 'My Groups',
      breadcrumbs: [{ label: 'Member', to: '/member' }, { label: 'My Groups' }],
    };
  }
  if (pathname.startsWith('/member/browse')) {
    return {
      title: 'Browse Groups',
      breadcrumbs: [{ label: 'Member', to: '/member' }, { label: 'Browse Groups' }],
    };
  }
  if (pathname.startsWith('/member/payments')) {
    return {
      title: 'Payments',
      breadcrumbs: [{ label: 'Member', to: '/member' }, { label: 'Payments' }],
    };
  }
  if (pathname.startsWith('/member/payouts')) {
    return {
      title: 'Payouts',
      breadcrumbs: [{ label: 'Member', to: '/member' }, { label: 'Payouts' }],
    };
  }
  if (pathname.startsWith('/member/gmail')) {
    return {
      title: 'Gmail',
      breadcrumbs: [{ label: 'Member', to: '/member' }, { label: 'Gmail' }],
    };
  }
  if (pathname.startsWith('/member/profile')) {
    return {
      title: 'Profile',
      breadcrumbs: [{ label: 'Member', to: '/member' }, { label: 'Profile' }],
    };
  }
  return {
    title: 'Member Dashboard',
    breadcrumbs: [{ label: 'Member', to: '/member' }],
  };
}

export function MemberLayout() {
  const { role } = useAuth();
  const location = useLocation();

  const meta = getMemberRouteMeta(location.pathname);

  const navItems: DashboardNavItem[] = [
    {
      to: '/member',
      label: 'Overview',
      icon: <LayoutDashboard className="h-4 w-4" />,
      end: true,
    },
    {
      to: '/member/groups',
      label: 'My Groups',
      icon: <Users className="h-4 w-4" />,
    },
    {
      to: '/member/browse',
      label: 'Browse Groups',
      icon: <Compass className="h-4 w-4" />,
    },
    {
      to: '/member/payments',
      label: 'Payments',
      icon: <CreditCard className="h-4 w-4" />,
    },
    {
      to: '/member/payouts',
      label: 'Payouts',
      icon: <Wallet className="h-4 w-4" />,
    },
    {
      to: '/kyc',
      label: 'KYC Verification',
      icon: <ShieldCheck className="h-4 w-4" />,
    },
    {
      to: '/member/gmail',
      label: 'Gmail',
      icon: <Mail className="h-4 w-4" />,
    },
    {
      to: '/member/profile',
      label: 'Profile',
      icon: <UserCircle className="h-4 w-4" />,
    },
    {
      to: '/assistant',
      label: 'Chit Fund Assistant',
      icon: <MessageSquareText className="h-4 w-4" />,
    },
  ];

  return (
    <DashboardLayout
      workspaceLabel="Member Portal"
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
            <Briefcase className="h-4 w-4 text-brand-700" aria-hidden="true" />
            <span>Become an organizer</span>
          </Link>
        ) : undefined
      }
    >
      <Outlet />
    </DashboardLayout>
  );
}
