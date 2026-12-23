import type { BirthdayProfile } from '../types/birthday';
import {
  computeReminderTriggersForProfile,
  formatBirthdayDate,
  getEffectiveBirthdayDayForYear,
} from './birthdayMath';

interface CapacitorAlarmPlugin {
  scheduleBirthdayAlarm: (payload: {
    alarmId: number;
    birthdayId: string;
    personName: string;
    relationship: string;
    triggerAtMillis: number;
    ringtonePath: string;
    ringtoneName: string;
    message: string;
    photoPath: string;
    nickname: string;
    birthDate: string;
    mobileNumber: string;
    notes: string;
    scheduleType: string;
    birthMonth: number;
    birthDay: number;
    reminderHour: number;
    reminderMinute: number;
  }) => Promise<{ scheduled: boolean }>;
  cancelBirthdayAlarm: (payload: { alarmId: number }) => Promise<{ cancelled: boolean }>;
  checkMissedAlarms?: () => Promise<{ notifiedCount: number }>;
  showNotification?: (payload: {
    notificationId?: number;
    title: string;
    body: string;
    photoPath?: string;
  }) => Promise<{ shown: boolean }>;
  hasNotificationPermission?: () => Promise<{ allowed: boolean }>;
  requestNotificationPermission?: () => Promise<{ allowed: boolean }>;
  openNotificationSettings?: () => Promise<void>;
  canScheduleExactAlarms: () => Promise<{ allowed: boolean }>;
  openExactAlarmSettings: () => Promise<void>;
  canDrawOverlays: () => Promise<{ allowed: boolean }>;
  openOverlaySettings: () => Promise<void>;
  openBatteryOptimizationSettings: () => Promise<void>;
  isIgnoringBatteryOptimizations: () => Promise<{ ignoring: boolean }>;
  saveRingtoneFile: (payload: {
    ringtoneId: string;
    fileName: string;
    base64Data: string;
  }) => Promise<{ nativePath: string }>;
  savePhotoFile: (payload: {
    birthdayId: string;
    base64Data: string;
  }) => Promise<{ nativePath: string }>;
  deletePhotoFile: (payload: { birthdayId: string }) => Promise<{ deleted: boolean }>;
}

interface CapacitorWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
    Plugins?: {
      BirthdayAlarmPlugin?: CapacitorAlarmPlugin;
    };
  };
}

export interface NativeAlarmStatus {
  runtime: 'android-capacitor' | 'web-pwa';
  exactAlarmSupported: boolean;
  notificationGranted: boolean | 'unknown';
  exactAlarmGranted: boolean | 'unknown';
  overlayGranted: boolean | 'unknown';
  batteryOptimizationIgnored: boolean | 'unknown';
}

function getPlugin(): CapacitorAlarmPlugin | null {
  const w = window as CapacitorWindow;
  if (w.Capacitor?.isNativePlatform?.() && w.Capacitor?.Plugins?.BirthdayAlarmPlugin) {
    return w.Capacitor.Plugins.BirthdayAlarmPlugin;
  }
  return null;
}

export function isNativeAndroidRuntime(): boolean {
  const w = window as CapacitorWindow;
  return Boolean(w.Capacitor?.isNativePlatform?.() && w.Capacitor?.getPlatform?.() === 'android');
}

export function deterministicAlarmId(birthdayId: string, scheduleKey: string): number {
  const str = `${birthdayId}:${scheduleKey}`;
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % 2000000000;
}

function safeNativeFileName(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9._-]/g, '_');
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export async function getNativeAlarmStatus(): Promise<NativeAlarmStatus> {
  const plugin = getPlugin();
  if (!plugin) {
    return {
      runtime: 'web-pwa',
      exactAlarmSupported: false,
      notificationGranted: 'unknown',
      exactAlarmGranted: 'unknown',
      overlayGranted: 'unknown',
      batteryOptimizationIgnored: 'unknown',
    };
  }

  try {
    const [notifRes, exactRes, overlayRes, batteryRes] = await Promise.all([
      plugin.hasNotificationPermission
        ? plugin.hasNotificationPermission()
        : Promise.resolve({ allowed: true }),
      plugin.canScheduleExactAlarms(),
      plugin.canDrawOverlays ? plugin.canDrawOverlays() : Promise.resolve({ allowed: false }),
      plugin.isIgnoringBatteryOptimizations(),
    ]);
    return {
      runtime: 'android-capacitor',
      exactAlarmSupported: true,
      notificationGranted: notifRes.allowed,
      exactAlarmGranted: exactRes.allowed,
      overlayGranted: overlayRes.allowed,
      batteryOptimizationIgnored: batteryRes.ignoring,
    };
  } catch {
    return {
      runtime: 'android-capacitor',
      exactAlarmSupported: true,
      notificationGranted: 'unknown',
      exactAlarmGranted: 'unknown',
      overlayGranted: 'unknown',
      batteryOptimizationIgnored: 'unknown',
    };
  }
}

export async function requestAndroidNotificationPermission(): Promise<boolean> {
  const plugin = getPlugin();
  if (!plugin) return false;
  if (plugin.requestNotificationPermission) {
    try {
      const res = await plugin.requestNotificationPermission();
      return Boolean(res?.allowed);
    } catch {
      return false;
    }
  }
  return true;
}

export async function openAndroidNotificationSettings(): Promise<boolean> {
  const plugin = getPlugin();
  if (!plugin?.openNotificationSettings) return false;
  await plugin.openNotificationSettings();
  return true;
}

export async function openAndroidExactAlarmSettings(): Promise<boolean> {
  const plugin = getPlugin();
  if (!plugin) return false;
  await plugin.openExactAlarmSettings();
  return true;
}

export async function openAndroidOverlaySettings(): Promise<boolean> {
  const plugin = getPlugin();
  if (!plugin?.openOverlaySettings) return false;
  await plugin.openOverlaySettings();
  return true;
}

export async function openAndroidBatterySettings(): Promise<boolean> {
  const plugin = getPlugin();
  if (!plugin) return false;
  await plugin.openBatteryOptimizationSettings();
  return true;
}

function parseReminderHourMinute(reminderTime: string | undefined): { hour: number; minute: number } {
  const [hStr, mStr] = (reminderTime || '09:00').split(':');
  const h = Number.parseInt(hStr, 10);
  const m = Number.parseInt(mStr, 10);
  return {
    hour: Number.isNaN(h) ? 9 : Math.max(0, Math.min(23, h)),
    minute: Number.isNaN(m) ? 0 : Math.max(0, Math.min(59, m)),
  };
}

function nextAnnualTriggerMillis(
  birthMonth: number,
  birthDay: number,
  hour: number,
  minute: number,
  scheduleType: string,
  nowMs: number
): number | null {
  const offsetDays =
    scheduleType === 'on_birthday'
      ? 0
      : scheduleType === '1_day_before'
      ? 1
      : scheduleType === '3_days_before'
      ? 3
      : scheduleType === '7_days_before'
      ? 7
      : -1;
  if (offsetDays < 0 || birthMonth < 1 || birthMonth > 12 || birthDay < 1 || birthDay > 31) {
    return null;
  }

  const startYear = new Date(nowMs).getFullYear();
  for (let year = startYear; year <= startYear + 2; year++) {
    const day = getEffectiveBirthdayDayForYear(birthMonth, birthDay, year);
    const candidate = new Date(year, birthMonth - 1, day - offsetDays, hour, minute, 0, 0).getTime();
    if (candidate > nowMs + 1000) {
      return candidate;
    }
  }
  return null;
}

export async function checkNativeMissedAlarms(): Promise<number> {
  const plugin = getPlugin();
  if (!plugin?.checkMissedAlarms) return 0;
  try {
    const res = await plugin.checkMissedAlarms();
    return Number(res?.notifiedCount) || 0;
  } catch {
    return 0;
  }
}

export async function showNativeAndroidNotification(
  title: string,
  body: string,
  photoPath = '',
  notificationId?: number
): Promise<boolean> {
  const plugin = getPlugin();
  if (!plugin?.showNotification) return false;
  try {
    const res = await plugin.showNotification({
      title,
      body,
      photoPath,
      ...(typeof notificationId === 'number' ? { notificationId } : {}),
    });
    return Boolean(res?.shown);
  } catch {
    return false;
  }
}

export function getNativePhotoPathForBirthday(birthdayId: string, hasLocalPhoto: boolean): string {
  return hasLocalPhoto ? `photos/${safeNativeFileName(birthdayId)}` : '';
}

export async function syncNativeAndroidAlarms(profiles: BirthdayProfile[]): Promise<number> {
  const plugin = getPlugin();
  if (!plugin) return 0;

  // Check for any unfired past-due alarms FIRST before overwriting their IDs with next year's schedule
  await checkNativeMissedAlarms();

  const now = Date.now();
  let scheduledCount = 0;

  for (const profile of profiles) {
    const triggers = computeReminderTriggersForProfile(profile);
    const { hour, minute } = parseReminderHourMinute(profile.reminderTime);
    const formattedDate = formatBirthdayDate(
      profile.birthMonth,
      profile.birthDay,
      profile.birthYear
    );
    const safeRingtone = profile.ringtoneId ? `ringtones/${safeNativeFileName(profile.ringtoneId)}` : '';
    const safePhoto = profile.hasLocalPhoto ? `photos/${safeNativeFileName(profile.id)}` : '';

    for (const trig of triggers) {
      let ms = trig.triggerDate.getTime();
      if (ms <= now) {
        if (trig.scheduleType === 'custom') {
          continue;
        }
        // Automatically roll past-today recurring triggers forward to next year (e.g. 2026 -> 2027)
        const nextMs = nextAnnualTriggerMillis(
          profile.birthMonth,
          profile.birthDay,
          hour,
          minute,
          trig.scheduleType,
          now
        );
        if (!nextMs) continue;
        ms = nextMs;
      }

      const alarmId = deterministicAlarmId(profile.id, trig.scheduleType);
      await plugin.scheduleBirthdayAlarm({
        alarmId,
        birthdayId: profile.id,
        personName: profile.fullName,
        relationship: profile.relationship,
        triggerAtMillis: ms,
        ringtonePath: safeRingtone,
        ringtoneName: profile.ringtoneName,
        message: trig.label,
        photoPath: safePhoto,
        nickname: profile.nickname || '',
        birthDate: formattedDate,
        mobileNumber: profile.mobileNumber || '',
        notes: profile.notes || '',
        scheduleType: trig.scheduleType,
        birthMonth: profile.birthMonth,
        birthDay: profile.birthDay,
        reminderHour: hour,
        reminderMinute: minute,
      });
      scheduledCount++;
    }
  }

  return scheduledCount;
}

export async function cancelNativeAlarmsForProfile(profile: BirthdayProfile): Promise<void> {
  const plugin = getPlugin();
  if (!plugin) return;
  const schedules = ['on_birthday', '1_day_before', '3_days_before', '7_days_before', 'custom'];
  for (const key of schedules) {
    await plugin.cancelBirthdayAlarm({
      alarmId: deterministicAlarmId(profile.id, key),
    });
  }
}

export async function syncRingtoneToNativeAndroid(
  ringtoneId: string,
  fileName: string,
  blob: Blob
): Promise<string | null> {
  const plugin = getPlugin();
  if (!plugin) return null;
  const base64Data = await blobToBase64(blob);
  const res = await plugin.saveRingtoneFile({ ringtoneId, fileName, base64Data });
  return res.nativePath;
}

export async function syncPhotoToNativeAndroid(
  birthdayId: string,
  blob: Blob
): Promise<string | null> {
  const plugin = getPlugin();
  if (!plugin?.savePhotoFile) return null;
  const base64Data = await blobToBase64(blob);
  const res = await plugin.savePhotoFile({ birthdayId, base64Data });
  return res.nativePath;
}

export async function deletePhotoFromNativeAndroid(birthdayId: string): Promise<void> {
  const plugin = getPlugin();
  if (!plugin?.deletePhotoFile) return;
  await plugin.deletePhotoFile({ birthdayId });
}
