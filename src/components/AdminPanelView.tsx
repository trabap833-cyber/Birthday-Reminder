import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  Calendar,
  Image as ImageIcon,
  Music,
  Phone,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  UserPlus,
  Users,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatBirthdayDate } from '../lib/birthdayMath';
import {
  DEFAULT_APP_LOGO,
  DEFAULT_HERO_BANNER,
  saveAppBranding,
  type AppBranding,
} from '../lib/brandingService';
import {
  DEFAULT_APP_ABOUT,
  saveAppAbout,
  type AppAbout,
} from '../lib/aboutService';
import { compressImageToDataUrl } from '../lib/imageThumbnail';

interface AdminUserRow {
  uid: string;
  displayName: string;
  email: string;
  theme: string;
  defaultReminderTime: string;
  createdAtMs: number;
}

interface AdminBirthdayAuditRow {
  id: string;
  ownerId: string;
  fullName: string;
  nickname: string;
  birthMonth: number;
  birthDay: number;
  birthYear: number;
  relationship: string;
  mobileNumber: string;
  notes: string;
  reminderTime: string;
  reminderSchedules: string[];
  ringtoneName: string;
  hasLocalPhoto: boolean;
  createdAtMs: number;
}

interface AdminRoleRow {
  uid: string;
  email: string;
  grantedBy: string;
}

interface AdminPanelViewProps {
  currentUid: string;
  currentEmail: string;
  branding: AppBranding;
  about: AppAbout;
  initialSection?: AdminSectionTab;
}

export type AdminSectionTab = 'activity' | 'users' | 'branding' | 'about' | 'admins';

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({
  currentUid,
  currentEmail,
  branding,
  about,
  initialSection = 'activity',
}) => {
  const [section, setSection] = useState<AdminSectionTab>(initialSection);
  const [brandingStatus, setBrandingStatus] = useState<string | null>(null);
  const [brandingBusy, setBrandingBusy] = useState(false);

  const [aboutDraft, setAboutDraft] = useState<Omit<AppAbout, 'updatedBy'>>({
    creatorName: about.creatorName,
    creatorRole: about.creatorRole,
    bio: about.bio,
    photoDataUrl: about.photoDataUrl,
    email: about.email,
    phone: about.phone,
    websiteUrl: about.websiteUrl,
    location: about.location,
  });
  const [aboutStatus, setAboutStatus] = useState<string | null>(null);
  const [aboutBusy, setAboutBusy] = useState(false);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [birthdays, setBirthdays] = useState<AdminBirthdayAuditRow[]>([]);
  const [photoPreviews, setPhotoPreviews] = useState<Map<string, string>>(new Map());
  const [admins, setAdmins] = useState<AdminRoleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOwnerUid, setSelectedOwnerUid] = useState<string>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [busy, setBusy] = useState(false);

  const loadDirectory = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [userSnap, birthdaySnap, photoSnap, adminSnap] = await Promise.all([
        getDocs(query(collection(db, 'users'), limit(200))),
        getDocs(query(collection(db, 'birthdays'), limit(300))),
        getDocs(query(collection(db, 'photo_previews'), limit(300))),
        getDocs(query(collection(db, 'admins'), limit(50))),
      ]);

      const loadedUsers: AdminUserRow[] = userSnap.docs.map((d) => {
        const data = d.data();
        return {
          uid: String(data.uid || d.id),
          displayName: String(data.displayName || 'User'),
          email: String(data.email || ''),
          theme: String(data.theme || 'light'),
          defaultReminderTime: String(data.defaultReminderTime || '09:00'),
          createdAtMs:
            typeof data.createdAt?.toMillis === 'function' ? data.createdAt.toMillis() : 0,
        };
      });

      const loadedBirthdays: AdminBirthdayAuditRow[] = birthdaySnap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: String(data.id || d.id),
            ownerId: String(data.ownerId || ''),
            fullName: String(data.fullName || ''),
            nickname: String(data.nickname || ''),
            birthMonth: Number(data.birthMonth) || 1,
            birthDay: Number(data.birthDay) || 1,
            birthYear: Number(data.birthYear) || 0,
            relationship: String(data.relationship || 'Friend'),
            mobileNumber: String(data.mobileNumber || ''),
            notes: String(data.notes || ''),
            reminderTime: String(data.reminderTime || '09:00'),
            reminderSchedules: Array.isArray(data.reminderSchedules)
              ? data.reminderSchedules
              : [],
            ringtoneName: String(data.ringtoneName || 'Default Celebration Chime'),
            hasLocalPhoto: Boolean(data.hasLocalPhoto),
            createdAtMs:
              typeof data.createdAt?.toMillis === 'function' ? data.createdAt.toMillis() : 0,
          };
        })
        .sort((a, b) => b.createdAtMs - a.createdAtMs);

      const previewMap = new Map<string, string>();
      for (const d of photoSnap.docs) {
        const data = d.data();
        if (typeof data.photoDataUrl === 'string' && data.photoDataUrl.startsWith('data:image/')) {
          previewMap.set(String(data.id || d.id), data.photoDataUrl);
        }
      }

      const loadedAdmins: AdminRoleRow[] = adminSnap.docs.map((d) => {
        const data = d.data();
        return {
          uid: String(data.uid || d.id),
          email: String(data.email || ''),
          grantedBy: String(data.grantedBy || ''),
        };
      });

      setUsers(loadedUsers);
      setBirthdays(loadedBirthdays);
      setPhotoPreviews(previewMap);
      setAdmins(loadedAdmins);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to load admin audit data. Ensure your admin email is verified.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDirectory();
  }, []);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    setAboutDraft({
      creatorName: about.creatorName,
      creatorRole: about.creatorRole,
      bio: about.bio,
      photoDataUrl: about.photoDataUrl,
      email: about.email,
      phone: about.phone,
      websiteUrl: about.websiteUrl,
      location: about.location,
    });
  }, [about]);

  const userMap = useMemo(() => {
    const map = new Map<string, AdminUserRow>();
    for (const u of users) map.set(u.uid, u);
    return map;
  }, [users]);

  const birthdayCountByOwner = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of birthdays) {
      map.set(b.ownerId, (map.get(b.ownerId) || 0) + 1);
    }
    return map;
  }, [birthdays]);

  const filteredBirthdays = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return birthdays.filter((b) => {
      if (selectedOwnerUid !== 'all' && b.ownerId !== selectedOwnerUid) return false;
      if (!q) return true;
      const owner = userMap.get(b.ownerId);
      return (
        b.fullName.toLowerCase().includes(q) ||
        b.nickname.toLowerCase().includes(q) ||
        b.notes.toLowerCase().includes(q) ||
        b.mobileNumber.includes(q) ||
        b.relationship.toLowerCase().includes(q) ||
        (owner?.email || '').toLowerCase().includes(q) ||
        (owner?.displayName || '').toLowerCase().includes(q)
      );
    });
  }, [birthdays, selectedOwnerUid, searchQuery, userMap]);

  const handleModerateDelete = async (entry: AdminBirthdayAuditRow) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await deleteDoc(doc(db, 'birthdays', entry.id));
      await deleteDoc(doc(db, 'photo_previews', entry.id)).catch(() => {});
      setConfirmDeleteId(null);
      await loadDirectory();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `birthdays/${entry.id}`);
      } catch (wrapped) {
        setErrorMsg(wrapped instanceof Error ? wrapped.message : 'Failed to delete entry.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGrantAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAdminUid.trim() || !newAdminEmail.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    const uid = newAdminUid.trim();
    try {
      await setDoc(doc(db, 'admins', uid), {
        uid,
        email: newAdminEmail.trim().slice(0, 160),
        grantedBy: currentUid,
        createdAt: serverTimestamp(),
      });
      setNewAdminUid('');
      setNewAdminEmail('');
      await loadDirectory();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `admins/${uid}`);
      } catch (wrapped) {
        setErrorMsg(wrapped instanceof Error ? wrapped.message : 'Failed to grant admin role.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeAdmin = async (uid: string) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await deleteDoc(doc(db, 'admins', uid));
      await loadDirectory();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `admins/${uid}`);
      } catch (wrapped) {
        setErrorMsg(wrapped instanceof Error ? wrapped.message : 'Failed to revoke admin role.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleUploadBrandingImage = async (
    target: 'logo' | 'banner',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please select a valid image file (PNG, JPG, or WEBP).');
      return;
    }

    setBrandingBusy(true);
    setBrandingStatus(null);
    setErrorMsg(null);
    try {
      const compressed =
        target === 'logo'
          ? await compressImageToDataUrl(file, {
              maxDim: 256,
              maxChars: 170000,
              preferPng: true,
            })
          : await compressImageToDataUrl(file, {
              maxDim: 1200,
              maxChars: 330000,
              preferPng: false,
            });

      if (!compressed) {
        setErrorMsg('Image could not be compressed cleanly. Please choose a smaller image.');
        return;
      }

      const nextLogo = target === 'logo' ? compressed : branding.logoDataUrl;
      const nextBanner = target === 'banner' ? compressed : branding.heroBannerDataUrl;
      await saveAppBranding(nextLogo, nextBanner, currentUid);
      setBrandingStatus(
        target === 'logo'
          ? 'Website app logo updated globally for all users.'
          : 'Background banner photo updated globally for all users.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to save branding update.'
      );
    } finally {
      setBrandingBusy(false);
    }
  };

  const handleResetBranding = async (target: 'logo' | 'banner') => {
    setBrandingBusy(true);
    setBrandingStatus(null);
    setErrorMsg(null);
    try {
      const nextLogo = target === 'logo' ? '' : branding.logoDataUrl;
      const nextBanner = target === 'banner' ? '' : branding.heroBannerDataUrl;
      await saveAppBranding(nextLogo, nextBanner, currentUid);
      setBrandingStatus(
        target === 'logo'
          ? 'App logo reset to default emblem.'
          : 'Background banner photo reset to default artwork.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reset branding.');
    } finally {
      setBrandingBusy(false);
    }
  };

  const handleUploadAboutPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please select a valid image file (PNG, JPG, or WEBP).');
      return;
    }
    setAboutBusy(true);
    setAboutStatus(null);
    setErrorMsg(null);
    try {
      const compressed = await compressImageToDataUrl(file, {
        maxDim: 480,
        maxChars: 210000,
        preferPng: false,
      });
      if (!compressed) {
        setErrorMsg('Creator photo could not be compressed. Please choose a smaller image.');
        return;
      }
      setAboutDraft((prev) => ({ ...prev, photoDataUrl: compressed }));
      setAboutStatus('Photo ready — tap "Save About Page" to publish it for all users.');
    } catch {
      setErrorMsg('Unable to process the selected photo.');
    } finally {
      setAboutBusy(false);
    }
  };

  const handleSaveAbout = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setAboutStatus(null);

    if (!aboutDraft.creatorName.trim()) {
      setErrorMsg('Creator Name is required.');
      return;
    }
    const trimmedWebsite = aboutDraft.websiteUrl.trim();
    if (trimmedWebsite && !/^https?:\/\/.+$/i.test(trimmedWebsite)) {
      setErrorMsg('Website URL must start with http:// or https://');
      return;
    }

    setAboutBusy(true);
    try {
      await saveAppAbout(
        {
          ...aboutDraft,
          creatorName: aboutDraft.creatorName.trim(),
          websiteUrl: trimmedWebsite,
        },
        currentUid
      );
      setAboutStatus('About page saved and updated live for every user.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save About page.');
    } finally {
      setAboutBusy(false);
    }
  };

  const handleResetAbout = async () => {
    setAboutBusy(true);
    setAboutStatus(null);
    setErrorMsg(null);
    try {
      const defaults: Omit<AppAbout, 'updatedBy'> = {
        creatorName: DEFAULT_APP_ABOUT.creatorName,
        creatorRole: DEFAULT_APP_ABOUT.creatorRole,
        bio: DEFAULT_APP_ABOUT.bio,
        photoDataUrl: '',
        email: '',
        phone: '',
        websiteUrl: '',
        location: '',
      };
      await saveAppAbout(defaults, currentUid);
      setAboutDraft(defaults);
      setAboutStatus('About page reset to default.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to reset About page.');
    } finally {
      setAboutBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header Banner */}
      <section className="rounded-3xl bg-gradient-to-br from-violet-950 via-purple-900 to-fuchsia-900 text-white p-6 sm:p-8 border border-purple-800/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6 text-pink-200" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold">
              Admin Moderation & Audit Console
            </h1>
            <p className="text-xs text-purple-100/85">
              Signed in as {currentEmail} · Full visibility into accounts, birthday profiles, dates &amp; uploaded photos
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadDirectory()}
          className="px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-semibold min-h-[42px] shrink-0"
        >
          Refresh Audit Data
        </button>
      </section>

      {/* Summary Stats */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Registered Accounts</p>
          <p className="mt-1.5 font-mono-num text-2xl font-bold">{users.length}</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Birthdays Set</p>
          <p className="mt-1.5 font-mono-num text-2xl font-bold text-violet-700 dark:text-violet-300">
            {birthdays.length}
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Synced Photo Previews</p>
          <p className="mt-1.5 font-mono-num text-2xl font-bold text-pink-600 dark:text-pink-400">
            {photoPreviews.size}
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Extra Admins</p>
          <p className="mt-1.5 font-mono-num text-2xl font-bold">{admins.length}</p>
        </div>
      </section>

      {errorMsg && (
        <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 p-4 text-xs text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-fit">
        {(
          [
            { id: 'activity', label: `All User Birthdays (${birthdays.length})` },
            { id: 'users', label: `Accounts (${users.length})` },
            { id: 'branding', label: 'App Logo & Banner' },
            { id: 'about', label: 'About Page' },
            { id: 'admins', label: 'Admin Roles' },
          ] as { id: AdminSectionTab; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSection(tab.id)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors min-h-[40px] ${
              section === tab.id
                ? 'bg-white dark:bg-slate-800 text-violet-700 dark:text-violet-300 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Section 1: All User Birthday Activity */}
      {section === 'activity' && (
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by user email, person name, phone, or notes..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm min-h-[44px]"
              />
            </div>

            <select
              value={selectedOwnerUid}
              onChange={(e) => setSelectedOwnerUid(e.target.value)}
              aria-label="Filter by account user"
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm min-h-[44px]"
            >
              <option value="all">All Accounts ({users.length})</option>
              {users.map((u) => (
                <option key={u.uid} value={u.uid}>
                  {u.displayName} ({u.email}) — {birthdayCountByOwner.get(u.uid) || 0}
                </option>
              ))}
            </select>
          </div>

          {loading ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
              Loading all user activity...
            </div>
          ) : filteredBirthdays.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
              No birthday entries match the current filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredBirthdays.map((entry) => {
                const owner = userMap.get(entry.ownerId);
                const photoUrl = photoPreviews.get(entry.id);
                return (
                  <article
                    key={entry.id}
                    className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3"
                  >
                    {/* Creator Banner */}
                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800 text-xs">
                      <div className="min-w-0">
                        <span className="text-slate-500 dark:text-slate-400">Created by: </span>
                        <span className="font-semibold text-violet-700 dark:text-violet-300">
                          {owner?.displayName || 'Unknown User'}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400 ml-1 truncate">
                          ({owner?.email || entry.ownerId})
                        </span>
                      </div>
                      {entry.createdAtMs > 0 && (
                        <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
                          {new Date(entry.createdAtMs).toLocaleDateString()}
                        </span>
                      )}
                    </div>

                    {/* Person Info + Photo */}
                    <div className="flex items-start gap-4">
                      {photoUrl ? (
                        <img
                          src={photoUrl}
                          alt={entry.fullName}
                          referrerPolicy="no-referrer"
                          className="w-16 h-16 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                      ) : (
                        <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-violet-600 to-pink-500 text-white font-bold text-lg flex items-center justify-center shrink-0">
                          {entry.fullName.slice(0, 2).toUpperCase()}
                        </div>
                      )}

                      <div className="min-w-0 flex-1 space-y-1">
                        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                          {entry.fullName}
                          {entry.nickname ? ` (${entry.nickname})` : ''}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-pink-500 shrink-0" />
                          {formatBirthdayDate(entry.birthMonth, entry.birthDay, entry.birthYear)} ·{' '}
                          {entry.relationship}
                        </p>
                        {entry.mobileNumber && (
                          <p className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1.5 font-mono-num">
                            <Phone className="w-3.5 h-3.5 text-violet-500 shrink-0" />
                            {entry.mobileNumber}
                          </p>
                        )}
                        <p className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                          <Music className="w-3.5 h-3.5 text-violet-500 shrink-0" />
                          <span className="truncate">
                            {entry.ringtoneName} · Alarm at {entry.reminderTime}
                          </span>
                        </p>
                      </div>
                    </div>

                    {entry.notes && (
                      <p className="text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 rounded-xl p-3 whitespace-pre-wrap">
                        Notes: {entry.notes}
                      </p>
                    )}

                    {/* Moderation Delete */}
                    <div className="pt-2 flex items-center justify-end gap-2">
                      {confirmDeleteId === entry.id ? (
                        <>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium min-h-[36px]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleModerateDelete(entry)}
                            className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold min-h-[36px]"
                          >
                            Confirm Remove
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(entry.id)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-900/60 px-3 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 min-h-[36px]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remove Entry
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Section 2: Registered Accounts */}
      {section === 'users' && (
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
          <h2 className="text-base font-bold flex items-center gap-2 mb-4">
            <Users className="w-4 h-4 text-violet-600 dark:text-violet-400" />
            Registered User Accounts ({users.length})
          </h2>

          {users.length === 0 ? (
            <p className="text-sm text-slate-500">No registered profiles found yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {users.map((u) => {
                const count = birthdayCountByOwner.get(u.uid) || 0;
                return (
                  <div
                    key={u.uid}
                    className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-bold">{u.displayName}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {u.email} · UID: <span className="font-mono-num">{u.uid}</span>
                      </p>
                      {u.createdAtMs > 0 && (
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Joined: {new Date(u.createdAtMs).toLocaleString()}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-xs font-mono-num font-semibold text-violet-700 dark:text-violet-300">
                        {count} {count === 1 ? 'birthday' : 'birthdays'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedOwnerUid(u.uid);
                          setSection('activity');
                        }}
                        className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-violet-100 dark:hover:bg-violet-950/60 text-xs font-semibold min-h-[38px]"
                      >
                        Inspect Activity
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Section 3: App Logo & Background Banner Customization */}
      {section === 'branding' && (
        <section className="space-y-4">
          {brandingStatus && (
            <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 p-4 text-xs font-medium text-emerald-800 dark:text-emerald-200">
              {brandingStatus}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Website / Header App Logo */}
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
              <div className="flex items-center gap-2.5">
                <ImageIcon className="w-5 h-5 text-violet-600 dark:text-violet-400" />
                <div>
                  <h2 className="text-base font-bold">Website &amp; App Logo</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Shown in the top header, login screen, splash intro, and browser tab icon.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 border border-slate-200/70 dark:border-slate-800">
                <img
                  src={branding.logoDataUrl || DEFAULT_APP_LOGO}
                  alt="Current app logo"
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                />
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  <p className="font-semibold">
                    {branding.logoDataUrl ? 'Custom Admin Logo Active' : 'Default App Emblem'}
                  </p>
                  <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                    Square PNG, JPG, or WEBP recommended.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <label className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-700 to-pink-600 hover:from-violet-800 hover:to-pink-700 text-white px-4 py-2.5 text-xs font-semibold cursor-pointer min-h-[42px]">
                  <Upload className="w-4 h-4" />
                  <span>{brandingBusy ? 'Updating...' : 'Change App Logo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={brandingBusy}
                    onChange={(e) => void handleUploadBrandingImage('logo', e)}
                    className="hidden"
                  />
                </label>

                {branding.logoDataUrl && (
                  <button
                    type="button"
                    disabled={brandingBusy}
                    onClick={() => void handleResetBranding('logo')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-xs font-semibold min-h-[42px]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Default
                  </button>
                )}
              </div>
            </div>

            {/* Hero Background Photo */}
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
              <div className="flex items-center gap-2.5">
                <ImageIcon className="w-5 h-5 text-pink-600 dark:text-pink-400" />
                <div>
                  <h2 className="text-base font-bold">Background Hero Photo</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Displayed behind the Birthday Reminder login banner and dashboard spotlight card.
                  </p>
                </div>
              </div>

              <div className="relative h-32 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-violet-950">
                <img
                  src={branding.heroBannerDataUrl || DEFAULT_HERO_BANNER}
                  alt="Current hero background"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-violet-950/80 via-transparent to-transparent flex items-end p-3">
                  <span className="text-xs font-semibold text-white">
                    {branding.heroBannerDataUrl ? 'Custom Background Active' : 'Default Celebration Photo'}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <label className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-700 to-pink-600 hover:from-violet-800 hover:to-pink-700 text-white px-4 py-2.5 text-xs font-semibold cursor-pointer min-h-[42px]">
                  <Upload className="w-4 h-4" />
                  <span>{brandingBusy ? 'Updating...' : 'Change Background Photo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={brandingBusy}
                    onChange={(e) => void handleUploadBrandingImage('banner', e)}
                    className="hidden"
                  />
                </label>

                {branding.heroBannerDataUrl && (
                  <button
                    type="button"
                    disabled={brandingBusy}
                    onClick={() => void handleResetBranding('banner')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-xs font-semibold min-h-[42px]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Default
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Section 4: Edit Public About Page */}
      {section === 'about' && (
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <User className="w-5 h-5 text-violet-600 dark:text-violet-400" />
              <div>
                <h2 className="text-base font-bold">Edit Public About Page</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Everyone sees this creator profile in the About tab.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={aboutBusy}
              onClick={() => void handleResetAbout()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold min-h-[40px] disabled:opacity-60"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Default
            </button>
          </div>

          {aboutStatus && (
            <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 p-4 text-xs font-medium text-emerald-800 dark:text-emerald-200">
              {aboutStatus}
            </div>
          )}

          <form onSubmit={handleSaveAbout} className="space-y-5">
            {/* Creator Photo Picker */}
            <div className="flex items-center gap-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800 p-4">
              {aboutDraft.photoDataUrl ? (
                <img
                  src={aboutDraft.photoDataUrl}
                  alt={aboutDraft.creatorName || 'Creator'}
                  referrerPolicy="no-referrer"
                  className="w-20 h-20 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                />
              ) : (
                <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-violet-600 to-pink-500 text-white font-display font-bold text-2xl flex items-center justify-center shrink-0">
                  {(aboutDraft.creatorName || 'AA').slice(0, 2).toUpperCase()}
                </div>
              )}

              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-700 to-pink-600 hover:from-violet-800 hover:to-pink-700 text-white px-4 py-2 text-xs font-semibold cursor-pointer min-h-[40px]">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{aboutDraft.photoDataUrl ? 'Change Photo' : 'Upload Photo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={aboutBusy}
                      onChange={(e) => void handleUploadAboutPhoto(e)}
                      className="hidden"
                    />
                  </label>
                  {aboutDraft.photoDataUrl && (
                    <button
                      type="button"
                      disabled={aboutBusy}
                      onClick={() => setAboutDraft((prev) => ({ ...prev, photoDataUrl: '' }))}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 dark:border-rose-900 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 min-h-[40px]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Shown publicly on the About tab for all users.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Creator Name (Intro Animation &amp; Footer) *
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={aboutDraft.creatorName}
                  onChange={(e) =>
                    setAboutDraft((prev) => ({ ...prev, creatorName: e.target.value }))
                  }
                  placeholder="e.g. Ali Akbar"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm min-h-[44px]"
                />
                <p className="mt-1.5 text-[11px] text-violet-700 dark:text-violet-300">
                  Shown on 5s intro &amp; footer: <strong>Developed by {aboutDraft.creatorName.trim() || 'Ali Akbar'}</strong>
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Role / Title
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={aboutDraft.creatorRole}
                  onChange={(e) =>
                    setAboutDraft((prev) => ({ ...prev, creatorRole: e.target.value }))
                  }
                  placeholder="e.g. Creator & Developer"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Public Email
                </label>
                <input
                  type="email"
                  maxLength={160}
                  value={aboutDraft.email}
                  onChange={(e) =>
                    setAboutDraft((prev) => ({ ...prev, email: e.target.value }))
                  }
                  placeholder="Optional contact email"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Phone / WhatsApp
                </label>
                <input
                  type="tel"
                  maxLength={40}
                  value={aboutDraft.phone}
                  onChange={(e) =>
                    setAboutDraft((prev) => ({ ...prev, phone: e.target.value }))
                  }
                  placeholder="+92 300 1234567"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Location
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={aboutDraft.location}
                  onChange={(e) =>
                    setAboutDraft((prev) => ({ ...prev, location: e.target.value }))
                  }
                  placeholder="e.g. Lahore, Pakistan"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Website / Social Link
                </label>
                <input
                  type="url"
                  maxLength={250}
                  value={aboutDraft.websiteUrl}
                  onChange={(e) =>
                    setAboutDraft((prev) => ({ ...prev, websiteUrl: e.target.value }))
                  }
                  placeholder="https://..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm min-h-[44px]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Bio / About Description
              </label>
              <textarea
                rows={4}
                maxLength={2000}
                value={aboutDraft.bio}
                onChange={(e) =>
                  setAboutDraft((prev) => ({ ...prev, bio: e.target.value }))
                }
                placeholder="Write about yourself and this app..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm"
              />
              <p className="mt-1 text-[11px] text-slate-400 text-right font-mono-num">
                {aboutDraft.bio.length} / 2000
              </p>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={aboutBusy}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-700 via-purple-700 to-pink-600 hover:from-violet-800 hover:to-pink-700 text-white px-6 py-2.5 text-sm font-semibold shadow-sm disabled:opacity-60 min-h-[44px]"
              >
                <Save className="w-4 h-4" />
                {aboutBusy ? 'Saving...' : 'Save About Page'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Section 5: Manage Administrators */}
      {section === 'admins' && (
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <h2 className="text-base font-bold flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-violet-600 dark:text-violet-400" />
            Manage Extra Administrators
          </h2>

          <form onSubmit={handleGrantAdmin} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={newAdminUid}
              onChange={(e) => setNewAdminUid(e.target.value)}
              placeholder="User UID"
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm min-h-[44px]"
            />
            <input
              type="email"
              required
              value={newAdminEmail}
              onChange={(e) => setNewAdminEmail(e.target.value)}
              placeholder="Admin email"
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm min-h-[44px]"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-sm font-semibold px-4 py-2.5 min-h-[44px] disabled:opacity-60"
            >
              Grant Admin Role
            </button>
          </form>

          {admins.length > 0 && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 pt-2">
              {admins.map((a) => (
                <div key={a.uid} className="py-3 flex items-center justify-between gap-3 text-sm">
                  <div>
                    <p className="font-semibold">{a.email}</p>
                    <p className="text-xs font-mono-num text-slate-500">{a.uid}</p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleRevokeAdmin(a.uid)}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 dark:border-rose-900 px-3 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Revoke
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
