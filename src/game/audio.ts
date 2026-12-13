class TacticalAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private lastTickAt = 0;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    try {
      if (this.ctx && this.ctx.state === 'closed') {
        this.ctx = null;
      }
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      this.ctx = null;
      return null;
    }
  }

  public unlock(): void {
    this.ensureContext();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(m: boolean): void {
    this.muted = m;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    try {
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + duration);
      }

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.onended = () => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch {
          // ignore disconnect errors
        }
      };
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // Never allow audio failures to interrupt game ticks
    }
  }

  public playUiClick(): void {
    this.playTone(540, 420, 0.055, 'triangle', 0.055);
  }

  public playFoundCapital(): void {
    this.playTone(220, 220, 0.18, 'triangle', 0.11, 0);
    this.playTone(330, 330, 0.22, 'triangle', 0.1, 0.07);
    this.playTone(440, 440, 0.34, 'sine', 0.1, 0.14);
  }

  public playOrderAttack(): void {
    this.playTone(260, 150, 0.11, 'sawtooth', 0.055);
    this.playTone(130, 88, 0.12, 'triangle', 0.08, 0.02);
  }

  public playCaptureTick(): void {
    const now = performance.now();
    if (now - this.lastTickAt < 95) return;
    this.lastTickAt = now;
    this.playTone(320 + Math.random() * 90, 260, 0.04, 'triangle', 0.025);
  }

  public playBuildStructure(kind: 'TOWN' | 'FORT' | 'PORT'): void {
    if (kind === 'FORT') {
      this.playTone(145, 78, 0.16, 'triangle', 0.12);
      this.playTone(215, 195, 0.12, 'sine', 0.06, 0.05);
    } else if (kind === 'PORT') {
      this.playTone(310, 460, 0.14, 'sine', 0.08);
      this.playTone(465, 580, 0.16, 'triangle', 0.06, 0.07);
    } else {
      this.playTone(290, 360, 0.11, 'triangle', 0.08);
      this.playTone(435, 520, 0.15, 'sine', 0.07, 0.06);
    }
  }

  public playCaravanGold(isRaid: boolean): void {
    if (isRaid) {
      this.playTone(587, 784, 0.09, 'triangle', 0.09, 0);
      this.playTone(784, 1046, 0.16, 'sine', 0.09, 0.065);
    } else {
      this.playTone(660, 880, 0.08, 'sine', 0.035, 0);
    }
  }

  public playFleetLaunch(): void {
    this.playTone(240, 340, 0.18, 'sine', 0.075, 0);
    this.playTone(360, 480, 0.22, 'triangle', 0.06, 0.08);
  }

  public playPactSigned(): void {
    this.playTone(392, 392, 0.15, 'sine', 0.075, 0);
    this.playTone(493.88, 493.88, 0.2, 'sine', 0.075, 0.08);
    this.playTone(587.33, 587.33, 0.28, 'triangle', 0.065, 0.16);
  }

  public playBetrayalHorn(): void {
    this.playTone(185, 165, 0.28, 'sawtooth', 0.075, 0);
    this.playTone(146.83, 130, 0.36, 'sawtooth', 0.085, 0.24);
  }

  public playVictory(): void {
    const notes = [261.63, 329.63, 392.0, 523.25];
    notes.forEach((n, idx) => {
      this.playTone(n, n, 0.32, 'triangle', 0.09, idx * 0.1);
    });
  }

  public playDefeat(): void {
    const notes = [293.66, 261.63, 220.0, 174.61];
    notes.forEach((n, idx) => {
      this.playTone(n, n * 0.96, 0.34, 'sawtooth', 0.06, idx * 0.12);
    });
  }

  public playSealTap(step: number): void {
    const scale = [392.0, 440.0, 493.88, 523.25, 587.33, 659.25, 783.99];
    const freq = scale[Math.max(0, Math.min(scale.length - 1, step - 1))];
    this.playTone(freq, freq * 1.004, 0.2, 'sine', 0.06, 0);
    this.playTone(freq * 2, freq * 2, 0.12, 'triangle', 0.028, 0.015);
  }

  public playAstrolabeStep(step: number): void {
    const harp = [523.25, 659.25, 783.99, 987.77, 1046.5];
    const freq = harp[Math.max(0, Math.min(harp.length - 1, step - 1))];
    this.playTone(freq, freq, 0.24, 'triangle', 0.075, 0);
    this.playTone(freq * 1.5, freq * 1.5, 0.16, 'sine', 0.032, 0.02);
  }

  public playAstrolabeError(): void {
    this.playTone(174.61, 138.59, 0.22, 'triangle', 0.08, 0);
  }

  public playSealUnlocked(sealNum: 1 | 2): void {
    const chord = sealNum === 1 ? [392.0, 493.88, 587.33, 783.99] : [440.0, 554.37, 659.25, 880.0];
    chord.forEach((n, idx) => {
      this.playTone(n, n, 0.42, 'triangle', 0.08, idx * 0.065);
      this.playTone(n * 2, n * 2, 0.26, 'sine', 0.025, idx * 0.065 + 0.02);
    });
  }

  public playVaultUnlocked(): void {
    const fanfare = [261.63, 329.63, 392.0, 523.25, 659.25, 783.99];
    fanfare.forEach((n, idx) => {
      this.playTone(n, n, 0.52, 'triangle', 0.095, idx * 0.075);
      this.playTone(n * 0.5, n * 0.5, 0.58, 'sine', 0.06, idx * 0.075);
    });
  }

  public playDivineSmite(): void {
    this.playTone(140, 42, 0.42, 'sawtooth', 0.12, 0);
    this.playTone(95, 36, 0.48, 'triangle', 0.14, 0.02);
    this.playTone(880, 220, 0.25, 'sine', 0.06, 0.03);
  }
}

export const audioEngine = new TacticalAudioEngine();
