import { Howl, Howler } from "howler";

export type SoundEffectId =
  | "shoot"
  | "shotgun"
  | "slash"
  | "explosion"
  | "dash"
  | "ability"
  | "hit"
  | "pickup"
  | "fuse"
  | "wave";

function createWavDataUri(
  durationSec: number,
  sampleFn: (t: number, progress: number) => number
): string {
  const sampleRate = 22050;
  const numSamples = Math.max(1, Math.floor(sampleRate * durationSec));
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const progress = i / numSamples;
    const raw = Math.max(-1, Math.min(1, sampleFn(t, progress)));
    view.setInt16(44 + i * 2, Math.floor(raw * 32767), true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

class SoundManagerService {
  private sounds = new Map<SoundEffectId, Howl>();
  private lastPlayed = new Map<SoundEffectId, number>();
  private initialized = false;
  private muted = false;

  public init(): void {
    if (this.initialized) return;
    this.initialized = true;

    const defs: Record<
      SoundEffectId,
      { dur: number; vol: number; fn: (t: number, p: number) => number }
    > = {
      shoot: {
        dur: 0.085,
        vol: 0.25,
        fn: (t, p) => {
          const env = Math.pow(1 - p, 2.2);
          const freq = 580 - p * 420;
          const tone = Math.sin(2 * Math.PI * freq * t);
          const noise = (Math.random() * 2 - 1) * 0.35;
          return (tone * 0.7 + noise) * env;
        },
      },
      shotgun: {
        dur: 0.16,
        vol: 0.32,
        fn: (t, p) => {
          const env = Math.pow(1 - p, 1.8);
          const low = Math.sin(2 * Math.PI * (190 - p * 120) * t);
          const noise = (Math.random() * 2 - 1) * 0.75;
          return (low * 0.55 + noise * 0.65) * env;
        },
      },
      slash: {
        dur: 0.13,
        vol: 0.28,
        fn: (t, p) => {
          const env = Math.sin(p * Math.PI);
          const sweep = Math.sin(2 * Math.PI * (320 + p * 640) * t);
          const air = (Math.random() * 2 - 1) * 0.45;
          return (sweep * 0.55 + air * 0.55) * env;
        },
      },
      explosion: {
        dur: 0.36,
        vol: 0.4,
        fn: (t, p) => {
          const env = Math.pow(1 - p, 1.5);
          const rumble = Math.sin(2 * Math.PI * (95 - p * 65) * t);
          const crackle = (Math.random() * 2 - 1) * 0.85;
          return (rumble * 0.6 + crackle * 0.55) * env;
        },
      },
      dash: {
        dur: 0.14,
        vol: 0.26,
        fn: (t, p) => {
          const env = Math.pow(1 - p, 1.4);
          const whoosh = Math.sin(2 * Math.PI * (240 + p * 520) * t);
          const air = (Math.random() * 2 - 1) * 0.3;
          return (whoosh * 0.65 + air) * env;
        },
      },
      ability: {
        dur: 0.24,
        vol: 0.32,
        fn: (t, p) => {
          const env = Math.pow(1 - p, 1.2);
          const f1 = Math.sin(2 * Math.PI * (440 + p * 330) * t);
          const f2 = Math.sin(2 * Math.PI * (660 + p * 440) * t);
          return (f1 * 0.5 + f2 * 0.5) * env;
        },
      },
      hit: {
        dur: 0.11,
        vol: 0.3,
        fn: (t, p) => {
          const env = Math.pow(1 - p, 2);
          const thud = Math.sin(2 * Math.PI * (150 - p * 80) * t);
          return (thud * 0.75 + (Math.random() * 2 - 1) * 0.35) * env;
        },
      },
      pickup: {
        dur: 0.15,
        vol: 0.26,
        fn: (t, p) => {
          const env = Math.pow(1 - p, 1.3);
          const freq = p < 0.45 ? 660 : 990;
          return Math.sin(2 * Math.PI * freq * t) * env;
        },
      },
      fuse: {
        dur: 0.42,
        vol: 0.38,
        fn: (t, p) => {
          const env = Math.sin(Math.min(1, p * 1.15) * Math.PI);
          const f = 330 + p * 660;
          const chord =
            Math.sin(2 * Math.PI * f * t) * 0.5 +
            Math.sin(2 * Math.PI * f * 1.25 * t) * 0.3 +
            Math.sin(2 * Math.PI * f * 1.5 * t) * 0.3;
          return chord * env;
        },
      },
      wave: {
        dur: 0.45,
        vol: 0.34,
        fn: (t, p) => {
          const env = Math.sin(p * Math.PI);
          const horn =
            Math.sin(2 * Math.PI * 220 * t) * 0.55 +
            Math.sin(2 * Math.PI * 330 * t) * 0.35;
          return horn * env;
        },
      },
    };

    (Object.keys(defs) as SoundEffectId[]).forEach((id) => {
      const d = defs[id];
      const uri = createWavDataUri(d.dur, d.fn);
      this.sounds.set(
        id,
        new Howl({
          src: [uri],
          volume: d.vol,
          preload: true,
        })
      );
    });
  }

  public play(id: SoundEffectId, minIntervalMs = 45): void {
    if (this.muted) return;
    if (!this.initialized) this.init();

    const now = performance.now();
    const prev = this.lastPlayed.get(id) || 0;
    if (now - prev < minIntervalMs) return;
    this.lastPlayed.set(id, now);

    const sound = this.sounds.get(id);
    if (sound) {
      sound.play();
    }
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    Howler.mute(this.muted);
    return this.muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }
}

export const soundManager = new SoundManagerService();
