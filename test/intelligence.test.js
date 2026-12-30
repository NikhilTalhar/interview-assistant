const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  filterChatModels,
  extractJsonObject,
  parseIntelligenceSnapshot,
} = require('../dist/services/LLMService');
const { buildIntelligencePrompt, normalizeCopilotMode } = require('../dist/core/IntelligencePrompts');
const { SlidingWindowRateLimiter, parseRetryAfterMs } = require('../dist/audio/RateLimiter');

describe('filterChatModels', () => {
  it('excludes TTS/audio/guard models and prioritizes chat models', () => {
    const models = filterChatModels([
      { id: 'canopylabs/orpheus-arabic-saudi', active: true },
      { id: 'whisper-large-v3-turbo', active: true },
      { id: 'meta-llama/llama-guard-4-12b', active: true },
      { id: 'playai-tts', active: true },
      { id: 'llama-3.1-8b-instant', active: true },
      { id: 'llama-3.3-70b-versatile', active: true },
      { id: 'inactive-model', active: false },
    ]);

    assert.deepEqual(models, ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant']);
  });
});

describe('extractJsonObject & parseIntelligenceSnapshot', () => {
  it('extracts JSON wrapped in prose or code fences', () => {
    const raw = 'Here is the analysis:\n```json\n{"summary":"Buyer wants a 7-day trip","extractedFacts":["Budget: ₹1.5L"],"checklist":[{"label":"Budget","done":true,"value":"₹1.5L"},{"label":"Travellers","done":false,"value":""}],"intentAndTone":"Interested","objections":[],"missingInfo":["Traveller count"],"nextBestQuestion":"How many people are travelling?","suggestedResponse":"That budget works great—how many travellers?"}\n```';
    const snapshot = parseIntelligenceSnapshot(raw, 'sales');

    assert.equal(snapshot.mode, 'sales');
    assert.equal(snapshot.summary, 'Buyer wants a 7-day trip');
    assert.deepEqual(snapshot.extractedFacts, ['Budget: ₹1.5L']);
    assert.equal(snapshot.checklist.length, 2);
    assert.deepEqual(snapshot.checklist[0], { label: 'Budget', done: true, value: '₹1.5L' });
    assert.deepEqual(snapshot.checklist[1], { label: 'Travellers', done: false, value: '' });
    assert.deepEqual(snapshot.missingInfo, ['Traveller count']);
    assert.equal(snapshot.nextBestQuestion, 'How many people are travelling?');
  });

  it('gracefully falls back when model returns plain text', () => {
    const snapshot = parseIntelligenceSnapshot('Ask about traveller count and destination.', 'sales');
    assert.equal(snapshot.mode, 'sales');
    assert.ok(snapshot.summary.includes('Ask about traveller count'));
    assert.equal(snapshot.suggestedResponse, 'Ask about traveller count and destination.');
  });

  it('returns null from extractJsonObject when no object exists', () => {
    assert.equal(extractJsonObject('plain text only'), null);
  });
});

describe('IntelligencePrompts', () => {
  it('normalizes unknown modes to sales and builds distinct prompts', () => {
    assert.equal(normalizeCopilotMode('unknown'), 'sales');
    assert.equal(normalizeCopilotMode('meeting'), 'meeting');
    assert.equal(normalizeCopilotMode('assistant'), 'assistant');
    assert.equal(normalizeCopilotMode('interview'), 'interview');

    assert.ok(buildIntelligencePrompt('sales').includes('sales & consulting'));
    assert.ok(buildIntelligencePrompt('meeting').includes('meeting intelligence'));
    assert.ok(buildIntelligencePrompt('assistant').includes('personal AI assistant'));
    assert.ok(buildIntelligencePrompt('interview').includes('interview copilot'));
  });
});

describe('SlidingWindowRateLimiter', () => {
  it('enforces maxRequests within the sliding window and recovers after expiry', () => {
    const limiter = new SlidingWindowRateLimiter({ maxRequests: 2, windowMs: 10000 });

    assert.equal(limiter.tryAcquire(1000).allowed, true);
    assert.equal(limiter.tryAcquire(2000).allowed, true);

    const blocked = limiter.tryAcquire(3000);
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.retryAfterMs, 8000);

    // After oldest expires at 11000
    assert.equal(limiter.tryAcquire(11001).allowed, true);
  });

  it('respects explicit backoff cooldown after 429', () => {
    const limiter = new SlidingWindowRateLimiter({ maxRequests: 10, windowMs: 60000 });
    limiter.applyBackoff(6000, 5000);

    const blocked = limiter.tryAcquire(7000);
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.retryAfterMs, 4000);

    assert.equal(limiter.tryAcquire(11001).allowed, true);
  });
});

describe('parseRetryAfterMs', () => {
  it('parses Groq retry hint accurately', () => {
    assert.equal(parseRetryAfterMs('Please try again in 6s.'), 6000);
    assert.equal(parseRetryAfterMs('Please try again in 250ms.'), 250);
    assert.equal(parseRetryAfterMs('Please try again in 1.5m.'), 90000);
    assert.equal(parseRetryAfterMs('No hint here', 5000), 5000);
  });
});
