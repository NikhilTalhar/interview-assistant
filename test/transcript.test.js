const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { TranscriptEngine, isAudibleSegment } = require('../dist/audio/TranscriptEngine');
const { looksIncompleteTurn, getTurnWaitMs } = require('../dist/audio/TurnDetector');

describe('TranscriptEngine', () => {
  it('orders entries chronologically across dual speakers', () => {
    const engine = new TranscriptEngine();

    engine.addChunk({ source: 'other', text: 'What is your budget?', timestamp: 2000, rms: 0.08 });
    engine.addChunk({ source: 'you', text: 'Hello, thanks for calling.', timestamp: 1000, rms: 0.09 });
    engine.addChunk({ source: 'you', text: 'Around 1.5 lakh.', timestamp: 3000, rms: 0.07 });

    const entries = engine.getEntries();
    assert.equal(entries.length, 3);
    assert.deepEqual(
      entries.map((e) => [e.source, e.text]),
      [
        ['you', 'Hello, thanks for calling.'],
        ['other', 'What is your budget?'],
        ['you', 'Around 1.5 lakh.'],
      ]
    );
  });

  it('filters empty text and low-energy Whisper hallucination phrases', () => {
    const engine = new TranscriptEngine({ lowEnergyRmsThreshold: 0.015 });

    assert.equal(engine.addChunk({ source: 'other', text: '   ', timestamp: 1000 }), null);
    assert.equal(engine.addChunk({ source: 'other', text: '[BLANK_AUDIO]', timestamp: 1500 }), null);
    assert.equal(engine.addChunk({ source: 'other', text: '...', timestamp: 1600 }), null);
    assert.equal(
      engine.addChunk({ source: 'other', text: 'Thank you for watching.', timestamp: 2000, rms: 0.005 }),
      null
    );
    // Same phrase WITH real speech energy should be kept
    const real = engine.addChunk({
      source: 'other',
      text: 'Thank you for watching.',
      timestamp: 3000,
      rms: 0.06,
    });
    assert.ok(real);
    assert.equal(engine.getEntries().length, 1);
  });

  it('deduplicates identical phrases from the same speaker within the window', () => {
    const engine = new TranscriptEngine({ dedupeWindowMs: 5000 });

    const a = engine.addChunk({ source: 'other', text: 'We travel in March.', timestamp: 1000, rms: 0.08 });
    const b = engine.addChunk({ source: 'other', text: 'we travel in march', timestamp: 3500, rms: 0.08 });
    // Same text from the OTHER speaker should still be accepted
    const c = engine.addChunk({ source: 'you', text: 'We travel in March.', timestamp: 3600, rms: 0.08 });
    // Outside the dedupe window should be accepted again
    const d = engine.addChunk({ source: 'other', text: 'We travel in March.', timestamp: 8000, rms: 0.08 });

    assert.ok(a);
    assert.equal(b, null);
    assert.ok(c);
    assert.ok(d);
    assert.equal(engine.getEntries().length, 3);
  });

  it('formats recent entries for LLM context and clears cleanly', () => {
    const engine = new TranscriptEngine();
    engine.addChunk({ source: 'other', text: 'Line 1', timestamp: 1000, rms: 0.05 });
    engine.addChunk({ source: 'you', text: 'Line 2', timestamp: 2000, rms: 0.05 });
    engine.addChunk({ source: 'other', text: 'Line 3', timestamp: 3000, rms: 0.05 });

    const formatted = engine.formatForContext(2);
    assert.equal(formatted, 'You: Line 2\nOther: Line 3');

    engine.clear();
    assert.equal(engine.getEntries().length, 0);
    assert.equal(engine.formatForContext(), '');
  });

  it('respects maxEntries retention cap', () => {
    const engine = new TranscriptEngine({ maxEntries: 3 });
    for (let i = 1; i <= 5; i++) {
      engine.addChunk({ source: 'you', text: `Message ${i}`, timestamp: i * 10000, rms: 0.1 });
    }
    const entries = engine.getEntries();
    assert.equal(entries.length, 3);
    assert.deepEqual(entries.map((e) => e.text), ['Message 3', 'Message 4', 'Message 5']);
  });
});

describe('isAudibleSegment', () => {
  it('detects silence vs audible RMS levels safely', () => {
    assert.equal(isAudibleSegment(0), false);
    assert.equal(isAudibleSegment(0.004, 0.008), false);
    assert.equal(isAudibleSegment(0.012, 0.008), true);
    assert.equal(isAudibleSegment(Number.NaN), false);
  });
});

describe('TranscriptEngine same-speaker merging', () => {
  it('merges consecutive chunks from the same speaker within mergeWindowMs', () => {
    const engine = new TranscriptEngine({ mergeWindowMs: 12000 });

    const r1 = engine.addChunkWithMeta({ source: 'other', text: 'I want a trip to Goa', timestamp: 1000, rms: 0.08 });
    const r2 = engine.addChunkWithMeta({ source: 'other', text: 'for seven days in March.', timestamp: 9000, rms: 0.08 });
    const r3 = engine.addChunkWithMeta({ source: 'you', text: 'Got it, what is your budget?', timestamp: 11000, rms: 0.08 });

    assert.equal(r1.merged, false);
    assert.equal(r2.merged, true);
    assert.equal(r3.merged, false);
    assert.equal(engine.getEntries().length, 2);
    assert.equal(engine.getEntries()[0].text, 'I want a trip to Goa for seven days in March.');
  });
});

describe('TurnDetector', () => {
  it('identifies incomplete mid-thought utterances vs completed sentences', () => {
    assert.equal(looksIncompleteTurn('My budget is around'), true);
    assert.equal(looksIncompleteTurn('We want adventure and'), true);
    assert.equal(looksIncompleteTurn('I am thinking, um...'), true);
    assert.equal(looksIncompleteTurn('Sure,'), true);
    assert.equal(looksIncompleteTurn('My budget is 1.5 lakh for 7 days.'), false);
    assert.equal(looksIncompleteTurn('What packages do you recommend?'), false);
  });

  it('extends hang-time wait for incomplete pauses', () => {
    assert.equal(getTurnWaitMs('We want rafting and'), 5500);
    assert.equal(getTurnWaitMs('We want rafting and a quiet resort.'), 2800);
    assert.equal(getTurnWaitMs('We are four friends travelling'), 3800);
  });
});
