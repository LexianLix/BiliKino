import type { AudioProfile } from "./api";

/**
 * Zero-latency WebAudio Cinema DSP + 300% Loudness Booster engine.
 * Works cleanly on our CORS-enabled local Rust media proxy (127.0.0.1).
 * - normal: transparent bypass (or clean anti-clipping gain boost when boost > 1.0)
 * - night:  gentle loudness compressor that tames sudden explosions/screams & lifts quiet dialogue
 * - voice:  podcast/lecture clarity (high-pass rumble cut + 2.8kHz vocal presence lift + light leveling)
 * - boost:  1.0x .. 3.0x volume gain with DynamicsCompressor brickwall safety limiter
 */
export class CinemaAudioDsp {
  private ctx: AudioContext | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private highPass: BiquadFilterNode | null = null;
  private presence: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private makeupGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private attachedEl: HTMLMediaElement | null = null;
  private currentProfile: AudioProfile = "normal";
  private currentBoost = 1.0;

  attach(el: HTMLMediaElement, profile: AudioProfile, boost = 1.0) {
    this.currentProfile = profile;
    this.currentBoost = Math.max(1.0, Math.min(3.0, boost || 1.0));
    if (this.attachedEl === el) {
      this.applySettings();
      return;
    }
    if (profile === "normal" && this.currentBoost <= 1.01 && !this.ctx) {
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

      const presence = ctx.createBiquadFilter();
      presence.type = "peaking";
      presence.frequency.value = 2800;
      presence.Q.value = 1.1;
      presence.gain.value = 0;

      const compressor = ctx.createDynamicsCompressor();
      const makeupGain = ctx.createGain();
      makeupGain.gain.value = 1.0;

      // Brickwall safety limiter prevents speaker clipping when volume boost > 100%
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -1.5;
      limiter.knee.value = 4;
      limiter.ratio.value = 16;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.08;

      source.connect(highPass);
      highPass.connect(presence);
      presence.connect(compressor);
      compressor.connect(makeupGain);
      makeupGain.connect(limiter);
      limiter.connect(ctx.destination);

      this.ctx = ctx;
      this.source = source;
      this.highPass = highPass;
      this.presence = presence;
      this.compressor = compressor;
      this.makeupGain = makeupGain;
      this.limiter = limiter;
      this.attachedEl = el;
      this.applySettings();
    } catch {
      // Safely ignore if browser restricts AudioContext
    }
  }

  setProfile(profile: AudioProfile) {
    this.currentProfile = profile;
    this.applySettings();
  }

  setBoost(boost: number, el?: HTMLMediaElement | null) {
    this.currentBoost = Math.max(1.0, Math.min(3.0, boost || 1.0));
    if (el && !this.attachedEl && this.currentBoost > 1.01) {
      this.attach(el, this.currentProfile, this.currentBoost);
      return;
    }
    this.applySettings();
  }

  private applySettings() {
    if (
      !this.ctx ||
      !this.highPass ||
      !this.presence ||
      !this.compressor ||
      !this.makeupGain
    ) {
      return;
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    const now = this.ctx.currentTime;
    const boost = this.currentBoost;
    if (this.currentProfile === "night") {
      this.highPass.frequency.setTargetAtTime(45, now, 0.05);
      this.presence.gain.setTargetAtTime(1.8, now, 0.05);
      this.compressor.threshold.setTargetAtTime(-28, now, 0.05);
      this.compressor.knee.setTargetAtTime(24, now, 0.05);
      this.compressor.ratio.setTargetAtTime(8, now, 0.05);
      this.compressor.attack.setTargetAtTime(0.005, now, 0.05);
      this.compressor.release.setTargetAtTime(0.22, now, 0.05);
      this.makeupGain.gain.setTargetAtTime(1.38 * boost, now, 0.05);
    } else if (this.currentProfile === "voice") {
      this.highPass.frequency.setTargetAtTime(115, now, 0.05);
      this.presence.gain.setTargetAtTime(4.8, now, 0.05);
      this.compressor.threshold.setTargetAtTime(-20, now, 0.05);
      this.compressor.knee.setTargetAtTime(18, now, 0.05);
      this.compressor.ratio.setTargetAtTime(4, now, 0.05);
      this.compressor.attack.setTargetAtTime(0.01, now, 0.05);
      this.compressor.release.setTargetAtTime(0.18, now, 0.05);
      this.makeupGain.gain.setTargetAtTime(1.22 * boost, now, 0.05);
    } else {
      this.highPass.frequency.setTargetAtTime(20, now, 0.05);
      this.presence.gain.setTargetAtTime(0, now, 0.05);
      this.compressor.threshold.setTargetAtTime(0, now, 0.05);
      this.compressor.ratio.setTargetAtTime(1, now, 0.05);
      this.makeupGain.gain.setTargetAtTime(boost, now, 0.05);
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
    this.presence = null;
    this.compressor = null;
    this.makeupGain = null;
    this.limiter = null;
    this.attachedEl = null;
  }
}
