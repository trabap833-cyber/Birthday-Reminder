import React, { useRef, useState } from 'react';
import { Music, Play, Square, Trash2, Upload } from 'lucide-react';
import type { BirthdayProfile } from '../types/birthday';
import { deleteRingtonesForBirthday, savePersonRingtone } from '../lib/indexedDbMedia';
import { ringtonePlayer } from '../lib/ringtonePlayer';
import { syncRingtoneToNativeAndroid } from '../lib/androidBridge';
import { PersonAvatar } from './PersonAvatar';

interface RingtonesViewProps {
  birthdays: BirthdayProfile[];
  photoVersion: number;
  playingKey: string | null;
  onToggleRingtone: (profile: BirthdayProfile) => void;
  onUpdateProfile: (profile: BirthdayProfile) => Promise<void>;
}

export const RingtonesView: React.FC<RingtonesViewProps> = ({
  birthdays,
  photoVersion,
  playingKey,
  onToggleRingtone,
  onUpdateProfile,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const targetProfileRef = useRef<BirthdayProfile | null>(null);

  const triggerUploadFor = (profile: BirthdayProfile) => {
    targetProfileRef.current = profile;
    fileInputRef.current?.click();
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const profile = targetProfileRef.current;
    e.target.value = '';
    if (!file || !profile) return;

    if (!file.type.startsWith('audio/') && !/\.(mp3|wav|m4a|ogg|aac|flac)$/i.test(file.name)) {
      setErrorMsg('Please select an MP3, WAV, M4A, OGG, or AAC audio file.');
      return;
    }

    setErrorMsg(null);
    setBusyId(profile.id);
    ringtonePlayer.stop();

    try {
      const newRtId = `rt_${profile.id}_${Date.now()}`;
      await savePersonRingtone({
        ringtoneId: newRtId,
        birthdayId: profile.id,
        ownerId: profile.ownerId,
        mimeType: file.type || 'audio/mpeg',
        fileName: file.name,
        size: file.size,
        blob: file,
        updatedAt: Date.now(),
      });

      void syncRingtoneToNativeAndroid(newRtId, file.name, file);

      await onUpdateProfile({
        ...profile,
        ringtoneId: newRtId,
        ringtoneName: file.name,
        updatedAtMs: Date.now(),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to assign ringtone.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveRingtone = async (profile: BirthdayProfile) => {
    setBusyId(profile.id);
    ringtonePlayer.stop();
    try {
      await deleteRingtonesForBirthday(profile.id);
      await onUpdateProfile({
        ...profile,
        ringtoneId: '',
        ringtoneName: 'Default Celebration Chime',
        updatedAtMs: Date.now(),
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
        <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
          Individual Custom Ringtones
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
          Every person has an isolated ringtone slot saved locally in IndexedDB. Changing or playing one person&apos;s audio file never affects anyone else&apos;s alarm.
        </p>

        {errorMsg && (
          <div className="mt-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 p-3 text-xs text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac"
        onChange={handleFileSelected}
        className="hidden"
      />

      {birthdays.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          Add at least one birthday profile to assign custom ringtones.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {birthdays.map((profile) => {
            const isPlaying = playingKey === profile.id;
            const isBusy = busyId === profile.id;
            return (
              <div
                key={profile.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-center gap-3.5">
                  <PersonAvatar
                    birthdayId={profile.id}
                    fullName={profile.fullName}
                    hasLocalPhoto={profile.hasLocalPhoto}
                    photoVersion={photoVersion}
                    sizeClass="w-12 h-12"
                    textSizeClass="text-sm"
                  />
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      {profile.fullName}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {profile.relationship}
                    </p>
                    <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-violet-700 dark:text-violet-300 max-w-full">
                      <Music className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        {profile.ringtoneId
                          ? profile.ringtoneName
                          : 'Default Celebration Chime'}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onToggleRingtone(profile)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold min-h-[40px] ${
                      isPlaying
                        ? 'bg-pink-600 text-white hover:bg-pink-700'
                        : 'bg-violet-100 dark:bg-violet-950/70 text-violet-800 dark:text-violet-200 hover:bg-violet-200'
                    }`}
                  >
                    {isPlaying ? (
                      <>
                        <Square className="w-3.5 h-3.5 fill-current" />
                        Stop
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 fill-current" />
                        Play Preview
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => triggerUploadFor(profile)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {profile.ringtoneId ? 'Change' : 'Upload Audio'}
                  </button>

                  {profile.ringtoneId && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleRemoveRingtone(profile)}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 dark:border-rose-900/60 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 min-h-[40px]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
