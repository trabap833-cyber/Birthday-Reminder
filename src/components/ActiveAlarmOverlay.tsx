import React from 'react';
import { motion } from 'motion/react';
import { AlarmClock, BellOff, Cake, Music } from 'lucide-react';
import type { ActiveReminderAlert } from '../types/birthday';
import { formatBirthdayDate } from '../lib/birthdayMath';
import { PersonAvatar } from './PersonAvatar';

interface ActiveAlarmOverlayProps {
  alert: ActiveReminderAlert;
  photoVersion: number;
  onStop: () => void;
  onSnooze: () => void;
}

export const ActiveAlarmOverlay: React.FC<ActiveAlarmOverlayProps> = ({
  alert,
  photoVersion,
  onStop,
  onSnooze,
}) => {
  const { birthday } = alert;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-gradient-to-br from-violet-950/95 via-purple-950/95 to-fuchsia-950/95 backdrop-blur-md p-6"
      role="alertdialog"
      aria-modal="true"
      aria-label={`Birthday alarm for ${birthday.fullName}`}
    >
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-md rounded-3xl bg-white/10 border border-white/20 backdrop-blur-xl text-white p-7 text-center shadow-2xl"
      >
        <div className="mx-auto w-fit mb-5">
          <PersonAvatar
            birthdayId={birthday.id}
            fullName={birthday.fullName}
            hasLocalPhoto={birthday.hasLocalPhoto}
            photoVersion={photoVersion}
            sizeClass="w-24 h-24"
            textSizeClass="text-3xl"
          />
        </div>

        <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-pink-200">
          <Cake className="w-4 h-4" />
          Birthday Reminder Alarm
        </p>

        <h2 className="mt-2 font-display text-3xl font-bold text-white">
          {birthday.fullName}
        </h2>

        <p className="mt-1.5 text-sm text-purple-100/90">
          {alert.triggerLabel}
        </p>
        <p className="mt-1 text-xs text-purple-200/75">
          {birthday.relationship} ·{' '}
          {formatBirthdayDate(birthday.birthMonth, birthday.birthDay, birthday.birthYear)}
        </p>

        <div className="mt-5 rounded-xl bg-black/25 border border-white/10 px-4 py-2.5 inline-flex items-center gap-2 text-xs text-pink-100">
          <Music className="w-4 h-4 shrink-0" />
          <span className="truncate max-w-[240px]">
            {birthday.ringtoneId ? birthday.ringtoneName : 'Default Celebration Chime'}
          </span>
        </div>

        <div className="mt-7 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={onSnooze}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white/15 hover:bg-white/25 border border-white/20 py-3.5 px-4 text-sm font-semibold text-white transition-colors min-h-[48px]"
          >
            <AlarmClock className="w-4 h-4" />
            Snooze 10m
          </button>

          <button
            type="button"
            onClick={onStop}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-pink-500 to-rose-500 hover:from-pink-600 hover:to-rose-600 py-3.5 px-4 text-sm font-bold text-white shadow-lg transition-all min-h-[48px]"
          >
            <BellOff className="w-4 h-4" />
            Stop Alarm
          </button>
        </div>
      </motion.div>
    </div>
  );
};
