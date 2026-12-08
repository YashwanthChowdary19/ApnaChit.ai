import { Outlet, useLocation } from 'react-router-dom';
import {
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

function getOrganizerRouteMeta(pathname: string): {
  title: string;
  breadcrumbs: BreadcrumbItem[];
} {
  if (pathname === '/organizer' || pathname === '/organizer/') {
    return {
      title: 'Overview',
      breadcrumbs: [{ label: 'Organizer' }, { label: 'Overview' }],
    };
  }
  if (pathname.startsWith('/organizer/groups/')) {
    return {
      title: 'Manage Group',
      breadcrumbs: [
        { label: 'Organizer', to: '/organizer' },
        { label: 'My Groups', to: '/organizer/groups' },
        { label: 'Details' },
      ],
    };
  }
  if (pathname.startsWith('/organizer/groups')) {
    return {
      title: 'My Groups',
      breadcrumbs: [{ label: 'Organizer', to: '/organizer' }, { label: 'My Groups' }],
    };
  }
  if (pathname.startsWith('/organizer/requests')) {
    return {
      title: 'Join Requests',
      breadcrumbs: [
        { label: 'Organizer', to: '/organizer' },
        { label: 'Join Requests' },
      ],
    };
  }
  if (pathname.startsWith('/organizer/collections')) {
    return {
      title: 'Collections',
      breadcrumbs: [
        { label: 'Organizer', to: '/organizer' },
        { label: 'Collections' },
      ],
    };
  }
  if (pathname.startsWith('/organizer/auctions')) {
    return {
      title: 'Auctions',
      breadcrumbs: [{ label: 'Organizer', to: '/organizer' }, { label: 'Auctions' }],
    };
  }
  if (pathname.startsWith('/organizer/payouts')) {
    return {
      title: 'Payouts',
      breadcrumbs: [{ label: 'Organizer', to: '/organizer' }, { label: 'Payouts' }],
    };
  }
  if (pathname.startsWith('/organizer/gmail')) {
    return {
      title: 'Gmail',
      breadcrumbs: [{ label: 'Organizer', to: '/organizer' }, { label: 'Gmail' }],
    };
  }
  return {
    title: 'Organizer Dashboard',
    breadcrumbs: [{ label: 'Organizer', to: '/organizer' }],
  };
}

export function OrganizerLayout() {
  const location = useLocation();
  const meta = getOrganizerRouteMeta(location.pathname);

  const navItems: DashboardNavItem[] = [
    {
      to: '/organizer',
      label: 'Overview',
      icon: <LayoutDashboard className="h-4 w-4" />,
      end: true,
    },
    {
      to: '/organizer/groups',
      label: 'My Groups',
      icon: <Users className="h-4 w-4" />,
    },
    {
      to: '/organizer/requests',
      label: 'Join Requests',
      icon: <UserPlus className="h-4 w-4" />,
    },
    {
      to: '/organizer/collections',
      label: 'Collections',
      icon: <IndianRupee className="h-4 w-4" />,
    },
    {
      to: '/organizer/auctions',
      label: 'Auctions',
      icon: <Gavel className="h-4 w-4" />,
    },
    {
      to: '/organizer/payouts',
      label: 'Payouts',
      icon: <Wallet className="h-4 w-4" />,
    },
    {
      to: '/organizer/gmail',
      label: 'Gmail',
      icon: <Mail className="h-4 w-4" />,
    },
    {
      to: '/kyc',
      label: 'KYC Verification',
      icon: <ShieldCheck className="h-4 w-4" />,
    },
    {
      to: '/assistant',
      label: 'Chit Fund Assistant',
      icon: <MessageSquareText className="h-4 w-4" />,
    },
  ];

  return (
    <DashboardLayout
      workspaceLabel="Organizer Workspace"
      pageTitle={meta.title}
      breadcrumbs={meta.breadcrumbs}
      navItems={navItems}
    >
      <Outlet />
    </DashboardLayout>
  );
}
