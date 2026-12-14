import React from 'react';
import { motion } from 'motion/react';
import { Cake, ChevronRight, Music, Square, Volume2 } from 'lucide-react';
import type { BirthdayProfile } from '../types/birthday';
import {
  formatDaysRemainingLabel,
  formatShortBirthdayDate,
  getDaysUntilBirthday,
  getNextBirthdayDate,
  getTurningAge,
} from '../lib/birthdayMath';
import { PersonAvatar } from './PersonAvatar';

interface BirthdayCardProps {
  profile: BirthdayProfile;
  photoVersion: number;
  isPlaying: boolean;
  onToggleRingtone: (profile: BirthdayProfile) => void;
  onSelect: (profile: BirthdayProfile) => void;
}

export const BirthdayCard: React.FC<BirthdayCardProps> = ({
  profile,
  photoVersion,
  isPlaying,
  onToggleRingtone,
  onSelect,
}) => {
  const daysLeft = getDaysUntilBirthday(profile.birthMonth, profile.birthDay);
  const nextBday = getNextBirthdayDate(profile.birthMonth, profile.birthDay);
  const turningAge = getTurningAge(profile.birthYear, nextBday);
  const isToday = daysLeft === 0;
  const isTomorrow = daysLeft === 1;

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className={`group rounded-2xl border transition-colors p-4 sm:p-5 flex items-center gap-4 cursor-pointer ${
        isToday
          ? 'bg-gradient-to-br from-violet-50 via-fuchsia-50/70 to-pink-50 dark:from-violet-950/60 dark:via-purple-950/40 dark:to-pink-950/40 border-violet-300 dark:border-violet-700'
          : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 hover:border-violet-300 dark:hover:border-violet-700'
      }`}
      onClick={() => onSelect(profile)}
    >
      <PersonAvatar
        birthdayId={profile.id}
        fullName={profile.fullName}
        hasLocalPhoto={profile.hasLocalPhoto}
        photoVersion={photoVersion}
        sizeClass="w-14 h-14 sm:w-16 sm:h-16"
        textSizeClass="text-lg"
      />

      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
            {profile.fullName}
            {profile.nickname ? (
              <span className="ml-1.5 text-xs font-normal text-slate-500 dark:text-slate-400">
                ({profile.nickname})
              </span>
            ) : null}
          </h3>
          <span
            className={`font-mono-num text-xs font-semibold whitespace-nowrap shrink-0 ${
              isToday
                ? 'text-pink-600 dark:text-pink-400'
                : isTomorrow
                ? 'text-violet-700 dark:text-violet-300'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {isToday ? 'Today' : formatDaysRemainingLabel(daysLeft)}
          </span>
        </div>

        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
          <span>{profile.relationship}</span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1">
            {isToday && <Cake className="w-3.5 h-3.5 text-pink-500" />}
            {formatShortBirthdayDate(profile.birthMonth, profile.birthDay)}
            {turningAge !== null ? ` · Turning ${turningAge}` : ''}
          </span>
        </div>

        <div className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
          <Music className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
          <span className="truncate">
            {profile.ringtoneId ? profile.ringtoneName : 'Default Celebration Chime'}
          </span>
        </div>
      </div>

      <div
        className="flex items-center gap-1 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => onToggleRingtone(profile)}
          aria-label={isPlaying ? `Stop ringtone for ${profile.fullName}` : `Play ringtone for ${profile.fullName}`}
          title={isPlaying ? 'Stop Preview' : 'Play Ringtone Preview'}
          className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center transition-colors ${
            isPlaying
              ? 'bg-pink-600 text-white hover:bg-pink-700'
              : 'bg-slate-100 dark:bg-slate-800 text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-950/60'
          }`}
        >
          {isPlaying ? <Square className="w-4 h-4 fill-current" /> : <Volume2 className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={() => onSelect(profile)}
          aria-label={`View ${profile.fullName} profile`}
          className="hidden sm:flex min-h-[44px] min-w-[36px] items-center justify-center rounded-xl text-slate-400 group-hover:text-violet-600 dark:group-hover:text-violet-400 transition-colors"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </motion.article>
  );
};
