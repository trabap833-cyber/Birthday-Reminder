import type { ActiveReminderAlert, BirthdayProfile } from '../types/birthday';
import { computeReminderTriggersForProfile } from './birthdayMath';
import {
  getNativePhotoPathForBirthday,
  isNativeAndroidRuntime,
  showNativeAndroidNotification,
} from './androidBridge';
import {
  hasNotificationFired,
  markNotificationFired,
} from './indexedDbMedia';

/**
 * Evaluates due/missed birthday reminders and prevents duplicate triggers.
 * Window: catches reminders whose scheduled time occurred within the past 24 hours up to now,
 * so missed alarms trigger immediately with a notification when returning online or reopening the app.
 */
export async function checkDueReminders(
  profiles: BirthdayProfile[],
  onTriggerAlert: (alert: ActiveReminderAlert) => void
): Promise<void> {
  // Web/PWA requires online session; native Android alarms & notifications work offline too
  if (!isNativeAndroidRuntime() && typeof navigator !== 'undefined' && !navigator.onLine) {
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

        const photoPath = getNativePhotoPathForBirthday(profile.id, profile.hasLocalPhoto);
        const isLate = diff >= 2 * 60 * 1000;
        const scheduledTimeLabel = trigger.triggerDate.toLocaleTimeString([], {
          hour: 'numeric',
          minute: '2-digit',
        });
        const notifTitle = isLate
          ? `Missed Birthday Alarm: ${profile.fullName}`
          : `Birthday Reminder: ${profile.fullName}`;
        const notifBody = isLate
          ? `Was scheduled for ${scheduledTimeLabel} · ${trigger.label} (${profile.relationship})`
          : `${trigger.label} (${profile.relationship})`;

        // Fire native Android notification (APK) or browser/PWA notification
        await showBrowserNotification(
          notifTitle,
          notifBody,
          `bday-${profile.id}-${trigger.dedupKey}`,
          photoPath
        );

        onTriggerAlert({
          dedupKey: trigger.dedupKey,
          birthday: profile,
          scheduleType: trigger.scheduleType,
          triggerLabel: isLate
            ? `${trigger.label} (Missed ${scheduledTimeLabel})`
            : trigger.label,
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
  tag = `bday-alert-${Date.now()}`,
  photoPath = ''
): Promise<{ shown: boolean; reason?: string }> {
  // Inside Android APK WebView, browser Notification API is unsupported; use native Android NotificationManager
  if (isNativeAndroidRuntime()) {
    const shown = await showNativeAndroidNotification(title, bodyText, photoPath);
    if (shown) {
      return { shown: true };
    }
  }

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
