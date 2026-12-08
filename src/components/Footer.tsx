import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Globe, Linkedin, Mail, Share2 } from 'lucide-react';
import { BrandMark } from './BrandMark';
import { LanguageSwitcher } from './LanguageSwitcher';

/**
 * Quiet, structured footer with navigation links, language switcher, social links,
 * and financial disclaimer.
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
    <footer className="border-t border-slate-200 bg-surface-subtle">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-12 sm:py-14">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          {/* Brand overview */}
          <div className="md:col-span-4">
            <Link
              to="/"
              className="inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
            >
              <BrandMark size={26} />
              <span className="font-display text-lg font-bold tracking-tight text-slate-950">
                {t('brandName')}
              </span>
            </Link>
            <p className="mt-3 max-w-sm text-sm text-slate-600 leading-relaxed">
              {t('footer.tagline')}
            </p>
            <div className="mt-5 flex items-center gap-2">
              {socialLinks.map(({ href, label, icon: Icon }) => (
                <a
                  key={label}
                  href={href}
                  aria-label={label}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-brand-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </a>
              ))}
            </div>
          </div>

          {/* Product links */}
          <nav aria-label={t('footer.platformHeading')} className="md:col-span-3">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              {t('footer.platformHeading')}
            </h3>
            <ul className="mt-3.5 space-y-2.5">
              {productLinks.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="text-sm text-slate-600 hover:text-brand-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 rounded-xs"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Account links */}
          <nav aria-label={t('footer.accountHeading')} className="md:col-span-2">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              {t('footer.accountHeading')}
            </h3>
            <ul className="mt-3.5 space-y-2.5">
              {accountLinks.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="text-sm text-slate-600 hover:text-brand-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 rounded-xs"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Language selector */}
          <div className="md:col-span-3">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              {t('footer.languageHeading')}
            </h3>
            <div className="mt-3.5">
              <LanguageSwitcher variant="footer" showInlineNotice />
            </div>
          </div>
        </div>

        {/* Legal disclaimer & copyright */}
        <div className="mt-10 border-t border-slate-200 pt-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <p className="text-xs text-slate-500 max-w-3xl leading-relaxed">
            {t('footer.disclaimer')}
          </p>
          <p className="text-xs text-slate-500 whitespace-nowrap shrink-0">
            {t('footer.copyright', { year })}
          </p>
        </div>
      </div>
    </footer>
  );
}
