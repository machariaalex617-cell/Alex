import type { AudioClipEntry, BuiltinSfxId } from '../types/studio';
import { getOfflineAsset } from '../services/offlineStore';

export const BUILTIN_SFX_CATALOG: Array<{
  id: BuiltinSfxId;
  label: string;
  durationSec: number;
}> = [
  { id: 'slash', label: 'Blade Slash', durationSec: 0.45 },
  { id: 'whoosh', label: 'Air Whoosh', durationSec: 0.4 },
  { id: 'impact', label: 'Heavy Impact', durationSec: 0.5 },
  { id: 'powerup', label: 'Arcane Surge', durationSec: 0.85 },
  { id: 'footstep', label: 'Step Thud', durationSec: 0.18 },
  { id: 'jump', label: 'Spring Jump', durationSec: 0.35 },
  { id: 'sparkle', label: 'Niji Sparkle', durationSec: 0.55 },
];

class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private freqBuf: Uint8Array | null = null;
  private bufferCache = new Map<string, AudioBuffer>();
  private activeSources = new Set<AudioBufferSourceNode>();

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.analyser) {
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 128;
      this.analyser.smoothingTimeConstant = 0.55;
      this.analyser.connect(this.ctx.destination);
      this.freqBuf = new Uint8Array(this.analyser.frequencyBinCount);
    }
    return this.ctx;
  }

  getSpeechAmplitude(): number {
    if (!this.analyser || !this.freqBuf || this.activeSources.size === 0) return 0;
    this.analyser.getByteFrequencyData(this.freqBuf as Uint8Array<ArrayBuffer>);
    let sum = 0;
    const bins = Math.min(20, this.freqBuf.length);
    for (let i = 1; i < bins; i++) {
      sum += this.freqBuf[i];
    }
    const avg = sum / Math.max(1, bins - 1) / 255;
    return Math.max(0, Math.min(1, avg * 2.4));
  }

  private synthBuiltinBuffer(ctx: AudioContext, id: BuiltinSfxId): AudioBuffer {
    const cached = this.bufferCache.get(`sfx_${id}`);
    if (cached) return cached;

    const meta = BUILTIN_SFX_CATALOG.find((s) => s.id === id);
    const dur = meta?.durationSec ?? 0.4;
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * dur);
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const env = Math.exp(-t * (id === 'powerup' ? 3.2 : 8.5));
      let sample = 0;

      if (id === 'slash') {
        const noise = (Math.random() * 2 - 1) * Math.exp(-t * 11);
        const sweep = Math.sin(2 * Math.PI * (900 - t * 1400) * t) * 0.45;
        sample = (noise * 0.65 + sweep) * env;
      } else if (id === 'whoosh') {
        const noise = Math.random() * 2 - 1;
        const bell = Math.sin((Math.PI * t) / dur);
        sample = noise * bell * Math.sin(2 * Math.PI * (220 + t * 380) * t) * 0.5;
      } else if (id === 'impact') {
        const sub = Math.sin(2 * Math.PI * (140 * Math.exp(-t * 14) + 38) * t);
        const thumpNoise = (Math.random() * 2 - 1) * Math.exp(-t * 25);
        sample = (sub * 0.8 + thumpNoise * 0.4) * env;
      } else if (id === 'powerup') {
        const freq = 260 + t * 620;
        sample =
          (Math.sin(2 * Math.PI * freq * t) * 0.45 +
            Math.sin(2 * Math.PI * freq * 1.5 * t) * 0.3) *
          Math.sin((Math.PI * t) / dur);
      } else if (id === 'footstep') {
        const thud = Math.sin(2 * Math.PI * (110 * Math.exp(-t * 18)) * t);
        sample = thud * Math.exp(-t * 24) * 0.7;
      } else if (id === 'jump') {
        const freq = 200 + t * 750;
        sample = Math.sin(2 * Math.PI * freq * t) * env * 0.55;
      } else if (id === 'sparkle') {
        const f1 = Math.sin(2 * Math.PI * 1046.5 * t);
        const f2 = Math.sin(2 * Math.PI * 1567.98 * t);
        sample = (f1 * 0.4 + f2 * 0.4) * env;
      }
      data[i] = Math.max(-0.95, Math.min(0.95, sample));
    }

    this.bufferCache.set(`sfx_${id}`, buffer);
    return buffer;
  }

  private async resolveClipBuffer(clip: AudioClipEntry): Promise<AudioBuffer | null> {
    try {
      const ctx = this.ensureContext();
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => undefined);
      }
      if (clip.sourceKind === 'builtin-sfx' && clip.builtinSfxId) {
        return this.synthBuiltinBuffer(ctx, clip.builtinSfxId);
      }
      if (!clip.assetId) return null;
      const cached = this.bufferCache.get(clip.assetId);
      if (cached) return cached;

      const asset = await getOfflineAsset(clip.assetId);
      if (!asset) return null;

      let ab: ArrayBuffer | null = null;
      if (asset.buffer) {
        ab = asset.buffer.slice(0);
      } else if (asset.dataUrl) {
        const resp = await fetch(asset.dataUrl);
        ab = await resp.arrayBuffer();
      }
      if (!ab) return null;

      const decoded = await ctx.decodeAudioData(ab);
      this.bufferCache.set(clip.assetId, decoded);
      return decoded;
    } catch (err) {
      console.warn('Audio decode skipped for clip:', clip.label, err);
      return null;
    }
  }

  async previewClip(clip: AudioClipEntry): Promise<void> {
    if (clip.muted) return;
    try {
      const buffer = await this.resolveClipBuffer(clip);
      if (!buffer || !this.ctx) return;

      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      const gain = this.ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(1.5, clip.volume));
      src.connect(gain);
      gain.connect(this.analyser ?? this.ctx.destination);
      src.start();
      this.activeSources.add(src);
      src.onended = () => this.activeSources.delete(src);
    } catch (err) {
      console.warn('Audio playback skipped:', err);
    }
  }

  async previewSpeechTest(): Promise<void> {
    const ctx = this.ensureContext();
    const dur = 1.3;
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * dur);
    const buf = ctx.createBuffer(1, len, sr);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      // 4 syllable vowel bursts ("ah-eh-oh-ah") to drive real analyser amplitude
      const syll = Math.max(0, Math.sin(Math.PI * ((t * 3.1) % 1)));
      const pitch = 185 + Math.sin(t * 7) * 28;
      const formant1 = Math.sin(2 * Math.PI * pitch * t) * 0.5;
      const formant2 = Math.sin(2 * Math.PI * (pitch * 3.2) * t) * 0.25;
      ch[i] = (formant1 + formant2) * syll * 0.7;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    gain.gain.value = 0.85;
    src.connect(gain);
    gain.connect(this.analyser ?? this.ctx!.destination);
    src.start();
    this.activeSources.add(src);
    src.onended = () => this.activeSources.delete(src);
  }

  stopAll(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped sources
      }
    }
    this.activeSources.clear();
  }
}

export const studioAudioEngine = new StudioAudioEngine();
