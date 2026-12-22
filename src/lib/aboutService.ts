import {
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';

const ABOUT_CACHE_KEY = 'birthday_reminder_about_v1';

export interface AppAbout {
  creatorName: string;
  creatorRole: string;
  bio: string;
  photoDataUrl: string;
  email: string;
  phone: string;
  websiteUrl: string;
  location: string;
  updatedBy: string;
}

export const DEFAULT_APP_ABOUT: AppAbout = {
  creatorName: 'Ali Akbar',
  creatorRole: 'Creator & Developer',
  bio: 'Welcome to Birthday Reminder — crafted to help you remember every special day with personalized profiles, custom per-person ringtones, and timely reminders.',
  photoDataUrl: '',
  email: '',
  phone: '',
  websiteUrl: '',
  location: '',
  updatedBy: '',
};

function sanitizeAbout(raw: Partial<AppAbout> | null | undefined): AppAbout {
  if (!raw) return { ...DEFAULT_APP_ABOUT };
  const website =
    typeof raw.websiteUrl === 'string' ? raw.websiteUrl.trim().slice(0, 250) : '';
  const safeWebsite =
    website && /^https?:\/\/.+$/i.test(website) ? website : '';
  const photo =
    typeof raw.photoDataUrl === 'string' ? raw.photoDataUrl.trim() : '';
  const safePhoto =
    photo &&
    photo.length <= 220000 &&
    /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo)
      ? photo
      : '';

  return {
    creatorName:
      (typeof raw.creatorName === 'string' ? raw.creatorName.trim() : '').slice(0, 100) ||
      DEFAULT_APP_ABOUT.creatorName,
    creatorRole: (typeof raw.creatorRole === 'string' ? raw.creatorRole.trim() : '').slice(
      0,
      120
    ),
    bio: (typeof raw.bio === 'string' ? raw.bio.trim() : '').slice(0, 2000),
    photoDataUrl: safePhoto,
    email: (typeof raw.email === 'string' ? raw.email.trim() : '').slice(0, 160),
    phone: (typeof raw.phone === 'string' ? raw.phone.trim() : '').slice(0, 40),
    websiteUrl: safeWebsite,
    location: (typeof raw.location === 'string' ? raw.location.trim() : '').slice(0, 120),
    updatedBy: typeof raw.updatedBy === 'string' ? raw.updatedBy.slice(0, 128) : '',
  };
}

export function loadCachedAbout(): AppAbout {
  try {
    const raw = localStorage.getItem(ABOUT_CACHE_KEY);
    if (raw) {
      return sanitizeAbout(JSON.parse(raw) as Partial<AppAbout>);
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_APP_ABOUT };
}

function saveCachedAbout(about: AppAbout): void {
  try {
    localStorage.setItem(ABOUT_CACHE_KEY, JSON.stringify(about));
  } catch {
    // ignore storage errors
  }
}

export function subscribeToAppAbout(onUpdate: (about: AppAbout) => void): Unsubscribe {
  const ref = doc(db, 'app_config', 'about');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        const defaults = { ...DEFAULT_APP_ABOUT };
        saveCachedAbout(defaults);
        onUpdate(defaults);
        return;
      }
      const next = sanitizeAbout(snap.data() as Partial<AppAbout>);
      saveCachedAbout(next);
      onUpdate(next);
    },
    () => {
      // Keep cached or default About content silently if unavailable
    }
  );
}

export async function saveAppAbout(
  draft: Omit<AppAbout, 'updatedBy'>,
  adminUid: string
): Promise<AppAbout> {
  const sanitized = sanitizeAbout({ ...draft, updatedBy: adminUid });
  const path = 'app_config/about';
  try {
    await setDoc(doc(db, 'app_config', 'about'), {
      creatorName: sanitized.creatorName,
      creatorRole: sanitized.creatorRole,
      bio: sanitized.bio,
      photoDataUrl: sanitized.photoDataUrl,
      email: sanitized.email,
      phone: sanitized.phone,
      websiteUrl: sanitized.websiteUrl,
      location: sanitized.location,
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
    saveCachedAbout(sanitized);
    return sanitized;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
