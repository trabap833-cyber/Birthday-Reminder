import { getRingtoneById } from './indexedDbMedia';

type StateListener = (playingKey: string | null) => void;

class RingtonePlayerEngine {
  private audio: HTMLAudioElement | null = null;
  private activeObjectUrl: string | null = null;
  private activeKey: string | null = null;
  private audioCtx: AudioContext | null = null;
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
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.activeKey = null;
    this.notify();
  }

  /**
   * Plays an arbitrary uploaded File/Blob (used inside Add/Edit modal before saving).
   */
  async playBlobPreview(key: string, blob: Blob): Promise<void> {
    this.stop();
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
   * Never plays another person's ringtone. Falls back to synthesized celebration chime if empty.
   */
  async playForPerson(
    birthdayId: string,
    ringtoneId: string,
    loop = false
  ): Promise<void> {
    this.stop();

    if (ringtoneId) {
      const record = await getRingtoneById(ringtoneId, birthdayId);
      if (record && record.blob) {
        const url = URL.createObjectURL(record.blob);
        this.activeObjectUrl = url;
        this.activeKey = birthdayId;
        this.notify();

        const audio = new Audio(url);
        audio.loop = loop;
        audio.onended = () => {
          if (!loop) this.stop();
        };
        audio.onerror = () => {
          this.stop();
        };
        this.audio = audio;
        await audio.play();
        return;
      }
    }

    // Fallback: Synthesized free celebration chime using Web Audio API
    this.activeKey = birthdayId;
    this.notify();
    this.playSynthesizedChime(loop);
  }

  private playSynthesizedChime(loop: boolean): void {
    const AudioContextCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) {
      this.stop();
      return;
    }

    const ctx = new AudioContextCtor();
    this.audioCtx = ctx;
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    const now = ctx.currentTime;

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.22);

      gain.gain.setValueAtTime(0.001, now + idx * 0.22);
      gain.gain.exponentialRampToValueAtTime(0.22, now + idx * 0.22 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.22 + 0.35);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.22);
      osc.stop(now + idx * 0.22 + 0.38);
    });

    const totalMs = notes.length * 220 + 450;
    this.chimeTimer = window.setTimeout(() => {
      if (this.activeKey === null) return;
      if (loop) {
        this.playSynthesizedChime(true);
      } else {
        this.stop();
      }
    }, totalMs);
  }
}

export const ringtonePlayer = new RingtonePlayerEngine();
