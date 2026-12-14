import type { ActiveReminderAlert, BirthdayProfile } from '../types/birthday';
import { computeReminderTriggersForProfile } from './birthdayMath';
import {
  getPersonPhoto,
  hasNotificationFired,
  markNotificationFired,
} from './indexedDbMedia';

/**
 * Evaluates due birthday reminders for open PWA sessions and prevents duplicate triggers.
 * Window: triggers reminders whose scheduled time occurred within the past 12 hours up to now,
 * and have not already been marked fired in IndexedDB.
 */
export async function checkDueReminders(
  profiles: BirthdayProfile[],
  onTriggerAlert: (alert: ActiveReminderAlert) => void
): Promise<void> {
  const now = Date.now();
  const maxPastWindowMs = 12 * 60 * 60 * 1000;

  for (const profile of profiles) {
    const triggers = computeReminderTriggersForProfile(profile, new Date(now));
    for (const trigger of triggers) {
      const triggerMs = trigger.triggerDate.getTime();
      const diff = now - triggerMs;

      if (diff >= 0 && diff <= maxPastWindowMs) {
        const alreadyFired = await hasNotificationFired(trigger.dedupKey);
        if (alreadyFired) continue;

        await markNotificationFired(trigger.dedupKey);

        // Fire browser / PWA notification if permitted
        await showBrowserNotification(profile, trigger.label);

        onTriggerAlert({
          dedupKey: trigger.dedupKey,
          birthday: profile,
          scheduleType: trigger.scheduleType,
          triggerLabel: trigger.label,
          triggeredAt: now,
        });
        return; // Handle one active ringing alert at a time cleanly
      }
    }
  }
}

export async function showBrowserNotification(
  profile: BirthdayProfile,
  bodyText: string
): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  let iconUrl = '/pwa-192x192.png';
  let revokeAfter: string | null = null;
  try {
    const photo = await getPersonPhoto(profile.id);
    if (photo?.blob) {
      iconUrl = URL.createObjectURL(photo.blob);
      revokeAfter = iconUrl;
    }
  } catch {
    // Fallback to app icon
  }

  const title = `Birthday Reminder: ${profile.fullName}`;
  const options: NotificationOptions = {
    body: `${bodyText} (${profile.relationship})`,
    icon: iconUrl,
    badge: '/pwa-192x192.png',
    tag: `bday-${profile.id}`,
    requireInteraction: true,
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, options);
      } else {
        new Notification(title, options);
      }
    } else {
      new Notification(title, options);
    }
  } catch {
    // Fallback if SW notification fails
    try {
      new Notification(title, options);
    } catch {
      // Ignore if environment blocks Notification constructor
    }
  } finally {
    if (revokeAfter) {
      window.setTimeout(() => URL.revokeObjectURL(revokeAfter!), 10000);
    }
  }
}
