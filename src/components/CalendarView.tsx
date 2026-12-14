import React, { useMemo, useState } from 'react';
import { Cake, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import type { BirthdayProfile } from '../types/birthday';
import {
  getEffectiveBirthdayDayForYear,
  getMonthName,
} from '../lib/birthdayMath';
import { BirthdayCard } from './BirthdayCard';

interface CalendarViewProps {
  birthdays: BirthdayProfile[];
  photoVersion: number;
  playingKey: string | null;
  onToggleRingtone: (profile: BirthdayProfile) => void;
  onSelectProfile: (profile: BirthdayProfile) => void;
  onAddBirthday: () => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const CalendarView: React.FC<CalendarViewProps> = ({
  birthdays,
  photoVersion,
  playingKey,
  onToggleRingtone,
  onSelectProfile,
  onAddBirthday,
}) => {
  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth()); // 0-based
  const [selectedDay, setSelectedDay] = useState<number>(today.getDate());

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();

  // Map day-of-month -> birthdays occurring in the viewed month/year (respecting leap-year rules)
  const birthdaysByDay = useMemo(() => {
    const map = new Map<number, BirthdayProfile[]>();
    for (const b of birthdays) {
      if (b.birthMonth !== viewMonth + 1) continue;
      const effectiveDay = getEffectiveBirthdayDayForYear(b.birthMonth, b.birthDay, viewYear);
      const list = map.get(effectiveDay) ?? [];
      list.push(b);
      map.set(effectiveDay, list);
    }
    return map;
  }, [birthdays, viewMonth, viewYear]);

  const monthBirthdays = useMemo(() => {
    const entries: { day: number; profile: BirthdayProfile }[] = [];
    birthdaysByDay.forEach((list, day) => {
      list.forEach((p) => entries.push({ day, profile: p }));
    });
    return entries.sort((a, b) => a.day - b.day);
  }, [birthdaysByDay]);

  const selectedDayBirthdays = birthdaysByDay.get(selectedDay) ?? [];

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
    setSelectedDay(1);
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
    setSelectedDay(1);
  };

  const jumpToday = () => {
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    setSelectedDay(today.getDate());
  };

  const isViewingCurrentMonth =
    viewYear === today.getFullYear() && viewMonth === today.getMonth();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Monthly Grid */}
      <section className="lg:col-span-7 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-6">
        <div className="flex items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
              {getMonthName(viewMonth)} {viewYear}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {monthBirthdays.length} {monthBirthdays.length === 1 ? 'birthday' : 'birthdays'} this month
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {!isViewingCurrentMonth && (
              <button
                type="button"
                onClick={jumpToday}
                className="px-3 py-2 rounded-xl text-xs font-semibold text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/60 hover:bg-violet-100 min-h-[40px]"
              >
                Today
              </button>
            )}
            <button
              type="button"
              onClick={goPrevMonth}
              aria-label="Previous month"
              className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={goNextMonth}
              aria-label="Next month"
              className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Weekday Headers */}
        <div className="grid grid-cols-7 gap-1 mb-2 text-center">
          {WEEKDAYS.map((day) => (
            <div
              key={day}
              className="py-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400"
            >
              {day}
            </div>
          ))}
        </div>

        {/* Calendar Cells */}
        <div className="grid grid-cols-7 gap-1.5">
          {Array.from({ length: firstWeekday }).map((_, i) => (
            <div key={`empty-${i}`} className="aspect-square" />
          ))}

          {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((dayNum) => {
            const list = birthdaysByDay.get(dayNum) ?? [];
            const hasBday = list.length > 0;
            const isToday =
              isViewingCurrentMonth && dayNum === today.getDate();
            const isSelected = dayNum === selectedDay;

            return (
              <button
                key={dayNum}
                type="button"
                onClick={() => setSelectedDay(dayNum)}
                className={`relative aspect-square rounded-2xl flex flex-col items-center justify-center gap-0.5 text-sm font-mono-num transition-all min-h-[44px] ${
                  isSelected
                    ? 'bg-gradient-to-br from-violet-700 to-pink-600 text-white font-bold shadow-sm'
                    : isToday
                    ? 'bg-violet-100 dark:bg-violet-950/70 text-violet-900 dark:text-violet-200 font-bold border border-violet-300 dark:border-violet-700'
                    : hasBday
                    ? 'bg-pink-50 dark:bg-pink-950/30 text-slate-900 dark:text-slate-100 font-semibold border border-pink-200 dark:border-pink-900/60 hover:border-pink-400'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <span>{dayNum}</span>
                {hasBday && (
                  <span
                    className={`inline-flex items-center gap-0.5 text-[10px] leading-none ${
                      isSelected ? 'text-pink-100' : 'text-pink-600 dark:text-pink-400'
                    }`}
                  >
                    <Cake className="w-3 h-3" />
                    {list.length > 1 ? list.length : ''}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Selected Day & Monthly Events Panel */}
      <section className="lg:col-span-5 space-y-5">
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {getMonthName(viewMonth)} {selectedDay}, {viewYear}
            </h3>
            <button
              type="button"
              onClick={onAddBirthday}
              className="inline-flex items-center gap-1 rounded-xl bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 px-3 py-1.5 text-xs font-semibold min-h-[36px]"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </div>

          {selectedDayBirthdays.length > 0 ? (
            <div className="space-y-3">
              {selectedDayBirthdays.map((p) => (
                <BirthdayCard
                  key={p.id}
                  profile={p}
                  photoVersion={photoVersion}
                  isPlaying={playingKey === p.id}
                  onToggleRingtone={onToggleRingtone}
                  onSelect={onSelectProfile}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl overflow-hidden border border-slate-200/70 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 flex items-center gap-4">
              <img
                src="/src/assets/images/birthday_empty_calendar_1797151723623.jpg"
                alt="Empty date illustration"
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-xl object-cover shrink-0"
              />
              <div>
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  No birthdays on this date
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Tap another highlighted date or add a new birthday.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Upcoming events in viewed month */}
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
            All Birthdays in {getMonthName(viewMonth)}
          </h3>
          {monthBirthdays.length > 0 ? (
            <div className="space-y-3">
              {monthBirthdays.map(({ profile }) => (
                <BirthdayCard
                  key={profile.id}
                  profile={profile}
                  photoVersion={photoVersion}
                  isPlaying={playingKey === profile.id}
                  onToggleRingtone={onToggleRingtone}
                  onSelect={onSelectProfile}
                />
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No birthdays saved for {getMonthName(viewMonth)}.
            </p>
          )}
        </div>
      </section>
    </div>
  );
};
