import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Cake } from 'lucide-react';

interface SplashScreenProps {
  logoSrc?: string;
  developerName?: string;
  onComplete: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  logoSrc,
  developerName,
  onComplete,
}) => {
  const [secondsLeft, setSecondsLeft] = useState(5);

  useEffect(() => {
    const startTime = Date.now();
    const durationMs = 5000;

    const timer = window.setTimeout(() => {
      onComplete();
    }, durationMs);

    const tick = window.setInterval(() => {
      const elapsed = Date.now() - startTime;
      const remaining = Math.max(0, Math.ceil((durationMs - elapsed) / 1000));
      setSecondsLeft(remaining);
    }, 200);

    return () => {
      window.clearTimeout(timer);
      window.clearInterval(tick);
    };
  }, [onComplete]);

  return (
    <motion.div
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.4 }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-between overflow-hidden bg-gradient-to-br from-violet-950 via-purple-900 to-fuchsia-900 text-white px-6 py-12"
      role="dialog"
      aria-label="Birthday Reminder Splash Intro"
    >
      {/* Ambient soft radial highlight */}
      <div
        className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[520px] h-[520px] rounded-full opacity-35 blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(244,114,182,0.55) 0%, rgba(139,92,246,0.2) 55%, transparent 75%)',
        }}
      />

      <div className="h-6" />

      <div className="relative z-10 flex flex-col items-center text-center max-w-md">
        <motion.div
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
          className="w-24 h-24 rounded-3xl bg-white/10 border border-white/20 backdrop-blur-md flex items-center justify-center shadow-2xl shadow-purple-950/50 mb-8"
        >
          <img
            src={logoSrc || '/pwa-192x192.png'}
            alt="Birthday Reminder Emblem"
            referrerPolicy="no-referrer"
            className="w-20 h-20 rounded-2xl object-cover"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
          <Cake className="w-10 h-10 text-pink-200 absolute -z-10" />
        </motion.div>

        <motion.h1
          initial={{ y: 18, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.25, duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
          className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-white"
        >
          Birthday Reminder
        </motion.h1>

        <motion.p
          initial={{ y: 16, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.55, duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
          className="mt-4 text-sm sm:text-base text-purple-100/85 max-w-xs"
        >
          Private celebrations, custom ringtones, and smart online alarms.
        </motion.p>

        <motion.div
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.9, duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          className="mt-10 px-6 py-4 rounded-2xl bg-white/10 border border-white/15 backdrop-blur-md"
        >
          <p className="text-xs font-medium text-pink-200/90 tracking-wide">
            Developed by
          </p>
          <p className="mt-1 font-display text-2xl sm:text-3xl font-semibold bg-gradient-to-r from-white via-pink-100 to-violet-200 bg-clip-text text-transparent">
            {developerName?.trim() || 'Ali Akbar'}
          </p>
        </motion.div>
      </div>

      {/* 5-second progress bar */}
      <div className="relative z-10 w-full max-w-xs flex flex-col items-center gap-2.5">
        <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 5, ease: 'linear' }}
            style={{ transformOrigin: 'left center' }}
            className="h-full w-full bg-gradient-to-r from-violet-300 via-pink-300 to-amber-200"
          />
        </div>
        <p className="text-xs font-mono-num text-purple-200/80">
          Opening in {secondsLeft}s
        </p>
      </div>
    </motion.div>
  );
};
