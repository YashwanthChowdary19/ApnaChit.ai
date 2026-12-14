import { Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  BarChart3,
  BookOpen,
  Briefcase,
  FileText,
  FolderKanban,
  Gavel,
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

function getAdminRouteMeta(
  pathname: string,
  t: TFunction<['dashboard', 'common']>
): {
  title: string;
  breadcrumbs: BreadcrumbItem[];
} {
  const adminLabel = t('common:status.admin');

  if (pathname === '/admin' || pathname === '/admin/') {
    return {
      title: t('dashboard:nav.platformOverview'),
      breadcrumbs: [
        { label: adminLabel },
        { label: t('dashboard:nav.overview') },
      ],
    };
  }
  if (pathname.startsWith('/admin/users')) {
    return {
      title: t('dashboard:nav.users'),
      breadcrumbs: [
        { label: adminLabel, to: '/admin' },
        { label: t('dashboard:nav.users') },
      ],
    };
  }
  if (pathname.startsWith('/admin/kyc')) {
    return {
      title: t('dashboard:nav.kycVerification'),
      breadcrumbs: [
        { label: adminLabel, to: '/admin' },
        { label: t('dashboard:nav.kycVerification') },
      ],
    };
  }
  if (
    pathname.startsWith('/admin/organizer-requests') ||
    pathname.startsWith('/admin/requests')
  ) {
    return {
      title: t('dashboard:nav.organizerRequests'),
      breadcrumbs: [
        { label: adminLabel, to: '/admin' },
        { label: t('dashboard:nav.organizerRequests') },
      ],
    };
  }
  if (pathname.startsWith('/admin/groups')) {
    return {
      title: t('dashboard:nav.allGroups'),
      breadcrumbs: [
        { label: adminLabel, to: '/admin' },
        { label: t('dashboard:nav.groups') },
      ],
    };
  }
  if (pathname.startsWith('/admin/draws')) {
    return {
      title: t('dashboard:nav.draws'),
      breadcrumbs: [
        { label: adminLabel, to: '/admin' },
        { label: t('dashboard:nav.draws') },
      ],
    };
  }
  if (pathname.startsWith('/admin/contact')) {
    return {
      title: t('dashboard:nav.contactMessages'),
      breadcrumbs: [
        { label: adminLabel, to: '/admin' },
        { label: t('dashboard:nav.contactMessages') },
      ],
    };
  }
  if (pathname.startsWith('/admin/emails')) {
    return {
      title: t('dashboard:nav.emailLogs'),
      breadcrumbs: [
        { label: adminLabel, to: '/admin' },
        { label: t('dashboard:nav.emailLogs') },
      ],
    };
  }
  if (pathname.startsWith('/admin/gmail')) {
    return {
      title: t('dashboard:nav.gmail'),
      breadcrumbs: [
        { label: adminLabel, to: '/admin' },
        { label: t('dashboard:nav.gmail') },
      ],
    };
  }
  if (pathname.startsWith('/admin/assistant')) {
    return {
      title: t('dashboard:nav.assistantActivity'),
      breadcrumbs: [
        { label: adminLabel, to: '/admin' },
        { label: t('dashboard:nav.assistantActivity') },
      ],
    };
  }
  if (pathname.startsWith('/admin/knowledge-base')) {
    return {
      title: t('dashboard:nav.knowledgeBase'),
      breadcrumbs: [
        { label: adminLabel, to: '/admin' },
        { label: t('dashboard:nav.knowledgeBase') },
      ],
    };
  }
  if (pathname.startsWith('/admin/stats')) {
    return {
      title: t('dashboard:nav.siteStats'),
      breadcrumbs: [
        { label: adminLabel, to: '/admin' },
        { label: t('dashboard:nav.siteStats') },
      ],
    };
  }
  if (pathname.startsWith('/admin/about-content')) {
    return {
      title: t('dashboard:nav.aboutContent'),
      breadcrumbs: [
        { label: adminLabel, to: '/admin' },
        { label: t('dashboard:nav.aboutContent') },
      ],
    };
  }
  return {
    title: t('dashboard:workspaces.adminConsole'),
    breadcrumbs: [{ label: adminLabel, to: '/admin' }],
  };
}

export function AdminLayout() {
  const { t } = useTranslation(['dashboard', 'common']);
  const location = useLocation();
  const meta = getAdminRouteMeta(location.pathname, t);

  const navItems: DashboardNavItem[] = [
    {
      to: '/admin',
      label: t('dashboard:nav.overview'),
      icon: <LayoutDashboard className="h-4 w-4" />,
      end: true,
    },
    {
      to: '/admin/users',
      label: t('dashboard:nav.users'),
      icon: <Users className="h-4 w-4" />,
    },
    {
      to: '/admin/kyc',
      label: t('dashboard:nav.kycVerification'),
      icon: <ShieldCheck className="h-4 w-4" />,
    },
    {
      to: '/admin/organizer-requests',
      label: t('dashboard:nav.organizerRequests'),
      icon: <Briefcase className="h-4 w-4" />,
    },
    {
      to: '/admin/groups',
      label: t('dashboard:nav.groups'),
      icon: <FolderKanban className="h-4 w-4" />,
    },
    {
      to: '/admin/draws',
      label: t('dashboard:nav.draws'),
      icon: <Gavel className="h-4 w-4" />,
    },
    {
      to: '/admin/contact',
      label: t('dashboard:nav.contactMessages'),
      icon: <Mail className="h-4 w-4" />,
    },
    {
      to: '/admin/emails',
      label: t('dashboard:nav.emailLogs'),
      icon: <Send className="h-4 w-4" />,
    },
    {
      to: '/admin/gmail',
      label: t('dashboard:nav.gmail'),
      icon: <Inbox className="h-4 w-4" />,
    },
    {
      to: '/admin/assistant',
      label: t('dashboard:nav.assistantActivity'),
      icon: <MessageSquareText className="h-4 w-4" />,
    },
    {
      to: '/admin/knowledge-base',
      label: t('dashboard:nav.knowledgeBase'),
      icon: <BookOpen className="h-4 w-4" />,
    },
    {
      to: '/admin/stats',
      label: t('dashboard:nav.siteStats'),
      icon: <BarChart3 className="h-4 w-4" />,
    },
    {
      to: '/admin/about-content',
      label: t('dashboard:nav.aboutContent'),
      icon: <FileText className="h-4 w-4" />,
    },
  ];

  return (
    <DashboardLayout
      workspaceLabel={t('dashboard:workspaces.adminConsole')}
      pageTitle={meta.title}
      breadcrumbs={meta.breadcrumbs}
      navItems={navItems}
      showAccountSummaryInHeader
    >
      <Outlet />
    </DashboardLayout>
  );
}
