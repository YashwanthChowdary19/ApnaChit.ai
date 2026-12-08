import { NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Home, MessageSquareText, User, Users } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

/**
 * Mobile-only bottom navigation bar with four items: Home, Groups, Assistant, Profile.
 * Uses primary color (royal blue in light themes, gold in Dark Gold) for the active tab.
 */
export function MobileBottomNav() {
  const { t } = useTranslation(['common', 'dashboard']);
  const { user, role } = useAuth();

  const groupsTo = !user
    ? '/signin'
    : role === 'admin'
      ? '/admin/groups'
      : role === 'organizer'
        ? '/organizer/groups'
        : '/member/groups';

  const profileTo = !user ? '/signin' : '/member/profile';

  const items = [
    {
      to: '/',
      label: t('common:mobileNav.home'),
      icon: Home,
      end: true,
    },
    {
      to: groupsTo,
      label: t('common:mobileNav.groups'),
      icon: Users,
      end: false,
    },
    {
      to: '/assistant',
      label: t('common:mobileNav.assistant'),
      icon: MessageSquareText,
      end: false,
    },
    {
      to: profileTo,
      label: t('common:mobileNav.profile'),
      icon: User,
      end: false,
    },
  ];

  return (
    <nav
      aria-label={t('common:nav.mobile')}
      className="md:hidden fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-4 h-16">
        {items.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={label}
            to={to}
            end={end}
            className={({ isActive }) =>
              [
                'relative flex flex-col items-center justify-center gap-1 min-h-11 px-1 text-[11px] font-medium transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus-ring',
                isActive ? 'text-primary' : 'text-text-muted hover:text-text',
              ].join(' ')
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 inset-x-4 h-0.5 rounded-full bg-primary"
                  />
                )}
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="truncate max-w-full leading-none">{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
