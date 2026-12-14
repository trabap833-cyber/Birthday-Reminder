import JSZip from 'jszip';
import type {
  BirthdayProfile,
  StoredPhotoRecord,
  StoredRingtoneRecord,
  UserPreferences,
} from '../types/birthday';
import {
  getAllPhotosForOwner,
  getAllRingtonesForOwner,
  savePersonPhoto,
  savePersonRingtone,
} from './indexedDbMedia';

interface BackupManifest {
  app: string;
  version: number;
  exportedAt: string;
  ownerId: string;
  birthdayCount: number;
  photoCount: number;
  ringtoneCount: number;
}

interface PhotoIndexEntry {
  birthdayId: string;
  mimeType: string;
  fileName: string;
  zipPath: string;
}

interface RingtoneIndexEntry {
  ringtoneId: string;
  birthdayId: string;
  mimeType: string;
  fileName: string;
  size: number;
  zipPath: string;
}

function getExtensionFromMimeOrName(fileName: string, mimeType: string, fallback: string): string {
  const parts = fileName.split('.');
  if (parts.length > 1) {
    const ext = parts[parts.length - 1].replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    if (ext) return ext;
  }
  if (mimeType.includes('/')) {
    const sub = mimeType.split('/')[1].split(';')[0].replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    if (sub === 'mpeg') return 'mp3';
    if (sub === 'mp4' || sub === 'x-m4a') return 'm4a';
    if (sub) return sub;
  }
  return fallback;
}

export async function createFullBackupZip(
  ownerId: string,
  birthdays: BirthdayProfile[],
  preferences: UserPreferences
): Promise<{ blob: Blob; fileName: string; stats: BackupManifest }> {
  const zip = new JSZip();

  const photos = await getAllPhotosForOwner(ownerId);
  const ringtones = await getAllRingtonesForOwner(ownerId);

  const photoIndex: PhotoIndexEntry[] = [];
  const photosFolder = zip.folder('photos');
  for (const photo of photos) {
    const ext = getExtensionFromMimeOrName(photo.fileName, photo.mimeType, 'jpg');
    const safeName = `${photo.birthdayId}.${ext}`;
    const zipPath = `photos/${safeName}`;
    photosFolder?.file(safeName, photo.blob);
    photoIndex.push({
      birthdayId: photo.birthdayId,
      mimeType: photo.mimeType,
      fileName: photo.fileName,
      zipPath,
    });
  }

  const ringtoneIndex: RingtoneIndexEntry[] = [];
  const ringtonesFolder = zip.folder('ringtones');
  for (const rt of ringtones) {
    const ext = getExtensionFromMimeOrName(rt.fileName, rt.mimeType, 'mp3');
    const safeName = `${rt.ringtoneId}.${ext}`;
    const zipPath = `ringtones/${safeName}`;
    ringtonesFolder?.file(safeName, rt.blob);
    ringtoneIndex.push({
      ringtoneId: rt.ringtoneId,
      birthdayId: rt.birthdayId,
      mimeType: rt.mimeType,
      fileName: rt.fileName,
      size: rt.size,
      zipPath,
    });
  }

  const manifest: BackupManifest = {
    app: 'Birthday Reminder by Abdullah Cheema',
    version: 1,
    exportedAt: new Date().toISOString(),
    ownerId,
    birthdayCount: birthdays.length,
    photoCount: photoIndex.length,
    ringtoneCount: ringtoneIndex.length,
  };

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  zip.file('birthdays.json', JSON.stringify(birthdays, null, 2));
  zip.file('settings.json', JSON.stringify(preferences, null, 2));
  zip.file('photos_index.json', JSON.stringify(photoIndex, null, 2));
  zip.file('ringtones_index.json', JSON.stringify(ringtoneIndex, null, 2));

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const dateStamp = new Date().toISOString().slice(0, 10);
  const fileName = `birthday-reminder-backup-${dateStamp}.zip`;

  return { blob, fileName, stats: manifest };
}

export async function parseAndRestoreBackupZip(
  file: File,
  targetOwnerId: string
): Promise<{
  birthdays: BirthdayProfile[];
  settings: Partial<UserPreferences> | null;
  restoredPhotos: number;
  restoredRingtones: number;
}> {
  const zip = await JSZip.loadAsync(file);

  const birthdaysFile = zip.file('birthdays.json');
  if (!birthdaysFile) {
    throw new Error('Invalid backup archive: birthdays.json is missing.');
  }

  const rawBirthdays = JSON.parse(await birthdaysFile.async('string')) as unknown;
  if (!Array.isArray(rawBirthdays)) {
    throw new Error('Invalid backup format: birthdays.json must contain an array.');
  }

  let settings: Partial<UserPreferences> | null = null;
  const settingsFile = zip.file('settings.json');
  if (settingsFile) {
    try {
      settings = JSON.parse(await settingsFile.async('string')) as Partial<UserPreferences>;
    } catch {
      settings = null;
    }
  }

  // Restore photos to IndexedDB under current targetOwnerId
  let restoredPhotos = 0;
  const photoIndexFile = zip.file('photos_index.json');
  const restoredPhotoIds = new Set<string>();
  if (photoIndexFile) {
    const entries = JSON.parse(await photoIndexFile.async('string')) as PhotoIndexEntry[];
    for (const entry of entries) {
      const mediaFile = zip.file(entry.zipPath);
      if (!mediaFile) continue;
      const arrayBuf = await mediaFile.async('arraybuffer');
      const blob = new Blob([arrayBuf], { type: entry.mimeType || 'image/jpeg' });
      const record: StoredPhotoRecord = {
        birthdayId: entry.birthdayId,
        ownerId: targetOwnerId,
        mimeType: entry.mimeType || 'image/jpeg',
        fileName: entry.fileName || 'photo.jpg',
        blob,
        updatedAt: Date.now(),
      };
      await savePersonPhoto(record);
      restoredPhotoIds.add(entry.birthdayId);
      restoredPhotos++;
    }
  }

  // Restore ringtones to IndexedDB preserving exact birthdayId <-> ringtoneId mapping
  let restoredRingtones = 0;
  const ringtoneIndexFile = zip.file('ringtones_index.json');
  const restoredRingtoneMap = new Map<string, { ringtoneId: string; ringtoneName: string }>();
  if (ringtoneIndexFile) {
    const entries = JSON.parse(await ringtoneIndexFile.async('string')) as RingtoneIndexEntry[];
    for (const entry of entries) {
      const audioFile = zip.file(entry.zipPath);
      if (!audioFile) continue;
      const arrayBuf = await audioFile.async('arraybuffer');
      const blob = new Blob([arrayBuf], { type: entry.mimeType || 'audio/mpeg' });
      const record: StoredRingtoneRecord = {
        ringtoneId: entry.ringtoneId,
        birthdayId: entry.birthdayId,
        ownerId: targetOwnerId,
        mimeType: entry.mimeType || 'audio/mpeg',
        fileName: entry.fileName || 'ringtone.mp3',
        size: entry.size || blob.size,
        blob,
        updatedAt: Date.now(),
      };
      await savePersonRingtone(record);
      restoredRingtoneMap.set(entry.birthdayId, {
        ringtoneId: entry.ringtoneId,
        ringtoneName: entry.fileName,
      });
      restoredRingtones++;
    }
  }

  const normalizedBirthdays: BirthdayProfile[] = rawBirthdays.map((item) => {
    const raw = item as Partial<BirthdayProfile>;
    const id = String(raw.id || `bday_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
    const ring = restoredRingtoneMap.get(id);
    return {
      id,
      ownerId: targetOwnerId,
      fullName: String(raw.fullName || 'Unnamed'),
      nickname: String(raw.nickname || ''),
      dateOfBirth: String(raw.dateOfBirth || '--01-01'),
      birthMonth: Number(raw.birthMonth) || 1,
      birthDay: Number(raw.birthDay) || 1,
      birthYear: Number(raw.birthYear) || 0,
      mobileNumber: String(raw.mobileNumber || ''),
      relationship: (raw.relationship as BirthdayProfile['relationship']) || 'Friend',
      notes: String(raw.notes || ''),
      reminderTime: String(raw.reminderTime || '09:00'),
      reminderSchedules: Array.isArray(raw.reminderSchedules)
        ? raw.reminderSchedules
        : ['on_birthday'],
      customReminderDateTime: String(raw.customReminderDateTime || ''),
      hasLocalPhoto: restoredPhotoIds.has(id) || Boolean(raw.hasLocalPhoto),
      ringtoneId: ring ? ring.ringtoneId : String(raw.ringtoneId || ''),
      ringtoneName: ring
        ? ring.ringtoneName
        : String(raw.ringtoneName || 'Default Celebration Chime'),
      createdAtMs: Number(raw.createdAtMs) || Date.now(),
      updatedAtMs: Date.now(),
    };
  });

  return {
    birthdays: normalizedBirthdays,
    settings,
    restoredPhotos,
    restoredRingtones,
  };
}
