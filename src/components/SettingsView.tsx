import React, { useEffect, useRef, useState } from 'react';
import {
  AlarmClock,
  Download,
  HardDrive,
  LogOut,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  REMINDER_SCHEDULE_OPTIONS,
  type BirthdayProfile,
  type ReminderScheduleType,
  type UserPreferences,
} from '../types/birthday';
import { createFullBackupZip, parseAndRestoreBackupZip } from '../lib/backupService';
import {
  getNativeAlarmStatus,
  openAndroidBatterySettings,
  openAndroidExactAlarmSettings,
  openAndroidOverlaySettings,
  type NativeAlarmStatus,
} from '../lib/androidBridge';
import { ringtonePlayer } from '../lib/ringtonePlayer';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  preferences: UserPreferences;
  birthdays: BirthdayProfile[];
  onUpdatePreferences: (next: UserPreferences) => Promise<void>;
  onRestoreBackup: (
    restoredBirthdays: BirthdayProfile[],
    restoredSettings: Partial<UserPreferences> | null
  ) => Promise<void>;
  onLogout: () => Promise<void>;
  onTestAlarm: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  preferences,
  birthdays,
  onUpdatePreferences,
  onRestoreBackup,
  onLogout,
  onTestAlarm,
}) => {
  const [nativeStatus, setNativeStatus] = useState<NativeAlarmStatus>({
    runtime: 'web-pwa',
    exactAlarmSupported: false,
    notificationGranted: 'unknown',
    exactAlarmGranted: 'unknown',
    overlayGranted: 'unknown',
    batteryOptimizationIgnored: 'unknown',
  });
  const [backupBusy, setBackupBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void getNativeAlarmStatus().then(setNativeStatus);
  }, []);

  const toggleDefaultOffset = async (id: ReminderScheduleType) => {
    const exists = preferences.defaultReminderOffsets.includes(id);
    const updated = exists
      ? preferences.defaultReminderOffsets.filter((item) => item !== id)
      : [...preferences.defaultReminderOffsets, id];
    await onUpdatePreferences({
      ...preferences,
      defaultReminderOffsets: updated.length ? updated : ['on_birthday'],
    });
  };

  const handleExportZip = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setBackupBusy(true);
    try {
      const { blob, fileName, stats } = await createFullBackupZip(
        preferences.uid,
        birthdays,
        preferences
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      setStatusMessage(
        `Backup exported (${stats.birthdayCount} profiles, ${stats.photoCount} photos, ${stats.ringtoneCount} custom ringtones).`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to create ZIP backup.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleImportZip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMessage(null);
    setStatusMessage(null);
    setBackupBusy(true);
    try {
      const result = await parseAndRestoreBackupZip(file, preferences.uid);
      await onRestoreBackup(result.birthdays, result.settings);
      setStatusMessage(
        `Restored ${result.birthdays.length} birthday profiles, ${result.restoredPhotos} photos, and ${result.restoredRingtones} custom ringtones.`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to restore ZIP backup.');
    } finally {
      setBackupBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {statusMessage && (
        <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 p-4 text-sm text-emerald-800 dark:text-emerald-200">
          {statusMessage}
        </div>
      )}

      {errorMessage && (
        <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 p-4 text-sm text-rose-800 dark:text-rose-200">
          {errorMessage}
        </div>
      )}

      {/* Appearance & Theme */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
          Appearance & Sound
        </h2>

        <div className="flex items-center justify-between gap-4 py-2">
          <div>
            <p className="text-sm font-semibold">Color Theme</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Saved automatically across sessions
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => onUpdatePreferences({ ...preferences, theme: 'light' })}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold min-h-[38px] ${
                preferences.theme === 'light'
                  ? 'bg-white text-violet-700 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              Light
            </button>
            <button
              type="button"
              onClick={() => onUpdatePreferences({ ...preferences, theme: 'dark' })}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold min-h-[38px] ${
                preferences.theme === 'dark'
                  ? 'bg-slate-900 text-violet-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              Dark
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div>
            <p className="text-sm font-semibold">Alarm Audio Playback</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Play custom per-person ringtones when reminders trigger
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => ringtonePlayer.playForPerson('settings_test', '', false)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
            >
              Test Chime
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdatePreferences({
                  ...preferences,
                  soundEnabled: !preferences.soundEnabled,
                })
              }
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold min-h-[40px] ${
                preferences.soundEnabled
                  ? 'bg-violet-700 text-white'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {preferences.soundEnabled ? (
                <>
                  <Volume2 className="w-4 h-4" /> Enabled
                </>
              ) : (
                <>
                  <VolumeX className="w-4 h-4" /> Muted
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Default Reminder Schedule */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Default Reminder Schedule
          </h2>
          <button
            type="button"
            onClick={onTestAlarm}
            className="px-3.5 py-2 rounded-xl bg-pink-50 dark:bg-pink-950/50 text-pink-700 dark:text-pink-300 hover:bg-pink-100 dark:hover:bg-pink-900/60 text-xs font-semibold min-h-[40px]"
          >
            Test Alarm & Notification
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Default Reminder Time
            </label>
            <input
              type="time"
              value={preferences.defaultReminderTime}
              onChange={(e) =>
                onUpdatePreferences({
                  ...preferences,
                  defaultReminderTime: e.target.value,
                })
              }
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm min-h-[44px]"
            />
          </div>
        </div>

        <div>
          <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
            Default Alert Intervals for New Profiles
          </p>
          <div className="flex flex-wrap gap-2">
            {REMINDER_SCHEDULE_OPTIONS.filter((o) => o.id !== 'custom').map((opt) => {
              const active = preferences.defaultReminderOffsets.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => toggleDefaultOffset(opt.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors min-h-[40px] ${
                    active
                      ? 'bg-violet-700 border-violet-700 text-white'
                      : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Permissions & Android Background Alarm Diagnostics */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex items-center gap-2">
          <AlarmClock className="w-5 h-5 text-violet-600 dark:text-violet-400" />
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            App Install &amp; Android Exact Alarm Status
          </h2>
        </div>

        {/* Native Android Alarm Capability Transparency */}
        <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-pink-600 dark:text-pink-400" />
                Android Background Exact Alarm Engine
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Runtime detected:{' '}
                <strong>
                  {nativeStatus.runtime === 'android-capacitor'
                    ? 'Native Android Capacitor Shell'
                    : 'Browser / Installed PWA'}
                </strong>
              </p>
            </div>
          </div>

          {nativeStatus.runtime === 'android-capacitor' ? (
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-3">
                <span>
                  SCHEDULE_EXACT_ALARM:{' '}
                  <strong>
                    {nativeStatus.exactAlarmGranted === true
                      ? 'Granted'
                      : nativeStatus.exactAlarmGranted === false
                      ? 'Disabled'
                      : 'Check Settings'}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => void openAndroidExactAlarmSettings()}
                  className="px-3 py-1.5 rounded-lg bg-violet-700 text-white font-semibold"
                >
                  Open Alarm Settings
                </button>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span>
                  Display Over Other Apps (Full-Screen Pop-up):{' '}
                  <strong>
                    {nativeStatus.overlayGranted === true
                      ? 'Granted'
                      : nativeStatus.overlayGranted === false
                      ? 'Disabled'
                      : 'Check Settings'}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => void openAndroidOverlaySettings()}
                  className="px-3 py-1.5 rounded-lg bg-pink-600 text-white font-semibold"
                >
                  Overlay Permission
                </button>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span>
                  Battery Optimization Exemption:{' '}
                  <strong>
                    {nativeStatus.batteryOptimizationIgnored === true
                      ? 'Unrestricted'
                      : 'Restricted (May delay alarms)'}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => void openAndroidBatterySettings()}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
                >
                  Battery Settings
                </button>
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed space-y-1.5">
              <p>
                <strong>How web alarms work (Online Only):</strong> This app only runs when connected to the internet. Whenever you are online (and the app or browser tab is open), alarms trigger within 5 seconds of your scheduled time—and any reminders missed while offline fire immediately when your internet reconnects.
              </p>
              <p>
                <strong>Browser Notification Status:</strong>{' '}
                <strong>
                  {typeof window !== 'undefined' && 'Notification' in window
                    ? Notification.permission.toUpperCase()
                    : 'UNSUPPORTED'}
                </strong>
                . If blocked, allow notifications in your browser/site settings so alerts pop up on screen.
              </p>
              <p>
                <strong>Full-screen pop-up over other apps when closed:</strong> Standard websites cannot draw over other apps or wake up a phone when the browser tab is completely closed. For guaranteed full-screen pop-up alarms with the person&apos;s photo, details, and custom ringtone while using other apps or when locked, build the native Android APK from <code className="font-mono-num">android-native/</code> and grant <em>Display over other apps</em>, <em>Exact Alarms</em>, and <em>Unrestricted Battery</em> permissions.
              </p>
            </div>
          )}
        </div>

        {/* PWA Install */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
          <div>
            <p className="text-sm font-semibold">Install App on Home Screen</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Online standalone app shortcut on Android & iOS
            </p>
          </div>
          <PWAInstallButton variant="settings" />
        </div>
      </section>

      {/* Backup & Restore (ZIP) */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex items-center gap-2">
          <HardDrive className="w-5 h-5 text-violet-600 dark:text-violet-400" />
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            ZIP Backup & Restore
          </h2>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          To keep costs free on the Firebase Spark plan without paid cloud media storage, profile photos and custom ringtone audio files are stored locally on your device in IndexedDB. They do not auto-sync across different devices—use Full ZIP Backup & Restore to transfer everything safely.
        </p>

        <input
          ref={restoreInputRef}
          type="file"
          accept=".zip,application/zip"
          onChange={handleImportZip}
          className="hidden"
        />

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={backupBusy}
            onClick={handleExportZip}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-700 to-pink-600 hover:from-violet-800 hover:to-pink-700 text-white px-5 py-2.5 text-sm font-semibold shadow-sm disabled:opacity-60 min-h-[44px]"
          >
            <Download className="w-4 h-4" />
            {backupBusy ? 'Working...' : 'Download Complete ZIP Backup'}
          </button>

          <button
            type="button"
            disabled={backupBusy}
            onClick={() => restoreInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 px-5 py-2.5 text-sm font-semibold disabled:opacity-60 min-h-[44px]"
          >
            <Upload className="w-4 h-4" />
            Restore from ZIP Backup
          </button>
        </div>
      </section>

      {/* Account & Logout */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-violet-100 dark:bg-violet-950/70 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {preferences.displayName || 'Signed In Account'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {preferences.email || `UID: ${preferences.uid}`}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-200 dark:border-rose-900/70 px-4 py-2.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 min-h-[44px] shrink-0"
        >
          <LogOut className="w-4 h-4" />
          Logout
        </button>
      </section>
    </div>
  );
};
