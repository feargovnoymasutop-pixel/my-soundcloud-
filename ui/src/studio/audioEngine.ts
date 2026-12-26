import type { ChannelId, FxParams, StepPattern } from './presets';

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function makeDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 512;
  const buf = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buf);
  const k = Math.max(0.01, amount * 85);
  for (let i = 0; i < samples; i += 1) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return curve;
}

function createReverbIR(ctx: BaseAudioContext, seconds = 3.2, decay = 2.8): AudioBuffer {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.floor(rate * seconds));
  const buf = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch += 1) {
    const data = buf.getChannelData(ch);
    let seed = ch === 0 ? 1234567 : 7654321;
    for (let i = 0; i < len; i += 1) {
      seed = (seed * 16807) % 2147483647;
      const white = (seed / 1073741824) - 1;
      const env = Math.pow(1 - i / len, decay);
      data[i] = white * env * (i < rate * 0.018 ? i / (rate * 0.018) : 1);
    }
  }
  return buf;
}

function createNoiseBuffer(ctx: BaseAudioContext, seconds = 0.5): AudioBuffer {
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
  opts: { kickPitch: number; distortion: number; note?: number | null; bassNote?: number | null },
): void {
  if (vol <= 0.005) return;

  if (channel === 'kick') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const base = opts.kickPitch || 48;
    osc.type = opts.distortion > 0.45 ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(base * 3.1, time);
    osc.frequency.exponentialRampToValueAtTime(base, time + 0.065);
    osc.frequency.exponentialRampToValueAtTime(Math.max(28, base * 0.65), time + 0.24);
    g.gain.setValueAtTime(vol * 0.92, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.28);
    if (opts.distortion > 0.45) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(240 + opts.distortion * 520, time);
      osc.connect(lp);
      lp.connect(g);
    } else {
      osc.connect(g);
    }
    g.connect(dest);
    osc.start(time);
    osc.stop(time + 0.3);
    return;
  }

  if (channel === 'snare') {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(1650, time);
    hp.Q.setValueAtTime(0.8, time);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(vol * 0.55, time);
    ng.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
    src.connect(hp);
    hp.connect(ng);
    ng.connect(dest);
    src.start(time);
    src.stop(time + 0.18);

    const body = ctx.createOscillator();
    const bg = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(190, time);
    body.frequency.exponentialRampToValueAtTime(85, time + 0.07);
    bg.gain.setValueAtTime(vol * 0.42, time);
    bg.gain.exponentialRampToValueAtTime(0.001, time + 0.09);
    body.connect(bg);
    bg.connect(dest);
    body.start(time);
    body.stop(time + 0.1);
    return;
  }

  if (channel === 'hat') {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(7200, time);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol * 0.34, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.055);
    src.connect(hp);
    hp.connect(g);
    g.connect(dest);
    src.start(time);
    src.stop(time + 0.07);
    return;
  }

  if (channel === 'cowbell') {
    // Classic TR-808 Phonk cowbell (detuned square pair + resonant bandpass)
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
    bp.frequency.setValueAtTime(f * 1.35, time);
    bp.Q.setValueAtTime(2.6, time);
    g.gain.setValueAtTime(vol * 0.46, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.19);
    o1.connect(bp);
    o2.connect(bp);
    bp.connect(g);
    g.connect(dest);
    o1.start(time);
    o2.start(time);
    o1.stop(time + 0.21);
    o2.stop(time + 0.21);
    return;
  }

  if (channel === 'bass') {
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    const freq = midiToHz(opts.bassNote ?? 36);
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1150, time);
    lp.frequency.exponentialRampToValueAtTime(160, time + 0.16);
    lp.Q.setValueAtTime(3.2, time);
    g.gain.setValueAtTime(vol * 0.6, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.24);
    osc.connect(lp);
    lp.connect(g);
    g.connect(dest);
    osc.start(time);
    osc.stop(time + 0.26);
    return;
  }

  if (channel === 'lead') {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    const freq = midiToHz(opts.note ?? 64);
    osc1.type = 'sawtooth';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 1.008, time);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3200, time);
    lp.frequency.exponentialRampToValueAtTime(900, time + 0.22);
    g.gain.setValueAtTime(vol * 0.28, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.26);
    osc1.connect(lp);
    osc2.connect(lp);
    lp.connect(g);
    g.connect(dest);
    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + 0.28);
    osc2.stop(time + 0.28);
  }
}

function buildFxBus(ctx: BaseAudioContext, fx: FxParams, reverbIR: AudioBuffer) {
  const input = ctx.createGain();
  const trackBus = ctx.createGain();
  const beatBus = ctx.createGain();
  const chopperGain = ctx.createGain();
  const bassShelf = ctx.createBiquadFilter();
  const filter = ctx.createBiquadFilter();
  const shaper = ctx.createWaveShaper();
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  const conv = ctx.createConvolver();
  const panner = ctx.createStereoPanner();
  const panLfo = ctx.createOscillator();
  const panDepth = ctx.createGain();
  const master = ctx.createGain();

  bassShelf.type = 'lowshelf';
  bassShelf.frequency.setValueAtTime(115, ctx.currentTime);
  bassShelf.gain.setValueAtTime(fx.bassBoost, ctx.currentTime);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(fx.filterHz, ctx.currentTime);
  filter.Q.setValueAtTime(0.9, ctx.currentTime);

  shaper.curve = fx.distortion > 0.01 ? makeDistortionCurve(fx.distortion) : null;
  shaper.oversample = 'none';

  conv.buffer = reverbIR;
  dry.gain.setValueAtTime(1 - fx.reverb * 0.45, ctx.currentTime);
  wet.gain.setValueAtTime(fx.reverb * 0.85, ctx.currentTime);

  trackBus.gain.setValueAtTime(fx.trackVol, ctx.currentTime);
  beatBus.gain.setValueAtTime(fx.beatVol, ctx.currentTime);
  chopperGain.gain.setValueAtTime(1, ctx.currentTime);
  master.gain.setValueAtTime(0.86, ctx.currentTime);

  panLfo.type = 'sine';
  panLfo.frequency.setValueAtTime(Math.max(0.01, fx.pan8dHz), ctx.currentTime);
  panDepth.gain.setValueAtTime(fx.pan8dHz > 0.01 ? 0.92 : 0, ctx.currentTime);
  panLfo.connect(panDepth);
  panDepth.connect(panner.pan);
  panLfo.start();

  trackBus.connect(chopperGain);
  chopperGain.connect(input);
  beatBus.connect(input);

  input.connect(bassShelf);
  bassShelf.connect(filter);
  filter.connect(shaper);
  shaper.connect(dry);
  shaper.connect(conv);
  conv.connect(wet);
  dry.connect(panner);
  wet.connect(panner);
  panner.connect(master);

  return {
    trackBus,
    beatBus,
    chopperGain,
    bassShelf,
    filter,
    shaper,
    dry,
    wet,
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
  pattern: StepPattern;
  melody: Array<number | null>;
  bassNotes: Array<number | null>;
  muted: Record<ChannelId, boolean>;
  volumes: Record<ChannelId, number>;
  fx: FxParams;
};

export class RemixAudioEngine {
  private ctx: AudioContext | null = null;
  private reverbIR: AudioBuffer | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private bus: ReturnType<typeof buildFxBus> | null = null;
  public analyser: AnalyserNode | null = null;
  private trackBuf: AudioBuffer | null = null;
  private trackSrc: AudioBufferSourceNode | null = null;
  private timer: number | null = null;
  private step = 0;
  private playing = false;
  private state: LiveState | null = null;
  private onStep?: (step: number) => void;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor();
      this.reverbIR = createReverbIR(this.ctx);
      this.noiseBuf = createNoiseBuffer(this.ctx);
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 128;
      this.analyser.smoothingTimeConstant = 0.78;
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
      peaks: this.computePeaks(decoded, 96),
    };
  }

  public clearTrack(): void {
    this.stopTrackSource();
    this.trackBuf = null;
  }

  public hasTrack(): boolean {
    return this.trackBuf !== null;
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

  public previewNote(midi: number, channel: ChannelId = 'lead'): void {
    const ctx = this.ensureContext();
    if (!this.noiseBuf) return;
    triggerChannel(ctx, ctx.destination, this.noiseBuf, channel, ctx.currentTime, 0.65, {
      kickPitch: this.state?.kickPitch ?? 50,
      distortion: this.state?.fx.distortion ?? 0,
      note: midi,
      bassNote: midi,
    });
  }

  public syncState(state: LiveState): void {
    this.state = state;
    if (!this.ctx || !this.bus) return;
    const now = this.ctx.currentTime;
    const fx = state.fx;
    this.bus.trackBus.gain.setTargetAtTime(fx.trackVol, now, 0.03);
    this.bus.beatBus.gain.setTargetAtTime(fx.beatVol, now, 0.03);
    this.bus.bassShelf.gain.setTargetAtTime(fx.bassBoost, now, 0.04);
    this.bus.filter.frequency.setTargetAtTime(fx.filterHz, now, 0.04);
    this.bus.shaper.curve = fx.distortion > 0.01 ? makeDistortionCurve(fx.distortion) : null;
    this.bus.dry.gain.setTargetAtTime(1 - fx.reverb * 0.45, now, 0.04);
    this.bus.wet.gain.setTargetAtTime(fx.reverb * 0.85, now, 0.04);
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

  public start(state: LiveState, onStep: (step: number) => void): void {
    this.stop();
    this.state = state;
    this.onStep = onStep;
    const ctx = this.ensureContext();
    if (!this.reverbIR || !this.noiseBuf || !this.analyser) return;
    this.bus = buildFxBus(ctx, state.fx, this.reverbIR);
    this.bus.master.connect(this.analyser);
    this.analyser.connect(ctx.destination);
    this.playing = true;
    this.step = 0;
    this.restartTrackSource();
    this.scheduleNext();
  }

  private scheduleNext(): void {
    if (!this.playing || !this.ctx || !this.bus || !this.noiseBuf || !this.state) return;
    const s = this.state;
    const curStep = this.step;
    const now = this.ctx.currentTime;
    const baseStepMs = (60_000 / Math.max(60, s.bpm)) / 4;
    const swingOffset = curStep % 2 === 1 ? baseStepMs * s.swing : 0;

    // Rhythmic sidechain / Jersey chopper ducking on the loaded track
    if (s.fx.chopper > 0.02 && (s.pattern.kick[curStep] || (s.fx.chopper > 0.6 && curStep % 3 === 0))) {
      const duck = Math.max(0.18, 1 - s.fx.chopper * 0.8);
      this.bus.chopperGain.gain.cancelScheduledValues(now);
      this.bus.chopperGain.gain.setValueAtTime(duck, now);
      this.bus.chopperGain.gain.linearRampToValueAtTime(1, now + Math.max(0.06, baseStepMs / 1000) * 0.9);
    }

    const ids: ChannelId[] = ['kick', 'snare', 'hat', 'cowbell', 'bass', 'lead'];
    for (const ch of ids) {
      if (s.muted[ch] || !s.pattern[ch][curStep]) continue;
      triggerChannel(this.ctx, this.bus.beatBus, this.noiseBuf, ch, now, s.volumes[ch], {
        kickPitch: s.kickPitch,
        distortion: s.fx.distortion,
        note: s.melody[curStep],
        bassNote: s.bassNotes[curStep],
      });
    }

    this.onStep?.(curStep);
    this.step = (curStep + 1) % 16;
    this.timer = window.setTimeout(() => this.scheduleNext(), Math.max(45, baseStepMs + swingOffset));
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
    const bus = buildFxBus(offline, state.fx, ir);
    bus.master.connect(offline.destination);

    if (this.trackBuf) {
      const src = offline.createBufferSource();
      src.buffer = this.trackBuf;
      src.playbackRate.setValueAtTime(state.fx.playbackRate, 0);
      src.connect(bus.trackBus);
      src.start(0);
    }

    const ids: ChannelId[] = ['kick', 'snare', 'hat', 'cowbell', 'bass', 'lead'];
    const totalSteps = Math.floor(totalDur / stepDur);
    for (let st = 0; st < totalSteps; st += 1) {
      const curStep = st % 16;
      const swingSec = curStep % 2 === 1 ? stepDur * state.swing : 0;
      const t = st * stepDur + swingSec;
      if (state.fx.chopper > 0.02 && (state.pattern.kick[curStep] || (state.fx.chopper > 0.6 && curStep % 3 === 0))) {
        const duck = Math.max(0.18, 1 - state.fx.chopper * 0.8);
        bus.chopperGain.gain.setValueAtTime(duck, t);
        bus.chopperGain.gain.linearRampToValueAtTime(1, t + stepDur * 0.9);
      }
      for (const ch of ids) {
        if (state.muted[ch] || !state.pattern[ch][curStep]) continue;
        triggerChannel(offline, bus.beatBus, noise, ch, t, state.volumes[ch], {
          kickPitch: state.kickPitch,
          distortion: state.fx.distortion,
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
