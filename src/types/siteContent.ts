export type ValueIconKey =
  | 'eye'
  | 'shield'
  | 'sparkles'
  | 'clipboard'
  | 'scale'
  | 'users'
  | 'heart'
  | 'lock'
  | 'compass'
  | 'check';

export const VALUE_ICON_KEYS: readonly ValueIconKey[] = [
  'eye',
  'shield',
  'sparkles',
  'clipboard',
  'scale',
  'users',
  'heart',
  'lock',
  'compass',
  'check',
] as const;

export interface AboutValueItem {
  icon: ValueIconKey;
  title: string;
  description: string;
}

export interface AboutTeamMember {
  name: string;
  role: string;
  bio: string;
  photoPath: string;
  linkedinUrl: string;
}

export interface AboutCertification {
  name: string;
  issuer: string;
  imagePath: string;
}

export interface AboutPartner {
  name: string;
  logoPath: string;
  url: string;
}

export interface AboutTrustContent {
  registrationNumber: string;
  registeredAddress: string;
  certifications: AboutCertification[];
  partners: AboutPartner[];
}

export interface AboutFaqItem {
  question: string;
  answer: string;
}

export interface SiteAboutContent {
  story: string;
  mission: string;
  vision: string;
  values: AboutValueItem[];
  team: AboutTeamMember[];
  trust: AboutTrustContent;
  faqs: AboutFaqItem[];
  updatedAt: string | null;
}

export type SiteAboutContentInput = Omit<SiteAboutContent, 'updatedAt'>;

export type SiteContentImageFolder = 'team' | 'certifications' | 'partners';

export const ABOUT_CONTENT_LIMITS = {
  storyMax: 5000,
  missionMax: 1000,
  visionMax: 1000,
  shortTextMax: 200,
  valueDescMax: 600,
  bioMax: 1000,
  addressMax: 500,
  urlMax: 500,
  pathMax: 500,
  faqQuestionMax: 200,
  faqAnswerMax: 5000,
  maxValues: 12,
  maxTeam: 30,
  maxCertifications: 20,
  maxPartners: 20,
  maxFaqs: 30,
  maxImageBytes: 2 * 1024 * 1024,
  allowedImageTypes: ['image/jpeg', 'image/png', 'image/webp'] as const,
} as const;

export const EMPTY_SITE_ABOUT_CONTENT: SiteAboutContent = {
  story: '',
  mission: '',
  vision: '',
  values: [],
  team: [],
  trust: {
    registrationNumber: '',
    registeredAddress: '',
    certifications: [],
    partners: [],
  },
  faqs: [],
  updatedAt: null,
};
