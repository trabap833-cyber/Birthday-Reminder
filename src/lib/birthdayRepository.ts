import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type { BirthdayProfile, UserPreferences } from '../types/birthday';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  deleteLocalBirthday,
  deletePersonPhoto,
  deleteRingtonesForBirthday,
  getLocalBirthdaysForOwner,
  saveLocalBirthday,
  saveLocalBirthdaysBatch,
  syncLocalBirthdaysForOwner,
} from './indexedDbMedia';
import { cancelNativeAlarmsForProfile, syncNativeAndroidAlarms } from './androidBridge';

export const LOCAL_SETTINGS_KEY = 'birthday_reminder_prefs_v1';

export function getDefaultPreferences(uid = '', displayName = '', email = ''): UserPreferences {
  let savedTheme: 'light' | 'dark' = 'light';
  try {
    const raw = localStorage.getItem(LOCAL_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UserPreferences>;
      if (parsed.theme === 'dark' || parsed.theme === 'light') {
        savedTheme = parsed.theme;
      }
    }
  } catch {
    // ignore
  }
  return {
    uid,
    displayName,
    email,
    theme: savedTheme,
    defaultReminderTime: '09:00',
    defaultReminderOffsets: ['on_birthday', '1_day_before'],
    soundEnabled: true,
  };
}

export function savePreferencesLocally(prefs: UserPreferences): void {
  try {
    localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

export function loadPreferencesLocally(uid = '', displayName = '', email = ''): UserPreferences {
  const defaults = getDefaultPreferences(uid, displayName, email);
  try {
    const raw = localStorage.getItem(LOCAL_SETTINGS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      ...defaults,
      ...parsed,
      uid: uid || parsed.uid || '',
      displayName: displayName || parsed.displayName || '',
      email: email || parsed.email || '',
    };
  } catch {
    return defaults;
  }
}

export async function ensureAndLoadUserProfile(
  uid: string,
  displayName: string,
  email: string
): Promise<UserPreferences> {
  const localPrefs = loadPreferencesLocally(uid, displayName, email);
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      const merged: UserPreferences = {
        uid,
        displayName: String(data.displayName || displayName || ''),
        email: String(data.email || email || ''),
        theme: data.theme === 'dark' ? 'dark' : 'light',
        defaultReminderTime: String(data.defaultReminderTime || '09:00'),
        defaultReminderOffsets: Array.isArray(data.defaultReminderOffsets)
          ? data.defaultReminderOffsets
          : ['on_birthday', '1_day_before'],
        soundEnabled: typeof data.soundEnabled === 'boolean' ? data.soundEnabled : true,
      };
      savePreferencesLocally(merged);
      return merged;
    }

    await setDoc(ref, {
      uid,
      displayName: (displayName || email.split('@')[0] || 'User').slice(0, 100),
      email: email.slice(0, 160),
      theme: localPrefs.theme,
      defaultReminderTime: localPrefs.defaultReminderTime,
      defaultReminderOffsets: localPrefs.defaultReminderOffsets,
      soundEnabled: localPrefs.soundEnabled,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    savePreferencesLocally(localPrefs);
    return localPrefs;
  } catch (error) {
    // If offline, return local cached preferences cleanly
    if (error instanceof Error && error.message.toLowerCase().includes('offline')) {
      return localPrefs;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function updateUserPreferencesInCloud(prefs: UserPreferences): Promise<void> {
  savePreferencesLocally(prefs);
  if (!prefs.uid || prefs.uid === 'local-device') return;

  const path = `users/${prefs.uid}`;
  const ref = doc(db, 'users', prefs.uid);
  try {
    await updateDoc(ref, {
      displayName: prefs.displayName.slice(0, 100),
      email: prefs.email.slice(0, 160),
      theme: prefs.theme,
      defaultReminderTime: prefs.defaultReminderTime,
      defaultReminderOffsets: prefs.defaultReminderOffsets.slice(0, 8),
      soundEnabled: prefs.soundEnabled,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('offline')) {
      return;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeToBirthdays(
  ownerId: string,
  onData: (items: BirthdayProfile[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  if (ownerId === 'local-device') {
    getLocalBirthdaysForOwner(ownerId)
      .then((items) => onData(items))
      .catch((err) => onError(err instanceof Error ? err : new Error(String(err))));
    return () => {};
  }

  const q = query(
    collection(db, 'birthdays'),
    where('ownerId', '==', ownerId),
    limit(200)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: BirthdayProfile[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data({ serverTimestamps: 'estimate' });
        const createdMs =
          typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : Date.now();
        const updatedMs =
          typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : Date.now();
        return {
          id: String(d.id || docSnap.id),
          ownerId: String(d.ownerId || ownerId),
          fullName: String(d.fullName || ''),
          nickname: String(d.nickname || ''),
          dateOfBirth: String(d.dateOfBirth || '--01-01'),
          birthMonth: Number(d.birthMonth) || 1,
          birthDay: Number(d.birthDay) || 1,
          birthYear: Number(d.birthYear) || 0,
          mobileNumber: String(d.mobileNumber || ''),
          relationship: d.relationship || 'Friend',
          notes: String(d.notes || ''),
          reminderTime: String(d.reminderTime || '09:00'),
          reminderSchedules: Array.isArray(d.reminderSchedules) ? d.reminderSchedules : ['on_birthday'],
          customReminderDateTime: String(d.customReminderDateTime || ''),
          hasLocalPhoto: Boolean(d.hasLocalPhoto),
          ringtoneId: String(d.ringtoneId || ''),
          ringtoneName: String(d.ringtoneName || 'Default Celebration Chime'),
          createdAtMs: createdMs,
          updatedAtMs: updatedMs,
        };
      });
      if (!snapshot.metadata.fromCache) {
        void syncLocalBirthdaysForOwner(ownerId, list);
      } else {
        void saveLocalBirthdaysBatch(list);
      }
      void syncNativeAndroidAlarms(list);
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'birthdays');
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveBirthdayProfile(
  profile: BirthdayProfile,
  isNew: boolean
): Promise<void> {
  await saveLocalBirthday(profile);

  if (profile.ownerId === 'local-device') {
    await syncNativeAndroidAlarms([profile]);
    return;
  }

  const path = `birthdays/${profile.id}`;
  const ref = doc(db, 'birthdays', profile.id);

  const payloadBase = {
    fullName: profile.fullName.trim().slice(0, 100),
    nickname: profile.nickname.trim().slice(0, 60),
    dateOfBirth: profile.dateOfBirth.slice(0, 10),
    birthMonth: profile.birthMonth,
    birthDay: profile.birthDay,
    birthYear: profile.birthYear,
    mobileNumber: profile.mobileNumber.trim().slice(0, 30),
    relationship: profile.relationship,
    notes: profile.notes.trim().slice(0, 1000),
    reminderTime: profile.reminderTime.slice(0, 5),
    reminderSchedules: profile.reminderSchedules.slice(0, 8),
    customReminderDateTime: profile.customReminderDateTime.slice(0, 25),
    hasLocalPhoto: profile.hasLocalPhoto,
    ringtoneId: profile.ringtoneId.slice(0, 128),
    ringtoneName: profile.ringtoneName.slice(0, 120),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isNew) {
      await setDoc(ref, {
        id: profile.id,
        ownerId: profile.ownerId,
        ...payloadBase,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, payloadBase);
    }
    await syncNativeAndroidAlarms([profile]);
  } catch (error) {
    handleFirestoreError(
      error,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      path
    );
  }
}

export async function savePhotoPreviewToCloud(
  birthdayId: string,
  ownerId: string,
  photoDataUrl: string
): Promise<void> {
  if (!ownerId || ownerId === 'local-device' || !photoDataUrl) return;
  const path = `photo_previews/${birthdayId}`;
  try {
    await setDoc(doc(db, 'photo_previews', birthdayId), {
      id: birthdayId,
      ownerId,
      photoDataUrl: photoDataUrl.slice(0, 80000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('offline')) {
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deletePhotoPreviewFromCloud(
  birthdayId: string,
  ownerId: string
): Promise<void> {
  if (!ownerId || ownerId === 'local-device') return;
  try {
    await deleteDoc(doc(db, 'photo_previews', birthdayId));
  } catch {
    // Ignore if preview doc did not exist
  }
}

export async function deleteBirthdayProfile(profile: BirthdayProfile): Promise<void> {
  await Promise.all([
    deleteLocalBirthday(profile.id),
    deletePersonPhoto(profile.id),
    deleteRingtonesForBirthday(profile.id),
    cancelNativeAlarmsForProfile(profile),
  ]);

  if (profile.ownerId === 'local-device') return;

  const path = `birthdays/${profile.id}`;
  try {
    await deleteDoc(doc(db, 'birthdays', profile.id));
    await deletePhotoPreviewFromCloud(profile.id, profile.ownerId);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
