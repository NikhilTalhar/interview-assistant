const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { KnowledgeBase } = require('../dist/core/KnowledgeBase');
const { MemoryStore } = require('../dist/core/MemoryStore');
const { VadEngine } = require('../dist/audio/VadEngine');
const { ActionGate } = require('../dist/core/ActionGate');
const { buildIcsContent, buildMailtoUrl } = require('../dist/services/CalendarService');
const {
  isPublicHttpUrl,
  htmlToReadableText,
  extractRelevantSnippets,
} = require('../dist/services/WebResearchService');

function makeTempFile(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ia-r2-test-'));
  return path.join(dir, name);
}

describe('R2.1 KnowledgeBase & Battlecards', () => {
  it('stores docs, retrieves cited excerpts, and matches objection battlecards', () => {
    const file = makeTempFile('kb.json');
    const kb = new KnowledgeBase(file);

    kb.addDocument({
      title: 'Travel Packages 2026',
      content: 'Goa Adventure & Relax (7 days): ₹1.4 lakh for up to 4 friends. Includes river rafting and a quiet beach resort in March.',
      tags: ['travel', 'goa', 'pricing'],
    });
    kb.addBattlecard({
      trigger: 'too expensive',
      response: 'We include private transfers and rafting so all-in cost is 15% lower.',
      proofPoint: '94% client satisfaction across 200+ group trips.',
    });

    const reloaded = new KnowledgeBase(file);
    const hits = reloaded.search('7 days March rafting budget');
    assert.equal(hits.length, 1);
    assert.equal(hits[0].title, 'Travel Packages 2026');

    const cards = reloaded.matchBattlecards('That sounds a bit too expensive for us.');
    assert.equal(cards.length, 1);
    assert.ok(cards[0].response.includes('15% lower'));

    const block = reloaded.buildContextBlock('March rafting feels too expensive');
    assert.ok(block.includes('[Source: Travel Packages 2026]'));
    assert.ok(block.includes('[Trigger: "too expensive"]'));

    fs.rmSync(path.dirname(file), { recursive: true, force: true });
  });
});

describe('R2.2 MemoryStore', () => {
  it('persists profile and deduplicates durable facts', () => {
    const file = makeTempFile('memory.json');
    const mem = new MemoryStore(file);

    mem.updateProfile({ name: 'Nikhil', role: 'Sales Lead', company: 'Acme Travel', writingTone: 'warm and crisp' });
    mem.addFact('Offer 10% group discount for 4+ travellers', 'preference');
    mem.addFact('offer 10% group discount for 4+ travellers', 'preference');

    const reloaded = new MemoryStore(file);
    assert.equal(reloaded.getProfile().name, 'Nikhil');
    assert.equal(reloaded.listFacts().length, 1);

    const ctx = reloaded.buildProfileContext();
    assert.ok(ctx.includes('User Name: Nikhil'));
    assert.ok(ctx.includes('10% group discount'));

    fs.rmSync(path.dirname(file), { recursive: true, force: true });
  });
});

describe('R2.3 VadEngine', () => {
  it('emits speech_start and end_of_speech after natural silence hang-time', () => {
    const vad = new VadEngine({ speechThreshold: 0.02, silenceHangMs: 1200, minSpeechMs: 700, maxSegmentMs: 10000 });

    assert.equal(vad.processFrame(0.002, 0), 'none');
    assert.equal(vad.processFrame(0.08, 1000), 'speech_start');
    assert.equal(vad.processFrame(0.07, 1900), 'none');
    assert.equal(vad.processFrame(0.002, 2500), 'none'); // still inside hang-time
    assert.equal(vad.processFrame(0.002, 3200), 'end_of_speech');
    assert.equal(vad.isSpeaking(), false);
  });

  it('caps segment at maxSegmentMs during continuous speech', () => {
    const vad = new VadEngine({ speechThreshold: 0.02, maxSegmentMs: 5000 });
    assert.equal(vad.processFrame(0.08, 1000), 'speech_start');
    assert.equal(vad.processFrame(0.08, 6000), 'max_duration');
  });
});

describe('R2.4 ActionGate & CalendarService', () => {
  it('auto-approves tier 0 and holds tier 1/2 until explicit approve/reject', () => {
    const gate = new ActionGate();
    const auto = gate.propose({ tier: 0, kind: 'custom', title: 'Read', preview: 'ok', payload: {} });
    const email = gate.propose({ tier: 2, kind: 'open_email_draft', title: 'Email', preview: 'Hi', payload: {} });

    assert.equal(auto.status, 'approved');
    assert.equal(email.status, 'pending');

    const approved = gate.approve(email.id);
    assert.equal(approved.status, 'approved');
    const executed = gate.markExecuted(email.id);
    assert.equal(executed.status, 'executed');

    const cal = gate.propose({ tier: 1, kind: 'export_calendar_ics', title: 'Call', preview: '30m', payload: {} });
    const rejected = gate.reject(cal.id);
    assert.equal(rejected.status, 'rejected');
  });

  it('builds valid RFC-5545 .ics invites and mailto URLs', () => {
    const ics = buildIcsContent({
      title: 'Follow-Up Call',
      description: 'Review Goa itinerary',
      startIso: '2026-12-31T10:00:00.000Z',
      durationMinutes: 45,
    });
    assert.ok(ics.includes('BEGIN:VCALENDAR'));
    assert.ok(ics.includes('SUMMARY:Follow-Up Call'));
    assert.ok(ics.includes('DTSTART:20261231T100000Z'));
    assert.ok(ics.includes('DTEND:20261231T104500Z'));

    const url = buildMailtoUrl('alex@example.com', 'Trip Quote', 'Hello Alex');
    assert.ok(url.startsWith('mailto:alex%40example.com?'));
    assert.ok(url.includes('subject=Trip%20Quote'));
  });
});

describe('R2.5 WebResearchService helpers', () => {
  it('allows public URLs and blocks SSRF/local targets', () => {
    assert.equal(isPublicHttpUrl('https://example.com/pricing'), true);
    assert.equal(isPublicHttpUrl('http://localhost:8080/secret'), false);
    assert.equal(isPublicHttpUrl('http://127.0.0.1/admin'), false);
    assert.equal(isPublicHttpUrl('http://192.168.1.5/router'), false);
    assert.equal(isPublicHttpUrl('file:///C:/Windows/System32'), false);
  });

  it('strips scripts/html and extracts fact-grounded snippets', () => {
    const { title, text } = htmlToReadableText(
      '<html><head><title>Pricing</title><script>alert(1)</script></head><body><p>Our Pro plan costs $49 per month and includes unlimited calls.</p><p>Support is available 24/7.</p></body></html>'
    );
    assert.equal(title, 'Pricing');
    assert.ok(!text.includes('alert(1)'));

    const snippets = extractRelevantSnippets(text, 'how much does Pro cost');
    assert.equal(snippets.length, 1);
    assert.ok(snippets[0].includes('$49 per month'));
  });
});
