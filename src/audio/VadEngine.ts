export interface VadConfig {
  /** Minimum RMS threshold above noise floor to start speech */
  speechThreshold?: number;
  /** Silence duration (ms) after speech before closing an utterance */
  silenceHangMs?: number;
  /** Minimum speech duration (ms) before emitting a segment */
  minSpeechMs?: number;
  /** Maximum segment length (ms) to bound latency and stay safe with API limits */
  maxSegmentMs?: number;
}

export type VadEvent = 'none' | 'speech_start' | 'end_of_speech' | 'max_duration';

/**
 * Adaptive energy-based Voice Activity Detector (R2.3).
 * Replaces blind fixed-clock slicing by closing audio segments at natural speech pauses.
 */
export class VadEngine {
  private readonly baseThreshold: number;
  private readonly silenceHangMs: number;
  private readonly minSpeechMs: number;
  private readonly maxSegmentMs: number;

  private noiseFloor = 0.004;
  private speaking = false;
  private speechStartedAt = 0;
  private lastVoiceAt = 0;
  private peakRms = 0;

  constructor(config: VadConfig = {}) {
    this.baseThreshold = config.speechThreshold ?? 0.015;
    this.silenceHangMs = config.silenceHangMs ?? 1200;
    this.minSpeechMs = config.minSpeechMs ?? 700;
    this.maxSegmentMs = config.maxSegmentMs ?? 12_000;
  }

  public isSpeaking(): boolean {
    return this.speaking;
  }

  public getPeakRms(): number {
    return this.peakRms;
  }

  public getEffectiveThreshold(): number {
    return Math.max(this.baseThreshold, this.noiseFloor * 2.4);
  }

  public processFrame(rms: number, now = Date.now()): VadEvent {
    const safeRms = Number.isFinite(rms) && rms > 0 ? rms : 0;
    const threshold = this.getEffectiveThreshold();

    if (safeRms >= threshold) {
      this.lastVoiceAt = now;
      if (safeRms > this.peakRms) this.peakRms = safeRms;

      if (!this.speaking) {
        this.speaking = true;
        this.speechStartedAt = now;
        return 'speech_start';
      }

      if (now - this.speechStartedAt >= this.maxSegmentMs) {
        this.speaking = false;
        return 'max_duration';
      }
      return 'none';
    }

    // Gently adapt noise floor only during non-speech
    if (!this.speaking) {
      this.noiseFloor = this.noiseFloor * 0.95 + safeRms * 0.05;
      return 'none';
    }

    // Currently speaking — check if silence hang-time has elapsed
    const speechDuration = this.lastVoiceAt - this.speechStartedAt;
    const silenceDuration = now - this.lastVoiceAt;

    if (silenceDuration >= this.silenceHangMs && speechDuration >= this.minSpeechMs) {
      this.speaking = false;
      return 'end_of_speech';
    }

    if (now - this.speechStartedAt >= this.maxSegmentMs) {
      this.speaking = false;
      return 'max_duration';
    }

    return 'none';
  }

  public reset(): void {
    this.speaking = false;
    this.speechStartedAt = 0;
    this.lastVoiceAt = 0;
    this.peakRms = 0;
  }
}
