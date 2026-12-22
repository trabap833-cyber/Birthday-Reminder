import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Music,
  Play,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  RELATIONSHIP_OPTIONS,
  REMINDER_SCHEDULE_OPTIONS,
  type BirthdayProfile,
  type RelationshipOption,
  type ReminderScheduleType,
} from '../types/birthday';
import { parseDateOfBirthInput } from '../lib/birthdayMath';
import {
  deletePersonPhoto,
  deleteRingtonesForBirthday,
  getPersonPhoto,
  getRingtoneById,
  savePersonPhoto,
  savePersonRingtone,
} from '../lib/indexedDbMedia';
import { ringtonePlayer } from '../lib/ringtonePlayer';
import {
  deletePhotoFromNativeAndroid,
  syncPhotoToNativeAndroid,
  syncRingtoneToNativeAndroid,
} from '../lib/androidBridge';
import { createCompressedPhotoThumbnail } from '../lib/imageThumbnail';
import {
  deletePhotoPreviewFromCloud,
  savePhotoPreviewToCloud,
} from '../lib/birthdayRepository';

interface BirthdayFormModalProps {
  ownerId: string;
  initialProfile: BirthdayProfile | null;
  defaultReminderTime: string;
  defaultReminderOffsets: ReminderScheduleType[];
  onClose: () => void;
  onSave: (profile: BirthdayProfile, isNew: boolean) => Promise<void>;
}

const MONTH_OPTIONS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export const BirthdayFormModal: React.FC<BirthdayFormModalProps> = ({
  ownerId,
  initialProfile,
  defaultReminderTime,
  defaultReminderOffsets,
  onClose,
  onSave,
}) => {
  const isNew = !initialProfile;
  const [recordId] = useState(
    () => initialProfile?.id || `bday_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  );

  const [fullName, setFullName] = useState(initialProfile?.fullName || '');
  const [nickname, setNickname] = useState(initialProfile?.nickname || '');
  const [yearUnknown, setYearUnknown] = useState(
    initialProfile ? initialProfile.birthYear === 0 : false
  );
  const [dobInput, setDobInput] = useState(() => {
    if (initialProfile && initialProfile.birthYear > 0) {
      return initialProfile.dateOfBirth;
    }
    return '1998-05-14';
  });
  const [birthMonth, setBirthMonth] = useState(initialProfile?.birthMonth || 5);
  const [birthDay, setBirthDay] = useState(initialProfile?.birthDay || 14);
  const [mobileNumber, setMobileNumber] = useState(initialProfile?.mobileNumber || '');
  const [relationship, setRelationship] = useState<RelationshipOption>(
    initialProfile?.relationship || 'Friend'
  );
  const [notes, setNotes] = useState(initialProfile?.notes || '');
  const [reminderTime, setReminderTime] = useState(
    initialProfile?.reminderTime || defaultReminderTime || '09:00'
  );
  const [reminderSchedules, setReminderSchedules] = useState<ReminderScheduleType[]>(
    initialProfile?.reminderSchedules?.length
      ? initialProfile.reminderSchedules
      : defaultReminderOffsets.length
      ? defaultReminderOffsets
      : ['on_birthday']
  );
  const [customReminderDateTime, setCustomReminderDateTime] = useState(
    initialProfile?.customReminderDateTime || ''
  );

  // Local Photo state (staged until save)
  const [stagedPhotoFile, setStagedPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [photoRemoved, setPhotoRemoved] = useState(false);

  // Local Individual Ringtone state (staged until save)
  const [ringtoneId, setRingtoneId] = useState(initialProfile?.ringtoneId || '');
  const [ringtoneName, setRingtoneName] = useState(
    initialProfile?.ringtoneName || 'Default Celebration Chime'
  );
  const [stagedRingtoneFile, setStagedRingtoneFile] = useState<File | null>(null);
  const [ringtoneRemoved, setRingtoneRemoved] = useState(false);
  const [playingKey, setPlayingKey] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const unsub = ringtonePlayer.subscribe(setPlayingKey);
    return () => {
      unsub();
      ringtonePlayer.stop();
    };
  }, []);

  useEffect(() => {
    let active = true;
    let urlToRevoke: string | null = null;
    if (initialProfile?.hasLocalPhoto && !stagedPhotoFile && !photoRemoved) {
      getPersonPhoto(initialProfile.id).then((rec) => {
        if (!active || !rec?.blob) return;
        urlToRevoke = URL.createObjectURL(rec.blob);
        setPhotoPreviewUrl(urlToRevoke);
      });
    }
    return () => {
      active = false;
      if (urlToRevoke) URL.revokeObjectURL(urlToRevoke);
    };
  }, [initialProfile, stagedPhotoFile, photoRemoved]);

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please choose a valid image file (JPG, PNG, WEBP).');
      return;
    }
    setErrorMsg(null);
    setStagedPhotoFile(file);
    setPhotoRemoved(false);
    const nextUrl = URL.createObjectURL(file);
    setPhotoPreviewUrl(nextUrl);
  };

  const handleRingtoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('audio/') && !/\.(mp3|wav|m4a|ogg|aac|flac)$/i.test(file.name)) {
      setErrorMsg('Please select a supported audio file (MP3, WAV, M4A, OGG, AAC).');
      return;
    }
    setErrorMsg(null);
    ringtonePlayer.stop();
    const newRtId = `rt_${recordId}_${Date.now()}`;
    setStagedRingtoneFile(file);
    setRingtoneId(newRtId);
    setRingtoneName(file.name);
    setRingtoneRemoved(false);
  };

  const previewKey = `form_${recordId}`;
  const isPreviewPlaying = playingKey === previewKey;

  const handleTogglePreview = async () => {
    if (isPreviewPlaying) {
      ringtonePlayer.stop();
      return;
    }
    try {
      if (stagedRingtoneFile) {
        await ringtonePlayer.playBlobPreview(previewKey, stagedRingtoneFile);
      } else if (ringtoneId && !ringtoneRemoved) {
        const stored = await getRingtoneById(ringtoneId, recordId);
        if (stored?.blob) {
          await ringtonePlayer.playBlobPreview(previewKey, stored.blob);
          return;
        }
        await ringtonePlayer.playForPerson(previewKey, '', false);
      } else {
        await ringtonePlayer.playForPerson(previewKey, '', false);
      }
    } catch {
      setErrorMsg('Unable to play audio preview in this browser.');
    }
  };

  const toggleSchedule = (id: ReminderScheduleType) => {
    setReminderSchedules((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!fullName.trim()) {
      setErrorMsg('Full Name is required.');
      return;
    }
    if (!yearUnknown && !/^\d{4}-\d{2}-\d{2}$/.test(dobInput)) {
      setErrorMsg('Please enter a valid Date of Birth.');
      return;
    }
    if (reminderSchedules.includes('custom') && !customReminderDateTime) {
      setErrorMsg('Please select a Custom Date & Time or uncheck Custom reminder.');
      return;
    }

    setSaving(true);
    try {
      // Persist photo in IndexedDB + compact preview in Firestore for admin audit
      let hasLocalPhoto = Boolean(initialProfile?.hasLocalPhoto);
      if (photoRemoved) {
        await deletePersonPhoto(recordId);
        void deletePhotoPreviewFromCloud(recordId, ownerId);
        void deletePhotoFromNativeAndroid(recordId);
        hasLocalPhoto = false;
      } else if (stagedPhotoFile) {
        await savePersonPhoto({
          birthdayId: recordId,
          ownerId,
          mimeType: stagedPhotoFile.type || 'image/jpeg',
          fileName: stagedPhotoFile.name,
          blob: stagedPhotoFile,
          updatedAt: Date.now(),
        });
        void syncPhotoToNativeAndroid(recordId, stagedPhotoFile);
        const thumbUrl = await createCompressedPhotoThumbnail(stagedPhotoFile);
        if (thumbUrl) {
          await savePhotoPreviewToCloud(recordId, ownerId, thumbUrl).catch(() => {});
        }
        hasLocalPhoto = true;
      }

      // Persist individual custom ringtone in IndexedDB
      let finalRingtoneId = ringtoneId;
      let finalRingtoneName = ringtoneName;
      if (ringtoneRemoved) {
        await deleteRingtonesForBirthday(recordId);
        finalRingtoneId = '';
        finalRingtoneName = 'Default Celebration Chime';
      } else if (stagedRingtoneFile) {
        await savePersonRingtone({
          ringtoneId: finalRingtoneId,
          birthdayId: recordId,
          ownerId,
          mimeType: stagedRingtoneFile.type || 'audio/mpeg',
          fileName: stagedRingtoneFile.name,
          size: stagedRingtoneFile.size,
          blob: stagedRingtoneFile,
          updatedAt: Date.now(),
        });
        void syncRingtoneToNativeAndroid(
          finalRingtoneId,
          stagedRingtoneFile.name,
          stagedRingtoneFile
        );
      }

      const parsedDate = parseDateOfBirthInput(dobInput, yearUnknown, birthMonth, birthDay);

      const profile: BirthdayProfile = {
        id: recordId,
        ownerId,
        fullName: fullName.trim(),
        nickname: nickname.trim(),
        dateOfBirth: parsedDate.dateOfBirth,
        birthMonth: parsedDate.birthMonth,
        birthDay: parsedDate.birthDay,
        birthYear: parsedDate.birthYear,
        mobileNumber: mobileNumber.trim(),
        relationship,
        notes: notes.trim(),
        reminderTime,
        reminderSchedules: reminderSchedules.length ? reminderSchedules : ['on_birthday'],
        customReminderDateTime: reminderSchedules.includes('custom')
          ? customReminderDateTime
          : '',
        hasLocalPhoto,
        ringtoneId: finalRingtoneId,
        ringtoneName: finalRingtoneName,
        createdAtMs: initialProfile?.createdAtMs || Date.now(),
        updatedAtMs: Date.now(),
      };

      await onSave(profile, isNew);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save birthday profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isNew ? 'Add Birthday Profile' : 'Edit Birthday Profile'}
    >
      <div className="w-full sm:max-w-xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 pt-3 pb-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 sm:hidden" />
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {isNew ? 'Add Birthday Profile' : `Edit ${initialProfile?.fullName}`}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Form */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {errorMsg && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 p-3 text-xs text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          {/* Profile Photo Picker */}
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-violet-100 to-pink-100 dark:from-violet-950 dark:to-pink-950 border border-violet-200 dark:border-violet-800 overflow-hidden flex items-center justify-center shrink-0">
              {photoPreviewUrl ? (
                <img
                  src={photoPreviewUrl}
                  alt="Preview"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <Camera className="w-7 h-7 text-violet-500" />
              )}
            </div>
            <div className="space-y-2">
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoChange}
                className="hidden"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 min-h-[40px]"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {photoPreviewUrl ? 'Change Photo' : 'Upload Photo'}
                </button>
                {photoPreviewUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setStagedPhotoFile(null);
                      setPhotoPreviewUrl(null);
                      setPhotoRemoved(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 dark:border-rose-900 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 min-h-[40px]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Saved privately on this device via IndexedDB.
              </p>
            </div>
          </div>

          {/* Names */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Full Name *
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Ali Raza"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 min-h-[44px]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Nickname
              </label>
              <input
                type="text"
                maxLength={60}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="Optional"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 min-h-[44px]"
              />
            </div>
          </div>

          {/* Date of Birth / Birthday Date */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 bg-slate-50/70 dark:bg-slate-800/40">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Date of Birth / Birthday Date *
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={yearUnknown}
                  onChange={(e) => setYearUnknown(e.target.checked)}
                  className="rounded border-slate-300 text-violet-700 focus:ring-violet-500 w-4 h-4"
                />
                Birth year unknown
              </label>
            </div>

            {yearUnknown ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Month
                  </label>
                  <select
                    value={birthMonth}
                    onChange={(e) => setBirthMonth(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm min-h-[44px]"
                  >
                    {MONTH_OPTIONS.map((m, idx) => (
                      <option key={m} value={idx + 1}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Day
                  </label>
                  <select
                    value={birthDay}
                    onChange={(e) => setBirthDay(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm min-h-[44px]"
                  >
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <input
                type="date"
                required
                value={dobInput}
                onChange={(e) => setDobInput(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 min-h-[44px]"
              />
            )}
          </div>

          {/* Mobile & Relationship */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Mobile Number
              </label>
              <input
                type="tel"
                maxLength={30}
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                placeholder="+92 300 1234567"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 min-h-[44px]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Relationship
              </label>
              <select
                value={relationship}
                onChange={(e) => setRelationship(e.target.value as RelationshipOption)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 min-h-[44px]"
              >
                {RELATIONSHIP_OPTIONS.map((rel) => (
                  <option key={rel} value={rel}>
                    {rel}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Reminder Time & Schedules */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Reminder Time
                </label>
                <input
                  type="time"
                  required
                  value={reminderTime}
                  onChange={(e) => setReminderTime(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm min-h-[44px]"
                />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 pb-2">
                Select one or more reminder alerts before the birthday.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {REMINDER_SCHEDULE_OPTIONS.map((opt) => {
                const selected = reminderSchedules.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleSchedule(opt.id)}
                    className={`px-3 py-2 rounded-xl text-xs font-medium border transition-colors min-h-[40px] ${
                      selected
                        ? 'bg-violet-700 border-violet-700 text-white'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-violet-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {reminderSchedules.includes('custom') && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Custom Date & Time
                </label>
                <input
                  type="datetime-local"
                  value={customReminderDateTime}
                  onChange={(e) => setCustomReminderDateTime(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm min-h-[44px]"
                />
              </div>
            )}
          </div>

          {/* Individual Custom Ringtone Assignment */}
          <div className="rounded-2xl border border-violet-200 dark:border-violet-900/70 bg-violet-50/50 dark:bg-violet-950/20 p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Music className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                  Individual Custom Ringtone
                </h3>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                  Dedicated exclusively to {fullName.trim() || 'this person'} (MP3, WAV, M4A).
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3.5 py-3">
              <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                {ringtoneId && !ringtoneRemoved
                  ? ringtoneName
                  : 'Default Celebration Chime'}
              </span>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleTogglePreview}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors min-h-[40px] ${
                    isPreviewPlaying
                      ? 'bg-pink-600 text-white hover:bg-pink-700'
                      : 'bg-violet-100 dark:bg-violet-900/50 text-violet-800 dark:text-violet-200 hover:bg-violet-200 dark:hover:bg-violet-900'
                  }`}
                >
                  {isPreviewPlaying ? (
                    <>
                      <Square className="w-3.5 h-3.5 fill-current" />
                      Stop Preview
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current" />
                      Play Preview
                    </>
                  )}
                </button>
              </div>
            </div>

            <input
              ref={audioInputRef}
              type="file"
              accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac"
              onChange={handleRingtoneChange}
              className="hidden"
            />

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => audioInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-violet-400 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 min-h-[40px]"
              >
                <Upload className="w-3.5 h-3.5" />
                {ringtoneId && !ringtoneRemoved ? 'Change Ringtone' : 'Upload Ringtone File'}
              </button>

              {ringtoneId && !ringtoneRemoved && (
                <button
                  type="button"
                  onClick={() => {
                    ringtonePlayer.stop();
                    setStagedRingtoneFile(null);
                    setRingtoneRemoved(true);
                    setRingtoneId('');
                    setRingtoneName('Default Celebration Chime');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-900 px-3.5 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 min-h-[40px]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove Ringtone
                </button>
              )}
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Personal Notes & Gift Ideas
            </label>
            <textarea
              rows={3}
              maxLength={1000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Favorite cake, gift ideas, or personal wishes..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
          </div>

          {/* Submit footer */}
          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[44px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-violet-700 via-purple-700 to-pink-600 hover:from-violet-800 hover:to-pink-700 text-white text-sm font-semibold shadow-sm disabled:opacity-60 min-h-[44px]"
            >
              {saving ? 'Saving...' : isNew ? 'Save Profile' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
