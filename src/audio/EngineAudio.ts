/**
 * A small WebAudio engine. One noise source is the exhaust, one oscillator
 * is the mechanical whine, and both follow a 0..1 tachometer from the rig.
 * Nothing plays until a click or a key — browsers require that gesture.
 */

export class EngineAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseGain: GainNode | null = null;
  private tone: OscillatorNode | null = null;
  private toneGain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private winchGain: GainNode | null = null;
  muted = false;

  start(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const ctx = new AudioContext();
    const master = ctx.createGain();
    master.gain.value = 0.18;
    master.connect(ctx.destination);

    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.5;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 120;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.0001;
    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(master);
    noise.start();

    const tone = ctx.createOscillator();
    tone.type = 'sawtooth';
    tone.frequency.value = 40;
    const toneGain = ctx.createGain();
    toneGain.gain.value = 0.0001;
    tone.connect(toneGain);
    toneGain.connect(master);
    tone.start();

    const winch = ctx.createOscillator();
    winch.type = 'square';
    winch.frequency.value = 70;
    const winchGain = ctx.createGain();
    winchGain.gain.value = 0;
    winch.connect(winchGain);
    winchGain.connect(master);
    winch.start();

    this.ctx = ctx;
    this.master = master;
    this.noiseGain = noiseGain;
    this.tone = tone;
    this.toneGain = toneGain;
    this.filter = filter;
    this.winchGain = winchGain;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) this.master.gain.value = muted ? 0 : 0.18;
  }

  update(rpm: number, throttle: number, winching: boolean): void {
    if (!this.ctx || !this.filter || !this.noiseGain || !this.tone || !this.toneGain || !this.winchGain) return;
    const now = this.ctx.currentTime;
    const spun = Math.max(0, Math.min(1, rpm));
    this.filter.frequency.setTargetAtTime(70 + spun * 780, now, 0.05);
    this.noiseGain.gain.setTargetAtTime(spun <= 0 ? 0.0001 : 0.22 + Math.abs(throttle) * 0.28, now, 0.05);
    this.tone.frequency.setTargetAtTime(32 + spun * 90, now, 0.05);
    this.toneGain.gain.setTargetAtTime(spun <= 0 ? 0.0001 : 0.035 + spun * 0.04, now, 0.05);
    this.winchGain.gain.setTargetAtTime(winching ? 0.04 : 0, now, 0.08);
  }
}
