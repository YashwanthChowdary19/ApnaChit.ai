import { useEffect } from 'react';
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getButtonClassName } from './components/Button';
import { Card } from './components/Card';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { MobileBottomNav } from './components/MobileBottomNav';
import { Navbar } from './components/Navbar';
import { RoleGuard } from './components/RoleGuard';
import { ToastProvider } from './components/Toast';
import { AuthProvider } from './hooks/useAuth';
import { ThemeProvider } from './hooks/useTheme';
import { useFormatSettings } from './lib/format';
import { AdminAboutContentPage } from './pages/admin/AdminAboutContentPage';
import { AdminAssistantActivityPage } from './pages/admin/AdminAssistantActivityPage';
import { AdminContactMessagesPage } from './pages/admin/AdminContactMessagesPage';
import { AdminDrawsPage } from './pages/admin/AdminDrawsPage';
import { AdminEmailsPage } from './pages/admin/AdminEmailsPage';
import { AdminGroupsPage } from './pages/admin/AdminGroupsPage';
import { AdminKnowledgeBasePage } from './pages/admin/AdminKnowledgeBasePage';
import { AdminKycPage } from './pages/admin/AdminKycPage';
import { AdminLayout } from './pages/admin/AdminLayout';
import { AdminOrganizerRequestsPage } from './pages/admin/AdminOrganizerRequestsPage';
import { AdminOverviewPage } from './pages/admin/AdminOverviewPage';
import { AdminSiteStatsPage } from './pages/admin/AdminSiteStatsPage';
import { AdminUsersPage } from './pages/admin/AdminUsersPage';
import { AboutPage } from './pages/AboutPage';
import { AssistantPage } from './pages/AssistantPage';
import { AuthPage } from './pages/AuthPage';
import { BecomeOrganizerPage } from './pages/BecomeOrganizerPage';
import { ComingSoonPage } from './pages/ComingSoonPage';
import { ContactPage } from './pages/ContactPage';
import { GmailPage } from './pages/GmailPage';
import { HomePage } from './pages/HomePage';
import { KycPage } from './pages/KycPage';
import { MemberBrowseGroupsPage } from './pages/member/MemberBrowseGroupsPage';
import { MemberDrawsPage } from './pages/member/MemberDrawsPage';
import { MemberGroupDetailPage } from './pages/member/MemberGroupDetailPage';
import { MemberLayout } from './pages/member/MemberLayout';
import { MemberMyGroupsPage } from './pages/member/MemberMyGroupsPage';
import { MemberOverviewPage } from './pages/member/MemberOverviewPage';
import { MemberPaymentsPage } from './pages/member/MemberPaymentsPage';
import { MemberPayoutsPage } from './pages/member/MemberPayoutsPage';
import { MemberProfilePage } from './pages/member/MemberProfilePage';
import { OrganizerAuctionsPage } from './pages/organizer/OrganizerAuctionsPage';
import { OrganizerCollectionsPage } from './pages/organizer/OrganizerCollectionsPage';
import { OrganizerDrawConsolePage } from './pages/organizer/OrganizerDrawConsolePage';
import { OrganizerGroupDetailPage } from './pages/organizer/OrganizerGroupDetailPage';
import { OrganizerGroupsPage } from './pages/organizer/OrganizerGroupsPage';
import { OrganizerJoinRequestsPage } from './pages/organizer/OrganizerJoinRequestsPage';
import { OrganizerLayout } from './pages/organizer/OrganizerLayout';
import { OrganizerOverviewPage } from './pages/organizer/OrganizerOverviewPage';
import { OrganizerPayoutsPage } from './pages/organizer/OrganizerPayoutsPage';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function DashboardNotFound({ backTo, label }: { backTo: string; label: string }) {
  const { t } = useTranslation('about');
  return (
    <Card padding="lg" className="max-w-md mx-auto text-center">
      <h2 className="font-display text-lg font-semibold text-text">
        {t('notFoundTitle')}
      </h2>
      <p className="mt-1.5 text-sm text-text-muted">
        {t('dashboardNotFoundDescription')}
      </p>
      <div className="mt-5">
        <Link
          to={backTo}
          className={getButtonClassName({ variant: 'primary', size: 'sm' })}
        >
          {t('backToLabel', { label })}
        </Link>
      </div>
    </Card>
  );
}

function AppShell() {
  const { t } = useTranslation(['about', 'dashboard']);
  useFormatSettings();
  const location = useLocation();
  const isAssistantRoute = location.pathname === '/assistant';
  const isDashboardRoute =
    location.pathname.startsWith('/member') ||
    location.pathname.startsWith('/organizer') ||
    location.pathname.startsWith('/admin') ||
    location.pathname === '/kyc' ||
    location.pathname === '/become-organizer';

  if (isDashboardRoute) {
    return (
      <>
        <ScrollToTop />
        <Routes>
          <Route
            path="/member"
            element={
              <RoleGuard
                allowedRoles={['member', 'organizer', 'admin']}
                requiredLabel={t('dashboard:workspaces.memberDashboard')}
              >
                <MemberLayout />
              </RoleGuard>
            }
          >
            <Route index element={<MemberOverviewPage />} />
            <Route path="groups" element={<MemberMyGroupsPage />} />
            <Route path="groups/:groupId" element={<MemberGroupDetailPage />} />
            <Route path="browse" element={<MemberBrowseGroupsPage />} />
            <Route path="draws" element={<MemberDrawsPage />} />
            <Route path="payments" element={<MemberPaymentsPage />} />
            <Route path="payouts" element={<MemberPayoutsPage />} />
            <Route path="gmail" element={<GmailPage />} />
            <Route path="profile" element={<MemberProfilePage />} />
            <Route
              path="*"
              element={
                <DashboardNotFound
                  backTo="/member"
                  label={t('dashboard:workspaces.memberOverview')}
                />
              }
            />
          </Route>

          <Route
            path="/organizer"
            element={
              <RoleGuard
                allowedRoles={['organizer', 'admin']}
                requiredLabel={t('dashboard:workspaces.organizerDashboard')}
              >
                <OrganizerLayout />
              </RoleGuard>
            }
          >
            <Route index element={<OrganizerOverviewPage />} />
            <Route path="groups" element={<OrganizerGroupsPage />} />
            <Route path="groups/:groupId" element={<OrganizerGroupDetailPage />} />
            <Route path="requests" element={<OrganizerJoinRequestsPage />} />
            <Route path="collections" element={<OrganizerCollectionsPage />} />
            <Route path="draws" element={<OrganizerDrawConsolePage />} />
            <Route path="auctions" element={<OrganizerAuctionsPage />} />
            <Route path="payouts" element={<OrganizerPayoutsPage />} />
            <Route path="gmail" element={<GmailPage />} />
            <Route
              path="*"
              element={
                <DashboardNotFound
                  backTo="/organizer"
                  label={t('dashboard:workspaces.organizerOverview')}
                />
              }
            />
          </Route>

          <Route
            path="/kyc"
            element={
              <RoleGuard
                allowedRoles={['member', 'organizer', 'admin']}
                requiredLabel={t('dashboard:workspaces.kycVerification')}
              >
                <KycPage />
              </RoleGuard>
            }
          />

          <Route
            path="/become-organizer"
            element={
              <RoleGuard
                allowedRoles={['member', 'organizer', 'admin']}
                requiredLabel={t('dashboard:workspaces.organizerApplication')}
              >
                <BecomeOrganizerPage />
              </RoleGuard>
            }
          />

          <Route
            path="/admin"
            element={
              <RoleGuard
                allowedRoles={['admin']}
                requiredLabel={t('dashboard:workspaces.adminConsole')}
              >
                <AdminLayout />
              </RoleGuard>
            }
          >
            <Route index element={<AdminOverviewPage />} />
            <Route path="users" element={<AdminUsersPage />} />
            <Route path="kyc" element={<AdminKycPage />} />
            <Route path="organizer-requests" element={<AdminOrganizerRequestsPage />} />
            <Route path="requests" element={<AdminOrganizerRequestsPage />} />
            <Route path="groups" element={<AdminGroupsPage />} />
            <Route path="draws" element={<AdminDrawsPage />} />
            <Route path="contact" element={<AdminContactMessagesPage />} />
            <Route path="emails" element={<AdminEmailsPage />} />
            <Route path="gmail" element={<GmailPage />} />
            <Route path="assistant" element={<AdminAssistantActivityPage />} />
            <Route path="knowledge-base" element={<AdminKnowledgeBasePage />} />
            <Route path="stats" element={<AdminSiteStatsPage />} />
            <Route path="about-content" element={<AdminAboutContentPage />} />
            <Route
              path="*"
              element={
                <DashboardNotFound
                  backTo="/admin"
                  label={t('dashboard:workspaces.adminOverview')}
                />
              }
            />
          </Route>
        </Routes>
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-background text-text theme-page-backdrop">
      <ScrollToTop />
      <Navbar />
      <main
        id="main-content"
        className={isAssistantRoute ? 'flex-1 pb-16 md:pb-0' : 'flex-1'}
      >
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/assistant" element={<AssistantPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/signin" element={<AuthPage mode="signin" />} />
          <Route path="/signup" element={<AuthPage mode="signup" />} />
          <Route
            path="*"
            element={
              <ComingSoonPage
                title={t('about:notFoundTitle')}
                description={t('about:notFoundDescription')}
              />
            }
          />
        </Routes>
      </main>
      {!isAssistantRoute && <Footer />}
      <MobileBottomNav />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ThemeProvider>
          <ToastProvider>
            <BrowserRouter>
              <AppShell />
            </BrowserRouter>
          </ToastProvider>
        </ThemeProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
