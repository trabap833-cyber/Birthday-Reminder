import React, { useEffect, useState } from 'react';
import {
  Bell,
  Cake,
  Calendar,
  Edit3,
  MessageSquare,
  Music,
  Phone,
  Play,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { REMINDER_SCHEDULE_OPTIONS, type BirthdayProfile } from '../types/birthday';
import {
  formatBirthdayDate,
  formatDaysRemainingLabel,
  getDaysUntilBirthday,
  getNextBirthdayDate,
  getTurningAge,
} from '../lib/birthdayMath';
import { PersonAvatar } from './PersonAvatar';

interface ProfileDetailModalProps {
  profile: BirthdayProfile;
  photoVersion: number;
  isPlaying: boolean;
  onToggleRingtone: (profile: BirthdayProfile) => void;
  onEdit: (profile: BirthdayProfile) => void;
  onDelete: (profile: BirthdayProfile) => Promise<void>;
  onClose: () => void;
}

export const ProfileDetailModal: React.FC<ProfileDetailModalProps> = ({
  profile,
  photoVersion,
  isPlaying,
  onToggleRingtone,
  onEdit,
  onDelete,
  onClose,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [countdownText, setCountdownText] = useState('');

  const daysLeft = getDaysUntilBirthday(profile.birthMonth, profile.birthDay);
  const nextBday = getNextBirthdayDate(profile.birthMonth, profile.birthDay);
  const turningAge = getTurningAge(profile.birthYear, nextBday);

  useEffect(() => {
    const updateTick = () => {
      const now = new Date();
      const target = getNextBirthdayDate(profile.birthMonth, profile.birthDay, now);
      if (daysLeft === 0) {
        setCountdownText('Celebrating today');
        return;
      }
      const diffMs = Math.max(0, target.getTime() - now.getTime());
      const d = Math.floor(diffMs / (1000 * 60 * 60 * 24));
      const h = Math.floor((diffMs / (1000 * 60 * 60)) % 24);
      const m = Math.floor((diffMs / (1000 * 60)) % 60);
      const s = Math.floor((diffMs / 1000) % 60);
      setCountdownText(`${d}d ${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`);
    };
    updateTick();
    const id = window.setInterval(updateTick, 1000);
    return () => window.clearInterval(id);
  }, [profile.birthMonth, profile.birthDay, daysLeft]);

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await onDelete(profile);
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`${profile.fullName} profile`}
    >
      <div className="w-full sm:max-w-lg max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-6 pt-3 pb-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <span className="text-xs font-semibold text-violet-700 dark:text-violet-300">
            {profile.relationship}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Header summary */}
          <div className="flex items-center gap-4">
            <PersonAvatar
              birthdayId={profile.id}
              fullName={profile.fullName}
              hasLocalPhoto={profile.hasLocalPhoto}
              photoVersion={photoVersion}
              sizeClass="w-20 h-20"
              textSizeClass="text-2xl"
            />
            <div className="min-w-0">
              <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 truncate">
                {profile.fullName}
              </h2>
              {profile.nickname && (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Nickname: {profile.nickname}
                </p>
              )}
              <p className="mt-1 text-xs font-mono-num font-semibold text-pink-600 dark:text-pink-400">
                {formatDaysRemainingLabel(daysLeft)} · {countdownText}
              </p>
            </div>
          </div>

          {/* Birthday Info */}
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800 p-4 space-y-2.5 text-sm">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400">
                <Calendar className="w-4 h-4" /> Date of Birth
              </span>
              <span className="font-semibold">
                {formatBirthdayDate(profile.birthMonth, profile.birthDay, profile.birthYear)}
              </span>
            </div>

            {turningAge !== null && (
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400">
                  <Cake className="w-4 h-4" /> Next Milestone
                </span>
                <span className="font-semibold">Turning {turningAge}</span>
              </div>
            )}

            {profile.birthMonth === 2 && profile.birthDay === 29 && (
              <p className="text-xs text-violet-700 dark:text-violet-300">
                Leap-year birthday: observed on Feb 28 in non-leap years and Feb 29 in leap years.
              </p>
            )}
          </div>

          {/* Contact */}
          {profile.mobileNumber && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Mobile Number</p>
                <p className="text-sm font-semibold font-mono-num mt-0.5">{profile.mobileNumber}</p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={`tel:${profile.mobileNumber}`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-violet-100 dark:bg-violet-950/60 text-violet-800 dark:text-violet-200 px-3 py-2 text-xs font-semibold min-h-[40px]"
                >
                  <Phone className="w-3.5 h-3.5" />
                  Call
                </a>
                <a
                  href={`sms:${profile.mobileNumber}?body=${encodeURIComponent(`Happy Birthday, ${profile.fullName}!`)}`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-pink-100 dark:bg-pink-950/60 text-pink-800 dark:text-pink-200 px-3 py-2 text-xs font-semibold min-h-[40px]"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Wish
                </a>
              </div>
            </div>
          )}

          {/* Ringtone Card */}
          <div className="rounded-2xl border border-violet-200 dark:border-violet-900/60 bg-violet-50/50 dark:bg-violet-950/20 p-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-violet-700 dark:text-violet-300 flex items-center gap-1.5">
                <Music className="w-3.5 h-3.5" /> Assigned Ringtone
              </p>
              <p className="mt-1 text-sm font-medium truncate">
                {profile.ringtoneId ? profile.ringtoneName : 'Default Celebration Chime'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onToggleRingtone(profile)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold min-h-[44px] shrink-0 ${
                isPlaying
                  ? 'bg-pink-600 text-white hover:bg-pink-700'
                  : 'bg-violet-700 text-white hover:bg-violet-800'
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
          </div>

          {/* Reminder Preferences */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
              <Bell className="w-3.5 h-3.5" /> Reminder Schedule · {profile.reminderTime}
            </p>
            <p className="text-sm text-slate-800 dark:text-slate-200">
              {profile.reminderSchedules
                .map(
                  (id) =>
                    REMINDER_SCHEDULE_OPTIONS.find((opt) => opt.id === id)?.label || id
                )
                .join(' · ')}
            </p>
          </div>

          {/* Notes */}
          {profile.notes && (
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                Personal Notes
              </p>
              <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed rounded-xl bg-slate-50 dark:bg-slate-800/50 p-3.5">
                {profile.notes}
              </p>
            </div>
          )}

          {/* Actions */}
          {confirmDelete ? (
            <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 p-4 space-y-3">
              <p className="text-xs font-medium text-rose-800 dark:text-rose-200">
                Delete {profile.fullName}&apos;s profile, local photo, and custom ringtone permanently?
              </p>
              <div className="flex items-center gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 min-h-[40px]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleConfirmDelete}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white min-h-[40px]"
                >
                  {deleting ? 'Deleting...' : 'Confirm Delete'}
                </button>
              </div>
            </div>
          ) : (
            <div className="pt-2 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-900/70 px-4 py-2.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 min-h-[44px]"
              >
                <Trash2 className="w-4 h-4" />
                Delete Profile
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(profile);
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-violet-700 hover:bg-violet-800 text-white px-5 py-2.5 text-sm font-semibold min-h-[44px]"
              >
                <Edit3 className="w-4 h-4" />
                Edit Profile
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
