import type { BirthdayProfile, ReminderScheduleType } from '../types/birthday';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const SHORT_MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function getEffectiveBirthdayDayForYear(month: number, day: number, year: number): number {
  if (month === 2 && day === 29 && !isLeapYear(year)) {
    return 28; // Celebrate Feb 29 on Feb 28 in non-leap years
  }
  const daysInMonth = new Date(year, month, 0).getDate();
  return Math.min(day, daysInMonth);
}

export function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

export function getNextBirthdayDate(
  birthMonth: number,
  birthDay: number,
  fromDate: Date = new Date()
): Date {
  const today = startOfLocalDay(fromDate);
  const currentYear = today.getFullYear();

  const thisYearDay = getEffectiveBirthdayDayForYear(birthMonth, birthDay, currentYear);
  const candidateThisYear = new Date(currentYear, birthMonth - 1, thisYearDay, 0, 0, 0, 0);

  if (candidateThisYear.getTime() >= today.getTime()) {
    return candidateThisYear;
  }

  const nextYear = currentYear + 1;
  const nextYearDay = getEffectiveBirthdayDayForYear(birthMonth, birthDay, nextYear);
  return new Date(nextYear, birthMonth - 1, nextYearDay, 0, 0, 0, 0);
}

export function getDaysUntilBirthday(
  birthMonth: number,
  birthDay: number,
  fromDate: Date = new Date()
): number {
  const today = startOfLocalDay(fromDate);
  const next = getNextBirthdayDate(birthMonth, birthDay, today);
  const diffMs = next.getTime() - today.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

export function getTurningAge(birthYear: number, nextBirthday: Date): number | null {
  if (!birthYear || birthYear < 1900) return null;
  const age = nextBirthday.getFullYear() - birthYear;
  return age >= 0 ? age : null;
}

export function formatBirthdayDate(month: number, day: number, year?: number): string {
  const monthName = MONTH_NAMES[month - 1] ?? 'Jan';
  if (year && year >= 1900) {
    return `${monthName} ${day}, ${year}`;
  }
  return `${monthName} ${day}`;
}

export function formatShortBirthdayDate(month: number, day: number): string {
  const monthName = SHORT_MONTH_NAMES[month - 1] ?? 'Jan';
  return `${monthName} ${day}`;
}

export function getMonthName(monthIndexZeroBased: number): string {
  return MONTH_NAMES[monthIndexZeroBased] ?? '';
}

export function formatDaysRemainingLabel(days: number): string {
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return `${days} days left`;
}

export function formatLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface ComputedTrigger {
  scheduleType: ReminderScheduleType;
  triggerDate: Date;
  label: string;
  dedupKey: string;
}

export function computeReminderTriggersForProfile(
  profile: BirthdayProfile,
  referenceDate: Date = new Date()
): ComputedTrigger[] {
  const nextBday = getNextBirthdayDate(profile.birthMonth, profile.birthDay, referenceDate);
  const [hoursStr, minutesStr] = (profile.reminderTime || '09:00').split(':');
  const parsedHours = Number.parseInt(hoursStr, 10);
  const parsedMinutes = Number.parseInt(minutesStr, 10);
  const hours = Number.isNaN(parsedHours) ? 9 : Math.max(0, Math.min(23, parsedHours));
  const minutes = Number.isNaN(parsedMinutes) ? 0 : Math.max(0, Math.min(59, parsedMinutes));
  const timeKey = `${String(hours).padStart(2, '0')}${String(minutes).padStart(2, '0')}`;

  const triggers: ComputedTrigger[] = [];

  for (const schedule of profile.reminderSchedules) {
    if (schedule === 'custom') {
      if (profile.customReminderDateTime) {
        const parsed = new Date(profile.customReminderDateTime);
        if (!Number.isNaN(parsed.getTime())) {
          triggers.push({
            scheduleType: 'custom',
            triggerDate: parsed,
            label: `Custom reminder for ${profile.fullName}`,
            dedupKey: `${profile.id}_custom_${profile.customReminderDateTime}`,
          });
        }
      }
      continue;
    }

    const offsetDays =
      schedule === 'on_birthday'
        ? 0
        : schedule === '1_day_before'
        ? 1
        : schedule === '3_days_before'
        ? 3
        : 7;

    const triggerDate = new Date(
      nextBday.getFullYear(),
      nextBday.getMonth(),
      nextBday.getDate() - offsetDays,
      hours,
      minutes,
      0,
      0
    );

    const dateKey = formatLocalDateKey(triggerDate);
    const label =
      offsetDays === 0
        ? `Happy Birthday, ${profile.fullName}!`
        : `${profile.fullName}'s birthday is in ${offsetDays} ${offsetDays === 1 ? 'day' : 'days'}`;

    triggers.push({
      scheduleType: schedule,
      triggerDate,
      label,
      dedupKey: `${profile.id}_${schedule}_${dateKey}_${timeKey}`,
    });
  }

  return triggers;
}

export function parseDateOfBirthInput(dob: string, yearUnknown: boolean, month: number, day: number) {
  if (yearUnknown) {
    const mm = String(month).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    return {
      dateOfBirth: `--${mm}-${dd}`,
      birthMonth: month,
      birthDay: day,
      birthYear: 0,
    };
  }
  const [yStr, mStr, dStr] = dob.split('-');
  const y = Number.parseInt(yStr, 10);
  const m = Number.parseInt(mStr, 10);
  const d = Number.parseInt(dStr, 10);
  return {
    dateOfBirth: dob,
    birthMonth: m,
    birthDay: d,
    birthYear: Number.isNaN(y) ? 0 : y,
  };
}
