import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { getDashboardPathForRole } from '../lib/firebase';
import { formatNumber, useFormatSettings } from '../lib/format';
import { BrandMark } from './BrandMark';
import { ErrorBoundary } from './ErrorBoundary';
import { LanguageSwitcher } from './LanguageSwitcher';
import { MobileBottomNav } from './MobileBottomNav';
import { StatusBadge } from './StatusBadge';
import { ThemeSwitcher } from './ThemeSwitcher';

export interface DashboardNavItem {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
  badgeCount?: number;
}

export interface BreadcrumbItem {
  label: string;
  to?: string;
}

export interface DashboardLayoutProps {
  workspaceLabel: string;
  pageTitle: string;
  breadcrumbs: BreadcrumbItem[];
  navItems: DashboardNavItem[];
  sidebarFooter?: ReactNode;
  showAccountSummaryInHeader?: boolean;
  children: ReactNode;
}

/**
 * Shared responsive dashboard shell with accessible collapsible mobile drawer,
 * persistent desktop sidebar, RTL-safe logical utilities, LanguageSwitcher,
 * ThemeSwitcher, mobile bottom navigation bar, top bar with breadcrumbs and user menu,
 * active-link highlighting, and error boundary.
 */
export function DashboardLayout({
  workspaceLabel,
  pageTitle,
  breadcrumbs,
  navItems,
  sidebarFooter,
  showAccountSummaryInHeader = false,
  children,
}: DashboardLayoutProps) {
  const { t } = useTranslation(['common', 'dashboard', 'kyc']);
  useFormatSettings();
  const { user, userProfile, role, kycStatus, isKycApproved, signOut } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);
  const location = useLocation();

  useEffect(() => {
    setSidebarOpen(false);
    setUserMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!sidebarOpen && !userMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSidebarOpen(false);
        setUserMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [sidebarOpen, userMenuOpen]);

  useEffect(() => {
    if (!userMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        userMenuRef.current &&
        !userMenuRef.current.contains(event.target as Node)
      ) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [userMenuOpen]);

  const displayName = userProfile?.displayName || user?.displayName || t('common:userFallback');
  const email = userProfile?.email || user?.email || '';
  const photoURL = userProfile?.photoURL || user?.photoURL || '';
  const initials = (displayName || email || 'A')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-surface">
      <div className="flex min-h-16 items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <Link
          to="/"
          className="inline-flex items-center gap-2.5 min-w-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
        >
          <BrandMark size={26} />
          <div className="min-w-0">
            <span className="block font-display text-base font-bold tracking-tight text-text leading-none">
              {t('common:brandName')}
            </span>
            <span className="mt-1 block text-[11px] font-medium text-text-muted leading-snug">
              {workspaceLabel}
            </span>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label={t('common:nav.closeSidebar')}
          className="lg:hidden inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <nav
        aria-label={workspaceLabel}
        className="flex-1 overflow-y-auto px-3 py-4 space-y-1"
      >
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            title={item.label}
            className={({ isActive }) =>
              [
                'flex min-h-10 items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors leading-snug',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring',
                isActive
                  ? 'bg-primary-soft text-primary border border-primary-soft-border'
                  : 'text-text-muted hover:bg-surface-muted hover:text-text border border-transparent',
              ].join(' ')
            }
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span className="shrink-0" aria-hidden="true">
                {item.icon}
              </span>
              <span className="break-words">{item.label}</span>
            </span>
            {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
              <span className="font-mono tabular-nums shrink-0 rounded-md bg-primary px-1.5 py-0.5 text-[11px] font-semibold text-primary-contrast">
                {formatNumber(item.badgeCount)}
              </span>
            )}
          </NavLink>
        ))}

        {/* Quick workspace switchers for higher-privilege roles */}
        {(role === 'admin' || role === 'organizer') && (
          <div className="pt-4 mt-4 border-t border-border">
            <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
              {t('common:nav.switchView')}
            </p>
            {role === 'admin' && !location.pathname.startsWith('/admin') && (
              <Link
                to="/admin"
                className="flex min-h-9 items-center gap-2.5 rounded-xl px-3 py-1.5 text-sm font-medium text-text-muted hover:bg-surface-muted hover:text-text transition-colors"
              >
                <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t('dashboard:workspaces.adminConsole')}</span>
              </Link>
            )}
            {(role === 'admin' || role === 'organizer') &&
              !location.pathname.startsWith('/organizer') && (
                <Link
                  to="/organizer"
                  className="flex min-h-9 items-center gap-2.5 rounded-xl px-3 py-1.5 text-sm font-medium text-text-muted hover:bg-surface-muted hover:text-text transition-colors"
                >
                  <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{t('dashboard:workspaces.organizerDashboard')}</span>
                </Link>
              )}
            {!location.pathname.startsWith('/member') && (
              <Link
                to="/member"
                className="flex min-h-9 items-center gap-2.5 rounded-xl px-3 py-1.5 text-sm font-medium text-text-muted hover:bg-surface-muted hover:text-text transition-colors"
              >
                <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t('dashboard:workspaces.memberDashboard')}</span>
              </Link>
            )}
          </div>
        )}
      </nav>

      {sidebarFooter && (
        <div className="border-t border-border p-3">{sidebarFooter}</div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-background text-text theme-page-backdrop flex">
      <a
        href="#dashboard-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:start-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2.5 focus:text-sm focus:font-medium focus:text-primary-contrast focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-focus-ring"
      >
        {t('common:skipToMain')}
      </a>

      {/* Desktop persistent sidebar */}
      <aside
        aria-label={workspaceLabel}
        className="hidden lg:fixed lg:inset-y-0 lg:start-0 lg:z-30 lg:block lg:w-64 lg:border-e lg:border-border"
      >
        {renderSidebarContent()}
      </aside>

      {/* Mobile slide-over drawer */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={workspaceLabel}
        >
          <div
            className="fixed inset-0"
            style={{ backgroundColor: 'var(--overlay-backdrop)' }}
            aria-hidden="true"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="fixed inset-y-0 start-0 z-10 w-72 max-w-[85vw] border-e border-border shadow-xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex flex-1 flex-col min-w-0 lg:ps-64">
        {/* Sticky top bar */}
        <header className="sticky top-0 z-20 flex min-h-16 items-center justify-between gap-3 border-b border-border bg-surface/95 backdrop-blur-sm px-4 py-2 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label={t('common:nav.openSidebar')}
              aria-expanded={sidebarOpen}
              className="lg:hidden inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-text hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring cursor-pointer"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            <div className="min-w-0">
              <nav
                aria-label={t('common:nav.breadcrumb')}
                className="hidden sm:flex flex-wrap items-center gap-1 text-xs text-text-muted"
              >
                {breadcrumbs.map((crumb, idx) => (
                  <span key={`${crumb.label}-${idx}`} className="inline-flex items-center gap-1">
                    {idx > 0 && (
                      <ChevronRight
                        className="h-3 w-3 text-text-muted shrink-0 rtl:rotate-180"
                        aria-hidden="true"
                      />
                    )}
                    {crumb.to ? (
                      <Link
                        to={crumb.to}
                        title={crumb.label}
                        className="hover:text-primary transition-colors truncate max-w-36"
                      >
                        {crumb.label}
                      </Link>
                    ) : (
                      <span
                        title={crumb.label}
                        className="font-medium text-text truncate max-w-48"
                      >
                        {crumb.label}
                      </span>
                    )}
                  </span>
                ))}
              </nav>
              <h1
                title={pageTitle}
                className="font-display text-lg sm:text-xl font-bold tracking-tight text-text truncate leading-snug"
              >
                {pageTitle}
              </h1>
              {showAccountSummaryInHeader && email && (
                <div className="mt-0.5 flex md:hidden items-center gap-1.5 text-xs text-text-muted min-w-0">
                  <span className="truncate" title={email}>
                    {email}
                  </span>
                  <StatusBadge status={role} />
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {showAccountSummaryInHeader && email && (
              <div className="hidden md:flex items-center gap-2 rounded-xl border border-border bg-surface-muted px-3 py-1.5 text-xs">
                <span
                  className="max-w-56 truncate font-medium text-text"
                  title={email}
                >
                  {email}
                </span>
                <StatusBadge status={role} />
              </div>
            )}

            <ThemeSwitcher variant="compact" />
            <LanguageSwitcher variant="compact" />

            <Link
              to="/assistant"
              aria-label={t('common:nav.openAssistant')}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-2 text-xs font-medium text-text hover:bg-surface-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              <MessageSquareText className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
              <span>{t('common:nav.assistant')}</span>
            </Link>

            <div ref={userMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setUserMenuOpen((prev) => !prev)}
                aria-expanded={userMenuOpen}
                aria-haspopup="menu"
                aria-label={t('common:nav.openAccountMenu')}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border bg-surface px-2.5 py-1.5 text-sm font-medium text-text hover:bg-surface-muted hover:border-border-strong transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
              >
                {photoURL ? (
                  <img
                    src={photoURL}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-6 w-6 rounded-full object-cover shrink-0"
                  />
                ) : (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-contrast shrink-0">
                    {initials}
                  </span>
                )}
                <span className="hidden md:inline max-w-28 truncate">
                  {displayName.split(/\s+/)[0]}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-text-muted shrink-0" aria-hidden="true" />
              </button>

              {userMenuOpen && (
                <div
                  role="menu"
                  className="absolute end-0 mt-2 w-64 rounded-2xl border border-border bg-surface p-1.5 shadow-card-hover"
                >
                  <div className="px-3 py-2.5 border-b border-border">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-text truncate">
                        {displayName}
                      </p>
                      <StatusBadge status={role} />
                    </div>
                    <p className="mt-0.5 text-xs text-text-muted truncate">{email}</p>
                  </div>

                  <Link
                    to={getDashboardPathForRole(role)}
                    role="menuitem"
                    className="mt-1 flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-text hover:bg-surface-muted transition-colors"
                  >
                    <LayoutDashboard className="h-4 w-4 text-text-muted shrink-0" aria-hidden="true" />
                    <span>{t('common:nav.myDashboard')}</span>
                  </Link>

                  <Link
                    to="/"
                    role="menuitem"
                    className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-text hover:bg-surface-muted transition-colors"
                  >
                    <Home className="h-4 w-4 text-text-muted shrink-0" aria-hidden="true" />
                    <span>{t('common:nav.publicHomepage')}</span>
                  </Link>

                  <Link
                    to="/assistant"
                    role="menuitem"
                    className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-text hover:bg-surface-muted transition-colors"
                  >
                    <MessageSquareText className="h-4 w-4 text-text-muted shrink-0" aria-hidden="true" />
                    <span>{t('common:nav.chitFundAssistant')}</span>
                  </Link>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setUserMenuOpen(false);
                      void signOut();
                    }}
                    className="mt-1 border-t border-border pt-2 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-danger-text hover:bg-danger-soft transition-colors cursor-pointer"
                  >
                    <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t('common:nav.signOut')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page body */}
        <main id="dashboard-main" className="flex-1 px-4 py-6 pb-24 sm:px-6 md:pb-8 lg:px-8">
          <div className="mx-auto max-w-6xl space-y-5">
            {role !== 'admin' && !isKycApproved && (
              <section
                role="region"
                aria-label={t('kyc:banner.regionLabel')}
                className={[
                  'flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border px-4 py-3.5',
                  kycStatus === 'rejected'
                    ? 'border-danger-border bg-danger-soft text-danger-text'
                    : kycStatus === 'pending'
                      ? 'border-info-border bg-info-soft text-info-text'
                      : 'border-warning-border bg-warning-soft text-warning-text',
                ].join(' ')}
              >
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  {kycStatus === 'pending' ? (
                    <ShieldCheck
                      className="h-5 w-5 shrink-0 text-info-text mt-0.5 sm:mt-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <AlertCircle
                      className={[
                        'h-5 w-5 shrink-0 mt-0.5 sm:mt-0',
                        kycStatus === 'rejected' ? 'text-danger-text' : 'text-warning-text',
                      ].join(' ')}
                      aria-hidden="true"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold">
                        {kycStatus === 'pending'
                          ? t('kyc:banner.pendingTitle')
                          : kycStatus === 'needs_more_info'
                            ? t('kyc:banner.needsMoreInfoTitle')
                            : kycStatus === 'rejected'
                              ? t('kyc:banner.rejectedTitle')
                              : t('kyc:banner.defaultTitle')}
                      </p>
                      <StatusBadge status={kycStatus} />
                    </div>
                    <p className="mt-0.5 text-xs opacity-90">
                      {kycStatus === 'pending'
                        ? t('kyc:banner.pendingDesc')
                        : kycStatus === 'needs_more_info'
                          ? t('kyc:banner.needsMoreInfoDesc')
                          : kycStatus === 'rejected'
                            ? t('kyc:banner.rejectedDesc')
                            : t('kyc:banner.defaultDesc')}
                    </p>
                  </div>
                </div>
                <Link
                  to="/kyc"
                  className="inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-medium text-primary-contrast hover:bg-primary-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                >
                  <span>
                    {kycStatus === 'pending'
                      ? t('kyc:banner.viewStatus')
                      : kycStatus === 'needs_more_info'
                        ? t('kyc:banner.updateKyc')
                        : kycStatus === 'rejected'
                          ? t('kyc:banner.resubmitKyc')
                          : t('kyc:banner.completeVerification')}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180 shrink-0" aria-hidden="true" />
                </Link>
              </section>
            )}
            <ErrorBoundary>{children}</ErrorBoundary>
          </div>
        </main>
      </div>

      <MobileBottomNav />
    </div>
  );
}
