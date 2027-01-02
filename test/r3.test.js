const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { BackgroundJobQueue } = require('../dist/core/BackgroundJobQueue');
const { ToolRegistry, compressDealCard } = require('../dist/core/ToolRegistry');
const { AgentService } = require('../dist/services/AgentService');

describe('R3.2 BackgroundJobQueue', () => {
  it('runs async jobs and isolates ready counts by active sessionId', async () => {
    const queue = new BackgroundJobQueue();

    const j1 = queue.enqueue('sess_A', 'Crawl pricing', async () => ({ answer: 'Done A' }));
    const j2 = queue.enqueue('sess_B', 'Draft email', async () => ({ answer: 'Done B' }));
    const j3 = queue.enqueue('sess_B', 'Broken job', async () => {
      throw new Error('Network timeout');
    });

    assert.equal(j1.status, 'running');
    assert.equal(j2.status, 'running');

    // Wait one tick for promises to settle
    await new Promise((r) => setTimeout(r, 30));

    assert.equal(queue.get(j1.id).status, 'completed');
    assert.equal(queue.get(j2.id).status, 'completed');
    assert.equal(queue.get(j3.id).status, 'failed');
    assert.ok(queue.get(j3.id).error.includes('Network timeout'));

    const summaryB = queue.getSummaryForSession('sess_B');
    assert.equal(summaryB.running, 0);
    assert.equal(summaryB.readyInActiveSession, 1);
    assert.equal(summaryB.readyInOtherSessions, 1);
  });
});

describe('R3.1 ToolRegistry & compressDealCard', () => {
  it('registers tools, exports OpenAI specs, and executes safely', async () => {
    const registry = new ToolRegistry();
    registry.register({
      name: 'echo_kb',
      description: 'Echoes query',
      parameters: {
        type: 'object',
        properties: { q: { type: 'string', description: 'query' } },
        required: ['q'],
      },
      execute: async (args) => `Result for ${args.q}`,
    });

    const specs = registry.toOpenAITools();
    assert.equal(specs.length, 1);
    assert.equal(specs[0].function.name, 'echo_kb');
    assert.equal(await registry.execute('echo_kb', { q: 'Goa' }), 'Result for Goa');

    await assert.rejects(() => registry.execute('missing_tool', {}), /Unknown tool/);
  });

  it('compresses CRM fields into a compact Deal Card', () => {
    const card = compressDealCard({
      company: 'Acme Corp',
      contact: 'Alex',
      stage: 'Discovery',
      budget: '₹1.5L',
      painPoints: 'Needs adventure + quiet resort',
    });
    assert.ok(card.includes('PRE-CALL CRM DEAL CARD:'));
    assert.ok(card.includes('Alex @ Acme Corp'));
    assert.ok(card.includes('Stage: Discovery'));
  });
});

describe('R3.1 AgentService ReAct loop', () => {
  it('executes tool calls across turns and returns final synthesized answer', async () => {
    const registry = new ToolRegistry();
    registry.register({
      name: 'search_kb',
      description: 'Search KB',
      parameters: { type: 'object', properties: { query: { type: 'string', description: 'q' } }, required: ['query'] },
      execute: async (args) => `Package: Goa 7-day ₹1.4L (${args.query})`,
    });

    let turn = 0;
    const mockLlm = {
      async chatWithTools(_apiKey, _messages, _tools) {
        turn += 1;
        if (turn === 1) {
          return {
            content: null,
            toolCalls: [{ id: 'tc_1', name: 'search_kb', arguments: '{"query":"Goa"}' }],
          };
        }
        return {
          content: 'Recommended: Goa 7-day package at ₹1.4L.',
          toolCalls: [],
        };
      },
    };

    const agent = new AgentService(mockLlm, registry);
    const result = await agent.runTask('test-key', 'Find a Goa package');

    assert.equal(result.steps.length, 1);
    assert.equal(result.steps[0].tool, 'search_kb');
    assert.ok(result.answer.includes('₹1.4L'));
  });
});
