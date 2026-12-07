import { Link } from 'react-router-dom';
import { Globe, Linkedin, Mail, Share2 } from 'lucide-react';
import { BrandMark } from './BrandMark';

const PRODUCT_LINKS = [
  { to: '/', label: 'Home' },
  { to: '/assistant', label: 'Chit Fund Assistant' },
  { to: '/about', label: 'About' },
  { to: '/contact', label: 'Contact' },
];

const ACCOUNT_LINKS = [
  { to: '/signin', label: 'Sign in' },
  { to: '/signup', label: 'Create account' },
];

const SOCIAL_LINKS = [
  { href: '#', label: 'ApnaChit Website', icon: Globe },
  { href: '#', label: 'ApnaChit on LinkedIn', icon: Linkedin },
  { href: '#', label: 'Share ApnaChit', icon: Share2 },
  { href: '#', label: 'Email ApnaChit', icon: Mail },
];

/**
 * Quiet, structured footer with navigation links, social links, and financial disclaimer.
 */
export function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-slate-200 bg-surface-subtle">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-12 sm:py-14">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          {/* Brand overview */}
          <div className="md:col-span-5">
            <Link
              to="/"
              className="inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
            >
              <BrandMark size={26} />
              <span className="font-display text-lg font-bold tracking-tight text-slate-950">
                ApnaChit
              </span>
            </Link>
            <p className="mt-3 max-w-sm text-sm text-slate-600 leading-relaxed">
              Structured tools and clear guidance for understanding and managing
              rotating savings groups in India.
            </p>
            <div className="mt-5 flex items-center gap-2">
              {SOCIAL_LINKS.map(({ href, label, icon: Icon }) => (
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
          <nav aria-label="Footer navigation" className="md:col-span-4">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Platform
            </h3>
            <ul className="mt-3.5 space-y-2.5">
              {PRODUCT_LINKS.map((item) => (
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
          <nav aria-label="Account navigation" className="md:col-span-3">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Account
            </h3>
            <ul className="mt-3.5 space-y-2.5">
              {ACCOUNT_LINKS.map((item) => (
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
        </div>

        {/* Legal disclaimer & copyright */}
        <div className="mt-10 border-t border-slate-200 pt-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <p className="text-xs text-slate-500 max-w-3xl leading-relaxed">
            Disclaimer: ApnaChit is an informational and record-keeping assistant
            and is not a licensed financial, investment, tax, or legal advisor.
            Always verify chit fund registrations under applicable laws and
            review official terms before making financial commitments.
          </p>
          <p className="text-xs text-slate-500 whitespace-nowrap shrink-0">
            © {year} ApnaChit
          </p>
        </div>
      </div>
    </footer>
  );
}
