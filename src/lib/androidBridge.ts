import type { BirthdayProfile } from '../types/birthday';
import { computeReminderTriggersForProfile } from './birthdayMath';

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
  }) => Promise<{ scheduled: boolean }>;
  cancelBirthdayAlarm: (payload: { alarmId: number }) => Promise<{ cancelled: boolean }>;
  canScheduleExactAlarms: () => Promise<{ allowed: boolean }>;
  openExactAlarmSettings: () => Promise<void>;
  openBatteryOptimizationSettings: () => Promise<void>;
  isIgnoringBatteryOptimizations: () => Promise<{ ignoring: boolean }>;
  saveRingtoneFile: (payload: {
    ringtoneId: string;
    fileName: string;
    base64Data: string;
  }) => Promise<{ nativePath: string }>;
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

export async function getNativeAlarmStatus(): Promise<NativeAlarmStatus> {
  const plugin = getPlugin();
  if (!plugin) {
    return {
      runtime: 'web-pwa',
      exactAlarmSupported: false,
      exactAlarmGranted: 'unknown',
      batteryOptimizationIgnored: 'unknown',
    };
  }

  try {
    const [exactRes, batteryRes] = await Promise.all([
      plugin.canScheduleExactAlarms(),
      plugin.isIgnoringBatteryOptimizations(),
    ]);
    return {
      runtime: 'android-capacitor',
      exactAlarmSupported: true,
      exactAlarmGranted: exactRes.allowed,
      batteryOptimizationIgnored: batteryRes.ignoring,
    };
  } catch {
    return {
      runtime: 'android-capacitor',
      exactAlarmSupported: true,
      exactAlarmGranted: 'unknown',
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
        ringtonePath: profile.ringtoneId ? `ringtones/${profile.ringtoneId}` : '',
        ringtoneName: profile.ringtoneName,
        message: trig.label,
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
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64Data = btoa(binary);
  const res = await plugin.saveRingtoneFile({ ringtoneId, fileName, base64Data });
  return res.nativePath;
}
