import React from 'react';
import {
  Cake,
  ExternalLink,
  Globe,
  Mail,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
} from 'lucide-react';
import type { AppAbout } from '../lib/aboutService';

interface AboutViewProps {
  about: AppAbout;
  isAdmin: boolean;
  onEditInAdmin: () => void;
}

export const AboutView: React.FC<AboutViewProps> = ({
  about,
  isAdmin,
  onEditInAdmin,
}) => {
  const initials = about.creatorName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'AA';

  const whatsappDigits = about.phone.replace(/\D/g, '');
  const hasContacts = Boolean(about.email || about.phone || about.websiteUrl);

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      {/* Main Creator Profile Card */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
        <div className="relative z-0 h-28 sm:h-36 overflow-hidden bg-gradient-to-br from-violet-800 via-purple-700 to-pink-600 p-5 flex items-start justify-end">
          {isAdmin && (
            <button
              type="button"
              onClick={onEditInAdmin}
              className="relative z-10 inline-flex items-center gap-1.5 rounded-xl bg-white/20 hover:bg-white/30 backdrop-blur-md border border-white/25 text-white px-3.5 py-2 text-xs font-semibold min-h-[38px]"
            >
              <Pencil className="w-3.5 h-3.5" />
              Edit About
            </button>
          )}
        </div>

        <div className="relative z-10 px-6 sm:px-8 pb-8">
          <div className="relative z-10 -mt-14 sm:-mt-16 mb-5 flex flex-col sm:flex-row sm:items-end gap-4">
            {about.photoDataUrl ? (
              <img
                src={about.photoDataUrl}
                alt={about.creatorName}
                referrerPolicy="no-referrer"
                className="relative z-10 w-28 h-28 sm:w-32 sm:h-32 rounded-3xl object-cover border-4 border-white dark:border-slate-900 shadow-lg bg-slate-100 dark:bg-slate-800 shrink-0"
              />
            ) : (
              <div className="relative z-10 w-28 h-28 sm:w-32 sm:h-32 rounded-3xl bg-gradient-to-br from-violet-600 to-pink-500 text-white font-display font-bold text-4xl flex items-center justify-center border-4 border-white dark:border-slate-900 shadow-lg shrink-0">
                {initials}
              </div>
            )}

            <div className="pb-1 min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-violet-600 dark:text-violet-400">
                About the Creator
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100 truncate">
                {about.creatorName}
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600 dark:text-slate-400">
                {about.creatorRole && <span>{about.creatorRole}</span>}
                {about.location && (
                  <span className="inline-flex items-center gap-1 text-xs">
                    <MapPin className="w-3.5 h-3.5 text-pink-500 shrink-0" />
                    {about.location}
                  </span>
                )}
              </div>
            </div>
          </div>

          {about.bio && (
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800 p-5">
              <p className="text-sm sm:text-[15px] text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap break-words">
                {about.bio}
              </p>
            </div>
          )}

          {hasContacts && (
            <div className="mt-6 space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Contact &amp; Links
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {about.email && (
                  <a
                    href={`mailto:${about.email}`}
                    className="flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-violet-400 dark:hover:border-violet-600 bg-white dark:bg-slate-950/50 p-4 transition-colors min-h-[56px]"
                  >
                    <div className="w-10 h-10 rounded-xl bg-violet-50 dark:bg-violet-950/70 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0">
                      <Mail className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Email
                      </p>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {about.email}
                      </p>
                    </div>
                  </a>
                )}

                {about.phone && (
                  <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50 p-4 min-h-[56px]">
                    <a
                      href={`tel:${about.phone}`}
                      className="flex items-center gap-3 min-w-0 flex-1"
                    >
                      <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                        <Phone className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Phone
                        </p>
                        <p className="text-sm font-semibold font-mono-num text-slate-900 dark:text-slate-100 truncate">
                          {about.phone}
                        </p>
                      </div>
                    </a>
                    {whatsappDigits.length >= 7 && (
                      <a
                        href={`https://wa.me/${whatsappDigits}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Message on WhatsApp"
                        className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shrink-0"
                      >
                        <MessageCircle className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                )}

                {about.websiteUrl && (
                  <a
                    href={about.websiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="sm:col-span-2 flex items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-pink-400 dark:hover:border-pink-600 bg-white dark:bg-slate-950/50 p-4 transition-colors min-h-[56px]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-pink-50 dark:bg-pink-950/70 text-pink-600 dark:text-pink-300 flex items-center justify-center shrink-0">
                        <Globe className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Website / Social
                        </p>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {about.websiteUrl}
                        </p>
                      </div>
                    </div>
                    <ExternalLink className="w-4 h-4 text-slate-400 shrink-0" />
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* App Summary Card */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex items-start gap-4">
        <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-violet-100 to-pink-100 dark:from-violet-950 dark:to-pink-950 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0">
          <Cake className="w-5 h-5" />
        </div>
        <div className="space-y-1">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Birthday Reminder
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Save birthday profiles with custom photos, notes, individual ringtones, and reminders that stay synced online with your account.
          </p>
        </div>
      </section>
    </div>
  );
};
