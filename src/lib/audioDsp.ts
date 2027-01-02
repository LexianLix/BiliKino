import type { AudioProfile } from "./api";

export type EqPresetId =
  | "flat"
  | "cinema"
  | "concert"
  | "vocal"
  | "night"
  | "custom";

export const EQ_BANDS = [
  { freq: 60, label: "60Hz", desc: "重低音", type: "lowshelf" as BiquadFilterType },
  { freq: 230, label: "230Hz", desc: "温暖", type: "peaking" as BiquadFilterType },
  { freq: 910, label: "910Hz", desc: "中频", type: "peaking" as BiquadFilterType },
  { freq: 3600, label: "3.6kHz", desc: "人声", type: "peaking" as BiquadFilterType },
  { freq: 12000, label: "12kHz", desc: "空气感", type: "highshelf" as BiquadFilterType },
] as const;

export const EQ_PRESETS: Record<
  Exclude<EqPresetId, "custom">,
  { label: string; gains: [number, number, number, number, number] }
> = {
  flat: { label: "原声直出", gains: [0, 0, 0, 0, 0] },
  cinema: { label: "影院重低音", gains: [5.5, 2.5, -1.0, 2.0, 3.0] },
  concert: { label: "演唱会现场", gains: [4.0, 1.5, 0.5, 3.5, 5.0] },
  vocal: { label: "人声清晰", gains: [-3.0, -1.0, 2.0, 5.5, 1.5] },
  night: { label: "深夜护耳", gains: [-4.0, 0.5, 1.5, 2.5, -2.5] },
};

/**
 * Zero-latency WebAudio Cinema DSP + 5-Band Parametric Equalizer + 300% Loudness Booster.
 * Works cleanly on our CORS-enabled local Rust media proxy (127.0.0.1).
 */
export class CinemaAudioDsp {
  private ctx: AudioContext | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private highPass: BiquadFilterNode | null = null;
  private eqNodes: BiquadFilterNode[] = [];
  private compressor: DynamicsCompressorNode | null = null;
  private makeupGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private attachedEl: HTMLMediaElement | null = null;
  private currentProfile: AudioProfile = "normal";
  private currentBoost = 1.0;
  private currentEqGains: [number, number, number, number, number] = [0, 0, 0, 0, 0];

  private hasActiveProcessing() {
    return (
      this.currentProfile !== "normal" ||
      this.currentBoost > 1.01 ||
      this.currentEqGains.some((g) => Math.abs(g) > 0.05)
    );
  }

  attach(
    el: HTMLMediaElement,
    profile: AudioProfile,
    boost = 1.0,
    eqGains?: [number, number, number, number, number],
  ) {
    this.currentProfile = profile;
    this.currentBoost = Math.max(1.0, Math.min(3.0, boost || 1.0));
    if (eqGains && eqGains.length === 5) {
      this.currentEqGains = [...eqGains] as [number, number, number, number, number];
    }
    if (this.attachedEl === el) {
      this.applySettings();
      return;
    }
    if (!this.hasActiveProcessing() && !this.ctx) {
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(el);
      const highPass = ctx.createBiquadFilter();
      highPass.type = "highpass";
      highPass.frequency.value = 20;

      const eqNodes = EQ_BANDS.map((band) => {
        const node = ctx.createBiquadFilter();
        node.type = band.type;
        node.frequency.value = band.freq;
        node.Q.value = 1.05;
        node.gain.value = 0;
        return node;
      });

      const compressor = ctx.createDynamicsCompressor();
      const makeupGain = ctx.createGain();
      makeupGain.gain.value = 1.0;

      // Brickwall safety limiter prevents speaker clipping when EQ + volume boost stack
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -1.5;
      limiter.knee.value = 4;
      limiter.ratio.value = 16;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.08;

      let prev: AudioNode = source;
      prev.connect(highPass);
      prev = highPass;
      for (const eq of eqNodes) {
        prev.connect(eq);
        prev = eq;
      }
      prev.connect(compressor);
      compressor.connect(makeupGain);
      makeupGain.connect(limiter);
      limiter.connect(ctx.destination);

      this.ctx = ctx;
      this.source = source;
      this.highPass = highPass;
      this.eqNodes = eqNodes;
      this.compressor = compressor;
      this.makeupGain = makeupGain;
      this.limiter = limiter;
      this.attachedEl = el;
      this.applySettings();
    } catch {
      // Safely ignore if WebView restricts AudioContext
    }
  }

  setProfile(profile: AudioProfile, el?: HTMLMediaElement | null) {
    this.currentProfile = profile;
    if (el && !this.attachedEl && this.hasActiveProcessing()) {
      this.attach(el, profile, this.currentBoost, this.currentEqGains);
      return;
    }
    this.applySettings();
  }

  setBoost(boost: number, el?: HTMLMediaElement | null) {
    this.currentBoost = Math.max(1.0, Math.min(3.0, boost || 1.0));
    if (el && !this.attachedEl && this.hasActiveProcessing()) {
      this.attach(el, this.currentProfile, this.currentBoost, this.currentEqGains);
      return;
    }
    this.applySettings();
  }

  setEqGains(
    gains: [number, number, number, number, number],
    el?: HTMLMediaElement | null,
  ) {
    this.currentEqGains = gains.map((g) => Math.max(-12, Math.min(12, g))) as [
      number,
      number,
      number,
      number,
      number,
    ];
    if (el && !this.attachedEl && this.hasActiveProcessing()) {
      this.attach(el, this.currentProfile, this.currentBoost, this.currentEqGains);
      return;
    }
    this.applySettings();
  }

  private applySettings() {
    if (
      !this.ctx ||
      !this.highPass ||
      !this.compressor ||
      !this.makeupGain ||
      this.eqNodes.length !== 5
    ) {
      return;
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    const now = this.ctx.currentTime;
    const boost = this.currentBoost;

    // Layer user 5-band EQ on top of gentle profile vocal lift
    const profilePresenceBonus =
      this.currentProfile === "voice"
        ? 3.2
        : this.currentProfile === "night"
          ? 1.2
          : 0;
    this.eqNodes.forEach((node, idx) => {
      const bonus = idx === 3 ? profilePresenceBonus : 0;
      const target = Math.max(-12, Math.min(14, (this.currentEqGains[idx] ?? 0) + bonus));
      node.gain.setTargetAtTime(target, now, 0.04);
    });

    if (this.currentProfile === "night") {
      this.highPass.frequency.setTargetAtTime(45, now, 0.05);
      this.compressor.threshold.setTargetAtTime(-28, now, 0.05);
      this.compressor.knee.setTargetAtTime(24, now, 0.05);
      this.compressor.ratio.setTargetAtTime(8, now, 0.05);
      this.compressor.attack.setTargetAtTime(0.005, now, 0.05);
      this.compressor.release.setTargetAtTime(0.22, now, 0.05);
      this.makeupGain.gain.setTargetAtTime(1.38 * boost, now, 0.05);
    } else if (this.currentProfile === "voice") {
      this.highPass.frequency.setTargetAtTime(115, now, 0.05);
      this.compressor.threshold.setTargetAtTime(-20, now, 0.05);
      this.compressor.knee.setTargetAtTime(18, now, 0.05);
      this.compressor.ratio.setTargetAtTime(4, now, 0.05);
      this.compressor.attack.setTargetAtTime(0.01, now, 0.05);
      this.compressor.release.setTargetAtTime(0.18, now, 0.05);
      this.makeupGain.gain.setTargetAtTime(1.22 * boost, now, 0.05);
    } else {
      this.highPass.frequency.setTargetAtTime(20, now, 0.05);
      this.compressor.threshold.setTargetAtTime(0, now, 0.05);
      this.compressor.ratio.setTargetAtTime(1, now, 0.05);
      this.makeupGain.gain.setTargetAtTime(boost, now, 0.05);
    }
  }

  resume() {
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  dispose() {
    try {
      this.source?.disconnect();
      this.limiter?.disconnect();
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.source = null;
    this.highPass = null;
    this.eqNodes = [];
    this.compressor = null;
    this.makeupGain = null;
    this.limiter = null;
    this.attachedEl = null;
  }
}
