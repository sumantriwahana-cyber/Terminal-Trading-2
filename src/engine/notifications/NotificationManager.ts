export type SoundType = 'PRICE_ALERT' | 'STRONG_BUY' | 'STRONG_SELL' | 'CONNECTION_LOST';

class NotificationManager {
  private ctx: AudioContext | null = null;
  private muted = false;
  private volume = 0.45;
  private unlocked = false;

  unlockAudio() {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    this.unlocked = true;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  setVolume(vol: number) {
    this.volume = Math.min(1, Math.max(0, vol));
  }

  getVolume(): number {
    return this.volume;
  }

  playSound(type: SoundType) {
    if (this.muted || this.volume <= 0 || typeof window === 'undefined') return;
    if (!this.unlocked) {
      this.unlockAudio();
    }
    if (!this.ctx || this.ctx.state === 'suspended') return;

    const now = this.ctx.currentTime;
    const playTone = (freq: number, startOffset: number, duration: number, wave: OscillatorType = 'sine') => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.01, this.volume * 0.25), now + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    switch (type) {
      case 'PRICE_ALERT':
        playTone(880, 0, 0.14, 'triangle');
        playTone(1174.66, 0.12, 0.18, 'triangle');
        break;
      case 'STRONG_BUY':
        playTone(523.25, 0, 0.12, 'sine');
        playTone(659.25, 0.1, 0.12, 'sine');
        playTone(783.99, 0.2, 0.22, 'sine');
        break;
      case 'STRONG_SELL':
        playTone(659.25, 0, 0.12, 'sawtooth');
        playTone(523.25, 0.1, 0.12, 'sawtooth');
        playTone(392.0, 0.2, 0.22, 'sawtooth');
        break;
      case 'CONNECTION_LOST':
        playTone(330, 0, 0.18, 'square');
        playTone(220, 0.2, 0.25, 'square');
        break;
    }
  }
}

export const notificationManager = new NotificationManager();
