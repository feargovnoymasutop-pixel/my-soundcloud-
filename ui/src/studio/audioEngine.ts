import type { ChannelId, FxParams, PatternSlot, StepPattern, SynthEngineId, VelocityMap } from './presets';

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Asymmetric soft-clipper curve inspired by FL Soft Clipper (warm odd+even harmonics). */
function makeSoftClipCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const buf = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buf);
  const drive = 1 + amount * 14;
  for (let i = 0; i < samples; i += 1) {
    const x = (i * 2) / samples - 1;
    const biased = x + amount * 0.08 * x * x;
    curve[i] = Math.tanh(biased * drive) / Math.tanh(drive * 0.92);
  }
  return curve;
}

/** Richer, cleaner stereo hall IR with early reflections and subtle stereo decorrelation. */
function createReverbIR(ctx: BaseAudioContext, seconds = 2.6, decay = 2.5): AudioBuffer {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.floor(rate * seconds));
  const buf = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch += 1) {
    const data = buf.getChannelData(ch);
    let seed = ch === 0 ? 1234567 : 87654321;
    let lp = 0;
    for (let i = 0; i < len; i += 1) {
      seed = (seed * 16807) % 2147483647;
      const white = seed / 1073741824 - 1;
      // Gentle low-pass damping so tail sounds warm, not metallic
      lp += (white - lp) * 0.36;
      const fadeIn = i < rate * 0.014 ? i / (rate * 0.014) : 1;
      const env = Math.pow(1 - i / len, decay);
      data[i] = lp * env * fadeIn;
    }
  }
  return buf;
}

function createNoiseBuffer(ctx: BaseAudioContext, seconds = 1.2): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
  return buf;
}

function triggerChannel(
  ctx: BaseAudioContext,
  dest: AudioNode,
  noiseBuf: AudioBuffer,
  channel: ChannelId,
  time: number,
  vol: number,
  pan: number,
  opts: {
    kickPitch: number;
    distortion: number;
    leadEngine: SynthEngineId;
    note?: number | null;
    bassNote?: number | null;
  },
): void {
  if (vol <= 0.005) return;

  const outPan = ctx.createStereoPanner();
  outPan.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), time);
  outPan.connect(dest);

  if (channel === 'kick') {
    // Punchy layered BassDrum: sub body + fast pitch drop + click transient
    const base = opts.kickPitch || 50;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base * 4.4, time);
    osc.frequency.exponentialRampToValueAtTime(base * 1.15, time + 0.032);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, base * 0.72), time + 0.22);
    g.gain.setValueAtTime(vol * 1.18, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.26);
    osc.connect(g);
    g.connect(outPan);
    osc.start(time);
    osc.stop(time + 0.28);

    // Beater click transient
    const click = ctx.createBufferSource();
    click.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2200, time);
    bp.Q.setValueAtTime(1.4, time);
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(vol * 0.36, time);
    cg.gain.exponentialRampToValueAtTime(0.001, time + 0.022);
    click.connect(bp);
    bp.connect(cg);
    cg.connect(outPan);
    click.start(time);
    click.stop(time + 0.03);
    return;
  }

  if (channel === 'sub808') {
    // Heavy saturated 808 Sub with slight pitch slide
    const freq = midiToHz(opts.bassNote ?? 35);
    const osc = ctx.createOscillator();
    const harm = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'sine';
    harm.type = 'triangle';
    osc.frequency.setValueAtTime(freq * 1.9, time);
    osc.frequency.exponentialRampToValueAtTime(freq, time + 0.045);
    harm.frequency.setValueAtTime(freq * 2, time);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(220 + opts.distortion * 520, time);
    g.gain.setValueAtTime(vol * 0.92, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.42);
    const hg = ctx.createGain();
    hg.gain.setValueAtTime(0.18 + opts.distortion * 0.3, time);
    osc.connect(g);
    harm.connect(hg);
    hg.connect(lp);
    lp.connect(g);
    g.connect(outPan);
    osc.start(time);
    harm.start(time);
    osc.stop(time + 0.44);
    harm.stop(time + 0.44);
    return;
  }

  if (channel === 'snare') {
    // Multi-burst clap + crisp snare wire snap + punch body
    for (let burst = 0; burst < 3; burst += 1) {
      const bt = time + burst * 0.011;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(burst === 2 ? 2100 : 1450, bt);
      bp.Q.setValueAtTime(0.95, bt);
      const ng = ctx.createGain();
      const dur = burst === 2 ? 0.19 : 0.032;
      ng.gain.setValueAtTime(vol * (burst === 2 ? 0.62 : 0.38), bt);
      ng.gain.exponentialRampToValueAtTime(0.001, bt + dur);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(outPan);
      src.start(bt);
      src.stop(bt + dur + 0.02);
    }
    const body = ctx.createOscillator();
    const bg = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(215, time);
    body.frequency.exponentialRampToValueAtTime(92, time + 0.08);
    bg.gain.setValueAtTime(vol * 0.48, time);
    bg.gain.exponentialRampToValueAtTime(0.001, time + 0.1);
    body.connect(bg);
    bg.connect(outPan);
    body.start(time);
    body.stop(time + 0.11);
    return;
  }

  if (channel === 'hat') {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(8400, time);
    const peak = ctx.createBiquadFilter();
    peak.type = 'peaking';
    peak.frequency.setValueAtTime(11200, time);
    peak.gain.setValueAtTime(5, time);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol * 0.42, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.048);
    src.connect(hp);
    hp.connect(peak);
    peak.connect(g);
    g.connect(outPan);
    src.start(time);
    src.stop(time + 0.06);
    return;
  }

  if (channel === 'cowbell') {
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const bp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    const f = opts.note ? midiToHz(opts.note) : 540;
    o1.type = 'square';
    o2.type = 'square';
    o1.frequency.setValueAtTime(f, time);
    o2.frequency.setValueAtTime(f * 1.498, time);
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(f * 1.4, time);
    bp.Q.setValueAtTime(2.8, time);
    g.gain.setValueAtTime(vol * 0.46, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.22);
    o1.connect(bp);
    o2.connect(bp);
    bp.connect(g);
    g.connect(outPan);
    o1.start(time);
    o2.start(time);
    o1.stop(time + 0.24);
    o2.stop(time + 0.24);
    return;
  }

  if (channel === 'bass') {
    // Transistor TB-303 / Slap Bass with resonant filter snap
    const freq = midiToHz(opts.bassNote ?? 36);
    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    sub.type = 'square';
    osc.frequency.setValueAtTime(freq, time);
    sub.frequency.setValueAtTime(freq * 0.5, time);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2400, time);
    lp.frequency.exponentialRampToValueAtTime(180, time + 0.16);
    lp.Q.setValueAtTime(5.2, time);
    g.gain.setValueAtTime(vol * 0.56, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.24);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.28, time);
    osc.connect(lp);
    sub.connect(sg);
    sg.connect(lp);
    lp.connect(g);
    g.connect(outPan);
    osc.start(time);
    sub.start(time);
    osc.stop(time + 0.26);
    sub.stop(time + 0.26);
    return;
  }

  if (channel === 'lead') {
    const freq = midiToHz(opts.note ?? 64);
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    lp.type = 'lowpass';
    g.gain.setValueAtTime(vol * 0.34, time);
    lp.connect(g);
    g.connect(outPan);

    if (opts.leadEngine === 'fm_sytrus') {
      const mod = ctx.createOscillator();
      const modG = ctx.createGain();
      const car = ctx.createOscillator();
      mod.type = 'sine';
      car.type = 'triangle';
      mod.frequency.setValueAtTime(freq * 2.0, time);
      car.frequency.setValueAtTime(freq, time);
      modG.gain.setValueAtTime(freq * 2.8, time);
      modG.gain.exponentialRampToValueAtTime(freq * 0.2, time + 0.18);
      lp.frequency.setValueAtTime(5200, time);
      lp.frequency.exponentialRampToValueAtTime(1100, time + 0.24);
      g.gain.exponentialRampToValueAtTime(0.001, time + 0.28);
      mod.connect(modG);
      modG.connect(car.frequency);
      car.connect(lp);
      mod.start(time);
      car.start(time);
      mod.stop(time + 0.3);
      car.stop(time + 0.3);
      return;
    }

    if (opts.leadEngine === 'acid303') {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.setValueAtTime(freq, time);
      lp.frequency.setValueAtTime(4200, time);
      lp.frequency.exponentialRampToValueAtTime(420, time + 0.2);
      lp.Q.setValueAtTime(6.5, time);
      g.gain.exponentialRampToValueAtTime(0.001, time + 0.26);
      o.connect(lp);
      o.start(time);
      o.stop(time + 0.28);
      return;
    }

    if (opts.leadEngine === 'pluck') {
      const o1 = ctx.createOscillator();
      const o2 = ctx.createOscillator();
      o1.type = 'sawtooth';
      o2.type = 'triangle';
      o1.frequency.setValueAtTime(freq, time);
      o2.frequency.setValueAtTime(freq * 2, time);
      lp.frequency.setValueAtTime(6400, time);
      lp.frequency.exponentialRampToValueAtTime(600, time + 0.11);
      g.gain.exponentialRampToValueAtTime(0.001, time + 0.19);
      o1.connect(lp);
      o2.connect(lp);
      o1.start(time);
      o2.start(time);
      o1.stop(time + 0.21);
      o2.stop(time + 0.21);
      return;
    }

    // Default GMS Supersaw / 3x Osc: 3 detuned stereo voices
    const detunes = opts.leadEngine === 'osc3x' ? [-5, 0, 5] : [-14, 0, 14];
    lp.frequency.setValueAtTime(opts.leadEngine === 'osc3x' ? 3200 : 5800, time);
    lp.frequency.exponentialRampToValueAtTime(1050, time + 0.24);
    lp.Q.setValueAtTime(1.8, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.29);
    for (const d of detunes) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, time);
      osc.detune.setValueAtTime(d, time);
      osc.connect(lp);
      osc.start(time);
      osc.stop(time + 0.31);
    }
    return;
  }

  if (channel === 'fx') {
    // Sub drop + filtered noise crash impact
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(120, time);
    sub.frequency.exponentialRampToValueAtTime(34, time + 0.72);
    sg.gain.setValueAtTime(vol * 0.7, time);
    sg.gain.exponentialRampToValueAtTime(0.001, time + 0.85);
    sub.connect(sg);
    sg.connect(outPan);
    sub.start(time);
    sub.stop(time + 0.88);

    const ns = ctx.createBufferSource();
    ns.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(1600, time);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(vol * 0.26, time);
    ng.gain.exponentialRampToValueAtTime(0.001, time + 0.75);
    ns.connect(hp);
    hp.connect(ng);
    ng.connect(outPan);
    ns.start(time);
    ns.stop(time + 0.78);
  }
}

function buildFxBus(ctx: BaseAudioContext, fx: FxParams, bpm: number, reverbIR: AudioBuffer) {
  const trackBus = ctx.createGain();
  const beatBus = ctx.createGain();
  const sidechainBus = ctx.createGain();
  const drumBus = ctx.createGain();
  const sum = ctx.createGain();

  // 3-band Parametric EQ 2
  const eqLow = ctx.createBiquadFilter();
  eqLow.type = 'lowshelf';
  eqLow.frequency.setValueAtTime(98, ctx.currentTime);
  eqLow.gain.setValueAtTime(fx.bassBoost, ctx.currentTime);

  const eqMid = ctx.createBiquadFilter();
  eqMid.type = 'peaking';
  eqMid.frequency.setValueAtTime(1250, ctx.currentTime);
  eqMid.Q.setValueAtTime(1.1, ctx.currentTime);
  eqMid.gain.setValueAtTime(fx.midGain + fx.soundgoodizer * 1.6, ctx.currentTime);

  const eqHigh = ctx.createBiquadFilter();
  eqHigh.type = 'highshelf';
  eqHigh.frequency.setValueAtTime(8400, ctx.currentTime);
  eqHigh.gain.setValueAtTime(fx.highGain + fx.soundgoodizer * 2.2, ctx.currentTime);

  // Love Philter LP
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(fx.filterHz, ctx.currentTime);
  filter.Q.setValueAtTime(1.0, ctx.currentTime);

  // Soft Clipper / Saturation
  const shaper = ctx.createWaveShaper();
  const totalDrive = Math.min(1, fx.distortion + fx.soundgoodizer * 0.25);
  shaper.curve = totalDrive > 0.01 ? makeSoftClipCurve(totalDrive) : null;
  shaper.oversample = 'none';

  // Fruity Limiter / Master Glue Compressor
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.setValueAtTime(-24 + (1 - fx.limiter) * 18, ctx.currentTime);
  limiter.knee.setValueAtTime(6, ctx.currentTime);
  limiter.ratio.setValueAtTime(2 + fx.limiter * 16, ctx.currentTime);
  limiter.attack.setValueAtTime(0.003, ctx.currentTime);
  limiter.release.setValueAtTime(0.11, ctx.currentTime);

  const makeup = ctx.createGain();
  makeup.gain.setValueAtTime(1 + fx.soundgoodizer * 0.34 + fx.limiter * 0.22, ctx.currentTime);

  // Reverb 2 Send
  const dry = ctx.createGain();
  const revWet = ctx.createGain();
  const conv = ctx.createConvolver();
  conv.buffer = reverbIR;
  dry.gain.setValueAtTime(1 - fx.reverb * 0.36, ctx.currentTime);
  revWet.gain.setValueAtTime(fx.reverb * 0.72, ctx.currentTime);

  // Delay 3 Tempo-Synced Send
  const dlyNode = ctx.createDelay(1.5);
  const dlyFb = ctx.createGain();
  const dlyTone = ctx.createBiquadFilter();
  const dlyWet = ctx.createGain();
  const beatSec = 60 / Math.max(60, bpm);
  dlyNode.delayTime.setValueAtTime(Math.min(1.2, beatSec * 0.75), ctx.currentTime);
  dlyFb.gain.setValueAtTime(0.38, ctx.currentTime);
  dlyTone.type = 'lowpass';
  dlyTone.frequency.setValueAtTime(3400, ctx.currentTime);
  dlyWet.gain.setValueAtTime(fx.delay * 0.45, ctx.currentTime);

  // 8D Stereo Panner
  const panner = ctx.createStereoPanner();
  const panLfo = ctx.createOscillator();
  const panDepth = ctx.createGain();
  panLfo.type = 'sine';
  panLfo.frequency.setValueAtTime(Math.max(0.01, fx.pan8dHz), ctx.currentTime);
  panDepth.gain.setValueAtTime(fx.pan8dHz > 0.01 ? 0.92 : 0, ctx.currentTime);
  panLfo.connect(panDepth);
  panDepth.connect(panner.pan);
  panLfo.start();

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.84, ctx.currentTime);

  trackBus.gain.setValueAtTime(fx.trackVol, ctx.currentTime);
  beatBus.gain.setValueAtTime(fx.beatVol, ctx.currentTime);
  sidechainBus.gain.setValueAtTime(1, ctx.currentTime);
  drumBus.gain.setValueAtTime(1, ctx.currentTime);

  // Routing:
  // Track + Melodic Beat -> sidechainBus -> sum
  // Kick/Snare/Hat -> drumBus -> sum (stays punchy on top!)
  trackBus.connect(sidechainBus);
  beatBus.connect(sidechainBus);
  sidechainBus.connect(sum);
  drumBus.connect(sum);

  sum.connect(eqLow);
  eqLow.connect(eqMid);
  eqMid.connect(eqHigh);
  eqHigh.connect(filter);
  filter.connect(shaper);
  shaper.connect(dry);
  shaper.connect(conv);
  conv.connect(revWet);
  shaper.connect(dlyNode);
  dlyNode.connect(dlyTone);
  dlyTone.connect(dlyFb);
  dlyFb.connect(dlyNode);
  dlyTone.connect(dlyWet);

  dry.connect(limiter);
  revWet.connect(limiter);
  dlyWet.connect(limiter);
  limiter.connect(makeup);
  makeup.connect(panner);
  panner.connect(master);

  return {
    trackBus,
    beatBus,
    drumBus,
    sidechainBus,
    eqLow,
    eqMid,
    eqHigh,
    filter,
    shaper,
    limiter,
    makeup,
    dry,
    revWet,
    dlyNode,
    dlyWet,
    panLfo,
    panDepth,
    master,
  };
}

function encodeWav(buffer: AudioBuffer): Blob {
  const numCh = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numCh * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const arrayBuf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuf);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);
  const chans: Float32Array[] = [];
  for (let ch = 0; ch < numCh; ch += 1) chans.push(buffer.getChannelData(ch));
  let offset = 44;
  for (let i = 0; i < numFrames; i += 1) {
    for (let ch = 0; ch < numCh; ch += 1) {
      const sample = Math.max(-1, Math.min(1, chans[ch]?.[i] ?? 0));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([arrayBuf], { type: 'audio/wav' });
}

export type LiveState = {
  bpm: number;
  swing: number;
  kickPitch: number;
  leadEngine: SynthEngineId;
  mode: 'pat' | 'song';
  activeSlot: PatternSlot;
  patterns: Record<PatternSlot, StepPattern>;
  playlist: Array<PatternSlot | null>;
  automationFilter: number[]; // 8 bars normalized 0.15 - 1
  velocities: VelocityMap;
  melody: Array<number | null>;
  bassNotes: Array<number | null>;
  muted: Record<ChannelId, boolean>;
  solo: ChannelId | null;
  volumes: Record<ChannelId, number>;
  pans: Record<ChannelId, number>;
  fx: FxParams;
};

const ALL_CHANNELS: ReadonlyArray<ChannelId> = ['kick', 'sub808', 'snare', 'hat', 'cowbell', 'bass', 'lead', 'fx'];
const DRUM_CHANNELS = new Set<ChannelId>(['kick', 'snare', 'hat', 'fx']);

export class RemixAudioEngine {
  private ctx: AudioContext | null = null;
  private reverbIR: AudioBuffer | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private bus: ReturnType<typeof buildFxBus> | null = null;
  public analyser: AnalyserNode | null = null;
  public channelPeaks: Record<ChannelId, number> = {
    kick: 0, sub808: 0, snare: 0, hat: 0, cowbell: 0, bass: 0, lead: 0, fx: 0,
  };
  private trackBuf: AudioBuffer | null = null;
  private trackSrc: AudioBufferSourceNode | null = null;
  private timer: number | null = null;
  private stepIdx = 0;
  private playing = false;
  private state: LiveState | null = null;
  private onStep?: (step: number, bar: number) => void;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor();
      this.reverbIR = createReverbIR(this.ctx);
      this.noiseBuf = createNoiseBuffer(this.ctx);
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.72;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public async loadFile(file: File): Promise<{ name: string; duration: number; peaks: number[] }> {
    const ctx = this.ensureContext();
    const raw = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(raw);
    this.trackBuf = decoded;
    if (this.playing) this.restartTrackSource();
    return {
      name: file.name.replace(/\.[^.]+$/, ''),
      duration: decoded.duration,
      peaks: this.computePeaks(decoded, 112),
    };
  }

  public clearTrack(): void {
    this.stopTrackSource();
    this.trackBuf = null;
  }

  private computePeaks(buf: AudioBuffer, bars: number): number[] {
    const data = buf.getChannelData(0);
    const step = Math.max(1, Math.floor(data.length / bars));
    const peaks: number[] = [];
    for (let i = 0; i < bars; i += 1) {
      let max = 0;
      const start = i * step;
      const end = Math.min(data.length, start + step);
      const stride = Math.max(1, Math.floor((end - start) / 400));
      for (let j = start; j < end; j += stride) {
        const v = Math.abs(data[j] ?? 0);
        if (v > max) max = v;
      }
      peaks.push(Math.min(1, max));
    }
    return peaks;
  }

  public previewNote(midi: number, channel: ChannelId = 'lead', engine?: SynthEngineId): void {
    const ctx = this.ensureContext();
    if (!this.noiseBuf) return;
    triggerChannel(ctx, ctx.destination, this.noiseBuf, channel, ctx.currentTime, 0.72, 0, {
      kickPitch: this.state?.kickPitch ?? 52,
      distortion: this.state?.fx.distortion ?? 0.3,
      leadEngine: engine ?? this.state?.leadEngine ?? 'supersaw',
      note: midi,
      bassNote: midi,
    });
    this.channelPeaks[channel] = 0.9;
  }

  public syncState(state: LiveState): void {
    this.state = state;
    if (!this.ctx || !this.bus) return;
    const now = this.ctx.currentTime;
    const fx = state.fx;
    this.bus.trackBus.gain.setTargetAtTime(fx.trackVol, now, 0.03);
    this.bus.beatBus.gain.setTargetAtTime(fx.beatVol, now, 0.03);
    this.bus.drumBus.gain.setTargetAtTime(fx.beatVol, now, 0.03);
    this.bus.eqLow.gain.setTargetAtTime(fx.bassBoost, now, 0.04);
    this.bus.eqMid.gain.setTargetAtTime(fx.midGain + fx.soundgoodizer * 1.6, now, 0.04);
    this.bus.eqHigh.gain.setTargetAtTime(fx.highGain + fx.soundgoodizer * 2.2, now, 0.04);
    this.bus.filter.frequency.setTargetAtTime(fx.filterHz, now, 0.04);
    const totalDrive = Math.min(1, fx.distortion + fx.soundgoodizer * 0.25);
    this.bus.shaper.curve = totalDrive > 0.01 ? makeSoftClipCurve(totalDrive) : null;
    this.bus.limiter.threshold.setTargetAtTime(-24 + (1 - fx.limiter) * 18, now, 0.04);
    this.bus.limiter.ratio.setTargetAtTime(2 + fx.limiter * 16, now, 0.04);
    this.bus.makeup.gain.setTargetAtTime(1 + fx.soundgoodizer * 0.34 + fx.limiter * 0.22, now, 0.04);
    this.bus.dry.gain.setTargetAtTime(1 - fx.reverb * 0.36, now, 0.04);
    this.bus.revWet.gain.setTargetAtTime(fx.reverb * 0.72, now, 0.04);
    this.bus.dlyNode.delayTime.setTargetAtTime(Math.min(1.2, (60 / Math.max(60, state.bpm)) * 0.75), now, 0.06);
    this.bus.dlyWet.gain.setTargetAtTime(fx.delay * 0.45, now, 0.04);
    this.bus.panLfo.frequency.setTargetAtTime(Math.max(0.01, fx.pan8dHz), now, 0.06);
    this.bus.panDepth.gain.setTargetAtTime(fx.pan8dHz > 0.01 ? 0.92 : 0, now, 0.06);
    if (this.trackSrc) {
      this.trackSrc.playbackRate.setTargetAtTime(fx.playbackRate, now, 0.04);
    }
  }

  private stopTrackSource(): void {
    if (this.trackSrc) {
      try {
        this.trackSrc.stop();
        this.trackSrc.disconnect();
      } catch {
        // ignore
      }
      this.trackSrc = null;
    }
  }

  private restartTrackSource(): void {
    this.stopTrackSource();
    if (!this.ctx || !this.bus || !this.trackBuf || !this.state) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.trackBuf;
    src.loop = true;
    src.playbackRate.setValueAtTime(this.state.fx.playbackRate, this.ctx.currentTime);
    src.connect(this.bus.trackBus);
    src.start(this.ctx.currentTime);
    this.trackSrc = src;
  }

  public start(state: LiveState, onStep: (step: number, bar: number) => void): void {
    this.stop();
    this.state = state;
    this.onStep = onStep;
    const ctx = this.ensureContext();
    if (!this.reverbIR || !this.noiseBuf || !this.analyser) return;
    this.bus = buildFxBus(ctx, state.fx, state.bpm, this.reverbIR);
    this.bus.master.connect(this.analyser);
    this.analyser.connect(ctx.destination);
    this.playing = true;
    this.stepIdx = 0;
    this.restartTrackSource();
    this.scheduleNext();
  }

  private scheduleNext(): void {
    if (!this.playing || !this.ctx || !this.bus || !this.noiseBuf || !this.state) return;
    const s = this.state;
    const totalBars = Math.max(1, s.playlist.length);
    const barIdx = s.mode === 'song' ? Math.floor(this.stepIdx / 16) % totalBars : 0;
    const curStep = this.stepIdx % 16;
    const slot = s.mode === 'song' ? s.playlist[barIdx] : s.activeSlot;
    const pat = slot ? s.patterns[slot] : null;
    const now = this.ctx.currentTime;
    const baseStepMs = 60_000 / Math.max(60, s.bpm) / 4;
    const swingOffset = curStep % 2 === 1 ? baseStepMs * s.swing : 0;

    // Automation clip modulates filter cutoff in SONG mode
    if (s.mode === 'song') {
      const autoVal = s.automationFilter[barIdx] ?? 1;
      const targetHz = Math.max(480, s.fx.filterHz * autoVal);
      this.bus.filter.frequency.setTargetAtTime(targetHz, now, 0.08);
    }

    // Real kick-triggered sidechain ducking on 808/bass/lead + loaded track
    const kickHits = Boolean(pat && !s.muted.kick && pat.kick[curStep]);
    if (s.fx.chopper > 0.04 && (kickHits || (s.fx.chopper > 0.72 && curStep % 3 === 0))) {
      const duck = Math.max(0.14, 1 - s.fx.chopper * 0.84);
      this.bus.sidechainBus.gain.cancelScheduledValues(now);
      this.bus.sidechainBus.gain.setValueAtTime(duck, now);
      this.bus.sidechainBus.gain.exponentialRampToValueAtTime(1, now + Math.max(0.08, baseStepMs / 1000) * 1.45);
    }

    if (pat) {
      for (const ch of ALL_CHANNELS) {
        const isAllowed = s.solo ? s.solo === ch : !s.muted[ch];
        if (!isAllowed || !pat[ch][curStep]) continue;
        // Trigger drop impact only on first bar of song mode or bar 0/4
        if (ch === 'fx' && s.mode === 'song' && barIdx % 4 !== 0) continue;
        const vel = s.velocities[ch]?.[curStep] ?? 1;
        const finalVol = s.volumes[ch] * vel;
        const target = DRUM_CHANNELS.has(ch) ? this.bus.drumBus : this.bus.beatBus;
        triggerChannel(this.ctx, target, this.noiseBuf, ch, now, finalVol, s.pans[ch] ?? 0, {
          kickPitch: s.kickPitch,
          distortion: s.fx.distortion,
          leadEngine: s.leadEngine,
          note: s.melody[curStep],
          bassNote: s.bassNotes[curStep],
        });
        this.channelPeaks[ch] = Math.min(1, Math.max(this.channelPeaks[ch], finalVol));
      }
    }

    this.onStep?.(curStep, barIdx);
    const maxSteps = s.mode === 'song' ? totalBars * 16 : 16;
    this.stepIdx = (this.stepIdx + 1) % maxSteps;
    this.timer = window.setTimeout(() => this.scheduleNext(), Math.max(42, baseStepMs + swingOffset));
  }

  public stop(): void {
    this.playing = false;
    if (this.timer !== null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
    this.stopTrackSource();
    if (this.bus) {
      try {
        this.bus.panLfo.stop();
        this.bus.master.disconnect();
      } catch {
        // ignore
      }
      this.bus = null;
    }
  }

  public async exportWav(state: LiveState, bars = 8): Promise<Blob> {
    const sampleRate = 44100;
    const stepDur = 60 / Math.max(60, state.bpm) / 4;
    const totalBeatDur = bars * 16 * stepDur;
    const totalDur = this.trackBuf
      ? Math.min(240, Math.max(totalBeatDur, this.trackBuf.duration / Math.max(0.5, state.fx.playbackRate)))
      : totalBeatDur;
    const offline = new OfflineAudioContext(2, Math.ceil(totalDur * sampleRate), sampleRate);
    const ir = createReverbIR(offline);
    const noise = createNoiseBuffer(offline);
    const bus = buildFxBus(offline, state.fx, state.bpm, ir);
    bus.master.connect(offline.destination);

    if (this.trackBuf) {
      const src = offline.createBufferSource();
      src.buffer = this.trackBuf;
      src.playbackRate.setValueAtTime(state.fx.playbackRate, 0);
      src.connect(bus.trackBus);
      src.start(0);
    }

    const totalSteps = Math.floor(totalDur / stepDur);
    const totalBars = Math.max(1, state.playlist.length);
    for (let st = 0; st < totalSteps; st += 1) {
      const barIdx = Math.floor(st / 16) % totalBars;
      const curStep = st % 16;
      const swingSec = curStep % 2 === 1 ? stepDur * state.swing : 0;
      const t = st * stepDur + swingSec;
      const slot = state.mode === 'song' ? state.playlist[barIdx] : state.activeSlot;
      const pat = slot ? state.patterns[slot] : null;

      if (state.mode === 'song') {
        const autoVal = state.automationFilter[barIdx] ?? 1;
        bus.filter.frequency.setValueAtTime(Math.max(480, state.fx.filterHz * autoVal), t);
      }

      if (pat && state.fx.chopper > 0.04 && pat.kick[curStep]) {
        const duck = Math.max(0.14, 1 - state.fx.chopper * 0.84);
        bus.sidechainBus.gain.setValueAtTime(duck, t);
        bus.sidechainBus.gain.exponentialRampToValueAtTime(1, t + stepDur * 1.45);
      }

      if (!pat) continue;
      for (const ch of ALL_CHANNELS) {
        const isAllowed = state.solo ? state.solo === ch : !state.muted[ch];
        if (!isAllowed || !pat[ch][curStep]) continue;
        if (ch === 'fx' && state.mode === 'song' && barIdx % 4 !== 0) continue;
        const vel = state.velocities[ch]?.[curStep] ?? 1;
        const target = DRUM_CHANNELS.has(ch) ? bus.drumBus : bus.beatBus;
        triggerChannel(offline, target, noise, ch, t, state.volumes[ch] * vel, state.pans[ch] ?? 0, {
          kickPitch: state.kickPitch,
          distortion: state.fx.distortion,
          leadEngine: state.leadEngine,
          note: state.melody[curStep],
          bassNote: state.bassNotes[curStep],
        });
      }
    }

    const rendered = await offline.startRendering();
    return encodeWav(rendered);
  }

  public dispose(): void {
    this.stop();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
