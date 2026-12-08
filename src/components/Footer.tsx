import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Globe, Linkedin, Mail, Share2 } from 'lucide-react';
import { BrandMark } from './BrandMark';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeSwitcher } from './ThemeSwitcher';

/**
 * Quiet, structured footer with navigation links, theme switcher, language switcher,
 * social links, and financial disclaimer.
 */
export function Footer() {
  const { t } = useTranslation('common');
  const year = new Date().getFullYear();

  const productLinks = [
    { to: '/', label: t('nav.home') },
    { to: '/assistant', label: t('nav.chitFundAssistant') },
    { to: '/about', label: t('nav.about') },
    { to: '/contact', label: t('nav.contact') },
  ];

  const accountLinks = [
    { to: '/signin', label: t('nav.signIn') },
    { to: '/signup', label: t('footer.createAccount') },
  ];

  const socialLinks = [
    { href: '#', label: t('footer.social.website'), icon: Globe },
    { href: '#', label: t('footer.social.linkedin'), icon: Linkedin },
    { href: '#', label: t('footer.social.share'), icon: Share2 },
    { href: '#', label: t('footer.social.email'), icon: Mail },
  ];

  return (
    <footer className="border-t border-border bg-surface pb-20 md:pb-0">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-12 sm:py-14">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          {/* Brand overview */}
          <div className="md:col-span-4">
            <Link
              to="/"
              className="inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              <BrandMark size={26} />
              <span className="font-display text-lg font-bold tracking-tight text-text">
                {t('brandName')}
              </span>
            </Link>
            <p className="mt-3 max-w-sm text-sm text-text-muted leading-relaxed">
              {t('footer.tagline')}
            </p>
            <div className="mt-5 flex items-center gap-2">
              {socialLinks.map(({ href, label, icon: Icon }) => (
                <a
                  key={label}
                  href={href}
                  aria-label={label}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-text-muted hover:border-border-strong hover:text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </a>
              ))}
            </div>
          </div>

          {/* Product links */}
          <nav aria-label={t('footer.platformHeading')} className="md:col-span-3">
            <h3 className="font-display text-sm font-semibold text-text">
              {t('footer.platformHeading')}
            </h3>
            <ul className="mt-3.5 space-y-2.5">
              {productLinks.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="text-sm text-text-muted hover:text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring rounded-xs"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Account links */}
          <nav aria-label={t('footer.accountHeading')} className="md:col-span-2">
            <h3 className="font-display text-sm font-semibold text-text">
              {t('footer.accountHeading')}
            </h3>
            <ul className="mt-3.5 space-y-2.5">
              {accountLinks.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="text-sm text-text-muted hover:text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring rounded-xs"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Appearance & Language selectors */}
          <div className="md:col-span-3 space-y-5">
            <div>
              <h3 className="font-display text-sm font-semibold text-text">
                {t('theme.appearanceHeading')}
              </h3>
              <div className="mt-3">
                <ThemeSwitcher variant="footer" />
              </div>
            </div>

            <div>
              <h3 className="font-display text-sm font-semibold text-text">
                {t('footer.languageHeading')}
              </h3>
              <div className="mt-3">
                <LanguageSwitcher variant="footer" showInlineNotice />
              </div>
            </div>
          </div>
        </div>

        {/* Legal disclaimer & copyright */}
        <div className="mt-10 border-t border-border pt-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <p className="text-xs text-text-muted max-w-3xl leading-relaxed">
            {t('footer.disclaimer')}
          </p>
          <p className="text-xs text-text-muted whitespace-nowrap shrink-0">
            {t('footer.copyright', { year })}
          </p>
        </div>
      </div>
    </footer>
  );
}
