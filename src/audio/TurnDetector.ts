const INCOMPLETE_TRAILING_WORDS = new Set([
  'and', 'but', 'or', 'so', 'because', 'since', 'although', 'though',
  'if', 'when', 'while', 'that', 'which', 'who', 'where', 'with',
  'for', 'to', 'of', 'in', 'on', 'at', 'about', 'around', 'from', 'into',
  'a', 'an', 'the', 'my', 'your', 'our', 'is', 'are', 'was', 'were',
  'um', 'uh', 'erm', 'hmm', 'well', 'like', 'maybe', 'actually',
]);

export interface TurnWaitOptions {
  /** Wait time (ms) when a sentence ends cleanly with punctuation */
  completeMs?: number;
  /** Extended wait time (ms) when the speaker paused mid-thought */
  incompleteMs?: number;
  /** Default wait time (ms) for neutral utterances without punctuation */
  defaultMs?: number;
}

/**
 * Returns true if the transcript text appears to end mid-sentence or on a filler word,
 * signaling that the assistant should keep listening through a natural pause.
 */
export function looksIncompleteTurn(rawText: string): boolean {
  const text = (rawText || '').trim();
  if (!text) return true;

  // Ends with continuation punctuation
  if (/[,:;…\-—]$|\.{2,}$/.test(text)) {
    return true;
  }

  // Strip trailing non-word punctuation for word inspection
  const words = text
    .replace(/[.!?]+$/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) return true;

  const lastWord = words[words.length - 1].toLowerCase().replace(/[^a-z']/g, '');
  if (INCOMPLETE_TRAILING_WORDS.has(lastWord)) {
    return true;
  }

  // Very short fragments without terminal punctuation are often the start of a thought
  if (words.length < 3 && !/[.!?]$/.test(text)) {
    return true;
  }

  return false;
}

/**
 * Computes how long (ms) to wait after an OTHER utterance before auto-generating advice,
 * giving speakers breathing room for natural pauses without cutting them off.
 */
export function getTurnWaitMs(rawText: string, options: TurnWaitOptions = {}): number {
  const completeMs = options.completeMs ?? 2800;
  const incompleteMs = options.incompleteMs ?? 5500;
  const defaultMs = options.defaultMs ?? 3800;

  const text = (rawText || '').trim();
  if (!text) return incompleteMs;

  if (looksIncompleteTurn(text)) {
    return incompleteMs;
  }

  if (/[.!?]$/.test(text)) {
    return completeMs;
  }

  return defaultMs;
}
