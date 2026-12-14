import {
  applyActionCode,
  checkActionCode,
  sendEmailVerification,
  type ActionCodeSettings,
  type Auth,
  type User,
} from 'firebase/auth';
import { FIREBASE_WEB_API_KEY } from './firebase';

export const AUTHORIZED_APP_DOMAINS = [
  'booming-clover-vlhpf.firebaseapp.com',
  'booming-clover-vlhpf.web.app',
  'ais-dev-xd6n46abzuzao64eupa445-423568801579.asia-northeast1.run.app',
  'ais-pre-xd6n46abzuzao64eupa445-423568801579.asia-northeast1.run.app',
  'ais-mob-xd6n46abzuzao64eupa445-423568801579.asia-northeast1.run.app',
] as const;

const PENDING_VERIFICATION_NOTICE_KEY = 'birthday_reminder_pending_verify_notice_v1';

export interface AuthProviderSummary {
  providers: string[];
  isGoogleProvider: boolean;
  isPasswordProvider: boolean;
  primaryProviderLabel: string;
  emailVerified: boolean;
}

export interface FormattedFirebaseError {
  code: string;
  message: string;
  formatted: string;
}

export interface VerificationEmailResult {
  status: 'already-verified' | 'sent' | 'error';
  emailVerified: boolean;
  providerSummary: AuthProviderSummary;
  targetEmail: string;
  continueUrlUsed?: string;
  message: string;
  error?: FormattedFirebaseError;
}

export interface RefreshUserResult {
  emailVerified: boolean;
  providerSummary: AuthProviderSummary;
  reloaded: boolean;
  error?: FormattedFirebaseError;
}

export function formatExactFirebaseError(err: unknown): FormattedFirebaseError {
  const rawCode = (err as { code?: unknown })?.code;
  const rawMessage = (err as { message?: unknown })?.message;
  const code = typeof rawCode === 'string' && rawCode.trim() ? rawCode.trim() : 'unknown';
  const message =
    typeof rawMessage === 'string' && rawMessage.trim()
      ? rawMessage.trim()
      : err instanceof Error
      ? err.message
      : String(err || 'Unknown Firebase error');
  const formatted =
    code !== 'unknown' && !message.includes(code)
      ? `${code}: ${message}`
      : message;
  return { code, message, formatted };
}

export function getAuthProviderSummary(user: User | null): AuthProviderSummary {
  const providers = Array.isArray(user?.providerData)
    ? user.providerData
        .map((p) => p?.providerId)
        .filter((id): id is string => typeof id === 'string' && id.length > 0)
    : [];

  const isGoogleProvider = providers.includes('google.com');
  const isPasswordProvider = providers.includes('password');

  let primaryProviderLabel = 'Unknown';
  if (isGoogleProvider && isPasswordProvider) {
    primaryProviderLabel = 'Google + Email/Password';
  } else if (isGoogleProvider) {
    primaryProviderLabel = 'Google';
  } else if (isPasswordProvider) {
    primaryProviderLabel = 'Email/Password';
  } else if (providers.length > 0) {
    primaryProviderLabel = providers.join(', ');
  }

  return {
    providers,
    isGoogleProvider,
    isPasswordProvider,
    primaryProviderLabel,
    emailVerified: Boolean(user?.emailVerified),
  };
}

export function isAuthorizedOriginForContinueUrl(origin?: string, hostname?: string): boolean {
  if (!origin || !hostname) return false;
  if (!origin.startsWith('https://')) return false;
  const lowerHost = hostname.toLowerCase();
  return (
    (AUTHORIZED_APP_DOMAINS as readonly string[]).includes(lowerHost) ||
    lowerHost.endsWith('.firebaseapp.com') ||
    lowerHost.endsWith('.web.app')
  );
}

export function buildVerificationActionCodeSettings(): ActionCodeSettings | undefined {
  if (typeof window === 'undefined') return undefined;
  const { origin, hostname } = window.location;
  if (!isAuthorizedOriginForContinueUrl(origin, hostname)) {
    return undefined;
  }
  return {
    url: `${origin}/`,
    handleCodeInApp: false,
  };
}

export async function refreshFirebaseUserStatus(user: User): Promise<RefreshUserResult> {
  try {
    await user.reload();
    if (user.emailVerified) {
      await user.getIdToken(true);
    }
    const providerSummary = getAuthProviderSummary(user);
    return {
      emailVerified: Boolean(user.emailVerified),
      providerSummary,
      reloaded: true,
    };
  } catch (err) {
    const providerSummary = getAuthProviderSummary(user);
    return {
      emailVerified: Boolean(user.emailVerified),
      providerSummary,
      reloaded: false,
      error: formatExactFirebaseError(err),
    };
  }
}

export function verifyFirebaseApiKeyForAuth(authInstance?: Auth | null): {
  valid: boolean;
  apiKey: string;
  error?: string;
} {
  const configuredKey = FIREBASE_WEB_API_KEY;
  const appKey =
    typeof authInstance?.app?.options?.apiKey === 'string'
      ? authInstance.app.options.apiKey.trim()
      : '';
  const authConfigKey =
    typeof authInstance?.config?.apiKey === 'string'
      ? authInstance.config.apiKey.trim()
      : '';

  const effectiveKey = authConfigKey || appKey || configuredKey;
  if (!effectiveKey) {
    return {
      valid: false,
      apiKey: '',
      error: 'Firebase Web API Key is missing or empty in firebase-applet-config.json.',
    };
  }
  if (authInstance && ((appKey && appKey !== configuredKey) || (authConfigKey && authConfigKey !== configuredKey))) {
    return {
      valid: false,
      apiKey: effectiveKey,
      error: 'Firebase Auth API Key does not match the project Web API Key in firebase-applet-config.json.',
    };
  }
  return { valid: true, apiKey: effectiveKey };
}

export async function sendVerificationEmailForUser(
  user: User,
  authInstance?: Auth | null
): Promise<VerificationEmailResult> {
  const targetEmail = user.email || '';

  const apiKeyCheck = verifyFirebaseApiKeyForAuth(authInstance);
  if (!apiKeyCheck.valid) {
    return {
      status: 'error',
      emailVerified: Boolean(user.emailVerified),
      providerSummary: getAuthProviderSummary(user),
      targetEmail,
      message: apiKeyCheck.error || 'Missing Firebase Web API Key.',
      error: {
        code: 'auth/invalid-api-key',
        message: apiKeyCheck.error || 'Missing Firebase Web API Key.',
        formatted: `auth/invalid-api-key: ${apiKeyCheck.error || 'Missing Firebase Web API Key.'}`,
      },
    };
  }

  // Refresh user state first so we never send redundant emails if already verified
  const refresh = await refreshFirebaseUserStatus(user);
  if (!refresh.reloaded && refresh.error) {
    return {
      status: 'error',
      emailVerified: Boolean(user.emailVerified),
      providerSummary: refresh.providerSummary,
      targetEmail,
      message: `Unable to refresh Firebase user before sending verification email (${refresh.error.formatted}).`,
      error: refresh.error,
    };
  }

  const providerSummary = refresh.providerSummary;

  // Google Gmail accounts & already-verified Email/Password accounts should use Firebase's verified status
  if (user.emailVerified) {
    const viaGoogle = providerSummary.isGoogleProvider
      ? 'Google trusted provider verification'
      : 'Firebase email verification';
    return {
      status: 'already-verified',
      emailVerified: true,
      providerSummary,
      targetEmail,
      message: `${targetEmail || 'Your account'} is already verified via ${viaGoogle}. No verification email needed.`,
    };
  }

  const actionCodeSettings = buildVerificationActionCodeSettings();

  try {
    if (actionCodeSettings) {
      try {
        await sendEmailVerification(user, actionCodeSettings);
        return {
          status: 'sent',
          emailVerified: false,
          providerSummary,
          targetEmail,
          continueUrlUsed: actionCodeSettings.url,
          message: `Verification email sent to ${targetEmail} from noreply@booming-clover-vlhpf.firebaseapp.com. Check your Gmail Inbox, Spam, or Promotions folder, click the link, then tap Refresh Status.`,
        };
      } catch (innerErr) {
        const innerCode = (innerErr as { code?: string })?.code || '';
        if (
          innerCode === 'auth/unauthorized-continue-uri' ||
          innerCode === 'auth/invalid-continue-uri' ||
          innerCode === 'auth/missing-continue-uri'
        ) {
          await sendEmailVerification(user);
          return {
            status: 'sent',
            emailVerified: false,
            providerSummary,
            targetEmail,
            message: `Verification email sent to ${targetEmail} from noreply@booming-clover-vlhpf.firebaseapp.com (default redirect). Check your Gmail Inbox and Spam folder, click the link, then tap Refresh Status.`,
          };
        }
        throw innerErr;
      }
    }

    await sendEmailVerification(user);
    return {
      status: 'sent',
      emailVerified: false,
      providerSummary,
      targetEmail,
      message: `Verification email sent to ${targetEmail} from noreply@booming-clover-vlhpf.firebaseapp.com. Check your Gmail Inbox and Spam folder, click the link, then tap Refresh Status.`,
    };
  } catch (err) {
    const formattedErr = formatExactFirebaseError(err);
    const extraGuidance =
      formattedErr.code === 'auth/too-many-requests'
        ? ' Firebase temporarily rate-limited verification emails for this account. Wait a few minutes before resending, or use "Verify with Google".'
        : '';
    return {
      status: 'error',
      emailVerified: false,
      providerSummary,
      targetEmail,
      message: `Firebase error (${formattedErr.formatted}).${extraGuidance}`,
      error: formattedErr,
    };
  }
}

export interface PendingVerificationNotice {
  type: 'success' | 'error';
  message: string;
}

export function setPendingVerificationNotice(result: VerificationEmailResult): void {
  try {
    const payload: PendingVerificationNotice =
      result.status === 'error'
        ? { type: 'error', message: result.message }
        : { type: 'success', message: result.message };
    sessionStorage.setItem(PENDING_VERIFICATION_NOTICE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
}

export function consumePendingVerificationNotice(): PendingVerificationNotice | null {
  try {
    const raw = sessionStorage.getItem(PENDING_VERIFICATION_NOTICE_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(PENDING_VERIFICATION_NOTICE_KEY);
    const parsed = JSON.parse(raw) as Partial<PendingVerificationNotice>;
    if (
      (parsed.type === 'success' || parsed.type === 'error') &&
      typeof parsed.message === 'string'
    ) {
      return { type: parsed.type, message: parsed.message };
    }
    return null;
  } catch {
    return null;
  }
}

export interface EmailActionApplyResult {
  handled: boolean;
  success: boolean;
  verifiedEmail?: string | null;
  emailVerified?: boolean;
  message?: string;
  error?: FormattedFirebaseError;
}

export async function processEmailVerificationActionFromUrl(
  authInstance: Auth,
  search: string
): Promise<EmailActionApplyResult> {
  const params = new URLSearchParams(search);
  const mode = (params.get('mode') || '').trim();
  const oobCode = (params.get('oobCode') || '').trim();
  const urlApiKey = (params.get('apiKey') || '').trim();

  if (!mode && !oobCode) {
    return { handled: false, success: false };
  }

  // Ignore unrelated query params unless this looks like a Firebase auth action link
  if (mode !== 'verifyEmail' && !oobCode && !urlApiKey) {
    return { handled: false, success: false };
  }

  if (mode !== 'verifyEmail') {
    return {
      handled: true,
      success: false,
      message: `Invalid email verification action mode "${mode || '(empty)'}". Expected mode=verifyEmail.`,
    };
  }

  if (!oobCode) {
    return {
      handled: true,
      success: false,
      message: 'Verification link is missing the required oobCode parameter. Request a fresh verification email.',
    };
  }

  if (urlApiKey && urlApiKey !== FIREBASE_WEB_API_KEY) {
    return {
      handled: true,
      success: false,
      message: 'Verification link apiKey does not match this Firebase project Web API Key.',
    };
  }

  try {
    const info = await checkActionCode(authInstance, oobCode);
    await applyActionCode(authInstance, oobCode);
    const verifiedEmail = info?.data?.email || authInstance.currentUser?.email || null;

    let emailVerified = true;
    if (authInstance.currentUser) {
      const refreshed = await refreshFirebaseUserStatus(authInstance.currentUser);
      emailVerified = refreshed.emailVerified;
    }

    return {
      handled: true,
      success: true,
      verifiedEmail,
      emailVerified,
      message: verifiedEmail
        ? `Email verified for ${verifiedEmail}!`
        : 'Email verification completed!',
    };
  } catch (err) {
    const formatted = formatExactFirebaseError(err);
    return {
      handled: true,
      success: false,
      message: `Email verification failed (${formatted.formatted}). Request a new verification email and click the latest link.`,
      error: formatted,
    };
  }
}
