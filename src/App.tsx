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
  savePreferencesLocally,
  subscribeToBirthdays,
  updateUserPreferencesInCloud,
} from './lib/birthdayRepository';
import { getLocalBirthdaysForOwner } from './lib/indexedDbMedia';
import {
  DEFAULT_APP_LOGO,
  loadCachedBranding,
  subscribeToAppBranding,
  type AppBranding,
} from './lib/brandingService';
import { ringtonePlayer } from './lib/ringtonePlayer';
import { checkDueReminders } from './lib/reminderEngine';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { SplashScreen } from './components/SplashScreen';
import { AuthScreen, mapFirebaseAuthError } from './components/AuthScreen';
import { DashboardView } from './components/DashboardView';
import { CalendarView } from './components/CalendarView';
import { RingtonesView } from './components/RingtonesView';
import { SettingsView } from './components/SettingsView';
import { BirthdayFormModal } from './components/BirthdayFormModal';
import { ProfileDetailModal } from './components/ProfileDetailModal';
import { ActiveAlarmOverlay } from './components/ActiveAlarmOverlay';
import { PWAInstallButton } from './components/PWAInstallButton';
import { AdminPanelView } from './components/AdminPanelView';

type ActiveTab = 'dashboard' | 'calendar' | 'ringtones' | 'settings' | 'admin';

const BOOTSTRAP_ADMIN_EMAIL = 'imshaka91@gmail.com';
const LOCAL_MODE_KEY = 'birthday_reminder_local_mode_v1';
const SPLASH_SESSION_KEY = 'birthday_reminder_intro_shown_v1';

export default function App() {
  const isOnline = useOnlineStatus();

  const [showSplash, setShowSplash] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(SPLASH_SESSION_KEY) !== '1';
    } catch {
      return true;
    }
  });

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [localOnlyMode, setLocalOnlyMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(LOCAL_MODE_KEY) === '1';
    } catch {
      return false;
    }
  });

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

  const effectiveOwnerId = firebaseUser
    ? firebaseUser.uid
    : localOnlyMode
    ? 'local-device'
    : null;

  // Automatically request Notification permission when entering the main app screen
  useEffect(() => {
    if (showSplash || !effectiveOwnerId) return;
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
  }, [showSplash, effectiveOwnerId]);

  // Load user preferences & subscribe to birthdays
  useEffect(() => {
    if (!authReady || !effectiveOwnerId) {
      setBirthdays([]);
      setLoadingBirthdays(false);
      return;
    }

    setLoadingBirthdays(true);
    setSyncError(null);

    if (effectiveOwnerId === 'local-device') {
      setPreferences(loadPreferencesLocally('local-device', 'Local User', ''));
    } else if (firebaseUser) {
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

    // Load local IndexedDB mirror immediately for zero-latency offline startup
    void getLocalBirthdaysForOwner(effectiveOwnerId).then((cached) => {
      if (cached.length > 0) {
        setBirthdays(cached);
        setLoadingBirthdays(false);
      }
    });

    const unsub = subscribeToBirthdays(
      effectiveOwnerId,
      (items) => {
        setBirthdays(items);
        setLoadingBirthdays(false);
      },
      (err) => {
        setSyncError(err.message);
        setLoadingBirthdays(false);
      }
    );

    return unsub;
  }, [authReady, effectiveOwnerId, firebaseUser]);

  const handleTriggerAlert = useCallback(
    (alert: ActiveReminderAlert) => {
      setActiveAlert(alert);
      if (preferences.soundEnabled) {
        void ringtonePlayer.playForPerson(
          alert.birthday.id,
          alert.birthday.ringtoneId,
          true
        );
      }
    },
    [preferences.soundEnabled]
  );

  // Smart reminder engine loop
  useEffect(() => {
    if (!effectiveOwnerId || birthdays.length === 0) return;

    const runCheck = () => {
      if (activeAlert) return;
      void checkDueReminders(birthdays, handleTriggerAlert);
    };

    runCheck();
    const intervalId = window.setInterval(runCheck, 20000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') runCheck();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [effectiveOwnerId, birthdays, activeAlert, handleTriggerAlert]);

  const handleSplashDone = useCallback(() => {
    try {
      sessionStorage.setItem(SPLASH_SESSION_KEY, '1');
    } catch {
      // ignore
    }
    setShowSplash(false);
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
    await saveBirthdayProfile(profile, isNew);
    setPhotoVersion((v) => v + 1);

    // Refresh local list immediately for local-device mode or instant UI feedback
    if (profile.ownerId === 'local-device') {
      const updated = await getLocalBirthdaysForOwner('local-device');
      setBirthdays(updated);
    }
  };

  const handleDeleteProfile = async (profile: BirthdayProfile) => {
    ringtonePlayer.stop();
    await deleteBirthdayProfile(profile);
    if (profile.ownerId === 'local-device') {
      const updated = await getLocalBirthdaysForOwner('local-device');
      setBirthdays(updated);
    }
  };

  const handleRestoreBackup = async (
    restoredBirthdays: BirthdayProfile[],
    restoredSettings: Partial<UserPreferences> | null
  ) => {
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
    if (effectiveOwnerId === 'local-device') {
      const updated = await getLocalBirthdaysForOwner('local-device');
      setBirthdays(updated);
    }
  };

  const handleLogout = async () => {
    ringtonePlayer.stop();
    if (localOnlyMode && !firebaseUser) {
      try {
        localStorage.removeItem(LOCAL_MODE_KEY);
      } catch {
        // ignore
      }
      setLocalOnlyMode(false);
      return;
    }
    await signOut(auth);
  };

  const handleStopAlarm = () => {
    ringtonePlayer.stop();
    setActiveAlert(null);
  };

  const handleSnoozeAlarm = () => {
    const snoozed = activeAlert;
    ringtonePlayer.stop();
    setActiveAlert(null);
    if (!snoozed) return;
    if (snoozeTimerRef.current) window.clearTimeout(snoozeTimerRef.current);
    snoozeTimerRef.current = window.setTimeout(() => {
      handleTriggerAlert({
        ...snoozed,
        triggerLabel: `Snoozed Reminder · ${snoozed.birthday.fullName}`,
        triggeredAt: Date.now(),
      });
    }, 10 * 60 * 1000);
  };

  const handleEnableLocalMode = () => {
    try {
      localStorage.setItem(LOCAL_MODE_KEY, '1');
    } catch {
      // ignore
    }
    setLocalOnlyMode(true);
    savePreferencesLocally(loadPreferencesLocally('local-device', 'Local User', ''));
  };

  return (
    <>
      <AnimatePresence>
        {showSplash && (
          <SplashScreen
            logoSrc={branding.logoDataUrl || undefined}
            onComplete={handleSplashDone}
          />
        )}
      </AnimatePresence>

      {!authReady ? (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
          <div className="w-8 h-8 rounded-full border-2 border-violet-600 border-t-transparent animate-spin" />
        </div>
      ) : !effectiveOwnerId ? (
        <AuthScreen
          logoSrc={branding.logoDataUrl || undefined}
          heroBannerSrc={branding.heroBannerDataUrl || undefined}
          onUseOfflineLocalMode={handleEnableLocalMode}
          theme={preferences.theme}
          onToggleTheme={handleToggleTheme}
        />
      ) : (
        <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-20 md:pb-0">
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

              {/* Zone 3: Single Primary Action (+ compact install trigger on mobile/desktop if needed) */}
              <div className="flex items-center gap-2 shrink-0">
                <div className="md:hidden">
                  <PWAInstallButton variant="header" />
                </div>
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

            {syncError && (
              <div className="mb-5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 p-4 text-xs text-amber-800 dark:text-amber-200">
                Sync notice: Showing locally cached offline data ({syncError}).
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
            ) : activeTab === 'admin' && isAdminVerified && firebaseUser ? (
              <AdminPanelView
                currentUid={firebaseUser.uid}
                currentEmail={firebaseUser.email || BOOTSTRAP_ADMIN_EMAIL}
                branding={branding}
              />
            ) : (
              <SettingsView
                preferences={preferences}
                birthdays={birthdays}
                isLocalOnlyMode={localOnlyMode && !firebaseUser}
                onUpdatePreferences={handleUpdatePreferences}
                onRestoreBackup={handleRestoreBackup}
                onLogout={handleLogout}
                onTestAlarm={() => {
                  if (birthdays[0]) {
                    handleTriggerAlert({
                      dedupKey: `preview_${Date.now()}`,
                      birthday: birthdays[0],
                      scheduleType: 'on_birthday',
                      triggerLabel: `Alarm Preview for ${birthdays[0].fullName}`,
                      triggeredAt: Date.now(),
                    });
                  }
                }}
              />
            )}
          </main>

          {/* Persistent Developer Footer */}
          <footer className="py-6 text-center text-xs text-slate-500 dark:text-slate-400 border-t border-slate-200/60 dark:border-slate-800/60">
            Developed by Abdullah Cheema
          </footer>

          {/* Mobile Thumb-Zone Bottom Tab Bar */}
          <nav
            aria-label="Mobile navigation"
            className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe"
          >
            <div className={`grid ${isAdminVerified ? 'grid-cols-5' : 'grid-cols-4'} items-center h-16`}>
              <button
                type="button"
                onClick={() => setActiveTab('dashboard')}
                className={`flex flex-col items-center justify-center min-h-[44px] ${
                  activeTab === 'dashboard'
                    ? 'text-violet-700 dark:text-violet-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <LayoutDashboard className="w-5 h-5" />
                <span className="text-[11px] font-medium mt-1">Home</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('calendar')}
                className={`flex flex-col items-center justify-center min-h-[44px] ${
                  activeTab === 'calendar'
                    ? 'text-violet-700 dark:text-violet-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <CalendarIcon className="w-5 h-5" />
                <span className="text-[11px] font-medium mt-1">Calendar</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('ringtones')}
                className={`flex flex-col items-center justify-center min-h-[44px] ${
                  activeTab === 'ringtones'
                    ? 'text-violet-700 dark:text-violet-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Music className="w-5 h-5" />
                <span className="text-[11px] font-medium mt-1">Ringtones</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className={`flex flex-col items-center justify-center min-h-[44px] ${
                  activeTab === 'settings'
                    ? 'text-violet-700 dark:text-violet-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <SettingsIcon className="w-5 h-5" />
                <span className="text-[11px] font-medium mt-1">Settings</span>
              </button>

              {isAdminVerified && (
                <button
                  type="button"
                  onClick={() => setActiveTab('admin')}
                  className={`flex flex-col items-center justify-center min-h-[44px] ${
                    activeTab === 'admin'
                      ? 'text-violet-700 dark:text-violet-300'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <ShieldCheck className="w-5 h-5" />
                  <span className="text-[11px] font-medium mt-1">Admin</span>
                </button>
              )}
            </div>
          </nav>

          {/* Offline Mode Banner */}
          {!isOnline && (
            <div className="fixed bottom-20 md:bottom-4 left-4 z-40 inline-flex items-center gap-2 rounded-xl bg-amber-600 text-white px-3.5 py-2 text-xs font-semibold shadow-lg">
              <WifiOff className="w-3.5 h-3.5" />
              <span>Offline Mode — Local data & ringtones active</span>
            </div>
          )}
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

      {activeAlert && (
        <ActiveAlarmOverlay
          alert={activeAlert}
          photoVersion={photoVersion}
          onStop={handleStopAlarm}
          onSnooze={handleSnoozeAlarm}
        />
      )}
    </>
  );
}
