import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlarmClock,
  BatteryCharging,
  BellRing,
  CheckCircle2,
  Layers,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  getNativeAlarmStatus,
  isNativeAndroidRuntime,
  openAndroidBatterySettings,
  openAndroidExactAlarmSettings,
  openAndroidNotificationSettings,
  openAndroidOverlaySettings,
  requestAndroidNotificationPermission,
  type NativeAlarmStatus,
} from '../lib/androidBridge';

interface PermissionItem {
  key: 'notifications' | 'overlay' | 'exactAlarm' | 'battery';
  title: string;
  description: string;
  granted: boolean;
  icon: React.ComponentType<{ className?: string }>;
  onAllow: () => Promise<void>;
}

export function AndroidPermissionGate() {
  const isNative = isNativeAndroidRuntime();
  const [checkedOnce, setCheckedOnce] = useState(false);
  const [checking, setChecking] = useState(false);
  const [status, setStatus] = useState<NativeAlarmStatus | null>(null);
  const [notifDeniedCount, setNotifDeniedCount] = useState(0);
  const autoPromptedRef = useRef(false);

  const refreshStatus = useCallback(async () => {
    if (!isNative) return;
    setChecking(true);
    try {
      const next = await getNativeAlarmStatus();
      setStatus(next);
    } finally {
      setChecking(false);
      setCheckedOnce(true);
    }
  }, [isNative]);

  useEffect(() => {
    if (!isNative) return;
    void refreshStatus();

    const onReturn = () => {
      if (document.visibilityState === 'visible') {
        void refreshStatus();
      }
    };
    const onFocus = () => {
      void refreshStatus();
    };

    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('focus', onFocus);

    const pollId = window.setInterval(() => {
      void refreshStatus();
    }, 1500);

    return () => {
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('focus', onFocus);
      window.clearInterval(pollId);
    };
  }, [isNative, refreshStatus]);

  const notificationGranted = status?.notificationGranted === true;
  const overlayGranted = status?.overlayGranted === true;
  const exactAlarmGranted = status?.exactAlarmGranted === true;
  const batteryGranted = status?.batteryOptimizationIgnored === true;

  const allGranted =
    Boolean(status) &&
    notificationGranted &&
    overlayGranted &&
    exactAlarmGranted &&
    batteryGranted;

  const handleRequestNotifications = useCallback(async () => {
    if (notifDeniedCount >= 1) {
      await openAndroidNotificationSettings();
    } else {
      const granted = await requestAndroidNotificationPermission();
      if (!granted) {
        setNotifDeniedCount((c) => c + 1);
      }
    }
    await refreshStatus();
  }, [notifDeniedCount, refreshStatus]);

  // Automatically trigger the Android 13+ notification dialog once when the gate appears
  useEffect(() => {
    if (!isNative || !checkedOnce || !status || notificationGranted || autoPromptedRef.current) {
      return;
    }
    autoPromptedRef.current = true;
    void handleRequestNotifications();
  }, [isNative, checkedOnce, status, notificationGranted, handleRequestNotifications]);

  if (!isNative || !checkedOnce || allGranted) {
    return null;
  }

  const items: PermissionItem[] = [
    {
      key: 'notifications',
      title: 'Notifications',
      description: 'Required to show birthday alerts and ringing controls.',
      granted: notificationGranted,
      icon: BellRing,
      onAllow: handleRequestNotifications,
    },
    {
      key: 'overlay',
      title: 'Display Over Other Apps',
      description: 'Shows the full-screen birthday photo pop-up even when the app is closed.',
      granted: overlayGranted,
      icon: Layers,
      onAllow: async () => {
        await openAndroidOverlaySettings();
      },
    },
    {
      key: 'exactAlarm',
      title: 'Exact Alarms & Reminders',
      description: 'Ensures alarms ring at the exact minute and auto-renew next year.',
      granted: exactAlarmGranted,
      icon: AlarmClock,
      onAllow: async () => {
        await openAndroidExactAlarmSettings();
      },
    },
    {
      key: 'battery',
      title: 'Unrestricted Battery',
      description: 'Stops Android from cancelling scheduled birthday alarms in the background.',
      granted: batteryGranted,
      icon: BatteryCharging,
      onAllow: async () => {
        await openAndroidBatterySettings();
      },
    },
  ];

  const grantedCount = items.filter((item) => item.granted).length;
  const nextPending = items.find((item) => !item.granted);

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/95 backdrop-blur-md p-4 overflow-y-auto">
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-5 my-auto">
        <div className="text-center space-y-2">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-br from-violet-700 to-pink-600 text-white flex items-center justify-center shadow-lg">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            Allow Alarm Permissions
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Allow these {items.length} permissions so Birthday Reminder can pop up full-screen with photo and ringtone even when the app is closed.
          </p>
          <p className="text-xs font-semibold text-violet-700 dark:text-violet-300">
            {grantedCount} of {items.length} allowed
          </p>
        </div>

        <div className="space-y-2.5">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.key}
                className={`rounded-2xl border p-3.5 flex items-center gap-3 transition-colors ${
                  item.granted
                    ? 'border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/30'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    item.granted
                      ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300'
                      : 'bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300'
                  }`}
                >
                  {item.granted ? (
                    <CheckCircle2 className="w-5 h-5" />
                  ) : (
                    <Icon className="w-5 h-5" />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {item.title}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                    {item.description}
                  </p>
                </div>

                {item.granted ? (
                  <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 shrink-0 px-2 py-1">
                    Allowed
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => void item.onAllow()}
                    className="px-3 py-1.5 rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-xs font-semibold shrink-0 min-h-[34px]"
                  >
                    Allow
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="space-y-2.5 pt-1">
          {nextPending && (
            <button
              type="button"
              onClick={() => void nextPending.onAllow()}
              className="w-full rounded-xl bg-gradient-to-r from-violet-700 to-pink-600 hover:from-violet-800 hover:to-pink-700 text-white font-semibold text-sm py-3 px-4 min-h-[46px] shadow-sm"
            >
              Allow {nextPending.title}
            </button>
          )}

          <button
            type="button"
            onClick={() => void refreshStatus()}
            disabled={checking}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold py-2.5 px-4 min-h-[40px] disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
            <span>{checking ? 'Checking permissions...' : 'Refresh Status'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
