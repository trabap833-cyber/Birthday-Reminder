import React, { useEffect, useMemo, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  Cake,
  CalendarClock,
  PartyPopper,
  Plus,
  Search,
  Sparkles,
  Users,
  Volume2,
  Square,
} from 'lucide-react';
import type { BirthdayProfile } from '../types/birthday';
import {
  formatBirthdayDate,
  formatDaysRemainingLabel,
  getDaysUntilBirthday,
  getNextBirthdayDate,
  getTurningAge,
} from '../lib/birthdayMath';
import { BirthdayCard } from './BirthdayCard';
import { PersonAvatar } from './PersonAvatar';

type FilterTab =
  | 'upcoming'
  | 'today'
  | 'tomorrow'
  | 'week'
  | 'month'
  | 'recent'
  | 'all';

interface DashboardViewProps {
  birthdays: BirthdayProfile[];
  photoVersion: number;
  playingKey: string | null;
  heroBannerSrc?: string;
  onToggleRingtone: (profile: BirthdayProfile) => void;
  onSelectProfile: (profile: BirthdayProfile) => void;
  onAddBirthday: () => void;
  onOpenCalendar: () => void;
}

const FILTER_TABS: { id: FilterTab; label: string }[] = [
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'today', label: 'Today' },
  { id: 'tomorrow', label: 'Tomorrow' },
  { id: 'week', label: 'This Week' },
  { id: 'month', label: 'This Month' },
  { id: 'recent', label: 'Recently Added' },
  { id: 'all', label: 'All' },
];

export const DashboardView: React.FC<DashboardViewProps> = ({
  birthdays,
  photoVersion,
  playingKey,
  heroBannerSrc,
  onToggleRingtone,
  onSelectProfile,
  onAddBirthday,
  onOpenCalendar,
}) => {
  const [activeTab, setActiveTab] = useState<FilterTab>('upcoming');
  const [searchQuery, setSearchQuery] = useState('');
  const [liveClockTick, setLiveClockTick] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setLiveClockTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const stats = useMemo(() => {
    const currentMonth = new Date().getMonth() + 1;
    const todayList: BirthdayProfile[] = [];
    const tomorrowList: BirthdayProfile[] = [];
    const weekList: BirthdayProfile[] = [];
    const monthList: BirthdayProfile[] = [];

    for (const p of birthdays) {
      const days = getDaysUntilBirthday(p.birthMonth, p.birthDay);
      if (days === 0) todayList.push(p);
      if (days === 1) tomorrowList.push(p);
      if (days >= 0 && days <= 7) weekList.push(p);
      if (p.birthMonth === currentMonth) monthList.push(p);
    }

    const upcomingSorted = [...birthdays].sort(
      (a, b) =>
        getDaysUntilBirthday(a.birthMonth, a.birthDay) -
        getDaysUntilBirthday(b.birthMonth, b.birthDay)
    );

    return {
      total: birthdays.length,
      todayList,
      tomorrowList,
      weekList,
      monthList,
      nextUpcoming: upcomingSorted[0] ?? null,
    };
  }, [birthdays]);

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const currentMonth = new Date().getMonth() + 1;

    let base = [...birthdays];

    if (activeTab === 'today') {
      base = base.filter((p) => getDaysUntilBirthday(p.birthMonth, p.birthDay) === 0);
    } else if (activeTab === 'tomorrow') {
      base = base.filter((p) => getDaysUntilBirthday(p.birthMonth, p.birthDay) === 1);
    } else if (activeTab === 'week') {
      base = base.filter((p) => {
        const d = getDaysUntilBirthday(p.birthMonth, p.birthDay);
        return d >= 0 && d <= 7;
      });
    } else if (activeTab === 'month') {
      base = base.filter((p) => p.birthMonth === currentMonth);
    } else if (activeTab === 'recent') {
      base.sort((a, b) => b.createdAtMs - a.createdAtMs);
    }

    if (activeTab !== 'recent') {
      base.sort(
        (a, b) =>
          getDaysUntilBirthday(a.birthMonth, a.birthDay) -
          getDaysUntilBirthday(b.birthMonth, b.birthDay)
      );
    }

    if (q) {
      base = base.filter(
        (p) =>
          p.fullName.toLowerCase().includes(q) ||
          p.nickname.toLowerCase().includes(q) ||
          p.relationship.toLowerCase().includes(q) ||
          p.notes.toLowerCase().includes(q) ||
          p.mobileNumber.includes(q)
      );
    }

    return base;
  }, [birthdays, activeTab, searchQuery]);

  const triggerCelebration = () => {
    void confetti({
      particleCount: 80,
      spread: 70,
      origin: { y: 0.6 },
      colors: ['#7c3aed', '#db2777', '#f59e0b', '#a855f7'],
    });
  };

  // Live countdown to next birthday
  const spotlightProfile = stats.todayList[0] ?? stats.nextUpcoming;
  const spotlightCountdown = useMemo(() => {
    if (!spotlightProfile) return '';
    const now = new Date(liveClockTick);
    const days = getDaysUntilBirthday(spotlightProfile.birthMonth, spotlightProfile.birthDay, now);
    if (days === 0) return 'Celebrating Today';
    const target = getNextBirthdayDate(spotlightProfile.birthMonth, spotlightProfile.birthDay, now);
    const diff = Math.max(0, target.getTime() - now.getTime());
    const d = Math.floor(diff / (1000 * 60 * 60 * 24));
    const h = Math.floor((diff / (1000 * 60 * 60)) % 24);
    const m = Math.floor((diff / (1000 * 60)) % 60);
    const s = Math.floor((diff / 1000) % 60);
    return `${d}d ${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  }, [spotlightProfile, liveClockTick]);

  return (
    <div className="space-y-6">
      {/* Spotlight Hero Card */}
      {spotlightProfile ? (
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-violet-950 via-purple-900 to-fuchsia-900 text-white border border-purple-800/50">
          <div className="absolute inset-0 opacity-30">
            <img
              src={heroBannerSrc || '/src/assets/images/birthday_hero_banner_1797151724300.jpg'}
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="absolute inset-0 bg-gradient-to-r from-violet-950/95 via-purple-950/85 to-purple-900/60" />

          <div className="relative z-10 p-5 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-center gap-4 sm:gap-5">
              <PersonAvatar
                birthdayId={spotlightProfile.id}
                fullName={spotlightProfile.fullName}
                hasLocalPhoto={spotlightProfile.hasLocalPhoto}
                photoVersion={photoVersion}
                sizeClass="w-16 h-16 sm:w-20 sm:h-20"
                textSizeClass="text-2xl"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-pink-200">
                  {stats.todayList.length > 0
                    ? `Today's Birthday Spotlight (${stats.todayList.length})`
                    : 'Next Birthday Countdown'}
                </p>
                <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-white truncate">
                  {spotlightProfile.fullName}
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-purple-100/85">
                  {spotlightProfile.relationship} ·{' '}
                  {formatBirthdayDate(
                    spotlightProfile.birthMonth,
                    spotlightProfile.birthDay,
                    spotlightProfile.birthYear
                  )}
                  {(() => {
                    const age = getTurningAge(
                      spotlightProfile.birthYear,
                      getNextBirthdayDate(spotlightProfile.birthMonth, spotlightProfile.birthDay)
                    );
                    return age !== null ? ` · Turning ${age}` : '';
                  })()}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-2xl bg-white/10 border border-white/15 backdrop-blur-md px-4 py-2.5">
                <p className="text-[11px] text-pink-200">Countdown</p>
                <p className="font-mono-num text-base sm:text-lg font-bold text-white">
                  {spotlightCountdown}
                </p>
              </div>

              <button
                type="button"
                onClick={() => onToggleRingtone(spotlightProfile)}
                className="inline-flex items-center gap-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 px-4 py-3 text-xs font-semibold text-white transition-colors min-h-[44px]"
              >
                {playingKey === spotlightProfile.id ? (
                  <>
                    <Square className="w-4 h-4 fill-current" />
                    Stop Ringtone
                  </>
                ) : (
                  <>
                    <Volume2 className="w-4 h-4" />
                    Play Ringtone
                  </>
                )}
              </button>

              {stats.todayList.length > 0 && (
                <button
                  type="button"
                  onClick={triggerCelebration}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 to-amber-400 hover:from-pink-600 hover:to-amber-500 text-slate-950 px-4 py-3 text-xs font-bold shadow-md transition-all min-h-[44px]"
                >
                  <PartyPopper className="w-4 h-4" />
                  Celebrate
                </button>
              )}
            </div>
          </div>
        </section>
      ) : (
        /* Empty Hero State */
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden grid grid-cols-1 md:grid-cols-12 items-stretch">
          <div className="md:col-span-5 h-52 md:h-auto overflow-hidden">
            <img
              src="/src/assets/images/birthday_empty_calendar_1797151723623.jpg"
              alt="Open planner notebook with birthday candle"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-center">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100 text-balance">
              Start your private birthday calendar
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-lg leading-relaxed">
              Add family members and friends with their photos, gift notes, multi-day reminder schedules, and individual custom ringtones stored offline on your device.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={onAddBirthday}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-700 to-pink-600 hover:from-violet-800 hover:to-pink-700 text-white px-5 py-3 text-sm font-semibold shadow-sm min-h-[46px]"
              >
                <Plus className="w-4 h-4" />
                Add First Birthday
              </button>
            </div>
          </div>
        </section>
      )}

      {/* 4-Column KPI Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => setActiveTab('all')}
          className="text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 hover:border-violet-300 dark:hover:border-violet-700 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Total Friends</span>
            <Users className="w-4 h-4 text-violet-600 dark:text-violet-400" />
          </div>
          <p className="mt-2 font-mono-num text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100">
            {stats.total}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('today')}
          className="text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 hover:border-pink-300 dark:hover:border-pink-700 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Today&apos;s Birthdays</span>
            <Cake className="w-4 h-4 text-pink-600 dark:text-pink-400" />
          </div>
          <p className="mt-2 font-mono-num text-2xl sm:text-3xl font-bold text-pink-600 dark:text-pink-400">
            {stats.todayList.length}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('week')}
          className="text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 hover:border-violet-300 dark:hover:border-violet-700 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>This Week</span>
            <Sparkles className="w-4 h-4 text-violet-600 dark:text-violet-400" />
          </div>
          <p className="mt-2 font-mono-num text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100">
            {stats.weekList.length}
          </p>
        </button>

        <button
          type="button"
          onClick={onOpenCalendar}
          className="text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 hover:border-violet-300 dark:hover:border-violet-700 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>This Month</span>
            <CalendarClock className="w-4 h-4 text-purple-600 dark:text-purple-400" />
          </div>
          <p className="mt-2 font-mono-num text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100">
            {stats.monthList.length}
          </p>
        </button>
      </section>

      {/* Search & Filter Toolbar */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name, nickname, relationship, or notes..."
              aria-label="Search birthday profiles"
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 min-h-[44px]"
            />
          </div>

          <button
            type="button"
            onClick={onAddBirthday}
            className="hidden sm:inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-700 to-pink-600 hover:from-violet-800 hover:to-pink-700 text-white px-4 py-2.5 text-sm font-semibold shadow-sm min-h-[44px] whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Birthday
          </button>
        </div>

        {/* Scrollable Filter Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {FILTER_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                  active
                    ? 'bg-violet-700 text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-violet-300'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Birthday Cards Grid */}
      {filteredList.length > 0 ? (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
          {filteredList.map((profile) => (
            <BirthdayCard
              key={profile.id}
              profile={profile}
              photoVersion={photoVersion}
              isPlaying={playingKey === profile.id}
              onToggleRingtone={onToggleRingtone}
              onSelect={onSelectProfile}
            />
          ))}
        </section>
      ) : (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            No matching birthdays in {FILTER_TABS.find((t) => t.id === activeTab)?.label}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {searchQuery
              ? 'Try clearing your search query or switching to All.'
              : 'Add a birthday or switch filter tabs to view other upcoming dates.'}
          </p>
          <div className="mt-4 flex justify-center gap-2">
            {activeTab !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('all');
                  setSearchQuery('');
                }}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold min-h-[40px]"
              >
                Show All ({birthdays.length})
              </button>
            )}
            <button
              type="button"
              onClick={onAddBirthday}
              className="px-4 py-2 rounded-xl bg-violet-700 text-white text-xs font-semibold min-h-[40px]"
            >
              Add Birthday
            </button>
          </div>
        </section>
      )}
    </div>
  );
};

void formatDaysRemainingLabel;
