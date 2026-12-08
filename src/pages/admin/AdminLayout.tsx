import { Outlet, useLocation } from 'react-router-dom';
import {
  BarChart3,
  Briefcase,
  FolderKanban,
  Inbox,
  LayoutDashboard,
  Mail,
  MessageSquareText,
  Send,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  DashboardLayout,
  type BreadcrumbItem,
  type DashboardNavItem,
} from '../../components/DashboardLayout';

function getAdminRouteMeta(pathname: string): {
  title: string;
  breadcrumbs: BreadcrumbItem[];
} {
  if (pathname === '/admin' || pathname === '/admin/') {
    return {
      title: 'Platform Overview',
      breadcrumbs: [{ label: 'Admin' }, { label: 'Overview' }],
    };
  }
  if (pathname.startsWith('/admin/users')) {
    return {
      title: 'Users',
      breadcrumbs: [{ label: 'Admin', to: '/admin' }, { label: 'Users' }],
    };
  }
  if (pathname.startsWith('/admin/kyc')) {
    return {
      title: 'KYC Verification',
      breadcrumbs: [
        { label: 'Admin', to: '/admin' },
        { label: 'KYC Verification' },
      ],
    };
  }
  if (
    pathname.startsWith('/admin/organizer-requests') ||
    pathname.startsWith('/admin/requests')
  ) {
    return {
      title: 'Organizer Requests',
      breadcrumbs: [
        { label: 'Admin', to: '/admin' },
        { label: 'Organizer Requests' },
      ],
    };
  }
  if (pathname.startsWith('/admin/groups')) {
    return {
      title: 'All Groups',
      breadcrumbs: [{ label: 'Admin', to: '/admin' }, { label: 'Groups' }],
    };
  }
  if (pathname.startsWith('/admin/contact')) {
    return {
      title: 'Contact Messages',
      breadcrumbs: [
        { label: 'Admin', to: '/admin' },
        { label: 'Contact Messages' },
      ],
    };
  }
  if (pathname.startsWith('/admin/emails')) {
    return {
      title: 'Email Logs',
      breadcrumbs: [
        { label: 'Admin', to: '/admin' },
        { label: 'Email Logs' },
      ],
    };
  }
  if (pathname.startsWith('/admin/gmail')) {
    return {
      title: 'Gmail',
      breadcrumbs: [{ label: 'Admin', to: '/admin' }, { label: 'Gmail' }],
    };
  }
  if (pathname.startsWith('/admin/assistant')) {
    return {
      title: 'Assistant Activity',
      breadcrumbs: [
        { label: 'Admin', to: '/admin' },
        { label: 'Assistant Activity' },
      ],
    };
  }
  if (pathname.startsWith('/admin/stats')) {
    return {
      title: 'Site Stats',
      breadcrumbs: [{ label: 'Admin', to: '/admin' }, { label: 'Site Stats' }],
    };
  }
  return {
    title: 'Admin Console',
    breadcrumbs: [{ label: 'Admin', to: '/admin' }],
  };
}

export function AdminLayout() {
  const location = useLocation();
  const meta = getAdminRouteMeta(location.pathname);

  const navItems: DashboardNavItem[] = [
    {
      to: '/admin',
      label: 'Overview',
      icon: <LayoutDashboard className="h-4 w-4" />,
      end: true,
    },
    {
      to: '/admin/users',
      label: 'Users',
      icon: <Users className="h-4 w-4" />,
    },
    {
      to: '/admin/kyc',
      label: 'KYC Verification',
      icon: <ShieldCheck className="h-4 w-4" />,
    },
    {
      to: '/admin/organizer-requests',
      label: 'Organizer Requests',
      icon: <Briefcase className="h-4 w-4" />,
    },
    {
      to: '/admin/groups',
      label: 'Groups',
      icon: <FolderKanban className="h-4 w-4" />,
    },
    {
      to: '/admin/contact',
      label: 'Contact Messages',
      icon: <Mail className="h-4 w-4" />,
    },
    {
      to: '/admin/emails',
      label: 'Email Logs',
      icon: <Send className="h-4 w-4" />,
    },
    {
      to: '/admin/gmail',
      label: 'Gmail',
      icon: <Inbox className="h-4 w-4" />,
    },
    {
      to: '/admin/assistant',
      label: 'Assistant Activity',
      icon: <MessageSquareText className="h-4 w-4" />,
    },
    {
      to: '/admin/stats',
      label: 'Site Stats',
      icon: <BarChart3 className="h-4 w-4" />,
    },
  ];

  return (
    <DashboardLayout
      workspaceLabel="Admin Console"
      pageTitle={meta.title}
      breadcrumbs={meta.breadcrumbs}
      navItems={navItems}
    >
      <Outlet />
    </DashboardLayout>
  );
}
