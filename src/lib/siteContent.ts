import {
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  ABOUT_CONTENT_LIMITS,
  EMPTY_SITE_ABOUT_CONTENT,
  VALUE_ICON_KEYS,
  type AboutCertification,
  type AboutFaqItem,
  type AboutPartner,
  type AboutTeamMember,
  type AboutValueItem,
  type SiteAboutContent,
  type SiteAboutContentInput,
  type SiteContentImageFolder,
  type ValueIconKey,
} from '../types/siteContent';
import { db, handleFirestoreError, OperationType, storage } from './firebase';

const ABOUT_DOC_PATH = 'siteContent/about';

const resolvedUrlCache = new Map<string, string>();

function toIsoString(value: unknown): string | null {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    return value;
  }
  return null;
}

function asString(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

function asIconKey(value: unknown): ValueIconKey {
  if (typeof value === 'string' && (VALUE_ICON_KEYS as readonly string[]).includes(value)) {
    return value as ValueIconKey;
  }
  return 'shield';
}

export function isValidOptionalHttpsUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.length > ABOUT_CONTENT_LIMITS.urlMax) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function sanitizeSafeHttpsUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return isValidOptionalHttpsUrl(trimmed) ? trimmed : '';
}

function normalizeAboutDoc(raw: Record<string, unknown> | undefined): SiteAboutContent {
  if (!raw) return EMPTY_SITE_ABOUT_CONTENT;

  const rawValues = Array.isArray(raw.values) ? raw.values : [];
  const values: AboutValueItem[] = rawValues
    .slice(0, ABOUT_CONTENT_LIMITS.maxValues)
    .map((item) => {
      const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      return {
        icon: asIconKey(rec.icon),
        title: asString(rec.title, ABOUT_CONTENT_LIMITS.shortTextMax),
        description: asString(rec.description, ABOUT_CONTENT_LIMITS.valueDescMax),
      };
    })
    .filter((v) => v.title.length > 0 || v.description.length > 0);

  const rawTeam = Array.isArray(raw.team) ? raw.team : [];
  const team: AboutTeamMember[] = rawTeam
    .slice(0, ABOUT_CONTENT_LIMITS.maxTeam)
    .map((item) => {
      const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      return {
        name: asString(rec.name, ABOUT_CONTENT_LIMITS.shortTextMax),
        role: asString(rec.role, ABOUT_CONTENT_LIMITS.shortTextMax),
        bio: asString(rec.bio, ABOUT_CONTENT_LIMITS.bioMax),
        photoPath: asString(rec.photoPath, ABOUT_CONTENT_LIMITS.pathMax),
        linkedinUrl: sanitizeSafeHttpsUrl(rec.linkedinUrl),
      };
    })
    .filter((m) => m.name.length > 0);

  const rawTrust = (raw.trust && typeof raw.trust === 'object' ? raw.trust : {}) as Record<
    string,
    unknown
  >;

  const rawCerts = Array.isArray(rawTrust.certifications) ? rawTrust.certifications : [];
  const certifications: AboutCertification[] = rawCerts
    .slice(0, ABOUT_CONTENT_LIMITS.maxCertifications)
    .map((item) => {
      const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      return {
        name: asString(rec.name, ABOUT_CONTENT_LIMITS.shortTextMax),
        issuer: asString(rec.issuer, ABOUT_CONTENT_LIMITS.shortTextMax),
        imagePath: asString(rec.imagePath, ABOUT_CONTENT_LIMITS.pathMax),
      };
    })
    .filter((c) => c.name.length > 0);

  const rawPartners = Array.isArray(rawTrust.partners) ? rawTrust.partners : [];
  const partners: AboutPartner[] = rawPartners
    .slice(0, ABOUT_CONTENT_LIMITS.maxPartners)
    .map((item) => {
      const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      return {
        name: asString(rec.name, ABOUT_CONTENT_LIMITS.shortTextMax),
        logoPath: asString(rec.logoPath, ABOUT_CONTENT_LIMITS.pathMax),
        url: sanitizeSafeHttpsUrl(rec.url),
      };
    })
    .filter((p) => p.name.length > 0);

  const rawFaqs = Array.isArray(raw.faqs) ? raw.faqs : [];
  const faqs: AboutFaqItem[] = rawFaqs
    .slice(0, ABOUT_CONTENT_LIMITS.maxFaqs)
    .map((item) => {
      const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      return {
        question: asString(rec.question, ABOUT_CONTENT_LIMITS.faqQuestionMax),
        answer: asString(rec.answer, ABOUT_CONTENT_LIMITS.faqAnswerMax),
      };
    })
    .filter((f) => f.question.length > 0 && f.answer.length > 0);

  return {
    story: asString(raw.story, ABOUT_CONTENT_LIMITS.storyMax),
    mission: asString(raw.mission, ABOUT_CONTENT_LIMITS.missionMax),
    vision: asString(raw.vision, ABOUT_CONTENT_LIMITS.visionMax),
    values,
    team,
    trust: {
      registrationNumber: asString(
        rawTrust.registrationNumber,
        ABOUT_CONTENT_LIMITS.shortTextMax
      ),
      registeredAddress: asString(rawTrust.registeredAddress, ABOUT_CONTENT_LIMITS.addressMax),
      certifications,
      partners,
    },
    faqs,
    updatedAt: toIsoString(raw.updatedAt),
  };
}

/**
 * Subscribes in real time to Firestore document siteContent/about.
 * Falls back to empty fields when the document has not been created yet.
 */
export function subscribeAboutContent(
  onData: (content: SiteAboutContent) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const docRef = doc(db, 'siteContent', 'about');
  return onSnapshot(
    docRef,
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(EMPTY_SITE_ABOUT_CONTENT);
        return;
      }
      onData(normalizeAboutDoc(snapshot.data() as Record<string, unknown>));
    },
    (error) => {
      onError(error instanceof Error ? error : new Error('Failed to load About content.'));
    }
  );
}

export interface AboutValidationError {
  field: string;
  message: string;
}

export function validateAboutContentInput(
  input: SiteAboutContentInput
): AboutValidationError[] {
  const errors: AboutValidationError[] = [];

  if (input.story.trim().length > ABOUT_CONTENT_LIMITS.storyMax) {
    errors.push({
      field: 'story',
      message: `Story must be ${ABOUT_CONTENT_LIMITS.storyMax} characters or fewer.`,
    });
  }
  if (input.mission.trim().length > ABOUT_CONTENT_LIMITS.missionMax) {
    errors.push({
      field: 'mission',
      message: `Mission must be ${ABOUT_CONTENT_LIMITS.missionMax} characters or fewer.`,
    });
  }
  if (input.vision.trim().length > ABOUT_CONTENT_LIMITS.visionMax) {
    errors.push({
      field: 'vision',
      message: `Vision must be ${ABOUT_CONTENT_LIMITS.visionMax} characters or fewer.`,
    });
  }
  if (input.trust.registrationNumber.trim().length > ABOUT_CONTENT_LIMITS.shortTextMax) {
    errors.push({
      field: 'trust.registrationNumber',
      message: `Registration number must be ${ABOUT_CONTENT_LIMITS.shortTextMax} characters or fewer.`,
    });
  }
  if (input.trust.registeredAddress.trim().length > ABOUT_CONTENT_LIMITS.addressMax) {
    errors.push({
      field: 'trust.registeredAddress',
      message: `Registered address must be ${ABOUT_CONTENT_LIMITS.addressMax} characters or fewer.`,
    });
  }

  input.values.forEach((val, idx) => {
    if (!val.title.trim()) {
      errors.push({ field: `values.${idx}.title`, message: `Value #${idx + 1} needs a title.` });
    } else if (val.title.trim().length > ABOUT_CONTENT_LIMITS.shortTextMax) {
      errors.push({
        field: `values.${idx}.title`,
        message: `Value #${idx + 1} title must be ${ABOUT_CONTENT_LIMITS.shortTextMax} characters or fewer.`,
      });
    }
    if (val.description.trim().length > ABOUT_CONTENT_LIMITS.valueDescMax) {
      errors.push({
        field: `values.${idx}.description`,
        message: `Value #${idx + 1} description must be ${ABOUT_CONTENT_LIMITS.valueDescMax} characters or fewer.`,
      });
    }
  });

  input.team.forEach((member, idx) => {
    if (!member.name.trim()) {
      errors.push({
        field: `team.${idx}.name`,
        message: `Team member #${idx + 1} needs a name.`,
      });
    } else if (member.name.trim().length > ABOUT_CONTENT_LIMITS.shortTextMax) {
      errors.push({
        field: `team.${idx}.name`,
        message: `Team member #${idx + 1} name must be ${ABOUT_CONTENT_LIMITS.shortTextMax} characters or fewer.`,
      });
    }
    if (member.role.trim().length > ABOUT_CONTENT_LIMITS.shortTextMax) {
      errors.push({
        field: `team.${idx}.role`,
        message: `Team member #${idx + 1} role must be ${ABOUT_CONTENT_LIMITS.shortTextMax} characters or fewer.`,
      });
    }
    if (member.bio.trim().length > ABOUT_CONTENT_LIMITS.bioMax) {
      errors.push({
        field: `team.${idx}.bio`,
        message: `Team member #${idx + 1} bio must be ${ABOUT_CONTENT_LIMITS.bioMax} characters or fewer.`,
      });
    }
    if (member.linkedinUrl.trim() && !isValidOptionalHttpsUrl(member.linkedinUrl)) {
      errors.push({
        field: `team.${idx}.linkedinUrl`,
        message: `Team member #${idx + 1} LinkedIn URL must start with https://`,
      });
    }
  });

  input.trust.certifications.forEach((cert, idx) => {
    if (!cert.name.trim()) {
      errors.push({
        field: `trust.certifications.${idx}.name`,
        message: `Certification #${idx + 1} needs a name.`,
      });
    } else if (cert.name.trim().length > ABOUT_CONTENT_LIMITS.shortTextMax) {
      errors.push({
        field: `trust.certifications.${idx}.name`,
        message: `Certification #${idx + 1} name must be ${ABOUT_CONTENT_LIMITS.shortTextMax} characters or fewer.`,
      });
    }
    if (cert.issuer.trim().length > ABOUT_CONTENT_LIMITS.shortTextMax) {
      errors.push({
        field: `trust.certifications.${idx}.issuer`,
        message: `Certification #${idx + 1} issuer must be ${ABOUT_CONTENT_LIMITS.shortTextMax} characters or fewer.`,
      });
    }
  });

  input.trust.partners.forEach((partner, idx) => {
    if (!partner.name.trim()) {
      errors.push({
        field: `trust.partners.${idx}.name`,
        message: `Partner #${idx + 1} needs a name.`,
      });
    } else if (partner.name.trim().length > ABOUT_CONTENT_LIMITS.shortTextMax) {
      errors.push({
        field: `trust.partners.${idx}.name`,
        message: `Partner #${idx + 1} name must be ${ABOUT_CONTENT_LIMITS.shortTextMax} characters or fewer.`,
      });
    }
    if (partner.url.trim() && !isValidOptionalHttpsUrl(partner.url)) {
      errors.push({
        field: `trust.partners.${idx}.url`,
        message: `Partner #${idx + 1} website URL must start with https://`,
      });
    }
  });

  input.faqs.forEach((faq, idx) => {
    if (!faq.question.trim()) {
      errors.push({
        field: `faqs.${idx}.question`,
        message: `FAQ #${idx + 1} needs a question.`,
      });
    } else if (faq.question.trim().length > ABOUT_CONTENT_LIMITS.faqQuestionMax) {
      errors.push({
        field: `faqs.${idx}.question`,
        message: `FAQ #${idx + 1} question must be ${ABOUT_CONTENT_LIMITS.faqQuestionMax} characters or fewer.`,
      });
    }
    if (!faq.answer.trim()) {
      errors.push({
        field: `faqs.${idx}.answer`,
        message: `FAQ #${idx + 1} needs an answer.`,
      });
    } else if (faq.answer.trim().length > ABOUT_CONTENT_LIMITS.faqAnswerMax) {
      errors.push({
        field: `faqs.${idx}.answer`,
        message: `FAQ #${idx + 1} answer must be ${ABOUT_CONTENT_LIMITS.faqAnswerMax} characters or fewer.`,
      });
    }
  });

  return errors;
}

/**
 * Admin-only write to Firestore document siteContent/about.
 */
export async function saveAboutContent(input: SiteAboutContentInput): Promise<void> {
  const payload = {
    story: input.story.trim().slice(0, ABOUT_CONTENT_LIMITS.storyMax),
    mission: input.mission.trim().slice(0, ABOUT_CONTENT_LIMITS.missionMax),
    vision: input.vision.trim().slice(0, ABOUT_CONTENT_LIMITS.visionMax),
    values: input.values.slice(0, ABOUT_CONTENT_LIMITS.maxValues).map((v) => ({
      icon: asIconKey(v.icon),
      title: v.title.trim().slice(0, ABOUT_CONTENT_LIMITS.shortTextMax),
      description: v.description.trim().slice(0, ABOUT_CONTENT_LIMITS.valueDescMax),
    })),
    team: input.team.slice(0, ABOUT_CONTENT_LIMITS.maxTeam).map((m) => ({
      name: m.name.trim().slice(0, ABOUT_CONTENT_LIMITS.shortTextMax),
      role: m.role.trim().slice(0, ABOUT_CONTENT_LIMITS.shortTextMax),
      bio: m.bio.trim().slice(0, ABOUT_CONTENT_LIMITS.bioMax),
      photoPath: m.photoPath.trim().slice(0, ABOUT_CONTENT_LIMITS.pathMax),
      linkedinUrl: m.linkedinUrl.trim().slice(0, ABOUT_CONTENT_LIMITS.urlMax),
    })),
    trust: {
      registrationNumber: input.trust.registrationNumber
        .trim()
        .slice(0, ABOUT_CONTENT_LIMITS.shortTextMax),
      registeredAddress: input.trust.registeredAddress
        .trim()
        .slice(0, ABOUT_CONTENT_LIMITS.addressMax),
      certifications: input.trust.certifications
        .slice(0, ABOUT_CONTENT_LIMITS.maxCertifications)
        .map((c) => ({
          name: c.name.trim().slice(0, ABOUT_CONTENT_LIMITS.shortTextMax),
          issuer: c.issuer.trim().slice(0, ABOUT_CONTENT_LIMITS.shortTextMax),
          imagePath: c.imagePath.trim().slice(0, ABOUT_CONTENT_LIMITS.pathMax),
        })),
      partners: input.trust.partners
        .slice(0, ABOUT_CONTENT_LIMITS.maxPartners)
        .map((p) => ({
          name: p.name.trim().slice(0, ABOUT_CONTENT_LIMITS.shortTextMax),
          logoPath: p.logoPath.trim().slice(0, ABOUT_CONTENT_LIMITS.pathMax),
          url: p.url.trim().slice(0, ABOUT_CONTENT_LIMITS.urlMax),
        })),
    },
    faqs: input.faqs.slice(0, ABOUT_CONTENT_LIMITS.maxFaqs).map((f) => ({
      question: f.question.trim().slice(0, ABOUT_CONTENT_LIMITS.faqQuestionMax),
      answer: f.answer.trim().slice(0, ABOUT_CONTENT_LIMITS.faqAnswerMax),
    })),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'siteContent', 'about'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, ABOUT_DOC_PATH);
  }
}

/**
 * Validates and uploads an image (JPG, PNG, or WebP, max 2 MB) to Firebase Storage
 * at siteContent/{folder}/{file}.
 */
export async function uploadSiteContentImage(
  folder: SiteContentImageFolder,
  file: File
): Promise<{ path: string; downloadUrl: string }> {
  const allowed: readonly string[] = ABOUT_CONTENT_LIMITS.allowedImageTypes;
  if (!allowed.includes(file.type)) {
    throw new Error('Only JPG, PNG, or WebP images are allowed.');
  }
  if (file.size > ABOUT_CONTENT_LIMITS.maxImageBytes) {
    throw new Error('Image must be 2 MB or smaller.');
  }

  const extMap: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
  };
  const ext = extMap[file.type] ?? 'jpg';
  const baseName = file.name
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'image';

  const uniqueSuffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const storagePath = `siteContent/${folder}/${uniqueSuffix}_${baseName}.${ext}`;

  const fileRef = ref(storage, storagePath);
  await uploadBytes(fileRef, file, {
    contentType: file.type,
    cacheControl: 'public, max-age=86400',
  });

  const downloadUrl = await getDownloadURL(fileRef);
  resolvedUrlCache.set(storagePath, downloadUrl);

  return { path: storagePath, downloadUrl };
}

/**
 * Resolves either a Firebase Storage path (siteContent/...) or an https:// URL
 * into a displayable download URL.
 */
export async function resolveSiteContentImageUrl(
  pathOrUrl: string | null | undefined
): Promise<string | null> {
  if (!pathOrUrl) return null;
  const trimmed = pathOrUrl.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('https://')) {
    return trimmed;
  }

  const cached = resolvedUrlCache.get(trimmed);
  if (cached) return cached;

  try {
    const url = await getDownloadURL(ref(storage, trimmed));
    resolvedUrlCache.set(trimmed, url);
    return url;
  } catch {
    return null;
  }
}
