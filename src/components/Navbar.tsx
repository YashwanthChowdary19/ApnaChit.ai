import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronDown, LayoutDashboard, LogOut, Menu, User, X } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { getDashboardPathForRole } from '../lib/firebase';
import { BrandMark } from './BrandMark';
import { getButtonClassName } from './Button';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeSwitcher } from './ThemeSwitcher';

/**
 * Sticky three-zone navigation bar with real Auth account state,
 * accessible ThemeSwitcher and LanguageSwitcher, RTL-safe logical positioning,
 * accessible mobile drawer, and skip-to-content link.
 */
export function Navbar() {
  const { t } = useTranslation('common');
  const { user, role, authReady, signOut } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const location = useLocation();

  const dashboardPath = getDashboardPathForRole(role);

  const baseNavItems = [
    { to: '/', label: t('nav.home'), end: true },
    { to: '/assistant', label: t('nav.assistant'), end: false },
    { to: '/about', label: t('nav.about'), end: false },
    { to: '/contact', label: t('nav.contact'), end: false },
  ];

  const navItems = user
    ? baseNavItems
    : [...baseNavItems, { to: '/signin', label: t('nav.signIn'), end: false }];

  useEffect(() => {
    setMobileMenuOpen(false);
    setAccountMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileMenuOpen && !accountMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
        setAccountMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen, accountMenuOpen]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        accountMenuRef.current &&
        !accountMenuRef.current.contains(event.target as Node)
      ) {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [accountMenuOpen]);

  const firstName =
    user?.displayName?.trim().split(/\s+/)[0] ||
    user?.email?.split('@')[0] ||
    t('nav.account');

  const initials = (user?.displayName || user?.email || 'A')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:start-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2.5 focus:text-sm focus:font-medium focus:text-primary-contrast focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-focus-ring"
      >
        {t('skipToContent')}
      </a>

      <header className="sticky top-0 z-40 min-h-nav-height border-b border-border bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex min-h-nav-height max-w-6xl items-center justify-between gap-4 lg:gap-6 px-4 py-2 sm:px-6 lg:px-8">
          {/* Zone 1: Brand wordmark */}
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            <BrandMark size={28} />
            <span className="font-display text-lg font-bold tracking-tight text-text">
              {t('brandName')}
            </span>
          </Link>

          {/* Zone 2: Primary navigation links */}
          <nav
            aria-label={t('nav.primary')}
            className="hidden md:flex flex-wrap items-center justify-center gap-x-5 lg:gap-x-7 gap-y-1 min-w-0"
          >
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  [
                    'relative py-1 text-sm font-medium transition-colors duration-150 leading-snug whitespace-nowrap',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-4 focus-visible:ring-offset-surface rounded-xs',
                    isActive
                      ? 'text-primary after:absolute after:inset-x-0 after:-bottom-1 after:h-0.5 after:bg-primary after:rounded-full'
                      : 'text-text-muted hover:text-text',
                  ].join(' ')
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          {/* Zone 3: Theme switcher + Language switcher + account / CTA + mobile trigger */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <div className="hidden md:flex items-center gap-2">
              <ThemeSwitcher variant="compact" />
              <LanguageSwitcher variant="navbar" />
            </div>

            {authReady && user ? (
              <div ref={accountMenuRef} className="relative hidden md:block">
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((prev) => !prev)}
                  aria-expanded={accountMenuOpen}
                  aria-haspopup="menu"
                  aria-label={t('nav.openAccountMenu')}
                  className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border bg-surface px-2.5 py-1.5 text-sm font-medium text-text hover:bg-surface-muted hover:border-border-strong transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                >
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="h-6 w-6 rounded-full object-cover shrink-0"
                    />
                  ) : (
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-contrast shrink-0">
                      {initials}
                    </span>
                  )}
                  <span className="max-w-28 truncate" title={firstName}>
                    {firstName}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-text-muted shrink-0" aria-hidden="true" />
                </button>

                {accountMenuOpen && (
                  <div
                    role="menu"
                    className="absolute end-0 mt-2 w-60 rounded-2xl border border-border bg-surface-raised p-1.5 shadow-card-hover"
                  >
                    <div className="px-3 py-2 border-b border-border">
                      <p className="text-sm font-semibold text-text truncate">
                        {user.displayName || t('memberFallback')}
                      </p>
                      <p className="text-xs text-text-muted truncate">{user.email}</p>
                    </div>
                    <Link
                      to={dashboardPath}
                      role="menuitem"
                      className="mt-1 flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-primary hover:bg-primary-soft transition-colors"
                    >
                      <LayoutDashboard className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                      <span>{t('nav.dashboard')}</span>
                    </Link>
                    <Link
                      to="/member/profile"
                      role="menuitem"
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-text hover:bg-surface-muted transition-colors"
                    >
                      <User className="h-4 w-4 text-text-muted shrink-0" aria-hidden="true" />
                      <span>{t('nav.account')}</span>
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        void signOut();
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-danger-text hover:bg-danger-soft transition-colors cursor-pointer"
                    >
                      <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{t('nav.signOut')}</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <Link
                to="/signup"
                className={`hidden md:inline-flex ${getButtonClassName({
                  variant: 'primary',
                  size: 'sm',
                })}`}
              >
                {t('nav.getStarted')}
              </Link>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-navigation-menu"
              aria-label={mobileMenuOpen ? t('nav.closeMenu') : t('nav.openMenu')}
              className="md:hidden inline-flex h-11 w-11 items-center justify-center rounded-xl text-text hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface transition-colors cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile menu panel */}
        {mobileMenuOpen && (
          <nav
            id="mobile-navigation-menu"
            aria-label={t('nav.mobile')}
            className="md:hidden border-b border-border bg-surface px-4 pt-2 pb-6 shadow-card-hover max-h-[82vh] overflow-y-auto"
          >
            <div className="flex flex-col space-y-1">
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    [
                      'flex min-h-11 items-center rounded-xl px-3.5 py-2 text-base font-medium transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring',
                      isActive
                        ? 'bg-primary-soft text-primary'
                        : 'text-text hover:bg-surface-muted',
                    ].join(' ')
                  }
                >
                  {item.label}
                </NavLink>
              ))}

              {/* Mobile theme switcher */}
              <div className="pt-3 mt-2 border-t border-border">
                <p className="px-1 pb-2 text-xs font-medium text-text-muted">
                  {t('theme.appearanceHeading')}
                </p>
                <ThemeSwitcher variant="mobile" />
              </div>

              {/* Mobile language switcher */}
              <div className="pt-3 mt-2 border-t border-border">
                <p className="px-1 pb-1.5 text-xs font-medium text-text-muted">
                  {t('footer.languageHeading')}
                </p>
                <LanguageSwitcher variant="mobile" showInlineNotice />
              </div>

              <div className="pt-3 mt-2 border-t border-border">
                {authReady && user ? (
                  <div className="space-y-2">
                    <Link
                      to={dashboardPath}
                      className={getButtonClassName({
                        variant: 'primary',
                        size: 'md',
                        fullWidth: true,
                      })}
                    >
                      <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{t('nav.dashboard')}</span>
                    </Link>
                    <Link
                      to="/member/profile"
                      className="flex items-center gap-3 rounded-xl bg-surface-muted border border-border px-3.5 py-2.5"
                    >
                      {user.photoURL ? (
                        <img
                          src={user.photoURL}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="h-8 w-8 rounded-full object-cover shrink-0"
                        />
                      ) : (
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-contrast shrink-0">
                          {initials}
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-text truncate">
                          {user.displayName || t('memberFallback')}
                        </p>
                        <p className="text-xs text-text-muted truncate">{user.email}</p>
                      </div>
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        void signOut();
                      }}
                      className={getButtonClassName({
                        variant: 'secondary',
                        size: 'md',
                        fullWidth: true,
                      })}
                    >
                      <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{t('nav.signOut')}</span>
                    </button>
                  </div>
                ) : (
                  <Link
                    to="/signup"
                    className={getButtonClassName({
                      variant: 'primary',
                      size: 'md',
                      fullWidth: true,
                    })}
                  >
                    {t('nav.getStarted')}
                  </Link>
                )}
              </div>
            </div>
          </nav>
        )}
      </header>
    </>
  );
}
