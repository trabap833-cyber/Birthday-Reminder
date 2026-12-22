import type { BirthdayProfile } from '../types/birthday';
import { computeReminderTriggersForProfile, formatBirthdayDate } from './birthdayMath';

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
  }) => Promise<{ scheduled: boolean }>;
  cancelBirthdayAlarm: (payload: { alarmId: number }) => Promise<{ cancelled: boolean }>;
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
      exactAlarmGranted: 'unknown',
      overlayGranted: 'unknown',
      batteryOptimizationIgnored: 'unknown',
    };
  }

  try {
    const [exactRes, overlayRes, batteryRes] = await Promise.all([
      plugin.canScheduleExactAlarms(),
      plugin.canDrawOverlays ? plugin.canDrawOverlays() : Promise.resolve({ allowed: false }),
      plugin.isIgnoringBatteryOptimizations(),
    ]);
    return {
      runtime: 'android-capacitor',
      exactAlarmSupported: true,
      exactAlarmGranted: exactRes.allowed,
      overlayGranted: overlayRes.allowed,
      batteryOptimizationIgnored: batteryRes.ignoring,
    };
  } catch {
    return {
      runtime: 'android-capacitor',
      exactAlarmSupported: true,
      exactAlarmGranted: 'unknown',
      overlayGranted: 'unknown',
      batteryOptimizationIgnored: 'unknown',
    };
  }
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

export async function syncNativeAndroidAlarms(profiles: BirthdayProfile[]): Promise<number> {
  const plugin = getPlugin();
  if (!plugin) return 0;

  const now = Date.now();
  let scheduledCount = 0;

  for (const profile of profiles) {
    const triggers = computeReminderTriggersForProfile(profile);
    const formattedDate = formatBirthdayDate(
      profile.birthMonth,
      profile.birthDay,
      profile.birthYear
    );
    const safeRingtone = profile.ringtoneId ? `ringtones/${safeNativeFileName(profile.ringtoneId)}` : '';
    const safePhoto = profile.hasLocalPhoto ? `photos/${safeNativeFileName(profile.id)}` : '';

    for (const trig of triggers) {
      const ms = trig.triggerDate.getTime();
      if (ms <= now) continue;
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
