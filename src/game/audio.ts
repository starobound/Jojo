export type MusicMood = 'off' | 'title' | 'explore' | 'battle' | 'finale';

interface MoodDef {
  bpm: number;
  /** [rootMidi, minor?] per bar */
  bars: Array<[number, boolean]>;
  bassWave: OscillatorType;
  arpEvery: number;
  drums: boolean;
  level: number;
}

const MOODS: Record<Exclude<MusicMood, 'off'>, MoodDef> = {
  title: {
    bpm: 78,
    bars: [[57, true], [53, false], [48, false], [55, false]],
    bassWave: 'sine',
    arpEvery: 2,
    drums: false,
    level: 0.9,
  },
  explore: {
    bpm: 96,
    bars: [[57, true], [50, true], [53, false], [52, false]],
    bassWave: 'triangle',
    arpEvery: 1,
    drums: false,
    level: 1,
  },
  battle: {
    bpm: 144,
    bars: [[45, true], [45, true], [41, false], [43, false]],
    bassWave: 'sawtooth',
    arpEvery: 1,
    drums: true,
    level: 1.1,
  },
  finale: {
    bpm: 132,
    bars: [[50, true], [46, false], [53, false], [48, false]],
    bassWave: 'sawtooth',
    arpEvery: 1,
    drums: true,
    level: 1.2,
  },
};

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private lastTickTime = 0;

  // ---- procedural music state ----
  private musicMood: MusicMood = 'off';
  private musicGain: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private reverbIn: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private musicTimer: number | null = null;
  private nextStepTime = 0;
  private musicStep = 0;
  private muffled = false;
  private unlockBound = false;

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.haltMusicScheduler();
    } else if (this.musicMood !== 'off') {
      const m = this.musicMood;
      this.musicMood = 'off';
      this.setMusicMood(m);
    }
  }

  private bindUnlock(): void {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;
    const unlock = () => {
      if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
  }

  private buildMusicBus(ctx: AudioContext): void {
    if (this.musicGain) return;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 16000;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    filter.connect(gain);
    gain.connect(ctx.destination);

    // Generated stereo reverb impulse (~2s decaying noise)
    const len = Math.floor(ctx.sampleRate * 2);
    const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = impulse.getChannelData(c);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
      }
    }
    const conv = ctx.createConvolver();
    conv.buffer = impulse;
    const wet = ctx.createGain();
    wet.gain.value = 0.32;
    const send = ctx.createGain();
    send.gain.value = 1;
    send.connect(conv);
    conv.connect(wet);
    wet.connect(filter);

    const nbuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = nbuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    this.musicFilter = filter;
    this.musicGain = gain;
    this.reverbIn = send;
    this.noiseBuf = nbuf;
  }

  /** Switch the background score. Safe to call every frame. */
  public setMusicMood(mood: MusicMood): void {
    if (mood === this.musicMood && (mood === 'off' || this.musicTimer !== null)) return;
    this.musicMood = mood;
    if (mood === 'off') {
      this.fadeOutMusic();
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) return; // muted or unsupported; remembered for later
    this.bindUnlock();
    this.buildMusicBus(ctx);
    if (this.musicGain) {
      const g = this.musicGain.gain;
      g.cancelScheduledValues(ctx.currentTime);
      g.setValueAtTime(g.value, ctx.currentTime);
      g.linearRampToValueAtTime(0.2 * MOODS[mood].level, ctx.currentTime + 0.8);
    }
    this.musicStep = 0;
    this.nextStepTime = ctx.currentTime + 0.1;
    if (this.musicTimer === null) {
      this.musicTimer = window.setInterval(() => this.scheduleMusic(), 50);
    }
  }

  /** Muffle the score (time stop, pause menus). */
  public setMusicMuffled(on: boolean): void {
    if (on === this.muffled) return;
    this.muffled = on;
    if (!this.ctx || !this.musicFilter) return;
    const f = this.musicFilter.frequency;
    f.cancelScheduledValues(this.ctx.currentTime);
    f.setValueAtTime(f.value, this.ctx.currentTime);
    f.exponentialRampToValueAtTime(on ? 420 : 16000, this.ctx.currentTime + (on ? 0.25 : 0.5));
  }

  private haltMusicScheduler(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.ctx && this.musicGain) {
      this.musicGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.musicGain.gain.setValueAtTime(0, this.ctx.currentTime);
    }
  }

  private fadeOutMusic(): void {
    if (this.ctx && this.musicGain) {
      const g = this.musicGain.gain;
      g.cancelScheduledValues(this.ctx.currentTime);
      g.setValueAtTime(g.value, this.ctx.currentTime);
      g.linearRampToValueAtTime(0, this.ctx.currentTime + 0.6);
    }
    if (this.musicTimer !== null) {
      const t = this.musicTimer;
      window.setTimeout(() => {
        if (this.musicMood === 'off' && this.musicTimer === t) {
          clearInterval(t);
          this.musicTimer = null;
        }
      }, 700);
    }
  }

  private scheduleMusic(): void {
    const ctx = this.ctx;
    if (!ctx || this.musicMood === 'off' || this.muted) return;
    if (ctx.state !== 'running') {
      this.nextStepTime = ctx.currentTime + 0.1;
      return;
    }
    const def = MOODS[this.musicMood];
    const stepDur = 60 / def.bpm / 4;
    while (this.nextStepTime < ctx.currentTime + 0.25) {
      this.playMusicStep(ctx, def, this.musicStep, this.nextStepTime, stepDur);
      this.nextStepTime += stepDur;
      this.musicStep = (this.musicStep + 1) % (16 * def.bars.length);
    }
  }

  private midiHz(m: number): number {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  private tone(
    ctx: AudioContext,
    type: OscillatorType,
    freq: number,
    t: number,
    attack: number,
    dur: number,
    vol: number,
    wet = 0.4,
  ): void {
    if (!this.musicFilter || !this.reverbIn) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.musicFilter);
    if (wet > 0) {
      const w = ctx.createGain();
      w.gain.value = wet;
      g.connect(w);
      w.connect(this.reverbIn);
    }
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private playMusicStep(
    ctx: AudioContext,
    def: MoodDef,
    step: number,
    t: number,
    stepDur: number,
  ): void {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const [root, minor] = def.bars[bar];
    const third = minor ? 3 : 4;
    const chord = [0, third, 7, 12, 12 + third, 19];

    // Pad swell at the top of each bar
    if (s === 0) {
      const barDur = stepDur * 16;
      for (const iv of [0, third, 7]) {
        this.tone(ctx, 'triangle', this.midiHz(root + iv), t, barDur * 0.4, barDur * 1.05, 0.05, 0.6);
        this.tone(ctx, 'sine', this.midiHz(root + iv) * 1.004, t, barDur * 0.4, barDur * 1.05, 0.04, 0.6);
      }
    }

    // Bass
    const bassHits = def.drums ? [0, 3, 6, 8, 10, 12, 14] : [0, 6, 8, 14];
    if (bassHits.includes(s)) {
      this.tone(ctx, def.bassWave, this.midiHz(root - 12), t, 0.01, stepDur * (def.drums ? 1.6 : 3), def.drums ? 0.1 : 0.14, 0.05);
    }

    // Arpeggio pluck
    if (s % def.arpEvery === 0) {
      const pattern = [0, 2, 1, 3, 2, 4, 3, 5, 4, 2, 3, 1, 2, 0, 1, 3];
      const note = root + 12 + chord[pattern[s] % chord.length];
      const accent = s % 4 === 0 ? 1.25 : 1;
      this.tone(ctx, def.drums ? 'square' : 'triangle', this.midiHz(note), t, 0.005, stepDur * 2.4, 0.045 * accent, 0.5);
    }

    if (!def.drums || !this.noiseBuf) return;

    // Kick on 4-on-floor
    if (s % 4 === 0) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.frequency.setValueAtTime(150, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.12);
      g.gain.setValueAtTime(0.38, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      osc.connect(g);
      g.connect(this.musicFilter!);
      osc.start(t);
      osc.stop(t + 0.25);
    }
    // Snare on 2 and 4, hats on offbeats
    const isSnare = s === 4 || s === 12;
    const isHat = s % 2 === 0 && !isSnare;
    if (isSnare || isHat) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filt = ctx.createBiquadFilter();
      filt.type = isSnare ? 'bandpass' : 'highpass';
      filt.frequency.value = isSnare ? 1800 : 7000;
      const g = ctx.createGain();
      g.gain.setValueAtTime(isSnare ? 0.22 : 0.07, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (isSnare ? 0.16 : 0.05));
      src.connect(filt);
      filt.connect(g);
      g.connect(this.musicFilter!);
      if (isSnare && this.reverbIn) g.connect(this.reverbIn);
      src.start(t);
      src.stop(t + 0.2);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public playStandCryPunch(heavy = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const jitter = 0.9 + Math.random() * 0.2;

    // Punch impact thump
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = heavy ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime((heavy ? 190 : 285) * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(heavy ? 36 : 58, now + (heavy ? 0.24 : 0.1));
    gain.gain.setValueAtTime(heavy ? 0.22 : 0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.26 : 0.11));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (heavy ? 0.28 : 0.12));

    // Formant-filtered "ORA/MUDA" vocal snap overtone
    const vOsc = ctx.createOscillator();
    const formant = ctx.createBiquadFilter();
    const vGain = ctx.createGain();
    vOsc.type = 'sawtooth';
    vOsc.frequency.setValueAtTime((heavy ? 130 : 195) * jitter, now);
    vOsc.frequency.linearRampToValueAtTime(140 * jitter, now + 0.08);
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(heavy ? 780 : 1120, now);
    formant.Q.setValueAtTime(3.2, now);
    vGain.gain.setValueAtTime(0.08, now);
    vGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    vOsc.connect(formant);
    formant.connect(vGain);
    vGain.connect(ctx.destination);
    vOsc.start(now);
    vOsc.stop(now + 0.1);
  }

  public playPropertySwap(secondStep = true): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = secondStep ? [330, 493.88, 659.25, 987.77] : [440, 587.33];

    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.045;
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * (secondStep ? 1.18 : 1.05), t + 0.16);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  public playMenacingPose(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // JoJo-style dramatic brass minor-9th stab + sub rumble ("ゴゴゴゴ")
    const freqs = [110, 164.81, 233.08, 293.66, 392.0];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f * 0.94, now);
      osc.frequency.exponentialRampToValueAtTime(f * 1.02, now + 0.14);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1600, now);
      filter.frequency.exponentialRampToValueAtTime(420, now + 0.58);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(idx === 0 ? 0.14 : 0.08, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.65);
    });
  }

  public playClockRewindAnomaly(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [880, 740, 622, 523];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.09;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.09, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  public playLieMaterialize(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(380, now + 0.25);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playToBeContinuedRiff(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Crisp plucked acoustic-guitar-style E-minor cliffhanger cadence
    const notes = [329.63, 392.0, 493.88, 659.25, 587.33, 493.88];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.11;
      osc.frequency.setValueAtTime(f, t);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2400, t);
      filter.frequency.exponentialRampToValueAtTime(550, t + 0.36);
      gain.gain.setValueAtTime(0.13, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  public playShatter(large = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const duration = large ? 0.36 : 0.2;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.35));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(large ? 620 : 1200, now);
    filter.Q.setValueAtTime(1.2, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(large ? 0.25 : 0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  public playTimeStopStart(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(440, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.68);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.75);
  }

  public playTimeStopTick(nowMs: number): void {
    if (nowMs - this.lastTickTime < 460) return;
    this.lastTickTime = nowMs;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1400, now);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.04);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public playTimeStopResume(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(75, now);
    osc.frequency.exponentialRampToValueAtTime(580, now + 0.24);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playRoadRollerDrop(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.linearRampToValueAtTime(52, now + 0.45);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.55);
  }

  public playDash(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.14);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playHurt(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.18);
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);
  }
}
