/**
 * ApnaChit public contact & organization configuration.
 *
 * Fill in your real business contact details below.
 * Any field left as an empty string ("") will automatically stay hidden on the Contact page.
 */
export const ADMIN_EMAILS = [
  'kothapalliyashwanth2005@gmail.com',
  'yashkothapalli19@gmail.com',
] as const;

export function isBootstrapAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return (ADMIN_EMAILS as readonly string[]).includes(normalized);
}

export interface SiteSocialLinks {
  website: string;
  linkedin: string;
  x: string;
  instagram: string;
}

export interface SiteConfig {
  /** Physical office or mailing address (leave empty to hide). */
  address: string;
  /** Support or enquiry phone number, e.g. "+91 98765 43210" (leave empty to hide). */
  phone: string;
  /** Support or enquiry email address, e.g. "support@yourdomain.in" (leave empty to hide). */
  email: string;
  /** Business support hours, e.g. "Mon–Fri, 9:30 AM – 6:30 PM IST" (leave empty to hide). */
  workingHours: string;
  /** Full https:// URLs for your official social profiles (leave empty to hide). */
  socialLinks: SiteSocialLinks;
}

export const siteConfig: SiteConfig = {
  address: '',
  phone: '',
  email: '',
  workingHours: '',
  socialLinks: {
    website: '',
    linkedin: '',
    x: '',
    instagram: '',
  },
};
