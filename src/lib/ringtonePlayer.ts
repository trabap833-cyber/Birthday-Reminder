import { getRingtoneById } from './indexedDbMedia';

type StateListener = (playingKey: string | null) => void;

export interface PlayResult {
  started: boolean;
  blockedByBrowser: boolean;
}

class RingtonePlayerEngine {
  private audio: HTMLAudioElement | null = null;
  private activeObjectUrl: string | null = null;
  private activeKey: string | null = null;
  private audioCtx: AudioContext | null = null;
  private unlocked = false;
  private chimeTimer: number | null = null;
  private listeners = new Set<StateListener>();

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.activeKey);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    for (const listener of this.listeners) {
      listener(this.activeKey);
    }
  }

  getPlayingKey(): string | null {
    return this.activeKey;
  }

  private ensureAudioContext(): AudioContext | null {
    const AudioContextCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return null;
    if (!this.audioCtx || this.audioCtx.state === 'closed') {
      this.audioCtx = new AudioContextCtor();
    }
    return this.audioCtx;
  }

  /**
   * Call from any user gesture (tap/click) so later scheduled alarms
   * are allowed to play sound without browser autoplay blocking.
   */
  unlockAudio(): void {
    if (this.unlocked && this.audioCtx?.state === 'running') return;
    try {
      const ctx = this.ensureAudioContext();
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      // Play a tiny silent buffer to unlock iOS Safari & Chrome autoplay policy
      const buffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
      this.unlocked = true;
    } catch {
      // Ignore if environment forbids Web Audio
    }
  }

  stop(): void {
    if (this.audio) {
      this.audio.pause();
      this.audio.currentTime = 0;
      this.audio.src = '';
      this.audio = null;
    }
    if (this.activeObjectUrl) {
      URL.revokeObjectURL(this.activeObjectUrl);
      this.activeObjectUrl = null;
    }
    if (this.chimeTimer !== null) {
      window.clearTimeout(this.chimeTimer);
      this.chimeTimer = null;
    }
    this.activeKey = null;
    this.notify();
  }

  /**
   * Plays an arbitrary uploaded File/Blob (used inside Add/Edit modal before saving).
   */
  async playBlobPreview(key: string, blob: Blob): Promise<void> {
    this.stop();
    this.unlockAudio();
    const url = URL.createObjectURL(blob);
    this.activeObjectUrl = url;
    this.activeKey = key;
    this.notify();

    const audio = new Audio(url);
    audio.onended = () => {
      this.stop();
    };
    audio.onerror = () => {
      this.stop();
    };
    this.audio = audio;
    await audio.play();
  }

  /**
   * Strictly plays the ringtone mapped to `birthdayId` and `ringtoneId` from IndexedDB.
   * Falls back to synthesized celebration chime if empty or if custom audio fails.
   * Returns `{ started, blockedByBrowser }` so the alarm screen can prompt a manual tap if needed.
   */
  async playForPerson(
    birthdayId: string,
    ringtoneId: string,
    loop = false
  ): Promise<PlayResult> {
    this.stop();

    if (ringtoneId) {
      try {
        const record = await getRingtoneById(ringtoneId, birthdayId);
        if (record && record.blob) {
          const url = URL.createObjectURL(record.blob);
          this.activeObjectUrl = url;
          this.activeKey = birthdayId;
          this.notify();

          const audio = new Audio(url);
          audio.loop = loop;
          audio.volume = 1;
          audio.onended = () => {
            if (!loop) this.stop();
          };
          audio.onerror = () => {
            if (loop) {
              void this.playSynthesizedChime(birthdayId, true);
            } else {
              this.stop();
            }
          };
          this.audio = audio;
          try {
            await audio.play();
            return { started: true, blockedByBrowser: false };
          } catch (err) {
            const name = (err as { name?: string })?.name || '';
            if (name === 'NotAllowedError') {
              // Autoplay blocked: clean up audio element and try unlocked Web Audio chime
              this.stop();
              const chimeRes = await this.playSynthesizedChime(birthdayId, loop);
              if (chimeRes.started) return chimeRes;
              return { started: false, blockedByBrowser: true };
            }
            // Any other decode error falls back to synthesized chime
            this.stop();
            return this.playSynthesizedChime(birthdayId, loop);
          }
        }
      } catch {
        // Fall through to synthesized chime
      }
    }

    return this.playSynthesizedChime(birthdayId, loop);
  }

  private async playSynthesizedChime(
    birthdayId: string,
    loop: boolean
  ): Promise<PlayResult> {
    const ctx = this.ensureAudioContext();
    if (!ctx) {
      return { started: false, blockedByBrowser: true };
    }

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return { started: false, blockedByBrowser: true };
      }
    }

    if (ctx.state !== 'running') {
      return { started: false, blockedByBrowser: true };
    }

    this.activeKey = birthdayId;
    this.notify();
    this.scheduleChimeNotes(ctx, loop);
    return { started: true, blockedByBrowser: false };
  }

  private scheduleChimeNotes(ctx: AudioContext, loop: boolean): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    const now = ctx.currentTime;

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.22);

      gain.gain.setValueAtTime(0.001, now + idx * 0.22);
      gain.gain.exponentialRampToValueAtTime(0.28, now + idx * 0.22 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.22 + 0.35);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.22);
      osc.stop(now + idx * 0.22 + 0.38);
    });

    const totalMs = notes.length * 220 + 450;
    this.chimeTimer = window.setTimeout(() => {
      if (this.activeKey === null) return;
      if (loop && ctx.state === 'running') {
        this.scheduleChimeNotes(ctx, true);
      } else if (!loop) {
        this.stop();
      }
    }, totalMs);
  }
}

export const ringtonePlayer = new RingtonePlayerEngine();
