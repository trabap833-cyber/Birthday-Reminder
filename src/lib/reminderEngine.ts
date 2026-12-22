import type { ActiveReminderAlert, BirthdayProfile } from '../types/birthday';
import { computeReminderTriggersForProfile } from './birthdayMath';
import {
  hasNotificationFired,
  markNotificationFired,
} from './indexedDbMedia';

/**
 * Evaluates due birthday reminders for open, ONLINE sessions and prevents duplicate triggers.
 * Window: triggers reminders whose scheduled time occurred within the past 24 hours up to now,
 * so when the user comes back online after being offline, missed reminders fire immediately.
 */
export async function checkDueReminders(
  profiles: BirthdayProfile[],
  onTriggerAlert: (alert: ActiveReminderAlert) => void
): Promise<void> {
  // Online-only policy: do not trigger reminders while offline
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }

  const now = Date.now();
  const maxPastWindowMs = 24 * 60 * 60 * 1000;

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
        await showBrowserNotification(
          `Birthday Reminder: ${profile.fullName}`,
          `${trigger.label} (${profile.relationship})`,
          `bday-${profile.id}-${trigger.dedupKey}`
        );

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
  title: string,
  bodyText: string,
  tag = `bday-alert-${Date.now()}`
): Promise<{ shown: boolean; reason?: string }> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { shown: false, reason: 'Notifications are not supported in this browser.' };
  }
  if (Notification.permission !== 'granted') {
    return { shown: false, reason: `Notification permission is "${Notification.permission}".` };
  }

  // Use a stable HTTPS/origin icon URL instead of blob: URLs, which Service Workers often reject
  const options: NotificationOptions = {
    body: bodyText,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag,
    requireInteraction: true,
    silent: false,
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, options);
        return { shown: true };
      }
    }
    const n = new Notification(title, options);
    n.onclick = () => {
      window.focus();
      n.close();
    };
    return { shown: true };
  } catch (err) {
    try {
      const n = new Notification(title, options);
      n.onclick = () => {
        window.focus();
        n.close();
      };
      return { shown: true };
    } catch {
      return {
        shown: false,
        reason: err instanceof Error ? err.message : 'Browser blocked notification display.',
      };
    }
  }
}
