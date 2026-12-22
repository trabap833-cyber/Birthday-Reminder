import React, { useEffect } from 'react';
import { motion } from 'motion/react';
import { AlarmClock, BellOff, Cake, Music, Phone, StickyNote, Volume2 } from 'lucide-react';
import type { ActiveReminderAlert } from '../types/birthday';
import { formatBirthdayDate } from '../lib/birthdayMath';
import { PersonAvatar } from './PersonAvatar';

interface ActiveAlarmOverlayProps {
  alert: ActiveReminderAlert;
  photoVersion: number;
  audioBlocked: boolean;
  onPlayAudioManually: () => void;
  onStop: () => void;
  onSnooze: () => void;
}

export const ActiveAlarmOverlay: React.FC<ActiveAlarmOverlayProps> = ({
  alert,
  photoVersion,
  audioBlocked,
  onPlayAudioManually,
  onStop,
  onSnooze,
}) => {
  const { birthday } = alert;

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('vibrate' in navigator)) return;
    try {
      navigator.vibrate([400, 200, 400, 200, 400]);
    } catch {
      // ignore unsupported vibrate
    }
    const vibTimer = window.setInterval(() => {
      try {
        navigator.vibrate([350, 200, 350]);
      } catch {
        // ignore
      }
    }, 2500);
    return () => {
      window.clearInterval(vibTimer);
      try {
        navigator.vibrate(0);
      } catch {
        // ignore
      }
    };
  }, [alert.dedupKey]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-gradient-to-br from-violet-950/95 via-purple-950/95 to-fuchsia-950/95 backdrop-blur-md p-4 sm:p-6 overflow-y-auto"
      role="alertdialog"
      aria-modal="true"
      aria-label={`Birthday alarm for ${birthday.fullName}`}
    >
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-white/10 border border-white/20 backdrop-blur-xl text-white p-6 sm:p-7 text-center shadow-2xl"
      >
        <div className="mx-auto w-fit mb-4">
          <PersonAvatar
            birthdayId={birthday.id}
            fullName={birthday.fullName}
            hasLocalPhoto={birthday.hasLocalPhoto}
            photoVersion={photoVersion}
            sizeClass="w-28 h-28"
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

        {birthday.nickname && (
          <p className="mt-0.5 text-sm text-pink-200/90">
            &ldquo;{birthday.nickname}&rdquo;
          </p>
        )}

        <p className="mt-2 text-sm font-medium text-purple-100">
          {alert.triggerLabel}
        </p>
        <p className="mt-1 text-xs text-purple-200/80">
          {birthday.relationship} ·{' '}
          {formatBirthdayDate(birthday.birthMonth, birthday.birthDay, birthday.birthYear)}
        </p>

        {(birthday.mobileNumber || birthday.notes) && (
          <div className="mt-4 rounded-2xl bg-black/25 border border-white/10 p-3.5 text-left space-y-2 text-xs text-purple-100">
            {birthday.mobileNumber && (
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 min-w-0 truncate">
                  <Phone className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  <span className="truncate">{birthday.mobileNumber}</span>
                </span>
                <a
                  href={`tel:${birthday.mobileNumber}`}
                  className="shrink-0 rounded-lg bg-emerald-500/90 hover:bg-emerald-500 px-2.5 py-1 font-semibold text-white"
                >
                  Call
                </a>
              </div>
            )}
            {birthday.notes && (
              <p className="flex items-start gap-2 leading-relaxed text-purple-100/90 whitespace-pre-wrap break-words">
                <StickyNote className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                <span>{birthday.notes}</span>
              </p>
            )}
          </div>
        )}

        <div className="mt-4 rounded-xl bg-black/25 border border-white/10 px-4 py-2.5 inline-flex items-center gap-2 text-xs text-pink-100">
          <Music className="w-4 h-4 shrink-0" />
          <span className="truncate max-w-[240px]">
            {birthday.ringtoneId ? birthday.ringtoneName : 'Default Celebration Chime'}
          </span>
        </div>

        {audioBlocked && (
          <button
            type="button"
            onClick={onPlayAudioManually}
            className="mt-4 w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold py-3 px-4 text-sm shadow-lg animate-pulse min-h-[46px]"
          >
            <Volume2 className="w-4 h-4" />
            Tap to Ring Alarm Sound
          </button>
        )}

        <div className="mt-6 grid grid-cols-2 gap-3">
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
