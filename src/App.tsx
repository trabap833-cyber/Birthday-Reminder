import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { AnimatePresence } from 'motion/react';
import {
  Bell,
  Calendar as CalendarIcon,
  ExternalLink,
  Info,
  LayoutDashboard,
  Music,
  Plus,
  Settings as SettingsIcon,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import type {
  ActiveReminderAlert,
  BirthdayProfile,
  UserPreferences,
} from './types/birthday';
import { auth, db, popupRedirectResolver } from './lib/firebase';
import {
  AUTHORIZED_APP_DOMAINS,
  consumePendingVerificationNotice,
  formatExactFirebaseError,
  getAuthProviderSummary,
  processEmailVerificationActionFromUrl,
  refreshFirebaseUserStatus,
  sendVerificationEmailForUser,
} from './lib/authVerification';
import {
  deleteBirthdayProfile,
  ensureAndLoadUserProfile,
  loadPreferencesLocally,
  saveBirthdayProfile,
  subscribeToBirthdays,
  updateUserPreferencesInCloud,
} from './lib/birthdayRepository';
import {
  DEFAULT_APP_LOGO,
  loadCachedBranding,
  subscribeToAppBranding,
  type AppBranding,
} from './lib/brandingService';
import {
  loadCachedAbout,
  subscribeToAppAbout,
  type AppAbout,
} from './lib/aboutService';
import { ringtonePlayer } from './lib/ringtonePlayer';
import { checkDueReminders, showBrowserNotification } from './lib/reminderEngine';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { SplashScreen } from './components/SplashScreen';
import { AuthScreen, mapFirebaseAuthError } from './components/AuthScreen';
import { DashboardView } from './components/DashboardView';
import { CalendarView } from './components/CalendarView';
import { RingtonesView } from './components/RingtonesView';
import { SettingsView } from './components/SettingsView';
import { AboutView } from './components/AboutView';
import { BirthdayFormModal } from './components/BirthdayFormModal';
import { ProfileDetailModal } from './components/ProfileDetailModal';
import { ActiveAlarmOverlay } from './components/ActiveAlarmOverlay';
import { AutoInstallBanner } from './components/AutoInstallBanner';
import { FloatingWhatsAppButton } from './components/FloatingWhatsAppButton';
import { AndroidPermissionGate } from './components/AndroidPermissionGate';
import { AdminPanelView, type AdminSectionTab } from './components/AdminPanelView';
import {
  checkNativeMissedAlarms,
  isNativeAndroidRuntime,
  syncNativeAndroidAlarms,
} from './lib/androidBridge';

type ActiveTab = 'dashboard' | 'calendar' | 'ringtones' | 'settings' | 'about' | 'admin';

const BOOTSTRAP_ADMIN_EMAIL = 'imshaka91@gmail.com';

export default function App() {
  const isOnline = useOnlineStatus();
  const wasOfflineRef = useRef(!isOnline);

  const [showSplash, setShowSplash] = useState<boolean>(true);

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [reconnectingNote, setReconnectingNote] = useState<string | null>(null);

  const [preferences, setPreferences] = useState<UserPreferences>(() =>
    loadPreferencesLocally()
  );
  const [birthdays, setBirthdays] = useState<BirthdayProfile[]>([]);
  const [loadingBirthdays, setLoadingBirthdays] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingProfile, setEditingProfile] = useState<BirthdayProfile | null>(null);
  const [viewingProfile, setViewingProfile] = useState<BirthdayProfile | null>(null);
  const [photoVersion, setPhotoVersion] = useState(0);
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const [activeAlert, setActiveAlert] = useState<ActiveReminderAlert | null>(null);
  const [isEmailVerified, setIsEmailVerified] = useState(false);
  const [isAdminVerified, setIsAdminVerified] = useState(false);
  const [verificationMsg, setVerificationMsg] = useState<string | null>(null);
  const [verificationError, setVerificationError] = useState<string | null>(null);
  const [popupBlockedInFrame, setPopupBlockedInFrame] = useState(false);
  const [verifyingGoogle, setVerifyingGoogle] = useState(false);
  const [resendingEmail, setResendingEmail] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);

  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );
  const [notifPromptDismissed, setNotifPromptDismissed] = useState(false);
  const [branding, setBranding] = useState<AppBranding>(() => loadCachedBranding());
  const [aboutContent, setAboutContent] = useState<AppAbout>(() => loadCachedAbout());
  const [adminInitialSection, setAdminInitialSection] = useState<AdminSectionTab>('activity');

  const snoozeTimerRef = useRef<number | null>(null);

  // Sync Tailwind dark class with persisted preferences.theme
  useEffect(() => {
    const isDark = preferences.theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#0f0a1e' : '#6d28d9');
    }
  }, [preferences.theme]);

  // Subscribe to global ringtone playback state
  useEffect(() => {
    return ringtonePlayer.subscribe(setPlayingKey);
  }, []);

  // Subscribe to Admin-managed app logo & hero background photo
  useEffect(() => {
    return subscribeToAppBranding(setBranding);
  }, []);

  // Subscribe to Admin-managed public About page content
  useEffect(() => {
    return subscribeToAppAbout(setAboutContent);
  }, []);

  // Dynamically update browser favicon when Admin customizes the logo
  useEffect(() => {
    const link = document.querySelector('link[rel="icon"]') as HTMLLinkElement | null;
    if (!link) return;
    if (branding.logoDataUrl) {
      link.href = branding.logoDataUrl;
    } else {
      link.href = '/icon.svg';
    }
  }, [branding.logoDataUrl]);

  // Auth listener + redirect completion + in-app email verification action code handling
  useEffect(() => {
    let active = true;

    if (typeof window !== 'undefined' && window.location.search) {
      void processEmailVerificationActionFromUrl(auth, window.location.search).then((actionRes) => {
        if (!active || !actionRes.handled) return;
        try {
          const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
          window.history.replaceState({}, document.title, cleanUrl || '/');
        } catch {
          // ignore history error
        }
        if (actionRes.success) {
          setVerificationError(null);
          if (actionRes.emailVerified) {
            setIsEmailVerified(true);
            if (
              (actionRes.verifiedEmail || auth.currentUser?.email || '').toLowerCase() ===
              BOOTSTRAP_ADMIN_EMAIL
            ) {
              setIsAdminVerified(true);
            }
          }
          setVerificationMsg(
            actionRes.message || 'Email verified! Admin Console is now unlocked.'
          );
        } else if (actionRes.message) {
          setVerificationMsg(null);
          setVerificationError(actionRes.message);
        }
      });
    }

    void getRedirectResult(auth, popupRedirectResolver)
      .then(async (res) => {
        if (!active || !res?.user) return;
        const refreshed = await refreshFirebaseUserStatus(res.user);
        if (!active) return;
        setIsEmailVerified(refreshed.emailVerified);
        if (
          res.user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL &&
          refreshed.emailVerified
        ) {
          setIsAdminVerified(true);
          setVerificationMsg('Verified! Admin Console is now unlocked.');
        }
      })
      .catch((err) => {
        if (!active) return;
        const code = (err as { code?: string })?.code || '';
        if (code) {
          const exact = formatExactFirebaseError(err);
          setVerificationError(`${mapFirebaseAuthError(err)} (${exact.formatted})`);
        }
      });

    const unsub = onAuthStateChanged(auth, (user) => {
      if (!active) return;
      setFirebaseUser(user);
      setIsEmailVerified(Boolean(user?.emailVerified));
      setAuthReady(true);

      if (!user) {
        setVerificationMsg(null);
        setVerificationError(null);
        return;
      }

      if (user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL) {
        const pendingNotice = consumePendingVerificationNotice();
        if (pendingNotice) {
          if (pendingNotice.type === 'error') {
            setVerificationError(pendingNotice.message);
            setVerificationMsg(null);
          } else {
            setVerificationMsg(pendingNotice.message);
            setVerificationError(null);
          }
        }

        // Refresh user via reload() so Google trusted verification or recently clicked links sync immediately
        void refreshFirebaseUserStatus(user).then((refreshed) => {
          if (!active) return;
          setIsEmailVerified(refreshed.emailVerified);
          if (refreshed.emailVerified) {
            setIsAdminVerified(true);
          }
        });
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  // Auto-refresh verification status when returning to tab for admin candidate
  useEffect(() => {
    if (
      !firebaseUser ||
      firebaseUser.email?.toLowerCase() !== BOOTSTRAP_ADMIN_EMAIL ||
      isEmailVerified
    ) {
      return;
    }

    const checkVerified = async () => {
      const refreshed = await refreshFirebaseUserStatus(firebaseUser);
      if (refreshed.emailVerified) {
        setIsEmailVerified(true);
        setIsAdminVerified(true);
        setVerificationError(null);
        setVerificationMsg('Email verified! Admin Console is now unlocked.');
      }
    };

    const onFocus = () => {
      void checkVerified();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkVerified();
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [firebaseUser, isEmailVerified]);

  // Admin role verification
  useEffect(() => {
    if (!firebaseUser) {
      setIsAdminVerified(false);
      return;
    }
    const emailMatches =
      firebaseUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL &&
      isEmailVerified;
    if (emailMatches) {
      setIsAdminVerified(true);
      return;
    }
    let active = true;
    getDoc(doc(db, 'admins', firebaseUser.uid))
      .then((snap) => {
        if (active) setIsAdminVerified(snap.exists());
      })
      .catch(() => {
        if (active) setIsAdminVerified(false);
      });
    return () => {
      active = false;
    };
  }, [firebaseUser, isEmailVerified]);

  const effectiveOwnerId = firebaseUser ? firebaseUser.uid : null;

  // Unlock Web Audio API on the user's first tap/click so scheduled alarms can ring
  useEffect(() => {
    const onGesture = () => {
      ringtonePlayer.unlockAudio();
    };
    window.addEventListener('pointerdown', onGesture, { passive: true });
    window.addEventListener('keydown', onGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
    };
  }, []);

  // Stop any playing audio immediately when internet disconnects
  useEffect(() => {
    if (!isOnline) {
      ringtonePlayer.stop();
      setAudioBlocked(false);
      wasOfflineRef.current = true;
    }
  }, [isOnline]);

  // Automatically request Notification permission when entering the main app screen
  useEffect(() => {
    if (showSplash || !effectiveOwnerId || !isOnline) return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    setNotifPermission(Notification.permission);
    if (Notification.permission === 'default') {
      try {
        void Notification.requestPermission()
          .then((res) => setNotifPermission(res))
          .catch(() => {});
      } catch {
        // Browsers that require a direct tap will show the top permission bar
      }
    }
  }, [showSplash, effectiveOwnerId, isOnline]);

  // Load user preferences & subscribe to birthdays (strictly online from Firestore)
  useEffect(() => {
    if (!authReady || !effectiveOwnerId || !isOnline) {
      if (!effectiveOwnerId) {
        setBirthdays([]);
      }
      setLoadingBirthdays(false);
      return;
    }

    setLoadingBirthdays(true);
    setSyncError(null);

    if (firebaseUser) {
      void ensureAndLoadUserProfile(
        firebaseUser.uid,
        firebaseUser.displayName || '',
        firebaseUser.email || ''
      )
        .then((loaded) => setPreferences(loaded))
        .catch(() => {
          setPreferences(
            loadPreferencesLocally(
              firebaseUser.uid,
              firebaseUser.displayName || '',
              firebaseUser.email || ''
            )
          );
        });
    }

    const unsub = subscribeToBirthdays(
      effectiveOwnerId,
      (items) => {
        setBirthdays(items);
        setLoadingBirthdays(false);
        setSyncError(null);
      },
      (err) => {
        setSyncError(err.message);
        setLoadingBirthdays(false);
      }
    );

    return unsub;
  }, [authReady, effectiveOwnerId, firebaseUser, isOnline]);

  // Keep native Android AlarmManager schedules synced & check missed alarms on launch/resume/reconnect
  useEffect(() => {
    if (!isNativeAndroidRuntime()) return;
    void checkNativeMissedAlarms();
    const onNativeCheck = () => {
      if (document.visibilityState === 'visible') {
        void checkNativeMissedAlarms();
      }
    };
    const onNativeOnline = () => {
      void checkNativeMissedAlarms();
    };
    document.addEventListener('visibilitychange', onNativeCheck);
    window.addEventListener('focus', onNativeOnline);
    window.addEventListener('online', onNativeOnline);
    return () => {
      document.removeEventListener('visibilitychange', onNativeCheck);
      window.removeEventListener('focus', onNativeOnline);
      window.removeEventListener('online', onNativeOnline);
    };
  }, []);

  useEffect(() => {
    if (!isNativeAndroidRuntime() || !effectiveOwnerId || birthdays.length === 0) return;
    void syncNativeAndroidAlarms(birthdays);
  }, [effectiveOwnerId, birthdays]);

  const handleTriggerAlert = useCallback(
    (alert: ActiveReminderAlert) => {
      setActiveAlert(alert);
      setAudioBlocked(false);
      if (preferences.soundEnabled) {
        void ringtonePlayer
          .playForPerson(alert.birthday.id, alert.birthday.ringtoneId, true)
          .then((res) => {
            if (!res.started && res.blockedByBrowser) {
              setAudioBlocked(true);
            }
          });
      }
    },
    [preferences.soundEnabled]
  );

  // Smart reminder engine loop (catches missed alarms up to 24h on reconnect and runs offline on native Android)
  useEffect(() => {
    if (!effectiveOwnerId || birthdays.length === 0) return;
    if (!isNativeAndroidRuntime() && !isOnline) return;

    const runCheck = () => {
      if (!isNativeAndroidRuntime() && !navigator.onLine) return;
      if (activeAlert) return;
      void checkDueReminders(birthdays, handleTriggerAlert);
    };

    if (isOnline && wasOfflineRef.current) {
      wasOfflineRef.current = false;
      setReconnectingNote('Back online — checking due & missed birthday reminders...');
      window.setTimeout(() => setReconnectingNote(null), 4000);
    }

    runCheck();
    const intervalId = window.setInterval(runCheck, 5000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') runCheck();
    };
    const onFocus = () => runCheck();
    const onOnline = () => {
      wasOfflineRef.current = false;
      runCheck();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
    };
  }, [effectiveOwnerId, isOnline, birthdays, activeAlert, handleTriggerAlert]);

  const handleSplashDone = useCallback(() => {
    setShowSplash(false);
  }, []);

  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setShowSplash(true);
      }
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  const handleToggleTheme = () => {
    const nextTheme = preferences.theme === 'dark' ? 'light' : 'dark';
    const nextPrefs: UserPreferences = { ...preferences, theme: nextTheme };
    setPreferences(nextPrefs);
    void updateUserPreferencesInCloud(nextPrefs);
  };

  const handleUpdatePreferences = async (next: UserPreferences) => {
    setPreferences(next);
    await updateUserPreferencesInCloud(next);
  };

  const handleToggleRingtone = async (profile: BirthdayProfile) => {
    ringtonePlayer.unlockAudio();
    if (playingKey === profile.id) {
      ringtonePlayer.stop();
      return;
    }
    try {
      await ringtonePlayer.playForPerson(profile.id, profile.ringtoneId, false);
    } catch {
      // ignore autoplay restriction
    }
  };

  const handleSaveProfile = async (profile: BirthdayProfile, isNew: boolean) => {
    if (!isOnline) {
      throw new Error('Internet connection required to save birthday records.');
    }
    ringtonePlayer.unlockAudio();
    await saveBirthdayProfile(profile, isNew);
    setPhotoVersion((v) => v + 1);
  };

  const handleDeleteProfile = async (profile: BirthdayProfile) => {
    if (!isOnline) {
      throw new Error('Internet connection required to delete birthday records.');
    }
    ringtonePlayer.stop();
    await deleteBirthdayProfile(profile);
  };

  const handleRestoreBackup = async (
    restoredBirthdays: BirthdayProfile[],
    restoredSettings: Partial<UserPreferences> | null
  ) => {
    if (!isOnline) {
      throw new Error('Internet connection required to restore backups.');
    }
    for (const item of restoredBirthdays) {
      const exists = birthdays.some((b) => b.id === item.id);
      await saveBirthdayProfile(item, !exists);
    }
    if (restoredSettings) {
      const merged: UserPreferences = {
        ...preferences,
        theme: restoredSettings.theme === 'dark' ? 'dark' : preferences.theme,
        defaultReminderTime:
          restoredSettings.defaultReminderTime || preferences.defaultReminderTime,
        defaultReminderOffsets: Array.isArray(restoredSettings.defaultReminderOffsets)
          ? restoredSettings.defaultReminderOffsets
          : preferences.defaultReminderOffsets,
        soundEnabled:
          typeof restoredSettings.soundEnabled === 'boolean'
            ? restoredSettings.soundEnabled
            : preferences.soundEnabled,
      };
      await handleUpdatePreferences(merged);
    }
    setPhotoVersion((v) => v + 1);
  };

  const handleLogout = async () => {
    ringtonePlayer.stop();
    await signOut(auth);
  };

  const handleStopAlarm = () => {
    ringtonePlayer.stop();
    setAudioBlocked(false);
    setActiveAlert(null);
  };

  const handlePlayAudioManually = () => {
    if (!activeAlert) return;
    ringtonePlayer.unlockAudio();
    void ringtonePlayer
      .playForPerson(activeAlert.birthday.id, activeAlert.birthday.ringtoneId, true)
      .then((res) => {
        setAudioBlocked(!res.started && res.blockedByBrowser);
      });
  };

  const handleSnoozeAlarm = () => {
    const snoozed = activeAlert;
    ringtonePlayer.stop();
    setAudioBlocked(false);
    setActiveAlert(null);
    if (!snoozed) return;
    if (snoozeTimerRef.current) window.clearTimeout(snoozeTimerRef.current);
    snoozeTimerRef.current = window.setTimeout(() => {
      if (!navigator.onLine) return;
      handleTriggerAlert({
        ...snoozed,
        triggerLabel: `Snoozed Reminder · ${snoozed.birthday.fullName}`,
        triggeredAt: Date.now(),
      });
    }, 10 * 60 * 1000);
  };

  const handleTestAlarm = async () => {
    ringtonePlayer.unlockAudio();
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'default') {
        try {
          const res = await Notification.requestPermission();
          setNotifPermission(res);
        } catch {
          // ignore
        }
      }
    }
    const sampleProfile: BirthdayProfile = birthdays[0] || {
      id: 'test_alarm_preview',
      ownerId: effectiveOwnerId || 'test',
      fullName: 'Test Birthday Alarm',
      nickname: '',
      dateOfBirth: '2000-01-01',
      birthMonth: new Date().getMonth() + 1,
      birthDay: new Date().getDate(),
      birthYear: 2000,
      mobileNumber: '',
      relationship: 'Friend',
      notes: '',
      reminderTime: preferences.defaultReminderTime || '09:00',
      reminderSchedules: ['on_birthday'],
      customReminderDateTime: '',
      hasLocalPhoto: false,
      ringtoneId: '',
      ringtoneName: 'Default Celebration Chime',
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
    await showBrowserNotification(
      `Birthday Reminder Test: ${sampleProfile.fullName}`,
      'If you see this and hear the chime, your browser alarms are working!'
    );
    handleTriggerAlert({
      dedupKey: `preview_${Date.now()}`,
      birthday: sampleProfile,
      scheduleType: 'on_birthday',
      triggerLabel: `Alarm & Notification Test`,
      triggeredAt: Date.now(),
    });
  };

  return (
    <>
      <AnimatePresence>
        {showSplash && (
          <SplashScreen
            logoSrc={branding.logoDataUrl || undefined}
            developerName={aboutContent.creatorName}
            onComplete={handleSplashDone}
          />
        )}
      </AnimatePresence>

      {!showSplash && <AndroidPermissionGate />}

      {!isOnline ? (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 p-6">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center shadow-sm space-y-4">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center">
              <WifiOff className="w-7 h-7" />
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight">
              Internet Connection Required
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Birthday Reminder works online only. Connect to Wi-Fi or mobile data to access your account—your due birthday reminders will trigger automatically as soon as you reconnect.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full rounded-xl bg-gradient-to-r from-violet-700 to-pink-600 hover:from-violet-800 hover:to-pink-700 text-white font-semibold text-sm py-3 px-4 min-h-[46px]"
            >
              Retry Connection
            </button>
          </div>
        </div>
      ) : !authReady ? (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
          <div className="w-8 h-8 rounded-full border-2 border-violet-600 border-t-transparent animate-spin" />
        </div>
      ) : !effectiveOwnerId ? (
        <>
          {!showSplash && <AutoInstallBanner logoSrc={branding.logoDataUrl || undefined} />}
          <AuthScreen
            logoSrc={branding.logoDataUrl || undefined}
            heroBannerSrc={branding.heroBannerDataUrl || undefined}
            developerName={aboutContent.creatorName}
            theme={preferences.theme}
            onToggleTheme={handleToggleTheme}
          />
        </>
      ) : (
        <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-20 md:pb-0">
          {!showSplash && <AutoInstallBanner logoSrc={branding.logoDataUrl || undefined} />}
          {/* Desktop / Mobile Top Bar (Strict 3-zone contract) */}
          <header className="sticky top-0 z-30 backdrop-blur-md bg-white/85 dark:bg-slate-950/85 border-b border-slate-200/80 dark:border-slate-800/80 pt-safe">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-8">
              {/* Zone 1: Brand Title */}
              <button
                type="button"
                onClick={() => setActiveTab('dashboard')}
                className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
              >
                <img
                  src={branding.logoDataUrl || DEFAULT_APP_LOGO}
                  alt="Birthday Reminder"
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-xl object-cover"
                />
                <span className="font-display text-lg font-bold tracking-tight">
                  Birthday Reminder
                </span>
              </button>

              {/* Zone 2: Desktop Navigation Links */}
              <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
                {(
                  [
                    { id: 'dashboard', label: 'Dashboard' },
                    { id: 'calendar', label: 'Calendar' },
                    { id: 'ringtones', label: 'Ringtones' },
                    { id: 'settings', label: 'Settings' },
                    { id: 'about', label: 'About' },
                    ...(isAdminVerified ? [{ id: 'admin', label: 'Admin' }] : []),
                  ] as { id: ActiveTab; label: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                      activeTab === item.id
                        ? 'text-violet-700 dark:text-violet-300 border-violet-700 dark:border-violet-400 font-semibold'
                        : 'text-slate-600 dark:text-slate-400 border-transparent hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </nav>

              {/* Zone 3: Single Primary Action */}
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setEditingProfile(null);
                    setShowFormModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-700 to-pink-600 hover:from-violet-800 hover:to-pink-700 text-white px-3.5 py-2 text-xs font-semibold shadow-sm min-h-[40px] whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Birthday</span>
                </button>
              </div>
            </div>
          </header>

          {/* Main Workspace */}
          <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
            {notifPermission === 'default' && !notifPromptDismissed && (
              <div className="mb-5 rounded-2xl bg-gradient-to-r from-violet-700 to-pink-600 text-white p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                    <Bell className="w-4 h-4" />
                  </div>
                  <div className="text-xs">
                    <p className="font-semibold">Allow Birthday Reminder Notifications</p>
                    <p className="text-white/85">
                      Tap Allow so the browser can alert you on birthdays and scheduled reminders.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      if (typeof window === 'undefined' || !('Notification' in window)) return;
                      try {
                        const res = await Notification.requestPermission();
                        setNotifPermission(res);
                      } catch {
                        setNotifPromptDismissed(true);
                      }
                    }}
                    className="px-4 py-2 rounded-xl bg-white text-violet-800 font-semibold text-xs min-h-[38px]"
                  >
                    Allow
                  </button>
                  <button
                    type="button"
                    onClick={() => setNotifPromptDismissed(true)}
                    className="px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white font-medium text-xs min-h-[38px]"
                  >
                    Later
                  </button>
                </div>
              </div>
            )}

            {firebaseUser?.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL &&
              isEmailVerified &&
              verificationMsg && (
                <div className="mb-5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 p-4 flex items-center justify-between gap-3 text-xs text-emerald-800 dark:text-emerald-200">
                  <p className="font-medium">{verificationMsg}</p>
                  <button
                    type="button"
                    onClick={() => setVerificationMsg(null)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-900/60 font-semibold shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              )}

            {firebaseUser?.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL &&
              !isEmailVerified && (() => {
                const providerSummary = getAuthProviderSummary(firebaseUser);
                const currentHost =
                  typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
                const isHostAuthorized =
                  !currentHost ||
                  (AUTHORIZED_APP_DOMAINS as readonly string[]).includes(currentHost) ||
                  currentHost.endsWith('.firebaseapp.com') ||
                  currentHost.endsWith('.web.app');

                return (
                  <div className="mb-5 rounded-2xl bg-violet-50 dark:bg-violet-950/50 border border-violet-200 dark:border-violet-800 p-4 space-y-3 text-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-sm text-violet-900 dark:text-violet-100">
                          Verify {BOOTSTRAP_ADMIN_EMAIL} to unlock the Admin Console
                        </p>
                        <p className="mt-1 text-violet-700 dark:text-violet-300">
                          {providerSummary.isGoogleProvider
                            ? 'Your account uses Google Sign-In. Tap Refresh Status (or Verify with Google) to sync your verified Gmail status.'
                            : `Tap Resend Verification Email, open the verification email in ${BOOTSTRAP_ADMIN_EMAIL} (check Inbox, Spam, or Promotions), click the link, and tap Refresh Status — or tap Verify with Google.`}
                        </p>
                        <p className="mt-1 font-mono-num text-[11px] text-violet-600/80 dark:text-violet-400/80">
                          Provider: {providerSummary.primaryProviderLabel} · emailVerified:{' '}
                          {firebaseUser.emailVerified ? 'true' : 'false'} · UID: {firebaseUser.uid}
                        </p>
                        {!isHostAuthorized && currentHost && (
                          <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
                            Notice: "{currentHost}" is not in Firebase Console Authorized domains (Google Sign-In requires an authorized domain; verification emails use booming-clover-vlhpf.firebaseapp.com).
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={verifyingGoogle}
                          onClick={async () => {
                            setVerificationError(null);
                            setVerificationMsg(null);
                            setPopupBlockedInFrame(false);
                            setVerifyingGoogle(true);
                            const hintProvider = new GoogleAuthProvider();
                            hintProvider.setCustomParameters({
                              prompt: 'select_account',
                              login_hint: BOOTSTRAP_ADMIN_EMAIL,
                            });
                            try {
                              const cred = await signInWithPopup(
                                auth,
                                hintProvider,
                                popupRedirectResolver
                              );
                              const refreshed = await refreshFirebaseUserStatus(cred.user);
                              const signedEmail = (cred.user.email || '').toLowerCase();
                              if (signedEmail !== BOOTSTRAP_ADMIN_EMAIL) {
                                setVerificationError(
                                  `Signed in with ${cred.user.email || 'another account'} instead of ${BOOTSTRAP_ADMIN_EMAIL}. Please choose ${BOOTSTRAP_ADMIN_EMAIL} in Google Sign-In.`
                                );
                              } else if (refreshed.emailVerified) {
                                setIsEmailVerified(true);
                                setIsAdminVerified(true);
                                setVerificationMsg('Verified via Google! Admin Console is now unlocked.');
                              } else {
                                setVerificationError(
                                  `Google account signed in (provider: ${refreshed.providerSummary.primaryProviderLabel}), but Firebase emailVerified is still false. Tap Refresh Status or check Firebase Console -> Authentication -> Settings -> User account management.`
                                );
                              }
                            } catch (err) {
                              const exact = formatExactFirebaseError(err);
                              const inIframe =
                                typeof window !== 'undefined' && window.self !== window.top;
                              if (
                                exact.code === 'auth/popup-blocked' ||
                                exact.code === 'auth/operation-not-supported-in-this-environment'
                              ) {
                                if (!inIframe) {
                                  try {
                                    await signInWithRedirect(
                                      auth,
                                      hintProvider,
                                      popupRedirectResolver
                                    );
                                    return;
                                  } catch (redirectErr) {
                                    const redirectExact = formatExactFirebaseError(redirectErr);
                                    setVerificationError(
                                      `${mapFirebaseAuthError(redirectErr)} (${redirectExact.formatted})`
                                    );
                                  }
                                } else {
                                  setPopupBlockedInFrame(true);
                                  setVerificationError(
                                    `The preview window blocked the Google popup (${exact.formatted}). Open the app directly in Chrome/Safari using the button below, then tap "Verify with Google".`
                                  );
                                }
                              } else if (exact.code === 'auth/unauthorized-domain') {
                                setVerificationError(
                                  `Domain "${window.location.hostname}" is not authorized in Firebase Console -> Authentication -> Settings -> Authorized domains (${exact.formatted}).`
                                );
                              } else {
                                setVerificationError(
                                  `${mapFirebaseAuthError(err)} (${exact.formatted})`
                                );
                              }
                            } finally {
                              setVerifyingGoogle(false);
                            }
                          }}
                          className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-violet-700 to-pink-600 text-white font-semibold min-h-[38px] disabled:opacity-60"
                        >
                          {verifyingGoogle ? 'Opening Google...' : 'Verify with Google'}
                        </button>

                        <button
                          type="button"
                          disabled={resendingEmail}
                          onClick={async () => {
                            setVerificationError(null);
                            setVerificationMsg(null);
                            setResendingEmail(true);
                            try {
                              const res = await sendVerificationEmailForUser(firebaseUser, auth);
                              if (res.status === 'already-verified') {
                                setIsEmailVerified(true);
                                setIsAdminVerified(true);
                                setVerificationMsg(res.message);
                              } else if (res.status === 'sent') {
                                setVerificationMsg(res.message);
                              } else {
                                setVerificationError(res.message);
                              }
                            } catch (err) {
                              const exact = formatExactFirebaseError(err);
                              setVerificationError(`Firebase error (${exact.formatted}).`);
                            } finally {
                              setResendingEmail(false);
                            }
                          }}
                          className="px-3.5 py-2 rounded-xl border border-violet-300 dark:border-violet-700 font-semibold text-violet-800 dark:text-violet-200 min-h-[38px] disabled:opacity-60"
                        >
                          {resendingEmail ? 'Sending Verification Email...' : 'Resend Verification Email'}
                        </button>

                        <button
                          type="button"
                          disabled={checkingStatus}
                          onClick={async () => {
                            setVerificationError(null);
                            setVerificationMsg(null);
                            setCheckingStatus(true);
                            try {
                              const refreshed = await refreshFirebaseUserStatus(firebaseUser);
                              if (!refreshed.reloaded && refreshed.error) {
                                setVerificationError(
                                  `Unable to reload Firebase user (${refreshed.error.formatted}).`
                                );
                                return;
                              }
                              setIsEmailVerified(refreshed.emailVerified);
                              if (refreshed.emailVerified) {
                                setIsAdminVerified(true);
                                setVerificationMsg('Email verified! Admin Console unlocked.');
                              } else {
                                setVerificationError(
                                  `Email is still unverified on Firebase (provider: ${refreshed.providerSummary.primaryProviderLabel}, emailVerified: false). Click the verification link in ${BOOTSTRAP_ADMIN_EMAIL} first, or tap "Verify with Google".`
                                );
                              }
                            } catch (err) {
                              const exact = formatExactFirebaseError(err);
                              setVerificationError(`Firebase error (${exact.formatted}).`);
                            } finally {
                              setCheckingStatus(false);
                            }
                          }}
                          className="px-3.5 py-2 rounded-xl bg-violet-700 text-white font-semibold min-h-[38px] disabled:opacity-60"
                        >
                          {checkingStatus ? 'Checking...' : 'Refresh Status'}
                        </button>
                      </div>
                    </div>

                    {verificationMsg && (
                      <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 p-3 text-emerald-800 dark:text-emerald-200">
                        {verificationMsg}
                      </div>
                    )}

                    {verificationError && (
                      <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 p-3 text-rose-700 dark:text-rose-200 space-y-2">
                        <p>{verificationError}</p>
                        {popupBlockedInFrame && typeof window !== 'undefined' && (
                          <a
                            href={window.location.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 text-white px-3 py-1.5 font-semibold"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Open App in Full Browser Tab
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

            {reconnectingNote && (
              <div className="mb-5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 p-3.5 text-xs font-medium text-emerald-800 dark:text-emerald-200">
                {reconnectingNote}
              </div>
            )}

            {syncError && (
              <div className="mb-5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 p-4 text-xs text-amber-800 dark:text-amber-200">
                Sync error: {syncError}
              </div>
            )}

            {loadingBirthdays && birthdays.length === 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-24 rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 animate-pulse"
                  />
                ))}
              </div>
            ) : activeTab === 'dashboard' ? (
              <DashboardView
                birthdays={birthdays}
                photoVersion={photoVersion}
                playingKey={playingKey}
                heroBannerSrc={branding.heroBannerDataUrl || undefined}
                onToggleRingtone={handleToggleRingtone}
                onSelectProfile={setViewingProfile}
                onAddBirthday={() => {
                  setEditingProfile(null);
                  setShowFormModal(true);
                }}
                onOpenCalendar={() => setActiveTab('calendar')}
              />
            ) : activeTab === 'calendar' ? (
              <CalendarView
                birthdays={birthdays}
                photoVersion={photoVersion}
                playingKey={playingKey}
                onToggleRingtone={handleToggleRingtone}
                onSelectProfile={setViewingProfile}
                onAddBirthday={() => {
                  setEditingProfile(null);
                  setShowFormModal(true);
                }}
              />
            ) : activeTab === 'ringtones' ? (
              <RingtonesView
                birthdays={birthdays}
                photoVersion={photoVersion}
                playingKey={playingKey}
                onToggleRingtone={handleToggleRingtone}
                onUpdateProfile={(updated) => handleSaveProfile(updated, false)}
              />
            ) : activeTab === 'about' ? (
              <AboutView
                about={aboutContent}
                isAdmin={isAdminVerified}
                onEditInAdmin={() => {
                  setAdminInitialSection('about');
                  setActiveTab('admin');
                }}
              />
            ) : activeTab === 'admin' && isAdminVerified && firebaseUser ? (
              <AdminPanelView
                currentUid={firebaseUser.uid}
                currentEmail={firebaseUser.email || BOOTSTRAP_ADMIN_EMAIL}
                branding={branding}
                about={aboutContent}
                initialSection={adminInitialSection}
              />
            ) : (
              <SettingsView
                preferences={preferences}
                birthdays={birthdays}
                onUpdatePreferences={handleUpdatePreferences}
                onRestoreBackup={handleRestoreBackup}
                onLogout={handleLogout}
                onTestAlarm={() => {
                  void handleTestAlarm();
                }}
              />
            )}
          </main>

          {/* Persistent Developer Footer */}
          <footer className="py-6 text-center text-xs text-slate-500 dark:text-slate-400 border-t border-slate-200/60 dark:border-slate-800/60">
            <button
              type="button"
              onClick={() => setActiveTab('about')}
              className="hover:text-violet-700 dark:hover:text-violet-300 transition-colors"
            >
              Developed by {aboutContent.creatorName || 'Ali Akbar'}
            </button>
          </footer>

          {/* Mobile Thumb-Zone Bottom Tab Bar */}
          <nav
            aria-label="Mobile navigation"
            className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe"
          >
            <div className={`grid ${isAdminVerified ? 'grid-cols-6' : 'grid-cols-5'} items-center h-16`}>
              <button
                type="button"
                onClick={() => setActiveTab('dashboard')}
                className={`flex flex-col items-center justify-center min-h-[44px] px-0.5 ${
                  activeTab === 'dashboard'
                    ? 'text-violet-700 dark:text-violet-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <LayoutDashboard className="w-5 h-5" />
                <span className="text-[10px] font-medium mt-1 truncate max-w-full">Home</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('calendar')}
                className={`flex flex-col items-center justify-center min-h-[44px] px-0.5 ${
                  activeTab === 'calendar'
                    ? 'text-violet-700 dark:text-violet-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <CalendarIcon className="w-5 h-5" />
                <span className="text-[10px] font-medium mt-1 truncate max-w-full">Calendar</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('ringtones')}
                className={`flex flex-col items-center justify-center min-h-[44px] px-0.5 ${
                  activeTab === 'ringtones'
                    ? 'text-violet-700 dark:text-violet-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Music className="w-5 h-5" />
                <span className="text-[10px] font-medium mt-1 truncate max-w-full">Ringtones</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className={`flex flex-col items-center justify-center min-h-[44px] px-0.5 ${
                  activeTab === 'settings'
                    ? 'text-violet-700 dark:text-violet-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <SettingsIcon className="w-5 h-5" />
                <span className="text-[10px] font-medium mt-1 truncate max-w-full">Settings</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('about')}
                className={`flex flex-col items-center justify-center min-h-[44px] px-0.5 ${
                  activeTab === 'about'
                    ? 'text-violet-700 dark:text-violet-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Info className="w-5 h-5" />
                <span className="text-[10px] font-medium mt-1 truncate max-w-full">About</span>
              </button>

              {isAdminVerified && (
                <button
                  type="button"
                  onClick={() => {
                    setAdminInitialSection('activity');
                    setActiveTab('admin');
                  }}
                  className={`flex flex-col items-center justify-center min-h-[44px] px-0.5 ${
                    activeTab === 'admin'
                      ? 'text-violet-700 dark:text-violet-300'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <ShieldCheck className="w-5 h-5" />
                  <span className="text-[10px] font-medium mt-1 truncate max-w-full">Admin</span>
                </button>
              )}
            </div>
          </nav>

        </div>
      )}

      {/* Modals */}
      {showFormModal && effectiveOwnerId && (
        <BirthdayFormModal
          ownerId={effectiveOwnerId}
          initialProfile={editingProfile}
          defaultReminderTime={preferences.defaultReminderTime}
          defaultReminderOffsets={preferences.defaultReminderOffsets}
          onClose={() => {
            setShowFormModal(false);
            setEditingProfile(null);
          }}
          onSave={handleSaveProfile}
        />
      )}

      {viewingProfile && (
        <ProfileDetailModal
          profile={
            birthdays.find((b) => b.id === viewingProfile.id) || viewingProfile
          }
          photoVersion={photoVersion}
          isPlaying={playingKey === viewingProfile.id}
          onToggleRingtone={handleToggleRingtone}
          onEdit={(p) => {
            setEditingProfile(p);
            setShowFormModal(true);
          }}
          onDelete={handleDeleteProfile}
          onClose={() => setViewingProfile(null)}
        />
      )}

      {!showSplash && isOnline && !activeAlert && (
        <FloatingWhatsAppButton
          phone={aboutContent.phone}
          creatorName={aboutContent.creatorName}
          isAdmin={isAdminVerified}
          onConfigureNumber={() => {
            setAdminInitialSection('about');
            setActiveTab('admin');
          }}
        />
      )}

      {activeAlert && (
        <ActiveAlarmOverlay
          alert={activeAlert}
          photoVersion={photoVersion}
          audioBlocked={audioBlocked}
          onPlayAudioManually={handlePlayAudioManually}
          onStop={handleStopAlarm}
          onSnooze={handleSnoozeAlarm}
        />
      )}
    </>
  );
}
