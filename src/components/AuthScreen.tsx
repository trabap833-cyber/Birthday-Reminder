import React, { useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  indexedDBLocalPersistence,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  updateProfile,
} from 'firebase/auth';
import {
  ArrowRight,
  BellRing,
  Calendar,
  HardDrive,
  Lock,
  Mail,
  Music,
  ShieldCheck,
  User,
} from 'lucide-react';
import { auth, googleProvider, popupRedirectResolver } from '../lib/firebase';
import {
  refreshFirebaseUserStatus,
  sendVerificationEmailForUser,
  setPendingVerificationNotice,
} from '../lib/authVerification';
import { isNativeAndroidRuntime } from '../lib/androidBridge';

interface AuthScreenProps {
  logoSrc?: string;
  heroBannerSrc?: string;
  developerName?: string;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

type AuthMode = 'login' | 'signup' | 'forgot';

const REMEMBERED_EMAIL_KEY = 'birthday_reminder_remembered_email_v1';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmailInput(rawEmail: unknown): { valid: boolean; email: string; error?: string } {
  const email = typeof rawEmail === 'string' ? rawEmail.trim() : '';
  if (!email) {
    return { valid: false, email: '', error: 'Please enter your email address.' };
  }
  if (!EMAIL_PATTERN.test(email)) {
    return { valid: false, email, error: 'Please enter a valid email address (for example, name@gmail.com).' };
  }
  return { valid: true, email };
}

export function validatePasswordInput(rawPassword: unknown): { valid: boolean; password: string; error?: string } {
  const password = typeof rawPassword === 'string' ? rawPassword : '';
  if (!password) {
    return { valid: false, password: '', error: 'Please enter your password.' };
  }
  if (password.length < 6) {
    return { valid: false, password, error: 'Password must be at least 6 characters long.' };
  }
  return { valid: true, password };
}

export function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/argument-error':
      return 'Sign-in could not start because of an authentication configuration issue. Please reload the page and try again.';
    case 'auth/invalid-email':
      return 'The email address format looks invalid. Please check it and try again.';
    case 'auth/missing-email':
      return 'Please enter your email address.';
    case 'auth/missing-password':
      return 'Please enter your password.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is currently disabled in Firebase Console. Enable Email/Password and Google under Firebase Console → Authentication → Sign-in method.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return 'Incorrect email or password. Please check your credentials or use Forgot Password.';
    case 'auth/user-not-found':
      return 'No account found with this email address. Switch to Create Account to register.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact support.';
    case 'auth/email-already-in-use':
      return 'An account already exists with this email. Sign in with your password or tap Continue with Google.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/too-many-requests':
      return 'Too many attempts right now. Please wait a few minutes or sign in using Google.';
    case 'auth/popup-closed-by-user':
      return 'Google Sign-In was cancelled before completion.';
    case 'auth/cancelled-popup-request':
      return 'Another Google Sign-In window is already open. Please close or finish it and try again.';
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser. Allow popups or open the app in a full browser tab.';
    case 'auth/unauthorized-domain': {
      const host =
        typeof window !== 'undefined' && window.location?.hostname
          ? window.location.hostname
          : 'localhost';
      return `Google Sign-In needs "${host}" added under Firebase Console → Authentication → Settings → Authorized domains. You can sign in right now using Email & Password.`;
    }
    case 'auth/network-request-failed':
      return 'Internet connection is required to sign in. Please check your Wi-Fi or mobile data and try again.';
    default:
      return 'Authentication could not be completed right now. Please check your details and try again.';
  }
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  logoSrc,
  heroBannerSrc,
  developerName,
  theme,
  onToggleTheme,
}) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState(() => {
    try {
      return localStorage.getItem(REMEMBERED_EMAIL_KEY) || '';
    } catch {
      return '';
    }
  });
  const [password, setPassword] = useState('');
  const [staySignedIn, setStaySignedIn] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [openInBrowserHint, setOpenInBrowserHint] = useState(false);

  const requestNotificationsOnAction = () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission === 'default') {
      try {
        void Notification.requestPermission().catch(() => {});
      } catch {
        // ignore environments restricting permission prompt
      }
    }
  };

  const applySessionPersistence = async () => {
    if (!staySignedIn) {
      try {
        await setPersistence(auth, browserSessionPersistence);
      } catch {
        // ignore if unsupported
      }
      return;
    }
    try {
      await setPersistence(auth, indexedDBLocalPersistence);
    } catch {
      try {
        await setPersistence(auth, browserLocalPersistence);
      } catch {
        // Fallback to initialized auth persistence
      }
    }
  };

  const rememberEmailLocally = (value: string) => {
    try {
      if (staySignedIn && value.trim()) {
        localStorage.setItem(REMEMBERED_EMAIL_KEY, value.trim());
      }
    } catch {
      // ignore
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setOpenInBrowserHint(false);

    const emailCheck = validateEmailInput(email);
    if (!emailCheck.valid) {
      setErrorMsg(emailCheck.error || 'Please enter a valid email address.');
      return;
    }

    if (mode !== 'forgot') {
      const passwordCheck = validatePasswordInput(password);
      if (!passwordCheck.valid) {
        setErrorMsg(passwordCheck.error || 'Please enter a valid password.');
        return;
      }
      if (mode === 'signup') {
        const cleanName = typeof fullName === 'string' ? fullName.trim() : '';
        if (!cleanName) {
          setErrorMsg('Please enter your full name.');
          return;
        }
      }
      requestNotificationsOnAction();
    }

    setLoading(true);
    try {
      await applySessionPersistence();
      if (mode === 'forgot') {
        await sendPasswordResetEmail(auth, emailCheck.email);
        setInfoMsg('Password reset link sent. Check your inbox and spam folder.');
        setMode('login');
      } else if (mode === 'signup') {
        const cleanName = fullName.trim().slice(0, 100);
        const cred = await createUserWithEmailAndPassword(auth, emailCheck.email, password);
        await updateProfile(cred.user, { displayName: cleanName });
        rememberEmailLocally(emailCheck.email);
        const verifyRes = await sendVerificationEmailForUser(cred.user, auth);
        setPendingVerificationNotice(verifyRes);
      } else {
        await signInWithEmailAndPassword(auth, emailCheck.email, password);
        rememberEmailLocally(emailCheck.email);
      }
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setOpenInBrowserHint(false);
    requestNotificationsOnAction();
    setLoading(true);
    try {
      await applySessionPersistence();
      const cred = await signInWithPopup(auth, googleProvider, popupRedirectResolver);
      await refreshFirebaseUserStatus(cred.user);
      if (cred.user?.email) rememberEmailLocally(cred.user.email);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const inIframe = typeof window !== 'undefined' && window.self !== window.top;
      const isNativeApk = isNativeAndroidRuntime();
      if (isNativeApk) {
        setErrorMsg(
          'Google Sign-In popup is restricted inside the Android app WebView. Please sign in with Email & Password above (if your Gmail only used Google before, tap "Forgot Password?" to set a password).'
        );
      } else if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        if (!inIframe) {
          try {
            await signInWithRedirect(auth, googleProvider, popupRedirectResolver);
            return;
          } catch (redirectErr) {
            setErrorMsg(mapFirebaseAuthError(redirectErr));
          }
        } else {
          setOpenInBrowserHint(true);
          setErrorMsg(
            'Your browser or preview frame blocked the Google Sign-In popup. Open the app directly in Chrome/Safari using the button below and try again.'
          );
        }
      } else {
        setErrorMsg(mapFirebaseAuthError(err));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Bar */}
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-8">
        <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
          <img
            src={logoSrc || '/pwa-192x192.png'}
            alt="Birthday Reminder"
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-xl object-cover"
          />
          <span className="font-display text-lg font-bold tracking-tight">
            Birthday Reminder
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          className="px-4 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors min-h-[44px] whitespace-nowrap shrink-0"
        >
          {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
        </button>
      </header>

      {/* Main 2-column responsive layout */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Showcase Column */}
        <section className="lg:col-span-7 flex flex-col justify-between rounded-3xl overflow-hidden bg-gradient-to-br from-violet-950 via-purple-900 to-fuchsia-900 text-white border border-purple-800/50">
          <div className="relative h-56 sm:h-72 overflow-hidden">
            <img
              src={heroBannerSrc || '/src/assets/images/birthday_hero_banner_1797151724300.jpg'}
              alt="Celebration banner"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-violet-950 via-violet-950/40 to-transparent" />
            <div className="absolute bottom-4 left-6 right-6">
              <p className="text-xs font-medium text-pink-200">
                Private · Online Cloud Sync · Smart Alarms
              </p>
              <h1 className="mt-1 font-display text-2xl sm:text-4xl font-bold leading-tight text-balance">
                Never miss a moment that matters.
              </h1>
            </div>
          </div>

          <div className="p-6 sm:p-8 grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                <Music className="w-5 h-5 text-pink-200" />
              </div>
              <div>
                <h2 className="text-sm font-semibold">Per-Person Ringtones</h2>
                <p className="mt-1 text-xs text-purple-100/80 leading-relaxed">
                  Assign a dedicated MP3, WAV, or M4A audio file to every person with instant preview.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                <BellRing className="w-5 h-5 text-violet-200" />
              </div>
              <div>
                <h2 className="text-sm font-semibold">Smart Schedules & Alarms</h2>
                <p className="mt-1 text-xs text-purple-100/80 leading-relaxed">
                  Remind on birthday, 1, 3, or 7 days before, or custom times, with leap-year accuracy.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                <HardDrive className="w-5 h-5 text-pink-200" />
              </div>
              <div>
                <h2 className="text-sm font-semibold">Live Online Sync</h2>
                <p className="mt-1 text-xs text-purple-100/80 leading-relaxed">
                  Requires an active internet connection. Reminders fire automatically whenever you reconnect.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                <Calendar className="w-5 h-5 text-violet-200" />
              </div>
              <div>
                <h2 className="text-sm font-semibold">Full ZIP Backup & Restore</h2>
                <p className="mt-1 text-xs text-purple-100/80 leading-relaxed">
                  Export and restore every birthday record, photo, and ringtone in a single ZIP archive.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Authentication Card Column */}
        <section className="lg:col-span-5 flex flex-col justify-center rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm">
          <div className="flex items-center gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-colors min-h-[40px] ${
                mode === 'login'
                  ? 'bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-colors min-h-[40px] ${
                mode === 'signup'
                  ? 'bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Create Account
            </button>
          </div>

          <h2 className="text-xl font-bold tracking-tight">
            {mode === 'login'
              ? 'Welcome back'
              : mode === 'signup'
              ? 'Create your private vault'
              : 'Reset your password'}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {mode === 'forgot'
              ? 'Enter your email and we will send a password recovery link.'
              : 'Your birthday records stay private to your account.'}
          </p>

          {errorMsg && (
            <div className="mt-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 p-3.5 text-xs text-rose-700 dark:text-rose-300 leading-relaxed space-y-2">
              <p>{errorMsg}</p>
              {openInBrowserHint && typeof window !== 'undefined' && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 text-white px-3 py-1.5 font-semibold"
                >
                  Open App in Browser Tab
                </a>
              )}
            </div>
          )}

          {infoMsg && (
            <div className="mt-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 p-3.5 text-xs text-emerald-700 dark:text-emerald-300 leading-relaxed">
              {infoMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ali Akbar"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 min-h-[44px]"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 min-h-[44px]"
                />
              </div>
            </div>

            {mode !== 'forgot' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('forgot');
                        setErrorMsg(null);
                      }}
                      className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline"
                    >
                      Forgot Password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 min-h-[44px]"
                  />
                </div>
              </div>
            )}

            {mode !== 'forgot' && (
              <label className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={staySignedIn}
                  onChange={(e) => setStaySignedIn(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-violet-700 focus:ring-violet-500"
                />
                <span>Save login on this device after first sign-in</span>
              </label>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-gradient-to-r from-violet-700 via-purple-700 to-pink-600 hover:from-violet-800 hover:to-pink-700 text-white font-semibold text-sm py-3 px-4 flex items-center justify-center gap-2 transition-all shadow-sm disabled:opacity-60 min-h-[46px]"
            >
              <span>
                {loading
                  ? 'Please wait...'
                  : mode === 'login'
                  ? 'Sign In'
                  : mode === 'signup'
                  ? 'Create Account'
                  : 'Send Reset Link'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>

            {mode === 'forgot' && (
              <button
                type="button"
                onClick={() => setMode('login')}
                className="w-full text-center text-xs font-medium text-slate-600 dark:text-slate-400 hover:underline py-1"
              >
                Back to Sign In
              </button>
            )}
          </form>

          <div className="relative my-5">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200 dark:border-slate-800" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-white dark:bg-slate-900 px-3 text-slate-400">
                or continue with
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={handleGoogleSignIn}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/70 text-slate-800 dark:text-slate-100 font-medium text-sm py-2.5 px-4 flex items-center justify-center gap-2.5 transition-colors min-h-[46px]"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            Continue with Google
          </button>

          <div className="mt-4 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
            <span>
              Your birthday records sync securely online to your private account.
            </span>
          </div>
        </section>
      </main>

      <footer className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
        Developed by {developerName?.trim() || 'Ali Akbar'}
      </footer>
    </div>
  );
};
