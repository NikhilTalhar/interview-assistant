const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { SessionStore, formatSessionMarkdown } = require('../dist/core/SessionStore');
const { buildWrapUpPrompt, parseWrapUpResult } = require('../dist/services/SummaryService');

function makeTempStorePath(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ia-store-test-'));
  return path.join(dir, name);
}

describe('SessionStore', () => {
  it('saves, persists across reloads, lists newest-first, searches, and deletes', () => {
    const filePath = makeTempStorePath('sessions.json');
    const store = new SessionStore(filePath);

    store.save({
      id: 'sess_1',
      createdAt: 1000,
      updatedAt: 1000,
      mode: 'sales',
      title: 'Goa Travel Package Discovery',
      transcript: [{ id: 'tx_1', source: 'other', text: 'Budget is 1.5 lakh for March', timestamp: 1000, durationMs: 4000 }],
      wrapUp: {
        title: 'Goa Travel Package Discovery',
        executiveSummary: 'Customer wants a 7-day March trip.',
        keyPoints: ['Budget 1.5 lakh'],
        actionItems: [{ task: 'Send itinerary', owner: 'You', due: 'Friday' }],
        commitments: ['10% group discount discussed'],
        followUpEmail: { subject: 'Your Goa Itinerary', body: 'Hi [Name], here is your itinerary.' },
      },
    });

    store.save({
      id: 'sess_2',
      createdAt: 2000,
      updatedAt: 2000,
      mode: 'meeting',
      title: 'Q1 Roadmap Sync',
      transcript: [{ id: 'tx_2', source: 'you', text: 'We ship S4 this week.', timestamp: 2000, durationMs: 3000 }],
      wrapUp: null,
    });

    // Reload from disk to verify persistence
    const reloaded = new SessionStore(filePath);
    const all = reloaded.list();
    assert.equal(all.length, 2);
    assert.equal(all[0].id, 'sess_2');

    // Search
    const filtered = reloaded.list('lakh');
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].id, 'sess_1');

    // Delete persists to disk
    assert.equal(reloaded.delete('sess_1'), true);
    assert.equal(reloaded.delete('missing'), false);

    const afterDelete = new SessionStore(filePath);
    assert.equal(afterDelete.list().length, 1);
    assert.equal(afterDelete.get('sess_1'), null);

    fs.rmSync(path.dirname(filePath), { recursive: true, force: true });
  });

  it('recovers gracefully from malformed JSON on disk', () => {
    const filePath = makeTempStorePath('bad.json');
    fs.writeFileSync(filePath, '{ not valid json', 'utf-8');

    const store = new SessionStore(filePath);
    assert.deepEqual(store.list(), []);

    fs.rmSync(path.dirname(filePath), { recursive: true, force: true });
  });
});

describe('SummaryService helpers', () => {
  it('builds a wrap-up prompt tailored to the active mode', () => {
    const prompt = buildWrapUpPrompt('sales');
    assert.ok(prompt.includes('sales call'));
    assert.ok(prompt.includes('followUpEmail'));
    assert.ok(prompt.includes('actionItems'));
  });

  it('parses fenced JSON wrap-up response accurately', () => {
    const raw = '```json\n{"title":"March Trip Call","executiveSummary":"Client wants 7 days in March.","keyPoints":["₹1.5L budget"],"actionItems":[{"task":"Send quote","owner":"You","due":"Tomorrow"}],"commitments":["Include rafting"],"followUpEmail":{"subject":"Trip Quote","body":"Hi, attached is the quote."}}\n```';
    const wrapUp = parseWrapUpResult(raw);

    assert.equal(wrapUp.title, 'March Trip Call');
    assert.equal(wrapUp.actionItems.length, 1);
    assert.equal(wrapUp.actionItems[0].task, 'Send quote');
    assert.equal(wrapUp.followUpEmail.subject, 'Trip Quote');
  });

  it('falls back cleanly when model returns plain text', () => {
    const wrapUp = parseWrapUpResult('Plain summary text here.', 'Fallback Title');
    assert.equal(wrapUp.title, 'Fallback Title');
    assert.equal(wrapUp.executiveSummary, 'Plain summary text here.');
    assert.equal(wrapUp.followUpEmail.body, 'Plain summary text here.');
  });
});

describe('formatSessionMarkdown', () => {
  it('renders summary, actions, email draft, and transcript', () => {
    const md = formatSessionMarkdown({
      id: 'sess_1',
      createdAt: 1000,
      updatedAt: 1000,
      mode: 'sales',
      title: 'Client Call',
      transcript: [{ id: 'tx_1', source: 'other', text: 'Hello there', timestamp: 1000, durationMs: 2000 }],
      wrapUp: {
        title: 'Client Call',
        executiveSummary: 'Good intro call.',
        keyPoints: ['Needs proposal'],
        actionItems: [{ task: 'Send PDF', owner: 'You', due: 'Monday' }],
        commitments: ['Will reply by Tuesday'],
        followUpEmail: { subject: 'Follow Up', body: 'Thanks for chatting!' },
      },
    });

    assert.ok(md.includes('# Client Call'));
    assert.ok(md.includes('## Follow-Up Email Draft'));
    assert.ok(md.includes('- [ ] Send PDF (You • Monday)'));
    assert.ok(md.includes('**Other:** Hello there'));
  });
});
