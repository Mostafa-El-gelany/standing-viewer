// Zero-dependency Web Audio synthesizer for crisp ICPC ceremony sound effects.

class SoundEngine {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.08,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);

    gain.gain.setValueAtTime(0.0001, ctx.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(volume, ctx.currentTime + delay + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + delay);
    osc.stop(ctx.currentTime + delay + duration + 0.02);
  }

  playTick(): void {
    this.playTone(520, 0.06, 'triangle', 0.04);
  }

  playAccepted(): void {
    this.playTone(523.25, 0.14, 'triangle', 0.08, 0);     // C5
    this.playTone(659.25, 0.14, 'triangle', 0.08, 0.07);  // E5
    this.playTone(783.99, 0.28, 'triangle', 0.09, 0.14);  // G5
  }

  playWrong(): void {
    this.playTone(220, 0.14, 'sawtooth', 0.045, 0);
    this.playTone(185, 0.22, 'sawtooth', 0.045, 0.09);
  }

  playFanfare(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.playTone(n, i === notes.length - 1 ? 0.55 : 0.16, 'triangle', 0.09, i * 0.1);
    });
  }
}

export const soundEngine = new SoundEngine();
