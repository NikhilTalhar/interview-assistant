export type SpeakerSource = 'you' | 'other';

export interface TranscriptEntry {
  id: string;
  source: SpeakerSource;
  text: string;
  timestamp: number;
  durationMs: number;
}

export interface RawTranscriptChunk {
  source: SpeakerSource;
  text: string;
  timestamp: number;
  durationMs?: number;
  rms?: number;
}

export interface TranscriptEngineOptions {
  /** Minimum RMS amplitude required to keep borderline Whisper phrases */
  lowEnergyRmsThreshold?: number;
  /** Window (ms) in which identical text from the same speaker is treated as duplicate */
  dedupeWindowMs?: number;
  /** Window (ms) in which consecutive chunks from the same speaker merge into one turn (0 disables) */
  mergeWindowMs?: number;
  /** Maximum entries retained in memory */
  maxEntries?: number;
}

const KNOWN_HALLUCINATIONS = new Set([
  'thank you.',
  'thank you',
  'thanks for watching.',
  'thanks for watching',
  'thank you for watching.',
  'thank you for watching',
  'please subscribe.',
  'bye.',
  'you',
  '[blank_audio]',
  '(blank audio)',
  '...',
  '.',
]);

function normalizeText(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

function comparisonKey(text: string): string {
  return normalizeText(text).toLowerCase().replace(/[^\w\s]/g, '');
}

/**
 * Pure, testable rolling transcript manager for dual-source audio (You vs Other).
 * Handles normalization, silence/hallucination filtering, deduplication, ordering,
 * and formatting for LLM context injection.
 */
export class TranscriptEngine {
  private entries: TranscriptEntry[] = [];
  private seq = 0;
  private readonly lowEnergyRmsThreshold: number;
  private readonly dedupeWindowMs: number;
  private readonly mergeWindowMs: number;
  private readonly maxEntries: number;

  constructor(options: TranscriptEngineOptions = {}) {
    this.lowEnergyRmsThreshold = options.lowEnergyRmsThreshold ?? 0.015;
    this.dedupeWindowMs = options.dedupeWindowMs ?? 6000;
    this.mergeWindowMs = options.mergeWindowMs ?? 0;
    this.maxEntries = options.maxEntries ?? 500;
  }

  /**
   * Returns true if a Whisper chunk should be kept; false if empty or a likely silence artifact.
   */
  public shouldAccept(chunk: RawTranscriptChunk): boolean {
    const cleaned = normalizeText(chunk.text);
    if (!cleaned || cleaned.length < 2) {
      return false;
    }

    const lower = cleaned.toLowerCase();
    if (lower === '[blank_audio]' || lower === '(blank audio)' || /^[\.\s\-_,!?]+$/.test(lower)) {
      return false;
    }

    // If audio energy is reported as near-silence, drop classic Whisper hallucination phrases
    if (typeof chunk.rms === 'number' && chunk.rms < this.lowEnergyRmsThreshold) {
      if (KNOWN_HALLUCINATIONS.has(lower)) {
        return false;
      }
    }

    return true;
  }

  /**
   * Adds a transcribed chunk into the ordered transcript if valid and non-duplicate.
   * Returns the created entry or null if filtered/deduplicated.
   */
  public addChunk(chunk: RawTranscriptChunk): TranscriptEntry | null {
    return this.addChunkWithMeta(chunk)?.entry ?? null;
  }

  /**
   * Same as addChunk(), but also reports whether the chunk merged into the previous same-speaker turn.
   */
  public addChunkWithMeta(chunk: RawTranscriptChunk): { entry: TranscriptEntry; merged: boolean } | null {
    if (!this.shouldAccept(chunk)) {
      return null;
    }

    const text = normalizeText(chunk.text);
    const key = comparisonKey(text);
    const timestamp = Number.isFinite(chunk.timestamp) ? chunk.timestamp : Date.now();
    const durationMs = Math.max(0, chunk.durationMs ?? 0);

    // Deduplicate identical text from the same speaker inside dedupeWindowMs
    const isDuplicate = this.entries.some(
      (entry) =>
        entry.source === chunk.source &&
        Math.abs(timestamp - entry.timestamp) <= this.dedupeWindowMs &&
        comparisonKey(entry.text) === key
    );

    if (isDuplicate) {
      return null;
    }

    // Merge consecutive same-speaker chunks within mergeWindowMs into a single clean turn
    if (this.mergeWindowMs > 0 && this.entries.length > 0) {
      const last = this.entries[this.entries.length - 1];
      if (
        last.source === chunk.source &&
        timestamp >= last.timestamp &&
        timestamp - last.timestamp <= this.mergeWindowMs
      ) {
        last.text = `${last.text} ${text}`.trim();
        last.durationMs += durationMs;
        return { entry: { ...last }, merged: true };
      }
    }

    this.seq += 1;
    const entry: TranscriptEntry = {
      id: `tx_${this.seq}`,
      source: chunk.source,
      text,
      timestamp,
      durationMs,
    };

    this.entries.push(entry);
    // Keep strictly chronological by timestamp, then insertion order
    this.entries.sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id));

    if (this.entries.length > this.maxEntries) {
      this.entries = this.entries.slice(this.entries.length - this.maxEntries);
    }

    return { entry, merged: false };
  }

  public getEntries(): TranscriptEntry[] {
    return [...this.entries];
  }

  public getRecentEntries(limit: number): TranscriptEntry[] {
    if (limit <= 0) return [];
    return this.entries.slice(-limit);
  }

  public clear(): void {
    this.entries = [];
  }

  /**
   * Formats recent transcript lines as speaker-tagged text for LLM context providers.
   */
  public formatForContext(maxLines = 24): string {
    const recent = this.getRecentEntries(maxLines);
    if (recent.length === 0) return '';
    return recent
      .map((e) => `${e.source === 'you' ? 'You' : 'Other'}: ${e.text}`)
      .join('\n');
  }
}

/**
 * Helper to determine if an audio segment's RMS level counts as speech vs silence.
 */
export function isAudibleSegment(rms: number, threshold = 0.008): boolean {
  return Number.isFinite(rms) && rms >= threshold;
}
