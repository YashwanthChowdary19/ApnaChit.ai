import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronDown, LayoutDashboard, LogOut, Menu, User, X } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { getDashboardPathForRole } from '../lib/firebase';
import { BrandMark } from './BrandMark';
import { getButtonClassName } from './Button';
import { LanguageSwitcher } from './LanguageSwitcher';

/**
 * Sticky three-zone navigation bar with real Auth account state,
 * searchable LanguageSwitcher, RTL-safe logical positioning,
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

  // Close menus on route navigation
  useEffect(() => {
    setMobileMenuOpen(false);
    setAccountMenuOpen(false);
  }, [location.pathname]);

  // Close menus on Escape key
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

  // Close desktop account dropdown on outside click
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
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:start-3 focus:z-50 focus:rounded-lg focus:bg-brand-700 focus:px-4 focus:py-2.5 focus:text-sm focus:font-medium focus:text-white focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-white"
      >
        {t('skipToContent')}
      </a>

      <header className="sticky top-0 z-40 min-h-nav-height border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex min-h-nav-height max-w-6xl items-center justify-between gap-4 lg:gap-6 px-4 py-2 sm:px-6 lg:px-8">
          {/* Zone 1: Brand wordmark */}
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
          >
            <BrandMark size={28} />
            <span className="font-display text-lg font-bold tracking-tight text-slate-950">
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
                    'relative py-1 text-sm font-medium transition-colors duration-150 leading-snug',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-4 rounded-xs',
                    isActive
                      ? 'text-brand-700 after:absolute after:inset-x-0 after:-bottom-1 after:h-0.5 after:bg-brand-700 after:rounded-full'
                      : 'text-slate-600 hover:text-slate-950',
                  ].join(' ')
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          {/* Zone 3: Language switcher + account / CTA + mobile trigger */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="hidden md:block">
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
                  className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50 hover:border-slate-300 transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
                >
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="h-6 w-6 rounded-full object-cover shrink-0"
                    />
                  ) : (
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-700 text-[11px] font-semibold text-white shrink-0">
                      {initials}
                    </span>
                  )}
                  <span className="max-w-28 truncate" title={firstName}>
                    {firstName}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                </button>

                {accountMenuOpen && (
                  <div
                    role="menu"
                    className="absolute end-0 mt-2 w-60 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg"
                  >
                    <div className="px-3 py-2 border-b border-slate-100">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {user.displayName || t('memberFallback')}
                      </p>
                      <p className="text-xs text-slate-500 truncate">{user.email}</p>
                    </div>
                    <Link
                      to={dashboardPath}
                      role="menuitem"
                      className="mt-1 flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-brand-800 hover:bg-brand-50 transition-colors"
                    >
                      <LayoutDashboard className="h-4 w-4 text-brand-700 shrink-0" aria-hidden="true" />
                      <span>{t('nav.dashboard')}</span>
                    </Link>
                    <Link
                      to="/signin"
                      role="menuitem"
                      className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100 hover:text-slate-950 transition-colors"
                    >
                      <User className="h-4 w-4 text-slate-500 shrink-0" aria-hidden="true" />
                      <span>{t('nav.account')}</span>
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        void signOut();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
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
              className="md:hidden inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 transition-colors cursor-pointer"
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
            className="md:hidden border-b border-slate-200 bg-white px-4 pt-2 pb-5 shadow-lg"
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
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700',
                      isActive
                        ? 'bg-brand-50 text-brand-800'
                        : 'text-slate-700 hover:bg-slate-50 hover:text-slate-950',
                    ].join(' ')
                  }
                >
                  {item.label}
                </NavLink>
              ))}

              {/* Mobile language switcher */}
              <div className="pt-3 mt-2 border-t border-slate-100">
                <p className="px-1 pb-1.5 text-xs font-medium text-slate-500">
                  {t('footer.languageHeading')}
                </p>
                <LanguageSwitcher variant="mobile" showInlineNotice />
              </div>

              <div className="pt-3 mt-2 border-t border-slate-100">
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
                      to="/signin"
                      className="flex items-center gap-3 rounded-xl bg-surface-subtle border border-slate-200 px-3.5 py-2.5"
                    >
                      {user.photoURL ? (
                        <img
                          src={user.photoURL}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="h-8 w-8 rounded-full object-cover shrink-0"
                        />
                      ) : (
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-700 text-xs font-semibold text-white shrink-0">
                          {initials}
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {user.displayName || t('memberFallback')}
                        </p>
                        <p className="text-xs text-slate-500 truncate">{user.email}</p>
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
