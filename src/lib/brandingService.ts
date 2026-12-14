import {
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';

export const DEFAULT_APP_LOGO = '/pwa-192x192.png';
export const DEFAULT_HERO_BANNER = '/src/assets/images/birthday_hero_banner_1797151724300.jpg';
const BRANDING_CACHE_KEY = 'birthday_reminder_branding_v1';

export interface AppBranding {
  logoDataUrl: string;
  heroBannerDataUrl: string;
  updatedBy: string;
}

export function loadCachedBranding(): AppBranding {
  try {
    const raw = localStorage.getItem(BRANDING_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppBranding>;
      return {
        logoDataUrl: typeof parsed.logoDataUrl === 'string' ? parsed.logoDataUrl : '',
        heroBannerDataUrl:
          typeof parsed.heroBannerDataUrl === 'string' ? parsed.heroBannerDataUrl : '',
        updatedBy: typeof parsed.updatedBy === 'string' ? parsed.updatedBy : '',
      };
    }
  } catch {
    // ignore storage errors
  }
  return { logoDataUrl: '', heroBannerDataUrl: '', updatedBy: '' };
}

function saveCachedBranding(branding: AppBranding): void {
  try {
    localStorage.setItem(BRANDING_CACHE_KEY, JSON.stringify(branding));
  } catch {
    // ignore quota errors
  }
}

export function subscribeToAppBranding(onUpdate: (branding: AppBranding) => void): Unsubscribe {
  const ref = doc(db, 'app_config', 'branding');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        const empty: AppBranding = { logoDataUrl: '', heroBannerDataUrl: '', updatedBy: '' };
        saveCachedBranding(empty);
        onUpdate(empty);
        return;
      }
      const d = snap.data();
      const next: AppBranding = {
        logoDataUrl: typeof d.logoDataUrl === 'string' ? d.logoDataUrl : '',
        heroBannerDataUrl: typeof d.heroBannerDataUrl === 'string' ? d.heroBannerDataUrl : '',
        updatedBy: typeof d.updatedBy === 'string' ? d.updatedBy : '',
      };
      saveCachedBranding(next);
      onUpdate(next);
    },
    () => {
      // Keep cached branding silently when offline or not yet provisioned
    }
  );
}

export async function saveAppBranding(
  logoDataUrl: string,
  heroBannerDataUrl: string,
  adminUid: string
): Promise<void> {
  const path = 'app_config/branding';
  try {
    await setDoc(doc(db, 'app_config', 'branding'), {
      logoDataUrl: logoDataUrl.slice(0, 180000),
      heroBannerDataUrl: heroBannerDataUrl.slice(0, 350000),
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
    saveCachedBranding({
      logoDataUrl: logoDataUrl.slice(0, 180000),
      heroBannerDataUrl: heroBannerDataUrl.slice(0, 350000),
      updatedBy: adminUid,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
